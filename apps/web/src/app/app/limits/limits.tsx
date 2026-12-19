"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ContractError, getFastPayAllowance, getSavingsValue, getShareBalance, setFastPay, setRules } from "@/lib/soroban";
import { formatStroopsDown } from "@/lib/money";
import { fromStroops } from "@/lib/usdc";
import { walletSigner } from "../../use-wallet";
import { AmountField, readAmount } from "../amount-field";
import { useAccount, type AccountData } from "../use-account";
import { FreighterNote } from "../freighter-note";
import { BackBar, Button, Screen, Spacer } from "../ui";

const UNIT = BigInt(10_000_000); // 1 USDC in stroops
const ZERO = BigInt(0);
const DAILY_STEP = BigInt(10) * UNIT; // design: steps of $10 and $50
const KEEP_STEP = BigInt(50) * UNIT;
const DAILY_MIN = UNIT;
const DAILY_MAX = BigInt(100_000) * UNIT;
const KEEP_MAX = BigInt(10_000_000) * UNIT;
const DEFAULT_DAILY = BigInt(60) * UNIT;
const FAST_PAY_DAYS = 30;

const message = (e: unknown) => (e instanceof ContractError ? e.message : "Something went wrong. Try again.");
const FORM_ID = "limits-form";

// Design: "Limits". Values are written to the spending-rules Soroban contract.
export default function Limits({ user }: { user: string }) {
  const { data, error, reload } = useAccount(user);
  // Kept here because the editor remounts after a save and would lose its message.
  const [savedOnce, setSavedOnce] = useState(false);
  // Leaving only hides the page, so clear old messages here and in the editor.
  useLayoutEffect(() => () => setSavedOnce(false), []);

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
  return <Editor key={key} user={user} data={data} reload={reload} justSaved={savedOnce} onSaved={() => setSavedOnce(true)} />;
}

function Editor({ user, data, reload, justSaved, onSaved }: {
  user: string;
  data: AccountData;
  reload: () => Promise<boolean>;
  justSaved: boolean;
  onSaved: () => void;
}) {
  const [dailyText, setDailyText] = useState(() => fromStroops(data.rules?.dailyLimit ?? DEFAULT_DAILY));
  const [keepText, setKeepText] = useState(() => fromStroops(data.rules?.minVaultBalance ?? ZERO));
  const [busy, setBusy] = useState<null | "save" | "on" | "off">(null);
  const [notice, setNotice] = useState<string | null>(justSaved ? "Limits saved." : null);
  const [formError, setFormError] = useState<string | null>(null);
  // What is on chain. Normally a save remounts the editor via reload; if that refresh fails,
  // this still marks the new values as saved so the button can't send them twice.
  const [saved, setSaved] = useState(data.rules);
  const [fast, setFast] = useState<{ shares: bigint; usdc: bigint; allowance: bigint } | null>(null);
  const mounted = useRef(true);

  const loadFast = useCallback(async () => {
    try {
      const [savings, allowance] = await Promise.all([getSavingsValue(user), getFastPayAllowance(user)]);
      if (mounted.current) setFast({ ...savings, allowance });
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

  useLayoutEffect(
    () => () => {
      setNotice(null);
      setFormError(null);
    },
    [],
  );

  const daily = readAmount(dailyText, DAILY_MIN, DAILY_MAX).value;
  const keep = readAmount(keepText, ZERO, KEEP_MAX).value;
  const valid = daily !== null && keep !== null;
  const changed = !saved || daily !== saved.dailyLimit || keep !== saved.minVaultBalance;

  async function save() {
    if (daily === null || keep === null || busy !== null) return;
    setFormError(null);
    if (!changed) return setNotice("These limits are already saved. Change an amount to save new ones.");
    setNotice(null);
    setBusy("save");
    try {
      const rules = { dailyLimit: daily, minVaultBalance: keep };
      await setRules(user, rules, walletSigner(user));
      if (!mounted.current) return;
      setSaved(rules);
      setNotice("Limits saved.");
      onSaved();
      // On success this remounts the editor with the values read back from chain.
      if (!(await reload()) && mounted.current) {
        setFormError("Saved, but the latest numbers could not load. Reload the page to see them.");
      }
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(null); // also while hidden, or the buttons would stay off
    }
  }

  /** Turning on also renews: it covers today's savings again, for another 30 days. */
  async function changeFastPay(turnOn: boolean) {
    if (!fast || busy !== null) return;
    setFormError(null);
    setNotice(null);
    setBusy(turnOn ? "on" : "off");
    try {
      // Read the shares now: money may have been added or spent since the page loaded.
      const shares = turnOn ? await getShareBalance(user) : ZERO;
      if (turnOn && shares === ZERO) throw new ContractError("Add money to savings first.");
      await setFastPay(user, shares, FAST_PAY_DAYS, walletSigner(user));
      if (!mounted.current) return;
      // Show the new state now; loadFast replaces it with the chain's view if it can.
      setFast({ ...fast, shares: turnOn ? shares : fast.shares, allowance: shares });
      setNotice(turnOn ? `Fast pay is on for ${FAST_PAY_DAYS} days.` : "Fast pay is off.");
      await loadFast();
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(null); // also while hidden, or the buttons would stay off
    }
  }

  const edit = (setText: (t: string) => void) => (t: string) => {
    setText(t);
    setNotice(null);
    setFormError(null);
  };

  const fastOn = !!fast && fast.allowance > ZERO;
  const coversAll = !!fast && fast.allowance >= fast.shares;
  // Paying uses the permission up, and money added later is not part of it.
  const covered = !fast || fast.shares === ZERO ? ZERO : coversAll ? fast.usdc : (fast.usdc * fast.allowance) / fast.shares;
  const fastBlocked = !fastOn && (!saved || !fast || fast.shares === ZERO);

  const fastButton = "rounded-[14px] border-2 border-line px-4 py-2 text-[17px] font-medium disabled:opacity-40";

  return (
    <Screen>
      <BackBar href="/app" title="Limits" />
      {!saved && <p className="mb-4 text-[17px] text-white/85">Set these once before your first payment.</p>}
      <AmountField
        form={FORM_ID}
        label="Daily limit"
        text={dailyText}
        step={DAILY_STEP}
        min={DAILY_MIN}
        max={DAILY_MAX}
        onChange={edit(setDailyText)}
        help="The most you can spend in one day."
        disabled={busy !== null}
      />
      <AmountField
        form={FORM_ID}
        label="Always stays"
        text={keepText}
        step={KEEP_STEP}
        min={ZERO}
        max={KEEP_MAX}
        onChange={edit(setKeepText)}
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
              : !fastOn
                ? "Pay with one signature. Limits still apply."
                : coversAll
                  ? "Covers all your savings. Limits still apply."
                  : `Covers ${formatStroopsDown(covered)} of your ${formatStroopsDown(fast!.usdc)}. Renew to cover it all.`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          {fastOn && (
            <button type="button" onClick={() => void changeFastPay(true)} disabled={busy !== null} className={fastButton}>
              {busy === "on" ? "Confirm in your wallet…" : "Renew"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void changeFastPay(!fastOn)}
            disabled={busy !== null || fastBlocked}
            className={fastButton}
          >
            {busy === (fastOn ? "off" : "on") ? "Confirm in your wallet…" : fastOn ? "Turn off" : "Turn on"}
          </button>
        </div>
      </section>

      {notice && <p role="status" className="mt-4 text-[17px] text-gold">{notice}</p>}
      {formError && <p role="alert" className="mt-4 text-[17px] text-gold">{formError}</p>}
      <Spacer />
      {/* The fields and the button join this form by id, so Enter saves too. */}
      <form
        id={FORM_ID}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      />
      {busy !== null && <FreighterNote className="mt-6 text-gold" />}
      <Button type="submit" form={FORM_ID} className="mt-8" disabled={busy !== null || !valid}>
        {busy === "save" ? "Confirm in your wallet…" : "Save limits"}
      </Button>
    </Screen>
  );
}
