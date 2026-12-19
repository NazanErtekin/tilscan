"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type ApiError, buildPaymentTx, type OrderResponse, type SubmitResponse } from "@/lib/payment";
import { saveReceipt } from "@/lib/activity";
import type { Quote } from "@/lib/quote";
import {
  allowUsdc,
  canHoldUsdc,
  ContractError,
  depositToVault,
  getFastPayAllowance,
  getRemainingToday,
  getSavingsValue,
  loadAccount,
  sharesFor,
  spend,
} from "@/lib/soroban";
import { fromStroops, toStroops } from "@/lib/usdc";
import { walletSigner } from "../../use-wallet";
import { Notice, Paying, PaymentFailed, Receipt } from "./payment-screens";
import { fetchQuote } from "./quote-client";

type Sent = { token: string; xdr: string; orderId: string; withdrawn: bigint };

type View =
  | { kind: "paying"; step: "savings" | "shop"; needsApproval: boolean; preparing?: boolean }
  | { kind: "receipt"; savings: bigint | null; remainingToday: bigint | null; txHash: string }
  // Money left savings and is in the wallet; the payment is known not to have happened.
  | { kind: "failed"; withdrawn: bigint; savings: bigint | null; busy: "return" | null; error: string | null }
  // Ended before the payment; `moved` says what is known about the savings.
  | { kind: "stopped"; text: string; moved: "no" | "unknown" }
  | { kind: "settling"; sent: Sent; txHash?: string; busy: boolean }
  | { kind: "refused"; orderId: string; txHash: string }
  | { kind: "returned" };

/** A failed call to our server. `uncertain`: it may have done its work anyway. */
class CallError extends Error {
  uncertain: boolean;
  constructor(message: string, uncertain: boolean) {
    super(message);
    this.uncertain = uncertain;
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    data = await res.json();
  } catch {
    throw new CallError("The connection dropped.", true);
  }
  if (!res.ok) {
    const e = data as ApiError;
    throw new CallError(e.error ?? "Something went wrong.", e.uncertain ?? false);
  }
  return data as T;
}

/**
 * Fast pay's withdrawal. The server never withdraws twice for one order, so when the
 * answer gets lost we ask again. After a lost answer, no later error proves that the
 * money stayed in savings.
 */
async function withdraw(token: string, xdr: string): Promise<bigint> {
  let lost = false;
  for (let attempt = 1; ; attempt++) {
    try {
      return BigInt((await post<{ withdrawn: string }>("/api/pay/withdraw", { token, xdr })).withdrawn);
    } catch (e) {
      lost ||= isUncertain(e);
      if (attempt >= 3 || !isUncertain(e)) throw new CallError(message(e), lost);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong.");
const isUncertain = (e: unknown) => (e instanceof ContractError || e instanceof CallError) && e.uncertain;
const orNull = <T,>(p: Promise<T>) => p.catch(() => null);

// How long to wait on the Paying screen before saying that it takes longer than usual.
const SETTLE_MS = 60_000;
const SETTLE_POLL_MS = 2_000;

/** `onLeave` must be stable: it also runs when the user leaves a finished payment. */
type Props = { user: string; qr: string; amount?: number; quote: Quote; onLeave: () => void };

/**
 * Runs one payment: savings -> wallet -> Gaian -> shop.
 *
 * Fast pay: the user signs the payment first, then the server withdraws and sends it.
 * Otherwise: the user signs the withdrawal, then the payment.
 */
export default function PayFlow({ user, qr, amount, quote: firstQuote, onLeave }: Props) {
  const [quote, setQuote] = useState(firstQuote);
  const [view, setView] = useState<View>({ kind: "paying", step: "savings", needsApproval: false });
  const started = useRef(false);

  const settle = useCallback(
    async (sent: Sent) => {
      const stopAt = Date.now() + SETTLE_MS;
      let txHash: string | undefined;
      for (;;) {
        // No answer is not a failure: the payment may be on its way, so ask again.
        const r = await orNull(post<SubmitResponse>("/api/pay/submit", { token: sent.token, xdr: sent.xdr }));
        txHash = r?.hash ?? txHash;
        if (r?.state === "paid") {
          const [savings, remainingToday] = await Promise.all([orNull(getSavingsValue(user)), orNull(getRemainingToday(user))]);
          return setView({ kind: "receipt", savings: savings?.usdc ?? null, remainingToday, txHash: r.hash });
        }
        if (r?.state === "refused") return setView({ kind: "refused", orderId: sent.orderId, txHash: r.hash });
        if (r?.state === "failed") {
          const savings = await orNull(getSavingsValue(user));
          return setView({ kind: "failed", withdrawn: sent.withdrawn, savings: savings?.usdc ?? null, busy: null, error: null });
        }
        if (Date.now() >= stopAt) return setView({ kind: "settling", sent, txHash, busy: false });
        await new Promise((r) => setTimeout(r, SETTLE_POLL_MS));
      }
    },
    [user],
  );

  /** `inWallet`: what an earlier try already took out of savings, so it is not taken twice. */
  const pay = useCallback(
    async (q: Quote, inWallet: bigint | null) => {
      const sign = walletSigner(user);
      let withdrawn = inWallet;
      let sent: Sent | null = null;
      try {
        if (withdrawn === null && !(await canHoldUsdc(user))) {
          setView({ kind: "paying", step: "savings", needsApproval: true, preparing: true });
          await allowUsdc(user, sign);
          setView({ kind: "paying", step: "savings", needsApproval: false });
        }

        const { order, token, path, fastPay } = await post<OrderResponse>("/api/orders", { quoteId: q.quoteId, user });
        const usdc = toStroops(order.amount);
        if (usdc === null) throw new ContractError("The price could not be read.");

        let fast = false;
        if (withdrawn === null) {
          const [savings, allowance] = await Promise.all([getSavingsValue(user), getFastPayAllowance(user)]);
          const shares = sharesFor(usdc, savings);
          if (shares === null) throw new ContractError("You don't have enough in savings for this.");
          fast = fastPay && allowance >= shares;
          if (!fast) {
            setView({ kind: "paying", step: "savings", needsApproval: true });
            withdrawn = await spend({ user, shares, usdc, quoteId: q.quoteId, fastPay: false, source: user }, sign);
          }
        }

        setView({ kind: "paying", step: fast ? "savings" : "shop", needsApproval: true });
        // Never offer more than this payment took out of savings.
        const sendMax = withdrawn !== null && withdrawn < usdc ? withdrawn : usdc;
        const xdr = await sign(buildPaymentTx(await loadAccount(user), order, path, fromStroops(sendMax)).toXDR());

        if (withdrawn === null) {
          setView({ kind: "paying", step: "savings", needsApproval: false });
          withdrawn = await withdraw(token, xdr);
        }
        sent = { token, xdr, orderId: order.orderId, withdrawn };
      } catch (e) {
        if (withdrawn === null) return setView({ kind: "stopped", text: message(e), moved: isUncertain(e) ? "unknown" : "no" });
        const savings = await orNull(getSavingsValue(user));
        return setView({ kind: "failed", withdrawn, savings: savings?.usdc ?? null, busy: null, error: message(e) });
      }
      setView({ kind: "paying", step: "shop", needsApproval: false });
      await settle(sent);
    },
    [user, settle],
  );

  useEffect(() => {
    // A payment must start once, also when React runs effects twice in development.
    if (started.current) return;
    const t = setTimeout(() => {
      started.current = true;
      void pay(firstQuote, null);
    }, 0);
    return () => clearTimeout(t);
  }, [pay, firstQuote]);

  // The shop's name and price are not on chain, so keep them for the Activity screen.
  useEffect(() => {
    if (view.kind === "receipt") saveReceipt(view.txHash, quote);
  }, [view, quote]);

  // Closing the page halfway would leave the money in the wallet with no way back on screen.
  const underWay = view.kind === "paying";
  useEffect(() => {
    if (!underWay) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [underWay]);

  // Leaving the page only hides it. A finished payment makes room for the next scan; one that
  // is under way, still settling, or has its money in the wallet stays for when they return.
  const finished = view.kind === "receipt" || view.kind === "stopped" || view.kind === "refused" || view.kind === "returned";
  useLayoutEffect(() => {
    if (finished) return onLeave;
  }, [finished, onLeave]);

  async function retry(failed: Extract<View, { kind: "failed" }>) {
    setView({ kind: "paying", step: "shop", needsApproval: false });
    try {
      // The old order is used up or out of time, so ask for a fresh price.
      const fresh = await fetchQuote(qr, amount, user);
      setQuote(fresh);
      await pay(fresh, failed.withdrawn);
    } catch (e) {
      setView({ ...failed, error: message(e) });
    }
  }

  async function putBack(failed: Extract<View, { kind: "failed" }>) {
    setView({ ...failed, busy: "return", error: null });
    try {
      await depositToVault(user, failed.withdrawn, walletSigner(user));
      setView({ kind: "returned" });
    } catch (e) {
      const text = isUncertain(e)
        ? "We couldn’t confirm it. Check your savings on the home screen before trying again."
        : `Couldn’t put it back. Your money is still in your wallet. ${message(e)}`;
      setView({ ...failed, busy: null, error: text });
    }
  }

  switch (view.kind) {
    case "paying":
      return <Paying quote={quote} step={view.step} needsApproval={view.needsApproval} preparing={view.preparing} />;
    case "receipt":
      return <Receipt quote={quote} savings={view.savings} remainingToday={view.remainingToday} txHash={view.txHash} />;
    case "failed":
      return (
        <PaymentFailed
          quote={quote}
          savings={view.savings}
          busy={view.busy}
          error={view.error}
          onRetry={() => void retry(view)}
          onPutBack={() => void putBack(view)}
        />
      );
    case "stopped":
      return (
        <Notice
          title="Payment stopped"
          text={
            view.moved === "no"
              ? `${view.text} Nothing left your savings.`
              : `${view.text} We couldn’t confirm whether money left your savings. Check the home screen before paying again. If it did, it is in your own wallet.`
          }
          action={view.moved === "no" ? { label: "Scan again", onClick: onLeave } : undefined}
        />
      );
    case "settling":
      return (
        <Notice
          title="Still on its way"
          text="Your payment is taking longer than usual. Don’t pay again. Check here until it is done."
          details={[["Order", view.sent.orderId]]}
          txHash={view.txHash}
          action={{
            label: view.busy ? "Checking…" : "Check again",
            busy: view.busy,
            onClick: () => {
              setView({ ...view, busy: true });
              void settle(view.sent);
            },
          }}
        />
      );
    case "refused":
      return (
        <Notice
          title="The shop wasn’t paid"
          text="Your payment reached Gaian, but it could not pay the shop. Keep the order number to ask Gaian for your money back. Don’t count on the shop having been paid."
          details={[["Order", view.orderId]]}
          txHash={view.txHash}
        />
      );
    case "returned":
      return <Notice title="Back in savings" text="The shop wasn’t paid. Your money is in savings and earning again." />;
  }
}
