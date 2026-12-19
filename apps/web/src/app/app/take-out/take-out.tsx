"use client";

import { useLayoutEffect, useState } from "react";
import { formatStroopsDown } from "@/lib/money";
import {
  allowUsdc,
  canHoldUsdc,
  ContractError,
  getSavingsValue,
  sharesFor,
  withdrawFromVault,
} from "@/lib/soroban";
import { fromStroops } from "@/lib/usdc";
import { walletSigner } from "../../use-wallet";
import { AmountField, readAmount } from "../amount-field";
import { Notice } from "../scan/payment-screens";
import { FreighterNote } from "../freighter-note";
import { BackBar, Button, ButtonLink, Row, Screen, Spacer } from "../ui";
import { useAccount } from "../use-account";

const UNIT = BigInt(10_000_000); // 1 USDC in stroops
const CENT = UNIT / BigInt(100);
const STEP = BigInt(10) * UNIT;
const FORM_ID = "take-out-form";

const message = (e: unknown) => (e instanceof ContractError ? e.message : "Something went wrong. Try again.");

// Design: "Take money out". The design also sends to another address; here the money goes
// to the user's own wallet, where they can send it on.
export default function TakeOut({ user }: { user: string }) {
  const { data, error: loadError, reload } = useAccount(user);
  const [typed, setTyped] = useState<string | null>(null); // null until the user changes the amount
  const [busy, setBusy] = useState<null | "allow" | "take">(null);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<bigint | null>(null);

  // Leaving only hides the page, so clear the result or it would still be here next time.
  useLayoutEffect(
    () => () => {
      setTaken(null);
      setTyped(null);
      setError(null);
    },
    [],
  );

  if (taken !== null) {
    return <Notice title="Back in your wallet" text={`${formatStroopsDown(taken)} left savings and is in your wallet.`} />;
  }

  const savings = data?.savings ?? null;
  if (savings === null || savings < CENT) {
    return (
      <Screen>
        <BackBar href="/app/account" title="Take money out" />
        {savings !== null ? (
          <>
            <p className="text-[18px]">There’s no money in your savings yet.</p>
            <Spacer />
            <ButtonLink href="/app/add">Add money</ButtonLink>
          </>
        ) : loadError ? (
          <div className="flex flex-col gap-3">
            <p className="text-[18px]">{loadError}</p>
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

  const text = typed ?? fromStroops(savings < STEP ? savings : STEP);
  const amount = readAmount(text, CENT, savings).value;

  async function take() {
    if (amount === null || savings === null || busy !== null) return;
    setError(null);
    const sign = walletSigner(user);
    try {
      if (!(await canHoldUsdc(user))) {
        setBusy("allow");
        await allowUsdc(user, sign);
      }
      setBusy("take");
      // Savings grow while the page is open, so read them again. "All" means all of it now.
      const now = await getSavingsValue(user);
      const shares = amount === savings ? now.shares : sharesFor(amount, now);
      if (!shares) throw new ContractError("Your savings changed. Reload the page and try again.");
      // The vault rounds down, so accept a hair (0.1%) less than asked.
      const arrived = await withdrawFromVault(user, shares, amount - amount / BigInt(1000), sign);
      setTaken(arrived);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <BackBar href="/app/account" title="Take money out" />
      <form
        id={FORM_ID}
        className="flex flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void take();
        }}
      >
        <AmountField
          form={FORM_ID}
          label="Amount"
          text={text}
          step={STEP}
          min={CENT}
          max={savings}
          onChange={(t) => {
            setTyped(t);
            setError(null);
          }}
          help="It goes to your wallet and stops earning."
          disabled={busy !== null}
        />
        <button
          type="button"
          onClick={() => {
            setTyped(fromStroops(savings));
            setError(null);
          }}
          disabled={busy !== null}
          className="mb-5 self-start text-[17px] underline disabled:opacity-50"
        >
          Take out everything
        </button>
        <Row label="Available" value={formatStroopsDown(savings)} />
        <Row label="Stays in savings" value={formatStroopsDown(amount === null ? savings : savings - amount)} />
        <p className="mt-4 text-[16px] leading-normal text-white/75">
          Your limits are for payments, so they don’t apply here. A withdrawal can wait if most of the savings pool is lent out.
        </p>
        {error && (
          <p role="alert" className="mt-4 text-[17px] text-gold">
            {error}
          </p>
        )}
        <Spacer />
        {busy !== null && <FreighterNote className="mt-6 text-gold" />}
        <Button type="submit" className="mt-8" disabled={busy !== null || amount === null}>
          {busy === "allow"
            ? "1 of 2: let your wallet hold USDC…"
            : busy === "take"
              ? "Confirm in your wallet…"
              : amount === null
                ? "Take out"
                : `Take out ${formatStroopsDown(amount)}`}
        </Button>
      </form>
    </Screen>
  );
}
