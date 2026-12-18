// Shape of a payment quote as the UI uses it. /api/quote maps Gaian's response
// (src/server/gaian.ts) to this, or builds a mock one when Gaian is not configured.

export const QUOTE_TTL_SECONDS = 120;

export type Quote = {
  quoteId: string;
  merchantName: string;
  localAmount: number;
  localCurrency: string;
  usdcAmount: number; // what the merchant receives, in USDC
  usdcFee: number;
  usdcTotal: number; // what leaves the user's vault
  usdcTotalExact: string; // same, as the 7-decimal string Gaian quoted, for the on-chain spend
  expiresAt: string; // ISO time
  mock: boolean; // true when made up locally because Gaian is not configured
};

export type QuoteError = { error: string };
