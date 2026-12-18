// Currencies written without decimals; separators in them can only be thousands.
export const ZERO_DECIMAL = new Set(["VND", "IDR"]);

// Far above any real QR payment, low enough that USDC math stays finite and exact to the cent.
export const MAX_LOCAL_AMOUNT = 1_000_000_000_000;

/** True when n is a payable amount in this currency: above zero, under the cap, right decimals. */
export function isValidAmount(n: number, currency?: string): boolean {
  if (!Number.isFinite(n) || n <= 0 || n > MAX_LOCAL_AMOUNT) return false;
  if (currency && ZERO_DECIMAL.has(currency)) return Number.isInteger(n);
  // At most two decimals: n must survive rounding to cents unchanged. This also refuses
  // anything below 0.01 (it rounds to 0), and unlike an n * 100 tolerance check it stays
  // correct for large amounts.
  return Number(n.toFixed(2)) === n;
}

/** Reads a typed amount. Returns null when it is ambiguous or not payable. */
export function parseAmount(text: string, currency?: string): number | null {
  const t = text.replace(/\s/g, "");
  let n: number;
  if (currency && ZERO_DECIMAL.has(currency)) {
    // Plain digits, or thousands groups that all use the same separator: 85000, 1.500.000, 1,500,000.
    // "1000.000" and "1000,500" are refused.
    if (!/^(\d+|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(t)) return null;
    n = Number(t.replace(/[.,]/g, ""));
  } else {
    // One optional decimal separator with at most two digits; "1,500" is refused, not read as 1.5.
    if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
    n = Number(t.replace(",", "."));
  }
  return isValidAmount(n, currency) ? n : null;
}
