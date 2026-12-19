"use client";

import WalletGate from "../wallet-gate";
import ActivityList from "./activity-list";

export default function ActivityPage() {
  return <WalletGate>{(address) => <ActivityList user={address} />}</WalletGate>;
}
