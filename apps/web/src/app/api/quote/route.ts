import { StrKey } from "@stellar/stellar-sdk";
import { isValidAmount, ZERO_DECIMAL } from "@/lib/amount";
import { summarizeEmv } from "@/lib/emv";
import { QUOTE_TTL_SECONDS, type Quote, type QuoteError } from "@/lib/quote";
import { createQuote, isGaianConfigured } from "@/server/gaian";
import { explain, toQuote } from "@/server/quote-mapping";

// POST /api/quote  { qr: string, amount?: number, user?: string }
//
// Checks the QR locally (structure, checksum, amount), then asks Gaian for a quote.
// When Gaian is not configured (no keys in .env.local) it answers with a mock quote,
// marked mock: true, so the screens still work.

// Settlement markets Gaian supports (docs: /v2/supported-countries).
const GAIAN_CURRENCIES = new Set(["VND", "PHP", "BRL", "ARS", "PEN", "THB", "IDR", "COP"]);

// Rough local units per 1 USD, for the mock only. Same currencies as Gaian, so a QR
// that works in mock mode also works once keys are added.
const MOCK_RATES: Record<string, number> = {
  VND: 26000,
  PHP: 58,
  BRL: 5.4,
  ARS: 1450,
  PEN: 3.7,
  THB: 34,
  IDR: 16500,
  COP: 4000,
};
const MOCK_FEE_RATE = 0.005;

const fail = (error: string, status: number, code?: QuoteError["code"]) =>
  Response.json({ error, code } satisfies QuoteError, { status });

export async function POST(request: Request) {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return fail("Request body must be JSON.", 400);
  }
  if (!parsed || typeof parsed !== "object") return fail("Request body must be a JSON object.", 400);
  const body = parsed as { qr?: unknown; amount?: unknown; user?: unknown };

  const qr = typeof body.qr === "string" ? body.qr.trim() : "";
  if (!qr) return fail("No QR code was sent.", 400);

  // The payer's account: Gaian then only accepts the payment from this address.
  const user = typeof body.user === "string" ? body.user : undefined;
  if (user !== undefined && !StrKey.isValidEd25519PublicKey(user)) return fail("The wallet address is not valid.", 400);

  const emv = summarizeEmv(qr);
  if (!emv) return fail("This is not a payment QR code.", 422, "unsupported");
  if (!emv.crcValid) return fail("The QR code is damaged (checksum does not match).", 422, "unsupported");
  if (emv.problem) return fail(emv.problem, 422, "unsupported");

  // Keys present means live: a missing user id is then a setup error, never a silent mock.
  const live = isGaianConfigured();
  const userId = process.env.GAIAN_TEST_USER_ID;
  if (live && !userId) {
    console.error("Gaian setup problem: GAIAN_TEST_USER_ID is not set.");
    return fail("The payment provider is not available right now.", 502);
  }
  const currency = emv.currency ?? "";
  const supported = live ? GAIAN_CURRENCIES.has(currency) : Object.hasOwn(MOCK_RATES, currency);
  if (!supported) return fail(`Currency ${currency || "unknown"} is not supported.`, 422, "unsupported");

  // Dynamic QRs carry the amount (tag 54); static ones need the user to type it.
  const amount = emv.amount ?? (typeof body.amount === "number" ? body.amount : NaN);
  if (!isValidAmount(amount, currency)) {
    return fail(
      ZERO_DECIMAL.has(currency)
        ? "Enter a whole amount above zero."
        : "Enter an amount above zero with at most two decimals.",
      422,
    );
  }

  if (!live) {
    return Response.json(mockQuote(emv.merchantName ?? "Unknown merchant", amount, currency, MOCK_RATES[currency]));
  }

  try {
    const g = await createQuote({ qrString: qr, amount, userId: userId!, fromAddress: user });
    return Response.json(toQuote(g, emv.merchantName));
  } catch (e) {
    const { message, status, code } = explain(e);
    return fail(message, status, code);
  }
}

function mockQuote(merchantName: string, localAmount: number, localCurrency: string, rate: number): Quote {
  const usdcAmount = round(localAmount / rate);
  const usdcFee = round(Math.max(usdcAmount * MOCK_FEE_RATE, 0.01));
  const usdcTotal = round(usdcAmount + usdcFee);
  return {
    quoteId: `mock_${crypto.randomUUID()}`,
    merchantName,
    localAmount,
    localCurrency,
    usdcAmount,
    usdcFee,
    usdcTotal,
    usdcTotalExact: usdcTotal.toFixed(7),
    rate,
    expiresAt: new Date(Date.now() + QUOTE_TTL_SECONDS * 1000).toISOString(),
    mock: true,
  };
}

// Rounds up to the cent. toFixed(6) first drops float noise, so 0.05 + 0.01
// (= 0.060000000000000005) gives 0.06, not 0.07.
const round = (n: number) => Math.ceil(Number((n * 100).toFixed(6))) / 100;
