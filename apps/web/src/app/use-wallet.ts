"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  getAddress,
  getNetwork,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
import { ContractError, NETWORK_PASSPHRASE, type Signer } from "@/lib/soroban";
import { getCavosState } from "./cavos-store";

export type WalletState =
  | { status: "loading" }
  | { status: "missing" } // Freighter not installed
  | { status: "disconnected" }
  | { status: "connected"; address: string; network: string };

const POLL_MS = 2000;
// Freighter sometimes fails to answer once (it does when it restarts). Only a run of
// misses means it is locked or access was revoked: a page may be in the middle of a payment.
const MISSES_TO_DISCONNECT = 3;

/**
 * Follows account and network switches made inside Freighter. Written here because the
 * library's WatchWalletChanges crashes, and stops for good, on an answer without network
 * details (freighter-api 6.0.1 and 6.0.2). Returns a function that stops it.
 */
function watchWallet(onChange: (wallet: { address: string; network: string } | null) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let misses = 0;
  const poll = async () => {
    const wallet = await Promise.all([getAddress(), getNetwork()]).then(
      ([a, n]) => (a.error || n.error || !a.address || !n.network ? null : { address: a.address, network: n.network }),
      () => null,
    );
    if (stopped) return;
    misses = wallet ? 0 : misses + 1;
    if (wallet || misses >= MISSES_TO_DISCONNECT) onChange(wallet);
    timer = setTimeout(poll, POLL_MS);
  };
  timer = setTimeout(poll, POLL_MS);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

// Freighter has no way for a site to disconnect itself, so signing out is remembered here.
const SIGNED_OUT_KEY = "tilscan-freighter-signed-out";
const SIGNED_OUT_CHANGE = "tilscan-freighter-change";
let signedOutNow = false; // for private mode, where nothing can be saved

function readSignedOut() {
  try {
    return localStorage.getItem(SIGNED_OUT_KEY) === "1";
  } catch {
    return signedOutNow;
  }
}

/** Signs out of Freighter in Tilscan, or back in. Freighter itself stays as it is. */
export function setFreighterSignedOut(signedOut: boolean) {
  signedOutNow = signedOut;
  try {
    if (signedOut) localStorage.setItem(SIGNED_OUT_KEY, "1");
    else localStorage.removeItem(SIGNED_OUT_KEY);
  } catch {
    // Private mode: it lasts until the page is closed.
  }
  window.dispatchEvent(new Event(SIGNED_OUT_CHANGE));
}

function subscribeSignedOut(onChange: () => void) {
  window.addEventListener(SIGNED_OUT_CHANGE, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SIGNED_OUT_CHANGE, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Freighter connection for pages that need the user's address and signature. */
export function useWallet() {
  const signedOut = useSyncExternalStore(subscribeSignedOut, readSignedOut, () => false);
  const [state, setState] = useState<WalletState>({ status: "loading" });
  const [connectError, setConnectError] = useState<string | null>(null);

  useEffect(() => {
    let stopWatching: (() => void) | undefined;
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
        stopWatching = watchWallet((w) => {
          setState((s) => {
            if (s.status !== "connected") return s;
            if (!w) return { status: "disconnected" };
            return s.address !== w.address || s.network !== w.network ? { status: "connected", ...w } : s;
          });
        });
      } catch {
        if (!cancelled) setState({ status: "disconnected" });
      }
    })();
    return () => {
      cancelled = true;
      stopWatching?.();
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
      setFreighterSignedOut(false);
    } catch {
      setConnectError("Could not talk to Freighter. Reload the page and try again.");
    }
  }, []);

  const shown: WalletState = signedOut && state.status === "connected" ? { status: "disconnected" } : state;
  return { state: shown, connect, connectError };
}

/** Signs with the wallet that owns this exact address; a rejection becomes a readable error. */
export function walletSigner(address: string): Signer {
  return async (txXdr) => {
    const cavos = getCavosState();
    if (cavos.status === "ready" && cavos.address === address) return cavos.sign(txXdr);
    const res = await signTransaction(txXdr, { networkPassphrase: NETWORK_PASSPHRASE, address });
    if (res.error) throw new ContractError("The transaction was not signed in Freighter.");
    return res.signedTxXdr;
  };
}
