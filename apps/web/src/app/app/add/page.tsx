"use client";

import WalletGate from "../wallet-gate";
import { CopyAddress } from "../copy-address";
import { BackBar, Screen, Spacer } from "../ui";

// Design: "Add money". Moving USDC from the wallet into savings is not wired yet, so this
// screen shows where to send it.
export default function AddPage() {
  return (
    <WalletGate>
      {(address) => (
        <Screen>
          <BackBar href="/app" title="Add money" />
          <h2 className="text-[30px] leading-tight font-semibold">Send USDC to your wallet</h2>
          <p className="mt-3 mb-6 text-[18px] text-white/85">
            Use Stellar testnet. Only send USDC to this address.
          </p>
          <CopyAddress address={address} />
          <Spacer />
          <p className="mt-8 text-[16px] text-white/70">
            Moving it into savings from here is coming next. Until then your savings balance on the home screen
            shows what is already in the vault.
          </p>
        </Screen>
      )}
    </WalletGate>
  );
}
