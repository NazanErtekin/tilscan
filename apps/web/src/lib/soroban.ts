// Thin client for the contracts the browser talks to directly: spending-rules and
// the DeFindex vault's share token. Reads are simulations (no signature, no fee);
// writes are built here, signed by the caller (the user's wallet in the app) and sent.

import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Networks,
  Operation,
  type Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { supplyRate, type Reserve } from "./rate";
import { fromStroops, MAX_USDC, toStroops } from "./usdc";

export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org";
export const SPENDING_RULES_ID = process.env.NEXT_PUBLIC_SPENDING_RULES_ADDRESS || "";
export const VAULT_ID = process.env.NEXT_PUBLIC_VAULT_ADDRESS || "";

/** "USDC:G..." -> Asset. */
export function parseAsset(text: string): Asset {
  const [code, issuer] = text.split(":");
  return new Asset(code, issuer);
}

/** The vault's USDC as a classic asset (Blend's test USDC): what a withdrawal puts in the wallet. */
export const SAVINGS_ASSET = parseAsset(
  process.env.NEXT_PUBLIC_USDC_ASSET || "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
);

export const HORIZON_URL = "https://horizon-testnet.stellar.org";

const ZERO = BigInt(0);

// ~5 s per ledger.
export const LEDGERS_PER_DAY = 17_280;

const server = () => new rpc.Server(RPC_URL);

export type Rules = { dailyLimit: bigint; minVaultBalance: bigint };
export type Signer = (txXdr: string) => Promise<string>;

/** Error raised by the contract (or the network) with a message fit for the user. */
export class ContractError extends Error {
  code?: number;
  /** True when a transaction was sent and we could not find out whether it went through. */
  uncertain: boolean;
  constructor(message: string, code?: number, uncertain = false) {
    super(message);
    this.code = code;
    this.uncertain = uncertain;
  }
}

// spending-rules Error enum (contracts/spending-rules/src/lib.rs).
const RULES_ERRORS: Record<number, string> = {
  1: "The contract is already initialized.",
  2: "You have not set any spending rules yet.",
  3: "The amount is not valid.",
  4: "This would go over your daily limit.",
  5: "This would leave less than your minimum in the vault.",
  6: "You do not have enough vault shares.",
  7: "This quote was already used.",
  8: "The quote id is not valid.",
};

// Error codes only mean something for the contract that raised them: spending-rules
// codes are translated, the vault's are reported as they are.
function toContractError(raw: string, contractId: string): ContractError {
  const m = /Error\(Contract, #(\d+)\)/.exec(raw);
  if (m) {
    const code = Number(m[1]);
    const known = contractId === SPENDING_RULES_ID ? RULES_ERRORS[code] : undefined;
    const who = contractId === VAULT_ID ? "The vault" : "The contract";
    return new ContractError(known ?? `${who} refused the request (error ${code}).`, code);
  }
  return new ContractError("The network refused the request. Try again in a moment.");
}

function requireIds() {
  if (!SPENDING_RULES_ID || !VAULT_ID) {
    throw new ContractError("Contract addresses are missing. Copy .env.example to .env.local.");
  }
}

// Rules is a #[contracttype] struct: an ScMap with symbol keys in sorted order.
export function rulesToScVal(r: Rules): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("daily_limit"), val: nativeToScVal(r.dailyLimit, { type: "i128" }) }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("min_vault_balance"),
      val: nativeToScVal(r.minVaultBalance, { type: "i128" }),
    }),
  ]);
}

const addr = (a: string) => new Address(a).toScVal();
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const u32 = (n: number) => nativeToScVal(n, { type: "u32" });

/** Simulate a call and return its decoded result. Needs no signature and no funded account. */
async function read(contractId: string, method: string, args: xdr.ScVal[], source: string): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(source, "0"), { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  // Reads change nothing, so a dropped connection is retried once before giving up.
  let sim: rpc.Api.SimulateTransactionResponse | undefined;
  for (let attempt = 0; !sim; attempt++) {
    try {
      sim = await server().simulateTransaction(tx);
    } catch {
      if (attempt >= 1) throw new ContractError("Could not reach the Stellar network. Check your connection and try again.");
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if (rpc.Api.isSimulationError(sim)) throw toContractError(sim.error, contractId);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

/** Loads the account (for its sequence number), with a readable error when that fails. */
export async function loadAccount(user: string): Promise<Account> {
  const s = server();
  try {
    return await s.getAccount(user);
  } catch {
    // The SDK reports "Account not found" both for a missing account and when the RPC
    // cannot be reached, so ask the network something simple to tell the two apart.
    const online = await s.getLatestLedger().then(
      () => true,
      () => false,
    );
    throw new ContractError(
      online
        ? "This account does not exist on testnet yet. Fund it with Friendbot first."
        : "Could not reach the Stellar network. Check your connection and try again.",
    );
  }
}

/** Testnet only: opens the account with free test XLM when it does not exist yet. */
export async function openTestAccount(user: string): Promise<void> {
  const exists = async () => {
    const res = await fetch(`${HORIZON_URL}/accounts/${user}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
    return res.ok;
  };
  try {
    if (await exists()) return;
    const res = await fetch(`https://friendbot.stellar.org/?addr=${user}`, { signal: AbortSignal.timeout(30_000) });
    // It also answers with an error when the account was opened a moment ago, for example in another tab.
    if (res.ok || (await exists())) return;
  } catch {
    // Reported below.
  }
  throw new ContractError("Could not open a testnet account. Try again in a moment.");
}

/** Transaction hash as hex, the form the network and explorers use. */
export const txHash = (tx: Transaction) => Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("");

export type TxOutcome = { state: "success"; value?: unknown } | { state: "failed" | "expired" | "unknown" };

/**
 * Waits for a sent transaction. "expired" is final: the network has closed a ledger after
 * the transaction's time limit without it, so it can never land. "unknown" means we
 * stopped waiting (or could not reach the network) and it may still land.
 */
export async function waitForTx(hash: string, maxTime: number, budgetMs: number): Promise<TxOutcome> {
  const stopAt = Date.now() + budgetMs;
  for (;;) {
    try {
      const r = await server().getTransaction(hash);
      if (r.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return { state: "success", value: r.returnValue ? scValToNative(r.returnValue) : undefined };
      }
      if (r.status === rpc.Api.GetTransactionStatus.FAILED) return { state: "failed" };
      if (Number(r.latestLedgerCloseTime) > maxTime) return { state: "expired" };
    } catch {
      // A dropped connection says nothing about the transaction: keep asking.
    }
    if (Date.now() >= stopAt) return { state: "unknown" };
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/**
 * Hands a signed transaction to the network. "refused" is certain: it was not accepted.
 * A dropped connection counts as "sent", because the network may have received it.
 */
export async function sendTx(signed: Transaction): Promise<"sent" | "busy" | "refused"> {
  try {
    const { status } = await server().sendTransaction(signed);
    return status === "ERROR" ? "refused" : status === "TRY_AGAIN_LATER" ? "busy" : "sent";
  } catch {
    return "sent";
  }
}

const TX_SECONDS = 120;

/** Signs and sends a built transaction; resolves with its return value once it is in a ledger. */
async function signAndSend(tx: Transaction, sign: Signer): Promise<unknown> {
  const signed = TransactionBuilder.fromXDR(await sign(tx.toXDR()), NETWORK_PASSPHRASE) as Transaction;
  const sent = await sendTx(signed);
  if (sent !== "sent") {
    throw new ContractError(
      sent === "busy" ? "The network is busy. Try again in a moment." : "The network rejected the transaction.",
    );
  }
  const maxTime = Number(tx.timeBounds?.maxTime ?? 0);
  const result = await waitForTx(txHash(signed), maxTime, (TX_SECONDS + 15) * 1000);
  if (result.state === "success") return result.value;
  if (result.state === "unknown") {
    throw new ContractError("The transaction was sent but not confirmed yet. Reload in a minute.", undefined, true);
  }
  throw new ContractError(
    result.state === "expired" ? "The transaction did not reach the network in time." : "The transaction failed on chain.",
  );
}

/** Build, simulate, sign and send a call from `source`; resolves with the call's result. */
async function invoke(
  source: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  sign: Signer,
): Promise<unknown> {
  const account = await loadAccount(source);
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(TX_SECONDS)
    .build();

  let prepared;
  try {
    prepared = await server().prepareTransaction(tx);
  } catch (e) {
    throw toContractError(e instanceof Error ? e.message : String(e), contractId);
  }
  return signAndSend(prepared, sign);
}

// ---- spending-rules ----

export async function getRules(user: string): Promise<Rules | null> {
  requireIds();
  const v = (await read(SPENDING_RULES_ID, "get_rules", [addr(user)], user)) as
    | { daily_limit: bigint; min_vault_balance: bigint }
    | null
    | undefined;
  return v ? { dailyLimit: BigInt(v.daily_limit), minVaultBalance: BigInt(v.min_vault_balance) } : null;
}

/** USDC still spendable today. Only valid once rules exist (the contract errors otherwise). */
export async function getRemainingToday(user: string): Promise<bigint> {
  requireIds();
  return BigInt((await read(SPENDING_RULES_ID, "remaining_today", [addr(user)], user)) as bigint);
}

export async function setRules(user: string, rules: Rules, sign: Signer): Promise<void> {
  requireIds();
  if (rules.dailyLimit <= ZERO || rules.minVaultBalance < ZERO) throw new ContractError(RULES_ERRORS[3]);
  await invoke(user, SPENDING_RULES_ID, "set_rules", [addr(user), rulesToScVal(rules)], sign);
}

/**
 * Takes USDC out of the vault into the user's own wallet, within their rules. Returns
 * what arrived. Signed by the user, or (fastPay) by the app's relayer.
 */
export async function spend(
  input: { user: string; shares: bigint; usdc: bigint; quoteId: string; fastPay: boolean; source: string },
  sign: Signer,
): Promise<bigint> {
  requireIds();
  const { user, shares, usdc, quoteId, fastPay, source } = input;
  const args = [
    addr(user),
    i128(shares),
    i128(usdc),
    nativeToScVal(quoteId, { type: "string" }),
    nativeToScVal(fastPay, { type: "bool" }),
  ];
  return BigInt((await invoke(source, SPENDING_RULES_ID, "spend", args, sign)) as bigint);
}

/** Error code of `spend` when this user already spent with this quote id. */
export const QUOTE_ALREADY_USED = 7;

/** Shares to redeem for at least `usdc`, rounded up. Null when savings hold less than that. */
export function sharesFor(usdc: bigint, savings: { shares: bigint; usdc: bigint }): bigint | null {
  if (usdc <= ZERO || savings.usdc < usdc) return null;
  const one = BigInt(1);
  // Round up, plus one share unit for the vault's own rounding down.
  const needed = (usdc * savings.shares + savings.usdc - one) / savings.usdc + one;
  return needed > savings.shares ? savings.shares : needed;
}

// ---- wallet USDC ----

/** Whether the wallet can hold the vault's USDC; without this a withdrawal to it fails. */
export async function canHoldUsdc(user: string): Promise<boolean> {
  const s = server();
  try {
    await s.getTrustline(user, SAVINGS_ASSET);
    return true;
  } catch {
    await loadAccount(user); // throws a readable error if the account or network is the problem
    return false;
  }
}

/** USDC in the wallet, not in savings. 0 also when the wallet can't hold it yet. */
export async function getWalletUsdc(user: string): Promise<bigint> {
  try {
    return BigInt((await server().getTrustline(user, SAVINGS_ASSET)).balance);
  } catch {
    await loadAccount(user); // throws a readable error if the account or network is the problem
    return ZERO;
  }
}

/** Testnet only: buys `usdc` of the vault's test USDC with the wallet's free test XLM. */
export async function buyTestUsdc(user: string, usdc: bigint, sign: Signer): Promise<void> {
  const [account, canHold] = await Promise.all([loadAccount(user), canHoldUsdc(user)]);
  const query = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: SAVINGS_ASSET.getCode(),
    destination_asset_issuer: SAVINGS_ASSET.getIssuer()!,
    destination_amount: fromStroops(usdc),
  });
  type Hop = { asset_type: string; asset_code?: string; asset_issuer?: string };
  let offers: { source_amount: string; path: Hop[] }[];
  let xlm: bigint;
  try {
    const get = async (path: string) => {
      const res = await fetch(HORIZON_URL + path, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    };
    const [paths, wallet] = await Promise.all([get(`/paths/strict-receive?${query}`), get(`/accounts/${user}`)]);
    offers = paths._embedded.records;
    const native = (wallet.balances as { asset_type: string; balance: string }[]).find((b) => b.asset_type === "native");
    xlm = toStroops(native?.balance ?? "0") ?? ZERO;
  } catch {
    throw new ContractError("Could not reach the Stellar network. Try again in a moment.");
  }
  const cost = (o: { source_amount: string }) => toStroops(o.source_amount) ?? MAX_USDC;
  const best = offers.reduce<(typeof offers)[number] | null>((a, b) => (a && cost(a) <= cost(b) ? a : b), null);
  if (!best) throw new ContractError("No test USDC is on sale right now. Try again later.");
  // Room for the price to move by 5% before the transaction lands.
  const sendMax = (cost(best) * BigInt(105)) / BigInt(100);
  // Leave a few XLM for the account's reserve and fees.
  const needed = sendMax + BigInt(5) * BigInt(10_000_000);
  if (xlm < needed) {
    throw new ContractError(`This needs about ${Number(needed / BigInt(10_000_000)) + 1} test XLM. Get some for free in Freighter or at friendbot.stellar.org.`);
  }
  const tx = new TransactionBuilder(account, { fee: CLASSIC_FEE, networkPassphrase: NETWORK_PASSPHRASE });
  if (!canHold) tx.addOperation(Operation.changeTrust({ asset: SAVINGS_ASSET }));
  tx.addOperation(
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: fromStroops(sendMax),
      destination: user,
      destAsset: SAVINGS_ASSET,
      destAmount: fromStroops(usdc),
      path: best.path.map((h) => (h.asset_type === "native" ? Asset.native() : new Asset(h.asset_code!, h.asset_issuer))),
    }),
  );
  await signAndSend(tx.setTimeout(TX_SECONDS).build(), sign);
}

export async function allowUsdc(user: string, sign: Signer): Promise<void> {
  const tx = new TransactionBuilder(await loadAccount(user), { fee: CLASSIC_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.changeTrust({ asset: SAVINGS_ASSET }))
    .setTimeout(TX_SECONDS)
    .build();
  await signAndSend(tx, sign);
}

/** Most we offer per classic operation; the network charges less unless it is busy. */
export const CLASSIC_FEE = "10000";

/** Moves USDC from the wallet into the vault, where it starts earning right away. */
export async function depositToVault(user: string, usdc: bigint, sign: Signer): Promise<void> {
  requireIds();
  const amounts = nativeToScVal([usdc], { type: "i128" });
  const invest = nativeToScVal(true, { type: "bool" });
  await invoke(user, VAULT_ID, "deposit", [amounts, amounts, addr(user), invest], sign);
}

/**
 * Takes USDC out of the vault into the user's wallet, signed by the user. Spending limits
 * don't apply: they guard payments, and this stays in the user's hands. Returns what arrived.
 */
export async function withdrawFromVault(user: string, shares: bigint, atLeast: bigint, sign: Signer): Promise<bigint> {
  requireIds();
  const min = nativeToScVal([atLeast], { type: "i128" });
  const out = (await invoke(user, VAULT_ID, "withdraw", [i128(shares), min, addr(user)], sign)) as bigint[];
  return BigInt(out[0]);
}

// ---- vault share token (fast pay) ----

export async function getShareBalance(user: string): Promise<bigint> {
  requireIds();
  return BigInt((await read(VAULT_ID, "balance", [addr(user)], user)) as bigint);
}

/** Shares the spending-rules contract may pull without a signature. 0 once expired. */
export async function getFastPayAllowance(user: string): Promise<bigint> {
  requireIds();
  return BigInt((await read(VAULT_ID, "allowance", [addr(user), addr(SPENDING_RULES_ID)], user)) as bigint);
}

export async function getLatestLedger(): Promise<number> {
  return (await server().getLatestLedger()).sequence;
}

/**
 * Turns fast pay on (shares > 0) or off (shares = 0) by approving the
 * spending-rules contract on the vault share token. Returns the expiry ledger.
 */
export async function setFastPay(user: string, shares: bigint, days: number, sign: Signer): Promise<number> {
  requireIds();
  if (shares < ZERO) throw new ContractError(RULES_ERRORS[3]);
  const latest = await getLatestLedger();
  const expiration = shares === ZERO ? latest : latest + days * LEDGERS_PER_DAY;
  await invoke(user, VAULT_ID, "approve", [addr(user), addr(SPENDING_RULES_ID), i128(shares), u32(expiration)], sign);
  return expiration;
}

// The Blend testnet pool our vault's strategy lends in. Change it together with the vault.
const BLEND_POOL_ID = "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";

/** Yearly interest savings earn right now, as a fraction (0.05 is 5%). It changes all the time. */
export async function getSavingsRate(user: string): Promise<number> {
  const usdc = SAVINGS_ASSET.contractId(NETWORK_PASSPHRASE);
  const [reserve, config] = await Promise.all([
    read(BLEND_POOL_ID, "get_reserve", [addr(usdc)], user),
    read(BLEND_POOL_ID, "get_config", [], user),
  ]);
  return supplyRate(reserve as Reserve, (config as { bstop_rate: number }).bstop_rate);
}

/** USDC value of the user's vault shares (7 decimals). 0 when they hold none. */
export async function getSavingsValue(user: string): Promise<{ shares: bigint; usdc: bigint }> {
  requireIds();
  const shares = await getShareBalance(user);
  if (shares === ZERO) return { shares, usdc: ZERO };
  const amounts = (await read(VAULT_ID, "get_asset_amounts_per_shares", [i128(shares)], user)) as bigint[];
  return { shares, usdc: BigInt(amounts?.[0] ?? 0) };
}
