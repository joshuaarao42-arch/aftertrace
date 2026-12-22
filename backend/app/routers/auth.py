from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import client_ip, current_user, get_session
from app.models import Scenario, User, UserSession
from app.schemas.api import DeleteAccountIn, LoginIn, PasswordChangeIn, ProfileIn, RegisterIn
from app.security import (
    SESSION_COOKIE,
    hash_password,
    hash_token,
    login_throttle,
    needs_rehash,
    new_session_token,
    session_expiry,
    verify_password,
)
from app.services.scenarios import log_activity

router = APIRouter(prefix="/api", tags=["auth"])


def user_out(u: User) -> dict:
    return {"id": str(u.id), "email": u.email, "display_name": u.display_name, "created_at": u.created_at.isoformat()}


def _start_session(db: Session, user: User, request: Request, response: Response) -> None:
    token = new_session_token()
    sess = UserSession(user_id=user.id, token_hash=hash_token(token), expires_at=session_expiry(),
                       user_agent=(request.headers.get("user-agent") or "")[:255])
    db.add(sess)
    s = get_settings()
    response.set_cookie(
        SESSION_COOKIE, token, max_age=s.session_ttl_days * 86400, httponly=True,
        secure=s.secure_cookies, samesite=s.cookie_samesite, domain=s.cookie_domain or None, path="/",
    )


def _clear_cookie(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(SESSION_COOKIE, path="/", domain=s.cookie_domain or None,
                           secure=s.secure_cookies, httponly=True, samesite=s.cookie_samesite)


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
    user = User(email=email, display_name=body.display_name, password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    _start_session(db, user, request, response)
    log_activity(db, user, "account_created", "Created an AFTERTRACE account")
    db.commit()
    return {"user": user_out(user)}


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email, ip = body.email.lower(), client_ip(request)
    if login_throttle.blocked(ip, email):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed sign-in attempts. Try again in 15 minutes.")
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(user.password_hash if user else None, body.password):
        login_throttle.fail(ip, email)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")
    login_throttle.reset(ip, email)
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    _start_session(db, user, request, response)
    db.commit()
    return {"user": user_out(user)}


@router.post("/auth/logout")
def logout(response: Response, request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == hash_token(token)))
        db.commit()
    _clear_cookie(response)
    return {"ok": True}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return {"user": user_out(user)}


@router.patch("/account")
def update_profile(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.display_name = body.display_name
    db.commit()
    return {"user": user_out(user)}


@router.post("/account/password")
def change_password(body: PasswordChangeIn, sess: UserSession = Depends(get_session), db: Session = Depends(get_db)):
    user = sess.user
    if not verify_password(user.password_hash, body.current_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    # Sign out every other session for this account.
    db.execute(delete(UserSession).where(UserSession.user_id == user.id, UserSession.id != sess.id))
    log_activity(db, user, "password_changed", "Changed account password")
    db.commit()
    return {"ok": True}


@router.delete("/account")
def delete_account(body: DeleteAccountIn, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(user.password_hash, body.password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Password is incorrect.")
    # Break parent links first so the self-referencing FK never blocks deletion.
    db.query(Scenario).filter(Scenario.owner_id == user.id).update({Scenario.parent_id: None})
    db.delete(user)
    db.commit()
    _clear_cookie(response)
    return {"ok": True}
