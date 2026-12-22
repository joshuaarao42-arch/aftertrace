import copy

from app.schemas.definition import ScenarioDefinition
from app.templates_data import TEMPLATES_BY_KEY

PW = "correct-horse-9"


def simple_definition(title="Savings plan"):
    return {
        "title": title,
        "description": "test",
        "settings": {"duration": 6, "step_label": "month"},
        "variables": [
            {"key": "income", "name": "Income", "kind": "flow", "initial_value": 1000},
            {"key": "savings", "name": "Savings", "initial_value": 0, "min_value": 0, "is_outcome": True},
        ],
        "relationships": [{"key": "save", "source": "income", "target": "savings", "strength": 0.1, "description": "Save 10%"}],
        "decisions": [{"key": "more", "name": "Save more", "effects": [{"variable": "savings", "operation": "add", "value": 50}]}],
        "thresholds": [{"key": "goal", "variable": "savings", "operator": "gte", "value": 500, "severity": "warning", "label": "Goal reached"}],
    }


# --- authentication -------------------------------------------------------------------

def test_register_login_logout_and_session_persistence(anon, app):
    r = anon.post("/api/auth/register", json={"email": "Ana@Example.com", "password": PW, "display_name": "Ana"})
    assert r.status_code == 201
    assert r.json()["user"]["email"] == "ana@example.com"
    assert "aftertrace_session" in r.cookies or anon.cookies.get("aftertrace_session")
    cookie_header = r.headers["set-cookie"].lower()
    assert "httponly" in cookie_header and "samesite=lax" in cookie_header

    assert anon.get("/api/auth/me").json()["user"]["display_name"] == "Ana"
    assert anon.post("/api/auth/logout").status_code == 200
    assert anon.get("/api/auth/me").status_code == 401

    r = anon.post("/api/auth/login", json={"email": "ana@example.com", "password": PW})
    assert r.status_code == 200
    assert anon.get("/api/auth/me").status_code == 200


def test_duplicate_email_and_weak_password_rejected(anon, client):
    r = anon.post("/api/auth/register", json={"email": client.email, "password": PW, "display_name": "X"})
    assert r.status_code == 409
    r = anon.post("/api/auth/register", json={"email": "new@example.com", "password": "short", "display_name": "X"})
    assert r.status_code == 422
    assert r.json()["detail"]["fields"][0]["path"] == "password"
    r = anon.post("/api/auth/register", json={"email": "new@example.com", "password": "onlyletterslong", "display_name": "X"})
    assert r.status_code == 422


def test_invalid_credentials_and_rate_limit(anon, client):
    for _ in range(5):
        r = anon.post("/api/auth/login", json={"email": client.email, "password": "wrong-password-1"})
        assert r.status_code == 401
        assert r.json()["detail"] == "Incorrect email or password."
    r = anon.post("/api/auth/login", json={"email": client.email, "password": PW})
    assert r.status_code == 429
    assert anon.post("/api/auth/login", json={"email": "nobody@example.com", "password": PW}).status_code == 401


def test_rate_limit_not_bypassed_by_rotating_forwarded_for(anon, client):
    # LOGIN_RATE_LIMIT=5 in tests, so the per-email cap is 15 failures from any IP.
    for i in range(15):
        r = anon.post("/api/auth/login", json={"email": client.email, "password": "wrong-password-1"},
                      headers={"X-Forwarded-For": f"203.0.113.{i}"})
        assert r.status_code == 401
    r = anon.post("/api/auth/login", json={"email": client.email, "password": PW},
                  headers={"X-Forwarded-For": "198.51.100.7"})
    assert r.status_code == 429


def test_password_is_hashed_with_argon2(client):
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import User

    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == client.email))
        assert u.password_hash.startswith("$argon2id$") and PW not in u.password_hash


def test_protected_endpoints_require_auth(anon):
    for method, path in [("get", "/api/scenarios"), ("get", "/api/dashboard"), ("get", "/api/runs"),
                         ("post", "/api/scenarios"), ("post", "/api/templates/estudyante/use")]:
        r = getattr(anon, method)(path, json={}) if method == "post" else anon.get(path)
        assert r.status_code in (401, 422), (path, r.status_code)
        if r.status_code == 422:  # body validation may run first; still no access without a session
            assert getattr(anon, method)(path, json={"definition": simple_definition()}).status_code == 401


def test_csrf_header_required_for_mutations(client):
    r = client.post("/api/scenarios", json={"definition": simple_definition()}, headers={"X-AfterTrace-Client": ""})
    assert r.status_code == 403


def test_change_password_revokes_other_sessions(make_user, app):
    from fastapi.testclient import TestClient

    a = make_user()
    b = TestClient(app)
    b.headers.update({"X-AfterTrace-Client": "web"})
    assert b.post("/api/auth/login", json={"email": a.email, "password": PW}).status_code == 200
    r = a.post("/api/account/password", json={"current_password": PW, "new_password": "another-pass-7"})
    assert r.status_code == 200
    assert a.get("/api/auth/me").status_code == 200
    assert b.get("/api/auth/me").status_code == 401
    assert a.post("/api/account/password", json={"current_password": "nope", "new_password": "another-pass-8"}).status_code == 400


# --- scenarios & isolation ---------------------------------------------------------------

def test_scenario_crud_and_versions(client):
    r = client.post("/api/scenarios", json={"definition": simple_definition()})
    assert r.status_code == 201, r.text
    sid = r.json()["scenario"]["id"]
    assert r.json()["can_simulate"] is True
    got = client.get(f"/api/scenarios/{sid}").json()
    assert got["definition"]["relationships"][0]["source"] == "income"

    d = copy.deepcopy(got["definition"])
    d["variables"][0]["initial_value"] = 2000
    r = client.put(f"/api/scenarios/{sid}", json={"definition": d, "expected_version": 1, "note": "Raise income"})
    assert r.status_code == 200 and r.json()["scenario"]["version"] == 2
    # stale write is rejected
    assert client.put(f"/api/scenarios/{sid}", json={"definition": d, "expected_version": 1}).status_code == 409

    v = client.get(f"/api/scenarios/{sid}/versions").json()
    assert [x["version"] for x in v["versions"]] == [2, 1] and v["versions"][0]["note"] == "Raise income"
    assert client.get(f"/api/scenarios/{sid}/versions/1").json()["definition"]["variables"][0]["initial_value"] == 1000
    r = client.post(f"/api/scenarios/{sid}/versions/1/restore")
    assert r.json()["scenario"]["version"] == 3 and r.json()["definition"]["variables"][0]["initial_value"] == 1000

    dup = client.post(f"/api/scenarios/{sid}/duplicate", json={}).json()
    assert dup["scenario"]["title"] == "Savings plan (copy)" and dup["scenario"]["id"] != sid

    assert client.delete(f"/api/scenarios/{sid}").status_code == 200
    assert client.get(f"/api/scenarios/{sid}").status_code == 404
    assert client.get(f"/api/scenarios/{dup['scenario']['id']}").status_code == 200


def test_invalid_scenarios_are_rejected(client):
    d = simple_definition()
    d["relationships"].append({"key": "back", "source": "savings", "target": "income", "strength": 1})
    d["variables"][0]["kind"] = "stock"
    r = client.post("/api/scenarios", json={"definition": d})
    assert r.status_code == 422
    codes = {i["code"] for i in r.json()["detail"]["issues"]}
    assert "cycle" in codes

    d = simple_definition()
    d["relationships"][0]["target"] = "missing"
    assert client.post("/api/scenarios", json={"definition": d}).status_code == 422
    r = client.post("/api/scenarios/validate", json={"definition": d})
    assert r.status_code == 200 and r.json()["can_simulate"] is False

    d = simple_definition()
    d["variables"][0]["initial_value"] = "abc"
    r = client.post("/api/scenarios", json={"definition": d})
    assert r.status_code == 422 and r.json()["detail"]["fields"]


def test_users_cannot_access_each_others_data(make_user):
    alice, bob = make_user("Alice"), make_user("Bob")
    sid = alice.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    run_id = alice.post(f"/api/scenarios/{sid}/runs", json={}).json()["run"]["id"]

    assert bob.get(f"/api/scenarios/{sid}").status_code == 404
    assert bob.put(f"/api/scenarios/{sid}", json={"definition": simple_definition()}).status_code == 404
    assert bob.delete(f"/api/scenarios/{sid}").status_code == 404
    assert bob.post(f"/api/scenarios/{sid}/runs", json={}).status_code == 404
    assert bob.post(f"/api/scenarios/{sid}/branch", json={"branch_label": "x"}).status_code == 404
    assert bob.get(f"/api/runs/{run_id}").status_code == 404
    assert bob.get(f"/api/runs/{run_id}/report.pdf").status_code == 404
    assert bob.delete(f"/api/runs/{run_id}").status_code == 404
    bob_sid = bob.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    bob_run = bob.post(f"/api/scenarios/{bob_sid}/runs", json={}).json()["run"]["id"]
    assert bob.post("/api/compare", json={"run_ids": [run_id, bob_run]}).status_code == 404
    assert bob.get("/api/scenarios").json()["scenarios"][0]["id"] == bob_sid
    assert len(bob.get("/api/scenarios").json()["scenarios"]) == 1
    assert all(r["id"] != run_id for r in bob.get("/api/runs").json()["runs"])
    assert alice.get(f"/api/runs/{run_id}").status_code == 200


# --- simulation, branching, comparison, reports --------------------------------------------

def test_run_simulation_and_results_persisted(client):
    sid = client.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    r = client.post(f"/api/scenarios/{sid}/runs", json={})
    assert r.status_code == 201
    run = client.get(f"/api/runs/{r.json()['run']['id']}").json()
    assert run["variables"]["savings"]["values"] == [0, 100, 200, 300, 400, 500, 600]
    assert run["thresholds"][0]["first_step"] == 5
    assert run["label"] == "No decisions applied"
    assert any(e["type"] == "threshold" for e in run["events"])
    assert run["methodology"] and run["limitations"]
    # identical inputs -> identical results
    r2 = client.post(f"/api/scenarios/{sid}/runs", json={}).json()["run"]["id"]
    assert client.get(f"/api/runs/{r2}").json()["variables"] == run["variables"]
    assert client.get(f"/api/scenarios/{sid}/runs").json()["runs"][0]["id"] == r2


def test_branching_preserves_original_and_comparison(client):
    sid = client.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    original = client.get(f"/api/scenarios/{sid}").json()["definition"]
    br = client.post(f"/api/scenarios/{sid}/branch", json={"branch_label": "Save more"}).json()
    bid = br["scenario"]["id"]
    assert br["scenario"]["parent_id"] == sid and br["scenario"]["root_id"] == sid
    d = br["definition"]
    d["decisions"][0]["active"] = True
    client.put(f"/api/scenarios/{bid}", json={"definition": d})
    assert client.get(f"/api/scenarios/{sid}").json()["definition"] == original  # original untouched

    fam = client.get(f"/api/scenarios/{bid}/family").json()
    assert {s["id"] for s in fam["scenarios"]} == {sid, bid}

    a = client.post(f"/api/scenarios/{sid}/runs", json={}).json()["run"]["id"]
    b = client.post(f"/api/scenarios/{bid}/runs", json={}).json()["run"]["id"]
    cmp = client.post("/api/compare", json={"run_ids": [a, b]}).json()
    assert cmp["compatible"] and cmp["same_starting_conditions"]
    sav = next(o for o in cmp["outcomes"] if o["key"] == "savings")
    assert sav["finals"] == [600, 900] and sav["delta_vs_first"] == [0, 300] and sav["pct_vs_first"][1] == 50
    dec = cmp["decisions"][0]
    assert dec["active"] == [False, True] and dec["differs"]
    assert cmp["thresholds"][0]["first_step"] == [5, 4]
    assert client.post("/api/compare", json={"run_ids": [a, a]}).status_code == 400


def test_comparison_flags_different_assumptions(client):
    sid = client.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    a = client.post(f"/api/scenarios/{sid}/runs", json={}).json()["run"]["id"]
    d = client.get(f"/api/scenarios/{sid}").json()["definition"]
    d["variables"][1]["initial_value"] = 100
    d["settings"]["duration"] = 8
    client.put(f"/api/scenarios/{sid}", json={"definition": d})
    b = client.post(f"/api/scenarios/{sid}/runs", json={}).json()["run"]["id"]
    cmp = client.post("/api/compare", json={"run_ids": [a, b]}).json()
    assert cmp["same_starting_conditions"] is False and cmp["compatible"] is False
    assert any(x["category"] == "settings" for x in cmp["differences"])
    assert next(i for i in cmp["initial_conditions"] if i["key"] == "savings")["differs"]
    # the earlier run is reported as stale relative to the edited scenario
    assert client.get(f"/api/runs/{a}").json()["is_stale"] is True


def test_pdf_report_contains_run_data(client):
    r = client.post("/api/templates/panimalay/use")
    assert r.status_code == 201
    sid = r.json()["scenario"]["id"]
    run_id = client.post(f"/api/scenarios/{sid}/runs", json={"label": "Baseline budget"}).json()["run"]["id"]
    pdf = client.get(f"/api/runs/{run_id}/report.pdf")
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF") and len(pdf.content) > 5000
    assert "attachment" in pdf.headers["content-disposition"]


def test_templates_list_use_and_run(client):
    lst = client.get("/api/templates").json()["templates"]
    assert [t["key"] for t in lst] == ["estudyante", "panimalay", "negosyo", "kalikupan", "proyekto"]
    for t in lst:
        sid = client.post(f"/api/templates/{t['key']}/use").json()["scenario"]["id"]
        detail = client.get(f"/api/scenarios/{sid}").json()
        # the database round-trip preserves the full definition exactly
        expected = ScenarioDefinition.model_validate(TEMPLATES_BY_KEY[t["key"]]["definition"]).model_dump(mode="json")
        assert ScenarioDefinition.model_validate(detail["definition"]).model_dump(mode="json") == expected, t["key"]
        assert detail["can_simulate"], t["key"]
        assert client.post(f"/api/scenarios/{sid}/runs", json={}).status_code == 201
    assert client.get("/api/templates/nope").status_code == 404


def test_dashboard_reflects_real_activity(make_user):
    c = make_user()
    d = c.get("/api/dashboard").json()
    assert d["counts"] == {"scenarios": 0, "runs": 0, "branches": 0}
    assert d["recent_runs"] == [] and [a["action"] for a in d["activity"]] == ["account_created"]
    sid = c.post("/api/templates/negosyo/use").json()["scenario"]["id"]
    c.post(f"/api/scenarios/{sid}/runs", json={})
    c.post(f"/api/scenarios/{sid}/branch", json={"branch_label": "Weekly"})
    d = c.get("/api/dashboard").json()
    assert d["counts"] == {"scenarios": 2, "runs": 1, "branches": 1}
    assert [a["action"] for a in d["activity"]][:3] == ["scenario_branched", "simulation_run", "template_used"]


def test_delete_scenario_keeps_branches(client):
    sid = client.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    b1 = client.post(f"/api/scenarios/{sid}/branch", json={"branch_label": "A"}).json()["scenario"]["id"]
    b2 = client.post(f"/api/scenarios/{b1}/branch", json={"branch_label": "A2"}).json()["scenario"]["id"]
    assert client.delete(f"/api/scenarios/{sid}").status_code == 200
    s1 = client.get(f"/api/scenarios/{b1}").json()["scenario"]
    s2 = client.get(f"/api/scenarios/{b2}").json()["scenario"]
    assert s1["parent_id"] is None and s1["root_id"] is None
    assert s2["parent_id"] == b1 and s2["root_id"] == b1


def test_delete_account_removes_data(make_user, anon):
    c = make_user()
    sid = c.post("/api/scenarios", json={"definition": simple_definition()}).json()["scenario"]["id"]
    c.post(f"/api/scenarios/{sid}/runs", json={})
    assert c.request("DELETE", "/api/account", json={"password": "wrong"}).status_code == 400
    assert c.request("DELETE", "/api/account", json={"password": PW}).status_code == 200
    assert anon.post("/api/auth/login", json={"email": c.email, "password": PW}).status_code == 401


def test_health(anon):
    assert anon.get("/api/health").json() == {"status": "ok", "database": True}


def test_empty_draft_can_be_saved_but_not_simulated(client):
    r = client.post("/api/scenarios", json={"definition": {"title": "Draft"}})
    assert r.status_code == 201 and r.json()["can_simulate"] is False
    sid = r.json()["scenario"]["id"]
    r = client.post(f"/api/scenarios/{sid}/runs", json={})
    assert r.status_code == 422 and r.json()["detail"]["issues"][0]["code"] == "no_variables"


def test_production_rejects_placeholder_secret_and_sqlite():
    import pytest
    from pydantic import ValidationError

    from app.config import Settings

    pg = "postgresql://u:p@localhost/db"
    with pytest.raises(ValidationError):
        Settings(environment="production", database_url=pg, session_secret="change-me-for-local-development-only")
    with pytest.raises(ValidationError):
        Settings(environment="production", database_url=pg, session_secret="short")
    with pytest.raises(ValidationError):
        Settings(environment="production", database_url="sqlite:///x.db", session_secret="s" * 48)
    ok = Settings(environment="production", database_url=pg, session_secret="s" * 48)
    assert ok.secure_cookies is True
