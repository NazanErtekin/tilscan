"use client";

import WalletGate from "../wallet-gate";
import AddMoney from "./add-money";

export default function AddPage() {
  return <WalletGate>{(address) => <AddMoney user={address} />}</WalletGate>;
}
