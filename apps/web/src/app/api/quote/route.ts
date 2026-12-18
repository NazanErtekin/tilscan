import { isValidAmount } from "@/lib/amount";
import { summarizeEmv } from "@/lib/emv";
import { QUOTE_TTL_SECONDS, type Quote, type QuoteError } from "@/lib/quote";

// POST /api/quote  { qr: string, amount?: number }
//
// MOCK: until src/server/gaian.ts exists, this builds a fake quote from the QR
// itself so the scan and confirm screens can be built and demoed. Replace the
// body of mockQuote() with the Gaian call; the response shape stays the same.

// Rough local units per 1 USD, for the mock only.
const MOCK_RATES: Record<string, number> = { VND: 26000, BRL: 5.4, PHP: 58, ARS: 1450, MXN: 18.5 };
const MOCK_FEE_RATE = 0.005;

const fail = (error: string, status: number) => Response.json({ error } satisfies QuoteError, { status });

export async function POST(request: Request) {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return fail("Request body must be JSON.", 400);
  }
  if (!parsed || typeof parsed !== "object") return fail("Request body must be a JSON object.", 400);
  const body = parsed as { qr?: unknown; amount?: unknown };

  const qr = typeof body.qr === "string" ? body.qr.trim() : "";
  if (!qr) return fail("No QR code was sent.", 400);

  const emv = summarizeEmv(qr);
  if (!emv) return fail("This is not a payment QR code.", 422);
  if (!emv.crcValid) return fail("The QR code is damaged (checksum does not match).", 422);
  if (emv.problem) return fail(emv.problem, 422);

  const currency = emv.currency ?? "";
  const rate = Object.hasOwn(MOCK_RATES, currency) ? MOCK_RATES[currency] : undefined;
  if (!rate) return fail(`Currency ${currency || "unknown"} is not supported.`, 422);

  // Dynamic QRs carry the amount (tag 54); static ones need the user to type it.
  const amount = emv.amount ?? (typeof body.amount === "number" ? body.amount : NaN);
  if (!isValidAmount(amount, currency)) {
    return fail(
      currency === "VND"
        ? "Enter a whole amount above zero."
        : "Enter an amount above zero with at most two decimals.",
      422,
    );
  }

  return Response.json(mockQuote(emv.merchantName ?? "Unknown merchant", amount, currency, rate));
}

function mockQuote(merchantName: string, localAmount: number, localCurrency: string, rate: number): Quote {
  const usdcAmount = round(localAmount / rate);
  const usdcFee = round(Math.max(usdcAmount * MOCK_FEE_RATE, 0.01));
  return {
    quoteId: `mock_${crypto.randomUUID()}`,
    merchantName,
    localAmount,
    localCurrency,
    usdcAmount,
    usdcFee,
    usdcTotal: round(usdcAmount + usdcFee),
    expiresAt: new Date(Date.now() + QUOTE_TTL_SECONDS * 1000).toISOString(),
    mock: true,
  };
}

// Rounds up to the cent. toFixed(6) first drops float noise, so 0.05 + 0.01
// (= 0.060000000000000005) gives 0.06, not 0.07.
// USDC has 7 decimals on Stellar; 2 is enough for display and the mock.
const round = (n: number) => Math.ceil(Number((n * 100).toFixed(6))) / 100;
