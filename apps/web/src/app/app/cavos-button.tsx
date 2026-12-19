"use client";

import { useRouter } from "next/navigation";
import { signInWithCavos, useCavosState } from "../cavos-store";
import { Button } from "./ui";

/** Opens the Google or email sign-in, and says why when it did not work. */
export function CavosButton({ kind, label }: { kind?: "gold" | "outline"; label: string }) {
  const cavos = useCavosState();
  const router = useRouter();
  return (
    <>
      <Button
        kind={kind}
        onClick={() => {
          // Google sends people back to the page they left, and only /app is registered with Cavos.
          router.push("/app");
          signInWithCavos();
        }}
      >
        {label}
      </Button>
      {cavos.status === "failed" && <p className="text-[16px] text-gold">{cavos.message}</p>}
    </>
  );
}
