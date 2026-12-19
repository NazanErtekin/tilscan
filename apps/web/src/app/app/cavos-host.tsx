"use client";

import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { setCavosState, shouldResumeCavos, useCavosState } from "../cavos-store";

const CavosBridge = lazy<ComponentType>(() =>
  import("./cavos-bridge").catch(() => {
    setCavosState({ status: "failed", message: "Could not load the sign-in. Reload the page and try again." });
    return { default: () => null };
  }),
);

/** Sits in the app layout so a sign-in survives moving between screens. */
export default function CavosHost() {
  const { status } = useCavosState();
  useEffect(() => {
    if (shouldResumeCavos()) setCavosState({ status: "loading" });
  }, []);
  if (status === "off") return null;
  return (
    <Suspense fallback={null}>
      <CavosBridge />
    </Suspense>
  );
}
