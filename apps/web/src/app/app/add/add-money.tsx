"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { formatStroopsDown } from "@/lib/money";
import { buyTestUsdc, ContractError, depositToVault, getWalletUsdc } from "@/lib/soroban";
import { fromStroops } from "@/lib/usdc";
import { walletSigner } from "../../use-wallet";
import { AmountField, readAmount } from "../amount-field";
import { CopyAddress } from "../copy-address";
import { Notice } from "../scan/payment-screens";
import { FreighterNote } from "../freighter-note";
import { BackBar, Button, Screen, Spacer } from "../ui";

const UNIT = BigInt(10_000_000); // 1 USDC in stroops
const CENT = UNIT / BigInt(100);
const STEP = BigInt(10) * UNIT;
// Small on purpose: the testnet pool is shallow, so every purchase raises the price for the next person.
const TEST_DOLLARS = 10;
const TEST_AMOUNT = BigInt(TEST_DOLLARS) * UNIT;
const FORM_ID = "add-form";

const message = (e: unknown) => (e instanceof ContractError ? e.message : "Something went wrong. Try again.");

type Busy = null | "check" | "add" | "buy" | "add-bought";

// Design: "Add money", Stellar only. USDC reaches the wallet first, then one approval moves
// it into savings. The test button does both on testnet.
export default function AddMoney({ user }: { user: string }) {
  const [wallet, setWallet] = useState<bigint | null>(null); // null until read
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<bigint | null>(null);

  const load = useCallback(async () => {
    try {
      const usdc = await getWalletUsdc(user);
      setWallet(usdc);
      setText(fromStroops(usdc)); // everything, unless the user types less
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  // Leaving only hides the page, so clear the result or it would still be here next time.
  useLayoutEffect(
    () => () => {
      setAdded(null);
      setError(null);
    },
    [],
  );

  async function checkAgain() {
    setError(null);
    setBusy("check");
    await load();
    setBusy(null);
  }

  const hasMoney = wallet !== null && wallet >= CENT;
  const amount = hasMoney ? readAmount(text, CENT, wallet).value : null;

  async function add() {
    if (amount === null || busy !== null) return;
    setError(null);
    setBusy("add");
    try {
      await depositToVault(user, amount, walletSigner(user));
      setAdded(amount);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function addTestMoney() {
    if (busy !== null) return;
    setError(null);
    setBusy("buy");
    let bought = false;
    try {
      const sign = walletSigner(user);
      await buyTestUsdc(user, TEST_AMOUNT, sign);
      bought = true;
      setBusy("add-bought");
      await depositToVault(user, TEST_AMOUNT, sign);
      setAdded(TEST_AMOUNT);
    } catch (e) {
      // Once bought, the money waits in the wallet and the form above can add it.
      if (bought) await load();
      setError(bought ? `The test USDC is in your wallet but not in savings yet. ${message(e)}` : message(e));
    } finally {
      setBusy(null);
    }
  }

  if (added !== null) {
    return <Notice title="Added to savings" text={`${formatStroopsDown(added)} is in savings and earning now.`} />;
  }

  return (
    <Screen>
      <BackBar href="/app" title="Add money" />
      {wallet === null && !error && <p className="text-[18px] text-white/70">Looking in your wallet…</p>}

      {hasMoney && (
        <form
          id={FORM_ID}
          className="mb-8"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <AmountField
            form={FORM_ID}
            label="Move to savings"
            text={text}
            step={STEP}
            min={CENT}
            max={wallet}
            onChange={(t) => {
              setText(t);
              setError(null);
            }}
            help={`You have ${formatStroopsDown(wallet)} in your wallet. It only earns in savings.`}
            disabled={busy !== null}
          />
          <Button type="submit" disabled={busy !== null || amount === null}>
            {busy === "add" ? "Confirm in your wallet…" : amount === null ? "Add to savings" : `Add ${formatStroopsDown(amount)} to savings`}
          </Button>
        </form>
      )}

      {wallet !== null && (
        <section className={hasMoney ? "border-t border-line pt-5" : ""}>
          <h2 className={hasMoney ? "text-[19px] font-semibold" : "text-[30px] leading-tight font-semibold"}>
            {hasMoney ? "Send more to your wallet" : "Send USDC to your wallet"}
          </h2>
          <p className="mt-2 mb-4 text-[17px] leading-normal text-white/85">
            Stellar testnet only, and only the test USDC that Blend uses. Then come back here to move it to savings.
          </p>
          <CopyAddress address={user} kind="outline" />
          <button type="button" onClick={() => void checkAgain()} disabled={busy !== null} className="mt-4 text-[17px] underline disabled:opacity-50">
            {busy === "check" ? "Checking…" : "I’ve sent it, check again"}
          </button>
        </section>
      )}

      {error && (
        <div role="alert" className="mt-4 text-[17px] text-gold">
          <p>{error}</p>
          {wallet === null && (
            <button type="button" onClick={() => void checkAgain()} disabled={busy !== null} className="mt-2 underline disabled:opacity-50">
              Try again
            </button>
          )}
        </div>
      )}

      <Spacer />
      {busy !== null && busy !== "check" && <FreighterNote className="mt-6 text-gold" />}
      {wallet !== null && (
        <div className="mt-8">
          <p className="mb-3 text-[16px] leading-normal text-white/75">
            No test USDC? This buys some with free test XLM from your wallet. It asks you twice.
          </p>
          <Button kind={hasMoney ? "outline" : "gold"} onClick={() => void addTestMoney()} disabled={busy !== null}>
            {busy === "buy" ? "1 of 2: buying USDC…" : busy === "add-bought" ? "2 of 2: adding to savings…" : `Add $${TEST_DOLLARS} of test USDC`}
          </Button>
        </div>
      )}
    </Screen>
  );
}
