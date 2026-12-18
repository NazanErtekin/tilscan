// Turns Gaian's quote and errors into what the payer sees. Kept out of the route file
// (route files may only export HTTP handlers) so it can be tested on its own.

import { QUOTE_TTL_SECONDS, type Quote } from "@/lib/quote";
import { fromStroops, toStroops } from "@/lib/usdc";
import { GaianError, type GaianQuote } from "./gaian";

/** Gaian's quote in the UI's shape. Amounts stay exact via 7-decimal integers. */
export function toQuote(g: GaianQuote, fallbackMerchant?: string): Quote {
  const bad = () => new GaianError("Gaian sent an amount we could not read.", 502, "BAD_RESPONSE");
  // JSON null counts as absent; anything that is not a string is unreadable.
  const amount = (v: unknown): bigint | null | undefined =>
    v === undefined || v === null ? undefined : typeof v === "string" ? toStroops(v) : null;
  const total = amount(g.settlementAmount) ?? null;
  if (total === null) throw bad();
  // Docs: settlementAmount = settlementBaseUsd + protocolFeeUsd + minimumFeeUsd + tenantFeeUsd.
  // Use the base when given, else add up the fees; never show a fee of 0 by accident.
  let fee: bigint;
  const base = amount(g.settlementBaseUsd);
  if (base !== undefined) {
    if (base === null || base > total) throw bad();
    fee = total - base;
  } else {
    const parts = [g.protocolFeeUsd, g.minimumFeeUsd, g.tenantFeeUsd].map((v) => {
      const a = amount(v);
      return a === undefined ? BigInt(0) : a; // absent fee = 0, unreadable fee stays null
    });
    if (parts.some((p) => p === null)) throw bad();
    fee = parts.reduce<bigint>((a, b) => a + (b as bigint), BigInt(0));
    if (fee > total) throw bad();
  }
  const expires = Date.parse(g.expiresAt);
  return {
    quoteId: g.quoteId,
    merchantName: g.qrInfo?.beneficiaryName || fallbackMerchant || "Unknown merchant",
    localAmount: g.fiatAmount,
    localCurrency: g.fiatCurrency,
    usdcAmount: Number(fromStroops(total - fee)),
    usdcFee: Number(fromStroops(fee)),
    usdcTotal: Number(fromStroops(total)),
    usdcTotalExact: fromStroops(total),
    rate: g.exchangeRate && Number.isFinite(Number(g.exchangeRate)) ? Number(g.exchangeRate) : undefined,
    // Gaian documents 120 s; if expiresAt is missing or odd, assume that.
    expiresAt: Number.isFinite(expires)
      ? new Date(expires).toISOString()
      : new Date(Date.now() + QUOTE_TTL_SECONDS * 1000).toISOString(),
    mock: false,
  };
}

/** A Gaian failure as a message for the payer. Credentials problems are ours, not theirs. */
export function explain(e: unknown): { message: string; status: number; code?: "unsupported" } {
  if (!(e instanceof GaianError)) return { message: "Could not get a quote. Try again.", status: 502 };
  if (e.status === 401 || e.status === 403) {
    if (e.code === "USER_NOT_ELIGIBLE") return { message: "This account is not approved to pay in this country yet.", status: 403 };
    console.error("Gaian rejected our credentials:", e.status, e.code, e.message);
    return { message: "The payment provider is not available right now.", status: 502 };
  }
  if (e.status === 404 || e.code === "CONFIG") {
    // Our test user id or setup is wrong; the payer cannot fix that.
    console.error("Gaian setup problem:", e.status, e.code, e.message);
    return { message: "The payment provider is not available right now.", status: 502 };
  }
  if (e.status === 429) return { message: "Too many requests. Wait a few seconds and try again.", status: 429 };
  if (e.status >= 500) {
    console.error("Gaian unavailable:", e.status, e.code, e.message);
    return { message: "The payment provider is not available right now. Try again soon.", status: 502 };
  }
  if (e.code === "BAD_RESPONSE" || /VALIDATION/.test(e.code ?? "")) {
    // We sent something Gaian's schema rejects (or it sent something odd): our bug, not the payer's.
    console.error("Gaian request/response problem:", e.status, e.code, e.message);
    return { message: "Could not get a quote for this QR code. Try again.", status: 502 };
  }
  // Gaian could not read the code, or it is from a market we cannot pay.
  if (/^(QR_|COUNTRY_)/.test(e.code ?? "")) return { message: e.message, status: 422, code: "unsupported" };
  // Other 4xx are about the QR or amount (e.g. "Amount must be at least 10,000 VND"):
  // Gaian's own message is specific and safe to show.
  return { message: e.message, status: 422 };
}
