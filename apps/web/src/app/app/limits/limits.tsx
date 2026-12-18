"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ContractError, getFastPayAllowance, getShareBalance, setFastPay, setRules } from "@/lib/soroban";
import { formatStroopsDown, formatUsd } from "@/lib/money";
import { fromStroops } from "@/lib/usdc";
import { freighterSigner } from "../../use-wallet";
import { useAccount, type AccountData } from "../use-account";
import { BackBar, Button, Screen, Spacer } from "../ui";

const UNIT = BigInt(10_000_000); // 1 USDC in stroops
const ZERO = BigInt(0);
const DAILY_STEP = BigInt(10) * UNIT; // design: steps of $10 and $50
const KEEP_STEP = BigInt(50) * UNIT;
const DAILY_MIN = DAILY_STEP;
const DAILY_MAX = BigInt(100_000) * UNIT;
const KEEP_MAX = BigInt(10_000_000) * UNIT;
const DEFAULT_DAILY = BigInt(60) * UNIT;
const FAST_PAY_DAYS = 30;

const usd = (v: bigint) => {
  const n = Number(fromStroops(v));
  return formatUsd(n, Number.isInteger(n) ? 0 : 2);
};
const message = (e: unknown) => (e instanceof ContractError ? e.message : "Something went wrong. Try again.");
// Next multiple of the step, so a saved $10 goes to $50 and not $60.
const stepUp = (v: bigint, step: bigint) => (v / step + BigInt(1)) * step;
const stepDown = (v: bigint, step: bigint) => (v % step === ZERO ? v - step : v - (v % step));
const clamp = (v: bigint, lo: bigint, hi: bigint) => (v < lo ? lo : v > hi ? hi : v);

// Design: "Limits". Values are written to the spending-rules Soroban contract.
export default function Limits({ user }: { user: string }) {
  const { data, error, reload } = useAccount(user);

  if (!data) {
    return (
      <Screen>
        <BackBar href="/app" title="Limits" />
        {error ? (
          <div className="flex flex-col gap-3">
            <p className="text-[18px]">{error}</p>
            <button onClick={() => void reload()} className="self-start text-[17px] underline">
              Try again
            </button>
          </div>
        ) : (
          <p className="text-[18px] text-white/70">Loading your limits…</p>
        )}
      </Screen>
    );
  }
  // Remount the editor whenever the saved rules change, so its fields start from them.
  const key = data.rules ? `${data.rules.dailyLimit}-${data.rules.minVaultBalance}` : "none";
  return <Editor key={key} user={user} data={data} reload={reload} />;
}

function Stepper({ label, value, step, min, max, onChange, help, disabled }: {
  label: string;
  value: bigint;
  step: bigint;
  min: bigint;
  max: bigint;
  onChange: (v: bigint) => void;
  help: string;
  disabled: boolean;
}) {
  const btn = "flex h-[60px] w-[60px] items-center justify-center rounded-[14px] bg-pine-3 text-[28px] font-semibold disabled:opacity-40";
  return (
    <section className="border-t border-line py-5">
      <h2 className="text-[19px] font-semibold">{label}</h2>
      <div className="my-3 flex items-center justify-between">
        <button type="button" className={btn} aria-label={`Lower ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => onChange(clamp(stepDown(value, step), min, max))}>
          −
        </button>
        <span className="text-[54px] leading-none font-semibold text-gold" aria-live="polite">
          {usd(value)}
        </span>
        <button type="button" className={btn} aria-label={`Raise ${label.toLowerCase()}`} disabled={disabled || value >= max} onClick={() => onChange(clamp(stepUp(value, step), min, max))}>
          +
        </button>
      </div>
      <p className="text-[17px] text-white/85">{help}</p>
    </section>
  );
}

function Editor({ user, data, reload }: { user: string; data: AccountData; reload: () => Promise<boolean> }) {
  const [daily, setDaily] = useState(data.rules?.dailyLimit ?? DEFAULT_DAILY);
  const [keep, setKeep] = useState(data.rules?.minVaultBalance ?? ZERO);
  const [busy, setBusy] = useState<null | "save" | "fastpay">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // What is on chain. Normally a save remounts the editor via reload; if that refresh fails,
  // this still marks the new values as saved so the button can't send them twice.
  const [saved, setSaved] = useState(data.rules);
  const [fast, setFast] = useState<{ shares: bigint; allowance: bigint } | null>(null);
  const mounted = useRef(true);

  const loadFast = useCallback(async () => {
    try {
      const [shares, allowance] = await Promise.all([getShareBalance(user), getFastPayAllowance(user)]);
      if (mounted.current) setFast({ shares, allowance });
    } catch {
      // Fast pay status is secondary; the limits still work without it.
    }
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    const t = setTimeout(() => void loadFast(), 0);
    return () => {
      clearTimeout(t);
      mounted.current = false;
    };
  }, [loadFast]);

  const changed = !saved || daily !== saved.dailyLimit || keep !== saved.minVaultBalance;

  async function save() {
    setFormError(null);
    setNotice(null);
    setBusy("save");
    try {
      const rules = { dailyLimit: daily, minVaultBalance: keep };
      await setRules(user, rules, freighterSigner(user));
      if (!mounted.current) return;
      setSaved(rules);
      setNotice("Limits saved.");
      // On success this remounts the editor with the values read back from chain.
      if (!(await reload()) && mounted.current) {
        setFormError("Saved, but the latest numbers could not load. Reload the page to see them.");
      }
    } catch (e) {
      if (mounted.current) setFormError(message(e));
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  async function toggleFastPay() {
    if (!fast) return;
    const on = fast.allowance > ZERO;
    setFormError(null);
    setNotice(null);
    setBusy("fastpay");
    try {
      await setFastPay(user, on ? ZERO : fast.shares, FAST_PAY_DAYS, freighterSigner(user));
      if (!mounted.current) return;
      // Show the new state now; loadFast replaces it with the chain's view if it can.
      setFast({ shares: fast.shares, allowance: on ? ZERO : fast.shares });
      setNotice(on ? "Fast pay is off." : `Fast pay is on for ${FAST_PAY_DAYS} days.`);
      await loadFast();
    } catch (e) {
      if (mounted.current) setFormError(message(e));
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  const fastOn = !!fast && fast.allowance > ZERO;
  const fastBlocked = !fastOn && (!saved || !fast || fast.shares === ZERO);

  return (
    <Screen>
      <BackBar href="/app" title="Limits" />
      {!saved && <p className="mb-4 text-[17px] text-white/85">Set these once before your first payment.</p>}
      <Stepper
        label="Daily limit"
        value={daily}
        step={DAILY_STEP}
        min={DAILY_MIN}
        max={DAILY_MAX}
        onChange={setDaily}
        help="The most you can spend in one day."
        disabled={busy !== null}
      />
      <Stepper
        label="Always stays"
        value={keep}
        step={KEEP_STEP}
        min={ZERO}
        max={KEEP_MAX}
        onChange={setKeep}
        help="Payments stop before savings drop below this."
        disabled={busy !== null}
      />
      {data.remainingToday !== null && (
        <p className="mt-2 text-[18px]">
          You can spend <strong>{formatStroopsDown(data.remainingToday)}</strong> more today.
        </p>
      )}

      <section className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-5">
        <div>
          <h2 className="text-[19px] font-semibold">Fast pay {fastOn ? "on" : "off"}</h2>
          <p className="text-[16px] text-white/75">
            {fastBlocked
              ? !saved
                ? "Save your limits first."
                : "Add money to savings first."
              : "Pay with one signature. Limits still apply."}
          </p>
        </div>
        <button
          onClick={toggleFastPay}
          disabled={busy !== null || fastBlocked}
          className="shrink-0 rounded-[14px] border-2 border-line px-4 py-2 text-[17px] font-medium disabled:opacity-40"
        >
          {busy === "fastpay" ? "Confirm in Freighter…" : fastOn ? "Turn off" : "Turn on"}
        </button>
      </section>

      {notice && <p className="mt-4 text-[17px] text-gold">{notice}</p>}
      {formError && <p className="mt-4 text-[17px] text-gold">{formError}</p>}
      <Spacer />
      <Button className="mt-8" onClick={save} disabled={busy !== null || !changed}>
        {busy === "save" ? "Confirm in Freighter…" : changed ? "Save limits" : "Limits saved"}
      </Button>
    </Screen>
  );
}
