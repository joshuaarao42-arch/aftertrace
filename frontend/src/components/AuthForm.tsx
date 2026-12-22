"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import { Wordmark } from "./Logo";
import { Button, Field, Notice } from "./ui";

function safeNext(raw: string | null) {
  // Only allow same-site relative paths to avoid open redirects.
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/dashboard";
  return raw;
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const expired = params.get("expired") === "1";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fe: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) fe.email = "Enter a valid email address.";
    if (mode === "register") {
      if (!name.trim()) fe.display_name = "Enter your name.";
      if (password.length < 10) fe.password = "Use at least 10 characters.";
      else if (!/[A-Za-z]/.test(password) || /^[A-Za-z]+$/.test(password)) fe.password = "Include at least one letter and one number or symbol.";
    } else if (!password) fe.password = "Enter your password.";
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;

    setBusy(true);
    try {
      if (mode === "register") {
        await api("/auth/register", { method: "POST", body: { email, password, display_name: name.trim() } });
      } else {
        await api("/auth/login", { method: "POST", body: { email, password } });
      }
      window.location.href = next; // full navigation so every component sees the new session
    } catch (err) {
      if (err instanceof ApiError && err.fields.length) {
        const m: Record<string, string> = {};
        err.fields.forEach((f) => (m[f.path] = f.message));
        setFieldErrors(m);
        setError("Please correct the highlighted fields.");
      } else {
        setError(errorMessage(err));
      }
      setBusy(false);
    }
  }

  const isLogin = mode === "login";
  return (
    <main id="main" className="flex min-h-dvh items-start justify-center px-4 pt-[12vh]">
      <div className="w-full max-w-[380px]">
        <Link href="/" aria-label="AFTERTRACE home" className="inline-block"><Wordmark /></Link>
        <h1 className="mt-6 text-[20px] font-semibold tracking-[-0.015em]">{isLogin ? "Sign in" : "Create your account"}</h1>
        <p className="mt-1 text-[13.5px] text-muted">
          {isLogin ? "Continue exploring your scenarios." : "Your scenarios and simulation runs are private to your account."}
        </p>

        <form onSubmit={submit} noValidate className="mt-5 space-y-3.5 rounded-[10px] border border-border bg-surface p-5">
          {expired && isLogin && <Notice tone="warning">Your session ended. Sign in again to continue.</Notice>}
          {error && <div role="alert" className="rounded-[8px] border border-negative/40 bg-negative-soft px-3 py-2 text-[13px] text-negative-ink">{error}</div>}
          {!isLogin && (
            <Field label="Name" htmlFor="display_name" error={fieldErrors.display_name}>
              <input id="display_name" className="ctl" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
                aria-invalid={!!fieldErrors.display_name} aria-describedby={fieldErrors.display_name ? "display_name-error" : undefined} />
            </Field>
          )}
          <Field label="Email" htmlFor="email" error={fieldErrors.email}>
            <input id="email" type="email" className="ctl" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? "email-error" : undefined} />
          </Field>
          <Field label="Password" htmlFor="password" error={fieldErrors.password}
            hint={!isLogin ? "At least 10 characters, with a letter and a number or symbol." : undefined}>
            <input id="password" type="password" className="ctl" autoComplete={isLogin ? "current-password" : "new-password"} value={password}
              onChange={(e) => setPassword(e.target.value)} maxLength={128}
              aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? "password-error" : undefined} />
          </Field>
          <Button type="submit" variant="primary" loading={busy} className="w-full">{isLogin ? "Sign in" : "Create account"}</Button>
        </form>
        <p className="mt-4 text-center text-[13px] text-muted">
          {isLogin ? "New to AFTERTRACE? " : "Already have an account? "}
          <Link href={isLogin ? `/register${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}` : "/login"} className="font-medium text-primary underline-offset-2 hover:underline">
            {isLogin ? "Create an account" : "Sign in"}
          </Link>
        </p>
      </div>
    </main>
  );
}
