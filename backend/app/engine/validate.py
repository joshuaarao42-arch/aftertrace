"""Semantic validation of scenario definitions.

Structural validation (types, ranges, key formats) is done by Pydantic. This module
checks everything that requires looking at the definition as a whole: references,
duplicate keys, bounds consistency and dependency cycles.

Issues with level "error" block saving and simulation. "warning" issues are shown
to the user but do not block anything.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Literal

from app.schemas.definition import ScenarioDefinition


@dataclass
class Issue:
    level: Literal["error", "warning"]
    code: str
    message: str
    path: str = ""
    refs: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


def find_instant_cycle(defn: ScenarioDefinition) -> list[str] | None:
    """Return one cycle (list of variable keys) among delay-0 relationships, if any.

    Relationships with delay >= 1 read values from earlier steps, so feedback loops
    through them are well defined and are not treated as cycles.
    """
    graph: dict[str, list[str]] = {v.key: [] for v in defn.variables}
    for r in defn.relationships:
        if r.delay == 0 and r.source in graph and r.target in graph and r.source != r.target:
            graph[r.source].append(r.target)

    WHITE, GREY, BLACK = 0, 1, 2
    color = {k: WHITE for k in graph}
    stack: list[str] = []

    def visit(node: str) -> list[str] | None:
        color[node] = GREY
        stack.append(node)
        for nxt in graph[node]:
            if color[nxt] == GREY:
                return stack[stack.index(nxt):] + [nxt]
            if color[nxt] == WHITE:
                found = visit(nxt)
                if found:
                    return found
        stack.pop()
        color[node] = BLACK
        return None

    for k in graph:
        if color[k] == WHITE:
            found = visit(k)
            if found:
                return found
    return None


def validate_definition(defn: ScenarioDefinition) -> list[Issue]:
    issues: list[Issue] = []
    err = lambda code, msg, path="", refs=None: issues.append(Issue("error", code, msg, path, refs or []))  # noqa: E731
    warn = lambda code, msg, path="", refs=None: issues.append(Issue("warning", code, msg, path, refs or []))  # noqa: E731

    duration = defn.settings.duration
    var_by_key = {}
    names = {v.key: v.name for v in defn.variables}

    if not defn.variables:
        err("no_variables", "Add at least one variable before simulating.", "variables")

    # --- variables -------------------------------------------------------------
    for i, v in enumerate(defn.variables):
        p = f"variables[{i}]"
        if v.key in var_by_key:
            err("duplicate_key", f"Variable key '{v.key}' is used more than once.", p, [v.key])
        var_by_key[v.key] = v
        if v.min_value is not None and v.max_value is not None and v.min_value > v.max_value:
            err("bounds_order", f"'{v.name}': minimum ({v.min_value:g}) is greater than maximum ({v.max_value:g}).", p, [v.key])
        if v.min_value is not None and v.initial_value < v.min_value:
            err("initial_out_of_bounds", f"'{v.name}': initial value {v.initial_value:g} is below the minimum {v.min_value:g}.", p, [v.key])
        if v.max_value is not None and v.initial_value > v.max_value:
            err("initial_out_of_bounds", f"'{v.name}': initial value {v.initial_value:g} is above the maximum {v.max_value:g}.", p, [v.key])
        lo, hi = v.estimate_low, v.estimate_high
        if (lo is None) != (hi is None):
            err("estimate_incomplete", f"'{v.name}': provide both a low and a high estimate, or neither.", p, [v.key])
        elif lo is not None and hi is not None:
            if not (lo <= v.initial_value <= hi):
                err("estimate_range", f"'{v.name}': the estimate range {lo:g}–{hi:g} must contain the initial value {v.initial_value:g}.", p, [v.key])
            for bound_name, b in (("low", lo), ("high", hi)):
                if v.min_value is not None and b < v.min_value or v.max_value is not None and b > v.max_value:
                    err("estimate_out_of_bounds", f"'{v.name}': the {bound_name} estimate {b:g} is outside the variable's min/max constraints.", p, [v.key])
        if v.kind == "flow" and v.per_step_change != 0:
            warn("flow_drift_ignored", f"'{v.name}' is a flow (recalculated every step), so its per-step change is ignored. Use a stock to accumulate.", p, [v.key])

    # --- relationships -----------------------------------------------------------
    rel_keys: set[str] = set()
    seen_pairs: set[tuple] = set()
    connected: set[str] = set()
    for i, r in enumerate(defn.relationships):
        p = f"relationships[{i}]"
        if r.key in rel_keys:
            err("duplicate_key", f"Relationship key '{r.key}' is used more than once.", p, [r.key])
        rel_keys.add(r.key)
        missing = [k for k in (r.source, r.target) if k not in var_by_key]
        for k in missing:
            err("missing_variable", f"Relationship '{r.key}' refers to a variable '{k}' that does not exist.", p, [r.key, k])
        if r.source == r.target:
            err("self_reference", f"'{names.get(r.source, r.source)}' cannot influence itself. Use the variable's per-step change for steady growth or decline.", p, [r.key])
        if r.condition:
            for ck in (r.condition.variable, r.condition.compare_variable):
                if ck is not None and ck not in var_by_key:
                    err("missing_variable", f"The condition on relationship '{r.key}' refers to a variable '{ck}' that does not exist.", p, [r.key, ck])
            if r.condition.compare_variable == r.condition.variable:
                warn("condition_trivial", f"The condition on relationship '{r.key}' compares a variable with itself.", p, [r.key])
        lo, hi = r.strength_low, r.strength_high
        if (lo is None) != (hi is None):
            err("estimate_incomplete", f"Relationship '{r.key}': provide both a low and a high strength estimate, or neither.", p, [r.key])
        elif lo is not None and hi is not None and not (lo <= r.strength <= hi):
            err("estimate_range", f"Relationship '{r.key}': the strength range {lo:g}–{hi:g} must contain the strength {r.strength:g}.", p, [r.key])
        if r.strength == 0:
            warn("zero_strength", f"Relationship '{r.key}' has strength 0 and will have no effect.", p, [r.key])
        if r.delay >= duration:
            warn("delay_exceeds_duration", f"Relationship '{r.key}' has a delay of {r.delay} steps, which is not shorter than the simulation duration.", p, [r.key])
        sig = (r.source, r.target, r.mode, r.delay, r.condition.model_dump_json() if r.condition else None)
        if sig in seen_pairs and not missing:
            warn("duplicate_relationship", f"There is more than one identical relationship from '{names.get(r.source)}' to '{names.get(r.target)}'. Their effects add up.", p, [r.key])
        seen_pairs.add(sig)
        connected.update((r.source, r.target))

    if not missing_any(issues):
        cycle = find_instant_cycle(defn)
        if cycle:
            path_names = " → ".join(names.get(k, k) for k in cycle)
            err(
                "cycle",
                f"Circular dependency within a single step: {path_names}. Give at least one relationship in this loop a delay of 1 or more steps so the feedback is evaluated over time.",
                "relationships",
                cycle,
            )

    # --- decisions ------------------------------------------------------------------
    dec_keys: set[str] = set()
    for i, d in enumerate(defn.decisions):
        p = f"decisions[{i}]"
        if d.key in dec_keys:
            err("duplicate_key", f"Decision key '{d.key}' is used more than once.", p, [d.key])
        dec_keys.add(d.key)
        if not d.effects:
            warn("decision_no_effects", f"Decision '{d.name}' has no effects and will not change anything.", p, [d.key])
        for j, e in enumerate(d.effects):
            ep = f"{p}.effects[{j}]"
            if e.variable not in var_by_key:
                err("missing_variable", f"Decision '{d.name}' affects a variable '{e.variable}' that does not exist.", ep, [d.key, e.variable])
            else:
                connected.add(e.variable)
            if e.end_step is not None and e.end_step < e.start_step:
                err("step_order", f"Decision '{d.name}': the end step ({e.end_step}) is before the start step ({e.start_step}).", ep, [d.key])
            if e.start_step > duration:
                warn("effect_after_end", f"Decision '{d.name}' starts at step {e.start_step}, after the simulation ends (step {duration}).", ep, [d.key])

    # --- thresholds -------------------------------------------------------------------
    th_keys: set[str] = set()
    for i, t in enumerate(defn.thresholds):
        p = f"thresholds[{i}]"
        if t.key in th_keys:
            err("duplicate_key", f"Threshold key '{t.key}' is used more than once.", p, [t.key])
        th_keys.add(t.key)
        if t.variable not in var_by_key:
            err("missing_variable", f"Threshold '{t.label or t.key}' refers to a variable '{t.variable}' that does not exist.", p, [t.key, t.variable])

    # --- overall warnings ---------------------------------------------------------------
    if defn.variables and not any(v.is_outcome for v in defn.variables):
        warn("no_outcomes", "No variable is marked as an outcome. Mark the results you care about so they are highlighted.", "variables")
    if len(defn.variables) > 1:
        for i, v in enumerate(defn.variables):
            if v.key not in connected:
                warn("unconnected", f"'{v.name}' is not connected to any relationship or decision.", f"variables[{i}]", [v.key])

    return issues


def missing_any(issues: list[Issue]) -> bool:
    return any(i.code in ("missing_variable", "duplicate_key") for i in issues)


def has_errors(issues: list[Issue]) -> bool:
    return any(i.level == "error" for i in issues)
