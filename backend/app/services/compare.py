"""Side-by-side comparison of simulation runs.

Comparisons are computed from the frozen definitions and stored results of each run.
Before comparing outcomes the definitions are diffed so differing assumptions are
reported explicitly instead of silently compared.
"""

from __future__ import annotations

from app.models import SimulationRun

_VAR_FIELDS = ["initial_value", "min_value", "max_value", "per_step_change", "kind", "estimate_low", "estimate_high"]
_REL_FIELDS = ["source", "target", "polarity", "strength", "mode", "delay", "condition", "strength_low", "strength_high"]


def _index(items, key="key"):
    return {i[key]: i for i in items}


def compare_runs(runs: list[SimulationRun]) -> dict:
    base = runs[0]
    defs = [r.definition for r in runs]
    labels = [r.label or f"Run {i + 1}" for i, r in enumerate(runs)]

    differences: list[dict] = []  # assumptions/parameters that differ between runs
    var_sets = [set(_index(d["variables"])) for d in defs]
    common_vars = set.intersection(*var_sets)
    for i, s in enumerate(var_sets[1:], start=1):
        extra, missing = s - var_sets[0], var_sets[0] - s
        if extra:
            differences.append({"category": "variables", "run": i, "message": f"'{labels[i]}' has variables not in '{labels[0]}': {', '.join(sorted(extra))}."})
        if missing:
            differences.append({"category": "variables", "run": i, "message": f"'{labels[i]}' is missing variables from '{labels[0]}': {', '.join(sorted(missing))}."})

    initial_conditions = []
    same_start = True
    for k in [v["key"] for v in defs[0]["variables"] if v["key"] in common_vars]:
        row = [_index(d["variables"])[k] for d in defs]
        vals = [r["initial_value"] for r in row]
        changed_fields = [f for f in _VAR_FIELDS if len({repr(r.get(f)) for r in row}) > 1]
        if "initial_value" in changed_fields:
            same_start = False
        for f in changed_fields:
            if f != "initial_value":
                differences.append({"category": "constraints", "run": None,
                                    "message": f"'{row[0]['name']}' has a different {f.replace('_', ' ')} across runs: " + ", ".join(repr(r.get(f)) for r in row) + "."})
        initial_conditions.append({"key": k, "name": row[0]["name"], "unit": row[0].get("unit", ""), "values": vals, "differs": "initial_value" in changed_fields})

    rel_sets = [_index(d["relationships"]) for d in defs]
    all_rel_keys = sorted(set().union(*rel_sets))
    for k in all_rel_keys:
        present = [k in rs for rs in rel_sets]
        if not all(present):
            have = [labels[i] for i, p in enumerate(present) if p]
            differences.append({"category": "relationships", "run": None, "message": f"Relationship '{k}' only exists in: {', '.join(have)}."})
            continue
        rows = [rs[k] for rs in rel_sets]
        changed = [f for f in _REL_FIELDS if len({repr(r.get(f)) for r in rows}) > 1]
        if changed:
            differences.append({"category": "relationships", "run": None, "message": f"Relationship '{k}' differs in {', '.join(changed)}."})

    settings_rows = []
    for f in ("duration", "step_label"):
        vals = [d["settings"][f] for d in defs]
        settings_rows.append({"field": f, "values": vals, "differs": len(set(vals)) > 1})
        if len(set(vals)) > 1:
            differences.append({"category": "settings", "run": None, "message": f"Simulation {f.replace('_', ' ')} differs: {', '.join(map(str, vals))}."})

    decisions = []
    dec_index = [_index(d["decisions"]) for d in defs]
    for k in sorted(set().union(*dec_index)):
        name = next(di[k]["name"] for di in dec_index if k in di)
        states = [bool(di.get(k, {}).get("active")) for di in dec_index]
        decisions.append({"key": k, "name": name, "active": states, "differs": len(set(states)) > 1})
        effects = [repr(di[k]["effects"]) for di in dec_index if k in di]
        if len(set(effects)) > 1:
            differences.append({"category": "decisions", "run": None, "message": f"Decision '{name}' has different effects across runs."})

    results = [{r.variable_key: r for r in run.results} for run in runs]
    outcomes = []
    outcome_keys = {v["key"] for d in defs for v in d["variables"] if v.get("is_outcome")}
    for k in [v["key"] for v in defs[0]["variables"] if v["key"] in common_vars]:
        rows = [res[k] for res in results]
        finals = [r.final_value for r in rows]
        meta = _index(defs[0]["variables"])[k]
        deltas = [round(f - finals[0], 9) for f in finals]
        pct = [(round((f - finals[0]) / abs(finals[0]) * 100, 4) if finals[0] != 0 else None) for f in finals]
        outcomes.append({
            "key": k, "name": meta["name"], "unit": meta.get("unit", ""), "is_outcome": k in outcome_keys,
            "finals": finals, "delta_vs_first": deltas, "pct_vs_first": pct,
            "differs": len({round(f, 9) for f in finals}) > 1,
            "series": [r.values for r in rows],
        })

    thresholds = []
    th_maps = [{t["key"]: t for t in run.thresholds} for run in runs]
    for k in sorted(set().union(*th_maps)):
        first = next(m[k] for m in th_maps if k in m)
        thresholds.append({
            "key": k, "label": first["label"], "severity": first["severity"],
            "violated": [m[k]["violated"] if k in m else None for m in th_maps],
            "steps_violated": [m[k]["steps_violated"] if k in m else None for m in th_maps],
            "first_step": [m[k]["first_step"] if k in m else None for m in th_maps],
        })

    paths = []
    for run, d in zip(runs, defs):
        names = {v["key"]: v["name"] for v in d["variables"]}
        rels = {r["key"]: r for r in d["relationships"]}
        top = sorted(run.relationship_effects.values(), key=lambda x: -abs(x["total_effect"]))[:5]
        paths.append([
            {"key": t["key"], "label": f"{names[rels[t['key']]['source']]} → {names[rels[t['key']]['target']]}",
             "total_effect": t["total_effect"], "share": t["share"]}
            for t in top if t["key"] in rels and t["total_effect"] != 0
        ])

    compatible = len({d["settings"]["duration"] for d in defs}) == 1 and all(s == var_sets[0] for s in var_sets)
    return {
        "runs": [
            {"id": str(r.id), "label": labels[i], "scenario_id": str(r.scenario_id), "scenario_title": r.definition["title"],
             "scenario_version": r.scenario_version, "created_at": r.created_at.isoformat(), "step_label": r.definition["settings"]["step_label"]}
            for i, r in enumerate(runs)
        ],
        "compatible": compatible,
        "same_starting_conditions": same_start,
        "differences": differences,
        "initial_conditions": initial_conditions,
        "settings": settings_rows,
        "decisions": decisions,
        "outcomes": outcomes,
        "thresholds": thresholds,
        "consequence_paths": paths,
        "steps": list(range(max(d["settings"]["duration"] for d in defs) + 1)),
    }
