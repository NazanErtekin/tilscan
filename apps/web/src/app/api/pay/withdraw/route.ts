import type { ApiError } from "@/lib/payment";
import { ContractError, loadAccount } from "@/lib/soroban";
import { hasRelayer, openOrder, openPayment, PaymentError, withdrawForOrder } from "@/server/payments";

// POST /api/pay/withdraw  { token: string, xdr: string }  ->  { withdrawn: string }
//
// Fast pay: the relayer takes the order's amount out of savings into the user's wallet.
// It asks for the payment the user already signed, which proves they want to pay this
// order: without it anyone could trigger withdrawals for someone else.

export const maxDuration = 60;

// Enough for the withdrawal and then the payment to land before the order expires.
const MIN_TIME_LEFT_MS = 25_000;

const fail = (error: string, status: number, uncertain = false) =>
  Response.json({ error, uncertain } satisfies ApiError, { status });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; xdr?: unknown } | null;
  try {
    const order = openOrder(body?.token);
    const tx = openPayment(body?.xdr, order);
    if (!hasRelayer()) return fail("Fast pay is not set up on this server.", 503);
    if (order.expiresAt - Date.now() < MIN_TIME_LEFT_MS) return fail("This price ran out of time. Get a new one.", 409);
    const account = await loadAccount(order.user);
    if (BigInt(account.sequenceNumber()) + BigInt(1) !== BigInt(tx.sequence)) {
      return fail("Your wallet sent something else in the meantime. Try again.", 409);
    }
    return Response.json({ withdrawn: (await withdrawForOrder(order)).toString() });
  } catch (e) {
    if (e instanceof PaymentError) return fail(e.message, 400);
    if (e instanceof ContractError) return fail(e.message, 409, e.uncertain);
    console.error("Withdrawal failed:", e);
    return fail("Could not take the money out of savings.", 500, true);
  }
}
