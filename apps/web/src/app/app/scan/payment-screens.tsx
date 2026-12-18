"use client";

// Design: "Paying", "Receipt" and "Payment failed". Display only: the caller does the
// withdrawal and the payment, and passes in what really happened.

import type { ReactNode } from "react";
import { formatLocal, formatStroopsDown, formatUsdUp } from "@/lib/money";
import type { Quote } from "@/lib/quote";
import { useTheme } from "../../use-theme";
import { Button, ButtonLink, Row, Screen, Spacer } from "../ui";

// Move focus to the new screen's title, so screen readers announce the result.
const focusOnMount = (el: HTMLElement | null) => el?.focus();

function Title({ children }: { children: ReactNode }) {
  return (
    <h1 ref={focusOnMount} tabIndex={-1} className="text-[40px] leading-[1.05] font-semibold tracking-[-0.01em] break-words outline-none">
      {children}
    </h1>
  );
}

const Check = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 16l6 6L24 9" />
  </svg>
);

type StepState = "waiting" | "active" | "done";

function Step({ state, title, hint }: { state: StepState; title: string; hint: string }) {
  return (
    <li className="flex gap-4" aria-current={state === "active" ? "step" : undefined}>
      {state === "done" ? (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pine text-gold">
          <Check size={24} />
        </span>
      ) : (
        <span
          className={`h-11 w-11 shrink-0 rounded-full border-[3px] ${state === "active" ? "animate-spin border-pine/25 border-t-pine" : "border-pine/40"}`}
        />
      )}
      <div className="min-w-0">
        <p className="text-[19px] font-semibold">
          {title}
          {state === "done" && <span className="sr-only"> (done)</span>}
        </p>
        <p className="text-[16px]">{hint}</p>
      </div>
    </li>
  );
}

type PayingProps = {
  quote: Quote;
  step: "savings" | "shop"; // taking the money out of savings, then paying the shop
  needsApproval: boolean; // Freighter is open and waiting for the user
};

/** No back button on purpose: leaving halfway could strand the money in the wallet. */
export function Paying({ quote, step, needsApproval }: PayingProps) {
  const approve = "Approve this in Freighter";
  return (
    <Screen tone="gold">
      <div className="mt-14">
        <Title>Paying {quote.merchantName}</Title>
      </div>
      <ol role="status" className="mt-8 flex flex-col gap-6">
        <Step
          state={step === "savings" ? "active" : "done"}
          title={`Taking ${formatUsdUp(quote.usdcTotal)} from savings`}
          hint={step === "savings" && needsApproval ? approve : "The rest stays and keeps earning"}
        />
        <Step
          state={step === "shop" ? "active" : "waiting"}
          title={`Sending ${formatLocal(quote.localAmount, quote.localCurrency)} to the shop`}
          hint={step === "shop" && needsApproval ? approve : "Keep this screen open"}
        />
      </ol>
      <Spacer />
      <p className="mt-8 text-[17px]">This usually takes 10 to 15 seconds.</p>
    </Screen>
  );
}

type ReceiptProps = {
  quote: Quote;
  // Read again after the payment. Null when that failed: the row is left out, not guessed.
  savings: bigint | null;
  remainingToday: bigint | null;
  txHash: string; // the payment to the shop
};

export function Receipt({ quote, savings, remainingToday, txHash }: ReceiptProps) {
  const theme = useTheme();
  return (
    <Screen tone="snow">
      <div className="mt-12 mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-pine text-gold">
        <Check size={56} />
      </div>
      <Title>{theme === "christmas" ? "Paid. Merry Christmas!" : "Paid. Enjoy it!"}</Title>
      <div className="mt-6 border-t-2 border-pine">
        <Row dark label={`${quote.merchantName} got`} value={formatLocal(quote.localAmount, quote.localCurrency)} />
        <Row dark label="You paid" value={formatUsdUp(quote.usdcTotal)} />
        {savings !== null && <Row dark label="Still earning" value={formatStroopsDown(savings)} />}
        {remainingToday !== null && <Row dark label="Left to spend today" value={formatStroopsDown(remainingToday)} />}
      </div>
      <a
        href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
        target="_blank"
        rel="noreferrer"
        className="mt-3 self-start text-[16px] underline underline-offset-4"
      >
        Recorded on Stellar testnet
      </a>
      <Spacer />
      <ButtonLink kind="pine" href="/app" className="mt-8">
        Done
      </ButtonLink>
    </Screen>
  );
}

type PaymentFailedProps = {
  quote: Quote;
  savings: bigint | null; // read again after the withdrawal, null when that failed
  busy: "retry" | "return" | null;
  error: string | null; // the last retry or return failed
  onRetry: () => void;
  onPutBack: () => void;
};

/**
 * The withdrawal went through but the payment did not. Show this only when the payment is
 * known to have failed. If its result is unknown, "Try again" could pay the shop twice.
 */
export function PaymentFailed({ quote, savings, busy, error, onRetry, onPutBack }: PaymentFailedProps) {
  const amount = formatUsdUp(quote.usdcTotal);
  return (
    <Screen tone="snow">
      <div className="mt-12 mb-6 flex h-[88px] w-[88px] items-center justify-center rounded-full bg-red text-white">
        <svg width="40" height="40" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l18 18M24 6L6 24" />
        </svg>
      </div>
      <Title>The shop wasn’t paid</Title>
      <p className="mt-4 text-[18px] leading-normal">
        Your {amount} left savings but didn’t reach the shop. It’s safe in your wallet.
      </p>
      <div className="mt-6 border-t-2 border-pine">
        <Row dark label="In your wallet" value={amount} />
        {savings !== null && <Row dark label="In savings" value={formatStroopsDown(savings)} />}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-[17px] font-medium text-red">
          {error}
        </p>
      )}
      <Spacer />
      <div className="mt-8 flex flex-col gap-3">
        <Button kind="pine" onClick={onRetry} disabled={busy !== null}>
          {busy === "retry" ? "Trying again…" : "Try again"}
        </Button>
        <Button kind="outline-dark" onClick={onPutBack} disabled={busy !== null}>
          {busy === "return" ? "Putting it back…" : "Put it back in savings"}
        </Button>
      </div>
    </Screen>
  );
}
