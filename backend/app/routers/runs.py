from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user, owned_run
from app.models import ActivityLog, Scenario, SimulationRun, User
from app.schemas.api import CompareIn
from app.services.compare import compare_runs
from app.services.report import build_report
from app.services.runs import run_brief, run_detail
from app.services.scenarios import log_activity, scenario_summary
from app.templates_data import TEMPLATES

router = APIRouter(prefix="/api", tags=["runs"])


@router.get("/runs")
def list_runs(
    user: User = Depends(current_user), db: Session = Depends(get_db),
    scenario_id: uuid.UUID | None = None, limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
):
    q = select(SimulationRun, Scenario.title).join(Scenario, Scenario.id == SimulationRun.scenario_id).where(SimulationRun.owner_id == user.id)
    cq = select(func.count()).select_from(SimulationRun).where(SimulationRun.owner_id == user.id)
    if scenario_id:
        q = q.where(SimulationRun.scenario_id == scenario_id)
        cq = cq.where(SimulationRun.scenario_id == scenario_id)
    rows = db.execute(q.order_by(SimulationRun.created_at.desc()).limit(limit).offset(offset)).all()
    return {"total": db.scalar(cq), "runs": [run_brief(r, title) for r, title in rows]}


@router.get("/runs/{run_id}")
def get_run(run_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    run = owned_run(run_id, db, user)
    return run_detail(run, db.get(Scenario, run.scenario_id))


@router.delete("/runs/{run_id}")
def delete_run(run_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    run = owned_run(run_id, db, user)
    log_activity(db, user, "run_deleted", f"Deleted run '{run.label}'", scenario_id=run.scenario_id)
    db.delete(run)
    db.commit()
    return {"ok": True}


@router.get("/runs/{run_id}/report.pdf")
def report(run_id: uuid.UUID, user: User = Depends(current_user), db: Session = Depends(get_db)):
    run = owned_run(run_id, db, user)
    detail = run_detail(run, db.get(Scenario, run.scenario_id))
    pdf = build_report(detail)
    log_activity(db, user, "report_exported", f"Exported PDF report for '{detail['scenario_title']}'", scenario_id=run.scenario_id, run_id=run.id)
    db.commit()
    slug = re.sub(r"[^a-z0-9]+", "-", (detail["scenario_title"] or "scenario").lower()).strip("-")[:50] or "scenario"
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="aftertrace-{slug}-{str(run.id)[:8]}.pdf"',
        "Cache-Control": "no-store",
    })


@router.post("/compare")
def compare(body: CompareIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if len(set(body.run_ids)) != len(body.run_ids):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose different runs to compare.")
    runs = [owned_run(rid, db, user) for rid in body.run_ids]
    return compare_runs(runs)


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    scenario_count = db.scalar(select(func.count()).select_from(Scenario).where(Scenario.owner_id == user.id)) or 0
    run_count = db.scalar(select(func.count()).select_from(SimulationRun).where(SimulationRun.owner_id == user.id)) or 0
    branch_count = db.scalar(select(func.count()).select_from(Scenario).where(Scenario.owner_id == user.id, Scenario.parent_id.is_not(None))) or 0
    recent = db.scalars(select(Scenario).where(Scenario.owner_id == user.id).order_by(Scenario.last_opened_at.desc()).limit(5)).all()
    runs = db.execute(
        select(SimulationRun, Scenario.title).join(Scenario, Scenario.id == SimulationRun.scenario_id)
        .where(SimulationRun.owner_id == user.id).order_by(SimulationRun.created_at.desc()).limit(5)
    ).all()
    activity = db.scalars(select(ActivityLog).where(ActivityLog.user_id == user.id).order_by(ActivityLog.created_at.desc()).limit(10)).all()
    return {
        "counts": {"scenarios": scenario_count, "runs": run_count, "branches": branch_count},
        "recent_scenarios": [scenario_summary(db, s) for s in recent],
        "recent_runs": [run_brief(r, t) for r, t in runs],
        "activity": [
            {"id": str(a.id), "action": a.action, "summary": a.summary, "created_at": a.created_at.isoformat(),
             "scenario_id": str(a.scenario_id) if a.scenario_id else None, "run_id": str(a.run_id) if a.run_id else None}
            for a in activity
        ],
        "templates": [{"key": t["key"], "name": t["name"], "english_name": t["english_name"], "summary": t["summary"]} for t in TEMPLATES],
    }
