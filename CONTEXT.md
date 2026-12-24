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
| Auth | Signed HTTP-only session cookie (`auth.sid`), Redis-backed. Three strategies: **zetheta handoff** (`/auth/login?token=…`), **OAuth/OIDC** (Authorization Code + PKCE against `https://zetheta.online`, production mode since 2026-12-02, `AUTH_MODE=oauth`), username/password + guest (`AUTH_MODE=local`, dev only); plus **Zeckathon event mode** (JWT launch handoff, `GET /auth/zeckathon?token=…`, production-live since 2026-12-03). Identities: separate ZeTheta (`oidc_*`) and Zeckathon (`zeckathon_*`) slots per account, two-way email linking with guards (`server/auth/identities.js`, production since 2026-12-06) |
| Persistence | PostgreSQL → Firebase Firestore fallback → LocalStorage (all three written from the client save pipeline); event-mode runs persist to `event_runs`/`pending_reports` and **never** touch `assessments`; event runs are server-only on the client (no LocalStorage/Firestore); practice results to ZeTheta queue in `practice_reports` (table live, sending **off** until D5) |
| i18n | i18next + http-backend; 4 locales: `en`, `hi`, `es`, `gu` (395 leaf keys each, parity enforced by `scratch/check_locale_parity.py`; cache-bust `queryStringParams v` in `src/i18n.js`, bump when keys change) |
| Tests | 11 node suites in `scratch/test_*.mjs` (auth 19, auth-integration 15, oauth 12, oauth-integration 19, jwt-handoff 9, event 15, score-profile 7, reporting 7, leaderboard 4, scoring fixtures, return-flow-linking 36); run all against freshly reset containers with `scratch/run_all_tests.sh` (several suites are not idempotent on a reused DB). Playwright `scratch/verify_puzzles.js`; fixture harnesses `scratch/report-harness.html`, `scratch/event-harness.html` (via vite dev). No test command in `package.json` |
| Live URL | https://escaperoom.zetheta.online (Cloudflare → shared GCP VM `games-hub`, asia-south1-c, project `promptwars-497703`) since 2026-12-08; OAuth + event mode + Zeckathon return flow/account linking live. The old address was `escaperoom.zetheta.me` on the VM `escaperoom` |
| Deployment | Deploy from the **`production`** branch. `games-hub` runs this repo's `docker-compose.yml` plus the hub override (postgres + redis + backend + nginx sidecar, no host ports) behind the shared `edge-nginx`; see "Deployment" below. Local mirror via `docker-compose.local.yml` |
| Branches | `production` = exactly what is deployed; `main` = finished, tested work (default branch). Flow: `feature/*` → `main` → `production` → deployed. History only: `chore/zetheta-online-hub`, `feat/return-flow-account-linking`, `staging` (on origin) and `phase1-scoring-rebuild` (local only, never pushed); all fully contained in `production` |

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
| `src/i18n.js` | i18next config (fallback `en`, cache-bust `queryStringParams: { v }`) |
| `server/index.js` | Express API, all three auth strategies + event launch route, assessment/event-run writes, DB schema init |
| `server/auth/` | `jwtHandoff.js` (Zeckathon launch tokens), `oauth.js` + `oauthVerify.js` (OIDC + PKCE), `zetheta.js` (platform handoff), `session.js` (Redis sessions), `middleware.js`, `routes.js`, `identities.js` (external identity → account, two slots + linking rules, boot migration `migrateIdentitySlots`) |
| `server/events/` | `provisioning.js` (event CRUD), `scoreProfile.js` (frozen facets), `report.js` (§8.1 body + outbox drain), `rateLimit.js`, `returnUrl.js` (validate Zeckathon `return_url`) |
| `server/practice/report.js` | ZeTheta practice-results outbox + drain (off unless `ZETHETA_PRACTICE_REPORTING=true`) |
| `src/components/EventEndScreen.jsx` / `EventLeaveControl.jsx`, `src/session.js` | Zeckathon end screen + "Back to Zeckathon", leave-mid-run control, `/auth/me` loader |
| `sidecar.conf` | nginx config for static + `/api` + `/auth/` proxy (single exposed port in compose) |
| `REBRAND.md` | Escape Theta rebrand checklist + follow-up notes |
| `GAME_MECHANISM_AND_DATA.md` | Mechanism/data/scoring audit (for cross-game comparison) |
| `PSYCHOMETRIC_RESEARCH_QUESTIONS.md` | Validity/reliability/fairness research questions |
| `AUTH_VERIFICATION.md` / `EVENT_VERIFICATION.md` | Agent-facing "how auth / event mode works + how to verify" guides |
| `ZECKATHON_INTEGRATION.md` / `EVENT_MODE_VALIDATION_PLAYBOOK.md` | Partner-facing integration contract / portable validation playbook for sibling games |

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
npm install && docker compose -f docker-compose.local.yml up -d   # API on :5001 (compose; macOS ControlCenter squats :5000)
npm install && npm run dev                                        # Vite dev server, proxies /api + /auth → :5001
```

Frontend dev server proxies `/api` and `/auth` to `localhost:5001` (`vite.config.js`); set `VITE_AUTH_MODE=local` as a shell env to get the username/password form in dev (`.env*` files are git-ignored and can't be committed).

---

## Deployment

### Branch rule (since 2026-12-24)

```
feature/*  ->  main  ->  production  ->  deployed
```

- `main` holds finished, tested work. `production` holds exactly what is deployed; every push or merge to it is a deploy request and needs the owner's go-ahead.
- `production` only moves forward by merging `main` into it (fast-forward where possible). Never commit directly on it, and never force-push `production` or `main`.
- Deploys are still started by hand; there is no CI/CD yet. Rollout status: `PRODUCTION_BRANCH_PLAN.md`.

### Deploying to games-hub

The checkout is `/opt/games/psychometric-ar-game` on the VM `games-hub`; the hub's game name is `escaperoom`. The scripts live in the separate `games-hub/` folder (`README.md` there is the runbook) and are owned by the deployment session.

```bash
# on origin: production must already contain the commit to deploy (owner approval first)
gcloud compute ssh games-hub --zone asia-south1-c --command \
  "sg docker -c '/opt/games/_hub/scripts/deploy-game.sh escaperoom origin/production'"

# basic checks, run from the folder that contains games-hub/
games-hub/scripts/smoke.sh escaperoom
```

Always pass `origin/production`: as of 2026-12-24 the script's default is still `origin/main`. It fetches, checks out the ref, builds, restarts and appends to `/opt/games/_hub/deploy.log`. The VM's `.env` holds all secrets and is never committed or printed.

**Old setup (until 2026-12-08, history only):** GCP VM `escaperoom` (asia-south1-c, project `promptwars-497703`), app dir `~/psychometric-ar-game` (rsync mirror, **no `.git`**). Edge: Cloudflare terminates TLS → origin VM `:80` (the compose sidecar). The VM's `.env` (survives rsync; `--exclude '.env*'`) holds `NGINX_PORT`, `POSTGRES_USER/PASSWORD/DB`, and since 2026-11-22 `SESSION_SECRET`.

**Deploy log** (entries before 2026-12-08 are about the old VM; its backups are there, not on `games-hub`):
- **2026-12-24** — repo only, no redeploy: `production` created at `e180415` and `main` fast-forwarded to the same commit.
- **2026-12-08** — moved to `games-hub` and `escaperoom.zetheta.online` (`e180415`): sidecar takes the client IP from the edge proxy, Express `trust proxy` = 1, default `PUBLIC_BASE_URL` on the new host. Details: `games-hub/DOMAIN_MIGRATION.md`.
- **2026-12-06** — Return flow + account linking deployed (`main` @ merge of `feat/return-flow-account-linking`). Pre-deploy: B4 read-only audit clean (IMPLEMENTATION_PLAN_RETURN_FLOW.md §4); backups `~/db-backup-20261206-1042-pre-returnflow.sql` and `.env.bak-20261206-1042-returnflow` on the VM. No `.env` change (practice reporting stays off — D5 open). Boot log: `✅ Identity slots: moved 3 Zeckathon identities out of the oidc slot.` — Escape Theta Tester/zk:385, Test Admin/zk:386, test/zk:6 now in `zeckathon_*`; `Harsh_Company` keeps its ZeTheta identity in `oidc_*`. Live verified: bundle hash matches local build, `/api/status` has `zeckathon_return_origin`, `/auth/login` → zetheta.online with PKCE, launch error → `/login?error=missing_token&src=zeckathon`, `/api/events/run-status` + `/leave` 401 unauthenticated, locales v=4 served with the new keys, `practice_reports` table created (empty).
- **2026-12-04 (later)** — OAuth IdP moved to the official address: the four `OAUTH_ISSUER/AUTHORIZATION_URL/TOKEN_URL/JWKS_URL` vars in the VM `.env` switched from `https://34.100.229.153.sslip.io` (cert lapsed — login was a browser connection error) to `https://zetheta.online` (`/oauth/authorize`, `/oauth/token`, `/oauth/jwks`; matches its discovery doc). Client id/secret/redirect/audience unchanged; backup at `.env.bak-20261204-oauth-sslip`; backend recreated only (no rebuild). Live verified: `/auth/login` → 302 to `zetheta.online/oauth/authorize` with PKCE, IdP accepts client, site + `/api/status` OK, event launch gate unchanged. The single pre-existing OAuth user row (`Harsh_Company`) had `oidc_issuer` updated from the sslip address to `https://zetheta.online` (same `sub`) so it relinks instead of hitting the "already linked" guard.
- **2026-12-04** — repo state, no VM change: `phase1-scoring-rebuild` merged into `main` (`350cb13`, `--no-ff`, 69 commits: auth integration + OAuth + Zeckathon event mode + all docs/playbooks) and pushed to `origin/main`. Production VM unchanged (rsync mirror already runs this code). `main` is now the production line going forward.
- **2026-12-03 (later)** — Zeckathon keys received and event mode switched live on the VM: `JWT_HANDOFF_*` (iss `https://www.zeckathon.com`, aud `escape-theta`, JWKS at `zeckathon.com/api/games/launch/jwks.json`), sha256 hashes of the two provisioning keys (`zkp_…` primary + spare), `zkg_…` reporting key, `PUBLIC_BASE_URL` — all appended to the VM `.env`; backend recreated, boot log clean (no event-mode warning). Live smoke green: provisioning 201 + idempotent 200 (both keys valid, bad key 401), launch `missing_token`/`invalid_token` 302s, leaderboard 200, JWKS reachable from the VM (200). **Contract loop closed same day:** Zeckathon's real round `zk-h38-r1` auto-provisioned (`evt_56141c080ecd2b0d86`), real launches landed sessions, run COMPLETED and reported `SENT 201` with repeat deliveries deduped `DUPLICATE 200`; their token/provisioned `ends_at` mismatch exercised the warn-and-trust-ours path; result with facets confirmed on the Zeckathon dashboard. Event mode is production-live.
- **2026-12-03** — Zeckathon event mode deployed (branch `phase1-scoring-rebuild`, commit `12ab5ed`): provisioning API, JWT launch handoff (`/auth/zeckathon`), event-path scoring + `event_runs`/`pending_reports` tables (self-applied, additive), Zeckathon reporting outbox/drain, public in-game leaderboard, welcome-screen event banner + standings. **Event endpoints 503 by design until Zeckathon issues the real keys** (boot-warn policy; the compose passthroughs for `JWT_HANDOFF_*` / `ZECKATHON_*` / `EVENT_PROVISIONING_API_KEYS` / `PUBLIC_BASE_URL` are live — flip on by appending the vars to the VM `.env`). Live verified: site 200, `/api/status` JSON (`auth_mode=oauth` unchanged), OAuth login → IdP 302 with PKCE intact, bundle hash matches local build, event endpoints 503-gated.
- **2026-12-02** — OAuth mode deployed and switched live: `AUTH_MODE=oauth` with the Zetheta IdP (`34.100.229.153.sslip.io`, replaced by `zetheta.online` on 2026-12-04), 8 `OAUTH_*` vars in the VM `.env`, compose passthrough for those vars added (commit `1df2de0` — first boot fail-fasted as designed until the passthrough landed), welcome-screen "Login with Zetheta" button (renders when `/api/status` reports `auth_mode=oauth`). Live verified: `/auth/login` → 302 to IdP with PKCE S256, callback route up, zetheta `?token=` handoff now 404, guest flow still works. **Note:** the platform-token entry is off in oauth mode; flip `AUTH_MODE` in the VM `.env` back to `zetheta` to restore it.
- **2026-11-22** — auth integration deployed (working tree of branch `phase1-scoring-rebuild`, last commit `95a617f`). Prior live build was the 2026-09-18 rebrand. `SESSION_SECRET` generated on the VM, redis container added, DB migration self-applied (postgres volume preserved, no data loss). All five verification steps below passed live. **Pending on the Zetheta platform side:** point the school-platform post-login redirect at `https://escaperoom.zetheta.me/auth/login?token=…` — until then real platform logins end at `?error=invalid_token` (verified correct fail path) and only guest play is reachable.

**Requirements:** `docker-compose.yml` refuses to start without `SESSION_SECRET` (min 32 chars; `openssl rand -hex 32`). The backend runs with `NODE_ENV=production` and fails fast on missing required auth vars; cookies are `Secure`. DB migrations apply themselves when the backend starts.

Git remote is SSH: `git@github.com:kspranav-az/psychometric-ar-game.git`.

**Verification after deploy:**
1. `docker compose ps` — all four containers up; backend + postgres + redis `healthy`
2. `docker compose logs psychometric-ar-game-backend` — `✅ Connected to Redis session store`, `✅ Database schema initialized`
3. `https://escaperoom.zetheta.online/` → 200 (served locale JSONs, JS bundle hash matches local build; locales are runtime-loaded so locale-only edits don't change the bundle hash — expected)
4. `https://escaperoom.zetheta.online/auth/status` → JSON (on pre-auth deploys this returns `200 text/html` — the old sidecar's SPA fallback — so JSON confirms the new sidecar conf is live)
5. `/auth/login` → 302 to `https://zetheta.online/oauth/authorize` with `redirect_uri` on `escaperoom.zetheta.online`; `/auth/me` signed out → 401

**Rollback:** with the owner's approval, run `deploy-game.sh escaperoom <last good commit>` on the hub, then revert the bad change on `main` and merge that into `production` so the branch matches what runs again (migrations are additive, old code ignores the new columns). **Exception — identity slots (2026-12-06):** code older than the return-flow merge reads Zeckathon logins from `oidc_*`, so rolling back past `915e24f` also needs the rollback SQL in `IMPLEMENTATION_PLAN_RETURN_FLOW.md` §4, deploy checklist step 6 (moves `zeckathon_*` back); a full DB dump from just before that deploy is at `~/db-backup-20261206-1042-pre-returnflow.sql` on the old `escaperoom` VM (it predates the move, so it lacks newer data).

**Verification for the return-flow features:** `/api/status` includes `zeckathon_return_origin`; `/auth/zeckathon` with no token → 302 `/login?error=missing_token&src=zeckathon`; `/api/events/run-status` and `POST /api/events/leave` → 401 when signed out. A `return_url` is honoured only from inside a verified launch token (query-string values are ignored by design).

---

## Environment Variables

Frontend (Vite):
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- `VITE_AUTH_MODE` — build-time; set to `local` to show the username/password form (dev only, e.g. via shell env; `.env*` is git-ignored and un-committable). Absent = zetheta mode.

Backend (`server/index.js`):
- `DATABASE_URL` (preferred), or `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `PORT` (default 5000)
- **Auth (required in production; backend fails fast if missing):**
  - `SESSION_SECRET` — min 32 chars; signs session cookies. **Must be present in the VM `.env` before deploy.**
  - `REDIS_URL` — session store (compose wires `redis://redis:6379`; in-memory dev fallback only when not production)
  - `ZETHETA_API_URL` — token validation endpoint (default `https://www.zetheta.com/wp-json/promptwar/v1/user`)
  - `AUTH_MODE` — `zetheta` (default; platform login only, register/login endpoints 404) | `local` (adds username/password + guest) | `oauth` (OIDC Authorization Code + PKCE against any standards IdP; §3.6 of AUTH_INTEGRATION_REQUIREMENTS.md, implemented 2026-11-29 — pending-state in Redis `auth:oauth:<state>` per the doc, diverging from the promptwars reference's cookie storage)
  - OAuth mode only (all required when `AUTH_MODE=oauth`; boot fails fast otherwise): `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_AUTHORIZATION_URL`, `OAUTH_TOKEN_URL`, `OAUTH_JWKS_URL`, `OAUTH_REDIRECT_URI`, `OAUTH_ISSUER`, `OAUTH_AUDIENCE`
  - `SESSION_NAME` (default `auth.sid`), `SESSION_MAX_AGE_MS` (default 30 days), `SESSION_DOMAIN` (unset = host-only cookie)
  - `AUTH_LOGIN_REDIRECT` (default `/`), `AUTH_LOGOUT_REDIRECT` (default `/login`)
  - `MOCK_MODE=true` — dev-only synthetic-run flag; never set in production
- **Event mode (Zeckathon; all optional — missing vars boot-WARN and event endpoints 503, deliberate staged-rollout policy, `EVENT_MODE_REQUIREMENTS.md` §4.5; implemented 2026-12-03, see `EVENT_VERIFICATION.md`):**
  - `JWT_HANDOFF_JWKS_URL`, `JWT_HANDOFF_ISSUER`, `JWT_HANDOFF_AUDIENCE` — RS256 launch-token verification (third auth strategy, `server/auth/jwtHandoff.js`)
  - `EVENT_PROVISIONING_API_KEYS` — comma-separated **sha256 hashes** of provisioning keys
  - `ZECKATHON_RESULTS_URL` (default `https://www.zeckathon.com/api/games/round-results`), `ZECKATHON_API_KEY` — completion-time score report (server-side only, never logged)
  - `PUBLIC_BASE_URL` (default `https://escaperoom.zetheta.online`) — used to build the `launchUrl` returned by provisioning
  - `ZECKATHON_RETURN_ORIGIN` (default `https://www.zeckathon.com`) — the only origin a launch token's `return_url` may use; also the "Back to Zeckathon" fallback
  - `REPORT_DRAIN_INTERVAL_MS` (default 30000) — drain tick for both outboxes (tests use 1000)
- **Practice reporting to ZeTheta (oauth mode only; not set on the VM):**
  - `ZETHETA_PRACTICE_REPORTING` — `true` to send normal runs to ZeTheta; **leave unset** until the practice score mapping (decision D5, `IMPLEMENTATION_DECISIONS.md` §8) is ratified
  - `ZETHETA_RESULTS_URL` (default `https://zetheta.online/api/v1/games/results`), `ZETHETA_GAMES_URL` (default `https://zetheta.online/candidate/games`, the "Back to ZeTheta" target)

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

## Open Items (as of 2026-12-24)

- **Old address is down** (checked 2026-12-24): `https://escaperoom.zetheta.me` times out instead of redirecting to `.zetheta.online`, so old links and any Zeckathon launch URL still on it fail. `ZECKATHON_INTEGRATION.md`, `EVENT_VERIFICATION.md` and `AUTH_VERIFICATION.md` still show the old address.
- **D5 — practice score mapping** (`IMPLEMENTATION_DECISIONS.md` §8): until ratified, `ZETHETA_PRACTICE_REPORTING` stays unset and normal runs are not sent to ZeTheta (the "Back to ZeTheta" button on the report is live regardless).
- **First real Zeckathon round on the new code**: end screen → "Back to Zeckathon", leave-mid-run and launch-error return are covered by `scratch/test_return_flow_linking.mjs` but not yet exercised by a live Zeckathon launch.
- **Stale test runs in prod**: `Escape Theta Tester` and `test` each hold one abandoned `IN_PROGRESS` event run (no outbox rows; harmless).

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
