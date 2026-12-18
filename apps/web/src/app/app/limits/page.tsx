"use client";

import WalletGate from "../wallet-gate";
import Limits from "./limits";

export default function LimitsPage() {
  return <WalletGate>{(address) => <Limits user={address} />}</WalletGate>;
}
