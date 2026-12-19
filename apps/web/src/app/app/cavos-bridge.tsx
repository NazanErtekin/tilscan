"use client";

import { CavosProvider, useCavos } from "@cavos/kit/react";
import { useEffect, useRef } from "react";
import { ContractError, openTestAccount } from "@/lib/soroban";
import { attachCavos, CAVOS_APP_ID, setCavosState } from "../cavos-store";

// The salt is part of every wallet's key: changing it would give users a different wallet.
const CONFIG = { appId: CAVOS_APP_ID, chains: ["stellar" as const], defaultChain: "stellar" as const, network: "testnet" as const, appSalt: "tilscan" };
const MODAL = { appName: "Tilscan", providers: ["google" as const, "email" as const], primaryColor: "#0b3b30", radius: 14 };

/** Copies what the Cavos library knows into cavos-store, where the pages read it. */
function Bridge() {
  const { openModal, logout, wallet, isAuthenticated, isLoading, authError, walletStatus } = useCavos();
  const { isDeploying, needsDeviceApproval } = walletStatus;

  // The library makes new functions on every render; the store keeps calling the latest.
  const actions = useRef({ openModal, logout });
  useEffect(() => {
    actions.current = { openModal, logout };
  });
  useEffect(() => {
    attachCavos({ open: () => actions.current.openModal(), signOut: () => actions.current.logout() });
    return () => attachCavos(null);
  }, []);

  useEffect(() => {
    if (authError) return setCavosState({ status: "failed", message: "Could not sign in. Try again." });
    if (isLoading) return setCavosState({ status: "loading" });
    if (!isAuthenticated) return setCavosState({ status: "signed-out" });
    if (needsDeviceApproval) {
      return setCavosState({
        status: "failed",
        message: "This sign-in already has a wallet in another browser. Open Tilscan there, or use another account.",
      });
    }
    if (isDeploying || wallet?.chain !== "stellar") return setCavosState({ status: "preparing" });

    let active = true;
    setCavosState({ status: "preparing" });
    openTestAccount(wallet.address).then(
      () => {
        if (!active) return;
        setCavosState({
          status: "ready",
          address: wallet.address,
          sign: async (txXdr) => {
            try {
              return await wallet.signXdr(txXdr);
            } catch {
              throw new ContractError("The transaction was not signed in your wallet.");
            }
          },
        });
      },
      (e) => active && setCavosState({ status: "failed", message: e instanceof ContractError ? e.message : "Could not open a testnet account. Try again." }),
    );
    return () => {
      active = false;
    };
  }, [authError, isAuthenticated, isDeploying, isLoading, needsDeviceApproval, wallet]);

  return null;
}

export default function CavosBridge() {
  return (
    <CavosProvider config={CONFIG} modal={MODAL}>
      <Bridge />
    </CavosProvider>
  );
}
