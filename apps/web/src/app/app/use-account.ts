"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ContractError, getRemainingToday, getRules, getSavingsValue, type Rules } from "@/lib/soroban";

export type AccountData = {
  savings: bigint; // USDC value of vault shares, 7 decimals
  rules: Rules | null;
  remainingToday: bigint | null; // null when there are no rules yet
};

/**
 * Savings, rules and today's remaining limit for one address. Use it inside a component
 * keyed by the address, so switching accounts starts from a clean state.
 */
export function useAccount(user: string) {
  const [data, setData] = useState<AccountData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const mounted = useRef(true);

  // Resolves true when fresh data arrived; false on failure (the error is in `error`).
  const reload = useCallback(async (): Promise<boolean> => {
    const mine = ++seq.current;
    try {
      const [{ usdc }, rules] = await Promise.all([getSavingsValue(user), getRules(user)]);
      const remainingToday = rules ? await getRemainingToday(user) : null;
      if (mine !== seq.current || !mounted.current) return false;
      setError(null);
      setData({ savings: usdc, rules, remainingToday });
      return true;
    } catch (e) {
      if (mine !== seq.current || !mounted.current) return false;
      setError(e instanceof ContractError ? e.message : "Could not load your account. Try again.");
      return false;
    }
  }, [user]);

  useEffect(() => {
    mounted.current = true;
    // State is only set once the network answers (inside reload), never synchronously here.
    const t = setTimeout(() => void reload(), 0);
    return () => {
      clearTimeout(t);
      mounted.current = false;
    };
  }, [reload]);

  return { data, error, reload };
}
