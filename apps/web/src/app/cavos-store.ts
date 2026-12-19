"use client";

// State of the Cavos wallet (sign in with Google or email), shared by the pages. The Cavos
// library itself is large, so it is only loaded once someone chooses this way to sign in.

import { useSyncExternalStore } from "react";
import type { Signer } from "@/lib/soroban";

export const CAVOS_APP_ID = process.env.NEXT_PUBLIC_CAVOS_APP_ID || "";

export type CavosState =
  | { status: "off" } // not in use: the library is not loaded
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "preparing" } // signed in, the testnet account is being opened
  | { status: "ready"; address: string; sign: Signer }
  | { status: "failed"; message: string };

const OFF: CavosState = { status: "off" };
const USED_KEY = "tilscan-cavos";

let state: CavosState = OFF;
let openModal: (() => void) | null = null;
let signOutOfCavos: (() => void) | null = null;
let openWhenLoaded = false;
const listeners = new Set<() => void>();

export function setCavosState(next: CavosState) {
  state = next;
  listeners.forEach((l) => l());
}

export const getCavosState = () => state;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

export const useCavosState = () => useSyncExternalStore(subscribe, getCavosState, () => OFF);

function remember(used: boolean) {
  try {
    if (used) localStorage.setItem(USED_KEY, "1");
    else localStorage.removeItem(USED_KEY);
  } catch {
    // Private mode: the sign-in lasts until the page is closed.
  }
}

/** Whether this browser signed in with Cavos before, or is just back from Google. */
export function shouldResumeCavos(): boolean {
  if (!CAVOS_APP_ID) return false;
  if (new URLSearchParams(window.location.search).has("cavos_auth_code")) return true;
  try {
    return localStorage.getItem(USED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Opens the sign-in window, loading the library first when needed. */
export function signInWithCavos() {
  remember(true);
  if (openModal) return openModal();
  openWhenLoaded = true;
  setCavosState({ status: "loading" });
}

export function signOutCavos() {
  remember(false);
  signOutOfCavos?.();
  setCavosState(signOutOfCavos ? { status: "signed-out" } : OFF);
}

/** Called by the loaded library with its actions, and with null when it goes away. */
export function attachCavos(actions: { open: () => void; signOut: () => void } | null) {
  openModal = actions?.open ?? null;
  signOutOfCavos = actions?.signOut ?? null;
  if (actions && openWhenLoaded) {
    openWhenLoaded = false;
    actions.open();
  }
}
