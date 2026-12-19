// What moved in and out of savings, read from the account's public history on Stellar.
// No database: the network is the record. The shop's name and local price are not on
// chain, so the browser that paid remembers those (receipts below).

import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { assetText, GAIAN_ASSET } from "./payment";
import type { Quote } from "./quote";
import { ContractError, HORIZON_URL, SAVINGS_ASSET, SPENDING_RULES_ID, VAULT_ID } from "./soroban";
import { toStroops } from "./usdc";

export type Activity = {
  id: string;
  // set-aside: left savings for a payment that is not on chain (it failed or is under way)
  kind: "paid" | "set-aside" | "added" | "taken";
  amount: bigint; // USDC, 7 decimals, always positive
  at: Date;
  txHash: string; // the payment itself for "paid"
};

type Change = { type: string; asset_code?: string; asset_issuer?: string; from?: string; to?: string; amount: string };
export type HorizonRecord = {
  id: string;
  type: string;
  created_at: string;
  transaction_hash: string;
  transaction_successful: boolean;
  from?: string;
  asset_code?: string;
  asset_issuer?: string;
  parameters?: { type: string; value: string }[];
  asset_balance_changes?: Change[];
};

const ZERO = BigInt(0);
// The most Horizon returns in one answer.
export const HISTORY_LIMIT = 200;

/** Contract address, function name and arguments of a contract call. */
function readCall(r: HorizonRecord): unknown[] {
  try {
    return (r.parameters ?? []).map((p) => scValToNative(xdr.ScVal.fromXDR(p.value, "base64")));
  } catch {
    return [];
  }
}

/** Turns Horizon's records (newest first) into activity, newest first. */
export function toActivity(records: HorizonRecord[], user: string): Activity[] {
  const usdc = assetText(SAVINGS_ASSET);
  const moved = (r: HorizonRecord, side: "from" | "to") =>
    (r.asset_balance_changes ?? [])
      .filter((c) => c.type === "transfer" && c[side] === user && `${c.asset_code}:${c.asset_issuer}` === usdc)
      .reduce((sum, c) => sum + (toStroops(c.amount) ?? ZERO), ZERO);

  const list: Activity[] = [];
  // Newest payment to a shop not yet matched with the withdrawal that came before it.
  let payment: HorizonRecord | null = null;
  for (const r of records) {
    if (!r.transaction_successful) continue;
    if (r.type === "path_payment_strict_receive") {
      if (r.from === user && `${r.asset_code}:${r.asset_issuer}` === GAIAN_ASSET) payment = r;
      continue;
    }
    if (r.type !== "invoke_host_function") continue;
    const [contract, method, ...args] = readCall(r);
    const add = (kind: Activity["kind"], amount: bigint, tx = r) => {
      if (amount > ZERO) list.push({ id: r.id, kind, amount, at: new Date(tx.created_at), txHash: tx.transaction_hash });
    };
    if (contract === SPENDING_RULES_ID && method === "spend" && args[0] === user) {
      add(payment ? "paid" : "set-aside", moved(r, "to"), payment ?? r);
      payment = null;
    } else if (contract === VAULT_ID && method === "deposit") {
      add("added", moved(r, "from"));
    } else if (contract === VAULT_ID && method === "withdraw") {
      add("taken", moved(r, "to"));
    }
  }
  return list;
}

export async function getActivity(user: string): Promise<{ items: Activity[]; complete: boolean }> {
  try {
    const res = await fetch(`${HORIZON_URL}/accounts/${user}/payments?order=desc&limit=${HISTORY_LIMIT}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) return { items: [], complete: true }; // the account is not on testnet yet
    if (!res.ok) throw new Error(String(res.status));
    const records = ((await res.json()) as { _embedded: { records: HorizonRecord[] } })._embedded.records;
    return { items: toActivity(records, user), complete: records.length < HISTORY_LIMIT };
  } catch {
    throw new ContractError("Could not load your activity. Check your connection and try again.");
  }
}

// ---- receipts kept in this browser ----

export type SavedReceipt = { merchantName: string; localAmount: number; localCurrency: string };

const RECEIPTS_KEY = "tilscan-receipts";
const RECEIPTS_MAX = 200;

/** Saved receipts by the payment's transaction hash. */
export function readReceipts(): Record<string, SavedReceipt> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECEIPTS_KEY) ?? "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, SavedReceipt>) : {};
  } catch {
    return {};
  }
}

export function saveReceipt(txHash: string, { merchantName, localAmount, localCurrency }: Quote) {
  const entries = Object.entries(readReceipts()).filter(([hash]) => hash !== txHash);
  entries.push([txHash, { merchantName, localAmount, localCurrency }]);
  try {
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(Object.fromEntries(entries.slice(-RECEIPTS_MAX))));
  } catch {
    // Private mode: the payment still shows, without the shop's name.
  }
}
