"use client";

import { useEffect, useState } from "react";
import { formatLocal, formatStroopsDown, formatUsd, formatUsdUp } from "@/lib/money";
import type { Quote } from "@/lib/quote";
import { getMarketRate } from "@/lib/reflector";
import { fromStroops, toStroops } from "@/lib/usdc";
import type { AccountData } from "../use-account";
import { BackBar, Button, ButtonLink, Row, Screen, Spacer } from "../ui";

type Props = {
  user: string;
  quote: Quote;
  deadline: number; // local epoch ms after which the quote must not be used
  account: AccountData | null; // null while loading: no limit check shown yet
  accountError: string | null; // loading the account failed (account stays null)
  onRetryAccount: () => void;
  error: string | null; // getting a new price failed
  busy: boolean;
  onConfirm: () => void;
  onRefresh: () => void;
  onBack: () => void;
};

const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
const usd = (v: bigint) => formatUsd(Number(fromStroops(v)));
const usdDown = (v: bigint) => formatStroopsDown(v);
const perDollar = (rate: number, currency: string) => `$1 = ${formatLocal(Math.round(rate * 100) / 100, currency)}`;

/** Why this payment cannot go through, per the on-chain rules. Null when it can. */
export function blockReason(total: bigint, account: AccountData | null): { text: string; fix: "limits" | "add" } | null {
  if (!account) return null;
  if (!account.rules) return { text: "Set your daily limit before your first payment.", fix: "limits" };
  if (account.remainingToday !== null && total > account.remainingToday) {
    return { text: `This would pass your daily limit of ${usd(account.rules.dailyLimit)}. Raise the limit to pay.`, fix: "limits" };
  }
  if (total > account.savings) return { text: "You don't have enough in savings for this.", fix: "add" };
  if (account.savings - total < account.rules.minVaultBalance) {
    return {
      text: `This would take savings below the ${usd(account.rules.minVaultBalance)} that always stays. Lower it to pay.`,
      fix: "limits",
    };
  }
  return null;
}

/** Market rate for the quote's currency; null while it loads, and when there is none to compare with. */
function useMarketRate({ localCurrency, mock }: Quote, user: string) {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    if (mock) return; // a made-up price has nothing to compare
    let active = true;
    getMarketRate(localCurrency, user).then(
      (r) => active && setRate(r),
      () => {}, // only information: the payment works without it
    );
    return () => {
      active = false;
    };
  }, [localCurrency, mock, user]);
  return rate;
}

// Design: "Confirm payment", "Confirm, over a limit", "Confirm, price expired".
// The parent remounts this per quote (key = quoteId), so the countdown starts fresh.
export default function Confirm({ user, quote, deadline, account, accountError, onRetryAccount, error, busy, onConfirm, onRefresh, onBack }: Props) {
  const [left, setLeft] = useState(() => secondsLeft(deadline));
  const marketRate = useMarketRate(quote, user);

  useEffect(() => {
    const id = setInterval(() => setLeft(secondsLeft(deadline)), 250);
    return () => clearInterval(id);
  }, [deadline]);

  const total = toStroops(quote.usdcTotalExact) ?? BigInt(0);
  const expired = left === 0;
  const block = blockReason(total, account);

  // The timer can lag in a background tab, so check the clock again on the click itself.
  const confirm = () => {
    if (secondsLeft(deadline) === 0) setLeft(0);
    else onConfirm();
  };

  return (
    <Screen tone="gold">
      <BackBar onBack={onBack} title="Confirm payment" />
      {quote.mock && (
        <p className="mb-4 rounded-[14px] bg-pine/10 px-4 py-2 text-[16px]">Test price: Gaian is not set up on this server.</p>
      )}
      <p className="text-[18px] font-medium">You pay</p>
      <p className="text-[72px] leading-none font-semibold tracking-tight">{formatUsdUp(quote.usdcTotal)}</p>
      <p className="mt-3 text-[19px] font-medium">
        {quote.merchantName} gets {formatLocal(quote.localAmount, quote.localCurrency)}
      </p>

      <div className="mt-5 border-t-2 border-pine">
        {quote.rate !== undefined && (
          <Row dark label={marketRate === null ? "Rate" : "Your rate"} value={perDollar(quote.rate, quote.localCurrency)} />
        )}
        {quote.rate !== undefined && marketRate !== null && (
          <Row dark label="Market rate" value={perDollar(marketRate, quote.localCurrency)} />
        )}
        <Row dark label="Price held for" value={expired ? "Expired" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`} />
        <Row dark label="Exact amount" value={`${quote.usdcTotalExact} USDC`} />
        {account && account.savings >= total && <Row dark label="Keeps earning" value={usdDown(account.savings - total)} />}
      </div>
      {quote.rate !== undefined && marketRate !== null && (
        <p className="mt-2 text-[16px]">Your rate is a test rate from Gaian&rsquo;s sandbox. Market rate is live, from Reflector on Stellar.</p>
      )}

      {block && !expired && <p className="mt-5 rounded-[14px] bg-pine p-4 text-[17px] text-white">{block.text}</p>}
      {!account && accountError && (
        <div className="mt-5 rounded-[14px] bg-pine p-4 text-[17px] text-white">
          <p>{accountError}</p>
          <button onClick={onRetryAccount} className="mt-2 underline">
            Try again
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-5 rounded-[14px] bg-pine p-4 text-[17px] text-white">
          {error}
        </p>
      )}

      <Spacer />
      <div className="mt-8">
        {expired ? (
          <Button kind="pine" onClick={onRefresh} disabled={busy}>
            {busy ? "Getting a new price…" : "Get a new price"}
          </Button>
        ) : block ? (
          <ButtonLink kind="pine" href={block.fix === "limits" ? "/app/limits" : "/app/add"}>
            {block.fix === "limits" ? "Change limits" : "Add money"}
          </ButtonLink>
        ) : (
          <Button kind="pine" onClick={confirm} disabled={busy || !account}>
            {account ? `Pay ${formatUsdUp(quote.usdcTotal)}` : accountError ? "Can't check your limits" : "Checking your limits…"}
          </Button>
        )}
      </div>
    </Screen>
  );
}
