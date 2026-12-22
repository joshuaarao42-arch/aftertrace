"use client";

import Link from "next/link";
import { useState } from "react";
import { dateTime, fmt } from "@/lib/format";
import { useResource } from "@/lib/hooks";
import type { RunBrief } from "@/lib/types";
import { Badge, ButtonLink, EmptyState, ErrorBox, Loading, Panel } from "./ui";

/** Shared list of a user's runs, used by Simulations (with compare selection) and Reports (with PDF links). */
export function RunList({ mode }: { mode: "simulations" | "reports" }) {
  const [page, setPage] = useState(0);
  const size = 25;
  const { data, error, loading, reload } = useResource<{ total: number; runs: RunBrief[] }>(`/runs?limit=${size}&offset=${page * size}`);
  const [picked, setPicked] = useState<string[]>([]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;
  if (data.total === 0)
    return (
      <EmptyState title="No simulation runs yet" action={<ButtonLink href="/scenarios" variant="primary">Open a scenario</ButtonLink>}>
        Runs appear here after you select Run simulation in a scenario. {mode === "reports" && "Each run can be exported as a PDF report."}
      </EmptyState>
    );

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 4 ? p : [...p, id]));
  return (
    <>
      {mode === "simulations" && (
        <div className="sticky top-[60px] z-10 -mx-1 mb-3 flex flex-wrap items-center justify-between gap-2 bg-bg px-1 py-2">
          <p className="text-[13px] text-muted" aria-live="polite">{picked.length === 0 ? "Select 2–4 runs to compare them side by side." : `${picked.length} selected${picked.length >= 4 ? " (maximum)" : ""}`}</p>
          <ButtonLink href={`/compare?runs=${picked.join(",")}`} variant="primary" aria-disabled={picked.length < 2} className={picked.length < 2 ? "pointer-events-none opacity-50" : ""} tabIndex={picked.length < 2 ? -1 : 0}>
            Compare selected
          </ButtonLink>
        </div>
      )}
      <Panel bodyClassName="p-0">
        <ul className="divide-y divide-border">
          {data.runs.map((r) => (
            <li key={r.id} className="flex items-start gap-3 px-4 py-3">
              {mode === "simulations" && (
                <input type="checkbox" className="mt-1 size-4 accent-[#2563EB]" aria-label={`Select ${r.scenario_title} — ${r.label} for comparison`}
                  checked={picked.includes(r.id)} onChange={() => toggle(r.id)} disabled={!picked.includes(r.id) && picked.length >= 4} />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/simulations/${r.id}`} className="truncate text-[13.5px] font-medium hover:text-primary hover:underline">{r.scenario_title} <span className="font-normal text-muted">— {r.label}</span></Link>
                  <span className="text-[12px] text-muted">{dateTime(r.created_at)}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                  <span>v{r.scenario_version} · {r.summary.duration} {r.summary.step_label}s</span>
                  {r.summary.outcomes.slice(0, 3).map((o) => <span key={o.key}>{o.name}: <span className="num text-ink">{fmt(o.final, { unit: o.unit })}</span></span>)}
                  {r.summary.critical_violations > 0 ? <Badge tone="critical">! {r.summary.critical_violations} critical</Badge> : r.summary.threshold_violations > 0 ? <Badge tone="warning">! {r.summary.threshold_violations} warning</Badge> : null}
                  {r.summary.has_uncertainty && <Badge tone="warning">Assumption ranges</Badge>}
                </div>
              </div>
              {mode === "reports" && (
                <a href={`/api/runs/${r.id}/report.pdf`} download className="inline-flex h-[28px] shrink-0 items-center rounded-[8px] border border-border bg-surface px-2.5 text-[12.5px] font-medium hover:bg-surface-2">
                  Download PDF
                </a>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {data.total > size && (
        <nav aria-label="Pagination" className="mt-3 flex items-center justify-between text-[13px]">
          <button type="button" className="rounded-[8px] border border-border bg-surface px-3 py-1 disabled:opacity-40" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-muted">Page {page + 1} of {Math.ceil(data.total / size)}</span>
          <button type="button" className="rounded-[8px] border border-border bg-surface px-3 py-1 disabled:opacity-40" disabled={(page + 1) * size >= data.total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </nav>
      )}
    </>
  );
}
