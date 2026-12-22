import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="aftertrace-test-"))
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(_tmp / 'test.db').as_posix()}")
os.environ["ENVIRONMENT"] = "test"
os.environ["SESSION_SECRET"] = "test-secret-" + "x" * 40
os.environ["LOGIN_RATE_LIMIT"] = "5"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

BACKEND = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session", autouse=True)
def migrated_db():
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    command.upgrade(cfg, "head")
    yield


@pytest.fixture()
def app():
    from app.main import app as fastapi_app
    from app.security import login_throttle

    login_throttle._fails.clear()
    return fastapi_app


def _client(app):
    c = TestClient(app)
    c.headers.update({"X-AfterTrace-Client": "web"})
    return c


_counter = {"n": 0}


@pytest.fixture()
def make_user(app):
    def factory(name="Tester"):
        _counter["n"] += 1
        c = _client(app)
        email = f"user{_counter['n']}-{os.getpid()}@example.com"
        r = c.post("/api/auth/register", json={"email": email, "password": "correct-horse-9", "display_name": name})
        assert r.status_code == 201, r.text
        c.email = email
        return c
    return factory


@pytest.fixture()
def client(make_user):
    return make_user()


@pytest.fixture()
def anon(app):
    return _client(app)
