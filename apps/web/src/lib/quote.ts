// Shape of a payment quote as the UI uses it. The Gaian client
// (src/server/gaian.ts, not written yet) will map Gaian's response to this.

export const QUOTE_TTL_SECONDS = 120;

export type Quote = {
  quoteId: string;
  merchantName: string;
  localAmount: number;
  localCurrency: string;
  usdcAmount: number; // what the merchant receives, in USDC
  usdcFee: number;
  usdcTotal: number; // what leaves the user's vault
  expiresAt: string; // ISO time
  mock: boolean; // true until the route calls Gaian for real
};

export type QuoteError = { error: string };
