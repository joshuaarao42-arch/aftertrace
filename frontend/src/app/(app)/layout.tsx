import { Suspense } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Wordmark } from "@/components/Logo";
import { Loading } from "@/components/ui";
import { AuthProvider } from "@/lib/hooks";

function HeaderShell() {
  return (
    <header className="sticky top-0 z-40 h-[60px] w-full border-b border-border bg-surface">
      <div className="flex h-full items-center px-4 sm:px-6"><Wordmark /></div>
    </header>
  );
}

// Pages read the URL (params, search params, pathname) at runtime. The Suspense
// boundaries let Next.js prerender the static shell and stream those parts in.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Suspense fallback={<HeaderShell />}>
        <AppHeader />
      </Suspense>
      <main id="main" className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 sm:px-6">
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </main>
    </AuthProvider>
  );
}
