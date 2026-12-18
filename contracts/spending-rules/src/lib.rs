//! Spending rules for a yield-bearing DeFindex vault position.
//!
//! The user's vault shares stay in the user's own wallet. At pay time this
//! contract pulls just enough shares, redeems them in the vault and sends the
//! USDC back to the user's own G account, so the app can then pay Gaian.
//! It enforces, on chain: a daily USDC limit and a minimum value that must
//! stay in the vault. Every spend emits an event carrying the Gaian quote id.
//!
//! Two modes:
//! - Fast pay: the user has called `approve` on the vault share token for this
//!   contract. The app's relayer key authorises `spend`; no user signature.
//! - Manual: the user signs `spend` themselves (`require_auth`).
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token, vec, Address, Env, String, Vec,
};

const DAY_SECONDS: u64 = 86_400;
const DAY_LEDGERS: u32 = 17_280; // ~5 s per ledger
/// Entries are kept alive for 30 days. The threshold is one day below that, so
/// any use refreshes them; a threshold under the network's initial TTL (7 days
/// on testnet) would never trigger for a new entry.
const TTL_EXTEND: u32 = 30 * DAY_LEDGERS;
const TTL_THRESHOLD: u32 = TTL_EXTEND - DAY_LEDGERS;
/// A used quote id is remembered for a day; Gaian quotes live 120 seconds.
const QUOTE_TTL: u32 = DAY_LEDGERS;

/// The part of the DeFindex vault interface we call.
/// Signatures checked against paltalabs/defindex apps/contracts/vault/src/lib.rs.
#[allow(dead_code)]
#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn withdraw(e: Env, withdraw_shares: i128, min_amounts_out: Vec<i128>, from: Address) -> Vec<i128>;
    fn get_asset_amounts_per_shares(e: Env, vault_shares: i128) -> Vec<i128>;
    fn get_assets(e: Env) -> Vec<AssetStrategySet>;
}

/// Mirrors the DeFindex types returned by `get_assets`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Strategy {
    pub address: Address,
    pub name: String,
    pub paused: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetStrategySet {
    pub address: Address,
    pub strategies: Vec<Strategy>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NoRules = 2,
    InvalidAmount = 3,
    DailyLimitExceeded = 4,
    BelowMinimumBalance = 5,
    InsufficientShares = 6,
    QuoteAlreadyUsed = 7,
    InvalidQuote = 8,
    UnsupportedVault = 9,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rules {
    /// Max USDC (7 decimals) that can leave the vault per UTC day.
    pub daily_limit: i128,
    /// USDC value (7 decimals) that must remain in the vault after a spend.
    pub min_vault_balance: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DayState {
    pub day: u64,
    pub spent: i128,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Vault,
    Usdc,
    Relayer,
    Rules(Address),
    Day(Address),
    Quote(Address, String),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Spent {
    #[topic]
    pub user: Address,
    pub quote_id: String,
    pub usdc: i128,
    pub shares: i128,
    pub fast_pay: bool,
}

#[contract]
pub struct SpendingRules;

#[contractimpl]
impl SpendingRules {
    /// `vault`: DeFindex vault (also its share token). `usdc`: the vault's
    /// underlying USDC token. `relayer`: the app server key allowed to trigger
    /// fast-pay spends.
    ///
    /// The vault must hold exactly one asset, and it must be `usdc`: `spend`
    /// reads and forwards a single amount. Any other vault is refused here.
    pub fn __constructor(env: Env, vault: Address, usdc: Address, relayer: Address) {
        let s = env.storage().instance();
        if s.has(&DataKey::Vault) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        let assets = VaultClient::new(&env, &vault).get_assets();
        if assets.len() != 1 || assets.get_unchecked(0).address != usdc {
            panic_with_error!(&env, Error::UnsupportedVault);
        }
        s.set(&DataKey::Vault, &vault);
        s.set(&DataKey::Usdc, &usdc);
        s.set(&DataKey::Relayer, &relayer);
        s.extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn set_rules(env: Env, user: Address, rules: Rules) {
        user.require_auth();
        if rules.daily_limit <= 0 || rules.min_vault_balance < 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let key = DataKey::Rules(user);
        env.storage().persistent().set(&key, &rules);
        Self::keep_alive(&env, &key);
    }

    pub fn get_rules(env: Env, user: Address) -> Option<Rules> {
        env.storage().persistent().get(&DataKey::Rules(user))
    }

    /// USDC still spendable today. Zero if the user lowered the limit below
    /// what was already spent.
    pub fn remaining_today(env: Env, user: Address) -> i128 {
        let rules = Self::rules_or_panic(&env, &user);
        let state = Self::today_state(&env, &user);
        (rules.daily_limit - state.spent).max(0)
    }

    /// Redeem `shares` from the vault and send at least `usdc_amount` USDC to
    /// `user`'s own account. The server computes `shares` off chain from the
    /// Gaian quote total, rounded up so the vault returns enough. The daily
    /// limit applies to the USDC that actually leaves the vault. A quote id is
    /// refused if the same user already spent with it in the last day or so
    /// (`QUOTE_TTL`); Gaian quotes expire long before that.
    /// Returns the USDC amount actually sent to the user.
    pub fn spend(
        env: Env,
        user: Address,
        shares: i128,
        usdc_amount: i128,
        quote_id: String,
        fast_pay: bool,
    ) -> i128 {
        if shares <= 0 || usdc_amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if quote_id.is_empty() {
            panic_with_error!(&env, Error::InvalidQuote);
        }

        let s = env.storage().instance();
        let vault_addr: Address = s.get(&DataKey::Vault).unwrap();
        let usdc_addr: Address = s.get(&DataKey::Usdc).unwrap();
        let me = env.current_contract_address();
        let shares_token = token::Client::new(&env, &vault_addr);
        let vault = VaultClient::new(&env, &vault_addr);

        // Who may trigger this spend.
        if fast_pay {
            let relayer: Address = s.get(&DataKey::Relayer).unwrap();
            relayer.require_auth();
        } else {
            user.require_auth();
        }

        // A quote pays one purchase: a retry must not redeem twice.
        let quote_key = DataKey::Quote(user.clone(), quote_id.clone());
        let quotes = env.storage().temporary();
        if quotes.has(&quote_key) {
            panic_with_error!(&env, Error::QuoteAlreadyUsed);
        }
        quotes.set(&quote_key, &true);
        quotes.extend_ttl(&quote_key, QUOTE_TTL, QUOTE_TTL);

        let rules = Self::rules_or_panic(&env, &user);

        let balance = shares_token.balance(&user);
        if shares > balance {
            panic_with_error!(&env, Error::InsufficientShares);
        }

        // Pull the shares. Fast pay uses the user's allowance; manual mode is
        // covered by the user's signature on `spend` (nested auth).
        if fast_pay {
            shares_token.transfer_from(&me, &user, &me, &shares);
        } else {
            shares_token.transfer(&user, &me, &shares);
        }

        // Redeem in the vault; assets come back to this contract.
        let out = vault.withdraw(&shares, &vec![&env, usdc_amount], &me);
        let received = out.get(0).unwrap_or(0);
        if received < usdc_amount {
            panic_with_error!(&env, Error::InvalidAmount);
        }

        // Rule 1: minimum value left in the vault. Checked after the withdrawal,
        // because redeeming can change what the remaining shares are worth.
        let left = balance - shares;
        let left_value = if left == 0 {
            0
        } else {
            vault.get_asset_amounts_per_shares(&left).get(0).unwrap_or(0)
        };
        if left_value < rules.min_vault_balance {
            panic_with_error!(&env, Error::BelowMinimumBalance);
        }

        // Rule 2: daily limit, on what really left the vault rather than on the
        // caller-supplied `usdc_amount`. A panic reverts the whole transaction.
        let mut state = Self::today_state(&env, &user);
        state.spent += received;
        if state.spent > rules.daily_limit {
            panic_with_error!(&env, Error::DailyLimitExceeded);
        }

        // USDC always goes to the user's own account, never anywhere else.
        token::Client::new(&env, &usdc_addr).transfer(&me, &user, &received);

        let key = DataKey::Day(user.clone());
        env.storage().persistent().set(&key, &state);
        Self::keep_alive(&env, &key);
        Self::keep_alive(&env, &DataKey::Rules(user.clone()));

        Spent {
            user,
            quote_id,
            usdc: received,
            shares,
            fast_pay,
        }
        .publish(&env);

        received
    }

    /// Refresh the contract instance and one of the user's entries.
    fn keep_alive(env: &Env, key: &DataKey) {
        let s = env.storage();
        s.instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        s.persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
    }

    fn rules_or_panic(env: &Env, user: &Address) -> Rules {
        env.storage()
            .persistent()
            .get(&DataKey::Rules(user.clone()))
            .unwrap_or_else(|| panic_with_error!(env, Error::NoRules))
    }

    fn today_state(env: &Env, user: &Address) -> DayState {
        let today = env.ledger().timestamp() / DAY_SECONDS;
        match env
            .storage()
            .persistent()
            .get::<_, DayState>(&DataKey::Day(user.clone()))
        {
            Some(st) if st.day == today => st,
            _ => DayState { day: today, spent: 0 },
        }
    }
}

#[cfg(test)]
mod test;
