"use client";

import { useState } from "react";
import { Button, ConfirmDialog, Field, PageHeader, Panel } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useAuth, useToast } from "@/lib/hooks";
import type { User } from "@/lib/types";

export default function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const [name, setName] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);

  const displayName = name ?? user?.display_name ?? "";

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSavingName(true);
    try {
      const r = await api<{ user: User }>("/account", { method: "PATCH", body: { display_name: displayName.trim() } });
      setUser(r.user);
      setName(null);
      toast("success", "Profile updated.");
    } catch (err) {
      toast("error", errorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const savePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    if (pw.next.length < 10) return setPwErr("The new password must be at least 10 characters.");
    if (!/[A-Za-z]/.test(pw.next) || /^[A-Za-z]+$/.test(pw.next)) return setPwErr("Include at least one letter and one number or symbol.");
    if (pw.next !== pw.confirm) return setPwErr("The new passwords do not match.");
    setSavingPw(true);
    try {
      await api("/account/password", { method: "POST", body: { current_password: pw.current, new_password: pw.next } });
      setPw({ current: "", next: "", confirm: "" });
      toast("success", "Password changed. Other sessions were signed out.");
    } catch (err) {
      setPwErr(errorMessage(err));
    } finally {
      setSavingPw(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDelErr(null);
    try {
      await api("/account", { method: "DELETE", body: { password: delPw } });
      window.location.href = "/";
    } catch (err) {
      setDelErr(errorMessage(err));
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" description="Manage your profile, password and account." />
      <div className="grid max-w-[760px] gap-4">
        <Panel title="Profile">
          <form onSubmit={saveName} className="space-y-3">
            <Field label="Name" htmlFor="name" error={!displayName.trim() ? "Name is required." : null}>
              <input id="name" className="ctl" maxLength={80} value={displayName} onChange={(e) => setName(e.target.value)} />
            </Field>
            <p className="text-[12.5px] text-muted">Email: <span className="text-ink">{user?.email}</span>{user && <> · member since {dateTime(user.created_at)}</>}</p>
            <Button type="submit" variant="primary" loading={savingName} disabled={name === null || !displayName.trim()}>Save profile</Button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form onSubmit={savePw} className="space-y-3" noValidate>
            {pwErr && <p role="alert" className="text-[13px] text-negative-ink">{pwErr}</p>}
            <Field label="Current password" htmlFor="pw-cur"><input id="pw-cur" type="password" autoComplete="current-password" className="ctl" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="New password" htmlFor="pw-new" hint="At least 10 characters, with a letter and a number or symbol."><input id="pw-new" type="password" autoComplete="new-password" className="ctl" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
              <Field label="Confirm new password" htmlFor="pw-conf"><input id="pw-conf" type="password" autoComplete="new-password" className="ctl" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            </div>
            <Button type="submit" loading={savingPw} disabled={!pw.current || !pw.next}>Change password</Button>
          </form>
        </Panel>
        <Panel title="Session">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-muted">Sign out of AFTERTRACE on this device.</span>
            <Button onClick={logout}>Sign out</Button>
          </div>
        </Panel>
        <Panel title="Delete account">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-muted">Permanently delete your account, scenarios, simulation runs and reports.</span>
            <Button variant="danger" onClick={() => setDelOpen(true)}>Delete account</Button>
          </div>
        </Panel>
      </div>
      <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} onConfirm={deleteAccount} loading={deleting} danger confirmLabel="Delete my account" title="Delete your account?">
        <p className="mb-3">This cannot be undone. All of your data is deleted immediately.</p>
        <Field label="Enter your password to confirm" htmlFor="del-pw" error={delErr}>
          <input id="del-pw" type="password" autoComplete="current-password" className="ctl" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </>
  );
}
