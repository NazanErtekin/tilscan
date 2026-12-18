// Minimal parser for EMVCo merchant-presented QR payloads (VietQR, PIX, QR Ph).
// Used only to check a scanned string looks like a payment QR and to show a
// preview. Gaian does the authoritative decoding when it builds the quote.

export type EmvField = { id: string; value: string };

export type EmvSummary = {
  merchantName?: string;
  merchantCity?: string;
  amount?: number; // tag 54; undefined when absent, empty or not above zero (static QR)
  currency?: string; // ISO 4217 alpha code when known, else the numeric code
  countryCode?: string;
  crcValid: boolean;
};

const CURRENCIES: Record<string, string> = {
  "704": "VND",
  "986": "BRL",
  "608": "PHP",
  "032": "ARS",
  "484": "MXN",
  "840": "USD",
};

export function parseTlv(payload: string): EmvField[] | null {
  const fields: EmvField[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const id = payload.slice(i, i + 2);
    const lenText = payload.slice(i + 2, i + 4);
    // Both must be exactly two digits; Number("-4") would otherwise move i backwards forever.
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenText)) return null;
    const len = Number(lenText);
    const start = i + 4;
    if (start + len > payload.length) return null;
    fields.push({ id, value: payload.slice(start, start + len) });
    i = start + len;
  }
  return fields;
}

// CRC-16/CCITT-FALSE over everything up to and including "6304".
export function crc16(data: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(data)) {
    crc ^= byte << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Returns null when the string is not an EMVCo payload at all. */
export function summarizeEmv(raw: string): EmvSummary | null {
  const payload = raw.trim();
  const fields = parseTlv(payload);
  if (!fields || fields[0]?.id !== "00" || fields[0].value !== "01") return null;

  const get = (id: string) => fields.find((f) => f.id === id)?.value;
  // The CRC must be the last field, written as "6304" + 4 hex digits.
  const last = fields[fields.length - 1];
  const crcValid =
    last.id === "63" &&
    last.value.length === 4 &&
    crc16(payload.slice(0, payload.length - 4)) === last.value.toUpperCase();

  const numeric = get("53");
  const amount = Number(get("54"));
  return {
    merchantName: get("59"),
    merchantCity: get("60"),
    amount: get("54") && Number.isFinite(amount) && amount > 0 ? amount : undefined,
    currency: numeric ? (CURRENCIES[numeric] ?? numeric) : undefined,
    countryCode: get("58"),
    crcValid,
  };
}
