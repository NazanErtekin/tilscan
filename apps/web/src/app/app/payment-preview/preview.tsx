"use client";

import { useEffect, useState } from "react";
import type { Quote } from "@/lib/quote";
import { Paying, PaymentFailed, Receipt } from "../scan/payment-screens";
import { BackBar, Button, Screen } from "../ui";

const QUOTE: Quote = {
  quoteId: "preview",
  merchantName: "The cake shop",
  localAmount: 65000,
  localCurrency: "VND",
  usdcAmount: 2.45,
  usdcFee: 0.05,
  usdcTotal: 2.5,
  usdcTotalExact: "2.5000000",
  rate: 26000,
  expiresAt: "",
  mock: true,
};
const SAVINGS = BigInt(5_099_000_000);
const LEFT_TODAY = BigInt(575_000_000);

type Stage = "menu" | "approve-1" | "savings" | "approve-2" | "shop" | "receipt" | "failed" | "retrying" | "returning" | "return-failed";

export default function Preview() {
  const [stage, setStage] = useState<Stage>("menu");
  const [fails, setFails] = useState(false);

  // Each waiting stage moves on by itself, like the real steps will.
  useEffect(() => {
    const next: Partial<Record<Stage, Stage>> = {
      "approve-1": "savings",
      savings: "approve-2",
      "approve-2": "shop",
      shop: fails ? "failed" : "receipt",
      retrying: "receipt",
      returning: "return-failed",
    };
    const to = next[stage];
    if (!to) return;
    const id = setTimeout(() => setStage(to), 2000);
    return () => clearTimeout(id);
  }, [stage, fails]);

  const start = (willFail: boolean) => {
    setFails(willFail);
    setStage("approve-1");
  };

  if (stage === "menu") {
    return (
      <Screen>
        <BackBar href="/app" title="Payment screens" />
        <p className="mb-6 text-[18px] leading-normal">Sample numbers only. Nothing is paid and no wallet is needed.</p>
        <div className="flex flex-col gap-3">
          <Button onClick={() => start(false)}>Play a payment that works</Button>
          <Button kind="outline" onClick={() => start(true)}>
            Play a payment that fails
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <>
      <button
        onClick={() => setStage("menu")}
        className="fixed top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-deep px-4 py-2 text-[14px] whitespace-nowrap text-white"
      >
        Preview, nothing is paid. Back to menu
      </button>
      {stage === "receipt" ? (
        <Receipt quote={QUOTE} savings={SAVINGS} remainingToday={LEFT_TODAY} txHash="" />
      ) : stage === "failed" || stage === "retrying" || stage === "returning" || stage === "return-failed" ? (
        <PaymentFailed
          quote={QUOTE}
          savings={SAVINGS}
          busy={stage === "retrying" ? "retry" : stage === "returning" ? "return" : null}
          error={stage === "return-failed" ? "Couldn’t put it back. Your money is still in your wallet." : null}
          onRetry={() => setStage("retrying")}
          onPutBack={() => setStage("returning")}
        />
      ) : (
        <Paying
          quote={QUOTE}
          step={stage === "approve-1" || stage === "savings" ? "savings" : "shop"}
          needsApproval={stage === "approve-1" || stage === "approve-2"}
        />
      )}
    </>
  );
}
