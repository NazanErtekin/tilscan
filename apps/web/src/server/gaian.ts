// Server-only client for the Gaian V2 API (https://developer.gaian.network/v2).
// Never import this from a "use client" file: it reads the API secret.
//
// Auth (docs: /v2/authentication): every request carries X-Gaian-Key, X-Gaian-Timestamp
// (Unix seconds), X-Request-ID (fresh UUID, not signed) and X-Gaian-Signature =
// base64url(HMAC-SHA256(secret, apiKey + METHOD + path + query + body + timestamp)),
// with "=" padding kept. The body is canonical JSON: top-level keys sorted, no spaces,
// and exactly that string is sent.

import { createHmac, randomUUID } from "node:crypto";

/** Stellar in Gaian's chain ids. Stellar settles in USDC only. */
export const STELLAR_CHAIN_ID = 148;

export class GaianError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Config = { baseUrl: string; apiKey: string; secret: string };

function config(): Config {
  const baseUrl = process.env.GAIAN_BASE_URL;
  const apiKey = process.env.GAIAN_API_KEY;
  const secret = process.env.GAIAN_API_SECRET;
  if (!baseUrl || !apiKey || !secret) {
    throw new GaianError("Gaian is not configured (GAIAN_BASE_URL, GAIAN_API_KEY, GAIAN_API_SECRET).", 500, "CONFIG");
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, secret };
}

export function isGaianConfigured(): boolean {
  return !!(process.env.GAIAN_BASE_URL && process.env.GAIAN_API_KEY && process.env.GAIAN_API_SECRET);
}

/** Top-level keys sorted, compact; undefined values dropped (JSON.stringify drops them too). */
export function canonicalJson(body: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(body).sort()) if (body[k] !== undefined) sorted[k] = body[k];
  return JSON.stringify(sorted);
}

/** base64url WITH "=" padding: Node's digest("base64url") drops it and Gaian then answers 401. */
export function sign(secret: string, message: string): string {
  return createHmac("sha256", secret).update(message).digest("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

/**
 * Calls Gaian. `retry` allows one more attempt after a network failure or a 502/503/504;
 * only for calls that are safe to repeat (never for placing an order: a quote is single-use).
 */
async function request<T>(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
  retry = false,
): Promise<T> {
  try {
    return await requestOnce<T>(method, path, body);
  } catch (e) {
    const transient = e instanceof GaianError && (e.code === "NETWORK" || [502, 503, 504].includes(e.status));
    if (!retry || !transient) throw e;
    await new Promise((r) => setTimeout(r, 800));
    return requestOnce<T>(method, path, body);
  }
}

async function requestOnce<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  const { baseUrl, apiKey, secret } = config();
  const [pathOnly, query = ""] = path.split("?");
  const bodyText = body ? canonicalJson(body) : "";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = sign(secret, apiKey + method + pathOnly + query + bodyText + timestamp);

  let res: Response;
  let text: string;
  try {
    res = await fetch(baseUrl + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "vault2qr/0.1",
        "X-Gaian-Key": apiKey,
        "X-Gaian-Signature": signature,
        "X-Gaian-Timestamp": timestamp,
        "X-Request-ID": randomUUID(),
      },
      body: body ? bodyText : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    // Reading the body can also time out or drop, so it belongs to the same network step.
    text = await res.text();
  } catch (e) {
    const inner = e instanceof Error && e.cause instanceof Error ? ` <- ${(e.cause as Error & { code?: string }).code ?? ""} ${e.cause.message}` : "";
    const cause = e instanceof Error ? `${e.name}: ${e.message}${inner}` : String(e);
    throw new GaianError(`Could not reach Gaian (${cause}).`, 503, "NETWORK");
  }

  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }

  if (!res.ok) {
    // Two error shapes: { success:false, error:{ code, message, details } } and, from the
    // auth layer, { message }. Anything else (e.g. a firewall page) is reported by status.
    const env = json as { error?: { code?: string; message?: string; details?: unknown }; message?: string } | undefined;
    const message = env?.error?.message ?? env?.message ?? `Gaian answered ${res.status}.`;
    throw new GaianError(message, res.status, env?.error?.code, env?.error?.details);
  }
  const data = (json as { data?: T } | undefined)?.data;
  if (data === undefined) throw new GaianError("Gaian sent an unexpected response.", 502, "BAD_RESPONSE");
  return data;
}

// ---- Payments ----

export type ParsedQr = {
  isValid: boolean;
  country?: string;
  qrProvider?: string;
  amount?: number | null;
  currency?: string;
  beneficiaryName?: string;
  bankName?: string;
};

export function parseQr(qrString: string, userId?: string): Promise<ParsedQr> {
  return request("POST", "/api/v2/parseQr", { qrString, userId }, true);
}

export type GaianQuote = {
  quoteId: string;
  fiatAmount: number;
  fiatCurrency: string;
  settlementAmount: string; // USDC the payer sends, fees included
  settlementCurrency: string;
  settlementBaseUsd?: string;
  protocolFeeUsd?: string;
  minimumFeeUsd?: string;
  tenantFeeUsd?: string;
  exchangeRate?: string;
  expiresAt: string;
  qrInfo?: { beneficiaryName?: string; bankName?: string } & Record<string, unknown>;
};

export function createQuote(input: {
  qrString: string;
  amount: number;
  userId: string;
  fromAddress?: string;
}): Promise<GaianQuote> {
  return request("POST", "/api/v2/quote", {
    qrString: input.qrString,
    amount: input.amount,
    chainId: STELLAR_CHAIN_ID,
    settlementCurrency: "USDC",
    userId: input.userId,
    fromAddress: input.fromAddress,
  }, true); // an unused quote simply expires, so asking again is harmless
}

export type GaianOrder = {
  orderId: string;
  status: number;
  statusLabel: string;
  depositAddress: string;
  encodedTransaction: string; // unsigned Stellar tx, base64 XDR, memo already set
  memo?: string;
  expiresAt: string;
  settlementAmount: string;
  tokenAddress?: string; // "USDC:G..." on Stellar
};

export function placeOrder(quoteId: string): Promise<GaianOrder> {
  return request("POST", "/api/v2/orders", { quoteId }); // no retry: the quote is consumed
}

export type VerifyResult = {
  orderId: string;
  status: 0 | 1 | 2; // pending / verified / failed; HTTP 200 in all three cases
  statusLabel: string;
  message?: string;
  reasonCode?: string;
};

export function verifyOrder(orderId: string, transactionHash: string): Promise<VerifyResult> {
  // Gaian asks to resubmit the same hash while pending, so repeating is safe.
  return request("POST", `/api/v2/orders/${encodeURIComponent(orderId)}/verify`, { transactionHash }, true);
}

/** 10 completed, 20 failed, 21 cancelled, 22 expired are final; poll until one of them. */
export const FINAL_ORDER_STATUSES = new Set([10, 20, 21, 22]);

export type OrderStatus = {
  orderId: string;
  status: number;
  statusLabel: string;
  transactionHash?: string;
  fiatAmount?: number;
  fiatCurrency?: string;
  settlementAmount?: string;
  updatedAt?: string;
};

export function getOrder(orderId: string): Promise<OrderStatus> {
  return request("GET", `/api/v2/orders/${encodeURIComponent(orderId)}`, undefined, true);
}

// ---- Users ----

export type MarketStatus = { status: "APPROVED" | "PENDING" | "NOT_STARTED" | "REJECTED"; rejectReason?: string };

export function getUserMarkets(userId: string): Promise<{ markets: Record<string, MarketStatus> }> {
  return request("GET", `/api/v2/users/${encodeURIComponent(userId)}/markets`, undefined, true);
}
