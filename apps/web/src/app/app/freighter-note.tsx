"use client";

import { useCavosState } from "../cavos-store";

/** Shown while Freighter asks for approval: on testnet it can warn about the fee for no reason. */
export function FreighterNote({ className = "" }: { className?: string }) {
  if (useCavosState().status === "ready") return null;
  return (
    <p className={`text-[16px] leading-normal ${className}`}>
      If Freighter says &ldquo;Insufficient funds for fee&rdquo;, press Got it and confirm as usual. It is a false warning on testnet.
    </p>
  );
}
