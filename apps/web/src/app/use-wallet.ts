"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getAddress,
  getNetwork,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
  WatchWalletChanges,
} from "@stellar/freighter-api";
import { ContractError, NETWORK_PASSPHRASE, type Signer } from "@/lib/soroban";

export type WalletState =
  | { status: "loading" }
  | { status: "missing" } // Freighter not installed
  | { status: "disconnected" }
  | { status: "connected"; address: string; network: string };

/** Freighter connection for pages that need the user's address and signature. */
export function useWallet() {
  const [state, setState] = useState<WalletState>({ status: "loading" });
  const [connectError, setConnectError] = useState<string | null>(null);

  useEffect(() => {
    let watcher: WatchWalletChanges | null = null;
    let cancelled = false;
    (async () => {
      try {
        const conn = await isConnected();
        if (cancelled) return;
        if (conn.error || !conn.isConnected) return setState({ status: "missing" });
        const allowed = await isAllowed();
        if (cancelled) return;
        if (allowed.isAllowed) {
          const [a, n] = await Promise.all([getAddress(), getNetwork()]);
          if (cancelled) return;
          setState(
            a.address && !a.error && !n.error
              ? { status: "connected", address: a.address, network: n.network }
              : { status: "disconnected" },
          );
        } else {
          setState({ status: "disconnected" });
        }
        if (cancelled) return;
        // Follow account or network switches made inside Freighter. Locking Freighter or
        // revoking access reports an empty address (or an error): treat that as disconnected.
        watcher = new WatchWalletChanges(2000);
        watcher.watch(({ address, network, error }) => {
          setState((s) => {
            if (s.status !== "connected") return s;
            if (error || !address) return { status: "disconnected" };
            return s.address !== address || s.network !== network ? { status: "connected", address, network } : s;
          });
        });
      } catch {
        if (!cancelled) setState({ status: "disconnected" });
      }
    })();
    return () => {
      cancelled = true;
      watcher?.stop();
    };
  }, []);

  const connect = useCallback(async () => {
    setConnectError(null);
    try {
      const access = await requestAccess();
      if (access.error || !access.address) return setConnectError(access.error?.message ?? "Freighter did not share an address.");
      const net = await getNetwork();
      if (net.error) return setConnectError("Could not read the network from Freighter.");
      setState({ status: "connected", address: access.address, network: net.network });
    } catch {
      setConnectError("Could not talk to Freighter. Reload the page and try again.");
    }
  }, []);

  return { state, connect, connectError };
}

/** Signs with Freighter for this exact address; a rejection becomes a readable error. */
export function freighterSigner(address: string): Signer {
  return async (txXdr) => {
    const res = await signTransaction(txXdr, { networkPassphrase: NETWORK_PASSPHRASE, address });
    if (res.error) throw new ContractError("The transaction was not signed in Freighter.");
    return res.signedTxXdr;
  };
}
