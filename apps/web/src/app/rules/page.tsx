import Link from "next/link";
import RulesPanel from "./rules-panel";

export default function RulesPage() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-md flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2">
          <Link href="/" className="text-sm underline">
            ← Back
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Spending rules</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            These limits live in a smart contract on Stellar. Not even the vault2qr server can go
            around them.
          </p>
        </header>
        <RulesPanel />
      </main>
    </div>
  );
}
