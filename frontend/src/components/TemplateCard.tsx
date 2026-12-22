"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { useToast } from "@/lib/hooks";
import type { ScenarioSummary } from "@/lib/types";
import { Button } from "./ui";

export function useTemplateAction() {
  const router = useRouter();
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  async function use(key: string) {
    setBusyKey(key);
    try {
      const r = await api<{ scenario: ScenarioSummary }>(`/templates/${key}/use`, { method: "POST" });
      toast("success", `Created “${r.scenario.title}”. It is your own copy, so you can edit anything.`);
      router.push(`/scenarios/${r.scenario.id}`);
    } catch (e) {
      toast("error", errorMessage(e));
      setBusyKey(null);
    }
  }
  return { use, busyKey };
}

export function TemplateRow({ t, onUse, busy, compact }:
  { t: { key: string; name: string; english_name: string; summary: string; variables?: string[]; decisions?: string[]; duration?: number; step_label?: string }; onUse: () => void; busy: boolean; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-[13.5px]">
          <span className="font-semibold">{t.name}</span>
          <span className="text-muted"> — {t.english_name}</span>
        </p>
        <p className="mt-0.5 text-[13px] text-muted">{t.summary}</p>
        {!compact && t.variables && (
          <dl className="mt-2 grid gap-1 text-[12.5px] sm:grid-cols-[90px_1fr]">
            <dt className="text-muted">Variables</dt>
            <dd>{t.variables.join(", ")}</dd>
            <dt className="text-muted">Decisions</dt>
            <dd>{t.decisions?.join(", ")}</dd>
            <dt className="text-muted">Duration</dt>
            <dd className="num">{t.duration} {t.step_label}s</dd>
          </dl>
        )}
      </div>
      <Button size="sm" variant={compact ? "secondary" : "primary"} onClick={onUse} loading={busy} aria-label={`Use the ${t.name} template`}>Use template</Button>
    </div>
  );
}
