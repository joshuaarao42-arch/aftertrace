"""AFTERTRACE deterministic consequence simulation engine.

Calculation model (also returned to users via ``METHODOLOGY``):

* Time advances in discrete steps t = 1..T. Step 0 holds the initial conditions.
* Variables are evaluated in topological order of the *same-step* (delay 0)
  relationships, so an influence propagates within the step it happens in.
  Relationships with a delay of d >= 1 read the source value from step t-d, which
  makes feedback loops through them well defined.
* For each variable at step t:

      base   = value[t-1] + per_step_change     (stock: accumulates)
      base   = initial_value                    (flow:  recalculated each step)

      effect(r) = sign(r) * strength(r) * term(r)
          term = source[t-d]                    (mode "level")
          term = source[t-d] - source[t-d-1]    (mode "change")

      value  = base + sum(active relationship effects) + sum(active "add" decisions)
      value  = value * product(active "multiply" decisions)
      value  = active "set" decision value, if any (last one wins)
      value  = clamp(value, min_value, max_value)

* A relationship with a condition only applies at step t if the condition held at
  the end of step t-1 (comparing a variable with a constant or with another variable).
* Decision effects are active at steps start_step, start_step+every, ... up to
  end_step (or the end of the simulation).
* No randomness is used anywhere: identical inputs always give identical outputs.

Uncertainty is handled as a *range analysis*, not as probability: if the user gives
low/high estimates for initial values or relationship strengths, the model is run
again with every estimate at its low bound and again at its high bound. The band
reported for each step is the min/max of those runs and the base run.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.schemas.definition import RelationshipDef, ScenarioDefinition, VariableDef

ENGINE_VERSION = "1.0.0"
MAX_EVENTS = 600

METHODOLOGY = [
    "Time advances in discrete steps. Step 0 holds the initial conditions you entered.",
    "Stock variables accumulate: each step starts from the previous value plus the variable's per-step change. Flow variables are recalculated every step from their baseline (initial) value.",
    "Each relationship adds sign × strength × source value (\"level\" mode) or sign × strength × the source's change since the previous step (\"change\" mode) to its target.",
    "Same-step relationships (delay 0) are evaluated in dependency order, so effects propagate within a step. Relationships with a delay of d steps read the source value from d steps earlier, which allows feedback loops.",
    "Conditional relationships only apply when their condition was true at the end of the previous step.",
    "Active decisions then add to, multiply, or set their target variables on the steps they are scheduled for.",
    "Finally each value is held within its minimum and maximum constraints. Every time a constraint is applied it is recorded as an event.",
    "Thresholds are checked at every step; crossing into and recovering from a threshold are recorded as events.",
    "Results are deterministic: the same inputs always produce the same outputs. Nothing is randomly generated.",
    "Low/high estimates are explored by re-running the model with all estimates at their low bounds and at their high bounds. The resulting band is an assumption range, not a probability or confidence interval.",
]

LIMITATIONS = [
    "This is a hypothetical, rule-based model. Results follow only from the variables, relationships and decisions you configured; they are not predictions of what will happen.",
    "Relationships are linear within each condition. Real systems may respond non-linearly, saturate, or depend on factors not included in the model.",
    "Assumption ranges show the outcome when all estimates are at their bounds together. They do not express likelihood, and real outcomes can fall outside them.",
    "Values are evaluated once per step; anything that happens faster than one step is approximated.",
]

_OPS = {
    "gt": (lambda a, b: a > b, ">"),
    "gte": (lambda a, b: a >= b, "≥"),
    "lt": (lambda a, b: a < b, "<"),
    "lte": (lambda a, b: a <= b, "≤"),
}


def op_symbol(op: str) -> str:
    return _OPS[op][1]


def topo_order(defn: ScenarioDefinition) -> list[str]:
    """Kahn's algorithm over delay-0 relationships, stable w.r.t. declaration order."""
    keys = [v.key for v in defn.variables]
    indeg = {k: 0 for k in keys}
    out: dict[str, list[str]] = {k: [] for k in keys}
    for r in defn.relationships:
        if r.delay == 0 and r.source != r.target and r.source in indeg and r.target in indeg:
            out[r.source].append(r.target)
            indeg[r.target] += 1
    ready = [k for k in keys if indeg[k] == 0]
    order: list[str] = []
    position = {k: i for i, k in enumerate(keys)}
    while ready:
        ready.sort(key=position.__getitem__)
        k = ready.pop(0)
        order.append(k)
        for t in out[k]:
            indeg[t] -= 1
            if indeg[t] == 0:
                ready.append(t)
    if len(order) != len(keys):
        raise ValueError("Definition contains a same-step dependency cycle; validate before simulating.")
    return order


def _clean(x: float) -> float:
    """Round away floating-point noise so results are stable and readable."""
    r = round(x, 9)
    return 0.0 if r == 0 else r


@dataclass
class _Trace:
    values: dict[str, list[float]]
    # contributions[var][t] -> {source_label: amount}
    contributions: dict[str, list[dict[str, float]]]
    events: list[dict[str, Any]] = field(default_factory=list)
    rel_totals: dict[str, float] = field(default_factory=dict)
    rel_active_steps: dict[str, int] = field(default_factory=dict)
    clamp_counts: dict[str, dict[str, int]] = field(default_factory=dict)


def _effect_active(e, t: int, duration: int) -> bool:
    end = e.end_step if e.end_step is not None else duration
    return e.start_step <= t <= end and (t - e.start_step) % e.every == 0


def _run(
    defn: ScenarioDefinition,
    *,
    apply_decisions: bool = True,
    initial_override: dict[str, float] | None = None,
    strength_override: dict[str, float] | None = None,
    record_events: bool = True,
) -> _Trace:
    T = defn.settings.duration
    sig_pct = defn.settings.significance_pct / 100.0
    vars_by_key: dict[str, VariableDef] = {v.key: v for v in defn.variables}
    order = topo_order(defn)

    incoming: dict[str, list[RelationshipDef]] = {k: [] for k in vars_by_key}
    for r in defn.relationships:
        incoming[r.target].append(r)
    strengths = {r.key: (strength_override or {}).get(r.key, r.strength) for r in defn.relationships}

    decisions = [d for d in defn.decisions if d.active] if apply_decisions else []
    effects_by_var: dict[str, list[tuple[Any, Any]]] = {k: [] for k in vars_by_key}
    for d in decisions:
        for e in d.effects:
            effects_by_var[e.variable].append((d, e))

    init = {k: (initial_override or {}).get(k, v.initial_value) for k, v in vars_by_key.items()}
    values: dict[str, list[float]] = {k: [init[k]] + [0.0] * T for k in vars_by_key}
    contributions: dict[str, list[dict[str, float]]] = {k: [dict() for _ in range(T + 1)] for k in vars_by_key}
    trace = _Trace(values=values, contributions=contributions)
    trace.rel_totals = {r.key: 0.0 for r in defn.relationships}
    trace.rel_active_steps = {r.key: 0 for r in defn.relationships}
    trace.clamp_counts = {k: {"min": 0, "max": 0} for k in vars_by_key}
    events = trace.events
    step_label = defn.settings.step_label

    def add_event(**ev):
        if record_events and len(events) < MAX_EVENTS:
            events.append(ev)

    # Decision points
    if record_events:
        for d in decisions:
            for e in d.effects:
                if e.start_step <= T:
                    v = vars_by_key[e.variable]
                    verb = {"add": f"adds {e.value:g}{(' ' + v.unit) if v.unit else ''} to", "multiply": f"multiplies", "set": f"sets"}[e.operation]
                    tail = {"add": f" '{v.name}'", "multiply": f" '{v.name}' by {e.value:g}", "set": f" '{v.name}' to {e.value:g}"}[e.operation]
                    sched = ""
                    if e.every > 1:
                        sched = f", repeating every {e.every} {step_label}s"
                    elif e.end_step is None or e.end_step > e.start_step:
                        sched = f", each {step_label} through {step_label} {min(e.end_step or T, T)}"
                    add_event(step=e.start_step, type="decision", severity="info", variable=e.variable, ref=d.key,
                              message=f"Decision '{d.name}' {verb}{tail}{sched}.")

    for t in range(1, T + 1):
        for k in order:
            v = vars_by_key[k]
            contrib = contributions[k][t]
            if v.kind == "stock":
                base = values[k][t - 1] + v.per_step_change
                if v.per_step_change:
                    contrib["base:per_step_change"] = v.per_step_change
            else:
                base = v.initial_value if not initial_override or k not in initial_override else initial_override[k]
            total = base

            for r in incoming[k]:
                if r.condition is not None:
                    c = r.condition
                    rhs = values[c.compare_variable][t - 1] if c.compare_variable else c.value
                    if not _OPS[c.operator][0](values[c.variable][t - 1], rhs):
                        continue
                src = values[r.source]
                idx = t - r.delay
                if r.mode == "level":
                    term = src[max(idx, 0)]
                else:
                    term = src[idx] - src[idx - 1] if idx >= 1 else 0.0
                sign = 1.0 if r.polarity == "positive" else -1.0
                eff = sign * strengths[r.key] * term
                trace.rel_active_steps[r.key] += 1
                if eff != 0:
                    contrib[f"rel:{r.key}"] = contrib.get(f"rel:{r.key}", 0.0) + eff
                    trace.rel_totals[r.key] += eff
                total += eff

            muls, sets = [], []
            for d, e in effects_by_var[k]:
                if not _effect_active(e, t, T):
                    continue
                if e.operation == "add":
                    total += e.value
                    contrib[f"dec:{d.key}"] = contrib.get(f"dec:{d.key}", 0.0) + e.value
                elif e.operation == "multiply":
                    muls.append((d, e))
                else:
                    sets.append((d, e))
            for d, e in muls:
                before = total
                total *= e.value
                contrib[f"dec:{d.key}"] = contrib.get(f"dec:{d.key}", 0.0) + (total - before)
            for d, e in sets:
                before = total
                total = e.value
                contrib[f"dec:{d.key}"] = contrib.get(f"dec:{d.key}", 0.0) + (total - before)

            if v.min_value is not None and total < v.min_value:
                contrib["constraint:min"] = v.min_value - total
                trace.clamp_counts[k]["min"] += 1
                if trace.clamp_counts[k]["min"] == 1:
                    add_event(step=t, type="constraint", severity="warning", variable=k, ref="min",
                              message=f"'{v.name}' reached its minimum of {v.min_value:g}; the calculated value {total:.4g} was held at the limit.")
                total = v.min_value
            elif v.max_value is not None and total > v.max_value:
                contrib["constraint:max"] = v.max_value - total
                trace.clamp_counts[k]["max"] += 1
                if trace.clamp_counts[k]["max"] == 1:
                    add_event(step=t, type="constraint", severity="warning", variable=k, ref="max",
                              message=f"'{v.name}' reached its maximum of {v.max_value:g}; the calculated value {total:.4g} was held at the limit.")
                total = v.max_value

            values[k][t] = _clean(total)
            for key in list(contrib):
                contrib[key] = _clean(contrib[key])
                if contrib[key] == 0:
                    del contrib[key]

    # Thresholds
    for th in defn.thresholds:
        fn, sym = _OPS[th.operator]
        v = vars_by_key[th.variable]
        inside = False
        for t in range(0, T + 1):
            now = fn(values[th.variable][t], th.value)
            if now and not inside:
                add_event(step=t, type="threshold", severity=th.severity, variable=th.variable, ref=th.key,
                          message=f"{th.label or 'Threshold'}: '{v.name}' is {values[th.variable][t]:.4g} ({sym} {th.value:g}).")
            elif inside and not now:
                add_event(step=t, type="threshold_recovered", severity="info", variable=th.variable, ref=th.key,
                          message=f"{th.label or 'Threshold'}: '{v.name}' returned to {values[th.variable][t]:.4g}, no longer {sym} {th.value:g}.")
            inside = now

    # Significant changes (at most 3 recorded per variable to keep the log readable)
    if record_events:
        for k, v in vars_by_key.items():
            count = 0
            first_t = 2 if v.kind == "flow" else 1
            for t in range(first_t, T + 1):
                prev, cur = values[k][t - 1], values[k][t]
                ref = (v.max_value - v.min_value) if v.min_value is not None and v.max_value is not None and v.max_value > v.min_value else abs(prev)
                if ref == 0:
                    continue
                if abs(cur - prev) >= sig_pct * ref:
                    pct = (cur - prev) / ref * 100
                    basis = "of its range" if ref != abs(prev) or (v.min_value is not None and v.max_value is not None) else ""
                    add_event(step=t, type="change", severity="positive" if cur > prev else "negative", variable=k, ref="",
                              message=f"'{v.name}' changed sharply from {prev:.4g} to {cur:.4g} ({pct:+.1f}%{(' ' + basis) if basis else ''}).")
                    count += 1
                    if count >= 3:
                        break

    events.sort(key=lambda e: (e["step"], {"decision": 0, "constraint": 1, "threshold": 2, "threshold_recovered": 3, "change": 4}[e["type"]]))
    return trace


def _source_label(defn: ScenarioDefinition, src: str) -> str:
    kind, _, key = src.partition(":")
    if kind == "rel":
        r = next(r for r in defn.relationships if r.key == key)
        names = {v.key: v.name for v in defn.variables}
        return f"{names[r.source]} → {names[r.target]}"
    if kind == "dec":
        return f"Decision: {next(d.name for d in defn.decisions if d.key == key)}"
    if src == "base:per_step_change":
        return "Per-step change"
    if src == "constraint:min":
        return "Minimum constraint"
    if src == "constraint:max":
        return "Maximum constraint"
    return src


def _fmt(x: float, unit: str = "") -> str:
    s = f"{x:,.2f}".rstrip("0").rstrip(".") if abs(x) < 1e6 else f"{x:,.0f}"
    if s == "-0":
        s = "0"
    return f"{s} {unit}".strip()


def _explain(defn: ScenarioDefinition, trace: _Trace, baseline: _Trace | None, k: str) -> dict:
    v = next(x for x in defn.variables if x.key == k)
    T = defn.settings.duration
    vals = trace.values[k]
    initial, final = vals[0], vals[T]
    rels = {r.key: r for r in defn.relationships}

    if v.kind == "stock":
        totals: dict[str, float] = {}
        for t in range(1, T + 1):
            for src, amt in trace.contributions[k][t].items():
                totals[src] = totals.get(src, 0.0) + amt
        basis = "cumulative over all steps"
    else:
        totals = dict(trace.contributions[k][T])
        basis = f"in the final {defn.settings.step_label}"
    totals = {s: _clean(a) for s, a in totals.items() if _clean(a) != 0}
    ranked = sorted(totals.items(), key=lambda kv: (-abs(kv[1]), kv[0]))

    drivers = []
    for src, amt in ranked:
        item = {"source": src, "label": _source_label(defn, src), "amount": amt}
        if src.startswith("rel:"):
            r = rels[src[4:]]
            item["description"] = r.description
            item["polarity"] = r.polarity
        drivers.append(item)

    delta = _clean(final - initial)
    sl = defn.settings.step_label
    if v.kind == "stock":
        if delta == 0:
            head = f"{v.name} ended where it started, at {_fmt(final, v.unit)}."
        else:
            head = f"{v.name} {'rose' if delta > 0 else 'fell'} from {_fmt(initial, v.unit)} to {_fmt(final, v.unit)} ({'+' if delta > 0 else ''}{_fmt(delta)}) over {T} {sl}s."
    else:
        head = f"{v.name} is {_fmt(final, v.unit)} in {sl} {T} (baseline {_fmt(v.initial_value, v.unit)} per {sl})."

    parts = [head]
    if ranked:
        bits = []
        for d in drivers[:3]:
            s = f"{d['label']} ({'+' if d['amount'] > 0 else ''}{_fmt(d['amount'])})"
            bits.append(s)
        parts.append(f"Largest influences ({basis}): " + "; ".join(bits) + ".")
        top = drivers[0]
        if top.get("description"):
            parts.append(f"Configured relationship: {top['description'].rstrip('.')}.")
    elif v.kind == "stock" and delta == 0:
        parts.append("No relationship or decision changed it during the simulation.")

    decision_impact = None
    if baseline is not None:
        bfinal = baseline.values[k][T]
        decision_impact = _clean(final - bfinal)
        if decision_impact != 0:
            parts.append(
                f"Compared with applying no decisions ({_fmt(bfinal, v.unit)}), the final value is {_fmt(abs(decision_impact), v.unit)} {'higher' if decision_impact > 0 else 'lower'}."
            )
        elif any(d.active for d in defn.decisions):
            parts.append("The selected decisions did not change this variable's final value.")

    cc = trace.clamp_counts[k]
    if cc["max"]:
        parts.append(f"It was held at its maximum of {_fmt(v.max_value)} on {cc['max']} {sl}{'s' if cc['max'] != 1 else ''}, so the configured effects were larger than the constraint allows.")
    if cc["min"]:
        parts.append(f"It was held at its minimum of {_fmt(v.min_value)} on {cc['min']} {sl}{'s' if cc['min'] != 1 else ''}.")

    return {
        "variable": k,
        "text": " ".join(parts),
        "initial": initial,
        "final": final,
        "change": delta,
        "drivers": drivers,
        "decision_impact": decision_impact,
        "clamped": cc,
    }


def _threshold_summary(defn: ScenarioDefinition, trace: _Trace) -> list[dict]:
    out = []
    T = defn.settings.duration
    for th in defn.thresholds:
        fn, sym = _OPS[th.operator]
        vals = trace.values[th.variable]
        steps = [t for t in range(T + 1) if fn(vals[t], th.value)]
        worst = None
        if steps:
            pick = max if th.operator in ("gt", "gte") else min
            worst = pick(vals[t] for t in steps)
        out.append({
            "key": th.key,
            "variable": th.variable,
            "label": th.label or f"{th.variable} {sym} {th.value:g}",
            "operator": th.operator,
            "value": th.value,
            "severity": th.severity,
            "violated": bool(steps),
            "first_step": steps[0] if steps else None,
            "steps_violated": len(steps),
            "worst_value": worst,
            "final_violated": fn(vals[T], th.value),
        })
    return out


def has_uncertainty(defn: ScenarioDefinition) -> bool:
    return any(v.estimate_low is not None for v in defn.variables) or any(
        r.strength_low is not None for r in defn.relationships
    )


def simulate(defn: ScenarioDefinition) -> dict:
    """Run the full simulation and return a JSON-serialisable result."""
    T = defn.settings.duration
    main = _run(defn)
    any_active = any(d.active and d.effects for d in defn.decisions)
    baseline = _run(defn, apply_decisions=False, record_events=False) if any_active else None

    ranges = None
    if has_uncertainty(defn):
        low = _run(
            defn,
            initial_override={v.key: v.estimate_low for v in defn.variables if v.estimate_low is not None},
            strength_override={r.key: r.strength_low for r in defn.relationships if r.strength_low is not None},
            record_events=False,
        )
        high = _run(
            defn,
            initial_override={v.key: v.estimate_high for v in defn.variables if v.estimate_high is not None},
            strength_override={r.key: r.strength_high for r in defn.relationships if r.strength_high is not None},
            record_events=False,
        )
        ranges = {}
        for v in defn.variables:
            k = v.key
            series = (main.values[k], low.values[k], high.values[k])
            ranges[k] = {
                "low": [min(s[t] for s in series) for t in range(T + 1)],
                "high": [max(s[t] for s in series) for t in range(T + 1)],
                "at_low_estimates": low.values[k][T],
                "at_high_estimates": high.values[k][T],
            }

    variables_out = {}
    for v in defn.variables:
        k = v.key
        variables_out[k] = {
            "key": k,
            "name": v.name,
            "unit": v.unit,
            "kind": v.kind,
            "is_outcome": v.is_outcome,
            "values": main.values[k],
            "baseline": baseline.values[k] if baseline else None,
            "range": ranges[k] if ranges else None,
            "contributions": main.contributions[k],
            "explanation": _explain(defn, main, baseline, k),
        }

    rel_out = {}
    total_abs = sum(abs(x) for x in main.rel_totals.values()) or 1.0
    for r in defn.relationships:
        rel_out[r.key] = {
            "key": r.key,
            "total_effect": _clean(main.rel_totals[r.key]),
            "share": round(abs(main.rel_totals[r.key]) / total_abs, 6),
            "active_steps": main.rel_active_steps[r.key],
        }

    thresholds = _threshold_summary(defn, main)
    outcomes = [v.key for v in defn.variables if v.is_outcome]
    summary = {
        "duration": T,
        "step_label": defn.settings.step_label,
        "outcomes": [
            {
                "key": k,
                "name": variables_out[k]["name"],
                "unit": variables_out[k]["unit"],
                "initial": variables_out[k]["values"][0],
                "final": variables_out[k]["values"][T],
                "change": _clean(variables_out[k]["values"][T] - variables_out[k]["values"][0]),
                "decision_impact": variables_out[k]["explanation"]["decision_impact"],
            }
            for k in outcomes
        ],
        "active_decisions": [d.key for d in defn.decisions if d.active],
        "threshold_violations": sum(1 for th in thresholds if th.get("violated")),
        "critical_violations": sum(1 for th in thresholds if th.get("violated") and th["severity"] == "critical"),
        "event_count": len(main.events),
        "has_uncertainty": ranges is not None,
        "has_baseline": baseline is not None,
    }

    return {
        "engine_version": ENGINE_VERSION,
        "steps": list(range(T + 1)),
        "variables": variables_out,
        "relationships": rel_out,
        "events": main.events,
        "thresholds": thresholds,
        "summary": summary,
        "methodology": METHODOLOGY,
        "limitations": LIMITATIONS,
    }
