"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type Activity, getActivity, readReceipts, type SavedReceipt } from "@/lib/activity";
import { formatLocal, formatStroopsDown, formatUsdUp } from "@/lib/money";
import { fromStroops } from "@/lib/usdc";
import { BackBar, Screen } from "../ui";

type Loaded = { items: Activity[]; complete: boolean; receipts: Record<string, SavedReceipt> };

const TEXT: Record<Activity["kind"], string> = {
  paid: "Shop payment",
  "set-aside": "Taken out for a payment",
  added: "Added money",
  taken: "Took money out",
};

const isToday = (d: Date) => d.toDateString() === new Date().toDateString();

function Item({ item, receipt }: { item: Activity; receipt?: SavedReceipt }) {
  const time = item.at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const when = isToday(item.at) ? time : `${item.at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
  const local = receipt ? `${formatLocal(receipt.localAmount, receipt.localCurrency)} · ` : "";
  // Payments round up like the receipt did, the rest is cut down like the balance.
  const usd = item.kind === "paid" ? formatUsdUp(Number(fromStroops(item.amount))) : formatStroopsDown(item.amount);
  return (
    <li className="border-t border-line">
      <a
        href={`https://stellar.expert/explorer/testnet/tx/${item.txHash}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-baseline justify-between gap-4 py-[14px]"
      >
        <span className="min-w-0">
          <span className="block text-[18px] font-medium break-words">{receipt?.merchantName ?? TEXT[item.kind]}</span>
          <span className="block text-[16px] text-white/75">
            {local}
            {when}
          </span>
        </span>
        <span className="shrink-0 text-[18px] font-semibold">
          {item.kind === "added" ? "+" : "−"}
          {usd}
        </span>
      </a>
    </li>
  );
}

// Design: "Activity". The design also lists interest. That needs the value of shares
// received from other people, which the history doesn't give, so it is left out.
export default function ActivityList({ user }: { user: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const activity = await getActivity(user);
      setData({ ...activity, receipts: readReceipts() });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your activity.");
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const groups = data
    ? [
        { title: "Today", items: data.items.filter((i) => isToday(i.at)) },
        { title: "Earlier", items: data.items.filter((i) => !isToday(i.at)) },
      ].filter((g) => g.items.length > 0)
    : [];

  return (
    <Screen>
      <BackBar href="/app" title="Activity" />
      {!data && !error && <p className="text-[18px] text-white/70">Loading your activity…</p>}
      {error && (
        <div role="alert" className="flex flex-col gap-3">
          <p className="text-[18px]">{error}</p>
          <button type="button" onClick={() => void load()} className="self-start text-[17px] underline">
            Try again
          </button>
        </div>
      )}
      {data && groups.length === 0 && (
        <p className="text-[18px] leading-normal">
          Nothing here yet.{" "}
          <Link href="/app/add" className="underline">
            Add money
          </Link>{" "}
          to get started.
        </p>
      )}
      {groups.map((g) => (
        <section key={g.title} className="mb-8">
          <h2 className="mb-3 text-[19px] font-semibold">{g.title}</h2>
          <ul>
            {g.items.map((i) => (
              <Item key={i.id} item={i} receipt={data?.receipts[i.txHash]} />
            ))}
          </ul>
        </section>
      ))}
      {groups.length > 0 && (
        <p className="text-[16px] leading-normal text-white/75">
          Read from Stellar testnet. Tap an entry to see it there.
          {!data?.complete && " Older entries may be missing here."}
        </p>
      )}
    </Screen>
  );
}
