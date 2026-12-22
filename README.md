<div align="center">

<img src="docs/images/banner.svg" alt="AFTERTRACE: Explore possibilities before they happen" width="100%">

<br>

<a href="https://aftertrace-black.vercel.app"><img alt="Live app" src="https://img.shields.io/badge/%E2%96%B6%20Try%20it%20live-aftertrace--black.vercel.app-2563EB?style=for-the-badge"></a>

<br><br>

<img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-172B4D?style=flat-square&logo=nextdotjs&logoColor=white">
<img alt="React 19" src="https://img.shields.io/badge/React-19-2563EB?style=flat-square&logo=react&logoColor=white">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-2563EB?style=flat-square&logo=typescript&logoColor=white">
<img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind-4-14B8A6?style=flat-square&logo=tailwindcss&logoColor=white">
<img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.168-14B8A6?style=flat-square&logo=fastapi&logoColor=white">
<img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-172B4D?style=flat-square&logo=python&logoColor=white">
<img alt="PostgreSQL on Neon" src="https://img.shields.io/badge/PostgreSQL-Neon-2563EB?style=flat-square&logo=postgresql&logoColor=white">
<br>
<img alt="Frontend on Vercel" src="https://img.shields.io/badge/Frontend-Vercel-172B4D?style=flat-square&logo=vercel&logoColor=white">
<img alt="API on Render" src="https://img.shields.io/badge/API-Render-172B4D?style=flat-square&logo=render&logoColor=white">
<img alt="Backend tests: 47 passing" src="https://img.shields.io/badge/backend%20tests-47%20passing-14B8A6?style=flat-square&logo=pytest&logoColor=white">
<img alt="E2E smoke: 9 checks" src="https://img.shields.io/badge/e2e%20smoke-9%20checks-14B8A6?style=flat-square&logo=playwright&logoColor=white">
<img alt="Installable PWA" src="https://img.shields.io/badge/PWA-installable-D97706?style=flat-square&logo=pwa&logoColor=white">

<br><br>

**[Features](#features)** · **[Screenshots](#screenshots)** · **[How it works](#how-it-works)** · **[Templates](#templates)** · **[Quick start](#quick-start)** · **[Deploy](#deploy)** · **[Docs](#docs)**

</div>

---

## 🧭 What is AFTERTRACE?

**AFTERTRACE is a consequence simulator for everyday decisions.** You describe a situation as *variables* and the *cause-and-effect relationships* between them. Then you switch decisions on and off and watch, step by step, what follows.

> [!NOTE]
> AFTERTRACE does **not** predict the future. It calculates what follows from *your* assumptions, so you can see them, question them and compare alternatives. Every number can be traced back to the rule that produced it. Nothing is random, and uncertainty is shown as an honest **assumption range**, never as a made-up probability.

<table>
<tr>
<td width="33%" valign="top">

### 🧩 Model
Draw variables and arrows on a causal graph. Give each arrow a polarity, a strength, a delay or a condition: *"if fatigue > 80, output drops"*.

</td>
<td width="33%" valign="top">

### ⚙️ Simulate
Apply decisions on a schedule. The engine runs step by step, enforces limits, flags thresholds, and explains **why** every value changed.

</td>
<td width="33%" valign="top">

### 🔀 Compare
Branch a scenario, change one decision, run it again, and put both futures side by side. Differences in assumptions are flagged first.

</td>
</tr>
</table>

---

<a id="screenshots"></a>

## 📸 A quick tour

All screenshots are from the live app, using the built-in **Negosyo (small store inventory)** template.

### Timeline explorer
One chart per variable (no confusing dual axes). Each chart shows the no-decision baseline (dashed), the assumption range (shaded), threshold lines and decision markers. Click any step to see exactly which rule moved each value.

<img src="docs/images/timeline.png" alt="Timeline explorer showing inventory and cash charts with baseline, assumption band and threshold lines, plus a step inspector" width="100%">

### Consequence graph
Trace a decision through the system. Arrow thickness shows total effect, the main paths are highlighted in blue, and node borders show threshold status with an icon and text. Select any node to see its explanation.

<img src="docs/images/consequence-graph.png" alt="Consequence graph from a restocking decision through inventory and profit to cash, with an inspector explaining the cash result" width="100%">

<table>
<tr>
<td width="50%" valign="top">

**🧩 Causal graph editor**<br>
<sub>Drag to connect variables; edit polarity, strength, delay and conditions. Cycles and broken references are flagged live.</sub>
<img src="docs/images/editor.png" alt="Causal relationship editor with variable inspector">

</td>
<td width="50%" valign="top">

**🔀 Side-by-side comparison**<br>
<sub>Two futures, one table: decisions, final values with ▲/▼ deltas, and which thresholds were crossed.</sub>
<img src="docs/images/compare-timeline.png" alt="Comparison of two runs with outcome deltas, threshold matrix and overlaid timeline">

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🎛️ Decisions**<br>
<sub>Add, multiply or set values from a start step, on a repeating schedule. Switch them on and off to build alternatives.</sub>
<img src="docs/images/decisions.png" alt="Decisions tab with toggles and scheduled effects">

</td>
<td width="50%" valign="top">

**💬 Plain-language explanations**<br>
<sub>Every variable gets a written summary of what drove it, with ranked contributions.</sub>
<img src="docs/images/explanations.png" alt="Explanations tab with ranked contribution bars">

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🏠 Dashboard**<br>
<sub>Recent scenarios, runs and activity. Only real data, with honest empty states when there's none.</sub>
<img src="docs/images/dashboard.png" alt="Dashboard with recent scenarios, simulation runs and activity">

</td>
<td width="50%" valign="top">

**📱 Works on your phone**<br>
<sub>Responsive down to 360 px, and installable as an app (PWA).</sub>
<img src="docs/images/mobile.png" alt="Simulation results and timeline on a phone">

</td>
</tr>
</table>

---

<a id="features"></a>

## ✨ What you can do

<details open>
<summary><b>🧩 Build scenarios</b></summary>

- Create, edit, **duplicate** and delete scenarios (with confirmation), or start from a template
- **Version history** for every save, with one-click restore
- **Live validation** as you type: errors block a run, warnings don't
- Conflict protection: you're warned if the scenario changed in another tab
- An accessible **list editor** alongside the visual graph

</details>

<details>
<summary><b>🕸️ Map cause and effect</b></summary>

- Variables are **stocks** (they accumulate, like cash) or **flows** (recalculated each step, like weekly sales)
- Relationships have **polarity** (+/−), **strength** (with an optional low/high range), **level or change** mode, **delays**, and **conditions** that compare against a constant or another variable
- **Min/max constraints**, with an event recorded every time a limit is applied
- Validation catches same-step **cycles**, **self-references**, missing variables and out-of-range values

</details>

<details>
<summary><b>⚙️ Simulate, deterministically</b></summary>

- Decisions **add**, **multiply** or **set** values from a start step to an end step, optionally every *n* steps
- **Warning and critical thresholds**, recording when each is crossed and when it recovers
- Every run is compared automatically with a **no-decision baseline**
- **Assumption ranges**: the model is rerun with all estimates at their low and at their high bounds
- Every run stores a **frozen copy** of its inputs, so results stay reproducible after edits

</details>

<details>
<summary><b>📊 Understand the results</b></summary>

- **Timeline explorer** with a step inspector and a **table view** of every value
- **Consequence graph** from decision to variable to outcome, with a node inspector
- **Explanations** with ranked drivers, and a filterable **event log**
- **PDF report** with starting conditions, decisions, assumptions, methodology, relationships, timeline charts, results, threshold violations, explanations and limitations

</details>

<details>
<summary><b>🔐 Accounts and security</b></summary>

- Passwords hashed with **Argon2id** and never stored in plain text
- **HttpOnly, Secure, SameSite** session cookies; the database stores only an HMAC of each token
- **CSRF** header check on every write, **CORS** allow-list, and **login throttling** per IP + email and per email
- **Server-side ownership checks** on every scenario and run (other users' data returns 404)
- Changing your password signs out your other sessions, and you can delete your account permanently

</details>

---

<a id="how-it-works"></a>

## 🧠 How the engine thinks

Each time step follows the same transparent order. There are no hidden weights and no randomness.

```mermaid
flowchart LR
    S0([Step t−1 values]):::past --> A[Stocks carry over<br/>flows reset to baseline]:::step
    A --> B[Apply relationships<br/>in dependency order]:::step
    B --> C[Apply scheduled<br/>decisions]:::decision
    C --> D[Hold within<br/>min / max]:::warn
    D --> E[Check thresholds<br/>record events]:::warn
    E --> S1([Step t values]):::ok
    S1 -. next step .-> A

    classDef past fill:#E8EEF5,stroke:#D5DFEA,color:#172B4D
    classDef step fill:#FFFFFF,stroke:#2563EB,color:#172B4D
    classDef decision fill:#2563EB,stroke:#2563EB,color:#FFFFFF
    classDef warn fill:#FFF7ED,stroke:#D97706,color:#172B4D
    classDef ok fill:#F0FDFA,stroke:#14B8A6,color:#172B4D
```

Every amount added in each stage is recorded, which is what powers the step inspector, the consequence graph and the written explanations. Full details are in **[docs/METHODOLOGY.md](docs/METHODOLOGY.md)**.

### Architecture

```mermaid
flowchart LR
    U([🧑 Browser / installed PWA]):::user -->|HTTPS| V[Next.js 16 on Vercel<br/>UI · /api rewrite]:::front
    V -->|/api/* proxied<br/>first-party cookie| R[FastAPI on Render<br/>engine · auth · PDF]:::back
    R -->|SQLAlchemy + Alembic| N[(PostgreSQL on Neon)]:::db

    classDef user fill:#E8EEF5,stroke:#D5DFEA,color:#172B4D
    classDef front fill:#FFFFFF,stroke:#2563EB,color:#172B4D
    classDef back fill:#2563EB,stroke:#2563EB,color:#FFFFFF
    classDef db fill:#F0FDFA,stroke:#14B8A6,color:#172B4D
```

The browser only ever talks to the Next.js app. `/api/*` is proxied to the backend, so the session cookie is first-party and JavaScript never sees it. The database URL and secrets live only on the backend host.

---

<a id="templates"></a>

## 🌏 Five starter worlds

Each template is a complete, validated model with documented assumptions. Use one, then change anything.

| | Template | Horizon | What it explores |
|:-:|---|:-:|---|
| 🎓 | **Estudyante**: Student Workload | 10 weeks | Study hours, deadlines, rest and other commitments vs. **course completion** and **fatigue** |
| 🏠 | **Panimalay**: Household Budget | 12 months | Spending and saving choices vs. **cash**, **savings** and an **emergency fund** (₱) |
| 🏪 | **Negosyo**: Small Store Inventory | 16 weeks | Restocking and purchasing policy vs. **stock levels**, **lost sales** and **cash** |
| ♻️ | **Kalikupan**: Community Waste | 18 months | Recycling, collection capacity and generation vs. **uncollected waste** and **landfill use** |
| 📋 | **Proyekto**: Project Deadline | 20 weeks | Team size, blockers, scope and deadlines vs. **progress**, **delay** and **crunch** |

<sub>Template coefficients are illustrative assumptions, not measured data, and each template says so in its notes.</sub>

---

## 🎨 Design: Signal Blue

A calm, light interface: thin 1 px borders, 8–10 px radii, Inter for text and JetBrains Mono for numbers. No glows, gradients or glassmorphism.

<img src="docs/images/palette.svg" alt="Signal Blue colour palette" width="100%">

Charts follow accessibility rules: one axis per chart, a legend and direct labels, a table view, and status colours reserved for status only.

---

<a id="quick-start"></a>

## 🚀 Run it locally

> **Needs:** Python 3.12 · Node.js 20+ (tested on Node 24)

```bash
# 1️⃣  Backend: FastAPI on http://127.0.0.1:8000
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env             # defaults to a local SQLite file
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

```bash
# 2️⃣  Frontend: Next.js on http://localhost:3000 (second terminal)
cd frontend
npm install
cp .env.example .env.local       # BACKEND_URL=http://127.0.0.1:8000
npm run dev
```

Open **http://localhost:3000**, create an account and pick a template. 🎉

<details>
<summary><b>🧪 Running the tests</b></summary>

```bash
# Backend: 47 engine + API tests (SQLite by default)
cd backend && python -m pytest -q
# …or against Postgres
DATABASE_URL=postgresql://user:pass@host/db python -m pytest -q

# Frontend: lint, types, production build
cd frontend && npm run lint && npm run typecheck && npm run build

# Browser smoke test (9 checks): needs the backend and `npm run start` running,
# plus Chrome or Edge
BROWSER_PATH="/path/to/chrome" npm run test:e2e
```

</details>

---

<a id="deploy"></a>

## ☁️ Deploy your own

| Piece | Host | Notes |
|---|---|---|
| 🗄️ Database | **[Neon](https://neon.tech)** | Copy the **pooled** connection string and keep `sslmode=require` |
| ⚙️ API | **[Render](https://render.com)** | `render.yaml` blueprint included (also `Dockerfile` and `Procfile`). Migrations run on every start |
| 🖥️ Frontend | **[Vercel](https://vercel.com)** | Set Root Directory to `frontend` and add `BACKEND_URL` |

<details>
<summary><b>Step by step</b></summary>

1. **Neon:** create a project and database, then copy the pooled connection string.
2. **Render:** choose **New → Blueprint** and select this repo. It creates `aftertrace-api` (root `backend/`, health check `/api/health`) and generates `SESSION_SECRET`. When asked, enter `DATABASE_URL` and `CORS_ORIGINS`.
3. Check that `https://<your-service>.onrender.com/api/health` returns `{"status":"ok","database":true}`.
4. **Vercel:** import the repo, set **Root Directory** to `frontend`, and add `BACKEND_URL` = your Render URL. The build fails on purpose if it's missing.
5. Add your Vercel domain to `CORS_ORIGINS` on Render.

</details>

<details>
<summary><b>🔑 Environment variables</b></summary>

| Variable | Where | Required | Notes |
|---|---|:-:|---|
| `BACKEND_URL` | **Vercel** | ✅ | Public backend URL, e.g. `https://aftertrace-api.onrender.com` |
| `ENVIRONMENT` | backend | ✅ | `production` enforces Postgres, a strong secret and Secure cookies, and hides `/api/docs` |
| `DATABASE_URL` | backend | ✅ | Neon pooled URL with `sslmode=require` (`postgres://` is converted automatically) |
| `SESSION_SECRET` | backend | ✅ | ≥ 32 random characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `CORS_ORIGINS` | backend | ⭐ | Your Vercel URL(s), comma-separated |
| `SESSION_TTL_DAYS` · `COOKIE_*` · `LOGIN_RATE_LIMIT` · `DB_POOL_SIZE` · `DB_MAX_OVERFLOW` | backend | – | See [`backend/.env.example`](backend/.env.example) |

The templates are [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example). Neither contains real credentials, and `.env` files are git-ignored.

</details>

---

## 🗂️ Project structure

```
aftertrace/
├── 🐍 backend/                FastAPI · SQLAlchemy · Alembic
│   ├── app/engine/            validate.py + simulate.py: the deterministic engine
│   ├── app/routers/           auth · scenarios · runs/compare/dashboard · templates
│   ├── app/services/          persistence · runs · comparison · PDF report
│   ├── app/templates_data.py  the five starter templates
│   ├── alembic/               database migrations
│   └── tests/                 47 pytest tests
├── ⚛️ frontend/               Next.js 16 · React 19 · Tailwind 4
│   ├── src/app/               pages (dashboard, scenarios, simulations, compare, …)
│   ├── src/components/        UI kit · editor/ (graph + forms) · results/ (timeline, graph)
│   ├── public/                icons + service worker
│   └── e2e/smoke.mjs          browser smoke test
├── 📚 docs/                   API.md · openapi.json · METHODOLOGY.md · images/
└── ☁️ render.yaml             Render blueprint
```

---

<a id="docs"></a>

## 📚 Documentation

| | |
|---|---|
| 🧠 **[Methodology](docs/METHODOLOGY.md)** | Calculation order, baseline, assumption ranges, validation rules, limitations |
| 🔌 **[API reference](docs/API.md)** | Every endpoint, with auth, CSRF and error conventions |
| 📄 **[OpenAPI schema](docs/openapi.json)** | Machine-readable schema exported from the app |

---

## ⚠️ Known limitations

- 🧮 The model is **linear within each condition**: real systems can saturate or behave non-linearly.
- 🎲 Assumption ranges show what happens with **all estimates at their bounds together**. They aren't probabilities, and real outcomes can fall outside them.
- 🌙 **Light mode only**, for now.
- 📴 Offline, the PWA shows an offline page; simulations need a connection.
- 🧊 On Render's free plan the API **sleeps when idle**, so the first request can take 30–60 s.
- 🔒 Login throttling is in-memory per backend instance; use a shared store such as Redis if you scale out.

<div align="center">

<br>

<img src="frontend/public/icons/icon.svg" width="40" alt="AFTERTRACE logo">

**AFTERTRACE** · *Explore possibilities before they happen.*

</div>
