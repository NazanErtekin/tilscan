"use client";

// Design: "Paying", "Receipt" and "Payment failed", plus plain notices for the other ways
// a payment can end (Notice is also the success screen of Add and Take out). Display only: pay-flow.tsx does the work and passes in what happened.

import type { ReactNode } from "react";
import { formatLocal, formatStroopsDown, formatUsdUp } from "@/lib/money";
import type { Quote } from "@/lib/quote";
import { isNewYearSeason } from "@/lib/theme";
import { useTheme } from "../../use-theme";
import { FreighterNote } from "../freighter-note";
import { Button, ButtonLink, Row, Screen, Spacer } from "../ui";

// Move focus to the new screen's title, so screen readers announce the result.
const focusOnMount = (el: HTMLElement | null) => el?.focus();

const ExplorerLink = ({ txHash, children }: { txHash: string; children: ReactNode }) => (
  <a
    href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
    target="_blank"
    rel="noreferrer"
    className="mt-3 self-start text-[16px] underline underline-offset-4"
  >
    {children}
  </a>
);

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
  needsApproval: boolean; // the wallet is open and waiting for the user
  preparing?: boolean; // first payment only: the wallet must allow USDC before it can receive any
};

/** No back button on purpose: leaving halfway could strand the money in the wallet. */
export function Paying({ quote, step, needsApproval, preparing = false }: PayingProps) {
  const approve = "Approve this in your wallet";
  return (
    <Screen tone="gold">
      <div className="mt-14">
        <Title>Paying {quote.merchantName}</Title>
      </div>
      <ol role="status" className="mt-8 flex flex-col gap-6">
        <Step
          state={step === "savings" ? "active" : "done"}
          title={`Taking ${formatUsdUp(quote.usdcTotal)} from savings`}
          hint={step === "savings" && needsApproval ? (preparing ? "First, let your wallet hold USDC" : approve) : "The rest stays and keeps earning"}
        />
        <Step
          state={step === "shop" ? "active" : "waiting"}
          title={`Sending ${formatLocal(quote.localAmount, quote.localCurrency)} to the shop`}
          hint={step === "shop" && needsApproval ? approve : "Keep this screen open"}
        />
      </ol>
      <Spacer />
      {needsApproval && <FreighterNote className="mt-8" />}
      <p className="mt-8 text-[17px]">This usually takes less than a minute.</p>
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
      <Title>{theme === "plain" ? "Paid. Enjoy it!" : isNewYearSeason() ? "Paid. Happy New Year!" : "Paid. Merry Christmas!"}</Title>
      <div className="mt-6 border-t-2 border-pine">
        <Row dark label={`${quote.merchantName} got`} value={formatLocal(quote.localAmount, quote.localCurrency)} />
        <Row dark label="You paid" value={formatUsdUp(quote.usdcTotal)} />
        {savings !== null && <Row dark label="Still earning" value={formatStroopsDown(savings)} />}
        {remainingToday !== null && <Row dark label="Left to spend today" value={formatStroopsDown(remainingToday)} />}
      </div>
      <ExplorerLink txHash={txHash}>Recorded on Stellar testnet</ExplorerLink>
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

type NoticeProps = {
  title: string;
  text: string;
  details?: [label: string, value: string][];
  txHash?: string;
  action?: { label: string; onClick: () => void; busy?: boolean };
};

/** Any other ending: stopped before money moved, still settling, put back, or stuck at Gaian. */
export function Notice({ title, text, details = [], txHash, action }: NoticeProps) {
  return (
    <Screen tone="gold">
      <div className="mt-14">
        <Title>{title}</Title>
      </div>
      <p role="status" className="mt-4 text-[18px] leading-normal">
        {text}
      </p>
      {details.length > 0 && (
        <div className="mt-6 border-t-2 border-pine">
          {details.map(([label, value]) => (
            <Row key={label} dark label={label} value={<span className="break-all">{value}</span>} />
          ))}
        </div>
      )}
      {txHash && <ExplorerLink txHash={txHash}>See the payment on Stellar testnet</ExplorerLink>}
      <Spacer />
      <div className="mt-8 flex flex-col gap-3">
        {action && (
          <Button kind="pine" onClick={action.onClick} disabled={action.busy}>
            {action.label}
          </Button>
        )}
        <ButtonLink kind={action ? "outline-dark" : "pine"} href="/app">
          {action ? "Back to home" : "Done"}
        </ButtonLink>
      </div>
    </Screen>
  );
}
