# Project Context

## What This Is

A browser-based **gamified psychometric assessment platform**, branded **Escape Theta — A Zetheta Rescue Mission**. Users board a drifting ship, restore five interactive systems while the game records behavioral telemetry, then receive a cognitive/personality report with benchmark comparisons.

> **Naming history:** the project was originally the "Psychometric Assessment Game" (files, DB, containers still carry `psychometric-ar-game` names — internal identifiers were deliberately left unchanged). In Sept 2026 the UI copy was rebranded to "Escape Theta"; see `REBRAND.md` for the full checklist and follow-ups.
>
> **Clarification on "AR":** older files/documents refer to an "AR" escape room, but the actual implementation is a **2D HTML5 Canvas + React web app** with no AR/VR, camera, or sensor usage.

---

## Quick Facts

| Item | Value |
|------|-------|
| Stack | React 18, Vite, HTML5 Canvas, Node.js, Express, PostgreSQL |
| Auth | SHA-256 hashed passwords via `/api/auth/*` (no tokens/sessions) |
| Persistence | PostgreSQL → Firebase Firestore fallback → LocalStorage (all three written from the client save pipeline) |
| i18n | i18next + http-backend; 4 locales: `en`, `hi`, `es`, `gu` (524 leaf keys each, key parity enforced) |
| Tests | Playwright (`scratch/verify_puzzles.js`); no test command in `package.json` |
| Live URL | https://escaperoom.zetheta.me (Cloudflare flexible → GCP VM `escaperoom`, asia-south1-c, project `promptwars-497703`) |
| Deployment | VM runs `docker compose up --build -d` (postgres + backend + nginx sidecar on :8080); local mirror via `docker-compose.local.yml` |

---

## The Five Systems (UI order)

Internal puzzle keys are unchanged from the original build; only display copy was rebranded. Display order is still `2 → 4 → 3 → 1 → 5` (defined by `PUZZLE_SEQUENCE` in `src/App.jsx:219`):

| System (UI) | Internal Puzzle | Gameplay | Measures (claimed) |
|-------------|-----------------|----------|--------------------|
| 1 — Pattern Core | `puzzle2` | Shape pattern prediction, 5 fixed trials (answers hardcoded `PATTERNS` in `PuzzleHUD.jsx:7-93`) | Logic (analytical), conscientiousness |
| 2 — Memory Vault | `puzzle4` | 12-card memory match, 10s memorize + 60s countdown (only timed puzzle; timeout → free retry, no penalty) | Conscientiousness, "digit span" |
| 3 — Crew Comms | `puzzle3` | Dialogue with 3 NPCs (scientist/engineer/child) + rescue prioritization | EQ, empathy |
| 4 — Trajectory Lab | `puzzle1` | Physics sandbox — build a path to roll a ball into a target; layout randomized per entry | Creativity, spatial planning |
| 5 — Signal Tracker | `puzzle5` | Follow the ball under 6 cups — **exactly 1 trial** (`p5TotalTrials = 1`, `PuzzleHUD.jsx:1096`) | Attention, composure |

---

## How Scoring Works

- Telemetry: `src/utils/telemetry.js` — per-puzzle counters (clicks, hints, errors, attempts, resets), start/end times, completion payloads, plus a chronological `actionsLog` of micro-events.
- Scoring: `src/utils/scoring.js` — point sums per trait (analytical, conscientiousness, stressManagement, eq, creativity) + 5 sub-metrics (logicalMapping, attentionConsistency, composureUnderPressure, empathyRigor, spatialInnovation). A puzzle contributes only if `completed && !skipped`. Final values clamped to 15–99 (0 if nothing completed).
- Triggered on last puzzle completion in `src/App.jsx:315-333`, then saved via `saveAssessmentResult` (`src/firebase.js`).
- Grade S/A/B/C from trait average (≥85/≥75/≥60) in `ResultsDashboard.jsx:42-59`.

### Known scoring/reporting caveats (do not "fix" without user request)

- **Percentile ("Top 35.4%") and cohort benchmark bars (72/70/65/68/64, "Enterprise cores") are hardcoded** in `ResultsDashboard.jsx:323,331,568-572` — no cohort data exists.
- **Careers engine not implemented** — `top_career: "N/A"`, `careers: []` hardcoded in `firebase.js:43-44`; DB columns exist but always receive N/A.
- The richest data — full `actionsLog` (per-trial response times, card flips, sandbox actions) — is **discarded at save time**; only `actionsCount` is sent (`firebase.js:38-41`).
- P4 "maxDigitSpan" is actually pairs-matched capped at 6 (`GameScene2D.jsx:402,410`); `pairsMatched`/`totalMoves`/time-remaining are never sent.
- P3 `discoveredNPCs` is never included in the completion payload, so the EQ bonus at `scoring.js:112` is unreachable.
- `?autosolve=true` / `?bypass=true` / `?puzzle=N` URL hooks generate synthetic perfect assessments indistinguishable from real ones in the DB (`App.jsx:224-242,341-389`).
- `/api/assessments` has no auth — any client can post arbitrary telemetry (`server/index.js:99`); server mock mode auto-accepts unknown logins (`server/index.js:191-199`).
- Report Reference ID is cosmetic, derived from operator name + timestamp (`ResultsDashboard.jsx:219`).

A full psychometric audit (mechanisms, data flow, scoring validity concerns, research questions) lives in **`GAME_MECHANISM_AND_DATA.md`** and **`PSYCHOMETRIC_RESEARCH_QUESTIONS.md`** (written 2026-09-22).

---

## Key Files

| File | Responsibility |
|------|----------------|
| `src/App.jsx` | App orchestrator, state initialization, puzzle completion lifecycle, autosolve/bypass hooks |
| `src/components/GameScene2D.jsx` | Canvas rendering and per-puzzle input handling (P1/P3/P4 logic; very large) |
| `src/components/PuzzleHUD.jsx` | Controls, timers, walkthrough, HUD, P2/P5 logic, phase transitions (very large) |
| `src/components/WelcomeScreen.jsx` | Landing / login / register / guest screen |
| `src/components/ResultsDashboard.jsx` | Final report with radar chart, grade, hardcoded percentile/benchmark |
| `src/utils/telemetry.js` | Behavioral event logging |
| `src/utils/scoring.js` | Telemetry → psychometric trait scores |
| `src/firebase.js` | Save pipeline: localStorage + POST `/api/assessments` + Firestore fallback |
| `src/i18n.js` | i18next config (fallback `en`, cache-bust `v=2`) |
| `server/index.js` | Express API, auth, assessment writes, DB schema init |
| `sidecar.conf` | nginx config for static + `/api` proxy (single exposed port in compose) |
| `REBRAND.md` | Escape Theta rebrand checklist + follow-up notes |
| `GAME_MECHANISM_AND_DATA.md` | Mechanism/data/scoring audit (for cross-game comparison) |
| `PSYCHOMETRIC_RESEARCH_QUESTIONS.md` | Validity/reliability/fairness research questions |

UI copy lives in `public/locales/{en,hi,es,gu}/translation.json` — always edit all four together (key + placeholder parity).

---

## Local Development

Full stack via Docker (recommended):
```bash
docker compose -f docker-compose.local.yml up --build
# frontend → http://localhost:5173, backend API proxied, postgres on host :5433
# (host 5432 is taken by another local stack — do not change the mapping)
```

Manual dev:
```bash
cd server && npm install && npm start   # API on :5000
npm install && npm run dev              # Vite dev server, proxies /api → :5000
```

Frontend dev server proxies `/api` to `localhost:5000` (`vite.config.js`).

---

## Deployment to the VM

```bash
# from project root — mirror source (excludes node_modules/dist/.git/.env*)
rsync -az --delete --exclude node_modules --exclude dist --exclude .git \
  --exclude '.env*' --exclude 'scratch/*.png' -e ssh ./ \
  pranav@escaperoom.asia-south1-c.promptwars-497703:~/psychometric-ar-game/

# rebuild + restart on the VM
ssh pranav@escaperoom.asia-south1-c.promptwars-497703 \
  'cd ~/psychometric-ar-game && docker compose up --build -d --remove-orphans'
```

The SSH alias works because of `gcloud compute config-ssh --project promptwars-497703`. Git remote is SSH: `git@github.com:kspranav-az/psychometric-ar-game.git` (HTTPS credential was removed from the macOS keychain; branch `staging`).

Verification after deploy: check `https://escaperoom.zetheta.me/` (200), the served locale JSONs (`/locales/en/translation.json` etc.), and that the JS bundle hash in the HTML matches the local build. Note: locales are runtime-loaded, so locale-only edits do not change the JS bundle hash — that's expected.

---

## Environment Variables

Frontend (Vite):
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`

Backend:
- `DATABASE_URL` (preferred), or `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `PORT` (default 5000)

---

## Testing & Debugging

- Playwright E2E: `scratch/verify_puzzles.js`
- Autosolve shortcut: append `?autosolve=true` to URL (synthetic perfect run — flagged rows are indistinguishable in the DB)
- Bypass welcome screen: append `?bypass=true`
- Direct puzzle: append `?puzzle=N` (1–5)

---

## UI Feature Status (deliberate disables, easy to restore)

- **LinkedIn share + Print buttons** — removed from report header (commit `7f2ed8f`)
- **Email report section** — commented out on report page (commit `98d8cf4`, `ResultsDashboard.jsx:627-674`)
- **Skip level button** — commented out in puzzle HUD (commit `2bf310c`, `PuzzleHUD.jsx:2098-2106`); `handleSkipPuzzle` remains as dead code

---

## Known Gaps

- No `README.md` exists.
- `render.yaml` references `Dockerfile.prod` which does not exist (deployment is the GCP VM, not Render).
- No test command is wired into `package.json`.
- Internal identifiers (DB name `psychometric`, container names, repo name) still use the old branding — changing `POSTGRES_DB` would orphan the existing volume data.
- Locale tags (`LOGIC`/`MEMORY`/…) are Latin in en/hi/gu but Spanish in es; some untouched keys in hi/es/gu still use old module/phase vocabulary (see `REBRAND.md` follow-ups).
- Components `GameScene2D.jsx` and `PuzzleHUD.jsx` are very large and mix rendering, physics, and game logic; P3/P5 handlers are duplicated across both.
- Pattern data (`PATTERNS`) is duplicated across components.
- Password hashing uses SHA-256, not bcrypt/Argon2.
- `totalTrials` mismatch between skip/autosolve payloads (20) and real play (5); skip payload field names for P5 don't match what `scoring.js` reads.
- Radar chart defaults missing trait scores to 50 even when the grade shows "unassessed" (`ResultsDashboard.jsx:130,447`).
