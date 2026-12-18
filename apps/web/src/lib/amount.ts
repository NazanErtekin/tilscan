// Currencies written without decimals; separators in them can only be thousands.
export const ZERO_DECIMAL = new Set(["VND"]);

/** Reads a typed amount. Returns null when it is ambiguous or not above zero. */
export function parseAmount(text: string, currency?: string): number | null {
  const t = text.replace(/\s/g, "");
  let n: number;
  if (currency && ZERO_DECIMAL.has(currency)) {
    if (!/^\d{1,3}([.,]?\d{3})*$/.test(t)) return null;
    n = Number(t.replace(/[.,]/g, ""));
  } else {
    // One optional decimal separator with at most two digits; "1,500" is refused, not read as 1.5.
    if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
    n = Number(t.replace(",", "."));
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}
