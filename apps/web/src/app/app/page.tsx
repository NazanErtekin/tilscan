"use client";

import Home from "./home";
import WalletGate from "./wallet-gate";

export default function AppHome() {
  return <WalletGate>{(address) => <Home user={address} />}</WalletGate>;
}
