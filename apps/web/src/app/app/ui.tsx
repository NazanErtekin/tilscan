// Shared app pieces (design page 2, "Bileşenler"): phone-width screen with 24 px edges,
// 62-70 px buttons with 14 px corners, list rows with a 1 px #2E7D67 rule on top.

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Brand } from "../brand";

type Tone = "pine" | "deep" | "gold" | "snow";

const TONES: Record<Tone, string> = {
  pine: "bg-pine text-white",
  deep: "bg-deep text-white",
  gold: "bg-gold text-pine",
  snow: "bg-snow text-pine",
};

/** One app screen. On a wide window it stays phone-sized in the middle. */
export function Screen({ tone = "pine", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div className={`flex flex-1 justify-center ${TONES[tone]}`}>
      <main className="flex min-h-dvh w-full max-w-[430px] flex-col px-6 pt-6 pb-8">{children}</main>
    </div>
  );
}

const Chevron = () => (
  <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true">
    <path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "‹ Title" header. Goes back to `href`, or calls `onBack` for steps inside one page. */
export function BackBar({ href, onBack, title }: { href?: string; onBack?: () => void; title: string }) {
  const cls = "-ml-2 flex h-11 w-11 items-center justify-center rounded-full";
  return (
    <header className="mb-6 flex items-center gap-3">
      {onBack ? (
        <button onClick={onBack} aria-label="Back" className={cls}>
          <Chevron />
        </button>
      ) : (
        <Link href={href ?? "/app"} aria-label="Back" className={cls}>
          <Chevron />
        </Link>
      )}
      <h1 className="text-[22px] font-semibold">{title}</h1>
    </header>
  );
}

/** "Logo Tilscan ... Account" header of the home screen. */
export function BrandBar({ right }: { right?: ReactNode }) {
  return (
    <header className="mb-8 flex items-center justify-between">
      <Brand dark className="text-[26px] text-gold" />
      {right}
    </header>
  );
}

type ButtonKind = "gold" | "outline" | "pine" | "white" | "outline-dark";

const BUTTONS: Record<ButtonKind, string> = {
  gold: "bg-gold text-pine",
  outline: "border-2 border-line text-white",
  pine: "bg-pine text-white",
  white: "bg-white text-pine",
  "outline-dark": "border-2 border-pine text-pine",
};

const buttonClass = (kind: ButtonKind, extra = "") =>
  `flex h-16 w-full items-center justify-center rounded-[14px] px-3 text-[20px] font-medium transition-opacity disabled:opacity-50 ${BUTTONS[kind]} ${extra}`;

export function Button({ kind = "gold", className = "", ...rest }: ComponentProps<"button"> & { kind?: ButtonKind }) {
  return <button {...rest} className={buttonClass(kind, className)} />;
}

export function ButtonLink({ kind = "gold", className = "", ...rest }: ComponentProps<typeof Link> & { kind?: ButtonKind }) {
  return <Link {...rest} className={buttonClass(kind, className)} />;
}

/** Label on the left, value on the right, rule on top. */
export function Row({ label, value, strong, dark }: { label: ReactNode; value: ReactNode; strong?: boolean; dark?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-t py-[15px] text-[17px] ${dark ? "border-pine/20" : "border-line"}`}>
      <span>{label}</span>
      <span className={strong ? "font-semibold" : "font-medium"}>{value}</span>
    </div>
  );
}

/** Pushes what follows to the bottom of the screen. */
export const Spacer = () => <div className="flex-1" />;

/** A number whose digits sit in fixed-width boxes, so a changing balance never jitters. */
export function Digits({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`digits whitespace-nowrap ${className}`}>
      <span className="sr-only">{text}</span>
      {[...text].map((ch, i) => (
        <span key={i} className={/\d/.test(ch) ? undefined : "sep"} aria-hidden="true">
          {ch}
        </span>
      ))}
    </span>
  );
}
