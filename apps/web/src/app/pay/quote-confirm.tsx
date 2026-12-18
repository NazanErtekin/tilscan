"use client";

import { useEffect, useState } from "react";
import { QUOTE_TTL_SECONDS, type Quote } from "@/lib/quote";

type Props = {
  quote: Quote;
  deadline: number; // local epoch ms after which the quote must not be used
  onConfirm: () => void;
  onRefresh: () => void;
  onCancel: () => void;
  busy: boolean;
};

const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

// Local money with up to 2 decimals. USDC shows all 7 decimals Gaian quotes: that is
// exactly what leaves the vault, and the lines then always add up.
const fmt = (n: number, currency: string) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: currency === "USDC" ? 2 : 0,
    maximumFractionDigits: currency === "USDC" ? 7 : 2,
  }).format(n) +
  " " +
  currency;

// The parent remounts this per quote (key={quoteId}), so the initial state is always fresh.
export default function QuoteConfirm({ quote, deadline, onConfirm, onRefresh, onCancel, busy }: Props) {
  const [left, setLeft] = useState(() => secondsLeft(deadline));

  useEffect(() => {
    const id = setInterval(() => setLeft(secondsLeft(deadline)), 250);
    return () => clearInterval(id);
  }, [deadline]);

  // The timer can lag (background tabs), so check the clock again at the moment of the click.
  const confirm = () => {
    const now = secondsLeft(deadline);
    if (now === 0) setLeft(0);
    else onConfirm();
  };

  const expired = left === 0;
  const pct = Math.min(100, (left / QUOTE_TTL_SECONDS) * 100);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="flex flex-col gap-6">
      {quote.mock && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Test quote: prices are made up because Gaian is not configured on this server.
        </p>
      )}

      <section className="flex flex-col gap-1">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Pay</p>
        <p className="text-xl font-semibold">{quote.merchantName}</p>
        <p className="text-3xl font-semibold tracking-tight">
          {fmt(quote.localAmount, quote.localCurrency)}
        </p>
      </section>

      <dl className="grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-zinc-600 dark:text-zinc-400">Merchant receives</dt>
        <dd className="text-right font-mono">{fmt(quote.usdcAmount, "USDC")}</dd>
        <dt className="text-zinc-600 dark:text-zinc-400">Fee</dt>
        <dd className="text-right font-mono">{fmt(quote.usdcFee, "USDC")}</dd>
        <dt className="font-medium">Taken from your vault</dt>
        <dd className="text-right font-mono font-medium">{fmt(quote.usdcTotal, "USDC")}</dd>
      </dl>

      <section className="flex flex-col gap-2" aria-live="polite">
        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className={`h-full transition-[width] duration-200 ${left <= 20 ? "bg-red-500" : "bg-emerald-500"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className={`text-sm ${expired ? "text-red-600" : "text-zinc-600 dark:text-zinc-400"}`}>
          {expired ? "This quote has expired." : `Quote valid for ${mm}:${ss}`}
        </p>
      </section>

      <div className="flex flex-col gap-2">
        {expired ? (
          <button
            onClick={onRefresh}
            disabled={busy}
            className="rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {busy ? "Getting a new quote…" : "Get a new quote"}
          </button>
        ) : (
          <button
            onClick={confirm}
            disabled={busy}
            className="rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {busy ? "Paying…" : `Pay ${fmt(quote.usdcTotal, "USDC")}`}
          </button>
        )}
        {/* Stays enabled while busy: cancelling also drops any quote request still in flight. */}
        <button onClick={onCancel} className="py-2 text-sm underline">
          Cancel
        </button>
      </div>

      <p className="font-mono text-xs text-zinc-500">Quote {quote.quoteId}</p>
    </div>
  );
}
