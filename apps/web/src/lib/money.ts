// Money formatting as the design writes it: "$2.50", "65,000 ₫", "₱580", "R$ 27,00", "S/ 7.40".

const LOCAL: Record<string, { symbol: string; after?: boolean; locale: string; decimals: number }> = {
  VND: { symbol: "₫", after: true, locale: "en-US", decimals: 0 },
  PHP: { symbol: "₱", locale: "en-US", decimals: 0 },
  BRL: { symbol: "R$ ", locale: "pt-BR", decimals: 2 },
  PEN: { symbol: "S/ ", locale: "en-US", decimals: 2 },
  ARS: { symbol: "AR$ ", locale: "es-AR", decimals: 2 },
  THB: { symbol: "฿", locale: "en-US", decimals: 2 },
  IDR: { symbol: "Rp ", locale: "id-ID", decimals: 0 },
  COP: { symbol: "COL$ ", locale: "es-CO", decimals: 0 },
};

/** Local money, e.g. formatLocal(65000, "VND") -> "65,000 ₫". Unknown codes get "123.45 XYZ". */
export function formatLocal(amount: number, currency: string): string {
  const c = LOCAL[currency];
  if (!c) return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
  // Show decimals only when the amount has some, except currencies always written with cents.
  const decimals = c.decimals === 0 && !Number.isInteger(amount) ? 2 : c.decimals;
  const n = amount.toLocaleString(c.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return c.after ? `${n} ${c.symbol}` : `${c.symbol}${n}`;
}

/** Dollars with exactly `decimals` places, rounded UP so a price is never understated. */
export function formatUsdUp(amount: number, decimals = 2): string {
  const f = 10 ** decimals;
  const up = Math.ceil(Number((amount * f).toFixed(6))) / f;
  return "$" + up.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/**
 * USDC stroops (7 decimals) as dollars, cut DOWN to `decimals` places. For what the user
 * has or may still spend, so the screen never promises a cent the contract would refuse.
 */
export function formatStroopsDown(stroops: bigint, decimals = 2): string {
  const zero = BigInt(0);
  const v = stroops < zero ? zero : stroops;
  const cut = v / BigInt(10 ** (7 - decimals)); // bigint division floors for v >= 0
  return formatUsd(Number(cut) / 10 ** decimals, decimals);
}

/** Dollars rounded normally, for balances and limits. */
export function formatUsd(amount: number, decimals = 2): string {
  return "$" + amount.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
