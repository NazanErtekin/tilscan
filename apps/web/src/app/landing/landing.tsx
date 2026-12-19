"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { formatLocal, formatUsd } from "@/lib/money";
import { daysUntilChristmas, daysUntilNewYear, isNewYearSeason, type Theme } from "@/lib/theme";
import { Digits } from "../app/ui";
import { Brand } from "../brand";
import { useTheme } from "../use-theme";
import {
  BULB_COUNT,
  BreadArt,
  CakeArt,
  ChocolateArt,
  CoffeeArt,
  CounterStand,
  FlowersArt,
  FruitArt,
  GiftTree,
  LanternArt,
  PanettoneArt,
} from "./art";

// Everything on this page is a simulation: sample balance, prices and rates, no network.

type Product = { name: string; noun: string; local: number; currency: string; cents: number; Art: ComponentType };

const PRODUCTS: Record<Theme, Product[]> = {
  christmas: [
    { name: "Holiday cake", noun: "cake", local: 65000, currency: "VND", cents: 250, Art: CakeArt },
    { name: "Star lantern", noun: "lantern", local: 580, currency: "PHP", cents: 1000, Art: LanternArt },
    { name: "Panettone", noun: "panettone", local: 27, currency: "BRL", cents: 500, Art: PanettoneArt },
    { name: "Hot chocolate", noun: "hot chocolate", local: 7.4, currency: "PEN", cents: 200, Art: ChocolateArt },
  ],
  plain: [
    { name: "Coffee", noun: "coffee", local: 39000, currency: "VND", cents: 150, Art: CoffeeArt },
    { name: "Fruit", noun: "fruit", local: 174, currency: "PHP", cents: 300, Art: FruitArt },
    { name: "Flowers", noun: "flowers", local: 21.6, currency: "BRL", cents: 400, Art: FlowersArt },
    { name: "Bread", noun: "bread", local: 7.4, currency: "PEN", cents: 200, Art: BreadArt },
  ],
};

const COPY = {
  christmas: { title: ["Still earning on", "Christmas morning"], pick: "Pick a gift and light the tree" },
  newYear: { title: ["Still earning", "into the new year"], pick: "Pick a gift and light the tree" },
  plain: { title: ["Your dollars", "earn till you scan"], pick: "Pick something to buy" },
};

const START_BALANCE = 512.4;
const DAILY_LIMIT_CENTS = 6000;
const READING_MS = 900;
// Sped up so the growth is visible; the note under the products says so.
const TICK_MS = 100;
const EARNED_PER_TICK = 0.0002;

const countdown = (days: number, event: string, greeting: string) =>
  days === 0 ? greeting : `${days} ${days === 1 ? "day" : "days"} until ${event}`;

/** Adds `count` random bulbs to the ones already lit. */
function lightMore(lit: number[], count: number) {
  const dark = Array.from({ length: BULB_COUNT }, (_, i) => i).filter((i) => !lit.includes(i));
  const next = [...lit];
  for (let k = 0; k < count && dark.length > 0; k++) {
    next.push(...dark.splice(Math.floor(Math.random() * dark.length), 1));
  }
  return next;
}

const noSubscription = () => () => {};

/** False in the server's HTML, true in the browser, where the date and theme are known. */
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

export default function Landing() {
  const theme = useTheme();
  const hydrated = useHydrated();
  return (
    <>
      <noscript>
        <style>{".landing-pending{visibility:visible!important}"}</style>
      </noscript>
      {/* The server can't know the visitor's date, so wait instead of flashing the wrong theme. */}
      <div className={`flex-1 bg-snow text-pine ${hydrated ? "" : "landing-pending invisible"}`}>
        <Page key={theme} theme={theme} />
      </div>
    </>
  );
}

function LiveBalance({ spentCents }: { spentCents: number }) {
  const [earned, setEarned] = useState(0);
  useEffect(() => {
    // "Reduce motion" keeps the balance still.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setEarned((e) => e + EARNED_PER_TICK), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <Digits
      text={formatUsd(START_BALANCE + earned - spentCents / 100, 4)}
      className="text-[44px] leading-[1.15] font-semibold tracking-[-0.03em] lg:text-[68px]"
    />
  );
}

const WIDTH = "mx-auto w-full max-w-[1200px] px-5 lg:px-10";

function Page({ theme }: { theme: Theme }) {
  const christmas = theme === "christmas";
  const products = PRODUCTS[theme];
  const newYear = christmas && isNewYearSeason();
  const copy = COPY[newYear ? "newYear" : theme];

  const [paid, setPaid] = useState<boolean[]>(() => products.map(() => false));
  const [lit, setLit] = useState<number[]>([]); // bulbs on the tree
  const [spent, setSpent] = useState(0); // cents
  const [reading, setReading] = useState<number | null>(null);
  const [refused, setRefused] = useState<number | null>(null); // last tap went over the limit
  const [message, setMessage] = useState("Nothing spent yet");
  const [round, setRound] = useState(0); // a new key restarts the balance on "Start over"
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // One payment at a time, so this state cannot change between the tap and the timer.
  function pay(i: number) {
    if (reading !== null) return;
    const p = products[i];
    setReading(i);
    setRefused(null);
    timer.current = setTimeout(() => {
      setReading(null);
      const price = formatUsd(p.cents / 100);
      if (spent + p.cents > DAILY_LIMIT_CENTS) {
        setRefused(i);
        setMessage(`Payment stopped. ${price} more would pass your $${DAILY_LIMIT_CENTS / 100} daily limit.`);
        return;
      }
      setSpent(spent + p.cents);
      if (!paid[i]) {
        // An even share each, so the fourth different gift lights the last bulb.
        const unpaid = paid.filter((v) => !v).length;
        setLit(lightMore(lit, Math.ceil((BULB_COUNT - lit.length) / unpaid)));
        setPaid(paid.map((v, k) => v || k === i));
      }
      setMessage(`${price} paid for the ${p.noun}. The rest is still earning.`);
    }, READING_MS);
  }

  function startOver() {
    clearTimeout(timer.current);
    setReading(null);
    setPaid(products.map(() => false));
    setLit([]);
    setSpent(0);
    setRefused(null);
    setMessage("Nothing spent yet");
    setRound((r) => r + 1);
  }

  const focus = "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-pine";

  return (
    <>
      <header className={`${WIDTH} flex items-center justify-between gap-4 pt-7`}>
        <Brand className="text-[28px] tracking-[-0.02em]" />
        {christmas && (
          <span className="text-right text-[17px] text-muted">
            {newYear ? countdown(daysUntilNewYear(), "New Year", "Happy New Year") : countdown(daysUntilChristmas(), "Christmas", "Merry Christmas")}
          </span>
        )}
      </header>

      <main>
        <section className={`${WIDTH} grid items-center gap-12 pt-11 pb-16 lg:grid-cols-[1.25fr_1fr] lg:gap-8 lg:pt-6`}>
          <div>
            <h1 className="text-[44px] leading-[1.02] font-semibold tracking-[-0.03em] lg:text-[74px]">
              {copy.title[0]} <br className="hidden lg:block" />
              {copy.title[1]}
            </h1>
            <p className="mt-7 max-w-[470px] text-[20px] leading-normal text-muted">
              Pay shops in local money, straight from dollar savings that keep earning.
            </p>
            <p className="mt-10 text-[18px]">Your savings, earning now</p>
            <LiveBalance key={round} spentCents={spent} />
            <p role="status" className="mt-1 min-h-[54px] text-[18px] leading-normal text-muted sm:min-h-[27px]">
              {message}
            </p>
            <Link
              href="/app"
              className={`mt-7 inline-flex h-14 items-center rounded-[10px] px-7 text-[18px] font-semibold text-white ${focus} ${christmas ? "bg-red" : "bg-pine-2"}`}
            >
              Open the app demo
            </Link>
          </div>
          {christmas ? (
            <GiftTree lit={lit} className="mx-auto w-full max-w-[340px] lg:max-w-[430px]" />
          ) : (
            <CounterStand paid={spent > 0} className="mx-auto w-full max-w-[340px] lg:max-w-[400px] lg:self-end" />
          )}
        </section>

        <section className="bg-mist">
          <div className={`${WIDTH} py-16`}>
            <h2 className="text-[30px] leading-[1.1] font-semibold tracking-[-0.01em] lg:text-[42px]">{copy.pick}</h2>
            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {products.map((p, i) => {
                const status = reading === i ? "Reading the code" : refused === i ? `Over the $${DAILY_LIMIT_CENTS / 100} limit` : paid[i] ? "Shop paid" : "Scan and pay";
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => pay(i)}
                    aria-disabled={reading !== null}
                    className={`flex cursor-pointer flex-col rounded-[10px] bg-white p-[22px] text-left aria-disabled:cursor-default ${focus}`}
                  >
                    <p.Art />
                    <span className="mt-4 text-[21px] font-semibold">{p.name}</span>
                    <span className="mt-2 flex w-full justify-between text-[17px] font-medium">
                      <span>{formatLocal(p.local, p.currency)}</span>
                      <span>{formatUsd(p.cents / 100)}</span>
                    </span>
                    <span className={`mt-3 text-[17px] font-semibold ${christmas && status !== "Shop paid" ? "text-red" : "text-pine-3"}`}>
                      {status}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex flex-col items-start justify-between gap-4 sm:flex-row sm:gap-8">
              <p className="text-[16px] leading-normal text-muted">
                Sample balance, prices and rates. Interest is sped up here, varies in real life and isn’t guaranteed.
              </p>
              <button type="button" onClick={startOver} className={`shrink-0 cursor-pointer text-[17px] font-semibold underline underline-offset-4 ${focus}`}>
                Start over
              </button>
            </div>
          </div>
        </section>

        <section className="bg-pine-2 text-white">
          <div className={`${WIDTH} grid gap-10 py-16 lg:grid-cols-3`}>
            {[
              ["Scan", "Use the QR code the shop already has. The seller needs nothing new."],
              ["Approve", "See the price in dollars, held for 120 seconds. Only that amount leaves your savings."],
              ["Stay in control", "Set a daily limit and an amount that always stays. Payments that break either don’t go through."],
            ].map(([title, text]) => (
              <div key={title}>
                <h2 className="text-[23px] font-semibold">{title}</h2>
                <p className="mt-2 max-w-[330px] text-[18px] leading-normal text-white/85">{text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className={`${WIDTH} flex flex-col justify-between gap-2 py-7 text-[16px] text-muted sm:flex-row sm:gap-8`}>
        <p>Built on Stellar with DeFindex, Blend and Gaian.</p>
        <p>Hackathon demo on testnet. No real money moves.</p>
      </footer>
    </>
  );
}
