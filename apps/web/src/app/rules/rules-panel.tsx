"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ContractError,
  getFastPayAllowance,
  getRemainingToday,
  getRules,
  getShareBalance,
  setFastPay,
  setRules,
  type Rules,
} from "@/lib/soroban";
import { fromStroops, toStroops } from "@/lib/usdc";
import { freighterSigner, useWallet } from "../use-wallet";

// How long a fast-pay approval lasts before the user has to renew it.
const FAST_PAY_DAYS = 30;

type ChainData = {
  rules: Rules | null;
  remainingToday: bigint | null;
  shares: bigint;
  allowance: bigint;
};

const message = (e: unknown) =>
  e instanceof ContractError ? e.message : "Something went wrong talking to the network. Try again.";

const btn =
  "rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black";
const input =
  "rounded-xl border border-zinc-300 bg-white p-3 text-lg disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900";

const ZERO = BigInt(0);

async function fetchChainData(user: string): Promise<ChainData> {
  const [rules, shares, allowance] = await Promise.all([
    getRules(user),
    getShareBalance(user),
    getFastPayAllowance(user),
  ]);
  // remaining_today errors when there are no rules, so only ask when there are.
  const remainingToday = rules ? await getRemainingToday(user) : null;
  return { rules, remainingToday, shares, allowance };
}

/** Wallet gate: the editor only mounts for a connected testnet account. */
export default function RulesPanel() {
  const { state, connect, connectError } = useWallet();

  if (state.status === "loading") return null;
  if (state.status === "missing") {
    return <p className="text-zinc-600 dark:text-zinc-400">Install Freighter to set spending rules.</p>;
  }
  if (state.status === "disconnected") {
    return (
      <div className="flex flex-col gap-2">
        <button onClick={connect} className={btn}>
          Connect wallet
        </button>
        {connectError && <p className="text-sm text-red-600">{connectError}</p>}
      </div>
    );
  }
  if (state.network !== "TESTNET") {
    return <p className="text-sm text-amber-600">Switch Freighter to Testnet to set spending rules.</p>;
  }
  // Keyed by address: switching accounts in Freighter starts a fresh editor, so data,
  // messages and in-flight loads of the previous account can never show up here.
  return <RulesEditor key={state.address} user={state.address} />;
}

function RulesEditor({ user }: { user: string }) {
  const [data, setData] = useState<ChainData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [limitText, setLimitText] = useState("");
  const [minText, setMinText] = useState("");
  const [busy, setBusy] = useState<null | "rules" | "fastpay">(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Only the newest load may write state (a retry or a reload after saving can overlap).
  const loadSeq = useRef(0);
  const mounted = useRef(true);

  const applyLoad = useCallback(async (fillForm: boolean) => {
    const seq = ++loadSeq.current;
    try {
      const d = await fetchChainData(user);
      if (seq !== loadSeq.current || !mounted.current) return;
      setLoadError(null);
      setData(d);
      if (fillForm) {
        setLimitText(d.rules ? fromStroops(d.rules.dailyLimit) : "");
        setMinText(d.rules ? fromStroops(d.rules.minVaultBalance) : "");
      }
    } catch (e) {
      if (seq !== loadSeq.current || !mounted.current) return;
      setLoadError(message(e));
    }
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    // setState only happens after the network answers, inside applyLoad.
    const t = setTimeout(() => void applyLoad(true), 0);
    return () => {
      clearTimeout(t);
      mounted.current = false;
    };
  }, [applyLoad]);

  if (loadError && !data) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-red-600">{loadError}</p>
        <button onClick={() => void applyLoad(true)} className="self-start text-sm underline">
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-zinc-600 dark:text-zinc-400">Loading your rules…</p>;

  const fastPayOn = data.allowance > ZERO;

  async function saveRules() {
    setFormError(null);
    setNotice(null);
    const dailyLimit = toStroops(limitText);
    const minVaultBalance = toStroops(minText.trim() || "0");
    if (dailyLimit === null || dailyLimit <= ZERO) {
      return setFormError("Enter a daily limit above zero, for example 50 or 50.25.");
    }
    if (minVaultBalance === null) {
      return setFormError("Enter the minimum to keep as an amount, for example 100, or leave it empty for 0.");
    }
    setBusy("rules");
    try {
      await setRules(user, { dailyLimit, minVaultBalance }, freighterSigner(user));
      setNotice("Rules saved on chain.");
      await applyLoad(true);
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function toggleFastPay() {
    setFormError(null);
    setNotice(null);
    setBusy("fastpay");
    try {
      // On: let the contract pull up to the shares held now. The daily limit still caps every day.
      await setFastPay(user, fastPayOn ? ZERO : data!.shares, FAST_PAY_DAYS, freighterSigner(user));
      setNotice(fastPayOn ? "Fast pay is off." : `Fast pay is on for ${FAST_PAY_DAYS} days.`);
      await applyLoad(false);
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(null);
    }
  }

  const fastPayBlocked = !fastPayOn && (!data.rules || data.shares === ZERO);

  return (
    <div className="flex flex-col gap-8">
      {loadError && (
        // The change itself went through; only the refresh after it failed.
        <div className="flex flex-col gap-1 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p>Could not refresh from the network, so what you see may be out of date. {loadError}</p>
          <button onClick={() => void applyLoad(true)} className="self-start underline">
            Refresh
          </button>
        </div>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void saveRules();
        }}
      >
        <h2 className="text-lg font-semibold">Limits</h2>
        {!data.rules && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            You have no rules yet. Payments need them, so set them first.
          </p>
        )}
        <label className="flex flex-col gap-2 text-sm font-medium">
          Daily limit (USDC)
          <input
            inputMode="decimal"
            value={limitText}
            onChange={(e) => setLimitText(e.target.value)}
            disabled={busy !== null}
            placeholder="50"
            className={input}
          />
          <span className="font-normal text-zinc-500">The most that can leave your vault in one UTC day.</span>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Always keep in the vault (USDC)
          <input
            inputMode="decimal"
            value={minText}
            onChange={(e) => setMinText(e.target.value)}
            disabled={busy !== null}
            placeholder="0"
            className={input}
          />
          <span className="font-normal text-zinc-500">A payment that would go below this is refused.</span>
        </label>
        {data.remainingToday !== null && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Left to spend today: <span className="font-mono">{fromStroops(data.remainingToday)} USDC</span>
          </p>
        )}
        <button type="submit" disabled={busy !== null} className={btn}>
          {busy === "rules" ? "Confirm in Freighter…" : data.rules ? "Save changes" : "Save rules"}
        </button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Fast pay</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          With fast pay on, you sign once now and payments need no extra signature. The limits above
          still apply, and the money only ever goes to your own account.
        </p>
        <p className="text-sm">
          Status:{" "}
          <span className={fastPayOn ? "font-medium text-emerald-600" : "font-medium"}>
            {fastPayOn ? "On" : "Off"}
          </span>
        </p>
        {fastPayBlocked && (
          <p className="text-sm text-zinc-500">
            {!data.rules ? "Save your limits first." : "Deposit into the vault first; you have no vault shares yet."}
          </p>
        )}
        <button
          onClick={toggleFastPay}
          disabled={busy !== null || fastPayBlocked}
          className="self-start rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium disabled:opacity-50 dark:border-zinc-700"
        >
          {busy === "fastpay" ? "Confirm in Freighter…" : fastPayOn ? "Turn fast pay off" : "Turn fast pay on"}
        </button>
      </section>

      {notice && <p className="text-sm text-emerald-600">{notice}</p>}
      {formError && <p className="text-sm text-red-600">{formError}</p>}
    </div>
  );
}
