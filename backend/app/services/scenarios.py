"""Conversion between scenario definitions and the normalised database rows."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.engine.validate import validate_definition
from app.models import (
    ActivityLog,
    Decision,
    DecisionEffect,
    Relationship,
    Scenario,
    ScenarioVersion,
    Threshold,
    User,
    Variable,
)
from app.schemas.definition import ScenarioDefinition


def log_activity(db: Session, user: User, action: str, summary: str, scenario_id=None, run_id=None) -> None:
    db.add(ActivityLog(user_id=user.id, action=action, summary=summary[:300], scenario_id=scenario_id, run_id=run_id))


def definition_of(scn: Scenario) -> dict:
    """Rebuild the full definition dict from database rows."""
    key_of = {v.id: v.key for v in scn.variables}
    return {
        "title": scn.title,
        "description": scn.description,
        "assumptions": scn.assumptions,
        "settings": scn.settings,
        "variables": [
            {
                "key": v.key, "name": v.name, "unit": v.unit, "kind": v.kind,
                "initial_value": v.initial_value, "min_value": v.min_value, "max_value": v.max_value,
                "per_step_change": v.per_step_change, "estimate_low": v.estimate_low, "estimate_high": v.estimate_high,
                "is_outcome": v.is_outcome, "description": v.description, "assumption": v.assumption,
                "position": {"x": v.position_x, "y": v.position_y},
            }
            for v in scn.variables
        ],
        "relationships": [
            {
                "key": r.key, "source": key_of[r.source_id], "target": key_of[r.target_id],
                "polarity": r.polarity, "strength": r.strength, "strength_low": r.strength_low,
                "strength_high": r.strength_high, "mode": r.mode, "delay": r.delay,
                "condition": (
                    {
                        "variable": key_of[r.condition_variable_id],
                        "operator": r.condition_operator,
                        "value": r.condition_value if r.condition_value is not None else 0,
                        "compare_variable": key_of.get(r.condition_compare_variable_id) if r.condition_compare_variable_id else None,
                    }
                    if r.condition_variable_id
                    else None
                ),
                "description": r.description,
            }
            for r in scn.relationships
        ],
        "decisions": [
            {
                "key": d.key, "name": d.name, "description": d.description, "active": d.active,
                "effects": [
                    {
                        "variable": key_of[e.variable_id], "operation": e.operation, "value": e.value,
                        "start_step": e.start_step, "end_step": e.end_step, "every": e.every,
                    }
                    for e in d.effects
                ],
            }
            for d in scn.decisions
        ],
        "thresholds": [
            {
                "key": t.key, "variable": key_of[t.variable_id], "operator": t.operator,
                "value": t.value, "severity": t.severity, "label": t.label,
            }
            for t in scn.thresholds
        ],
    }


# Errors that make a scenario incomplete but are safe to store as a draft. They still
# block simulation (see services.runs.execute_run).
DRAFT_ALLOWED = {"no_variables"}


def check_definition(defn: ScenarioDefinition) -> list[dict]:
    issues = validate_definition(defn)
    if any(i.level == "error" and i.code not in DRAFT_ALLOWED for i in issues):
        raise HTTPException(
            422,
            {"message": "The scenario has validation errors. Fix them before saving.", "issues": [i.to_dict() for i in issues]},
        )
    return [i.to_dict() for i in issues]


def _write_children(db: Session, scn: Scenario, defn: ScenarioDefinition) -> None:
    """Replace all child rows. Called inside the request transaction."""
    if scn.id is not None:
        # Delete in dependency order; the ORM collections are reset afterwards.
        dec_ids = select(Decision.id).where(Decision.scenario_id == scn.id)
        db.execute(delete(DecisionEffect).where(DecisionEffect.decision_id.in_(dec_ids)))
        for model in (Threshold, Decision, Relationship, Variable):
            db.execute(delete(model).where(model.scenario_id == scn.id))
        db.flush()
        db.expire(scn, ["variables", "relationships", "decisions", "thresholds"])

    ids: dict[str, uuid.UUID] = {}
    for i, v in enumerate(defn.variables):
        row = Variable(
            id=uuid.uuid4(), scenario_id=scn.id, key=v.key, name=v.name, unit=v.unit, kind=v.kind,
            initial_value=v.initial_value, min_value=v.min_value, max_value=v.max_value,
            per_step_change=v.per_step_change, estimate_low=v.estimate_low, estimate_high=v.estimate_high,
            is_outcome=v.is_outcome, description=v.description, assumption=v.assumption,
            position_x=v.position.x, position_y=v.position.y, sort_order=i,
        )
        ids[v.key] = row.id
        db.add(row)
    db.flush()
    for i, r in enumerate(defn.relationships):
        c = r.condition
        db.add(Relationship(
            scenario_id=scn.id, key=r.key, source_id=ids[r.source], target_id=ids[r.target],
            polarity=r.polarity, strength=r.strength, strength_low=r.strength_low, strength_high=r.strength_high,
            mode=r.mode, delay=r.delay,
            condition_variable_id=ids[c.variable] if c else None,
            condition_operator=c.operator if c else None,
            condition_value=c.value if c else None,
            condition_compare_variable_id=ids[c.compare_variable] if c and c.compare_variable else None,
            description=r.description, sort_order=i,
        ))
    for i, d in enumerate(defn.decisions):
        dec = Decision(scenario_id=scn.id, key=d.key, name=d.name, description=d.description, active=d.active, sort_order=i)
        db.add(dec)
        db.flush()
        for j, e in enumerate(d.effects):
            db.add(DecisionEffect(
                decision_id=dec.id, variable_id=ids[e.variable], operation=e.operation, value=e.value,
                start_step=e.start_step, end_step=e.end_step, every=e.every, sort_order=j,
            ))
    for i, t in enumerate(defn.thresholds):
        db.add(Threshold(
            scenario_id=scn.id, key=t.key, variable_id=ids[t.variable], operator=t.operator,
            value=t.value, severity=t.severity, label=t.label, sort_order=i,
        ))
    db.flush()


def _snapshot(db: Session, scn: Scenario, defn: ScenarioDefinition, note: str) -> None:
    db.add(ScenarioVersion(scenario_id=scn.id, version=scn.version, definition=defn.model_dump(mode="json"), note=note[:200]))


def create_scenario(
    db: Session, user: User, defn: ScenarioDefinition, *, note: str = "Created",
    template_key: str | None = None, parent: Scenario | None = None, branch_label: str = "",
) -> Scenario:
    check_definition(defn)
    now = datetime.now(timezone.utc)
    scn = Scenario(
        id=uuid.uuid4(), owner_id=user.id, title=defn.title, description=defn.description,
        assumptions=defn.assumptions, settings=defn.settings.model_dump(), version=1,
        template_key=template_key, branch_label=branch_label,
        parent_id=parent.id if parent else None,
        root_id=(parent.root_id or parent.id) if parent else None,
        created_at=now, updated_at=now, last_opened_at=now,
    )
    db.add(scn)
    db.flush()
    _write_children(db, scn, defn)
    _snapshot(db, scn, defn, note)
    return scn


def update_scenario(db: Session, scn: Scenario, defn: ScenarioDefinition, note: str = "") -> list[dict]:
    issues = check_definition(defn)
    scn.title = defn.title
    scn.description = defn.description
    scn.assumptions = defn.assumptions
    scn.settings = defn.settings.model_dump()
    scn.version += 1
    scn.updated_at = datetime.now(timezone.utc)
    _write_children(db, scn, defn)
    _snapshot(db, scn, defn, note or "Saved")
    return issues


def scenario_summary(db: Session, scn: Scenario, extra: dict | None = None) -> dict:
    from app.models import SimulationRun  # local import avoids cycle at module import

    last_run = db.execute(
        select(SimulationRun.id, SimulationRun.created_at)
        .where(SimulationRun.scenario_id == scn.id)
        .order_by(SimulationRun.created_at.desc())
        .limit(1)
    ).first()
    run_count = db.scalar(select(func.count()).select_from(SimulationRun).where(SimulationRun.scenario_id == scn.id))
    out = {
        "id": str(scn.id),
        "title": scn.title,
        "description": scn.description,
        "branch_label": scn.branch_label,
        "parent_id": str(scn.parent_id) if scn.parent_id else None,
        "root_id": str(scn.root_id) if scn.root_id else None,
        "template_key": scn.template_key,
        "version": scn.version,
        "settings": scn.settings,
        "variable_count": len(scn.variables),
        "relationship_count": len(scn.relationships),
        "decision_count": len(scn.decisions),
        "active_decisions": [d.name for d in scn.decisions if d.active],
        "run_count": run_count or 0,
        "last_run_id": str(last_run.id) if last_run else None,
        "last_run_at": last_run.created_at.isoformat() if last_run else None,
        "created_at": scn.created_at.isoformat(),
        "updated_at": scn.updated_at.isoformat(),
        "last_opened_at": scn.last_opened_at.isoformat(),
    }
    if extra:
        out.update(extra)
    return out
