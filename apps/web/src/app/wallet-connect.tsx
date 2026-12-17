"use client";

import { useEffect, useState } from "react";
import {
  getAddress,
  getNetwork,
  isAllowed,
  isConnected,
  requestAccess,
  WatchWalletChanges,
} from "@stellar/freighter-api";

type Wallet = { address: string; network: string };

const shorten = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;

export default function WalletConnect() {
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // On load: detect the extension and restore an already-approved connection.
  useEffect(() => {
    let watcher: WatchWalletChanges | null = null;
    let cancelled = false;
    (async () => {
      const conn = await isConnected();
      if (cancelled) return;
      if (conn.error || !conn.isConnected) {
        setInstalled(false);
        return;
      }
      setInstalled(true);

      const allowed = await isAllowed();
      if (allowed.isAllowed) {
        const [addr, net] = await Promise.all([getAddress(), getNetwork()]);
        if (cancelled) return;
        if (addr.address) setWallet({ address: addr.address, network: net.network });
      }
      if (cancelled) return;

      // Follow account or network switches made inside Freighter.
      watcher = new WatchWalletChanges(2000);
      watcher.watch(({ address, network }) => {
        setWallet((w) => (w && address ? { address, network } : w));
      });
    })();
    return () => {
      cancelled = true;
      watcher?.stop();
    };
  }, []);

  async function connect() {
    setBusy(true);
    setError(null);
    const access = await requestAccess();
    if (access.error) {
      setError(access.error.message);
    } else {
      const net = await getNetwork();
      setWallet({ address: access.address, network: net.network });
    }
    setBusy(false);
  }

  if (installed === null) return null;

  if (!installed) {
    return (
      <p className="text-zinc-600 dark:text-zinc-400">
        Freighter is not installed.{" "}
        <a className="underline" href="https://www.freighter.app/" target="_blank" rel="noreferrer">
          Install Freighter
        </a>{" "}
        and reload this page.
      </p>
    );
  }

  if (!wallet) {
    return (
      <div className="flex flex-col gap-2">
        <button
          onClick={connect}
          disabled={busy}
          className="rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          {busy ? "Connecting…" : "Connect wallet"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="font-mono text-lg" title={wallet.address}>
        {shorten(wallet.address)}
      </p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Network: {wallet.network}</p>
      {wallet.network !== "TESTNET" && (
        <p className="text-sm text-amber-600">Switch Freighter to Testnet to use vault2qr.</p>
      )}
    </div>
  );
}
