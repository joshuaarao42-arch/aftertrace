"use client";

import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmt, OP_SYMBOL } from "@/lib/format";
import type { RunDetail } from "@/lib/types";
import { Badge, Button, cx } from "../ui";

const C = { line: "#2563EB", base: "#64748B", band: "#D97706", warn: "#D97706", crit: "#DC5252", grid: "#E8EEF5", axis: "#64748B" };

function TipBox({ active, payload, label, unit, stepLabel }: { active?: boolean; payload?: { dataKey: string; value: number | number[]; name: string }[]; label?: number; unit: string; stepLabel: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[8px] border border-border bg-surface px-2.5 py-1.5 text-[12px]">
      <p className="font-medium">{stepLabel} {label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="num">
          <span className="text-muted">{p.name}: </span>
          {Array.isArray(p.value) ? `${fmt(p.value[0])} – ${fmt(p.value[1])}` : fmt(p.value, { unit })}
        </p>
      ))}
    </div>
  );
}

export function VariableChart({ run, varKey, step, onStep, height = 220 }: { run: RunDetail; varKey: string; step: number | null; onStep: (s: number) => void; height?: number }) {
  const v = run.variables[varKey];
  const sl = run.definition.settings.step_label;
  const data = run.steps.map((t) => ({
    t,
    value: v.values[t],
    baseline: v.baseline ? v.baseline[t] : undefined,
    band: v.range ? [v.range.low[t], v.range.high[t]] : undefined,
  }));
  const ths = run.thresholds.filter((th) => th.variable === varKey);
  const decisionSteps = [...new Set(run.events.filter((e) => e.type === "decision" && e.variable === varKey).map((e) => e.step))];
  const crossings = run.events.filter((e) => e.type === "threshold" && e.variable === varKey);
  const clamps = run.events.filter((e) => e.type === "constraint" && e.variable === varKey);
  const all = [...v.values, ...(v.baseline || []), ...(v.range ? [...v.range.low, ...v.range.high] : []), ...ths.map((t) => t.value)];
  const lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
          onClick={(s) => { const idx = (s as { activeTooltipIndex?: number | string | null })?.activeTooltipIndex; if (idx !== undefined && idx !== null) onStep(Number(idx)); }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="t" type="number" domain={[0, run.steps.length - 1]} allowDecimals={false} tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={{ stroke: "#D5DFEA" }} />
          <YAxis domain={[lo - pad, hi + pad]} width={58} tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={false} tickFormatter={(n: number) => fmt(n, { digits: Math.abs(hi - lo) < 10 ? 1 : 0 })} />
          <Tooltip content={<TipBox unit={v.unit} stepLabel={sl.charAt(0).toUpperCase() + sl.slice(1)} />} cursor={{ stroke: "#8AA0B8", strokeWidth: 1 }} />
          {v.range && <Area dataKey="band" name="Assumption range" stroke="none" fill={C.band} fillOpacity={0.12} isAnimationActive={false} activeDot={false} />}
          {ths.map((th) => (
            <ReferenceLine key={th.key} y={th.value} stroke={th.severity === "critical" ? C.crit : C.warn} strokeDasharray="4 3"
              label={{ value: `${th.label} (${OP_SYMBOL[th.operator]} ${fmt(th.value)})`, position: "insideTopLeft", fontSize: 10.5, fill: "#172B4D" }} />
          ))}
          {decisionSteps.map((s) => (
            <ReferenceLine key={`d${s}`} x={s} stroke={C.line} strokeOpacity={0.5} strokeDasharray="2 3" label={{ value: "decision", position: "insideTopRight", fontSize: 10, fill: "#64748B" }} />
          ))}
          {step !== null && <ReferenceLine x={step} stroke="#172B4D" strokeWidth={1} />}
          {v.baseline && <Line dataKey="baseline" name="No decisions" stroke={C.base} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
          <Line dataKey="value" name="This run" stroke={C.line} strokeWidth={2} dot={data.length <= 30 ? { r: 2.5, fill: C.line, strokeWidth: 0 } : false} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
          {crossings.map((e, i) => (
            <ReferenceDot key={`x${i}`} x={e.step} y={v.values[e.step]} r={5} fill={e.severity === "critical" ? C.crit : C.warn} stroke="#fff" strokeWidth={2} />
          ))}
          {clamps.map((e, i) => (
            <ReferenceDot key={`c${i}`} x={e.step} y={v.values[e.step]} r={4} fill="#fff" stroke={C.warn} strokeWidth={2} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend({ run, keys }: { run: RunDetail; keys: string[] }) {
  const anyBaseline = keys.some((k) => run.variables[k].baseline);
  const anyRange = keys.some((k) => run.variables[k].range);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted" aria-label="Chart legend">
      <li className="flex items-center gap-1.5"><svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" stroke={C.line} strokeWidth="2" /></svg>This run</li>
      {anyBaseline && <li className="flex items-center gap-1.5"><svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" stroke={C.base} strokeWidth="1.5" strokeDasharray="5 3" /></svg>Same model, no decisions</li>}
      {anyRange && <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-4 rounded-[2px]" style={{ background: "rgba(217,119,6,.18)" }} />Assumption range (estimates at low/high bounds — not a probability)</li>}
      <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: C.warn }} />Threshold crossed (warning) <span aria-hidden className="ml-1 inline-block size-2.5 rounded-full" style={{ background: C.crit }} />(critical)</li>
      <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block size-2.5 rounded-full border-2" style={{ borderColor: C.warn }} />Held at a min/max constraint</li>
    </ul>
  );
}

export function TimelineExplorer({ run }: { run: RunDetail }) {
  const all = run.definition.variables.map((v) => v.key);
  const outcomes = all.filter((k) => run.variables[k]?.is_outcome);
  const [selected, setSelected] = useState<string[]>(outcomes.length ? outcomes.slice(0, 4) : all.slice(0, 2));
  const [step, setStep] = useState<number | null>(run.steps.length - 1);
  const [view, setView] = useState<"charts" | "table">("charts");
  const sl = run.definition.settings.step_label;
  const T = run.steps.length - 1;

  const toggle = (k: string) => setSelected((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const stepEvents = useMemo(() => (step === null ? [] : run.events.filter((e) => e.step === step)), [run.events, step]);

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-[12.5px] font-medium">Variables to show</legend>
        <div className="flex flex-wrap gap-1.5">
          {all.map((k) => {
            const on = selected.includes(k);
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => toggle(k)}
                className={cx("rounded-[6px] border px-2 py-1 text-[12.5px]", on ? "border-primary bg-primary-soft text-primary-hover" : "border-border bg-surface text-muted hover:text-ink")}>
                {on ? "✓ " : ""}{run.variables[k].name}{run.variables[k].is_outcome ? " ★" : ""}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChartLegend run={run} keys={selected} />
        <div role="group" aria-label="View" className="inline-flex rounded-[8px] border border-border p-0.5">
          {(["charts", "table"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={cx("rounded-[6px] px-2.5 py-1 text-[12.5px]", view === v ? "bg-surface-2 font-medium" : "text-muted")}>{v === "charts" ? "Charts" : "Table"}</button>
          ))}
        </div>
      </div>

      {selected.length === 0 && <p className="text-[13px] text-muted">Select at least one variable.</p>}

      {view === "charts" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {selected.map((k) => {
            const v = run.variables[k];
            return (
              <figure key={k} className="rounded-[10px] border border-border bg-surface p-3">
                <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold">{v.name}{v.unit ? <span className="font-normal text-muted"> ({v.unit})</span> : null}</span>
                  <span className="num text-[12px] text-muted">{fmt(v.values[0])} → <span className="text-ink">{fmt(v.values[T])}</span></span>
                </figcaption>
                <VariableChart run={run} varKey={k} step={step} onStep={setStep} />
              </figure>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[10px] border border-border bg-surface">
          <table className="w-full text-[12.5px]">
            <caption className="sr-only">Values of selected variables at each {sl}</caption>
            <thead className="bg-surface-2 text-left">
              <tr><th className="px-3 py-2 font-medium">{sl}</th>{selected.map((k) => <th key={k} className="px-3 py-2 font-medium">{run.variables[k].name}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-border">
              {run.steps.map((t) => (
                <tr key={t} className={cx(t === step && "bg-primary-soft", "cursor-pointer")} onClick={() => setStep(t)}>
                  <td className="num px-3 py-1.5">{t}</td>
                  {selected.map((k) => <td key={k} className="num px-3 py-1.5">{fmt(run.variables[k].values[t])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="step-inspector" className="rounded-[10px] border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <h3 id="step-inspector" className="text-[13px] font-semibold">Inspect {sl} {step ?? "—"}</h3>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={!step} onClick={() => setStep((s) => Math.max(0, (s ?? 0) - 1))} aria-label={`Previous ${sl}`}>←</Button>
            <label className="sr-only" htmlFor="step-slider">Step</label>
            <input id="step-slider" type="range" min={0} max={T} value={step ?? 0} onChange={(e) => setStep(Number(e.target.value))} className="w-[160px] accent-[#2563EB]" />
            <Button size="sm" disabled={step === T} onClick={() => setStep((s) => Math.min(T, (s ?? 0) + 1))} aria-label={`Next ${sl}`}>→</Button>
          </div>
        </header>
        {step !== null && (
          <div className="grid gap-4 p-4 lg:grid-cols-[1fr_300px]">
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-muted"><tr><th className="py-1 pr-3 font-medium">Variable</th><th className="py-1 pr-3 font-medium">Previous</th><th className="py-1 pr-3 font-medium">Value</th><th className="py-1 font-medium">What changed it this {sl}</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {selected.map((k) => {
                    const v = run.variables[k];
                    const contrib = Object.entries(v.contributions[step] || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
                    const label = (src: string) => {
                      const [kind, key] = src.split(":");
                      if (kind === "rel") { const r = run.definition.relationships.find((x) => x.key === key); return r ? `${run.variables[r.source].name} → ${v.name}` : src; }
                      if (kind === "dec") return `Decision: ${run.definition.decisions.find((d) => d.key === key)?.name ?? key}`;
                      return { "base:per_step_change": "Per-step change", "constraint:min": "Held at minimum", "constraint:max": "Held at maximum" }[src] ?? src;
                    };
                    return (
                      <tr key={k} className="align-top">
                        <td className="py-1.5 pr-3 font-medium">{v.name}</td>
                        <td className="num py-1.5 pr-3">{step > 0 ? fmt(v.values[step - 1]) : "—"}</td>
                        <td className="num py-1.5 pr-3">{fmt(v.values[step], { unit: v.unit })}</td>
                        <td className="py-1.5">
                          {step === 0 ? <span className="text-muted">Initial condition</span> : contrib.length === 0 ? <span className="text-muted">{v.kind === "flow" ? "Baseline only" : "No change"}</span> : (
                            <ul>{contrib.map(([src, amt]) => <li key={src}><span className="num">{fmt(amt, { sign: true })}</span> <span className="text-muted">{label(src)}</span></li>)}</ul>
                          )}
                          {v.kind === "flow" && step > 0 && <span className="block text-[11.5px] text-muted">Baseline {fmt(run.definition.variables.find((x) => x.key === k)?.initial_value)} + effects</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <p className="text-[12.5px] font-medium">Events this {sl}</p>
              {stepEvents.length === 0 ? <p className="text-[12.5px] text-muted">None.</p> : (
                <ul className="mt-1 space-y-1.5">{stepEvents.map((e, i) => <li key={i} className="text-[12.5px]"><EventBadge type={e.type} severity={e.severity} /> {e.message}</li>)}</ul>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function EventBadge({ type, severity }: { type: string; severity: string }) {
  if (type === "threshold") return <Badge tone={severity === "critical" ? "critical" : "warning"}>{severity === "critical" ? "Critical" : "Warning"}</Badge>;
  if (type === "threshold_recovered") return <Badge tone="positive">Recovered</Badge>;
  if (type === "constraint") return <Badge tone="warning">Constraint</Badge>;
  if (type === "decision") return <Badge tone="primary">Decision</Badge>;
  return <Badge>{severity === "positive" ? "▲ Change" : "▼ Change"}</Badge>;
}
