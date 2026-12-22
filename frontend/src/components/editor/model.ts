import { slugKey } from "@/lib/format";
import type { DecisionDef, Issue, RelationshipDef, ScenarioDefinition, ThresholdDef, VariableDef } from "@/lib/types";

export function newVariable(def: ScenarioDefinition, name = "New variable", position?: { x: number; y: number }): VariableDef {
  const n = def.variables.length;
  return {
    key: slugKey(name, def.variables.map((v) => v.key), "variable"),
    name,
    unit: "",
    kind: "stock",
    initial_value: 0,
    min_value: null,
    max_value: null,
    per_step_change: 0,
    estimate_low: null,
    estimate_high: null,
    is_outcome: false,
    description: "",
    assumption: "",
    position: position || { x: (n % 4) * 250, y: Math.floor(n / 4) * 130 },
  };
}

export function newRelationship(def: ScenarioDefinition, source: string, target: string): RelationshipDef {
  return {
    key: slugKey(`${source}_to_${target}`, def.relationships.map((r) => r.key), "rel"),
    source,
    target,
    polarity: "positive",
    strength: 1,
    strength_low: null,
    strength_high: null,
    mode: "level",
    delay: 0,
    condition: null,
    description: "",
  };
}

export function newDecision(def: ScenarioDefinition, name = "New decision"): DecisionDef {
  return { key: slugKey(name, def.decisions.map((d) => d.key), "decision"), name, description: "", active: false, effects: [] };
}

export function newThreshold(def: ScenarioDefinition, variable: string): ThresholdDef {
  return {
    key: slugKey(`${variable}_limit`, def.thresholds.map((t) => t.key), "threshold"),
    variable,
    operator: "gt",
    value: 0,
    severity: "warning",
    label: "",
  };
}

/** Everything that depends on a variable and would be removed with it. */
export function dependentsOf(def: ScenarioDefinition, key: string) {
  const rels = def.relationships.filter((r) => r.source === key || r.target === key || r.condition?.variable === key || r.condition?.compare_variable === key);
  const effects = def.decisions.flatMap((d) => d.effects.filter((e) => e.variable === key).map((e) => ({ decision: d.name, effect: e })));
  const thresholds = def.thresholds.filter((t) => t.variable === key);
  return { rels, effects, thresholds };
}

export function removeVariable(def: ScenarioDefinition, key: string): ScenarioDefinition {
  return {
    ...def,
    variables: def.variables.filter((v) => v.key !== key),
    relationships: def.relationships.filter((r) => r.source !== key && r.target !== key && r.condition?.variable !== key && r.condition?.compare_variable !== key),
    decisions: def.decisions.map((d) => ({ ...d, effects: d.effects.filter((e) => e.variable !== key) })),
    thresholds: def.thresholds.filter((t) => t.variable !== key),
  };
}

/** Client-side checks that give instant feedback; the server remains the authority. */
export function localIssues(def: ScenarioDefinition): Issue[] {
  const out: Issue[] = [];
  const keys = new Set(def.variables.map((v) => v.key));
  def.variables.forEach((v, i) => {
    if (!v.name.trim()) out.push({ level: "error", code: "required", message: "Every variable needs a name.", path: `variables[${i}]`, refs: [v.key] });
  });
  def.decisions.forEach((d, i) => {
    if (!d.name.trim()) out.push({ level: "error", code: "required", message: "Every decision needs a name.", path: `decisions[${i}]`, refs: [d.key] });
  });
  if (!def.title.trim()) out.push({ level: "error", code: "required", message: "The scenario needs a title.", path: "title", refs: [] });
  def.relationships.forEach((r, i) => {
    if (r.source === r.target) out.push({ level: "error", code: "self_reference", message: "A variable cannot influence itself.", path: `relationships[${i}]`, refs: [r.key] });
    if (!keys.has(r.source) || !keys.has(r.target)) out.push({ level: "error", code: "missing_variable", message: `Relationship '${r.key}' refers to a missing variable.`, path: `relationships[${i}]`, refs: [r.key] });
  });
  return out;
}

export function issuesFor(issues: Issue[], key: string) {
  return issues.filter((i) => i.refs.includes(key));
}

export const blankDefinition = (title: string, description = "", duration = 12, step_label = "week"): ScenarioDefinition => ({
  title,
  description,
  assumptions: "",
  settings: { duration, step_label, significance_pct: 20 },
  variables: [],
  relationships: [],
  decisions: [],
  thresholds: [],
});
