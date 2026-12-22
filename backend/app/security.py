"""Password hashing, session tokens and login throttling."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.config import get_settings

SESSION_COOKIE = "aftertrace_session"
CSRF_HEADER = "x-aftertrace-client"

_hasher = PasswordHasher()  # Argon2id with library defaults (RFC 9106 low-memory profile)
# Verifying against a dummy hash for unknown emails keeps timing uniform.
_DUMMY_HASH = _hasher.hash("timing-equaliser-not-a-real-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Only an HMAC of the token is stored, so a database leak does not expose sessions."""
    key = get_settings().session_secret.encode()
    return hmac.new(key, token.encode(), hashlib.sha256).hexdigest()


def session_expiry() -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=get_settings().session_ttl_days)


class LoginThrottle:
    """In-memory sliding window of failed logins.

    Two limits apply: LOGIN_RATE_LIMIT failures per (client IP, email), and three
    times that per email from any IP. The per-email cap cannot be dodged by
    rotating X-Forwarded-For, which a client calling the API directly controls.

    This protects a single backend instance. With several instances behind a load
    balancer, move this to a shared store (e.g. Redis).
    """

    WINDOW = 15 * 60
    EMAIL_FACTOR = 3

    def __init__(self):
        self._fails: dict[str, deque] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _keys(ip: str, email: str) -> tuple[str, str]:
        e = email.lower()
        return f"ip:{ip}|{e}", f"email:{e}"

    def _count(self, key: str, now: float) -> int:
        q = self._fails.get(key)
        if not q:
            return 0
        while q and now - q[0] > self.WINDOW:
            q.popleft()
        if not q:
            self._fails.pop(key, None)
            return 0
        return len(q)

    def blocked(self, ip: str, email: str) -> bool:
        limit = get_settings().login_rate_limit
        pair, per_email = self._keys(ip, email)
        now = time.monotonic()
        with self._lock:
            return self._count(pair, now) >= limit or self._count(per_email, now) >= limit * self.EMAIL_FACTOR

    def fail(self, ip: str, email: str) -> None:
        now = time.monotonic()
        with self._lock:
            for key in self._keys(ip, email):
                self._fails.setdefault(key, deque()).append(now)

    def reset(self, ip: str, email: str) -> None:
        # A successful sign-in clears this client's counter only; failures from
        # other IPs against the same email keep counting toward the per-email cap.
        with self._lock:
            self._fails.pop(self._keys(ip, email)[0], None)


login_throttle = LoginThrottle()
