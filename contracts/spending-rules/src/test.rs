#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl, testutils::{Address as _, Ledger}, token::StellarAssetClient, Address,
    Env, String,
};

// ---- Mock DeFindex vault: share token + withdraw, 1 share = 1.1 USDC ----

const NUM: i128 = 11;
const DEN: i128 = 10;

#[contracttype]
enum MockKey {
    Usdc,
    Bal(Address),
    Allow(Address, Address),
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
    pub fn approve(env: Env, from: Address, spender: Address, amount: i128, _exp: u32) {
        from.require_auth();
        env.storage().instance().set(&MockKey::Allow(from, spender), &amount);
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        Self::move_bal(&env, from, to, amount);
    }
    pub fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        let k = MockKey::Allow(from.clone(), spender);
        let a: i128 = env.storage().instance().get(&k).unwrap_or(0);
        assert!(a >= amount, "allowance");
        env.storage().instance().set(&k, &(a - amount));
        Self::move_bal(&env, from, to, amount);
    }
    pub fn get_asset_amounts_per_shares(env: Env, vault_shares: i128) -> Vec<i128> {
        vec![&env, vault_shares * NUM / DEN]
    }
    pub fn withdraw(env: Env, withdraw_shares: i128, min_amounts_out: Vec<i128>, from: Address) -> Vec<i128> {
        from.require_auth();
        let b = Self::balance(env.clone(), from.clone());
        assert!(b >= withdraw_shares, "burn");
        env.storage().instance().set(&MockKey::Bal(from.clone()), &(b - withdraw_shares));
        let out = withdraw_shares * NUM / DEN;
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
    rules: SpendingRulesClient<'a>,
    vault: MockVaultClient<'a>,
    usdc: token::Client<'a>,
}

fn setup() -> T<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_766_000_000);

    let admin = Address::generate(&env);
    let usdc_addr = env.register_stellar_asset_contract_v2(admin).address();
    let vault_addr = env.register(MockVault, (usdc_addr.clone(),));
    StellarAssetClient::new(&env, &usdc_addr).mint(&vault_addr, &(1_000 * USDC));

    let relayer = Address::generate(&env);
    let rules_addr = env.register(SpendingRules, (vault_addr.clone(), usdc_addr.clone(), relayer));

    let user = Address::generate(&env);
    let vault = MockVaultClient::new(&env, &vault_addr);
    vault.mint(&user, &(100 * USDC)); // worth 110 USDC

    let rules = SpendingRulesClient::new(&env, &rules_addr);
    rules.set_rules(&user, &Rules { daily_limit: 50 * USDC, min_vault_balance: 20 * USDC });
    vault.approve(&user, &rules_addr, &(1_000 * USDC), &1_000_000);

    T { usdc: token::Client::new(&env, &usdc_addr), env, user, rules, vault }
}

fn q(env: &Env) -> String {
    String::from_str(env, "quote-123")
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
    let got = t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &false);
    assert_eq!(got, 11 * USDC);
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn daily_limit_enforced() {
    let t = setup();
    t.rules.spend(&t.user, &(40 * USDC), &(40 * USDC), &q(&t.env), &true); // 44 spent
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true); // 44 + 10 > 50
}

#[test]
fn daily_limit_resets_next_day() {
    let t = setup();
    t.rules.spend(&t.user, &(40 * USDC), &(40 * USDC), &q(&t.env), &true);
    t.env.ledger().set_timestamp(1_766_000_000 + DAY_SECONDS);
    assert_eq!(t.rules.remaining_today(&t.user), 50 * USDC);
    t.rules.spend(&t.user, &(10 * USDC), &(10 * USDC), &q(&t.env), &true);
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
