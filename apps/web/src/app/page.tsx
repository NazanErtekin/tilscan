import Link from "next/link";
import WalletConnect from "./wallet-connect";

export default function Home() {
  return (
    <div className="flex flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-md flex-col gap-8 px-6 py-24">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">vault2qr</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Your dollars earn yield until the moment you pay a local QR code.
          </p>
        </header>
        <WalletConnect />
        <Link
          href="/pay"
          className="rounded-full border border-zinc-300 px-5 py-3 text-center font-medium dark:border-zinc-700"
        >
          Pay a QR code
        </Link>
      </main>
    </div>
  );
}
