"use client";

import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { memo, useMemo, useState } from "react";
import { fmt, OP_SYMBOL } from "@/lib/format";
import type { RunDetail } from "@/lib/types";
import { Badge, cx, type Tone } from "../ui";

type Status = { tone: Tone; label: string };

function statusOf(run: RunDetail, key: string): Status {
  const ths = run.thresholds.filter((t) => t.variable === key);
  if (ths.some((t) => t.violated && t.severity === "critical")) return { tone: "critical", label: "Critical threshold crossed" };
  if (ths.some((t) => t.violated)) return { tone: "warning", label: "Warning threshold crossed" };
  if (ths.length) return { tone: "positive", label: "Within thresholds" };
  return { tone: "neutral", label: "" };
}

type VData = { name: string; unit: string; initial: number; final: number; status: Status; outcome: boolean; uncertain: boolean; impact: number | null; dim: boolean };
type DData = { name: string };

const border: Record<Tone, string> = { neutral: "border-border", primary: "border-primary", positive: "border-positive", warning: "border-warning", critical: "border-negative" };

const VNode = memo(function VNode({ data, selected }: NodeProps<Node<VData, "v">>) {
  const change = data.final - data.initial;
  return (
    <div className={cx("w-[200px] rounded-[10px] border bg-surface px-3 py-2", selected ? "border-primary ring-1 ring-primary" : border[data.status.tone], data.status.tone !== "neutral" && !selected && "border-[1.5px]", data.dim && "opacity-35")}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <p className="text-[12.5px] font-semibold leading-tight">{data.name}{data.outcome && <span className="ml-1 text-primary" title="Outcome">★</span>}</p>
      <p className="num mt-1 text-[12px]">
        <span className="text-muted">{fmt(data.initial)} → </span>{fmt(data.final, { unit: data.unit })}
      </p>
      <p className="num text-[11.5px] text-muted">{change === 0 ? "no change" : `${change > 0 ? "▲" : "▼"} ${fmt(change, { sign: true })}`}{data.impact ? ` · vs no decisions ${fmt(data.impact, { sign: true })}` : ""}</p>
      {(data.status.label || data.uncertain) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {data.status.label && <Badge tone={data.status.tone}>{data.status.tone === "critical" ? "! " : data.status.tone === "warning" ? "! " : "✓ "}{data.status.label}</Badge>}
          {data.uncertain && <Badge tone="warning">Range</Badge>}
        </div>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
});

const DNode = memo(function DNode({ data, selected }: NodeProps<Node<DData, "d">>) {
  return (
    <div className={cx("w-[170px] rounded-[10px] border border-dashed bg-primary-soft px-3 py-2", selected ? "border-primary ring-1 ring-primary" : "border-primary/60")}>
      <p className="text-[10.5px] font-medium tracking-[0.06em] text-primary-hover">DECISION</p>
      <p className="text-[12.5px] font-semibold leading-tight">{data.name}</p>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
});

const nodeTypes = { v: VNode, d: DNode };

export function ConsequenceGraph({ run }: { run: RunDetail }) {
  const def = run.definition;
  const T = run.steps.length - 1;
  const [sel, setSel] = useState<string | null>(null);
  const [step, setStep] = useState(T);
  const active = def.decisions.filter((d) => d.active && d.effects.length);

  // Important paths: relationships carrying the largest share of total effect.
  const important = useMemo(() => {
    const sorted = Object.values(run.relationships).filter((r) => r.total_effect !== 0).sort((a, b) => b.share - a.share);
    const out = new Set<string>();
    let acc = 0;
    for (const r of sorted) {
      if (acc >= 0.6 || out.size >= 6) break;
      out.add(r.key);
      acc += r.share;
    }
    return out;
  }, [run.relationships]);

  const connected = useMemo(() => {
    if (!sel) return null;
    const s = new Set([sel]);
    def.relationships.forEach((r) => { if (r.source === sel) s.add(r.target); if (r.target === sel) s.add(r.source); });
    active.forEach((d) => { if (`dec:${d.key}` === sel) d.effects.forEach((e) => s.add(e.variable)); if (d.effects.some((e) => e.variable === sel)) s.add(`dec:${d.key}`); });
    return s;
  }, [sel, def.relationships, active]);

  const minX = Math.min(...def.variables.map((v) => v.position.x), 0);
  const nodes: Node[] = [
    ...active.map((d, i) => ({ id: `dec:${d.key}`, type: "d", position: { x: minX - 260, y: i * 110 }, data: { name: d.name }, selected: sel === `dec:${d.key}` })),
    ...def.variables.map((v) => {
      const r = run.variables[v.key];
      return {
        id: v.key, type: "v", position: v.position, selected: sel === v.key,
        data: { name: v.name, unit: v.unit, initial: r.values[0], final: r.values[T], status: statusOf(run, v.key), outcome: v.is_outcome, uncertain: !!r.range, impact: r.explanation.decision_impact, dim: !!connected && !connected.has(v.key) } satisfies VData,
      };
    }),
  ];
  const maxShare = Math.max(...Object.values(run.relationships).map((r) => r.share), 0.0001);
  const edges: Edge[] = [
    ...active.flatMap((d) => [...new Set(d.effects.map((e) => e.variable))].map((target) => ({
      id: `dec:${d.key}->${target}`, source: `dec:${d.key}`, target,
      style: { stroke: "#2563EB", strokeWidth: 1.6, strokeDasharray: "6 4" },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#2563EB" },
    }))),
    ...def.relationships.map((r) => {
      const res = run.relationships[r.key];
      const imp = important.has(r.key);
      const rel = sel && (r.source === sel || r.target === sel);
      const color = rel || imp ? "#2563EB" : "#8AA0B8";
      return {
        id: r.key, source: r.source, target: r.target,
        label: `${fmt(res?.total_effect ?? 0, { sign: true })}${r.condition ? " · if" : ""}`,
        labelStyle: { fontFamily: "var(--font-mono)", fontSize: 10.5, fill: "#172B4D" },
        labelBgPadding: [3, 2] as [number, number],
        style: { stroke: color, strokeWidth: 1 + 3.5 * ((res?.share ?? 0) / maxShare), strokeDasharray: r.condition ? "5 4" : undefined, opacity: sel && !rel ? 0.25 : res && res.total_effect === 0 ? 0.45 : 1 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      };
    }),
  ];

  const selVar = sel && !sel.startsWith("dec:") ? def.variables.find((v) => v.key === sel) : null;
  const selDec = sel?.startsWith("dec:") ? active.find((d) => `dec:${d.key}` === sel) : null;
  const names = Object.fromEntries(def.variables.map((v) => [v.key, v.name]));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_330px]">
      <div className="min-w-0">
        <div className="h-[440px] overflow-hidden rounded-[10px] border border-border bg-bg lg:h-[560px]">
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesConnectable={false} nodesDraggable={false} elementsSelectable
            onNodeClick={(_, n) => setSel(n.id)} onPaneClick={() => setSel(null)} fitView fitViewOptions={{ padding: 0.12, maxZoom: 1.05 }} minZoom={0.2} proOptions={{ hideAttribution: true }}>
            <Background gap={18} size={1} />
            <Controls showInteractive={false} position="bottom-right" />
          </ReactFlow>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted" aria-label="Graph legend">
          <li>Blue dashed: decision → affected variable</li>
          <li>Arrow thickness and label: total effect over the run</li>
          <li><span className="text-primary">Blue arrows</span>: main consequence paths (largest share of effect)</li>
          <li>Dashed grey: conditional relationship</li>
          <li>Node border: <span className="text-positive-ink">✓ within thresholds</span>, <span className="text-warning-ink">! warning</span>, <span className="text-negative-ink">! critical</span></li>
        </ul>
      </div>
      <aside aria-label="Node details" className="rounded-[10px] border border-border bg-surface">
        {!selVar && !selDec && (
          <div className="p-4 text-[13px] text-muted">
            <p className="font-semibold text-ink">Inspect a node</p>
            <p className="mt-1">Select a variable or decision to see its values, connections, applied rules and the explanation of how it changed.</p>
          </div>
        )}
        {selDec && (
          <div className="p-4 text-[13px]">
            <Badge tone="primary">Decision</Badge>
            <p className="mt-1.5 font-semibold">{selDec.name}</p>
            {selDec.description && <p className="mt-1 text-muted">{selDec.description}</p>}
            <p className="mt-3 text-[12.5px] font-medium">Effects</p>
            <ul className="mt-1 space-y-1 text-[12.5px]">
              {selDec.effects.map((e, i) => (
                <li key={i}>{e.operation === "add" ? `Add ${fmt(e.value)} to` : e.operation === "multiply" ? `Multiply by ${fmt(e.value)}:` : `Set to ${fmt(e.value)}:`} <button type="button" className="text-primary hover:underline" onClick={() => setSel(e.variable)}>{names[e.variable]}</button>
                  <span className="text-muted"> · {def.settings.step_label}s {e.start_step}–{e.end_step ?? T}{e.every > 1 ? `, every ${e.every}` : ""}</span></li>
              ))}
            </ul>
          </div>
        )}
        {selVar && (() => {
          const r = run.variables[selVar.key];
          const incoming = def.relationships.filter((x) => x.target === selVar.key);
          const outgoing = def.relationships.filter((x) => x.source === selVar.key);
          const decs = def.decisions.filter((d) => d.active && d.effects.some((e) => e.variable === selVar.key));
          const stepContrib = Object.entries(r.contributions[step] || {});
          return (
            <div className="max-h-[600px] overflow-y-auto p-4 text-[13px]">
              <p className="font-semibold">{selVar.name}</p>
              <p className="text-[12px] text-muted">{selVar.kind === "stock" ? "Stock (accumulates)" : "Flow (recalculated each step)"}{selVar.unit && ` · ${selVar.unit}`}</p>
              <div className="mt-3 flex items-center gap-2">
                <label htmlFor="cg-step" className="text-[12px] text-muted">{def.settings.step_label}</label>
                <input id="cg-step" type="range" min={0} max={T} value={step} onChange={(e) => setStep(Number(e.target.value))} className="flex-1 accent-[#2563EB]" />
                <span className="num w-8 text-right text-[12px]">{step}</span>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-[8px] bg-bg px-2.5 py-1.5"><dt className="text-[11.5px] text-muted">Previous value</dt><dd className="num">{step > 0 ? fmt(r.values[step - 1], { unit: selVar.unit }) : "—"}</dd></div>
                <div className="rounded-[8px] bg-bg px-2.5 py-1.5"><dt className="text-[11.5px] text-muted">Value at {def.settings.step_label} {step}</dt><dd className="num">{fmt(r.values[step], { unit: selVar.unit })}</dd></div>
              </dl>
              {step > 0 && (
                <div className="mt-2">
                  <p className="text-[12px] text-muted">Applied this {def.settings.step_label}</p>
                  {stepContrib.length === 0 ? <p className="text-[12.5px]">{selVar.kind === "flow" ? "Baseline value only" : "Nothing changed it"}</p> : (
                    <ul className="text-[12.5px]">{stepContrib.map(([k, a]) => <li key={k}><span className="num">{fmt(a, { sign: true })}</span> <span className="text-muted">{k.startsWith("rel:") ? `from ${names[def.relationships.find((x) => `rel:${x.key}` === k)?.source ?? ""]}` : k.startsWith("dec:") ? `decision ${def.decisions.find((d) => `dec:${d.key}` === k)?.name}` : k.replace("base:per_step_change", "per-step change").replace("constraint:", "held at ")}</span></li>)}</ul>
                  )}
                </div>
              )}
              <p className="mt-3 text-[12.5px] font-medium">Explanation</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed">{r.explanation.text}</p>
              <p className="mt-3 text-[12.5px] font-medium">Incoming relationships</p>
              {incoming.length === 0 ? <p className="text-[12.5px] text-muted">None</p> : (
                <ul className="mt-0.5 space-y-1 text-[12.5px]">
                  {incoming.map((x) => (
                    <li key={x.key}>
                      <button type="button" className="text-primary hover:underline" onClick={() => setSel(x.source)}>{names[x.source]}</button>
                      <span className="num"> {x.polarity === "positive" ? "+" : "−"}{x.strength}{x.mode === "change" ? " Δ" : ""}{x.delay ? ` d${x.delay}` : ""}</span>
                      <span className="text-muted"> · total {fmt(run.relationships[x.key]?.total_effect, { sign: true })}</span>
                      {x.condition && <span className="block text-[11.5px] text-warning-ink">Applies only while {names[x.condition.variable]} {OP_SYMBOL[x.condition.operator]} {x.condition.compare_variable ? names[x.condition.compare_variable] : fmt(x.condition.value)} (active {run.relationships[x.key]?.active_steps} of {T} steps)</span>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[12.5px] font-medium">Outgoing relationships</p>
              {outgoing.length === 0 ? <p className="text-[12.5px] text-muted">None</p> : (
                <ul className="mt-0.5 space-y-1 text-[12.5px]">
                  {outgoing.map((x) => (
                    <li key={x.key}><button type="button" className="text-primary hover:underline" onClick={() => setSel(x.target)}>{names[x.target]}</button><span className="text-muted"> · total {fmt(run.relationships[x.key]?.total_effect, { sign: true })}</span></li>
                  ))}
                </ul>
              )}
              {decs.length > 0 && (<><p className="mt-3 text-[12.5px] font-medium">Decisions applied</p><p className="text-[12.5px]">{decs.map((d) => d.name).join(", ")}</p></>)}
              {(r.explanation.clamped.min > 0 || r.explanation.clamped.max > 0) && (
                <p className="mt-3 text-[12.5px] text-warning-ink">Constraint applied on {r.explanation.clamped.min + r.explanation.clamped.max} step(s).</p>
              )}
            </div>
          );
        })()}
      </aside>
    </div>
  );
}
