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
const USER_TTL_THRESHOLD: u32 = 100_000;
const USER_TTL_EXTEND: u32 = 500_000;

/// The part of the DeFindex vault interface we call.
/// Signatures checked against paltalabs/defindex apps/contracts/vault/src/lib.rs.
#[allow(dead_code)]
#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn withdraw(e: Env, withdraw_shares: i128, min_amounts_out: Vec<i128>, from: Address) -> Vec<i128>;
    fn get_asset_amounts_per_shares(e: Env, vault_shares: i128) -> Vec<i128>;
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
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rules {
    /// Max USDC (7 decimals) that can be spent per UTC day.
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
    pub fn __constructor(env: Env, vault: Address, usdc: Address, relayer: Address) {
        let s = env.storage().instance();
        if s.has(&DataKey::Vault) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        s.set(&DataKey::Vault, &vault);
        s.set(&DataKey::Usdc, &usdc);
        s.set(&DataKey::Relayer, &relayer);
    }

    pub fn set_rules(env: Env, user: Address, rules: Rules) {
        user.require_auth();
        if rules.daily_limit <= 0 || rules.min_vault_balance < 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let key = DataKey::Rules(user);
        env.storage().persistent().set(&key, &rules);
        env.storage()
            .persistent()
            .extend_ttl(&key, USER_TTL_THRESHOLD, USER_TTL_EXTEND);
    }

    pub fn get_rules(env: Env, user: Address) -> Option<Rules> {
        env.storage().persistent().get(&DataKey::Rules(user))
    }

    /// USDC still spendable today.
    pub fn remaining_today(env: Env, user: Address) -> i128 {
        let rules = Self::rules_or_panic(&env, &user);
        let state = Self::today_state(&env, &user);
        rules.daily_limit - state.spent
    }

    /// Redeem `shares` from the vault and send at least `usdc_amount` USDC to
    /// `user`'s own account. The server computes `shares` off chain from the
    /// Gaian quote total, rounded up so the vault returns enough.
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

        // Rule 1: daily limit.
        let rules = Self::rules_or_panic(&env, &user);
        let mut state = Self::today_state(&env, &user);
        if state.spent + usdc_amount > rules.daily_limit {
            panic_with_error!(&env, Error::DailyLimitExceeded);
        }

        // Rule 2: minimum value left in the vault.
        let balance = shares_token.balance(&user);
        if shares > balance {
            panic_with_error!(&env, Error::InsufficientShares);
        }
        let left = balance - shares;
        let left_value = if left == 0 {
            0
        } else {
            vault.get_asset_amounts_per_shares(&left).get(0).unwrap_or(0)
        };
        if left_value < rules.min_vault_balance {
            panic_with_error!(&env, Error::BelowMinimumBalance);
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

        // USDC always goes to the user's own account, never anywhere else.
        token::Client::new(&env, &usdc_addr).transfer(&me, &user, &received);

        state.spent += received;
        let key = DataKey::Day(user.clone());
        env.storage().persistent().set(&key, &state);
        env.storage()
            .persistent()
            .extend_ttl(&key, USER_TTL_THRESHOLD, USER_TTL_EXTEND);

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
