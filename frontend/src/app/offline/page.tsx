import type { Metadata } from "next";
import { Wordmark } from "@/components/Logo";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[520px] flex-col justify-center px-6">
      <Wordmark />
      <h1 className="mt-6 text-[20px] font-semibold">You are offline</h1>
      <p className="mt-2 text-[14px] text-muted">
        AFTERTRACE needs a network connection to load your scenarios and run simulations. The simulation engine and your
        saved data are on the server, so nothing can be calculated while you are offline. Your saved work is safe.
      </p>
      <p className="mt-4 text-[14px]">
        <a href="/dashboard" className="font-medium text-primary underline underline-offset-2">Try again</a>
      </p>
    </main>
  );
}
