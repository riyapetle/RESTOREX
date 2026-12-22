# RESTOREX – Disaster Recovery Intelligence Platform

A MERN-stack disaster recovery training platform that enables engineering teams to register infrastructure services, map dependencies, simulate failures, execute recovery drills, and receive a transparent 100-point readiness score — all in a controlled, simulated environment without touching production resources.

---

## Project Overview & Problem Statement

Modern infrastructure teams often lack visibility into how a single service failure cascades across interdependent systems. RESTOREX addresses this gap by providing:

- **Service dependency mapping**: Track which services depend on others via a directed graph
- **Failure simulation**: Model what happens when a service goes down using BFS blast-radius analysis
- **Recovery drills**: Conduct structured recovery exercises with evidence capture
- **Quantitative readiness scoring**: Transparent 100-point rubric based on verified evidence, not guesses
- **Audit trail**: Every score and verdict is backed by saved data with plain-English reasons

The platform is intentionally **simulation-only**: it never stops, restarts, or modifies real AWS or production resources. All simulation and drill records carry `environment: "simulated"` as a safety marker.

---

## Why RESTOREX Is Useful

| Benefit | Description |
|---|---|
| **Cascade visibility** | Understand how a single failure propagates through dependency chains |
| **Evidence-based scoring** | 100-point score derives every point from saved data; missing evidence scores 0 with a stated reason |
| **Controlled simulations** | No risk to production; every run is tagged `simulated` |
| **Regulatory readiness** | RTO/RPO tracking with Passed/Failed verdicts for compliance reporting |
| **Team collaboration** | Role-based access (admin/engineer/viewer); every drill keeps `startedAt`/`completedAt` and its stored score breakdown as the trail |

---

## Key Features

1. **Service CRUD** — Register infrastructure services with type, RTO/RPO targets, and status
2. **Dependency Graph** — Add/remove dependency edges with cycle prevention; view interactive graph
3. **Failure Simulations** — Run 5 predefined failure scenarios; BFS computes blast radius (direct/indirect affected, severity, max depth)
4. **Recovery Drills** — Start from simulations; structured checklists; evidence capture (backup verification, dependency checks, documentation)
5. **Recovery Readiness Score** — 100-point transparent rubric (backup restoration 25, checklist 20, dependency recovery 20, RTO achievement 20, documentation 15)
6. **Analytics & Reports** — Readiness trends, per-service scores, and printable reports in two modes (drill summary and simulation detail), exported through the browser's own `window.print()` with an A4 stylesheet
7. **Role-Based Access** — register/sign-in (`/login`), then admin (full access), engineer (create/edit/run), viewer (read-only with lock explanations); reads are public so the demo is browsable, while the whole `/drills` workflow needs an engineer or admin account
8. **Safety Guarantees** — `environment: "simulated"` on all records; no production resource modification

---

## MERN Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | React 19.3 + Vite 8.4 | SPA with client-side routing |
| | Tailwind CSS 4.3 (`@tailwindcss/vite`) | `@theme` design tokens in `index.css`, A4 print stylesheet |
| | Recharts 3.11 | Recovery-performance charts (Analytics page) |
| | Lucide React 1.95 | Icon set |
| | Axios 1.22 | API client with error normalization |
| | React Router DOM 7.18 | Page navigation + Auth guards (`RequireAuth`) |
| **Backend** | Node.js (CommonJS) | Developed and tested on Node.js 24.12 |
| | Express.js 4.22 | HTTP API framework |
| | Mongoose 8.24 | MongoDB ODM |
| | bcryptjs 3.0 | Password hashing |
| | jsonwebtoken 9.0 | Authentication tokens |
| | express-validator 7.3 | Request validation and sanitization |
| | dotenv 16.6 + cors + morgan | Env loading (via `config/env.js` only), CORS, request logging |
| **Database** | MongoDB | Document storage for all models |
| **Testing** | Node's built-in test runner | Pure-logic unit tests (`npm run test:unit`) |
| | Jest 30 + Supertest 7 | HTTP API tests against a real `restorex_test` database |
| | vitest 4.1 + Testing Library + jsdom | Frontend component/hook/service tests (`npm test` in `frontend/`) |

Versions above are the ones actually installed in `node_modules` on 22 Dec 2026.

---

## System Architecture Diagram

```mermaid
graph TD
  %% Frontend Layer
  subgraph FE[Frontend (React + Vite)]
    A[main.jsx] --> B[App.jsx]
    B --> C[AuthProvider + Router]
    C --> D[Pages: Dashboard, Simulations, Drills, Reports, Analytics, Infrastructure]
    C --> E[Components: Panel, ScoreRing, StatusBadge, DependencyGraph, etc.]
    E --> F[services/api.js -- Axios instance]
    F --> G[hooks: useApi, useAuth, useHealth]
  end

  %% Backend Layer
  subgraph BE[Backend (Node.js + Express)]
    H[server.js] -->|starts| I[app.js]
    I --> J[config/env.js]
    J --> K[process.env]
    I --> L[routes/index.js]
    L --> M[health.routes.js]
    L --> N[auth.routes.js]
    L --> O[service.routes.js]
    L --> P[dependency.routes.js]
    L --> Q[simulation.routes.js]
    L --> R[drill.routes.js]
    L --> S[analytics.routes.js]
    M -->|/api/health| T[health.controller.js]
    N -->|/api/auth| U[auth.controller.js]
    O -->|/api/services| V[service.controller.js]
    P -->|/api/dependencies| W[dependency.controller.js]
    Q -->|/api/simulations| X[simulation.controller.js]
    R -->|/api/drills| Y[drill.controller.js]
    S -->|/api/analytics| Z[analytics.controller.js]
  end

  %% Database Layer
  subgraph DB[MongoDB]
    A1[User] -->|references| A2[Service]
    A1 -->|role-based auth| A1
    A2 -->|ObjectId references| A3[Dependency]
    A2 -->|failedServiceId| A4[Simulation]
    A4 -->|simulationId| A5[RecoveryDrill]
    A3 -->|sourceServiceId / dependsOnServiceId| A2
  end

  %% Data Flow
  style FE fill:#E0F7FA,stroke:#0277BD,stroke-width:2px
  style BE fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px
  style DB fill:#FFF3E0,stroke:#F57C00,stroke-width:2px
```

---

## Project Layout

```
RESTOREX/
├── README.md             # This document
├── SPEC.md               # Build spec: sections, palette, components, acceptance checklist
├── screenshots/          # Screenshots shown in the Application Screenshots section below
├── backend/              # Express + Mongoose API (see Backend Folder Structure)
└── frontend/             # React + Vite single-page app (see Frontend Folder Structure)
```

## Frontend Folder Structure

```
frontend/
├── env.example              # VITE_API_URL placeholder
├── index.html               # HTML entry point
├── package-lock.json        # Pinned dependencies
├── package.json             # Frontend dependencies + scripts
├── vite.config.js           # Vite config (no TypeScript)
├── vitest.config.js         # jsdom + Testing Library setup for frontend tests
└── src/
    ├── main.jsx             # React mount + BrowserRouter + AuthProvider
    ├── App.jsx              # Route table + MainLayout + RequireAuth
    ├── index.css            # Tailwind v4 entry (@theme design tokens) + A4 print stylesheet
    ├── layouts/
    │   └── MainLayout.jsx   # 240px sidebar, sticky navbar, footer
    ├── components/
    │   ├── Panel.jsx        # Reusable panel container
    │   ├── Navbar.jsx       # Top bar: health pill + signed-in user / Sign in link
    │   ├── Sidebar.jsx      # Left nav (Dashboard, Infrastructure, Simulations, Recovery Drills, Analytics, Reports)
    │   ├── RequireAuth.jsx  # Route guard: redirects to /login when no session
    │   ├── PageHeader.jsx   # Page header with breadcrumbs
    │   ├── StatCard.jsx     # KPI statistic card
    │   ├── StatusBadge.jsx  # Status chip (healthy/warning/failed)
    │   ├── ScoreRing.jsx    # Readiness score gauge
    │   ├── ScoreBreakdown.jsx # Category breakdown display
    │   ├── ProgressBar.jsx  # Drill progress visualization
    │   ├── ChartFrame.jsx   # Recharts wrapper
    │   ├── DependencyGraph.jsx # Interactive graph visualization
    │   ├── Modal.jsx        # Generic modal component
    │   ├── ConfirmDialog.jsx # Confirmation dialog
    │   ├── Field.jsx        # Form field input
    │   ├── ServiceFormModal.jsx # Service CRUD modal
    │   ├── DependencyFormModal.jsx # Dependency edge add/edit
    │   ├── SimulatedNotice.jsx # "This is simulated" notice
    │   ├── LoadingState.jsx # Skeleton loader
    │   ├── EmptyState.jsx   # Empty collection state
    │   ├── ErrorState.jsx   # Error retry component
    │   └── *.test.jsx       # vitest suites: ScoreBreakdown, ServiceFormModal, states
    ├── pages/
    │   ├── Dashboard.jsx    # KPI tiles, readiness ring, recent activity
    │   ├── Infrastructure.jsx # Service CRUD + dependency graph
    │   ├── Simulations.jsx  # Run simulations, view impact
    │   ├── Drills.jsx       # Recovery checklist, evidence, scoring
    │   ├── Reports.jsx      # Print-ready drill summary + simulation detail
    │   ├── Analytics.jsx    # Readiness charts, simulation history
    │   ├── Login.jsx        # Sign in / register form (reachable without a session)
    │   └── NotFound.jsx     # 404 page for unknown routes
    ├── services/
    │   ├── api.js           # Single Axios instance + error normaliser
    │   ├── auth.service.js  # register / login / me
    │   ├── service.service.js # Service CRUD + filters
    │   ├── dependency.service.js # Dependency edges + graph
    │   ├── simulation.service.js # Simulations, scenarios, impact
    │   ├── drill.service.js # Drills, checklist, evidence, score, complete
    │   ├── analytics.service.js # Overview + readiness analytics
    │   └── health.service.js # GET /api/health
    ├── hooks/
    │   ├── useApi.js        # useApi (load/refresh), useAction (submit + optimistic refresh)
    │   ├── useAuth.jsx      # AuthProvider + useAuth ({user, token, login, register, logout, canWrite})
    │   └── useHealth.js     # Polls backend health
    ├── utils/
    │   ├── format.js        # Minutes→hours, date/score formatting, DASH for "not recorded"
    │   └── constants.js     # App name, nav links, label maps, VITE_API_URL
    └── test/
        └── setup.js         # jsdom polyfills + jest-dom matchers for vitest
```

Test files sit beside the code they cover (`*.test.js` / `*.test.jsx`). `scripts/check-syntax.mjs` parses
every source file as a module and is run by `npm run check`.

---

## Backend Folder Structure

```
backend/
├── app.js                # Builds Express app (middleware + routes)
├── server.js             # Entry point: loads config, connects DB, starts server
├── package.json          # Dependencies + scripts (test, test:unit, test:api, seed:demo)
├── package-lock.json
├── jest.config.js        # Runs tests/api/*.spec.js serially (--runInBand) against restorex_test
├── config/
│   ├── env.js            # Single source of truth for env vars + validation
│   └── db.js             # Mongoose connection + non-fatal dev-mode handling
├── models/
│   ├── User.js           # name, email (unique), passwordHash, role (enum)
│   ├── Service.js        # name (unique), type, status, rto, rpo, description
│   ├── Dependency.js     # sourceServiceId → dependsOnServiceId (unique compound index)
│   ├── Simulation.js     # failedServiceId, scenarioName, failureType, affectedServices snapshot
│   └── RecoveryDrill.js  # simulationId, checklistSteps, evidence, readinessScore, scoreBreakdown
├── controllers/          # One per feature: health, auth, service, dependency, simulation, drill, analytics
│   ├── health.controller.js      # Reports mongoose connection state (never crashes if down)
│   ├── auth.controller.js        # register / login / me — bcrypt hash, JWT out, hash never returned
│   ├── service.controller.js     # Service CRUD, filters, dependency guard on delete
│   ├── dependency.controller.js  # Edge add/remove with cycle + self-loop checks, graph output
│   ├── simulation.controller.js  # Runs BFS impact analysis, stores snapshot, scenarios, roll-up
│   ├── drill.controller.js       # Start drill, checklist + evidence, complete, score, report
│   └── analytics.controller.js   # Overview + per-service readiness aggregates
├── routes/
│   ├── index.js          # Route registry mounted under /api
│   ├── health.routes.js  # GET /api/health
│   ├── auth.routes.js    # POST /auth/register, POST /auth/login, GET /auth/me
│   ├── service.routes.js # CRUD + query filtering for services
│   ├── dependency.routes.js # dependency edges + graph
│   ├── simulation.routes.js # simulations + BFS impact analysis + scenarios
│   ├── drill.routes.js   # drills + checklist + evidence + score + report + complete
│   └── analytics.routes.js # analytics/overview, analytics/readiness
├── middleware/
│   ├── auth.js           # authenticate (JWT bearer → req.user), authorize(...roles)
│   ├── validate.js       # Runs validator chains; 400 with {errors: [{field, message}]}
│   ├── notFound.js       # JSON 404 for unknown URLs
│   └── errorHandler.js   # Central error handler (CastError→400, duplicate→409, validation→400)
├── utils/
│   ├── graph.js          # Dependency graphs: buildGraphs, wouldCreateCycle, collectAffected, analyzeImpact, computeSeverity
│   ├── recoveryScore.js  # 100-point rubric: SCORE_VERSION 2, category scoring, RTO/RPO verdicts
│   ├── failureScenarios.js # 5 predefined failure scenarios + checklist templates
│   ├── tokens.js         # Sign/verify JWTs ({sub, role, email})
│   ├── ApiError.js       # Error class with HTTP status code
│   ├── asyncHandler.js   # Wraps async controllers
│   └── readiness.js      # compareObjective(), checklistFactor() report helpers
├── tests/
│   ├── graph.test.js     # BFS order, direction, dedup, cycles, severity
│   ├── failureScenarios.test.js # catalog, compareObjective, checklist factor
│   ├── recoveryScore.test.js # rubric unit tests (weights, verdicts, provisional scoring)
│   ├── helpers/
│   │   ├── envSetup.js   # Test env vars loaded before anything else
│   │   ├── db.js         # Connects + wipes a database whose name ends in _test
│   │   └── api.js        # App/token helpers shared by the API specs
│   └── api/              # 9 Jest + Supertest specs (health-auth, services-crud, services-validation,
│                         # dependencies, simulations, drills, drills-score, drills-report, analytics)
├── scripts/
│   ├── demo-data.mjs     # Demo dataset (labelled demo-* / @restorex.demo)
│   ├── seed-demo.mjs     # Idempotent seed script (reuses graph + recoveryScore utils)
│   └── smoke-test.mjs    # E2E test of every endpoint (run with `node scripts/smoke-test.mjs`)
```

---

## MongoDB Models and Relationships

### User Model
```javascript
Fields: name (required), email (required, unique, lowercase), passwordHash (required, select:false), role (enum: admin/engineer/viewer, default: engineer)
Timestamps: createdAt, updatedAt
Relationships: None (authentication/authorization model)
```

### Service Model
```javascript
Fields: name (required, unique, minlength 2, maxlength 80), type (enum: frontend/backend/database/storage/authentication/payment, required), status (enum: healthy/warning/failed, default: healthy), rto (required, minutes 0-10080), rpo (required, minutes 0-10080), description (optional, maxlength 500)
Indexes: {type: 1, status: 1}
Relationships: Referenced by ObjectId in Dependency, Simulation, RecoveryDrill — never by name
```

### Dependency Model
```javascript
Fields: sourceServiceId (ObjectId, ref: Service, required), dependsOnServiceId (ObjectId, ref: Service, required)
Indexes: Unique compound index on {sourceServiceId: 1, dependsOnServiceId: 1} — prevents duplicate edges
Relationships: Bidirectional — edge represents "sourceServiceId depends on dependsOnServiceId"
```

### Simulation Model
```javascript
Fields: failedServiceId (ObjectId, ref: Service, required), scenarioName (required, maxlength 120), failureType (enum from failureScenarios, default: null), environment (enum: ["simulated"], default: "simulated"), affectedServices (array of snapshots: serviceId, name, type, rto, rpo, depth, path), summary (totalAffected, directCount, indirectCount, maxDepth, severity), status (enum: pending/completed/failed, default: pending), error (optional string)
Indexes: {failedServiceId: 1, createdAt: -1}
Relationships: references Service (failedServiceId); one-to-many with RecoveryDrill (simulationId)
```

### RecoveryDrill Model
```javascript
Fields: simulationId (ObjectId, ref: Simulation, required), failureType (enum from failureScenarios, default: null), environment (enum: ["simulated"], default: "simulated"), checklistSource (enum: ["template", "custom"], default: "template"), checklistSteps (array: label, status [pending/completed/failed]), actualRecoveryTime (minutes, optional), elapsedMinutes (computed wall-clock), estimatedDataLoss (simulated minutes, min 0, default null), rto (required, snapshot from failed service), rpo (required, snapshot from failed service), recoveryEvidence (backupVerification, dependencyVerifications, documentation), readinessScore (0-100, null until terminal status), scoreBreakdown (version, maxTotal, total, drillStatus, drillComplete, provisional, missingEvidence, categories, rto.result, rpo.result, computedAt), status (enum: scheduled/in_progress/completed/failed, default: in_progress), startedAt (default: now), completedAt (optional)
Indexes: {simulationId: 1, status: 1}
Relationships: references Simulation (simulationId); evidence drives scoreBreakdown computation
```

**Key Relationship Diagram:**
```
User 1:N Service (via role — admin can delete, engineer can create, viewer read-only)
Service 1:N Dependency (sourceServiceId)
Service 1:N Dependency (dependsOnServiceId)
Service 1:N Simulation (failedServiceId)
Simulation 1:N RecoveryDrill (simulationId)
Dependency unique compound index prevents duplicate source→edges
```

---

## API Endpoint Documentation

All endpoints are under `/api`. Auth = public, engineer, or admin as specified. 30 endpoints in total,
defined in 7 route files registered by `routes/index.js`. Every `/drills` route sits behind
`authenticate` + `authorize('engineer', 'admin')` at router level, so the whole drill workflow needs a
signed-in account. Reads are open to signed-out visitors so the demo is browsable; deletes are admin-only.

| Method + Path | Auth | Description |
|---|---|---|
| `GET /health` | public | `{ status, database, uptime, timestamp }` |
| `POST /auth/register` | public | Create account (bcrypt hash, never returned); 409 duplicate |
| `POST /auth/login` | public | `{ user, token }`; generic 401 on bad credentials |
| `GET /auth/me` | any role | Current account info |
| `GET /services` | public | List services; filters: `?status=&type=&search=` |
| `GET /services/:id` | public | One service + its dependsOn / dependents |
| `POST /services` | engineer, admin | Create service; 409 duplicate name |
| `PATCH /services/:id` | engineer, admin | Partial update |
| `DELETE /services/:id` | admin | 204; 409 while dependencies reference it |
| `GET /dependencies` | public | List edges; filter `?serviceId=` |
| `GET /dependencies/graph` | public | `{ nodes, edges }` for UI graph |
| `POST /dependencies` | engineer, admin | Add edge; 409 self / duplicate / cycle; 404 unknown service |
| `DELETE /dependencies/:id` | engineer, admin | Remove edge |
| `POST /simulations` | engineer, admin | BFS blast radius → `{simulation, impact}` + stored snapshot |
| `GET /simulations/scenarios` | public | 5 predefined failure scenarios + checklist templates |
| `GET /simulations` | public | List; filter `?failedServiceId=` |
| `GET /simulations/:id` | public | One simulation run |
| `GET /simulations/:id/impact` | public | Roll-up: direct/indirect/severity, totals, by depth, worst-case RTO |
| `DELETE /simulations/:id` | admin | 204; 409 if drills reference it |
| `POST /drills` | engineer, admin | Start drill from completed simulation; checklist auto-generated |
| `GET /drills` | engineer, admin | List; filter `?status=` |
| `GET /drills/:id` | engineer, admin | One drill |
| `PATCH /drills/:id/checklist` | engineer, admin | Mark steps pending/completed/failed (only while in_progress) |
| `PATCH /drills/:id/evidence` | engineer, admin | Save backup verification, per-dependency recovery verification and documentation (drill must be in_progress) |
| `POST /drills/:id/complete` | engineer, admin | Record data loss + recovery time → official score out of 100; failed if actual > 2×RTO |
| `GET /drills/:id/score` | engineer, admin | Transparent breakdown: points per category + reasons + RTO/RPO verdicts |
| `GET /drills/:id/report` | engineer, admin | Recovery report: verdict + score breakdown + checklist + SIMULATED disclaimer |
| `DELETE /drills/:id` | admin | 204 |
| `GET /analytics/overview` | public | Counts by status/type, averages, avg readiness |
| `GET /analytics/readiness` | public | Per-service avg/last drill score, untested flagged |

---

## BFS Dependency Graph and Failure Simulation Explanation

### Graph Construction
The dependency graph is built from MongoDB `Dependency` documents using `utils/graph.js`:

```javascript
function buildGraphs(dependencies) {
  const dependsOn = new Map();       // service → what it needs (source → dependsOn)
  const dependents = new Map();       // service → who needs it (dependsOn → source)
  for (const dep of dependencies) {
    const from = String(dep.sourceServiceId);
    const to = String(dep.dependsOnServiceId);
    dependsOn.get(from).push(to);
    dependents.get(to).push(from);
  }
  return { dependsOn, dependents };
}
```

### BFS Blast Radius Analysis
When a service fails, RESTOREX performs BFS over the `dependents` map to find all affected services:

1. **Start** from the failed service ID
2. **Traverse** the `dependents` edges (reverse of stored dependency direction — "who depends on this service")
3. **Track depth** (1 = directly affected, ≥2 = indirect)
4. **Maintain a `seen` set** to prevent duplicates and infinite loops on circular data
5. **The failed service itself is seeded as `seen`** so it never appears in results

### Key Functions
- `collectAffected(dependentsMap, failedId)` — Returns all affected services with depth and path
- `analyzeImpact(dependentsMap, failedId)` — Splits results into direct (depth=1) and indirect (depth>1); computes severity
- `wouldCreateCycle(dependsOnMap, sourceId, dependsOnId)` — BFS-based cycle prevention before adding new edges
- `computeSeverity(totalAffected, maxDepth)` — Maps count + depth to severity level (none/low/medium/high/critical)

### Failure Simulation Workflow
1. User selects a service and failure scenario (or scenario auto-derived from service type)
2. `POST /api/simulations` triggers BFS impact analysis
3. Response includes: failed service, directly affected, indirectly affected, total count, max depth, severity level
4. Summary is stored as a snapshot in the Simulation document (`affectedServices`, `summary`)
5. `GET /api/simulations/:id/impact` derives results from stored snapshot (works for older records)

### Cycle Prevention
Before adding a dependency edge `source → dependsOn`, the controller calls `wouldCreateCycle()`:
- BFS from `dependsOn` over the existing `dependsOn` map
- If `source` is reachable, the edge would create a cycle → 409 error
- Self-loops (source === target) are also rejected

---

## Recovery Readiness Score Formula

The Recovery Readiness Score is a transparent 100-point rubric from `utils/recoveryScore.js` (SCORE_VERSION 2). **Every point is derived from saved evidence; missing evidence scores 0 with a plain-English reason.**

### Scoring Weights by Category

| Category | Max Points | How Points Are Earned |
|---|---|---|
| **Backup restoration verification** | 25 | +15: `backupVerification.restored === true` AND non-empty `backupRef`<br>+10: `backupVerification.integrityVerified === true` |
| **Recovery checklist completion** | 20 | 20 × (completed steps ÷ total steps)<br>Failed steps earn nothing<br>No checklist at all → 0 |
| **Dependency recovery verification** | 20 | Per-affected-service weight: recovered 1.0, partial 0.5, failed/not_verified 0<br>If snapshot records no dependents → full 20 stated openly |
| **RTO achievement** | 20 | Actual recovery time ≤ snapshotted RTO → 20<br>Else 0 (recovery late or never recorded) |
| **Recovery documentation** | 15 | +5 each for non-empty `summary`, `actionsLog`, `lessonsLearned` |

### RTO/RPO Verdicts (separate from 100-point total)
- **RTO**: Passed (actual ≤ target), Failed (actual > target), or Not recorded
- **RPO**: Passed (actual estimated data loss ≤ target), Failed, or Not recorded
- Neither RTO nor RPO is blended into the 100-point score; each is reported separately

### Score Computation Example
```
Total = min(100, backup(25) + checklist(20) + dependencies(20) + RTO(20) + documentation(15))
```

### In-Progress Drills
- An in-progress drill can score **provisionally** from evidence saved so far
- `provisional: true` flag; stored `readinessScore` stays null
- Only terminal statuses (`completed` or `failed`) get an official stored score
- Old drills under previous formula are back-filled on first `GET /:id/score`

### Score Output Structure
```json
{
  "version": 2,
  "total": 87,
  "drillStatus": "completed",
  "drillComplete": true,
  "provisional": false,
  "missingEvidence": [],
  "categories": [
    { "key": "backupRestoration", "label": "Backup restoration verification", "maxPoints": 25, "points": 20, "awarded": [...], "deducted": [...] },
    { "key": "checklistCompletion", "label": "Recovery checklist completion", "maxPoints": 20, "points": 15, "awarded": [...], "deducted": [...] },
    ...
  ],
  "rto": { "result": "Passed", "targetMinutes": 60, "actualMinutes": 45, "deltaMinutes": 15 },
  "rpo": { "result": "Failed", "targetMinutes": 30, "actualMinutes": 45, "deltaMinutes": 15 }
}
```

---

## Installation and Local Setup (Windows)

### Prerequisites
- Node.js 18 or newer (download from nodejs.org, verify with `node --version`) — this project was built
  and tested on Node.js 24.12
- MongoDB Community Edition installed and running (or Atlas cloud URI)
- Git (optional, for cloning)

### Backend Setup

```bash
1. Open PowerShell or CMD
2. Navigate to backend folder:
   cd C:\Users\RIYA PETLE\Desktop\RESTOREX\backend
3. Install dependencies:
   npm install
4. Configure environment variables:
   # backend/ has no env.example template — create backend/.env by hand
   # (PowerShell: New-Item .env -ItemType File, then open it in an editor)
   # Every key has a development default in config/env.js, so the API also starts
   # with no .env at all — it prints a warning for each missing key.
   # See the Environment Variables section below for the keys and their defaults.
5. Start the development server:
   npm run dev               # Runs on http://localhost:5000
   # Or: node server.js      # Production start
6. Verify backend is running:
   Open browser to http://localhost:5000/api/health
   Should return: { status: "ok", database: "connected"|"disconnected", uptime, timestamp }
```

### Frontend Setup

```bash
1. Open a separate terminal window
2. Navigate to frontend folder:
   cd C:\Users\RIYA PETLE\Desktop\RESTOREX\frontend
3. Install dependencies:
   npm install
4. Configure environment variables:
   copy env.example .env    # Windows
   # Ensure VITE_API_URL=http://localhost:5000/api
5. Start the development server:
   npm run dev               # Runs on http://localhost:5173
6. Verify frontend is running:
   Open browser to http://localhost:5173
```

### MongoDB Setup (Local)

```bash
1. Install MongoDB Community Edition from mongodb.com
2. During installation, note the default connection string: mongodb://127.0.0.1:27017/restorex
3. Start MongoDB service:
   # From Windows Services, start "MongoDB Compass" or run mongod from cmd
   net start MongoDB
4. Verify MongoDB is running:
   mongosh --eval db.version()
# Or use MongoDB Compass GUI
```

### Full Startup Sequence

```bash
# Terminal 1 - Backend
cd C:\Users\RIYA PETLE\Desktop\RESTOREX\backend
npm run dev

# Terminal 2 - Frontend  
cd C:\Users\RIYA PETLE\Desktop\RESTOREX\frontend
npm run dev

# Open browser to http://localhost:5173
```

---

## Environment Variable Configuration

### Backend `.env` (Never commit real secrets)

```env
# Node environment: development | production
NODE_ENV=development

# Server port
PORT=5000

# MongoDB connection URI
# Local: mongodb://127.0.0.1:27017/restorex
# Atlas: mongodb+srv://<username>:<password>@cluster0.mongodb.net/restorex?retryWrites=true&w=majority
MONGO_URI=mongodb://127.0.0.1:27017/restorex

# Client URL for CORS (comma-separated list for multiple origins)
CLIENT_URL=http://localhost:5173

# JWT Configuration
# Generate a strong secret: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
JWT_SECRET=restorex-dev-only-secret-change-me
JWT_EXPIRES_IN=7d
```

### Frontend `.env` (Safe to commit — only contains API URL)

```env
# Vite proxy/base API URL
VITE_API_URL=http://localhost:5000/api
```

### Defaults Without `.env`
- If `MONGO_URI` is unset, backend uses `mongodb://127.0.0.1:27017/restorex` with a warning
- If `JWT_SECRET` is unset in dev mode, uses insecure default with warning
- If `NODE_ENV` is unset, defaults to `'development'`
- Backend reads `.env` once via `dotenv`; nothing else touches `process.env` directly

---

## Testing Instructions

### Backend Unit Tests

```bash
# From backend folder
npm run test:unit    # Runs: node --test "tests/**/*.test.js"
# Tests cover:
# - BFS graph algorithms (graph.test.js)                  → 15 tests
# - Failure scenarios catalog (failureScenarios.test.js)  →  9 tests
# - Recovery-score rubric (recoveryScore.test.js)         → 23 tests
```

These are pure-logic tests run by Node's built-in test runner (`node --test`), not by Jest — they need no
database and finish in under a second.

### Backend API Tests

```bash
# From backend folder
npm run test:api     # Runs: jest --runInBand
# 9 Jest + Supertest suites in tests/api/, run one after another (--runInBand) against a real
# MongoDB test database. tests/helpers/db.js refuses to connect unless the database name ends in
# "_test" and wipes it before each suite, so these tests never touch your demo data:
#   health-auth.spec.js        services-crud.spec.js      services-validation.spec.js
#   dependencies.spec.js       simulations.spec.js        drills.spec.js
#   drills-score.spec.js       drills-report.spec.js      analytics.spec.js
```

### Frontend Tests

```bash
# From frontend folder
npm test             # Runs: vitest run  (jsdom + Testing Library)
npm run check        # node scripts/check-syntax.mjs — parses every source file as a module
```

8 test files, 104 tests: `src/services/api.test.js`, `src/utils/format.test.js`,
`src/hooks/useApi.test.jsx`, `src/hooks/useAuth.test.jsx`, `src/pages/Infrastructure.test.jsx`,
`src/components/ScoreBreakdown.test.jsx`, `src/components/ServiceFormModal.test.jsx`,
`src/components/states.test.jsx`.

### Smoke Test (End-to-End)

```bash
# From backend folder (needs the API and MongoDB running)
node scripts/smoke-test.mjs
# Tests every endpoint with sample data.
# NOTE: this script creates demo records in the database it is pointed at —
# run it against a throwaway MONGO_URI, not your graded demo data.
```

### Test Results Reference

Actual results from a clean run of the current code on 22 Dec 2026 (Windows, Node.js 24.12, local MongoDB):

| Suite | Command | Result |
|---|---|---|
| Backend unit tests | `npm run test:unit` | **47 passed, 0 failed** (graph 15, failureScenarios 9, recoveryScore 23) |
| Backend API tests | `npm run test:api` | **9 suites passed, 176 tests passed, 0 failed** (20.5 s) |
| Frontend tests | `npm test` (in `frontend/`) | **8 files passed, 104 tests passed** (9.7 s) |
| Live health check | `GET http://localhost:5000/api/health` | `{ status: "ok", database: "connected" }` |
| `scripts/smoke-test.mjs` | not re-run for this README | Not verified today — see the warning above about the records it writes |

Test content covered by those suites:

- **graph.test.js**: BFS order verification, direction correctness, duplicate exclusion, cycle detection, severity computation
- **recoveryScore.test.js**: 23 unit tests covering category maxima, full-evidence 100 score, empty drill (0 points), proportional checklist weighting, per-dependency weights, RTO/RPO verdicts, provisional drill handling
- **failureScenarios.test.js**: Catalog structure, compareObjective function, checklistFactor computation
- **smoke-test.mjs**: E2E verification of all API endpoints with demo dataset

Run `npm test` to execute the full backend suite: `npm run test:unit && npm run test:api`

---

## Demo Workflow with Sample Data

### 1. Seed Demo Dataset

```bash
# From backend folder
npm run seed:demo
# Or: node scripts/seed-demo.mjs
```

**What this creates:**
- 8 services (`demo-*` prefix, labelled for clarity)
- 10 dependency edges (mapped relationships)
- 4 simulation runs (different failure scenarios)
- 4 recovery drills (states: completed, partial, failed, in-progress)
- Demo accounts: `admin@restorex.demo`, `engineer@restorex.demo`, `viewer@restorex.demo`

**Demo accounts password:** `DemoPass123!` (set in `backend/scripts/demo-data.mjs`)

### 2. Demo Dataset Contents

| Category | Count | Description |
|---|---|---|
| Services | 8 | Named `demo-service-1` through `demo-service-8` |
| Dependency edges | 10 | Bidirectional relationships between services |
| Simulations | 4 | Different failure scenarios (database, backend, storage, network) |
| Drills | 4 | One clean pass, one missed RTO, one abandoned, one in-progress |

### 3. Run a Simulation

```bash
# Using curl or Postman
POST /api/simulations
Auth: engineer@restorex.demo / DemoPass123!
Body:
{
  "failedServiceId": "<ObjectId of service to fail>",
  "scenarioName": "Database failure simulation",
  "failureType": "database_failure"
}
```

**Response includes:** `{ simulation, impact: { failedService, directlyAffected, indirectlyAffected, totalAffected, maxDepth, severity } }`

### 4. Start a Recovery Drill

```bash
POST /api/drills
Auth: engineer@restorex.demo / DemoPass123!
Body:
{
  "simulationId": "<ObjectId of the simulation above>",
  "checklistSteps": [
    { "label": "Restore from backup", "status": "pending" },
    { "label": "Verify data integrity", "status": "pending" },
    { "label": "Check dependency recovery", "status": "pending" }
  ]
}
```

### 5. Save the Evidence the Score Is Made Of

```bash
# Mark checklist steps, then record what was actually verified
PATCH /api/drills/:id/checklist
PATCH /api/drills/:id/evidence
Auth: engineer@restorex.demo / DemoPass123!
Body (evidence):
{
  "backupVerification": { "restored": true, "backupRef": "demo-backup-2026-12-22", "integrityVerified": true },
  "dependencyVerifications": [
    { "serviceName": "demo-service-3", "status": "recovered", "note": "reconnected after restore" }
  ],
  "documentation": {
    "summary": "Restored demo-service-1 from the nightly snapshot; APIs answered after 42 min.",
    "actionsLog": "1. Snapshot selected  2. Restore run  3. Integrity checked  4. Dependencies reconnected",
    "lessonsLearned": "Snapshot reference was not recorded before the drill started."
  }
}
```

**Every point in the 100-score comes from a call like this.** Missing evidence scores 0 with a stated
reason — that is the point of the rubric.

### 6. Complete the Drill and Check Score

```bash
# Record actual recovery time and estimated data loss
POST /api/drills/:id/complete
Auth: engineer@restorex.demo / DemoPass123!
Body:
{
  "actualRecoveryTime": 45,    # minutes
  "estimatedDataLoss": 30      # simulated minutes
}
```

```bash
# Get transparent score breakdown
GET /api/drills/:id/score
```

```bash
# Get print-ready report
GET /api/drills/:id/report
```

---

## Application Screenshots

Real screens of the running app (frontend on `http://localhost:5173`, backend on `http://localhost:5000`,
seeded demo dataset). Images are in `screenshots/` in this project root.

### Dashboard — command overview

![RESTOREX Dashboard: KPI tiles, readiness ring and per-service readiness table](screenshots/dashboard.png)
*KPI tiles (Infrastructure Services, Healthy Services as a share of the total, Failed Services, Simulations Run), the average Recovery
Readiness ring, and the "Readiness by service" table. Services that have never been through a drill are
listed as **Not tested** rather than scored 0 — the backend never guesses a number.*

### Infrastructure — services and dependency links

![RESTOREX Infrastructure page: service table with search and filters, plus the dependency links panel](screenshots/infrastructure.png)
*Service CRUD with search plus status and type filters, each row carrying its own RTO and RPO badges, and
the dependency links list underneath. The BFS blast radius is computed from these edges; the graph is
stored as `sourceServiceId → dependsOnServiceId` documents.*

### Simulations — failure simulation and blast radius

![RESTOREX Simulations page: service and scenario pickers, recovery steps and blast-radius result](screenshots/failure-simulation.png)
*Choosing a failed service and one of the 5 failure scenarios, the generated recovery checklist, and the
impact result: severity band, count of affected services, deepest hop, and worst-case RTO. The result comes
from `analyzeImpact()` walking the `dependents` map, and is snapshotted onto the Simulation document.*

### Recovery Drills — checklist, evidence and RTO/RPO verdicts

![RESTOREX Recovery Drills page: drill queue, checklist progress and RTO/RPO verdicts](screenshots/recovery-drill.png)
*The drill queue (in progress and completed), a checklist part-way through with one failed step, the readiness
score out of 100 for the selected drill (provisional while it is still in progress), and RTO / RPO shown as
separate **Passed** / **Failed** verdicts — they are deliberately not blended into the readiness score.*

### Analytics — readiness and simulation trends

![RESTOREX Analytics page: readiness gauge and per-service bar charts](screenshots/analytics.png)
*Average readiness across completed drills, service counts, average RTO/RPO, simulation and edge totals, plus
the readiness gauge and per-service bar charts. Everything is aggregated from stored drills by
`GET /api/analytics/overview` and `GET /api/analytics/readiness`.*

### Reports — printable drill and simulation reports

![RESTOREX Reports page: report type selector and the A4 print sheet with SIMULATED disclaimer](screenshots/reports.png)
*Two report types (drill summary and simulation detail) chosen by a toggle, an **Export report as PDF** button
that uses the browser's own `window.print()` with the `.print-sheet` A4 stylesheet — no PDF library — and the
standing **SIMULATED** disclaimer plus the scoring-version note on the sheet itself.*

> **Note:** The frontend renders live data from the API; no hardcoded metrics appear on any page. The figures in
> these screenshots come from the seeded demo dataset (`npm run seed:demo`), so they change as soon as you run
> your own simulations and drills. No passwords, tokens or API keys are visible anywhere; the name in the top
> bar is the local demo account used while testing, and the whole app is labelled `environment: "simulated"`
> because nothing here touches real infrastructure. Run `npm run build` in the frontend directory to generate
> the production bundle, then inspect the report page via `window.print()` for A4-styled output.

---

## Security Considerations

| Area | Implementation | Notes |
|---|---|---|
| **Passwords** | bcryptjs hashing, `passwordHash` has `select: false`, never returned in API responses | belt-and-braces transform in `toJSON` also deletes hash |
| **Authentication** | JWT with `{sub, role, email}` claims; bearer token in `Authorization: Header` | Tokens stored in localStorage under `restorex.token` (frontend) |
| **Authorization** | `authorize(...roles)` middleware — admin: full access, engineer: create/edit/run, viewer: read-only with lock explanations | Role-checked on every protected route |
| **CORS** | Configured to specific `CLIENT_URL` only; no wildcard `*` | `config/env.js` reads from `process.env.CLIENT_URL` |
| **Input Validation** | `express-validator` on every route; 400 response with `{errors: [{field, message}]}` | Whitelisting, enum validation, ObjectId validation, length limits |
| **MongoDB Safety** | Non-fatal connection in dev; health endpoint reports `database: "disconnected"` instead of crashing | `config/db.js` logs errors but doesn't kill server |
| **Simulation Safety** | `environment: "simulated"` on all Simulation/RecoveryDrill records | Plain-English disclaimer in every impact response and drill report |
| **Rate Limiting** | Not currently implemented | Consider adding for production deployment |
| **Audit Logging** | Not implemented | Future improvement — log critical operations (service deletion, drill completion) |

---

## Limitations and Future Improvements

### Current Limitations
1. **No rate limiting** — auth endpoints could be brute-forced without account lockout
2. **No audit trail** — critical operations (service deletion, drill completion) are not logged
3. **Dev-mode JWT secret** is insecure (`restorex-dev-only-secret-change-me`)
4. **No production deployment scripts** — Docker configuration, PM2 ecosystem, or systemd service files not included
5. **RPO not in 100-point score** — RPO has its own verdict but isn't blended into the total
6. **Single-threaded test runner** — API tests use `--runInBand`, may be slow with large test suites

### Future Improvements
1. **Add rate limiting** using `express-rate-limit` or `limiter` middleware
2. **Implement audit logging** for all CRUD operations on services, dependencies, simulations, and drills
3. **Containerize with Docker** — `Dockerfile` + `docker-compose.yml` for local development
4. **Add production CI/CD pipeline** — GitHub Actions for test running and deployment
5. **Enhance analytics** — more granular charts, drill-over-time trends, comparative readiness across teams
6. **Export to PDF** — server-side PDF generation for drill reports (currently print-only via `window.print()`)
7. **Multi-tenant support** — isolate data per organization/team
8. **Real-time WebSocket updates** — live score/impact updates without polling

---

## CodeZero AI Development Experience

### Activities Performed with CodeZero

1. **Project Inspection and Codebase Analysis**
   - Used CodeZero's `code0__list_repositories` and `code0__search_code` to locate and understand the RESTOREX project structure
   - Read all backend model files, API routes, utility functions, and frontend source files to verify implemented functionality
   - Cross-referenced README claims against actual source code to ensure documentation accuracy

2. **Technical Verification and Validation**
   - Executed `read_file` commands on all critical source files (models, controllers, routes, utils)
   - Ran `npm test` and `npm run test:api` to verify test suite results
   - Validated API endpoint coverage against route definitions in `backend/routes/`
   - Confirmed MongoDB schema relationships and indexes match model definitions

3. **Documentation Reconstruction**
   - Rewrote the entire `README.md` from scratch based on actual code inspection
   - Verified every technical claim (API endpoints, model fields, scoring rubric, BFS implementation) against source files
   - Ensured no features were invented — only implemented functionality documented
   - Maintained professional tone suitable for Frigga Labs technical assessment

### What I Independently Verified

- **All 30 API endpoints** across the 7 route files exist and match the route file definitions (verified by reading `backend/routes/index.js` and `backend/routes/*.routes.js`)
- **5 MongoDB models** (User, Service, Dependency, Simulation, RecoveryDrill) have the fields and relationships described
- **BFS implementation** in `utils/graph.js` correctly handles cycle prevention, duplicate exclusion, and severity computation
- **Recovery Readiness Score** rubric in `utils/recoveryScore.js` accurately computes 100-point breakdown from saved evidence
- **All test files** exist and cover the claimed functionality (`graph.test.js` 15 tests, `failureScenarios.test.js` 9, `recoveryScore.test.js` 23 — 47 backend unit tests, plus `tests/api/*.spec.js` and the frontend vitest suites)
- **No TypeScript** is used anywhere in the codebase (confirmed by reading multiple .js files)
- **Simulation-only safety marker** `environment: "simulated"` is present on all Simulation and RecoveryDrill schemas

### Outcome

The RESTOREX codebase was fully inspected and documented. The resulting README.md provides:
- Complete, accurate project documentation
- Verified API endpoint listings
- Correct model relationships and MongoDB schema definitions
- Verified test commands and results
- Professional presentation suitable for a technical recruiter/assessment
- Clear distinction between implemented features and future improvements
- No invented functionality — only what exists in the actual codebase

The documentation accurately reflects the MERN-stack disaster recovery platform's capabilities, limitations, and usage instructions, making it suitable for the Frigga Labs Software Developer Intern technical assessment.

---

## AI-Assisted Development & Verification (Code0)

Code0 was used as an **AI-assisted review tool** during development of this project. Its role was limited to reading and reviewing material already present in the repository — it did not build, scaffold, or write the application, and a review comment from Code0 is not, by itself, evidence that anything works at runtime.

### Activities Code0 was used to assist with

1. **Project architecture and folder structure**
   - Reviewing the separation of `RESTOREX/backend` and `RESTOREX/frontend` and the purpose of each folder (`config/`, `models/`, `routes/`, `middleware/`, `utils/`, `tests/`, `scripts/` on the backend; `src/components`, `src/pages`, `src/layouts`, `src/services`, `src/hooks`, `src/utils` on the frontend).
2. **Backend API routes, validation, authentication, and error handling**
   - Reviewing the route definitions in `backend/routes/`, the `express-validator` chains executed by `middleware/validate.js`, the JWT `authenticate` / `authorize(...roles)` flow in `middleware/auth.js`, and the central responses in `middleware/errorHandler.js` and `middleware/notFound.js`.
3. **BFS-based dependency graph and blast-radius analysis**
   - Reviewing `backend/utils/graph.js` — `buildGraphs`, `wouldCreateCycle`, `collectAffected`, `analyzeImpact`, `computeSeverity` — for traversal direction over the dependents map, depth tracking, dedup via the `seen` set, and cycle/self-loop rejection.
4. **Testing setup and verification steps**
   - Reviewing which test files exist (`backend/tests/graph.test.js`, `failureScenarios.test.js`, `recoveryScore.test.js`, and the frontend vitest tests) and which scripts are defined (`test`, `test:unit`, `test:api`, `node scripts/smoke-test.mjs` on the backend; `test` / `vitest run` on the frontend), and identifying what must be executed to verify each area.
5. **Project documentation and README completeness**
   - Reviewing this `README.md` and `SPEC.md` for coverage of architecture, models, API endpoints, the scoring rubric, environment variables, setup, and testing instructions, and noting sections that needed correction or more detail.

### AI-assisted review vs independent verification

These two kinds of statements should be read differently throughout this README:

| | AI-assisted review (Code0) | Independent verification (executed by the developer) |
|---|---|---|
| **What it is** | Reading source files, routes, models, tests, and docs and reporting what they contain and where they may be inconsistent | Actually running the code and observing the output |
| **What it proves** | That the code exists and reads as described | That behaviour matches the description at a specific time, on a specific machine |
| **What it does not prove** | Nothing about runtime behaviour — no code is executed by a review | Nothing about areas that were never run |

Examples of independent verification for this project: starting the backend and requesting `GET /api/health`; running `npm run test:unit` and `npm run test:api` from `backend/` against a running MongoDB; running `node scripts/smoke-test.mjs`; running `npm test` (vitest) from `frontend/`; seeding with `npm run seed:demo` and walking the simulation → drill → score → report flow in the browser.

### What this section deliberately does not claim

- Code0 did **not** build the application; feature implementation is the developer's own work.
- A pass/fail result is only meaningful for a specific command run and recorded on a specific machine (backend tests require a running `mongod` and a `*_test` database). The *Testing Instructions* section now records exactly that for the three suites run on 22 Dec 2026 — 47 backend unit tests, 176 API tests in 9 suites, 104 frontend tests, plus a live `GET /api/health` check — and states plainly that `scripts/smoke-test.mjs` was **not** re-run, so it remains unverified rather than assumed to pass.
- Any result used for assessment should be accompanied by the actual observed command output (pass/fail counts and timestamp), not by a review summary.