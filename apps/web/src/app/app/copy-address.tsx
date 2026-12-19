"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

/** The wallet address in full, with a Copy button that says when it worked. */
export function CopyAddress({ address, kind = "gold" }: { address: string; kind?: "gold" | "outline" }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(address);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    timer.current = setTimeout(() => setStatus("idle"), 2500);
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-[14px] bg-pine-3 p-4 font-mono text-[16px] leading-relaxed break-all select-all">{address}</p>
      <Button kind={kind} onClick={copy}>
        {status === "copied" ? "Copied" : status === "failed" ? "Select the address to copy it" : "Copy wallet address"}
      </Button>
      <p className="sr-only" aria-live="polite">
        {status === "copied" ? "Address copied" : ""}
      </p>
    </div>
  );
}
