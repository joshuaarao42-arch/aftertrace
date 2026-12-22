# AFTERTRACE API

FastAPI backend, base path `/api`. The full machine-readable schema is in [`openapi.json`](openapi.json) (exported from the app). In development and test, interactive docs are served at `http://127.0.0.1:8000/api/docs`; they are disabled when `ENVIRONMENT=production`.

## Conventions

* **Authentication:** an HttpOnly session cookie, `aftertrace_session`, set by register/login. The server stores only an HMAC-SHA256 of the token. Sessions last `SESSION_TTL_DAYS` (default 14) and are extended while in use.
* **CSRF protection:** every request other than GET/HEAD/OPTIONS must send `X-AfterTrace-Client: web`, or it gets `403`. Browsers cannot add that header cross-site without a CORS preflight, and the API only allows `CORS_ORIGINS`.
* **Ownership:** scenarios and runs belonging to another user return `404` (not `403`), so resource IDs aren't revealed.
* **Errors:** `{"detail": "message"}`, or for request validation `{"detail": {"message": "...", "fields": [{"path": "...", "message": "..."}]}}`. An invalid scenario model returns `422` with `{"detail": {"message": "...", "issues": [{level, code, message, path, refs}]}}`.
* **Caching:** all `/api` responses are sent with `Cache-Control: no-store`.

## Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | – | Liveness and database check: `{"status":"ok","database":true}` |
| POST | `/api/auth/register` | – | `{email, password, display_name}`, creates the account and signs in. Password must be 10–128 characters with a letter and a non-letter. |
| POST | `/api/auth/login` | – | `{email, password}`. Failed attempts are limited per IP+email (`LOGIN_RATE_LIMIT` per 15 min) and per email (3× that), returning `429`. |
| POST | `/api/auth/logout` | session | Revokes the current session. |
| GET | `/api/auth/me` | session | Current user. |
| PATCH | `/api/account` | session | `{display_name}` |
| POST | `/api/account/password` | session | `{current_password, new_password}`, which also signs out the user's other sessions. |
| DELETE | `/api/account` | session | `{password}`, permanently deletes the user and all their data. |
| GET | `/api/templates` | – | List the five starter templates. |
| GET | `/api/templates/{key}` | – | Template with full definition and assumptions. |
| POST | `/api/templates/{key}/use` | session | Creates the user's own scenario from a template. |
| GET | `/api/scenarios` | session | The user's scenarios (with branch/root info). |
| POST | `/api/scenarios` | session | `{definition}`, creates a scenario. |
| POST | `/api/scenarios/validate` | session | `{definition}`, returns `{issues}` without saving. |
| GET | `/api/scenarios/{id}` | owner | Scenario, definition and validation issues. |
| PUT | `/api/scenarios/{id}` | owner | `{definition, expected_version?, note?}`, saves a new version. `409` if `expected_version` is stale. |
| DELETE | `/api/scenarios/{id}` | owner | Deletes the scenario and its runs; branches are kept and re-attached. |
| POST | `/api/scenarios/{id}/duplicate` | owner | `{title?}`, an independent copy. |
| POST | `/api/scenarios/{id}/branch` | owner | `{branch_label}`, a copy linked to its parent; the original is unchanged. |
| GET | `/api/scenarios/{id}/family` | owner | Root scenario and all of its branches. |
| GET | `/api/scenarios/{id}/versions` | owner | Version history. |
| GET | `/api/scenarios/{id}/versions/{v}` | owner | One stored version's definition. |
| POST | `/api/scenarios/{id}/versions/{v}/restore` | owner | Restores it as a new version. |
| POST | `/api/scenarios/{id}/runs` | owner | `{label?}`, runs the simulation on the saved version and stores the results. |
| GET | `/api/scenarios/{id}/runs` | owner | Runs of this scenario. |
| GET | `/api/runs` | session | `?limit=&offset=&scenario_id=`, the user's runs, newest first. |
| GET | `/api/runs/{id}` | owner | Full results: frozen definition, per-variable values/baseline/range/contributions/explanations, relationship effects, events, thresholds, methodology, limitations, `is_stale`. |
| DELETE | `/api/runs/{id}` | owner | Deletes the run. |
| GET | `/api/runs/{id}/report.pdf` | owner | PDF report (`application/pdf`). |
| POST | `/api/compare` | owner of all | `{run_ids: [2–4 ids]}`, returns compatibility, assumption differences, decisions, initial conditions, outcomes with deltas, thresholds and consequence paths. |
| GET | `/api/dashboard` | session | Counts, recent scenarios and runs, activity, templates. |

## Scenario definition (shape)

```jsonc
{
  "title": "…", "description": "…", "assumptions": "one per line",
  "settings": { "duration": 12, "step_label": "week", "significance_pct": 20 },
  "variables": [{ "key": "cash", "name": "Cash", "unit": "₱", "kind": "stock",
                  "initial_value": 20000, "min_value": null, "max_value": null,
                  "per_step_change": 0, "estimate_low": null, "estimate_high": null,
                  "is_outcome": true, "description": "", "assumption": "",
                  "position": { "x": 0, "y": 0 } }],
  "relationships": [{ "key": "r1", "source": "weekly_profit", "target": "cash",
                      "polarity": "positive", "strength": 1, "strength_low": null, "strength_high": null,
                      "mode": "level", "delay": 0,
                      "condition": { "variable": "inventory", "operator": "gt", "value": 0, "compare_variable": null },
                      "description": "" }],
  "decisions": [{ "key": "d1", "name": "…", "description": "", "active": true,
                  "effects": [{ "variable": "restock", "operation": "add", "value": 400,
                                "start_step": 1, "end_step": null, "every": 3 }] }],
  "thresholds": [{ "key": "t1", "variable": "cash", "operator": "lt", "value": 0,
                   "severity": "critical", "label": "Cash shortfall" }]
}
```

Limits: up to 60 variables, 200 relationships, 30 decisions (20 effects each), 60 thresholds; duration 1–520 steps; delays 0–52; numbers must be finite with |x| ≤ 10¹². Unknown fields are rejected.
