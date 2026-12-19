"use client";

import Link from "next/link";
import type { ThemeSetting } from "@/lib/theme";
import { setThemeSetting, useThemeSetting } from "../../use-theme";
import WalletGate from "../wallet-gate";
import { CopyAddress } from "../copy-address";
import { BackBar, Screen } from "../ui";

const THEMES: { value: ThemeSetting; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "christmas", label: "Christmas" },
  { value: "plain", label: "Plain" },
];

function ThemePicker() {
  const current = useThemeSetting();
  return (
    <fieldset className="border-t border-line py-5">
      <legend className="sr-only">Look</legend>
      <p className="mb-1 text-[19px] font-semibold">Look</p>
      <p className="mb-3 text-[16px] text-white/75">Auto turns on Christmas from 1 December to 1 January.</p>
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => (
          <label
            key={t.value}
            className={`flex h-12 cursor-pointer items-center justify-center rounded-[14px] text-[17px] font-medium has-[:focus-visible]:outline-2 ${
              current === t.value ? "bg-gold text-pine" : "border-2 border-line"
            }`}
          >
            <input
              type="radio"
              name="theme"
              value={t.value}
              checked={current === t.value}
              onChange={() => setThemeSetting(t.value)}
              className="sr-only"
            />
            {t.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function AccountPage() {
  return (
    <WalletGate>
      {(address) => (
        <Screen>
          <BackBar href="/app" title="Account" />
          <section className="pb-6">
            <p className="mb-1 text-[19px] font-semibold">Wallet</p>
            <p className="mb-3 text-[16px] text-white/75">Freighter on Stellar testnet</p>
            <CopyAddress address={address} kind="outline" />
          </section>
          <Link href="/app/limits" className="flex items-center justify-between border-t border-line py-5 text-[19px] font-semibold">
            Limits <span aria-hidden="true">›</span>
          </Link>
          <Link href="/app/activity" className="flex items-center justify-between border-t border-line py-5 text-[19px] font-semibold">
            Activity <span aria-hidden="true">›</span>
          </Link>
          <Link href="/app/add" className="flex items-center justify-between border-t border-line py-5 text-[19px] font-semibold">
            Add money <span aria-hidden="true">›</span>
          </Link>
          <Link href="/app/take-out" className="flex items-center justify-between border-t border-line py-5 text-[19px] font-semibold">
            Take money out <span aria-hidden="true">›</span>
          </Link>
          <ThemePicker />
          <p className="border-t border-line pt-5 text-[16px] text-white/75">
            To switch or disconnect the wallet, use Freighter. Tilscan follows the account it shows.
          </p>
        </Screen>
      )}
    </WalletGate>
  );
}
