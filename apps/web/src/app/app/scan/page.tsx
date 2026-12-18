"use client";

import WalletGate from "../wallet-gate";
import ScanFlow from "./scan-flow";

export default function ScanPage() {
  return <WalletGate>{(address) => <ScanFlow user={address} />}</WalletGate>;
}
