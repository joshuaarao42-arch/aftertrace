"""Executing simulations and assembling stored runs."""

from __future__ import annotations

import time

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.engine.simulate import ENGINE_VERSION, LIMITATIONS, METHODOLOGY, simulate
from app.engine.validate import has_errors, validate_definition
from app.models import Scenario, SimulationEvent, SimulationResult, SimulationRun, User
from app.schemas.definition import ScenarioDefinition
from app.services.scenarios import definition_of


def execute_run(db: Session, user: User, scn: Scenario, label: str = "") -> SimulationRun:
    defn_dict = definition_of(scn)
    defn = ScenarioDefinition.model_validate(defn_dict)
    issues = validate_definition(defn)
    if has_errors(issues):
        raise HTTPException(
            422,
            {"message": "This scenario cannot be simulated until its validation errors are fixed.",
             "issues": [i.to_dict() for i in issues]},
        )
    started = time.perf_counter()
    result = simulate(defn)
    elapsed = round((time.perf_counter() - started) * 1000, 2)

    if not label:
        active = [d.name for d in defn.decisions if d.active]
        label = ", ".join(active) if active else "No decisions applied"
    run = SimulationRun(
        owner_id=user.id, scenario_id=scn.id, scenario_version=scn.version, label=label[:120],
        definition=defn.model_dump(mode="json"), engine_version=ENGINE_VERSION, status="completed",
        compute_ms=elapsed, summary=result["summary"], thresholds=result["thresholds"],
        relationship_effects=result["relationships"],
    )
    db.add(run)
    db.flush()
    for i, v in enumerate(defn.variables):
        r = result["variables"][v.key]
        db.add(SimulationResult(
            run_id=run.id, variable_key=v.key, final_value=r["values"][-1], values=r["values"],
            baseline=r["baseline"], value_range=r["range"], contributions=r["contributions"],
            explanation=r["explanation"], sort_order=i,
        ))
    for i, e in enumerate(result["events"]):
        db.add(SimulationEvent(
            run_id=run.id, step=e["step"], type=e["type"], severity=e["severity"],
            variable_key=e.get("variable", ""), ref=e.get("ref", ""), message=e["message"], sort_order=i,
        ))
    db.flush()
    return run


def run_brief(run: SimulationRun, scenario_title: str | None = None) -> dict:
    return {
        "id": str(run.id),
        "scenario_id": str(run.scenario_id),
        "scenario_title": scenario_title if scenario_title is not None else run.definition.get("title"),
        "scenario_version": run.scenario_version,
        "label": run.label,
        "status": run.status,
        "engine_version": run.engine_version,
        "compute_ms": run.compute_ms,
        "summary": run.summary,
        "created_at": run.created_at.isoformat(),
    }


def run_detail(run: SimulationRun, scenario: Scenario | None) -> dict:
    defn = run.definition
    variables = {}
    for r in run.results:
        meta = next((v for v in defn["variables"] if v["key"] == r.variable_key), {})
        variables[r.variable_key] = {
            "key": r.variable_key,
            "name": meta.get("name", r.variable_key),
            "unit": meta.get("unit", ""),
            "kind": meta.get("kind", "stock"),
            "is_outcome": meta.get("is_outcome", False),
            "values": r.values,
            "baseline": r.baseline,
            "range": r.value_range,
            "contributions": r.contributions,
            "explanation": r.explanation,
        }
    out = run_brief(run, scenario.title if scenario else None)
    out.update({
        "definition": defn,
        "steps": list(range(defn["settings"]["duration"] + 1)),
        "variables": variables,
        "relationships": run.relationship_effects,
        "thresholds": run.thresholds,
        "events": [
            {"step": e.step, "type": e.type, "severity": e.severity, "variable": e.variable_key, "ref": e.ref, "message": e.message}
            for e in run.events
        ],
        "methodology": METHODOLOGY,
        "limitations": LIMITATIONS,
        "scenario_current_version": scenario.version if scenario else None,
        "is_stale": bool(scenario and scenario.version != run.scenario_version),
    })
    return out
