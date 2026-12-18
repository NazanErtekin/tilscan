import type { Quote, QuoteError } from "@/lib/quote";

export class QuoteRequestError extends Error {
  unsupported: boolean;
  constructor(message: string, unsupported: boolean) {
    super(message);
    this.unsupported = unsupported;
  }
}

/** Asks our server for a price. `user` is the wallet that will pay. */
export async function fetchQuote(qr: string, amount: number | undefined, user: string): Promise<Quote> {
  let res: Response;
  try {
    res = await fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qr, amount, user }),
    });
  } catch {
    throw new QuoteRequestError("No connection. Check your internet and try again.", false);
  }
  const data = (await res.json().catch(() => ({ error: "Could not get a price." }))) as Quote | QuoteError;
  if (!res.ok || "error" in data) {
    const err = data as QuoteError;
    throw new QuoteRequestError(err.error ?? "Could not get a price.", err.code === "unsupported");
  }
  return data;
}
