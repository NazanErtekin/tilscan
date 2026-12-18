#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, Ledger, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    Address, Env, IntoVal, String,
};

// ---- Mock DeFindex vault: share token + withdraw, 1 share = 1.1 USDC ----

const NUM: i128 = 11;
const DEN: i128 = 10;

#[contracttype]
enum MockKey {
    Usdc,
    Bal(Address),
    Allow(Address, Address),
    Num,
    NumAfterWithdraw,
    ExtraAsset,
}

#[contract]
pub struct MockVault;

#[contractimpl]
impl MockVault {
    pub fn __constructor(env: Env, usdc: Address) {
        env.storage().instance().set(&MockKey::Usdc, &usdc);
    }
    pub fn mint(env: Env, to: Address, amount: i128) {
        let b = Self::balance(env.clone(), to.clone());
        env.storage().instance().set(&MockKey::Bal(to), &(b + amount));
    }
    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage().instance().get(&MockKey::Bal(id)).unwrap_or(0)
    }
    pub fn approve(env: Env, from: Address, spender: Address, amount: i128, exp: u32) {
        from.require_auth();
        env.storage().instance().set(&MockKey::Allow(from, spender), &(amount, exp));
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        Self::move_bal(&env, from, to, amount);
    }
    pub fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        let k = MockKey::Allow(from.clone(), spender);
        let (a, exp): (i128, u32) = env.storage().instance().get(&k).unwrap_or((0, 0));
        assert!(a >= amount && exp >= env.ledger().sequence(), "allowance");
        env.storage().instance().set(&k, &(a - amount, exp));
        Self::move_bal(&env, from, to, amount);
    }
    pub fn get_asset_amounts_per_shares(env: Env, vault_shares: i128) -> Vec<i128> {
        vec![&env, vault_shares * Self::num(&env) / DEN]
    }
    pub fn get_assets(env: Env) -> Vec<AssetStrategySet> {
        let s = env.storage().instance();
        let set = |address| AssetStrategySet { address, strategies: vec![&env] };
        let mut assets = vec![&env, set(s.get(&MockKey::Usdc).unwrap())];
        if let Some(extra) = s.get(&MockKey::ExtraAsset) {
            assets.push_back(set(extra));
        }
        assets
    }
    pub fn add_asset(env: Env, asset: Address) {
        env.storage().instance().set(&MockKey::ExtraAsset, &asset);
    }
    /// The next withdrawal realises a loss: shares are then worth num / 10.
    pub fn drop_price_on_withdraw(env: Env, num: i128) {
        env.storage().instance().set(&MockKey::NumAfterWithdraw, &num);
    }
    fn num(env: &Env) -> i128 {
        env.storage().instance().get(&MockKey::Num).unwrap_or(NUM)
    }
    pub fn withdraw(env: Env, withdraw_shares: i128, min_amounts_out: Vec<i128>, from: Address) -> Vec<i128> {
        from.require_auth();
        let b = Self::balance(env.clone(), from.clone());
        assert!(b >= withdraw_shares, "burn");
        env.storage().instance().set(&MockKey::Bal(from.clone()), &(b - withdraw_shares));
        let out = withdraw_shares * Self::num(&env) / DEN;
        if let Some(n) = env.storage().instance().get::<_, i128>(&MockKey::NumAfterWithdraw) {
            env.storage().instance().set(&MockKey::Num, &n);
        }
        assert!(out >= min_amounts_out.get(0).unwrap(), "min out");
        let usdc: Address = env.storage().instance().get(&MockKey::Usdc).unwrap();
        token::Client::new(&env, &usdc).transfer(&env.current_contract_address(), &from, &out);
        vec![&env, out]
    }
    fn move_bal(env: &Env, from: Address, to: Address, amount: i128) {
        let fb = Self::balance(env.clone(), from.clone());
        assert!(fb >= amount, "balance");
        env.storage().instance().set(&MockKey::Bal(from), &(fb - amount));
        let tb = Self::balance(env.clone(), to.clone());
        env.storage().instance().set(&MockKey::Bal(to), &(tb + amount));
    }
}

// ---- Fixture ----

const USDC: i128 = 10_000_000; // 7 decimals

struct T<'a> {
    env: Env,
    user: Address,
    relayer: Address,
    rules: SpendingRulesClient<'a>,
    vault: MockVaultClient<'a>,
    usdc: token::Client<'a>,
}

fn setup() -> T<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_766_000_000);
    env.ledger().set_min_persistent_entry_ttl(7 * DAY_LEDGERS); // as on testnet

    let admin = Address::generate(&env);
    let usdc_addr = env.register_stellar_asset_contract_v2(admin).address();
    let vault_addr = env.register(MockVault, (usdc_addr.clone(),));
    StellarAssetClient::new(&env, &usdc_addr).mint(&vault_addr, &(1_000 * USDC));

    let relayer = Address::generate(&env);
    let rules_addr = env.register(SpendingRules, (vault_addr.clone(), usdc_addr.clone(), relayer.clone()));

    let user = Address::generate(&env);
    let vault = MockVaultClient::new(&env, &vault_addr);
    vault.mint(&user, &(100 * USDC)); // worth 110 USDC

    let rules = SpendingRulesClient::new(&env, &rules_addr);
    rules.set_rules(&user, &Rules { daily_limit: 50 * USDC, min_vault_balance: 20 * USDC });
    vault.approve(&user, &rules_addr, &(1_000 * USDC), &1_000_000);

    T { usdc: token::Client::new(&env, &usdc_addr), env, user, relayer, rules, vault }
}

fn q(env: &Env) -> String {
    String::from_str(env, "quote-123")
}

fn q2(env: &Env) -> String {
    String::from_str(env, "quote-456")
}

#[test]
fn fast_pay_sends_usdc_to_user() {
    let t = setup();
    // 10 shares -> 11 USDC, quote needs 10.5 USDC
    let got = t.rules.spend(&t.user, &(10 * USDC), &(105 * USDC / 10), &q(&t.env), &true);
    assert_eq!(got, 11 * USDC);
    assert_eq!(t.usdc.balance(&t.user), 11 * USDC);
    assert_eq!(t.vault.balance(&t.user), 90 * USDC);
    assert_eq!(t.rules.remaining_today(&t.user), 39 * USDC);
}

#[test]
fn manual_mode_works_without_allowance() {
    let t = setup();
    t.vault.approve(&t.user, &t.rules.address, &0, &1_000_000);
    assert!(t.rules.try_spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true).is_err());
    let got = t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &false);
    assert_eq!(got, 11 * USDC);
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn daily_limit_enforced() {
    let t = setup();
    t.rules.spend(&t.user, &(40 * USDC), &(40 * USDC), &q(&t.env), &true); // 44 spent
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q2(&t.env), &true); // 44 + 11 > 50
}

#[test]
fn daily_limit_resets_next_day() {
    let t = setup();
    t.rules.spend(&t.user, &(40 * USDC), &(40 * USDC), &q(&t.env), &true);
    t.env.ledger().set_timestamp(1_766_000_000 + DAY_SECONDS);
    assert_eq!(t.rules.remaining_today(&t.user), 50 * USDC);
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q2(&t.env), &true);
}

#[test]
#[should_panic(expected = "Error(Contract, #5)")]
fn minimum_vault_balance_enforced() {
    let t = setup();
    t.rules.set_rules(&t.user, &Rules { daily_limit: 1_000 * USDC, min_vault_balance: 20 * USDC });
    // leaves 15 shares = 16.5 USDC < 20
    t.rules.spend(&t.user, &(85 * USDC), &(85 * USDC), &q(&t.env), &true);
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn spend_without_rules_fails() {
    let t = setup();
    let stranger = Address::generate(&t.env);
    t.rules.spend(&stranger, &USDC, &USDC, &q(&t.env), &true);
}

/// A stolen relayer key understates `usdc_amount` while redeeming many shares.
#[test]
fn understated_amount_cannot_bypass_daily_limit() {
    let t = setup();
    let res = t.rules.try_spend(&t.user, &(80 * USDC), &1, &q(&t.env), &true);
    assert_eq!(res, Err(Ok(Error::DailyLimitExceeded.into())));
    // Everything was rolled back.
    assert_eq!(t.usdc.balance(&t.user), 0);
    assert_eq!(t.vault.balance(&t.user), 100 * USDC);
    assert_eq!(t.rules.remaining_today(&t.user), 50 * USDC);
}

#[test]
fn can_spend_exactly_the_daily_limit() {
    let t = setup();
    t.rules.set_rules(&t.user, &Rules { daily_limit: 11 * USDC, min_vault_balance: 0 });
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true);
    assert_eq!(t.rules.remaining_today(&t.user), 0);
}

#[test]
fn quote_can_be_used_once() {
    let t = setup();
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true);
    for fast_pay in [true, false] {
        let res = t.rules.try_spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &fast_pay);
        assert_eq!(res, Err(Ok(Error::QuoteAlreadyUsed.into())));
    }
    assert_eq!(t.usdc.balance(&t.user), 11 * USDC);
}

#[test]
fn failed_spend_does_not_burn_the_quote() {
    let t = setup();
    assert!(t.rules.try_spend(&t.user, &(80 * USDC), &USDC, &q(&t.env), &true).is_err());
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true);
}

#[test]
fn empty_quote_is_rejected() {
    let t = setup();
    let empty = String::from_str(&t.env, "");
    let res = t.rules.try_spend(&t.user, &(10 * USDC), &(10 * USDC), &empty, &true);
    assert_eq!(res, Err(Ok(Error::InvalidQuote.into())));
}

#[test]
fn remaining_today_is_never_negative() {
    let t = setup();
    t.rules.spend(&t.user, &(40 * USDC), &(40 * USDC), &q(&t.env), &true);
    t.rules.set_rules(&t.user, &Rules { daily_limit: USDC, min_vault_balance: 0 });
    assert_eq!(t.rules.remaining_today(&t.user), 0);
}

#[test]
fn spend_refreshes_contract_and_user_ttl() {
    let t = setup();
    let ttls = || {
        t.env.as_contract(&t.rules.address, || {
            let s = t.env.storage();
            (s.instance().get_ttl(), s.persistent().get_ttl(&DataKey::Rules(t.user.clone())))
        })
    };
    assert_eq!(ttls(), (TTL_EXTEND, TTL_EXTEND));
    let seq = t.env.ledger().sequence();
    t.env.ledger().set_sequence_number(seq + 5 * DAY_LEDGERS);
    assert_eq!(ttls(), (TTL_EXTEND - 5 * DAY_LEDGERS, TTL_EXTEND - 5 * DAY_LEDGERS));
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true);
    assert_eq!(ttls(), (TTL_EXTEND, TTL_EXTEND));
}

// ---- Authorization, with real auth checks instead of mock_all_auths ----

fn spend_signed_by(t: &T, signer: &Address, fast_pay: bool) -> bool {
    let (shares, amount, quote) = (10 * USDC, 10 * USDC, q(&t.env));
    t.rules
        .mock_auths(&[MockAuth {
            address: signer,
            invoke: &MockAuthInvoke {
                contract: &t.rules.address,
                fn_name: "spend",
                args: (t.user.clone(), shares, amount, quote.clone(), fast_pay).into_val(&t.env),
                sub_invokes: &[MockAuthInvoke {
                    contract: &t.vault.address,
                    fn_name: "transfer",
                    args: (t.user.clone(), t.rules.address.clone(), shares).into_val(&t.env),
                    sub_invokes: &[],
                }],
            },
        }])
        .try_spend(&t.user, &shares, &amount, &quote, &fast_pay)
        .is_ok()
}

#[test]
fn only_relayer_can_trigger_fast_pay() {
    let t = setup();
    assert!(!spend_signed_by(&t, &Address::generate(&t.env), true));
    assert!(!spend_signed_by(&t, &t.user, true));
    assert!(spend_signed_by(&t, &t.relayer, true));
}

#[test]
fn only_user_can_trigger_manual_mode() {
    let t = setup();
    assert!(!spend_signed_by(&t, &Address::generate(&t.env), false));
    assert!(!spend_signed_by(&t, &t.relayer, false));
    assert!(spend_signed_by(&t, &t.user, false));
}

#[test]
fn only_user_can_change_rules() {
    let t = setup();
    let rules = Rules { daily_limit: 1_000 * USDC, min_vault_balance: 0 };
    let signed_by = |signer: &Address| {
        t.rules
            .mock_auths(&[MockAuth {
                address: signer,
                invoke: &MockAuthInvoke {
                    contract: &t.rules.address,
                    fn_name: "set_rules",
                    args: (t.user.clone(), rules.clone()).into_val(&t.env),
                    sub_invokes: &[],
                },
            }])
            .try_set_rules(&t.user, &rules)
            .is_ok()
    };
    assert!(!signed_by(&t.relayer));
    assert!(signed_by(&t.user));
}

// ---- Minimum balance is checked on the value left after the withdrawal ----

#[test]
fn minimum_balance_counts_a_price_drop_during_withdrawal() {
    let t = setup();
    t.rules.set_rules(&t.user, &Rules { daily_limit: 1_000 * USDC, min_vault_balance: 22 * USDC });
    t.vault.drop_price_on_withdraw(&10);
    // 20 shares stay: worth 22 USDC before the withdrawal, 20 USDC after it.
    let res = t.rules.try_spend(&t.user, &(80 * USDC), &(80 * USDC), &q(&t.env), &true);
    assert_eq!(res, Err(Ok(Error::BelowMinimumBalance.into())));
    assert_eq!(t.usdc.balance(&t.user), 0);
    assert_eq!(t.vault.balance(&t.user), 100 * USDC);
}

#[test]
fn can_leave_exactly_the_minimum_balance() {
    let t = setup();
    t.rules.set_rules(&t.user, &Rules { daily_limit: 1_000 * USDC, min_vault_balance: 22 * USDC });
    t.rules.spend(&t.user, &(80 * USDC), &(80 * USDC), &q(&t.env), &true);
    assert_eq!(t.vault.balance(&t.user), 20 * USDC);
}

#[test]
fn can_empty_the_vault_when_no_minimum_is_set() {
    let t = setup();
    t.rules.set_rules(&t.user, &Rules { daily_limit: 1_000 * USDC, min_vault_balance: 0 });
    t.rules.spend(&t.user, &(100 * USDC), &(100 * USDC), &q(&t.env), &true);
    assert_eq!(t.usdc.balance(&t.user), 110 * USDC);
}

#[test]
fn expired_allowance_stops_fast_pay_but_not_manual_mode() {
    let t = setup();
    let seq = t.env.ledger().sequence();
    t.vault.approve(&t.user, &t.rules.address, &(1_000 * USDC), &(seq + 10));
    t.env.ledger().set_sequence_number(seq + 11);
    assert!(t.rules.try_spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true).is_err());
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &false);
}

// ---- Only a vault with USDC as its single asset is accepted ----

#[test]
#[should_panic(expected = "Error(Contract, #9)")]
fn multi_asset_vault_is_refused() {
    let t = setup();
    t.vault.add_asset(&Address::generate(&t.env));
    t.env.register(SpendingRules, (t.vault.address.clone(), t.usdc.address.clone(), t.relayer.clone()));
}

#[test]
#[should_panic(expected = "Error(Contract, #9)")]
fn vault_with_another_asset_is_refused() {
    let t = setup();
    let other = Address::generate(&t.env);
    t.env.register(SpendingRules, (t.vault.address.clone(), other, t.relayer.clone()));
}
