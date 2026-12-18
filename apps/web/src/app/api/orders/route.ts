import { StrKey } from "@stellar/stellar-sdk";
import type { ApiError, OrderResponse } from "@/lib/payment";
import { GaianError, isGaianConfigured, placeOrder } from "@/server/gaian";
import { findPath, hasRelayer, PaymentError, sealOrder, toOrder } from "@/server/payments";
import { explain } from "@/server/quote-mapping";

// POST /api/orders  { quoteId: string, user: string }
//
// Turns an accepted quote into a Gaian order and returns what the browser needs to build
// the payment. Moves no money: an order nobody pays simply expires.

const fail = (error: string, status: number) => Response.json({ error } satisfies ApiError, { status });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { quoteId?: unknown; user?: unknown } | null;
  const { quoteId, user } = body ?? {};
  if (typeof quoteId !== "string" || !quoteId || typeof user !== "string" || !StrKey.isValidEd25519PublicKey(user)) {
    return fail("The payment request is not valid.", 400);
  }
  if (!isGaianConfigured()) return fail("This server has no Gaian keys, so it can only show test prices.", 503);

  try {
    const order = toOrder(await placeOrder(quoteId), quoteId, user);
    const path = await findPath(order.amount);
    return Response.json({ order, token: sealOrder(order), path, fastPay: hasRelayer() } satisfies OrderResponse);
  } catch (e) {
    if (e instanceof PaymentError) return fail(e.message, 503);
    if (e instanceof GaianError && e.status === 409) return fail("This price has expired. Get a new one.", 409);
    const { message, status } = explain(e);
    return fail(message, status);
  }
}
