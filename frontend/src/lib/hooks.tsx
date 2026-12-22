"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./api";
import type { User } from "./types";

/** Load a JSON resource from the API, with loading/error state and manual reload. */
export function useResource<T>(path: string | null) {
  const [nonce, setNonce] = useState(0);
  const key = path ? `${path}#${nonce}` : null;
  // The result remembers which request it belongs to, so loading/error are derived
  // instead of being reset synchronously when the path changes.
  const [result, setResult] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!path || !key) return;
    const ctrl = new AbortController();
    api<T>(path, { signal: ctrl.signal })
      .then((d) => setResult({ key, data: d, error: null }))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setResult((r) => ({ key, data: r.data, error: errorMessage(e) }));
      });
    return () => ctrl.abort();
  }, [path, key]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((d: T | null) => setResult((r) => ({ ...r, data: d })), []);
  const loading = key !== null && result.key !== key;
  const error = result.key === key ? result.error : null;
  return { data: result.data, error, loading, reload, setData };
}

// --- Auth ------------------------------------------------------------------------------

interface AuthState {
  user: User | null;
  loading: boolean;
  setUser: (u: User | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ user: User }>("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      const here = window.location.pathname + window.location.search;
      window.location.href = `/login?next=${encodeURIComponent(here)}&expired=1`;
    };
    window.addEventListener("aftertrace:unauthorized", onUnauthorized);
    return () => window.removeEventListener("aftertrace:unauthorized", onUnauthorized);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      window.location.href = "/login";
    }
  }, []);

  return <AuthContext.Provider value={{ user, loading, setUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

// --- Toasts ----------------------------------------------------------------------------

type ToastKind = "success" | "error" | "info";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const id = useRef(0);
  const push = useCallback((kind: ToastKind, message: string) => {
    const t = { id: ++id.current, kind, message };
    setToasts((ts) => [...ts.slice(-3), t]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== t.id)), kind === "error" ? 7000 : 4000);
  }, []);
  const styles: Record<ToastKind, string> = {
    success: "border-l-positive",
    error: "border-l-negative",
    info: "border-l-primary",
  };
  const label: Record<ToastKind, string> = { success: "Done", error: "Error", info: "Note" };
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto rounded-[10px] border border-border border-l-4 bg-surface px-3.5 py-2.5 text-[13px] ${styles[t.kind]}`}>
            <span className="mr-1.5 font-semibold">{label[t.kind]}:</span>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
