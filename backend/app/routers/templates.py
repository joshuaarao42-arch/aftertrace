from __future__ import annotations

import copy

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import User
from app.schemas.definition import ScenarioDefinition
from app.services.scenarios import create_scenario, log_activity, scenario_summary
from app.templates_data import TEMPLATES, TEMPLATES_BY_KEY

router = APIRouter(prefix="/api/templates", tags=["templates"])


def _brief(t: dict) -> dict:
    d = t["definition"]
    return {
        "key": t["key"], "name": t["name"], "english_name": t["english_name"], "summary": t["summary"],
        "title": d["title"], "duration": d["settings"]["duration"], "step_label": d["settings"]["step_label"],
        "variables": [v["name"] for v in d["variables"]],
        "decisions": [x["name"] for x in d["decisions"]],
        "relationship_count": len(d["relationships"]),
        "threshold_count": len(d["thresholds"]),
    }


@router.get("")
def list_templates():
    return {"templates": [_brief(t) for t in TEMPLATES]}


@router.get("/{key}")
def get_template(key: str):
    t = TEMPLATES_BY_KEY.get(key)
    if not t:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found.")
    return {**_brief(t), "definition": t["definition"]}


@router.post("/{key}/use", status_code=201)
def use_template(key: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    t = TEMPLATES_BY_KEY.get(key)
    if not t:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found.")
    defn = ScenarioDefinition.model_validate(copy.deepcopy(t["definition"]))
    scn = create_scenario(db, user, defn, note=f"Created from template {t['name']}", template_key=key)
    log_activity(db, user, "template_used", f"Created '{scn.title}' from the {t['name']} template", scenario_id=scn.id)
    db.commit()
    return {"scenario": scenario_summary(db, scn)}
