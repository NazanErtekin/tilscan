import Link from "next/link";
import PayFlow from "./pay-flow";

export default function PayPage() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-md flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2">
          <Link href="/" className="text-sm underline">
            ← Back
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Pay a QR code</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Scan the merchant&apos;s VietQR, PIX or QR Ph code. You will see the price in USDC before
            anything is paid.
          </p>
        </header>
        <PayFlow />
      </main>
    </div>
  );
}
