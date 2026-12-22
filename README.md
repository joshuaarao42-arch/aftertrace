# AFTERTRACE

**Explore possibilities before they happen.**

AFTERTRACE is a consequence simulation platform. You describe a situation as variables and cause-and-effect relationships, choose decisions, and AFTERTRACE calculates step by step what follows from those assumptions. It shows the timeline, a consequence graph, threshold violations, explanations, and side-by-side comparisons of alternative branches, and it exports PDF reports.

The engine is deterministic and rule-based. Results show what follows from your assumptions; they are **not** predictions, and nothing is randomly generated. Uncertainty is shown as an *assumption range* (all estimates at their low or high bounds), never as a probability. See [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Features

* **Scenario builder** with create, edit, duplicate and delete (with confirmation), version history with restore, live validation, and a conflict warning if a scenario was changed in another tab.
* **Causal relationship editor** (React Flow) to add, connect, edit and delete variables and relationships, with polarity, strength and strength range, level/change mode, delays, conditions and descriptions. It flags cycles, missing references and self-references, and has an accessible list editor as an alternative to the graph.
* **Decisions** that add, multiply or set values on a schedule. **Thresholds** (warning/critical) and **min/max constraints**.
* **Branching**: branch a scenario without changing the original; families of branches are grouped, and you can compare their latest runs.
* **Timeline explorer**: one chart per variable (no dual axes), each showing the no-decision baseline, the assumption band, threshold lines, decision markers and threshold-crossing markers, with a step inspector that shows exactly what changed each value, and a table view.
* **Consequence graph**: decision → variable → outcome, with edge thickness by total effect, main paths highlighted, and node status shown as text and border (within / warning / critical). Its inspector shows previous and current values, applied rules, connections and explanations.
* **Comparison** of 2–4 runs, which flags incompatible or differing assumptions first.
* **Five templates**: Estudyante, Panimalay, Negosyo, Kalikupan and Proyekto.
* **Dashboard** with only real data (empty states when there is none). **PDF reports** cover every section the specification lists.
* **Accounts**: Argon2id password hashing, HttpOnly session cookies stored as HMAC hashes, CSRF header check, login throttling, server-side ownership checks, account deletion.
* **Installable PWA**: manifest, icons, standalone display, service worker with an honest offline page (simulations need a connection).

## Project structure

```
aftertrace/
├── backend/                 FastAPI + SQLAlchemy + Alembic (Python 3.12)
│   ├── app/
│   │   ├── engine/          validate.py, simulate.py: the deterministic engine
│   │   ├── routers/         auth, scenarios, runs/compare/dashboard, templates
│   │   ├── services/        scenario persistence, runs, comparison, PDF report
│   │   ├── schemas/         Pydantic models (scenario definition, API inputs)
│   │   ├── fonts/           DejaVu fonts for the PDF (₱ support), with licence
│   │   ├── templates_data.py  the five templates
│   │   ├── models.py, db.py, config.py, security.py, deps.py, main.py
│   ├── alembic/versions/0001_initial_schema.py
│   ├── tests/               pytest: engine + API (46 tests)
│   ├── requirements.txt, requirements-dev.txt, Dockerfile, Procfile, .env.example
├── frontend/                Next.js 16 (App Router) + React 19 + Tailwind 4
│   ├── src/app/             pages: landing, auth, (app)/dashboard, scenarios, templates,
│   │                        simulations, compare, reports, settings, offline, manifest
│   ├── src/components/      UI kit, header, editor/ (graph + forms), results/ (timeline, graph)
│   ├── src/lib/             API client, types, formatting, hooks
│   ├── public/              icons, service worker
│   ├── e2e/smoke.mjs        browser smoke test
│   ├── vercel.json, .env.example
├── docs/                    API.md, openapi.json, METHODOLOGY.md
└── render.yaml              Render blueprint for the backend
```

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16.5, React 19.3, TypeScript, Tailwind CSS 4.3, @xyflow/react 13, Recharts 3, framer-motion |
| Backend | Python 3.12, FastAPI 0.168, SQLAlchemy 2.1, Alembic 1.20, Pydantic 2, argon2-cffi, ReportLab 5 |
| Database | PostgreSQL (Neon) in production; SQLite for local development and tests |
| Hosting | Frontend on Vercel; backend on any Python/Docker host (Render blueprint included). The backend is not designed to run on Vercel. |

## How the pieces connect

The browser only talks to the Next.js app. `next.config.ts` rewrites `/api/*` to `${BACKEND_URL}/api/*`, so the session cookie is first-party on the Vercel domain and JavaScript never sees it. The database URL and session secret live only on the backend host.

## Environment variables

| Variable | Where | Required | Notes |
|---|---|---|---|
| `BACKEND_URL` | **Vercel** (frontend) | yes on Vercel | Public URL of the backend, e.g. `https://aftertrace-api.onrender.com`. The build fails on Vercel if it's missing. |
| `ENVIRONMENT` | backend host | yes | `production` in production. This enforces Postgres, a strong secret and Secure cookies, and hides `/api/docs`. |
| `DATABASE_URL` | backend host | yes | Neon pooled connection string with `sslmode=require`. |
| `SESSION_SECRET` | backend host | yes | ≥ 32 random characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `CORS_ORIGINS` | backend host | recommended | Your Vercel URL(s), comma-separated. |
| `SESSION_TTL_DAYS`, `COOKIE_SECURE`, `COOKIE_DOMAIN`, `COOKIE_SAMESITE`, `LOGIN_RATE_LIMIT`, `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | backend host | optional | See `backend/.env.example`. |

Templates: [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example). Neither contains real credentials, and `.env` files are git-ignored.

## Local installation

Requirements: Python 3.12, Node.js 20+ (tested with Node 24).

```bash
# Backend
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env              # defaults use a local SQLite file
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd frontend
npm install
cp .env.example .env.local        # BACKEND_URL=http://127.0.0.1:8000
npm run dev                       # http://localhost:3000
```

The service worker registers only in production builds (`npm run build && npm run start`).

## Tests

```bash
cd backend && python -m pytest -q                 # engine + API tests
# Optionally against Postgres: DATABASE_URL=postgresql://… python -m pytest -q

cd frontend
npm run lint && npm run typecheck && npm run build
# Browser smoke test (needs backend + `npm run start` running, and Chrome/Edge):
BROWSER_PATH="/path/to/chrome" npm run test:e2e
```

## Database setup (Neon)

1. Create a Neon project and database (for example `aftertrace`).
2. Copy the **pooled** connection string (it contains `-pooler`) and keep `?sslmode=require`.
3. Set it as `DATABASE_URL` on the backend host. `postgres://` and `postgresql://` URLs are converted to the psycopg 3 driver automatically.
4. Run migrations with `alembic upgrade head`. The Render, Docker and Procfile start commands already do this on every deploy.

## Deploying

### Backend (Render, using the included `render.yaml`)

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint** and select the repository. It creates `aftertrace-api` with root `backend/`, health check `/api/health`, and a generated `SESSION_SECRET`.
3. Enter `DATABASE_URL` (Neon) and `CORS_ORIGINS` (your Vercel URL) when prompted.
4. After deploy, `https://<your-service>.onrender.com/api/health` should return `{"status":"ok","database":true}`.

Other hosts: use `backend/Dockerfile` (Fly.io, Railway, Cloud Run…) or `backend/Procfile`. Any host works if it runs Python 3.12 as a long-lived process, sets the variables above, and runs `alembic upgrade head` before starting.

### Frontend (Vercel)

1. Import the repository in Vercel and set **Root Directory** to `frontend` (framework: Next.js).
2. Add `BACKEND_URL` = your backend's public URL (Production and Preview).
3. Deploy. Then add the Vercel domain to the backend's `CORS_ORIGINS`.

## Uploading to GitHub

```bash
cd aftertrace
git init
git add .
git status          # check that no .env, *.db, .venv or node_modules appear
git commit -m "Initial AFTERTRACE commit"
git branch -M main
git remote add origin https://github.com/<you>/aftertrace.git
git push -u origin main
```

## Security notes

* Passwords are hashed with Argon2id and rehashed automatically if the parameters change. Plaintext is never stored or logged.
* Session tokens are 256-bit random values. The database stores only HMAC-SHA256(token, `SESSION_SECRET`). Cookies are HttpOnly and SameSite=Lax, Secure in production, and changing the password revokes other sessions.
* Mutating requests require the `X-AfterTrace-Client` header (CSRF). CORS is limited to `CORS_ORIGINS`. Every scenario and run query is filtered by owner.
* Responses send `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options` headers, and API responses are not cached.

## Known limitations

* Login throttling is in-memory per backend process. If you run several instances, move it to a shared store such as Redis.
* Only light mode is implemented (dark mode was optional and is not included).
* Offline, the PWA shows an offline page and cached static assets. Editing and simulation need a connection.
* Template coefficients are illustrative assumptions, not calibrated data.
