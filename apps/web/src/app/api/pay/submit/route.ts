import type { ApiError, Order, SubmitResponse } from "@/lib/payment";
import { loadAccount, sendTx, txHash, waitForTx } from "@/lib/soroban";
import { getOrder, verifyOrder } from "@/server/gaian";
import { openOrder, openPayment, PaymentError } from "@/server/payments";

// POST /api/pay/submit  { token: string, xdr: string }  ->  SubmitResponse
//
// Sends the signed payment, reports it to Gaian and says how far it got. The browser
// repeats the same call until the answer is final. Repeating is safe: it is always the
// same transaction, and the network takes a transaction once.

export const maxDuration = 60;

const WAIT_MS = 20_000;
const COMPLETED = 10;
const ENDED_UNPAID = new Set([20, 21]); // failed, cancelled
const UNDER_WAY = new Set([2, 3, 4]); // payment received, queued, processing

async function settle(order: Order, hash: string): Promise<SubmitResponse["state"]> {
  const read = async () => (await getOrder(order.orderId)).status;
  let status = await read();
  if (status !== COMPLETED && !ENDED_UNPAID.has(status) && !UNDER_WAY.has(status)) {
    if ((await verifyOrder(order.orderId, hash)).status === 2) return "refused";
    status = await read();
  }
  return status === COMPLETED ? "paid" : ENDED_UNPAID.has(status) ? "refused" : "settling";
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; xdr?: unknown } | null;
  let order, tx;
  try {
    order = openOrder(body?.token);
    tx = openPayment(body?.xdr, order);
  } catch (e) {
    const error = e instanceof PaymentError ? e.message : "The payment request is not valid.";
    return Response.json({ error } satisfies ApiError, { status: 400 });
  }
  const hash = txHash(tx);
  const maxTime = Number(tx.timeBounds!.maxTime);
  const answer = (state: SubmitResponse["state"]) => Response.json({ state, hash } satisfies SubmitResponse);

  let outcome = await waitForTx(hash, maxTime, 0);
  if (outcome.state === "unknown") {
    const sent = await sendTx(tx);
    outcome = await waitForTx(hash, maxTime, sent === "sent" ? WAIT_MS : sent === "refused" ? 5_000 : 0);
    if (sent === "refused" && outcome.state === "unknown") {
      // Refused either because it can't work, or because it just landed and this node has
      // not caught up. Only an unused sequence number proves the first; otherwise keep
      // asking until the payment shows up or runs out of time.
      const account = await loadAccount(order.user).catch(() => null);
      if (account && BigInt(account.sequenceNumber()) < BigInt(tx.sequence)) return answer("failed");
    }
  }
  if (outcome.state === "unknown") return answer("settling");
  if (outcome.state !== "success") return answer("failed");
  try {
    return answer(await settle(order, hash));
  } catch (e) {
    // The payment landed. Trouble asking Gaian about it must not look like a failure.
    console.error("Could not read the order from Gaian:", e instanceof Error ? e.message : e);
    return answer("settling");
  }
}
