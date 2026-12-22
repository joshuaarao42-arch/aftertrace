"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/hooks";
import { Wordmark } from "./Logo";
import { cx } from "./ui";

export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/scenarios", label: "Scenarios" },
  { href: "/templates", label: "Templates" },
  { href: "/simulations", label: "Simulations" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

export function AppHeader() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  // Menus remember the page they were opened on, so navigating closes them.
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const [acctAt, setAcctAt] = useState<string | null>(null);
  const menuOpen = menuAt === pathname;
  const acctOpen = acctAt === pathname;
  const setMenuOpen = (f: (o: boolean) => boolean) => setMenuAt(f(menuOpen) ? pathname : null);
  const setAcctOpen = (v: boolean | ((o: boolean) => boolean)) => setAcctAt((typeof v === "function" ? v(acctOpen) : v) ? pathname : null);
  const acctRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!acctOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!acctRef.current?.contains(e.target as Node)) setAcctAt(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAcctAt(null);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [acctOpen]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/") || (href === "/simulations" && pathname.startsWith("/compare"));
  const initials = (user?.display_name || "?").split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-40 h-[60px] w-full border-b border-border bg-surface">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:rounded-[8px] focus:bg-surface focus:px-3 focus:py-1.5">Skip to content</a>
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/dashboard" aria-label="AFTERTRACE dashboard" className="rounded-[6px]"><Wordmark /></Link>

        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? "page" : undefined}
              className={cx("rounded-[8px] px-2.5 py-1.5 text-[13.5px]", isActive(n.href) ? "font-medium text-primary" : "text-muted hover:text-ink")}>
              {n.label}
            </Link>
          ))}
          <div ref={acctRef} className="relative ml-3 border-l border-border pl-3">
            <button type="button" aria-haspopup="menu" aria-expanded={acctOpen} onClick={() => setAcctOpen((o) => !o)}
              className="flex items-center gap-2 rounded-[8px] px-1.5 py-1 text-[13px] hover:bg-surface-2">
              <span aria-hidden className="flex size-[26px] items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold">{initials}</span>
              <span className="max-w-[140px] truncate">{user?.display_name || "Account"}</span>
            </button>
            {acctOpen && (
              <div role="menu" className="absolute right-0 top-[40px] w-[230px] rounded-[10px] border border-border bg-surface p-1.5">
                <div className="px-2.5 py-2 text-[12px] text-muted">Signed in as<br /><span className="font-medium text-ink break-all">{user?.email}</span></div>
                <Link role="menuitem" href="/settings" className="block rounded-[6px] px-2.5 py-1.5 text-[13px] hover:bg-surface-2">Account settings</Link>
                <button role="menuitem" type="button" onClick={logout} className="block w-full rounded-[6px] px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2">Sign out</button>
              </div>
            )}
          </div>
        </nav>

        <button type="button" className="rounded-[8px] border border-border px-2.5 py-1.5 text-[13px] lg:hidden" aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuOpen((o) => !o)}>
          {menuOpen ? "Close" : "Menu"}
        </button>
      </div>
      {menuOpen && (
        <nav id="mobile-nav" aria-label="Main" className="border-b border-border bg-surface px-4 pb-3 lg:hidden">
          <ul className="flex flex-col">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} aria-current={isActive(n.href) ? "page" : undefined}
                  className={cx("block rounded-[8px] px-2.5 py-2 text-[14px]", isActive(n.href) ? "bg-primary-soft font-medium text-primary" : "text-ink")}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between border-t border-border pt-3 text-[13px]">
            <span className="truncate text-muted">{user?.email}</span>
            <button type="button" onClick={logout} className="rounded-[8px] border border-border px-2.5 py-1">Sign out</button>
          </div>
        </nav>
      )}
    </header>
  );
}
