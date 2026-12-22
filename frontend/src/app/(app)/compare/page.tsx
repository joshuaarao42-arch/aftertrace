"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, ButtonLink, EmptyState, ErrorBox, Loading, Notice, PageHeader, Panel, cx } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, fmt } from "@/lib/format";
import type { Comparison } from "@/lib/types";

// Validated categorical order (dataviz validator: CVD + normal-vision separation pass on white).
// Deliberately avoids the reserved status colours (teal / amber / red).
const SERIES = ["#2563EB", "#F47230", "#6A4CE2", "#EE7FAC"];

function CompareInner() {
  const params = useSearchParams();
  const ids = (params.get("runs") || "").split(",").filter(Boolean);
  const [result, setResult] = useState<{ key: string; data: Comparison | null; error: string | null } | null>(null);
  const [picked, setVarKey] = useState<string | null>(null);
  const key = ids.join(",");

  useEffect(() => {
    const list = key.split(",").filter(Boolean);
    if (list.length < 2) return;
    let alive = true;
    api<Comparison>("/compare", { method: "POST", body: { run_ids: list } })
      .then((d) => alive && setResult({ key, data: d, error: null }))
      .catch((e) => alive && setResult({ key, data: null, error: errorMessage(e) }));
    return () => { alive = false; };
  }, [key]);

  const data = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : null;
  const varKey = picked ?? (data ? (data.outcomes.find((o) => o.is_outcome) || data.outcomes[0])?.key ?? null : null);

  if (ids.length < 2)
    return <EmptyState title="Choose runs to compare" action={<ButtonLink href="/simulations" variant="primary">Select runs</ButtonLink>}>Select two to four simulation runs on the Simulations page.</EmptyState>;
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Loading label="Comparing runs…" />;

  const n = data.runs.length;
  const sel = data.outcomes.find((o) => o.key === varKey);
  const chartData = sel ? data.steps.map((t) => Object.fromEntries([["t", t], ...sel.series.map((s, i) => [`r${i}`, s[t]])])) : [];
  const sl = data.runs[0].step_label;
  const cols = `minmax(150px,1.3fr) repeat(${n}, minmax(110px,1fr))`;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {data.compatible && data.same_starting_conditions && data.differences.length === 0 && (
          <Notice tone="positive" title="Like-for-like comparison">All runs share the same variables, starting conditions, relationships and duration. Differences come only from the selected decisions.</Notice>
        )}
        {data.compatible && data.same_starting_conditions && data.differences.length > 0 && (
          <Notice tone="warning" title="Same starting conditions, but some rules or settings differ">Outcome differences may come from these changes as well as from the decisions.</Notice>
        )}
        {data.compatible && !data.same_starting_conditions && (
          <Notice tone="warning" title="Starting conditions differ">Some initial values are different between runs (highlighted below), so outcome differences are not caused by decisions alone.</Notice>
        )}
        {!data.compatible && (
          <Notice tone="critical" title="These runs are not directly comparable">They have different variables or durations. Only shared variables are compared; read the differences below before drawing conclusions.</Notice>
        )}
        {data.differences.length > 0 && (
          <details className="rounded-[10px] border border-border bg-surface px-3.5 py-2.5 text-[13px]" open={!data.compatible}>
            <summary className="cursor-pointer font-medium">{data.differences.length} difference{data.differences.length > 1 ? "s" : ""} in assumptions or parameters</summary>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-muted">{data.differences.map((d, i) => <li key={i}><span className="text-ink">{d.category}:</span> {d.message}</li>)}</ul>
          </details>
        )}
      </div>

      <div className="overflow-x-auto rounded-[10px] border border-border bg-surface">
        <div className="min-w-[560px]">
          <div className="grid border-b border-border bg-surface-2 text-[12.5px]" style={{ gridTemplateColumns: cols }}>
            <div className="px-3 py-2 font-medium">Run</div>
            {data.runs.map((r, i) => (
              <div key={r.id} className="px-3 py-2">
                <span className="flex items-center gap-1.5 font-medium"><span aria-hidden className="inline-block h-[3px] w-4 rounded" style={{ background: SERIES[i] }} />Run {i + 1}</span>
                <Link href={`/simulations/${r.id}`} className="block truncate text-primary hover:underline" title={r.label}>{r.label}</Link>
                <span className="block truncate text-[11.5px] text-muted" title={r.scenario_title}>{r.scenario_title} · v{r.scenario_version}</span>
                <span className="block text-[11.5px] text-muted">{dateTime(r.created_at)}</span>
              </div>
            ))}
          </div>

          <Section title="Selected decisions" />
          {data.decisions.length === 0 && <p className="px-3 py-2 text-[12.5px] text-muted">No decisions defined.</p>}
          {data.decisions.map((d) => (
            <Row key={d.key} cols={cols} label={d.name} highlight={d.differs}>
              {d.active.map((a, i) => <div key={i} className="px-3 py-1.5">{a ? <Badge tone="primary">✓ Applied</Badge> : <span className="text-muted">—</span>}</div>)}
            </Row>
          ))}

          <Section title="Initial conditions" />
          {data.initial_conditions.map((c) => (
            <Row key={c.key} cols={cols} label={c.name} highlight={c.differs}>
              {c.values.map((v, i) => <div key={i} className="num px-3 py-1.5">{fmt(v, { unit: c.unit })}</div>)}
            </Row>
          ))}

          <Section title={`Final values (difference vs. run 1)`} />
          {data.outcomes.map((o) => (
            <Row key={o.key} cols={cols} label={<>{o.name}{o.is_outcome && <span className="ml-1 text-primary">★</span>}</>} highlight={o.differs}>
              {o.finals.map((f, i) => (
                <div key={i} className="px-3 py-1.5">
                  <span className="num">{fmt(f, { unit: o.unit })}</span>
                  {i > 0 && o.delta_vs_first[i] !== 0 && (
                    <span className="num block text-[11.5px] text-muted">{o.delta_vs_first[i] > 0 ? "▲" : "▼"} {fmt(o.delta_vs_first[i], { sign: true })}{o.pct_vs_first[i] !== null ? ` (${fmt(o.pct_vs_first[i], { sign: true, digits: 1 })}%)` : ""}</span>
                  )}
                </div>
              ))}
            </Row>
          ))}

          <Section title="Threshold violations" />
          {data.thresholds.length === 0 && <p className="px-3 py-2 text-[12.5px] text-muted">No thresholds defined.</p>}
          {data.thresholds.map((t) => (
            <Row key={t.key} cols={cols} label={t.label} highlight={new Set(t.violated).size > 1}>
              {t.violated.map((v, i) => (
                <div key={i} className="px-3 py-1.5">
                  {v === null ? <span className="text-muted">n/a</span> : v ? <Badge tone={t.severity === "critical" ? "critical" : "warning"}>! from {sl} {t.first_step[i]} ({t.steps_violated[i]})</Badge> : <Badge tone="positive">✓ Not reached</Badge>}
                </div>
              ))}
            </Row>
          ))}
        </div>
      </div>
      <p className="text-[12px] text-muted">Rows with a blue edge differ between runs.</p>

      <Panel title="Timeline difference" actions={
        <label className="flex items-center gap-2 text-[12.5px]">Variable
          <select className="ctl h-[30px] w-[220px]" value={varKey ?? ""} onChange={(e) => setVarKey(e.target.value)}>
            {data.outcomes.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
          </select>
        </label>}>
        {sel && (
          <>
            <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]" aria-label="Legend">
              {data.runs.map((r, i) => <li key={r.id} className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-[3px] w-4 rounded" style={{ background: SERIES[i] }} />Run {i + 1}: {r.label}</li>)}
            </ul>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid stroke="#E8EEF5" vertical={false} />
                <XAxis dataKey="t" tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={{ stroke: "#D5DFEA" }} />
                <YAxis width={60} tick={{ fontSize: 11, fill: "#64748B" }} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmt(v)} domain={["auto", "auto"]} />
                <Tooltip formatter={(v, name) => [fmt(Number(v), { unit: sel.unit }), `Run ${Number(String(name).slice(1)) + 1}`]} labelFormatter={(l) => `${sl} ${l}`}
                  contentStyle={{ borderRadius: 8, border: "1px solid #D5DFEA", fontSize: 12 }} />
                {sel.series.map((_, i) => (
                  <Line key={i} dataKey={`r${i}`} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} strokeDasharray={i === 3 ? "6 3" : undefined} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </>
        )}
      </Panel>

      <Panel title="Major consequence paths (largest total effects)">
        <div className="grid gap-4 md:grid-cols-2">
          {data.consequence_paths.map((paths, i) => (
            <div key={i}>
              <p className="mb-1 flex items-center gap-1.5 text-[12.5px] font-medium"><span aria-hidden className="inline-block h-[3px] w-4 rounded" style={{ background: SERIES[i] }} />Run {i + 1}: {data.runs[i].label}</p>
              {paths.length === 0 ? <p className="text-[12.5px] text-muted">No relationship effects.</p> : (
                <ol className="space-y-0.5 text-[12.5px]">{paths.map((p) => <li key={p.key} className="flex justify-between gap-2"><span className="truncate">{p.label}</span><span className="num text-muted">{fmt(p.total_effect, { sign: true })}</span></li>)}</ol>
              )}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Section({ title }: { title: string }) {
  return <div className="border-y border-border bg-bg px-3 py-1.5 text-[11.5px] font-semibold tracking-[0.04em] text-muted uppercase">{title}</div>;
}

function Row({ cols, label, highlight, children }: { cols: string; label: React.ReactNode; highlight?: boolean; children: React.ReactNode }) {
  return (
    <div className={cx("grid border-b border-border text-[12.5px] last:border-b-0", highlight && "border-l-[3px] border-l-primary bg-primary-soft/40")} style={{ gridTemplateColumns: cols }}>
      <div className="px-3 py-1.5 font-medium">{label}{highlight && <span className="sr-only"> (differs)</span>}</div>
      {children}
    </div>
  );
}

export default function ComparePage() {
  return (
    <>
      <PageHeader title="Compare outcomes" description="Side-by-side results of 2–4 simulation runs, with any differences in assumptions called out first." />
      <Suspense fallback={<Loading />}>
        <CompareInner />
      </Suspense>
    </>
  );
}
