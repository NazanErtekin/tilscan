"use client";

import type { ReactNode } from "react";
import { Brand } from "../brand";
import { CAVOS_APP_ID, useCavosState } from "../cavos-store";
import { useWallet } from "../use-wallet";
import { QrStand } from "./art";
import { CavosButton } from "./cavos-button";
import { Button, Screen, Spacer } from "./ui";

// Phone browsers can't run the Freighter extension. An iPad says it is a Mac, but has a touch screen.
const onPhone = () =>
  /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Shows the Welcome screen until a wallet (Cavos, or Freighter on testnet) is connected, then renders the
 * page for that address. Keyed by address: switching accounts remounts the page.
 */
export default function WalletGate({ children }: { children: (address: string) => ReactNode }) {
  const { state, connect, connectError } = useWallet();
  const cavos = useCavosState();

  if (cavos.status === "ready") {
    return <div key={cavos.address} className="contents">{children(cavos.address)}</div>;
  }
  if (cavos.status === "preparing") {
    return (
      <Screen>
        <Brand dark className="text-[26px] text-gold" />
        <p className="mt-8 text-[18px] text-white/85">Opening your testnet account…</p>
      </Screen>
    );
  }
  if (state.status === "loading" || cavos.status === "loading") return <Screen>{null}</Screen>;
  if (state.status === "connected" && state.network === "TESTNET") {
    return <div key={state.address} className="contents">{children(state.address)}</div>;
  }

  return (
    <Screen>
      <Brand dark className="text-[26px] text-gold" />
      <QrStand className="mx-auto mt-8 w-full max-w-[320px]" />
      <h1 className="mt-8 text-[40px] leading-[1.05] font-semibold">Your dollars earn till you scan</h1>
      <p className="mt-4 text-[18px] leading-normal text-white/85">
        Keep USDC in savings. Pay shops in local money with the QR code on their counter.
      </p>
      <Spacer />
      <div className="mt-8 flex flex-col gap-3">
        {CAVOS_APP_ID && <CavosButton label="Continue with Google or email" />}
        {state.status === "missing" && CAVOS_APP_ID ? null : state.status === "missing" && onPhone() ? (
          <p className="rounded-[14px] bg-deep p-4 text-[17px]">
            Tilscan needs the Freighter browser extension. Open this page on a computer to try it.
          </p>
        ) : state.status === "missing" ? (
          <>
            <p className="text-[17px]">Tilscan uses the Freighter wallet. Install it, then reload this page.</p>
            <a href="https://www.freighter.app/" target="_blank" rel="noreferrer" className="flex h-16 items-center justify-center rounded-[14px] bg-gold text-[20px] font-medium text-pine">
              Install Freighter
            </a>
          </>
        ) : state.status === "connected" ? (
          <p className="rounded-[14px] bg-deep p-4 text-[17px]">Switch Freighter to Testnet to use Tilscan.</p>
        ) : (
          <Button kind={CAVOS_APP_ID ? "outline" : "gold"} onClick={connect}>
            Connect Freighter
          </Button>
        )}
        {connectError && <p className="text-[16px] text-gold">{connectError}</p>}
      </div>
    </Screen>
  );
}
