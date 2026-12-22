from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user, owned_scenario
from app.engine.validate import has_errors, validate_definition
from app.models import Scenario, ScenarioVersion, SimulationRun, User
from app.schemas.api import BranchIn, DuplicateIn, RunIn, ScenarioCreateIn, ScenarioUpdateIn, ValidateIn
from app.schemas.definition import ScenarioDefinition
from app.services.runs import execute_run, run_brief
from app.services.scenarios import (
    create_scenario,
    definition_of,
    log_activity,
    scenario_summary,
    update_scenario,
)

router = APIRouter(prefix="/api/scenarios", tags=["scenarios"])


def _detail(db: Session, scn: Scenario) -> dict:
    defn = definition_of(scn)
    issues = validate_definition(ScenarioDefinition.model_validate(defn))
    parent = db.get(Scenario, scn.parent_id) if scn.parent_id else None
    return {
        "scenario": scenario_summary(db, scn, {"parent_title": parent.title if parent else None}),
        "definition": defn,
        "issues": [i.to_dict() for i in issues],
        "can_simulate": not has_errors(issues),
    }


@router.get("")
def list_scenarios(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Scenario).where(Scenario.owner_id == user.id).order_by(Scenario.updated_at.desc())).all()
    return {"scenarios": [scenario_summary(db, s) for s in rows]}


@router.post("/validate")
def validate(body: ValidateIn, user: User = Depends(current_user)):
    issues = validate_definition(body.definition)
    return {"issues": [i.to_dict() for i in issues], "can_simulate": not has_errors(issues)}


@router.post("", status_code=201)
def create(body: ScenarioCreateIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = create_scenario(db, user, body.definition)
    log_activity(db, user, "scenario_created", f"Created scenario '{scn.title}'", scenario_id=scn.id)
    db.commit()
    return _detail(db, scn)


@router.get("/{scenario_id}")
def get_scenario(scenario_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    scn.last_opened_at = datetime.now(timezone.utc)
    db.commit()
    return _detail(db, scn)


@router.put("/{scenario_id}")
def update(scenario_id: uuid.UUID, body: ScenarioUpdateIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    if body.expected_version is not None and body.expected_version != scn.version:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"This scenario was changed elsewhere (now version {scn.version}). Reload it before saving.")
    update_scenario(db, scn, body.definition, body.note)
    log_activity(db, user, "scenario_updated", f"Saved '{scn.title}' (version {scn.version})", scenario_id=scn.id)
    db.commit()
    return _detail(db, scn)


@router.delete("/{scenario_id}")
def delete(scenario_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    title = scn.title
    # Branches of this scenario stay, re-attached to its parent (or become roots).
    for child in db.scalars(select(Scenario).where(Scenario.parent_id == scn.id)).all():
        child.parent_id = scn.parent_id
        if scn.parent_id is None:
            child.root_id = None
    db.flush()
    for child in db.scalars(select(Scenario).where(Scenario.root_id == scn.id)).all():
        # descendants further down keep a valid family root
        top = child
        while top.parent_id is not None:
            top = db.get(Scenario, top.parent_id)
        child.root_id = top.id if top.id != child.id else None
    db.delete(scn)
    log_activity(db, user, "scenario_deleted", f"Deleted scenario '{title}'")
    db.commit()
    return {"ok": True}


@router.post("/{scenario_id}/duplicate", status_code=201)
def duplicate(scenario_id: uuid.UUID, body: DuplicateIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    src = owned_scenario(scenario_id, db, user)
    defn = copy.deepcopy(definition_of(src))
    defn["title"] = body.title or f"{src.title} (copy)"[:120]
    scn = create_scenario(db, user, ScenarioDefinition.model_validate(defn), note=f"Duplicated from '{src.title}'",
                          template_key=src.template_key)
    log_activity(db, user, "scenario_duplicated", f"Duplicated '{src.title}'", scenario_id=scn.id)
    db.commit()
    return _detail(db, scn)


@router.post("/{scenario_id}/branch", status_code=201)
def branch(scenario_id: uuid.UUID, body: BranchIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    src = owned_scenario(scenario_id, db, user)
    defn = copy.deepcopy(definition_of(src))
    defn["title"] = body.title or f"{src.title} — {body.branch_label}"[:120]
    scn = create_scenario(db, user, ScenarioDefinition.model_validate(defn),
                          note=f"Branched from '{src.title}' version {src.version}",
                          template_key=src.template_key, parent=src, branch_label=body.branch_label)
    log_activity(db, user, "scenario_branched", f"Created branch '{body.branch_label}' from '{src.title}'", scenario_id=scn.id)
    db.commit()
    return _detail(db, scn)


@router.get("/{scenario_id}/family")
def family(scenario_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The original scenario and all of its branches."""
    scn = owned_scenario(scenario_id, db, user)
    root_id = scn.root_id or scn.id
    rows = db.scalars(
        select(Scenario).where(Scenario.owner_id == user.id, or_(Scenario.id == root_id, Scenario.root_id == root_id))
        .order_by(Scenario.created_at)
    ).all()
    return {"root_id": str(root_id), "scenarios": [scenario_summary(db, s) for s in rows]}


@router.get("/{scenario_id}/versions")
def versions(scenario_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    rows = db.scalars(select(ScenarioVersion).where(ScenarioVersion.scenario_id == scn.id).order_by(ScenarioVersion.version.desc())).all()
    return {"current_version": scn.version, "versions": [
        {"version": v.version, "note": v.note, "created_at": v.created_at.isoformat(),
         "variable_count": len(v.definition.get("variables", [])),
         "relationship_count": len(v.definition.get("relationships", [])),
         "active_decisions": [d["name"] for d in v.definition.get("decisions", []) if d.get("active")],
         "title": v.definition.get("title")}
        for v in rows]}


@router.get("/{scenario_id}/versions/{version}")
def get_version(scenario_id: uuid.UUID, version: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    v = db.scalar(select(ScenarioVersion).where(ScenarioVersion.scenario_id == scn.id, ScenarioVersion.version == version))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found.")
    return {"version": v.version, "note": v.note, "created_at": v.created_at.isoformat(), "definition": v.definition}


@router.post("/{scenario_id}/versions/{version}/restore")
def restore_version(scenario_id: uuid.UUID, version: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    v = db.scalar(select(ScenarioVersion).where(ScenarioVersion.scenario_id == scn.id, ScenarioVersion.version == version))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found.")
    update_scenario(db, scn, ScenarioDefinition.model_validate(v.definition), note=f"Restored version {version}")
    log_activity(db, user, "scenario_restored", f"Restored '{scn.title}' to version {version}", scenario_id=scn.id)
    db.commit()
    return _detail(db, scn)


@router.post("/{scenario_id}/runs", status_code=201)
def run_simulation(scenario_id: uuid.UUID, body: RunIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    run = execute_run(db, user, scn, body.label)
    log_activity(db, user, "simulation_run", f"Ran '{scn.title}': {run.label}", scenario_id=scn.id, run_id=run.id)
    db.commit()
    return {"run": run_brief(run, scn.title)}


@router.get("/{scenario_id}/runs")
def scenario_runs(scenario_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scn = owned_scenario(scenario_id, db, user)
    rows = db.scalars(select(SimulationRun).where(SimulationRun.scenario_id == scn.id).order_by(SimulationRun.created_at.desc())).all()
    return {"runs": [run_brief(r, scn.title) for r in rows]}
