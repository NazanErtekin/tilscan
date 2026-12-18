// Server side of a payment: sealing Gaian orders, checking what the user signed, and
// the relayer that takes money out of savings in fast pay.

import { createHmac, timingSafeEqual } from "node:crypto";
import { Keypair, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { assetText, GAIAN_ASSET, type Order } from "@/lib/payment";
import {
  ContractError,
  getSavingsValue,
  NETWORK_PASSPHRASE,
  QUOTE_ALREADY_USED,
  SAVINGS_ASSET,
  sharesFor,
  spend,
} from "@/lib/soroban";
import { fromStroops, toStroops } from "@/lib/usdc";
import { GaianError, type GaianOrder } from "./gaian";

const HORIZON_URL = "https://horizon-testnet.stellar.org";

/** The request is wrong or too late. Nothing was moved. */
export class PaymentError extends Error {}

// ---- orders ----

/** Gaian's order in our shape, refusing anything we could not pay correctly. */
export function toOrder(g: GaianOrder, quoteId: string, user: string): Order {
  const amount = typeof g.settlementAmount === "string" ? toStroops(g.settlementAmount) : null;
  const expiresAt = Date.parse(g.expiresAt);
  const problem =
    !g.orderId ? "no order id"
    : !StrKey.isValidEd25519PublicKey(g.depositAddress) ? "bad deposit address"
    : !g.memo || Buffer.byteLength(g.memo) > 28 ? "bad memo"
    : !amount ? "bad amount"
    : !Number.isFinite(expiresAt) ? "bad expiry"
    : g.tokenAddress !== undefined && g.tokenAddress !== GAIAN_ASSET ? `unexpected asset ${g.tokenAddress}`
    : null;
  if (problem) throw new GaianError(`Gaian sent an order we cannot pay (${problem}).`, 502, "BAD_RESPONSE");
  return { orderId: g.orderId, quoteId, user, depositAddress: g.depositAddress, memo: g.memo!, amount: fromStroops(amount!), expiresAt };
}

// The server keeps no database, so the browser carries the order between requests. The
// seal makes sure it comes back exactly as Gaian gave it.
const seal = (payload: string) =>
  createHmac("sha256", process.env.GAIAN_API_SECRET ?? "").update("tilscan-order:" + payload).digest();

export function sealOrder(order: Order): string {
  const payload = Buffer.from(JSON.stringify(order)).toString("base64url");
  return `${payload}.${seal(payload).toString("base64url")}`;
}

export function openOrder(token: unknown): Order {
  const bad = new PaymentError("This payment is not valid. Scan the code again.");
  if (!process.env.GAIAN_API_SECRET || typeof token !== "string") throw bad;
  const [payload, mac = ""] = token.split(".");
  const given = Buffer.from(mac, "base64url");
  const expected = seal(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw bad;
  return JSON.parse(Buffer.from(payload, "base64url").toString()) as Order;
}

/** A way to change savings USDC into `amount` of Gaian's USDC for at most `amount`. */
export async function findPath(amount: string): Promise<string[]> {
  const [code, issuer] = GAIAN_ASSET.split(":");
  const query = new URLSearchParams({
    source_assets: assetText(SAVINGS_ASSET),
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: code,
    destination_asset_issuer: issuer,
    destination_amount: amount,
  });
  type Hop = { asset_type: string; asset_code?: string; asset_issuer?: string };
  type Found = { source_amount: string; path: Hop[] };
  let records: Found[];
  try {
    const res = await fetch(`${HORIZON_URL}/paths/strict-receive?${query}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(String(res.status));
    records = ((await res.json()) as { _embedded: { records: Found[] } })._embedded.records;
  } catch {
    throw new PaymentError("Could not reach the Stellar network. Try again in a moment.");
  }
  const max = toStroops(amount)!;
  const affordable = records.filter((r) => (toStroops(r.source_amount) ?? max + BigInt(1)) <= max);
  // A direct exchange depends on one pool only, so prefer it over a cheaper detour.
  const best = affordable.find((r) => r.path.length === 0) ?? affordable[0];
  if (!best) throw new PaymentError("USDC can't be exchanged for this payment right now. Try again later.");
  return best.path.map((h) => (h.asset_type === "native" ? "native" : `${h.asset_code}:${h.asset_issuer}`));
}

// ---- the signed payment ----

/** The user's signed payment, once it is certain that it pays exactly this order. */
export function openPayment(xdr: unknown, order: Order): Transaction {
  const bad = new PaymentError("The signed payment does not match this order. Nothing was sent.");
  let tx: Transaction;
  try {
    const parsed = TransactionBuilder.fromXDR(String(xdr), NETWORK_PASSPHRASE);
    if (!(parsed instanceof Transaction)) throw bad;
    tx = parsed;
  } catch {
    throw bad;
  }
  const op = tx.operations[0];
  const memo = tx.memo.value;
  const maxTime = Number(tx.timeBounds?.maxTime ?? 0);
  const matches =
    tx.source === order.user &&
    tx.operations.length === 1 &&
    op.type === "pathPaymentStrictReceive" &&
    (op.source === undefined || op.source === order.user) &&
    op.destination === order.depositAddress &&
    assetText(op.sendAsset) === assetText(SAVINGS_ASSET) &&
    assetText(op.destAsset) === GAIAN_ASSET &&
    toStroops(op.destAmount) === toStroops(order.amount) &&
    tx.memo.type === "text" &&
    memo !== null &&
    Buffer.from(memo as string | Uint8Array).toString() === order.memo &&
    maxTime > 0 &&
    maxTime * 1000 <= order.expiresAt;
  if (!matches) throw bad;
  const key = Keypair.fromPublicKey(order.user);
  const hash = tx.hash();
  if (!tx.signatures.some((s) => key.verify(hash, s.signature))) throw bad;
  return tx;
}

// ---- relayer ----

export const hasRelayer = () => !!process.env.RELAYER_SECRET_KEY;

// The relayer's transactions carry consecutive sequence numbers, so run them one by one.
let queue: Promise<unknown> = Promise.resolve();

/** Fast pay: takes the order's amount out of savings. Repeating it never withdraws twice. */
export function withdrawForOrder(order: Order): Promise<bigint> {
  const run = async () => {
    const relayer = Keypair.fromSecret(process.env.RELAYER_SECRET_KEY!);
    const usdc = toStroops(order.amount)!;
    const attempt = async () => {
      const savings = await getSavingsValue(order.user);
      // Too little left is also what a repeat sees after a first call that worked, so let
      // the contract decide: it checks the quote id before the shares.
      const shares = sharesFor(usdc, savings) ?? (savings.shares > BigInt(0) ? savings.shares : BigInt(1));
      return spend(
        { user: order.user, shares, usdc, quoteId: order.quoteId, fastPay: true, source: relayer.publicKey() },
        async (xdr) => {
          const tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
          tx.sign(relayer);
          return tx.toXDR();
        },
      );
    };
    const settle = (e: unknown): bigint => {
      if (e instanceof ContractError && e.code === QUOTE_ALREADY_USED) return usdc;
      throw e;
    };
    try {
      return await attempt();
    } catch (e) {
      // Another server instance may have used the same sequence number: try once more. The
      // contract refuses a second withdrawal for the same quote, so this cannot double up.
      if (e instanceof ContractError && e.code === undefined && !e.uncertain) return attempt().catch(settle);
      return settle(e);
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}
