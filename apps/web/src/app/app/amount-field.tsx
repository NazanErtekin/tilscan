"use client";

import { useId } from "react";
import { formatStroopsDown, formatUsd } from "@/lib/money";
import { fromStroops, toStroops } from "@/lib/usdc";

// Whole dollars without cents. Cut down, so "or less" never names more than the maximum.
const usd = (v: bigint) => {
  const n = Number(fromStroops(v));
  return Number.isInteger(n) ? formatUsd(n, 0) : formatStroopsDown(v);
};
const ZERO = BigInt(0);
// Next multiple of the step, so a saved $10 goes to $50 and not $60.
const stepUp = (v: bigint, step: bigint) => (v / step + BigInt(1)) * step;
const stepDown = (v: bigint, step: bigint) => (v % step === ZERO ? v - step : v - (v % step));
const clamp = (v: bigint, lo: bigint, hi: bigint) => (v < lo ? lo : v > hi ? hi : v);

/** The typed amount, or what is wrong with it. */
export function readAmount(text: string, min: bigint, max: bigint): { value: bigint; error: null } | { value: null; error: string } {
  if (text.trim() === "") return { value: null, error: "Enter an amount." };
  const value = toStroops(text);
  if (value === null) return { value: null, error: "Enter a plain amount, for example 75 or 75.50." };
  if (value < min) return { value: null, error: `Enter at least ${usd(min)}.` };
  if (value > max) return { value: null, error: `Enter ${usd(max)} or less.` };
  return { value, error: null };
}

/** An amount you can type, with − and + for quick steps. */
export function AmountField({ form, label, text, step, min, max, onChange, help, disabled }: {
  form: string; // id of the form the field belongs to, so Enter submits it
  label: string;
  text: string;
  step: bigint;
  min: bigint;
  max: bigint;
  onChange: (text: string) => void;
  help: string;
  disabled: boolean;
}) {
  const id = useId();
  const { value, error } = readAmount(text, min, max);
  const base = value ?? min; // − and + also recover from an unreadable amount
  const set = (v: bigint) => onChange(fromStroops(clamp(v, min, max)));
  const btn = "flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[14px] bg-pine-3 text-[28px] font-semibold disabled:opacity-40";
  // Long amounts get smaller digits so they stay between the buttons.
  const size = text.length <= 4 ? "text-[54px]" : text.length <= 8 ? "text-[34px]" : text.length <= 9 ? "text-[22px]" : "text-[17px]";
  return (
    <section className="border-t border-line py-5">
      <label htmlFor={id} className="text-[19px] font-semibold">
        {label}
      </label>
      <div className="my-3 flex items-center justify-between gap-3">
        <button type="button" className={btn} aria-label={`Lower ${label.toLowerCase()}`} disabled={disabled || (value !== null && value <= min)} onClick={() => set(stepDown(base, step))}>
          −
        </button>
        <div className={`flex h-[64px] min-w-0 flex-1 items-center justify-center border-b-2 font-semibold text-gold focus-within:border-gold ${error ? "border-gold" : "border-line"} ${size}`}>
          <span aria-hidden="true">$</span>
          <input
            id={id}
            form={form}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={16}
            value={text}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => e.target.select()}
            aria-invalid={error !== null}
            aria-describedby={`${id}-help`}
            style={{ width: `${Math.max(text.length, 1) + 0.3}ch` }}
            className="min-w-0 bg-transparent leading-none outline-none"
          />
        </div>
        <button type="button" className={btn} aria-label={`Raise ${label.toLowerCase()}`} disabled={disabled || (value !== null && value >= max)} onClick={() => set(stepUp(base, step))}>
          +
        </button>
      </div>
      <p id={`${id}-help`} className={`text-[17px] ${error ? "text-gold" : "text-white/85"}`}>
        {error ?? help}
      </p>
    </section>
  );
}
