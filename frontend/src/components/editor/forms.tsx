"use client";

import { useId } from "react";
import type { Issue, Operator, RelationshipDef, ScenarioDefinition, VariableDef } from "@/lib/types";
import { OP_SYMBOL } from "@/lib/format";
import { Badge, Field, Info, NumberInput, Toggle } from "../ui";

export function IssueLines({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="space-y-1">
      {issues.map((i, n) => (
        <li key={n} className={`flex gap-1.5 text-[12.5px] ${i.level === "error" ? "text-negative-ink" : "text-warning-ink"}`}>
          <span className="font-semibold">{i.level === "error" ? "Error:" : "Warning:"}</span>
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function VariableForm({ v, onChange, issues = [], stepLabel }: { v: VariableDef; onChange: (patch: Partial<VariableDef>) => void; issues?: Issue[]; stepLabel: string }) {
  const id = useId();
  const hasEstimate = v.estimate_low !== null || v.estimate_high !== null;
  return (
    <div className="space-y-3">
      <IssueLines issues={issues} />
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Name" htmlFor={`${id}-name`} error={!v.name.trim() ? "Required." : null}>
          <input id={`${id}-name`} className="ctl" value={v.name} maxLength={80} onChange={(e) => onChange({ name: e.target.value })} aria-invalid={!v.name.trim()} />
        </Field>
        <Field label="Unit" htmlFor={`${id}-unit`}>
          <input id={`${id}-unit`} className="ctl" value={v.unit} maxLength={24} placeholder="e.g. ₱, h/week" onChange={(e) => onChange({ unit: e.target.value })} />
        </Field>
      </div>
      <div>
        <span className="mb-1 block text-[12.5px] font-medium">Type <Info text="A stock accumulates over time (savings, inventory, fatigue). A flow is recalculated each step from its baseline (income per month, sales per week)." /></span>
        <div role="radiogroup" aria-label="Variable type" className="inline-flex rounded-[8px] border border-border p-0.5">
          {(["stock", "flow"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={v.kind === k} onClick={() => onChange({ kind: k })}
              className={`rounded-[6px] px-3 py-1 text-[12.5px] ${v.kind === k ? "bg-primary-soft font-medium text-primary-hover" : "text-muted hover:text-ink"}`}>
              {k === "stock" ? "Stock (accumulates)" : "Flow (per step)"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={v.kind === "stock" ? "Initial value" : "Baseline per step"} htmlFor={`${id}-init`}>
          <NumberInput id={`${id}-init`} value={v.initial_value} onChange={(n) => onChange({ initial_value: n ?? 0 })} />
        </Field>
        {v.kind === "stock" && (
          <Field label={`Change per ${stepLabel}`} htmlFor={`${id}-drift`} hint="Constant growth (+) or decline (−) each step.">
            <NumberInput id={`${id}-drift`} value={v.per_step_change} onChange={(n) => onChange({ per_step_change: n ?? 0 })} />
          </Field>
        )}
        <Field label="Minimum" htmlFor={`${id}-min`} hint="Leave empty for no lower limit.">
          <NumberInput id={`${id}-min`} allowEmpty value={v.min_value} onChange={(n) => onChange({ min_value: n })} />
        </Field>
        <Field label="Maximum" htmlFor={`${id}-max`} hint="Leave empty for no upper limit.">
          <NumberInput id={`${id}-max`} allowEmpty value={v.max_value} onChange={(n) => onChange({ max_value: n })} />
        </Field>
      </div>
      <Toggle checked={v.is_outcome} onChange={(b) => onChange({ is_outcome: b })} label="Outcome variable" description="Outcomes are highlighted in results, comparisons and reports." />
      <fieldset className="rounded-[8px] border border-border p-3">
        <legend className="px-1 text-[12.5px] font-medium">Uncertainty <Info text="If the starting value is an estimate, give a low and high bound. The simulation is re-run at both bounds to show an assumption range. This is not a probability." /></legend>
        <Toggle checked={hasEstimate} onChange={(b) => onChange(b ? { estimate_low: v.initial_value, estimate_high: v.initial_value } : { estimate_low: null, estimate_high: null })}
          label="Starting value is an estimate" />
        {hasEstimate && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Low estimate" htmlFor={`${id}-lo`}>
              <NumberInput id={`${id}-lo`} allowEmpty value={v.estimate_low} onChange={(n) => onChange({ estimate_low: n })} />
            </Field>
            <Field label="High estimate" htmlFor={`${id}-hi`}>
              <NumberInput id={`${id}-hi`} allowEmpty value={v.estimate_high} onChange={(n) => onChange({ estimate_high: n })} />
            </Field>
          </div>
        )}
        <Field className="mt-3" label="Assumption" htmlFor={`${id}-asm`} hint="Where does this value come from?">
          <input id={`${id}-asm`} className="ctl" value={v.assumption} maxLength={600} onChange={(e) => onChange({ assumption: e.target.value })} />
        </Field>
      </fieldset>
      <Field label="Description" htmlFor={`${id}-desc`}>
        <textarea id={`${id}-desc`} className="ctl" rows={2} value={v.description} maxLength={600} onChange={(e) => onChange({ description: e.target.value })} />
      </Field>
      <p className="text-[12px] text-muted">Key: <span className="num">{v.key}</span></p>
    </div>
  );
}

export function describeRelationship(r: RelationshipDef, names: Record<string, string>) {
  const sign = r.polarity === "positive" ? "+" : "−";
  const term = r.mode === "level" ? names[r.source] : `change in ${names[r.source]}`;
  const lag = r.delay ? ` from ${r.delay} step${r.delay > 1 ? "s" : ""} earlier` : "";
  let cond = "";
  if (r.condition) {
    const rhs = r.condition.compare_variable ? names[r.condition.compare_variable] : String(r.condition.value);
    cond = ` while ${names[r.condition.variable]} ${OP_SYMBOL[r.condition.operator]} ${rhs}`;
  }
  return `Each step, ${names[r.target]} ${sign}= ${r.strength} × ${term}${lag}${cond}.`;
}

export function RelationshipForm({ r, def, onChange, issues = [] }: { r: RelationshipDef; def: ScenarioDefinition; onChange: (patch: Partial<RelationshipDef>) => void; issues?: Issue[] }) {
  const id = useId();
  const names = Object.fromEntries(def.variables.map((v) => [v.key, v.name]));
  const hasRange = r.strength_low !== null || r.strength_high !== null;
  return (
    <div className="space-y-3">
      <IssueLines issues={issues} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From (cause)" htmlFor={`${id}-src`}>
          <select id={`${id}-src`} className="ctl" value={r.source} onChange={(e) => onChange({ source: e.target.value })}>
            {def.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
          </select>
        </Field>
        <Field label="To (effect)" htmlFor={`${id}-tgt`}>
          <select id={`${id}-tgt`} className="ctl" value={r.target} onChange={(e) => onChange({ target: e.target.value })}>
            {def.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
          </select>
        </Field>
      </div>
      <div>
        <span className="mb-1 block text-[12.5px] font-medium">Direction</span>
        <div role="radiogroup" aria-label="Direction of influence" className="inline-flex rounded-[8px] border border-border p-0.5">
          {(["positive", "negative"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={r.polarity === p} onClick={() => onChange({ polarity: p })}
              className={`rounded-[6px] px-3 py-1 text-[12.5px] ${r.polarity === p ? "bg-primary-soft font-medium text-primary-hover" : "text-muted hover:text-ink"}`}>
              {p === "positive" ? "+ Increases" : "− Decreases"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Strength" htmlFor={`${id}-str`} error={r.strength < 0 ? "Must be 0 or more." : null}>
          <NumberInput id={`${id}-str`} min={0} value={r.strength} onChange={(n) => onChange({ strength: n ?? 0 })} />
        </Field>
        <Field label={<>Mode <Info text="Level: the effect uses the source's value. Change: the effect uses how much the source changed since the previous step (useful for one-off shocks such as hiring)." /></>} htmlFor={`${id}-mode`}>
          <select id={`${id}-mode`} className="ctl" value={r.mode} onChange={(e) => onChange({ mode: e.target.value as RelationshipDef["mode"] })}>
            <option value="level">Level (value)</option>
            <option value="change">Change (difference)</option>
          </select>
        </Field>
        <Field label={<>Delay (steps) <Info text="0 means the effect happens in the same step. A delay of 1 or more lets feedback loops form safely." /></>} htmlFor={`${id}-delay`}>
          <NumberInput id={`${id}-delay`} integer min={0} max={52} value={r.delay} onChange={(n) => onChange({ delay: n ?? 0 })} />
        </Field>
      </div>
      <fieldset className="rounded-[8px] border border-border p-3">
        <legend className="px-1 text-[12.5px] font-medium">Strength uncertainty</legend>
        <Toggle checked={hasRange} onChange={(b) => onChange(b ? { strength_low: r.strength, strength_high: r.strength } : { strength_low: null, strength_high: null })} label="Strength is an estimate" />
        {hasRange && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Low" htmlFor={`${id}-slo`}><NumberInput id={`${id}-slo`} allowEmpty min={0} value={r.strength_low} onChange={(n) => onChange({ strength_low: n })} /></Field>
            <Field label="High" htmlFor={`${id}-shi`}><NumberInput id={`${id}-shi`} allowEmpty min={0} value={r.strength_high} onChange={(n) => onChange({ strength_high: n })} /></Field>
          </div>
        )}
      </fieldset>
      <fieldset className="rounded-[8px] border border-border p-3">
        <legend className="px-1 text-[12.5px] font-medium">Condition <Info text="The relationship only applies while the condition held at the end of the previous step." /></legend>
        <Toggle checked={!!r.condition} onChange={(b) => onChange({ condition: b ? { variable: r.source, operator: "gt", value: 0, compare_variable: null } : null })} label="Only apply when a condition is met" />
        {r.condition && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_80px_1fr]">
            <select aria-label="Condition variable" className="ctl" value={r.condition.variable} onChange={(e) => onChange({ condition: { ...r.condition!, variable: e.target.value } })}>
              {def.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
            </select>
            <select aria-label="Comparison" className="ctl" value={r.condition.operator} onChange={(e) => onChange({ condition: { ...r.condition!, operator: e.target.value as Operator } })}>
              {(Object.keys(OP_SYMBOL) as Operator[]).map((o) => <option key={o} value={o}>{OP_SYMBOL[o]}</option>)}
            </select>
            <div className="flex gap-2">
              <select aria-label="Compare with" className="ctl" value={r.condition.compare_variable ?? "__value"} onChange={(e) => onChange({ condition: { ...r.condition!, compare_variable: e.target.value === "__value" ? null : e.target.value } })}>
                <option value="__value">A number…</option>
                {def.variables.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
              </select>
              {r.condition.compare_variable === null && (
                <NumberInput ariaLabel="Condition value" className="max-w-[110px]" value={r.condition.value} onChange={(n) => onChange({ condition: { ...r.condition!, value: n ?? 0 } })} />
              )}
            </div>
          </div>
        )}
      </fieldset>
      <Field label="Explanation" htmlFor={`${id}-desc`} hint="Why does this influence exist? Shown in results and reports.">
        <textarea id={`${id}-desc`} className="ctl" rows={2} maxLength={600} value={r.description} onChange={(e) => onChange({ description: e.target.value })} />
      </Field>
      <div className="rounded-[8px] bg-bg px-3 py-2 text-[12.5px]">
        <Badge tone="primary" className="mr-1.5">Rule</Badge>
        <span className="num">{describeRelationship(r, names)}</span>
      </div>
    </div>
  );
}
