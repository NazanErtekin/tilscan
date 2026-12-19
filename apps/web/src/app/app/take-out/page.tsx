"use client";

import WalletGate from "../wallet-gate";
import TakeOut from "./take-out";

export default function TakeOutPage() {
  return <WalletGate>{(address) => <TakeOut user={address} />}</WalletGate>;
}
