// Thin client for the contracts the browser talks to directly: spending-rules and
// the DeFindex vault's share token. Reads are simulations (no signature, no fee);
// writes are built here, signed by the caller (Freighter in the app) and sent.

import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org";
export const SPENDING_RULES_ID = process.env.NEXT_PUBLIC_SPENDING_RULES_ADDRESS || "";
export const VAULT_ID = process.env.NEXT_PUBLIC_VAULT_ADDRESS || "";

const ZERO = BigInt(0);

// ~5 s per ledger.
export const LEDGERS_PER_DAY = 17_280;

const server = () => new rpc.Server(RPC_URL);

export type Rules = { dailyLimit: bigint; minVaultBalance: bigint };
export type Signer = (txXdr: string) => Promise<string>;

/** Error raised by the contract (or the network) with a message fit for the user. */
export class ContractError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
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

/** Build, simulate, sign and send a call; resolves once it is in a ledger. */
async function invoke(
  user: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  sign: Signer,
): Promise<void> {
  const s = server();
  let account: Account;
  try {
    account = await s.getAccount(user);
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
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(120)
    .build();

  let prepared;
  try {
    prepared = await s.prepareTransaction(tx);
  } catch (e) {
    throw toContractError(e instanceof Error ? e.message : String(e), contractId);
  }

  const signedXdr = await sign(prepared.toXDR());
  const signed = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  const sent = await s.sendTransaction(signed);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new ContractError(
      sent.status === "TRY_AGAIN_LATER"
        ? "The network is busy. Try again in a moment."
        : "The network rejected the transaction.",
    );
  }

  const result = await s.pollTransaction(sent.hash, { attempts: 30 });
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new ContractError(
      result.status === rpc.Api.GetTransactionStatus.NOT_FOUND
        ? "The transaction was sent but not confirmed yet. Reload in a minute."
        : "The transaction failed on chain.",
    );
  }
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

/** USDC value of the user's vault shares (7 decimals). 0 when they hold none. */
export async function getSavingsValue(user: string): Promise<{ shares: bigint; usdc: bigint }> {
  requireIds();
  const shares = await getShareBalance(user);
  if (shares === ZERO) return { shares, usdc: ZERO };
  const amounts = (await read(VAULT_ID, "get_asset_amounts_per_shares", [i128(shares)], user)) as bigint[];
  return { shares, usdc: BigInt(amounts?.[0] ?? 0) };
}
