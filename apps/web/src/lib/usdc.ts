// USDC on Stellar has 7 decimals. Contracts take i128 "stroops"; the UI shows dollars.

export const USDC_DECIMALS = 7;
const SCALE = BigInt(10 ** USDC_DECIMALS);

// Keeps i128 math far from overflow and matches the quote API's cap.
export const MAX_USDC = BigInt("1000000000000") * SCALE;

/**
 * "12.5" -> 125000000n. Null when the text is not a plain non-negative amount.
 * A comma is read as a decimal point only with one or two digits after it ("50,25");
 * "1,000" is refused rather than read as 1.
 */
export function toStroops(text: string): bigint | null {
  let t = text.trim();
  if (t.includes(",")) {
    if (!/^\d+,\d{1,2}$/.test(t)) return null;
    t = t.replace(",", ".");
  }
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(t);
  if (!m) return null;
  const value = BigInt(m[1]) * SCALE + BigInt((m[2] ?? "").padEnd(USDC_DECIMALS, "0"));
  return value > MAX_USDC ? null : value;
}

/** 125000000n -> "12.5". Never uses floats, so large values stay exact. */
export function fromStroops(value: bigint): string {
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}
