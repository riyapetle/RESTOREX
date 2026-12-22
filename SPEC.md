# RESTOREX – Disaster Recovery Intelligence Platform

## Overview
A MERN platform that helps engineering teams evaluate their infrastructure's
disaster recovery readiness through service dependency mapping, failure
simulations, impact analysis, recovery drills, and RTO/RPO tracking.

**This phase = project setup only.** No feature implementations yet — just a
clean, modular, runnable frontend + backend skeleton with an environment check
endpoint so both halves can be verified working together.

## Users
- Engineering / SRE teams who register services and dependencies.
- DR owners who run failure simulations and recovery drills.
- Leads who review RTO/RPO posture. (Roles come in a later phase.)

## Planned pages (later phases — not built now)
1. Dashboard — readiness overview, RTO/RPO summary
2. Services — CRUD for services (tier, RTO, RPO, owner)
3. Dependency Map — service dependency graph
4. Simulations — "what fails if X goes down" blast-radius analysis
5. Drills — recovery drill schedule and results
6. Reports — impact analysis export

## Project structure
```
RESTOREX/
  backend/
    config/       db.js, env.js
    models/       Service.js (first model, stub fields only)
    controllers/  health.controller.js, service.controller.js (stub)
    routes/       index.js, health.routes.js, service.routes.js
    middleware/   errorHandler.js, notFound.js
    utils/        asyncHandler.js, ApiError.js
    server.js
  frontend/
    src/
      components/ (shared UI, starts empty-ready with Navbar example)
      pages/      Dashboard.jsx (placeholder)
      layouts/    MainLayout.jsx
      services/   api.js (axios instance), health.js
      hooks/      useHealth.js
      utils/      constants.js
      App.jsx, main.jsx, index.css
```

## Colour palette (dark, ops-console feel — applied in later UI phases)
- `#0B1120` page background
- `#111827` card background
- `#22D3EE` primary accent (cyan)
- `#F8FAFC` primary text
- `#F87171` / `#34D399` failure / healthy status

## Typography
- Heading: system stack fallback now; Inter planned.
- Body: same stack, 14–16px base.

## Backend API (this phase)
- `GET /api/health` → `{ status:"ok", database:"connected"|"disconnected", uptime, timestamp }`
- `GET /api/services` → returns `[]` (stub controller, real model wired later)
- Central error handler returns `{ message }` JSON with proper status codes.

## Environment variables
Backend `.env`: `PORT`, `MONGO_URI`, `CLIENT_URL`
Frontend `.env`: `VITE_API_URL`

## Behaviour & data
- Server listens even if MongoDB is unreachable (dev-friendly); health
  endpoint reports DB state instead of crashing.
- CORS restricted to `CLIENT_URL`.

## Edge cases
- Mongo down → server still boots, health shows `database: "disconnected"`.
- Missing `.env` → defaults used, warning logged.
- Unknown route → 404 JSON from `notFound` middleware.

## Failure impact analysis engine (this phase)
- **Graph direction:** a Dependency edge is `source → dependsOn` meaning
  "source depends on dependsOn". Failure of B affects whoever depends on B,
  so the BFS walks the **dependents** edges (reverse of the stored edge).
- **Algorithm (utils/graph.js):** level-by-level BFS from the failed service
  over `dependents`; a `seen` set prevents duplicates, re-visits and infinite
  loops on circular data; the failed service itself is seeded as seen so it
  never appears in results. depth 1 = directly affected, depth ≥ 2 = indirect.
- **Severity:** 0 → none, 1 → low, 2–4 → medium, 5–9 → high, ≥10 → critical,
  escalated one level when the cascade reaches depth ≥ 3 (capped at critical).
- **Endpoints:** `POST /api/simulations` returns `{ simulation, impact }`
  where impact = failedService, directlyAffected, indirectlyAffected,
  totalAffected, maxDepth, severity; the same summary is stored on the
  Simulation doc (`summary` snapshot). `GET /api/simulations/:id/impact`
  derives all of it from the stored snapshot (works for older records too).
- **Edge cases:** unknown failedServiceId → 404; cycles → traversal-safe and
  blocked at write time; edges pointing at deleted services are filtered
  before traversal; leaf failure → total 0, severity none.
- **Tests:** `backend/tests/graph.test.js` (Node built-in runner, `npm test`)
  — BFS order, direction, exclusion, dedup, cycles, missing nodes, severity.

## Failure simulation & recovery drill modules (this phase)
- **SAFETY:** every run is a controlled software simulation. RESTOREX never
  stops, restarts or modifies real AWS / production resources. Every
  Simulation and RecoveryDrill record stores `environment: "simulated"`,
  and every impact response + drill report carries a plain-English
  disclaimer so simulated results can never be mistaken for actual
  production recovery.
- **Five predefined scenarios (utils/failureScenarios.js):** Database
  failure, Backend API failure, Storage failure, Network disruption,
  Application service failure — each with label, description and a 6-step
  recovery-checklist template. `GET /api/simulations/scenarios` serves the
  catalog for UIs (public, no auth).
- **Simulation workflow:** user selects service → selects scenario (or it is
  derived from the service type: database→database_failure, backend→
  backend_api_failure, storage→storage_failure, others→application_service_failure)
  → BFS impact analysis → response shows direct/indirect/total/severity →
  saved in MongoDB (Simulation doc with failureType + summary snapshot).
  Invalid `failureType` → 400.
- **Drill workflow:** `POST /api/drills` starts a drill from a completed
  simulation → checklist auto-generated from the failure-type template
  (`checklistSource: "template"`, or `"custom"` if the user supplies steps)
  → `PATCH /:id/checklist` marks each step `pending | completed | failed`
  (legacy `completed` boolean still accepted, kept in sync) →
  `PATCH /:id/evidence` records what was actually verified (backup restore +
  ref + integrity check, per-dependency `recovered|partial|failed|not_verified`,
  documentation summary/actionsLog/lessonsLearned) →
  `POST /:id/complete` records `estimatedDataLoss` (required, simulated
  minutes) and `actualRecoveryTime` (optional — defaults to the measured
  wall-clock `elapsedMinutes` between startedAt and completedAt) → computes
  the transparent Recovery Readiness Score and stores the breakdown on the
  drill in MongoDB, and marks the drill failed if recovery took > 2× RTO →
  `GET /:id/score` returns the breakdown → `GET /:id/report` renders the
  recovery report.
- **Recovery Readiness Score (100 pts, `utils/recoveryScore.js`,
  `SCORE_VERSION` 2 — evidence only, never arbitrary):** backup restoration
  verification 25 (+15 restore with a backup reference, +10 integrity
  verified), recovery checklist completion 20 (proportional completed/total),
  dependency recovery 20 (per affected service: recovered 1.0, partial 0.5,
  anything else 0; empty snapshot = no dependents = full 20 stated openly;
  lost snapshot = 0, never credit by assumption), RTO achievement 20
  (binary, actual ≤ snapshotted RTO), recovery documentation 15 (5 each for
  summary / actionsLog / lessonsLearned). Every point and deduction carries a
  plain-English reason (`awarded[]` / `deducted[]` per category); missing
  evidence scores 0, never a guess. RTO and RPO are **not** blended into the
  total — each is reported separately as `Passed | Failed | Not recorded`.
  In-progress drills score live but `provisional: true` and the stored
  `readinessScore` stays null (analytics never averages provisional data);
  only terminal statuses get an official stored score. Drills scored under
  the old formula are back-filled from their saved data on first
  `GET /:id/score`.
- **Recovery report (GET /api/drills/:id/report):** title + scenario label,
  `environment:"simulated"` + SIMULATED disclaimer, verdict (OBJECTIVES MET
  / PARTIAL / OBJECTIVES MISSED), service + simulation severity, checklist
  breakdown (completed/failed/pending), recovery block (startedAt,
  completedAt, elapsedMinutes, actual vs RTO with within/delta), data-loss
  block (simulated data loss vs RPO with within/delta), readinessScore
  (rubric total /100) + full `readinessScoreBreakdown` + `objectives`
  showing RTO and RPO as Passed/Failed separately.
  Report-side comparison via `compareObjective()` (utils/readiness.js).
- **Edge cases:** unknown drill/simulation ids → 400/404; report on an
  in-progress drill → 409; drills on completed simulations only → else 409;
  steps without status or completed → 400; deleted failed service → report
  still renders ("deleted service"); old docs without status/failureType
  still score and report correctly.
- **Tests:** `backend/tests/failureScenarios.test.js` (catalog, mapping,
  compareObjective, checklist factor) + `backend/tests/recoveryScore.test.js`
  (22 rubric unit tests) + smoke-test drill/evidence/score/report checks.

## Frontend feature phase (this phase)

Six pages, every number read live from the API — **no hardcoded dashboard
values**. One exception is allowed and clearly labelled: the demo seed
dataset (`backend/scripts/seed-demo.mjs`), which writes obvious `demo-`
prefixed records into MongoDB so the UI has something to show.

### Users
SRE / DR engineers (register services, run simulations, run drills), leads
(review readiness + export reports). Existing JWT roles decide the UI:
`admin` (delete + everything), `engineer` (create/edit/run), `viewer`
(read-only — write controls hidden, not just disabled).

### Auth (required — backend writes and all drill routes are JWT-guarded)
`AuthContext` (`hooks/useAuth.jsx`) holds `{ user, token, loading }`, token in
`localStorage` under `restorex.token`. `services/api.js` request interceptor
attaches `Authorization: Bearer`; a 401 clears the session and the app shows
`/login` (public route outside `MainLayout`). Register always yields
`engineer` (the API downgrades self-registered `admin`), so the seed script
creates the admin account.

### Pages, sections, layout
Container `max-width: 1440px`. Shell = fixed 240px sidebar (collapses to a
hamburger drawer below 1024px) + sticky topbar (page title, live API/DB pill,
account menu). Content grid 12 cols, gap `--s3`.
1. **Dashboard** — 5 KPI tiles (total services, healthy, failed, total
   simulations, readiness score) over a 12-col grid; row 2 = RTO/RPO posture
   card (avg targets + per-status split) + readiness ring; row 3 = service
   status donut + recent activity feed (simulations ∪ drills, newest 8,
   derived from `GET /simulations` + `GET /drills`, never invented).
2. **Infrastructure** — toolbar (search, status + type filters, Add service),
   table of services (name, type, status, RTO, RPO, deps in/out) with row
   actions; detail panel on select showing `dependsOn` / `dependents`;
   interactive SVG dependency graph (`GET /dependencies/graph`) — layered by
   depth, click a node to select, hover to highlight its edges, zoom/fit.
   Add/Edit in a modal; Delete needs a confirm dialog (admin only).
3. **Failure Simulations** — left: run form (service picker, scenario picker
   pre-filled from service type, editable scenario name) + the 5 scenario
   cards; right: impact result (failed service, severity chip, direct vs
   indirect lists with depth, worst-case RTO) + "Start recovery drill" →
   `POST /drills`; below, simulation history table with severity + totals.
4. **Recovery Drills** — drill list; detail view with the recovery checklist
   (mark each step completed / failed / pending, only while `in_progress`),
   progress bar, evidence block (backup restore, per-dependency
   verification, documentation), complete-drill form, and an RTO/RPO
   comparison card (target vs actual with the delta, Passed/Failed).
5. **Analytics** — readiness score gauge + per-service readiness bars
   (`GET /analytics/readiness`, untested flagged), recovery-performance
   line/bar of drill scores over time, simulation severity distribution,
   failed-recovery-steps aggregate across drills.
6. **Reports** — list of completed drills; select one → `GET /drills/:id/report`
   rendered as an A4-styled report (verdict, score breakdown, checklist,
   recovery + data-loss blocks, SIMULATED disclaimer) with Print / Save-as-PDF
   via `window.print()` + `@media print` stylesheet.

### Palette (≤5 main colours)
`#070B14` page · `#0F172A` card · `#3B82F6` primary blue (`#22D3EE` cyan
secondary) · `#E2E8F0` text · status set `#34D399`/`#FBBF24`/`#F87171`.
Subtle gradients only on KPI tiles and the ring (`135deg`, ≤10% alpha).
Inter headings + body, one 8px spacing scale, `rounded-xl` cards /
`rounded-lg` buttons, one shadow level.

### Components and states
`StatCard`, `PageHeader`, `StatusBadge` (+ severity tones), `Modal`,
`Field`, `ConfirmDialog`, `EmptyState`, `ErrorState` (retry button),
`LoadingState` (skeleton rows), dependency graph, `ScoreBreakdown`.
Every list: loading → skeleton, error → banner + Retry, empty → labelled
empty state with the action that fixes it. Focus ring on all controls, real
`<button>`s, disabled+tooltip when the role blocks an action.

### Demo seed (labelled, not production data)
`npm run seed:demo` → 8 `demo-*` services, 10 dependency edges, 4
simulations, 4 drills (completed / partial / failed / in-progress), plus
`admin@restorex.demo` / `engineer@restorex.demo` / `viewer@restorex.demo`
(password printed by the script). Idempotent, `--reset` clears only
`demo-` records. Blast radii and scores come from the app's own
`utils/graph.js` + `utils/recoveryScore.js`, never typed in.

### Acceptance checklist (frontend phase)
- [x] 6 routes render (`/`, `/infrastructure`, `/simulations`, `/drills`,
      `/analytics`, `/reports` + `/login` + `*` → NotFound); grep found no
      `TODO`/`FIXME`/lorem/placeholder text; no numeric literal is passed as a
      metric anywhere in `src/`.
- [x] Every `useState` initial value is an empty form field or `null` — no
      value that looks like a real record.
- [x] Numbers come from responses only: `useApi` starts at `data: null`, and
      every figure on screen is read off `overview.data` / `readiness.data` /
      `list.data` etc. `npm run build` output was checked after the last edit.
- [~] Read paths verified against the live API (as `engineer@restorex.demo`):
      `/analytics/overview`, `/analytics/readiness`, `/services`,
      `/dependencies/graph`, `/simulations`, `/simulations/scenarios`,
      `/simulations/:id/impact`, `/drills`, `/drills/:id/report` — payload keys
      match what each page reads (one defect found and fixed: `Reports.jsx`
      tested `checklist.source === 'suggested'`, the API sends `template` /
      `custom`). Write paths (POST/PATCH/DELETE) are exercised by
      `backend/scripts/smoke-test.mjs`, not by the browser here — **needs a
      click-through by you**.
- [x] Not signed in → `RequireAuth` redirects `/drills` and `/reports` to
      `/login` and remembers the target. `viewer`: write buttons are not
      rendered at all (Infrastructure, Simulations, Drills, Analytics) and a
      one-line note says why; drills/reports explain the lock instead of
      showing a 403.
- [ ] Responsive at 1440 / 1024 / 768 / 420px, no horizontal scroll —
      **not verifiable from here**; needs your eyes (or a screenshot).
- [x] `npm run check` parses all files, `npm run build` succeeds (901 kB
      bundle, one chunk-size warning — expected, Recharts); no `.ts`/`.tsx`.

## Acceptance checklist (setup phase)
- [ ] `RESTOREX/backend` and `RESTOREX/frontend` are independent npm projects.
- [ ] Backend: all 6 folders + `server.js`, modular, no logic in one file.
- [ ] `npm run dev` (nodemon) starts backend on :5000; `/api/health` returns JSON.
- [ ] Frontend: Vite + React (JavaScript only), Tailwind, Recharts, Lucide installed.
- [ ] Frontend renders a shell page that shows backend health via `useHealth`.
- [ ] React Router + MainLayout + one Dashboard placeholder page work.
- [ ] No TypeScript anywhere.
