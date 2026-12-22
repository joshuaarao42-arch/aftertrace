from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Scenario, SimulationRun, User, UserSession
from app.security import SESSION_COOKIE, hash_token, session_expiry


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_session(
    db: Session = Depends(get_db),
    token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> UserSession:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    sess = db.scalar(select(UserSession).where(UserSession.token_hash == hash_token(token)))
    now = datetime.now(timezone.utc)
    if sess is None or sess.expires_at <= now:
        if sess is not None:
            db.delete(sess)
            db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired. Sign in again.")
    # Sliding expiry: refresh when less than half the lifetime remains.
    if sess.expires_at - now < (session_expiry() - now) / 2:
        sess.expires_at = session_expiry()
    if now - sess.last_seen_at > timedelta(minutes=5):
        sess.last_seen_at = now
    if db.is_modified(sess):
        db.commit()
    return sess


def current_user(sess: UserSession = Depends(get_session)) -> User:
    return sess.user


def owned_scenario(scenario_id: uuid.UUID, db: Session, user: User) -> Scenario:
    """Fetch a scenario, enforcing ownership. Other users' scenarios look like 404s."""
    scn = db.get(Scenario, scenario_id)
    if scn is None or scn.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Scenario not found.")
    return scn


def owned_run(run_id: uuid.UUID, db: Session, user: User) -> SimulationRun:
    run = db.get(SimulationRun, run_id)
    if run is None or run.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Simulation run not found.")
    return run
