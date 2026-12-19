"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatStroopsDown } from "@/lib/money";
import { getSavingsRate } from "@/lib/soroban";
import { useTheme } from "../use-theme";
import { QrStand, Tree } from "./art";
import { ButtonLink, BrandBar, Digits, Screen, Spacer } from "./ui";
import { useAccount } from "./use-account";

const ZERO = BigInt(0);
const usd = (v: bigint, decimals = 2) => formatStroopsDown(v, decimals);

/** Yearly rate as a fraction; null while it loads and when it can't be read. */
function useSavingsRate(user: string) {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    getSavingsRate(user).then(
      (r) => active && setRate(r),
      () => {}, // the home screen works without it
    );
    return () => {
      active = false;
    };
  }, [user]);
  return rate;
}

// Design: "Home" and "Home, no money yet". The balance is the live on-chain value with
// 4 decimals, refreshed on every visit.
export default function Home({ user }: { user: string }) {
  const theme = useTheme();
  const { data, error, reload } = useAccount(user);
  const rate = useSavingsRate(user);
  const account = (
    <Link href="/app/account" className="text-[17px] font-medium">
      Account
    </Link>
  );

  if (!data) {
    return (
      <Screen>
        <BrandBar right={account} />
        {error ? (
          <div className="flex flex-col gap-3">
            <p className="text-[18px]">{error}</p>
            <button onClick={() => void reload()} className="self-start text-[17px] underline">
              Try again
            </button>
          </div>
        ) : (
          <p className="text-[18px] text-white/70">Loading your savings…</p>
        )}
      </Screen>
    );
  }

  if (data.savings === ZERO) {
    return (
      <Screen>
        <BrandBar right={account} />
        <p className="text-[18px] font-medium">Your savings</p>
        <p className="text-[56px] leading-tight font-semibold text-gold">$0.00</p>
        <QrStand className="mx-auto mt-6 w-full max-w-[320px]" />
        <h1 className="mt-8 text-[24px] font-semibold">Add money to start earning</h1>
        <p className="mt-2 text-[18px] leading-normal text-white/85">
          Interest starts once your USDC reaches savings. You can pay a shop or take it out later.
        </p>
        <Spacer />
        <ButtonLink href="/app/add" className="mt-8">
          Add money
        </ButtonLink>
      </Screen>
    );
  }

  return (
    <Screen>
      <BrandBar right={account} />
      <p className="text-[18px] font-medium">Your savings, earning now</p>
      <Digits text={usd(data.savings, 4)} className="text-[56px] leading-tight font-semibold text-gold" />
      {rate !== null && (
        <p className="text-[17px] text-white/85">
          About <span className="font-semibold text-white">{(rate * 100).toFixed(1)}% interest</span> a year, on testnet
        </p>
      )}
      <Link href="/app/activity" className="mt-1 self-start text-[17px] underline underline-offset-4">
        See activity
      </Link>

      {theme === "christmas" && <Tree className="mx-auto mt-6 w-full max-w-[240px]" />}
      <Spacer />

      <p className="mt-6 mb-4 text-center text-[18px]">
        {data.remainingToday !== null ? (
          `${usd(data.remainingToday)} left to spend today`
        ) : (
          <Link href="/app/limits" className="underline">
            Set your daily limit before paying
          </Link>
        )}
      </p>
      <div className="grid grid-cols-[minmax(max-content,2fr)_minmax(max-content,3fr)] gap-3">
        <ButtonLink href="/app/add" kind="outline">
          Add money
        </ButtonLink>
        <ButtonLink href="/app/scan">Scan to pay</ButtonLink>
      </div>
    </Screen>
  );
}
