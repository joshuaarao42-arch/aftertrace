// Mirrors backend/app/schemas/definition.py

export type Operator = "gt" | "gte" | "lt" | "lte";

export interface VariableDef {
  key: string;
  name: string;
  unit: string;
  kind: "stock" | "flow";
  initial_value: number;
  min_value: number | null;
  max_value: number | null;
  per_step_change: number;
  estimate_low: number | null;
  estimate_high: number | null;
  is_outcome: boolean;
  description: string;
  assumption: string;
  position: { x: number; y: number };
}

export interface ConditionDef {
  variable: string;
  operator: Operator;
  value: number;
  compare_variable: string | null;
}

export interface RelationshipDef {
  key: string;
  source: string;
  target: string;
  polarity: "positive" | "negative";
  strength: number;
  strength_low: number | null;
  strength_high: number | null;
  mode: "level" | "change";
  delay: number;
  condition: ConditionDef | null;
  description: string;
}

export interface DecisionEffectDef {
  variable: string;
  operation: "add" | "multiply" | "set";
  value: number;
  start_step: number;
  end_step: number | null;
  every: number;
}

export interface DecisionDef {
  key: string;
  name: string;
  description: string;
  active: boolean;
  effects: DecisionEffectDef[];
}

export interface ThresholdDef {
  key: string;
  variable: string;
  operator: Operator;
  value: number;
  severity: "warning" | "critical";
  label: string;
}

export interface SimulationSettings {
  duration: number;
  step_label: string;
  significance_pct: number;
}

export interface ScenarioDefinition {
  title: string;
  description: string;
  assumptions: string;
  settings: SimulationSettings;
  variables: VariableDef[];
  relationships: RelationshipDef[];
  decisions: DecisionDef[];
  thresholds: ThresholdDef[];
}

export interface Issue {
  level: "error" | "warning";
  code: string;
  message: string;
  path: string;
  refs: string[];
}

export interface ScenarioSummary {
  id: string;
  title: string;
  description: string;
  branch_label: string;
  parent_id: string | null;
  parent_title?: string | null;
  root_id: string | null;
  template_key: string | null;
  version: number;
  settings: SimulationSettings;
  variable_count: number;
  relationship_count: number;
  decision_count: number;
  active_decisions: string[];
  run_count: number;
  last_run_id: string | null;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
  last_opened_at: string;
}

export interface ScenarioDetail {
  scenario: ScenarioSummary;
  definition: ScenarioDefinition;
  issues: Issue[];
  can_simulate: boolean;
}

export interface OutcomeSummary {
  key: string;
  name: string;
  unit: string;
  initial: number;
  final: number;
  change: number;
  decision_impact: number | null;
}

export interface RunSummary {
  duration: number;
  step_label: string;
  outcomes: OutcomeSummary[];
  active_decisions: string[];
  threshold_violations: number;
  critical_violations: number;
  event_count: number;
  has_uncertainty: boolean;
  has_baseline: boolean;
}

export interface RunBrief {
  id: string;
  scenario_id: string;
  scenario_title: string;
  scenario_version: number;
  label: string;
  status: string;
  engine_version: string;
  compute_ms: number;
  summary: RunSummary;
  created_at: string;
}

export interface Driver {
  source: string;
  label: string;
  amount: number;
  description?: string;
  polarity?: string;
}

export interface Explanation {
  variable: string;
  text: string;
  initial: number;
  final: number;
  change: number;
  drivers: Driver[];
  decision_impact: number | null;
  clamped: { min: number; max: number };
}

export interface VariableResult {
  key: string;
  name: string;
  unit: string;
  kind: "stock" | "flow";
  is_outcome: boolean;
  values: number[];
  baseline: number[] | null;
  range: { low: number[]; high: number[]; at_low_estimates: number; at_high_estimates: number } | null;
  contributions: Record<string, number>[];
  explanation: Explanation;
}

export interface ThresholdResult {
  key: string;
  variable: string;
  label: string;
  operator: Operator;
  value: number;
  severity: "warning" | "critical";
  violated: boolean;
  first_step: number | null;
  steps_violated: number;
  worst_value: number | null;
  final_violated: boolean;
}

export interface SimEvent {
  step: number;
  type: "decision" | "constraint" | "threshold" | "threshold_recovered" | "change";
  severity: string;
  variable: string;
  ref: string;
  message: string;
}

export interface RunDetail extends RunBrief {
  definition: ScenarioDefinition;
  steps: number[];
  variables: Record<string, VariableResult>;
  relationships: Record<string, { key: string; total_effect: number; share: number; active_steps: number }>;
  thresholds: ThresholdResult[];
  events: SimEvent[];
  methodology: string[];
  limitations: string[];
  scenario_current_version: number | null;
  is_stale: boolean;
}

export interface TemplateBrief {
  key: string;
  name: string;
  english_name: string;
  summary: string;
  title: string;
  duration: number;
  step_label: string;
  variables: string[];
  decisions: string[];
  relationship_count: number;
  threshold_count: number;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface Comparison {
  runs: { id: string; label: string; scenario_id: string; scenario_title: string; scenario_version: number; created_at: string; step_label: string }[];
  compatible: boolean;
  same_starting_conditions: boolean;
  differences: { category: string; run: number | null; message: string }[];
  initial_conditions: { key: string; name: string; unit: string; values: number[]; differs: boolean }[];
  settings: { field: string; values: (string | number)[]; differs: boolean }[];
  decisions: { key: string; name: string; active: boolean[]; differs: boolean }[];
  outcomes: {
    key: string; name: string; unit: string; is_outcome: boolean; finals: number[];
    delta_vs_first: number[]; pct_vs_first: (number | null)[]; differs: boolean; series: number[][];
  }[];
  thresholds: { key: string; label: string; severity: string; violated: (boolean | null)[]; steps_violated: (number | null)[]; first_step: (number | null)[] }[];
  consequence_paths: { key: string; label: string; total_effect: number; share: number }[][];
  steps: number[];
}

export interface ActivityItem {
  id: string;
  action: string;
  summary: string;
  created_at: string;
  scenario_id: string | null;
  run_id: string | null;
}
