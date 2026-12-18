"use client";

import { useCallback, useRef, useState } from "react";
import { summarizeEmv, type EmvSummary } from "@/lib/emv";
import { QUOTE_TTL_SECONDS, type Quote, type QuoteError } from "@/lib/quote";
import { parseAmount, ZERO_DECIMAL } from "@/lib/amount";
import QrScanner from "./qr-scanner";
import QuoteConfirm from "./quote-confirm";

type Step =
  | { kind: "scan" }
  | { kind: "amount"; qr: string; emv: EmvSummary }
  | { kind: "confirm"; qr: string; amount?: number; quote: Quote; deadline: number }
  | { kind: "submitted"; quote: Quote };

async function fetchQuote(qr: string, amount?: number): Promise<Quote> {
  const res = await fetch("/api/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ qr, amount }),
  });
  const data = (await res.json()) as Quote | QuoteError;
  if (!res.ok || "error" in data) throw new Error("error" in data ? data.error : "Could not get a quote.");
  return data;
}

// Seconds kept back from the countdown for network time, so we never send an expired quote.
const SAFETY_SECONDS = 5;

export default function PayFlow() {
  const [step, setStep] = useState<Step>({ kind: "scan" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [amountText, setAmountText] = useState("");
  // Bumped on every new request and on cancel, so a late answer cannot replace the current screen.
  const requestSeq = useRef(0);

  const requestQuote = useCallback(async (qr: string, amount?: number) => {
    const seq = ++requestSeq.current;
    setBusy(true);
    setError(null);
    // Start the clock before asking, not after the answer: a slow response must not
    // make an expiring quote look fresh. Local clock, so the server's clock does not matter.
    const deadline = Date.now() + (QUOTE_TTL_SECONDS - SAFETY_SECONDS) * 1000;
    try {
      const quote = await fetchQuote(qr, amount);
      if (seq !== requestSeq.current) return;
      setStep({ kind: "confirm", qr, amount, quote, deadline });
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(e instanceof Error ? e.message : "Could not get a quote.");
    } finally {
      if (seq === requestSeq.current) setBusy(false);
    }
  }, []);

  const onScanned = useCallback(
    (qr: string) => {
      setError(null);
      const emv = summarizeEmv(qr);
      if (!emv) return setError("This is not a payment QR code.");
      if (!emv.crcValid) return setError("The QR code is damaged (checksum does not match).");
      if (emv.problem) return setError(emv.problem);
      if (emv.amount === undefined) {
        // Leaving for the amount form abandons any quote request still in flight.
        requestSeq.current++;
        setBusy(false);
        setAmountText("");
        return setStep({ kind: "amount", qr, emv });
      }
      void requestQuote(qr);
    },
    [requestQuote],
  );

  const reset = () => {
    requestSeq.current++;
    setBusy(false);
    setError(null);
    setStep({ kind: "scan" });
  };

  return (
    <div className="flex flex-col gap-4">
      {step.kind === "scan" && <QrScanner onResult={onScanned} disabled={busy} />}

      {step.kind === "amount" && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const amount = parseAmount(amountText, step.emv.currency);
            if (amount === null) {
              return setError(
                step.emv.currency && ZERO_DECIMAL.has(step.emv.currency)
                  ? "Enter a whole amount above zero, for example 85000."
                  : "Enter an amount above zero, for example 1500 or 1500.50, without thousands separators.",
              );
            }
            void requestQuote(step.qr, amount);
          }}
        >
          <div className="flex flex-col gap-1">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Pay</p>
            <p className="text-xl font-semibold">{step.emv.merchantName ?? "Unknown merchant"}</p>
            {step.emv.merchantCity && <p className="text-sm text-zinc-500">{step.emv.merchantCity}</p>}
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Amount ({step.emv.currency ?? "local currency"})
            <input
              autoFocus
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              className="rounded-xl border border-zinc-300 bg-white p-3 text-lg dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {busy ? "Getting a quote…" : "Get quote"}
          </button>
          <button type="button" onClick={reset} className="text-sm underline">
            Scan another QR
          </button>
        </form>
      )}

      {step.kind === "confirm" && (
        <QuoteConfirm
          key={step.quote.quoteId}
          quote={step.quote}
          deadline={step.deadline}
          busy={busy}
          onRefresh={() => requestQuote(step.qr, step.amount)}
          onCancel={reset}
          onConfirm={() => {
            // TODO: call spend (relayer or user signature) and then the Gaian order.
            // Until the backend exists, stop here so nothing pretends to pay.
            setStep({ kind: "submitted", quote: step.quote });
          }}
        />
      )}

      {step.kind === "submitted" && (
        <div className="flex flex-col gap-4">
          <p className="rounded-xl bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-900">
            Quote accepted. Paying is not connected yet: the vault withdrawal and the Gaian
            order come with the backend work.
          </p>
          <button onClick={reset} className="self-start text-sm underline">
            Back to scan
          </button>
        </div>
      )}

      {busy && step.kind === "scan" && <p className="text-sm text-zinc-600">Getting a quote…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
