"use client";

import { useId, useState } from "react";
import { fmt, OP_SYMBOL } from "@/lib/format";
import type { DecisionDef, DecisionEffectDef, Operator, ScenarioDefinition, ThresholdDef } from "@/lib/types";
import { Badge, Button, ConfirmDialog, EmptyState, Field, Info, NumberInput, Panel, Toggle } from "../ui";
import { IssueLines, RelationshipForm, VariableForm, describeRelationship } from "./forms";
import { dependentsOf, issuesFor, newDecision, newRelationship, newThreshold, newVariable, removeVariable } from "./model";
import type { Editor } from "./useScenarioEditor";

export function OverviewTab({ editor }: { editor: Editor }) {
  const { draft, update } = editor;
  const d = draft!;
  const id = useId();
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Panel title="Basic information">
        <div className="space-y-3">
          <Field label="Title" htmlFor={`${id}-t`} error={!d.title.trim() ? "A title is required." : null}>
            <input id={`${id}-t`} className="ctl" value={d.title} maxLength={120} onChange={(e) => update((x) => ({ ...x, title: e.target.value }))} aria-invalid={!d.title.trim()} />
          </Field>
          <Field label="Description" htmlFor={`${id}-d`} hint="What situation are you exploring, and what decision are you facing?">
            <textarea id={`${id}-d`} className="ctl" rows={4} maxLength={4000} value={d.description} onChange={(e) => update((x) => ({ ...x, description: e.target.value }))} />
          </Field>
          <Field label="Assumptions" htmlFor={`${id}-a`} hint="One assumption per line. These appear in results and PDF reports so readers know what the numbers rest on.">
            <textarea id={`${id}-a`} className="ctl" rows={6} maxLength={4000} value={d.assumptions} onChange={(e) => update((x) => ({ ...x, assumptions: e.target.value }))} />
          </Field>
        </div>
      </Panel>
      <Panel title="Simulation settings">
        <div className="space-y-3">
          <Field label="Duration (steps)" htmlFor={`${id}-dur`} hint="How many steps to simulate (1–520).">
            <NumberInput id={`${id}-dur`} integer min={1} max={520} value={d.settings.duration} onChange={(n) => update((x) => ({ ...x, settings: { ...x.settings, duration: n ?? 1 } }))} />
          </Field>
          <Field label="Step unit" htmlFor={`${id}-sl`} hint="For example day, week or month.">
            <input id={`${id}-sl`} className="ctl" maxLength={16} value={d.settings.step_label} onChange={(e) => update((x) => ({ ...x, settings: { ...x.settings, step_label: e.target.value } }))} />
          </Field>
          <Field label={<>Significant change (%) <Info text="A change between two steps larger than this share of the variable's range (or previous value) is recorded as an event." /></>} htmlFor={`${id}-sig`}>
            <NumberInput id={`${id}-sig`} min={1} max={1000} value={d.settings.significance_pct} onChange={(n) => update((x) => ({ ...x, settings: { ...x.settings, significance_pct: n ?? 20 } }))} />
          </Field>
        </div>
      </Panel>
    </div>
  );
}

export function VariablesTab({ editor }: { editor: Editor }) {
  const { draft, update, issues } = editor;
  const d = draft!;
  const [open, setOpen] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const deps = pendingDelete ? dependentsOf(d, pendingDelete) : null;
  const add = () => {
    let key = "";
    update((x) => {
      const v = newVariable(x);
      key = v.key;
      return { ...x, variables: [...x.variables, v] };
    });
    setTimeout(() => setOpen(key), 0);
  };
  return (
    <Panel title="Variables and initial conditions" actions={<Button size="sm" variant="primary" onClick={add}>Add variable</Button>} bodyClassName="p-0">
      {d.variables.length === 0 ? (
        <div className="p-4"><EmptyState title="No variables yet" action={<Button variant="primary" onClick={add}>Add variable</Button>}>Add the quantities that describe your situation and their starting values.</EmptyState></div>
      ) : (
        <ul className="divide-y divide-border">
          {d.variables.map((v) => {
            const own = issuesFor(issues, v.key);
            const isOpen = open === v.key;
            return (
              <li key={v.key}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <button type="button" aria-expanded={isOpen} aria-controls={`var-${v.key}`} onClick={() => setOpen(isOpen ? null : v.key)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <span aria-hidden className="w-3 text-muted">{isOpen ? "▾" : "▸"}</span>
                    <span className="truncate text-[13.5px] font-medium">{v.name || "Unnamed"}</span>
                    {v.is_outcome && <Badge tone="primary">Outcome</Badge>}
                    <Badge>{v.kind}</Badge>
                    {v.estimate_low !== null && <Badge tone="warning">Estimate {fmt(v.estimate_low)}–{fmt(v.estimate_high)}</Badge>}
                    {own.some((i) => i.level === "error") && <Badge tone="critical">Error</Badge>}
                  </button>
                  <span className="num text-[12.5px]">{fmt(v.initial_value, { unit: v.unit })}</span>
                  <span className="num text-[12px] text-muted">[{v.min_value ?? "−∞"}, {v.max_value ?? "∞"}]</span>
                  <Button size="sm" variant="ghost" onClick={() => setPendingDelete(v.key)} aria-label={`Delete ${v.name}`}>Delete</Button>
                </div>
                {isOpen && (
                  <div id={`var-${v.key}`} className="border-t border-border bg-bg/60 px-4 py-4 sm:px-9">
                    <VariableForm v={v} stepLabel={d.settings.step_label} issues={own} onChange={(patch) => update((x) => ({ ...x, variables: x.variables.map((y) => (y.key === v.key ? { ...y, ...patch } : y)) }))} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog open={!!pendingDelete} onClose={() => setPendingDelete(null)} danger confirmLabel="Delete variable"
        title="Delete this variable?" onConfirm={() => { const k = pendingDelete!; update((x) => removeVariable(x, k)); setPendingDelete(null); }}>
        <p>Its relationships ({deps?.rels.length ?? 0}), decision effects ({deps?.effects.length ?? 0}) and thresholds ({deps?.thresholds.length ?? 0}) will also be removed from the draft.</p>
      </ConfirmDialog>
    </Panel>
  );
}

export function RelationshipList({ editor }: { editor: Editor }) {
  const { draft, update, issues } = editor;
  const d = draft!;
  const [open, setOpen] = useState<string | null>(null);
  const [src, setSrc] = useState("");
  const [tgt, setTgt] = useState("");
  const names = Object.fromEntries(d.variables.map((v) => [v.key, v.name]));
  const canAdd = src && tgt && src !== tgt;
  return (
    <Panel title="Relationships (list view)" bodyClassName="p-0">
      <div className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
        <Field label="From" htmlFor="rel-src" className="min-w-[160px] flex-1">
          <select id="rel-src" className="ctl" value={src} onChange={(e) => setSrc(e.target.value)}>
            <option value="">Choose cause…</option>
            {d.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
          </select>
        </Field>
        <Field label="To" htmlFor="rel-tgt" className="min-w-[160px] flex-1">
          <select id="rel-tgt" className="ctl" value={tgt} onChange={(e) => setTgt(e.target.value)}>
            <option value="">Choose effect…</option>
            {d.variables.map((v) => <option key={v.key} value={v.key} disabled={v.key === src}>{v.name}</option>)}
          </select>
        </Field>
        <Button disabled={!canAdd} onClick={() => {
          let key = "";
          update((x) => { const r = newRelationship(x, src, tgt); key = r.key; return { ...x, relationships: [...x.relationships, r] }; });
          setTimeout(() => setOpen(key), 0);
          setSrc(""); setTgt("");
        }}>Add relationship</Button>
      </div>
      {d.relationships.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-muted">No relationships yet. Connect variables in the graph above or add one here.</p>
      ) : (
        <ul className="divide-y divide-border">
          {d.relationships.map((r) => {
            const isOpen = open === r.key;
            const own = issuesFor(issues, r.key);
            return (
              <li key={r.key}>
                <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.key)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]">
                    <span aria-hidden className="w-3 text-muted">{isOpen ? "▾" : "▸"}</span>
                    <span className="truncate"><span className="font-medium">{names[r.source] ?? r.source}</span> → <span className="font-medium">{names[r.target] ?? r.target}</span></span>
                    <Badge className="num">{r.polarity === "positive" ? "+" : "−"}{r.strength}</Badge>
                    {r.delay > 0 && <Badge>delay {r.delay}</Badge>}
                    {r.condition && <Badge tone="warning">conditional</Badge>}
                    {own.some((i) => i.level === "error") && <Badge tone="critical">Error</Badge>}
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => update((x) => ({ ...x, relationships: x.relationships.filter((y) => y.key !== r.key) }))} aria-label={`Delete relationship ${names[r.source]} to ${names[r.target]}`}>Delete</Button>
                </div>
                {!isOpen && <p className="num px-4 pb-2.5 pl-9 text-[12px] text-muted">{describeRelationship(r, names)}</p>}
                {isOpen && (
                  <div className="border-t border-border bg-bg/60 px-4 py-4 sm:px-9">
                    <RelationshipForm r={r} def={d} issues={own} onChange={(patch) => update((x) => ({ ...x, relationships: x.relationships.map((y) => (y.key === r.key ? { ...y, ...patch } : y)) }))} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function EffectRow({ e, def, onChange, onRemove }: { e: DecisionEffectDef; def: ScenarioDefinition; onChange: (p: Partial<DecisionEffectDef>) => void; onRemove: () => void }) {
  const unit = def.variables.find((v) => v.key === e.variable)?.unit;
  return (
    <div className="grid gap-2 rounded-[8px] border border-border bg-surface p-2.5 sm:grid-cols-[1.3fr_1fr_0.9fr_0.6fr_0.6fr_0.6fr_auto] sm:items-end">
      <Field label="Variable" htmlFor={undefined}>
        <select aria-label="Affected variable" className="ctl" value={e.variable} onChange={(ev) => onChange({ variable: ev.target.value })}>
          {def.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
        </select>
      </Field>
      <Field label="Operation">
        <select aria-label="Operation" className="ctl" value={e.operation} onChange={(ev) => onChange({ operation: ev.target.value as DecisionEffectDef["operation"] })}>
          <option value="add">Add</option>
          <option value="multiply">Multiply by</option>
          <option value="set">Set to</option>
        </select>
      </Field>
      <Field label={`Value${unit && e.operation !== "multiply" ? ` (${unit})` : ""}`}>
        <NumberInput ariaLabel="Effect value" value={e.value} onChange={(n) => onChange({ value: n ?? 0 })} />
      </Field>
      <Field label={`From ${def.settings.step_label}`}>
        <NumberInput ariaLabel="Start step" integer min={1} max={520} value={e.start_step} onChange={(n) => onChange({ start_step: n ?? 1 })} />
      </Field>
      <Field label="Until">
        <NumberInput ariaLabel="End step (empty for end of simulation)" integer allowEmpty min={1} max={520} value={e.end_step} onChange={(n) => onChange({ end_step: n })} />
      </Field>
      <Field label="Every">
        <NumberInput ariaLabel="Repeat every N steps" integer min={1} max={520} value={e.every} onChange={(n) => onChange({ every: n ?? 1 })} />
      </Field>
      <Button size="sm" variant="ghost" onClick={onRemove} aria-label="Remove effect">Remove</Button>
    </div>
  );
}

export function DecisionsTab({ editor }: { editor: Editor }) {
  const { draft, update, issues } = editor;
  const d = draft!;
  const id = useId();
  const patch = (key: string, p: Partial<DecisionDef>) => update((x) => ({ ...x, decisions: x.decisions.map((y) => (y.key === key ? { ...y, ...p } : y)) }));
  const active = d.decisions.filter((x) => x.active).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted">
          Decisions are the choices you are considering. Switch on the ones to apply in the next run ({active} active). To compare options,
          create a branch and switch on a different decision there.
        </p>
        <Button variant="primary" size="sm" disabled={!d.variables.length} onClick={() => update((x) => ({ ...x, decisions: [...x.decisions, newDecision(x)] }))}>Add decision</Button>
      </div>
      {d.decisions.length === 0 && <EmptyState title="No decisions yet">Add a decision such as “Increase savings” and describe how it changes variables over time.</EmptyState>}
      {d.decisions.map((dec) => (
        <Panel key={dec.key} className={dec.active ? "border-primary/50" : ""}
          title={<span className="flex items-center gap-2">{dec.name || "Unnamed decision"} {dec.active ? <Badge tone="primary">Active in next run</Badge> : <Badge>Not applied</Badge>}</span>}
          actions={<Button size="sm" variant="ghost" onClick={() => update((x) => ({ ...x, decisions: x.decisions.filter((y) => y.key !== dec.key) }))}>Delete</Button>}>
          <div className="space-y-3">
            <IssueLines issues={issuesFor(issues, dec.key)} />
            <Toggle checked={dec.active} onChange={(b) => patch(dec.key, { active: b })} label="Apply this decision in the next simulation" />
            <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
              <Field label="Name" htmlFor={`${id}-${dec.key}-n`} error={!dec.name.trim() ? "Required." : null}>
                <input id={`${id}-${dec.key}-n`} className="ctl" maxLength={80} value={dec.name} onChange={(e) => patch(dec.key, { name: e.target.value })} />
              </Field>
              <Field label="Description" htmlFor={`${id}-${dec.key}-d`}>
                <input id={`${id}-${dec.key}-d`} className="ctl" maxLength={600} value={dec.description} onChange={(e) => patch(dec.key, { description: e.target.value })} />
              </Field>
            </div>
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium">Effects</p>
              <div className="space-y-2">
                {dec.effects.map((e, i) => (
                  <EffectRow key={i} e={e} def={d}
                    onChange={(p) => patch(dec.key, { effects: dec.effects.map((y, j) => (j === i ? { ...y, ...p } : y)) })}
                    onRemove={() => patch(dec.key, { effects: dec.effects.filter((_, j) => j !== i) })} />
                ))}
              </div>
              <Button size="sm" className="mt-2" disabled={!d.variables.length}
                onClick={() => patch(dec.key, { effects: [...dec.effects, { variable: d.variables[0].key, operation: "add", value: 0, start_step: 1, end_step: null, every: 1 }] })}>
                Add effect
              </Button>
            </div>
          </div>
        </Panel>
      ))}
    </div>
  );
}

export function ThresholdsTab({ editor }: { editor: Editor }) {
  const { draft, update, issues } = editor;
  const d = draft!;
  const names = Object.fromEntries(d.variables.map((v) => [v.key, v.name]));
  const patch = (key: string, p: Partial<ThresholdDef>) => update((x) => ({ ...x, thresholds: x.thresholds.map((y) => (y.key === key ? { ...y, ...p } : y)) }));
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Panel title="Thresholds" actions={<Button size="sm" variant="primary" disabled={!d.variables.length} onClick={() => update((x) => ({ ...x, thresholds: [...x.thresholds, newThreshold(x, x.variables[0].key)] }))}>Add threshold</Button>} bodyClassName="p-0">
        <p className="border-b border-border px-4 py-2.5 text-[12.5px] text-muted">Thresholds mark levels you care about. Crossing one is recorded as a warning or critical event at the step it happens.</p>
        {d.thresholds.length === 0 ? <p className="px-4 py-4 text-[13px] text-muted">No thresholds yet.</p> : (
          <ul className="divide-y divide-border">
            {d.thresholds.map((t) => (
              <li key={t.key} className="px-4 py-3">
                <IssueLines issues={issuesFor(issues, t.key)} />
                <div className="grid gap-2 sm:grid-cols-[1.4fr_1.2fr_70px_110px_120px_auto] sm:items-end">
                  <Field label="Label"><input aria-label="Threshold label" className="ctl" maxLength={120} value={t.label} placeholder="e.g. Burnout risk" onChange={(e) => patch(t.key, { label: e.target.value })} /></Field>
                  <Field label="Variable">
                    <select aria-label="Threshold variable" className="ctl" value={t.variable} onChange={(e) => patch(t.key, { variable: e.target.value })}>
                      {d.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Is">
                    <select aria-label="Comparison" className="ctl" value={t.operator} onChange={(e) => patch(t.key, { operator: e.target.value as Operator })}>
                      {(Object.keys(OP_SYMBOL) as Operator[]).map((o) => <option key={o} value={o}>{OP_SYMBOL[o]}</option>)}
                    </select>
                  </Field>
                  <Field label="Value"><NumberInput ariaLabel="Threshold value" value={t.value} onChange={(n) => patch(t.key, { value: n ?? 0 })} /></Field>
                  <Field label="Severity">
                    <select aria-label="Severity" className="ctl" value={t.severity} onChange={(e) => patch(t.key, { severity: e.target.value as ThresholdDef["severity"] })}>
                      <option value="warning">Warning</option>
                      <option value="critical">Critical</option>
                    </select>
                  </Field>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmKey(t.key)}>Delete</Button>
                </div>
                <p className="mt-1.5 text-[12px] text-muted">Triggers when {names[t.variable]} {OP_SYMBOL[t.operator]} {fmt(t.value)}.</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Constraints (minimum and maximum values)" bodyClassName="p-0">
        <p className="border-b border-border px-4 py-2.5 text-[12.5px] text-muted">Constraints are hard limits: a value is held at its minimum or maximum whenever the calculation would go beyond it, and this is recorded as an event. Edit them on each variable.</p>
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-[12px] text-muted"><th className="px-4 py-2 font-medium">Variable</th><th className="px-4 py-2 font-medium">Minimum</th><th className="px-4 py-2 font-medium">Maximum</th></tr></thead>
          <tbody className="divide-y divide-border border-t border-border">
            {d.variables.map((v) => (
              <tr key={v.key}>
                <td className="px-4 py-1.5">{v.name}</td>
                <td className="px-4 py-1.5"><NumberInput ariaLabel={`${v.name} minimum`} allowEmpty value={v.min_value} onChange={(n) => update((x) => ({ ...x, variables: x.variables.map((y) => (y.key === v.key ? { ...y, min_value: n } : y)) }))} className="max-w-[140px]" /></td>
                <td className="px-4 py-1.5"><NumberInput ariaLabel={`${v.name} maximum`} allowEmpty value={v.max_value} onChange={(n) => update((x) => ({ ...x, variables: x.variables.map((y) => (y.key === v.key ? { ...y, max_value: n } : y)) }))} className="max-w-[140px]" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <ConfirmDialog open={!!confirmKey} onClose={() => setConfirmKey(null)} danger confirmLabel="Delete threshold" title="Delete this threshold?"
        onConfirm={() => { const k = confirmKey!; update((x) => ({ ...x, thresholds: x.thresholds.filter((y) => y.key !== k) })); setConfirmKey(null); }}>
        <p>The threshold is removed from the draft. Past simulation runs keep their own copy.</p>
      </ConfirmDialog>
    </div>
  );
}
