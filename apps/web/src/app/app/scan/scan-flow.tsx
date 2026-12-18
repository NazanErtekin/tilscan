"use client";

import { useCallback, useRef, useState } from "react";
import { parseAmount, ZERO_DECIMAL } from "@/lib/amount";
import { summarizeEmv, type EmvSummary } from "@/lib/emv";
import { formatLocal } from "@/lib/money";
import { QUOTE_TTL_SECONDS, type Quote, type QuoteError } from "@/lib/quote";
import { SAMPLE_QR } from "@/lib/sample-qr";
import { useAccount } from "../use-account";
import { BackBar, Button, ButtonLink, Screen, Spacer } from "../ui";
import Confirm from "./confirm";
import QrScanner from "./qr-scanner";

type Step =
  | { kind: "scan" }
  | { kind: "amount"; qr: string; emv: EmvSummary }
  | { kind: "unsupported"; reason: string }
  | { kind: "confirm"; qr: string; amount?: number; quote: Quote; deadline: number }
  | { kind: "submitted"; quote: Quote };

class QuoteRequestError extends Error {
  unsupported: boolean;
  constructor(message: string, unsupported: boolean) {
    super(message);
    this.unsupported = unsupported;
  }
}

async function fetchQuote(qr: string, amount?: number): Promise<Quote> {
  let res: Response;
  try {
    res = await fetch("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qr, amount }),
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

// Seconds kept back from the countdown for network time, so we never send an expired quote.
const SAFETY_SECONDS = 5;

// Design: Scan, "Scan, code not supported", Confirm. Back on Confirm goes to Scan.
export default function ScanFlow({ user }: { user: string }) {
  const { data: account, error: accountError, reload: reloadAccount } = useAccount(user);
  const [step, setStep] = useState<Step>({ kind: "scan" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [amountText, setAmountText] = useState("");
  // Bumped on every new request and on going back, so a late answer cannot replace the screen.
  const requestSeq = useRef(0);

  const requestQuote = useCallback(async (qr: string, amount?: number) => {
    const seq = ++requestSeq.current;
    setBusy(true);
    setError(null);
    // The clock starts before asking, so a slow answer cannot make a quote look fresher.
    const deadline = Date.now() + (QUOTE_TTL_SECONDS - SAFETY_SECONDS) * 1000;
    try {
      const quote = await fetchQuote(qr, amount);
      if (seq !== requestSeq.current) return;
      setStep({ kind: "confirm", qr, amount, quote, deadline });
    } catch (e) {
      if (seq !== requestSeq.current) return;
      const err = e instanceof QuoteRequestError ? e : new QuoteRequestError("Could not get a price.", false);
      if (err.unsupported) setStep({ kind: "unsupported", reason: err.message });
      else setError(err.message);
    } finally {
      if (seq === requestSeq.current) setBusy(false);
    }
  }, []);

  const onScanned = useCallback(
    (qr: string) => {
      setError(null);
      const emv = summarizeEmv(qr);
      const reason = !emv
        ? "This is not a payment code."
        : !emv.crcValid
          ? "The code is damaged."
          : emv.problem;
      if (reason || !emv) return setStep({ kind: "unsupported", reason: reason ?? "This is not a payment code." });
      if (emv.amount === undefined) {
        requestSeq.current++;
        setBusy(false);
        setAmountText("");
        return setStep({ kind: "amount", qr, emv });
      }
      void requestQuote(qr);
    },
    [requestQuote],
  );

  const backToScan = () => {
    requestSeq.current++;
    setBusy(false);
    setError(null);
    setStep({ kind: "scan" });
  };

  if (step.kind === "confirm") {
    return (
      <Confirm
        key={step.quote.quoteId}
        quote={step.quote}
        deadline={step.deadline}
        account={account}
        accountError={accountError}
        onRetryAccount={() => void reloadAccount()}
        error={error}
        busy={busy}
        onBack={backToScan}
        onRefresh={() => requestQuote(step.qr, step.amount)}
        onConfirm={() => {
          // TODO: withdraw from the vault (spend) and pay Gaian's order, showing Paying,
          // Receipt and PaymentFailed (payment-screens.tsx). Waiting on the USDC decision (vault holds Blend USDC, Gaian wants
          // Circle USDC), so stop here instead of pretending to pay.
          setStep({ kind: "submitted", quote: step.quote });
        }}
      />
    );
  }

  if (step.kind === "submitted") {
    return (
      <Screen tone="gold">
        <h1 className="mt-10 text-[40px] leading-[1.05] font-semibold">Paying isn&apos;t connected yet</h1>
        <p className="mt-4 text-[18px] leading-normal">
          The price was accepted, but taking money from savings and paying the shop come in the next
          step of the build. Nothing left your savings.
        </p>
        <Spacer />
        <ButtonLink kind="pine" href="/app">
          Done
        </ButtonLink>
      </Screen>
    );
  }

  if (step.kind === "unsupported") {
    return (
      <Screen>
        <BackBar onBack={backToScan} title="Scan to pay" />
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gold text-pine" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <path d="M3 10V5a2 2 0 0 1 2-2h5M20 3h5a2 2 0 0 1 2 2v5M27 20v5a2 2 0 0 1-2 2h-5M10 27H5a2 2 0 0 1-2-2v-5M9 15h12" />
          </svg>
        </div>
        <h1 className="mt-6 text-[40px] leading-[1.05] font-semibold">We can&apos;t pay this code</h1>
        <p className="mt-4 text-[18px] leading-normal text-white/85">
          It may be damaged, or from a system Tilscan doesn&apos;t support yet. Ask the shop for its VietQR,
          QR Ph or PIX code.
        </p>
        <p className="mt-3 text-[16px] text-white/60">{step.reason}</p>
        <Spacer />
        <Button onClick={backToScan} className="mt-8">
          Scan another code
        </Button>
      </Screen>
    );
  }

  if (step.kind === "amount") {
    const zeroDecimal = !!step.emv.currency && ZERO_DECIMAL.has(step.emv.currency);
    return (
      <Screen>
        <BackBar onBack={backToScan} title="Scan to pay" />
        <p className="text-[18px] font-medium">Pay</p>
        <h1 className="text-[34px] leading-tight font-semibold">{step.emv.merchantName ?? "This shop"}</h1>
        <form
          className="mt-6 flex flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return; // Enter while a price is already on its way
            const amount = parseAmount(amountText, step.emv.currency);
            if (amount === null) {
              return setError(
                zeroDecimal
                  ? "Enter a whole amount above zero, for example 85000."
                  : "Enter an amount above zero, for example 1500 or 1500.50, without thousands separators.",
              );
            }
            void requestQuote(step.qr, amount);
          }}
        >
          <label className="flex flex-col gap-2 text-[18px] font-medium">
            Amount the shop asked for{step.emv.currency ? ` (${step.emv.currency})` : ""}
            <input
              autoFocus
              readOnly={busy}
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder={step.emv.currency ? formatLocal(zeroDecimal ? 65000 : 25, step.emv.currency) : ""}
              className="rounded-[14px] border-2 border-line bg-deep p-4 text-[28px] font-semibold text-gold placeholder:text-white/30"
            />
          </label>
          {error && <p className="mt-3 text-[17px] text-gold">{error}</p>}
          <Spacer />
          <Button type="submit" disabled={busy} className="mt-8">
            {busy ? "Getting the price…" : "See the price"}
          </Button>
        </form>
      </Screen>
    );
  }

  return (
    <Screen tone="deep">
      <BackBar href="/app" title="Scan to pay" />
      <QrScanner onResult={onScanned} disabled={busy} />
      {busy && <p className="mt-4 text-center text-[18px]">Getting the price…</p>}
      {error && <p className="mt-4 text-center text-[17px] text-gold">{error}</p>}
      <Spacer />
      <Button kind="white" className="mt-6" disabled={busy} onClick={() => onScanned(SAMPLE_QR)}>
        Use this sample code
      </Button>
    </Screen>
  );
}
