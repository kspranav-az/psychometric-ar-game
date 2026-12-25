# Project Context

> **State on 2026-12-25:** `16f055e` is live: the Result Record version with the practice save fix, the new record design and no analytics script on the record pages. A real practice run was saved with its record on `20ff576`. See the deploy log.

## What This Is

A browser-based **escape-room puzzle game**, branded **Escape Theta — A Zetheta Rescue Mission**. Players board a drifting ship and restore five systems. The game records what they do and shows the player a Result Record of the session. Three of the five systems are scored. The game makes no claim about the person (`RESULT_RECORD_STANDARD.md`).

> **Naming history:** the project was originally the "Psychometric Assessment Game" (files, DB, containers still carry `psychometric-ar-game` names — internal identifiers were deliberately left unchanged). In Sept 2026 the UI copy was rebranded to "Escape Theta"; see `REBRAND.md` for the full checklist and follow-ups.
>
> **Clarification on "AR":** older files/documents refer to an "AR" escape room, but the actual implementation is a **2D HTML5 Canvas + React web app** with no AR/VR, camera, or sensor usage.

---

## Quick Facts

| Item | Value |
|------|-------|
| Stack | React 18, Vite, HTML5 Canvas, Node.js, Express, PostgreSQL |
| Auth | Signed HTTP-only session cookie (`auth.sid`), Redis-backed. Three strategies: **zetheta handoff** (`/auth/login?token=…`), **OAuth/OIDC** (Authorization Code + PKCE against `https://zetheta.online`, production mode since 2026-12-02, `AUTH_MODE=oauth`), username/password + guest (`AUTH_MODE=local`, dev only); plus **Zeckathon event mode** (JWT launch handoff, `GET /auth/zeckathon?token=…`, production-live since 2026-12-03). Identities: separate ZeTheta (`oidc_*`) and Zeckathon (`zeckathon_*`) slots per account, two-way email linking with guards (`server/auth/identities.js`, production since 2026-12-06) |
| Persistence | PostgreSQL only. Practice runs in `assessments`, contest runs in `event_runs`/`pending_reports`, practice results to ZeTheta queued in `practice_reports` (sending **off** until D5), notice answers in `player_consents`. Started runs are in `game_runs`, records in `result_records`. The old Firestore and browser copies were removed from the code on 2026-12-25 (Firestore was never configured in production) |
| i18n | i18next + http-backend; 4 locales: `en`, `hi`, `es`, `gu` (parity enforced by `scratch/check_locale_parity.py`; cache-bust `queryStringParams v` in `src/i18n.js`, bump when keys change) |
| Tests | node suites, including `scratch/test_wording.mjs` (section 8 wording rules over all four languages), in `scratch/test_*.mjs` (consent and My data 14, auth 19, auth-integration 15, oauth 12, oauth-integration 19, jwt-handoff 9, event 15, score-profile 7, reporting 7, leaderboard 4, scoring 12, trusted-runs 10, result-record 13, record-pages 13, result-payloads 20, original-database 4, return-flow-linking 36); run all against freshly reset containers with `scratch/run_all_tests.sh` (several suites are not idempotent on a reused DB). Browser check of the notice and My data pages: `scratch/ui_notice.mjs` (after `npm run build`); record view, link and PDF: `scratch/ui_record.mjs`; full playthrough on desktop and by touch on a phone size: `scratch/ui_play.mjs` (about four minutes); shared test server in `scratch/lib/`; fixture harnesses `scratch/report-harness.html`, `scratch/event-harness.html` (via vite dev). No test command in `package.json` |
| Live URL | https://escaperoom.zetheta.online (Cloudflare → shared GCP VM `games-hub`, asia-south1-c, project `promptwars-497703`) since 2026-12-08; OAuth + event mode + Zeckathon return flow/account linking live. The old address was `escaperoom.zetheta.me` on the VM `escaperoom` |
| Deployment | Deploy from the **`production`** branch. `games-hub` runs this repo's `docker-compose.yml` plus the hub override (postgres + redis + backend + nginx sidecar, no host ports) behind the shared `edge-nginx`; see "Deployment" below. Local mirror via `docker-compose.local.yml` |
| Branches | `production` = what is approved for deployment (see the top for what is live); `main` = finished, tested work (default branch). Flow: `feature/*` → `main` → `production` → deployed. History only: `feature/result-record-phase-0` to `-5`, `chore/zetheta-online-hub`, `feat/return-flow-account-linking`, `staging` (on origin) and `phase1-scoring-rebuild` (local only, never pushed); all fully contained in `production` |

---

## The Five Systems (UI order)

Internal puzzle keys are unchanged from the original build; only display copy was rebranded. Display order is still `2 → 4 → 3 → 1 → 5` (defined by `PUZZLE_SEQUENCE` in `src/App.jsx`):

| System (UI) | Internal puzzle | Gameplay | Scored |
|-------------|-----------------|----------|--------|
| 1 Pattern Core | `puzzle2` | 15 pattern items, four options each | Yes: items answered correctly |
| 2 Memory Vault | `puzzle4` | 6 pairs of cards, 10 s look, 60 s to clear, free retry after a time-out | Yes: turns used, fewest possible is 6 |
| 3 Crew Comms | `puzzle3` | Talk to three survivors, then choose who leaves first | No. Which reply or survivor was chosen is not recorded |
| 4 Trajectory Lab | `puzzle1` | Build a path that rolls a ball into a target | No |
| 5 Signal Tracker | `puzzle5` | Follow the ball under 6 cups, 10 trials | Yes: trials answered correctly |

### How a run is scored

1. `POST /api/runs/start` creates a row in `game_runs` with a **plan**: order of the 15 pattern items, option positions, card seed, and ball, swaps and speed for each of the 10 cup trials. It also sets the attempt number (every started run counts, finished or not).
2. The browser plays that plan and records actions only.
3. `POST /api/assessments` sends `{ username, runId, log, device, language }`. Any score in the body is ignored. The server replays the log against the plan. Empty or unreadable log: 400. A log that breaks the rules or is faster than the screens allow: stored with `verified: false`, no results, score 0.
4. Results: pattern = correct ÷ 15; matching = 6 ÷ turns, over all decks (a retry keeps its turns); tracking = correct ÷ 10. **Score = mean of the three × 100, rounded.** This is also the contest score. Duration is measured by the server.

A completed run also gets a **Result Record** (`docs/RESULT_RECORD_RULES.md`), stored in the same transaction and never rebuilt.

One submission counts per run; a repeat gets the stored result. Pages opened before this version is deployed cannot submit, so deploy when no contest round is live.

---

## Key Files

| File | Responsibility |
|------|----------------|
| `src/App.jsx` | App orchestrator, state initialization, notice check before a run, puzzle completion lifecycle |
| `src/components/GameScene2D.jsx` | Canvas rendering and per-puzzle input handling (P1/P3/P4 logic; very large) |
| `src/components/PuzzleHUD.jsx` | Controls, timers, walkthrough, HUD, P2/P5 logic, phase transitions (very large) |
| `src/components/WelcomeScreen.jsx` | Landing / login / register / guest screen |
| `src/components/ResultsDashboard.jsx` | End of a practice run: the stored record (`RecordView.jsx`), link and PDF button |
| `src/utils/telemetry.js` | The action log of a run: `{ t, puzzle, action, … }` |
| `server/scoring/` | `plan.js` (what is random in a run, answer key), `score.js` (checks and replays the log, counts, score), `runs.js` (`game_runs` table, attempt number) |
| `src/saveRun.js` | Starts a run (POST `/api/runs/start`) and saves a finished one (POST `/api/assessments`, with retries); clears copies older versions left in the browser |
| `src/components/NoticeScreen.jsx`, `MyData.jsx`, `src/consent.js` | Notice and age question before the first run; "My data" page |
| `src/i18n.js` | i18next config (fallback `en`, cache-bust `queryStringParams: { v }`) |
| `server/index.js` | Express API, all three auth strategies + event launch route, assessment/event-run writes, DB schema init |
| `server/auth/` | `jwtHandoff.js` (Zeckathon launch tokens), `oauth.js` + `oauthVerify.js` (OIDC + PKCE), `zetheta.js` (platform handoff), `session.js` (Redis sessions), `middleware.js`, `routes.js`, `identities.js` (external identity → account, two slots + linking rules, boot migration `migrateIdentitySlots`) |
| `server/events/` | `provisioning.js` (event CRUD), `scoreProfile.js` (frozen facets), `report.js` (§8.1 body + outbox drain), `rateLimit.js`, `returnUrl.js` (validate Zeckathon `return_url`) |
| `server/privacy/` | `players.js` (player ids, guest cookie, public handles), `consent.js` (append-only consent rows), `playerData.js` (view, download, delete), `retention.js` (purge), `routes.js` |
| `server/records/` | The Result Record: `build.js` (rules), `text.js` (all wording, four languages), `store.js` (`result_records` table), `links.js` + `pages.js` (hosted pages `/r/<token>` and `/verify/<recordId>`, server-rendered; consent is read on every request), `payload.js` (what a result sent to a platform may contain), `record.css` + `logo.svg` (the look of the record: one stylesheet for the hosted page, the player's view and both PDFs; `src/components/RecordView.jsx` imports it, so a layout change goes in `pages.js` and `RecordView.jsx` together. A record prints on one A4 page; `ui_record.mjs` checks it). Rule sheet: `docs/RESULT_RECORD_RULES.md` |
| `server/practice/report.js` | ZeTheta practice-results outbox + drain (off unless `ZETHETA_PRACTICE_REPORTING=true`) |
| `src/components/EventEndScreen.jsx` / `EventLeaveControl.jsx`, `src/session.js` | Zeckathon end screen + "Back to Zeckathon", leave-mid-run control, `/auth/me` loader |
| `sidecar.conf` | nginx config for static + `/api`, `/auth/`, `/r/` and `/verify/` proxy (single exposed port in compose) |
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

Frontend dev server proxies `/api`, `/auth`, `/r/` and `/verify/` to `localhost:5001` (`vite.config.js`); set `VITE_AUTH_MODE=local` as a shell env to get the username/password form in dev (`.env*` files are git-ignored except `.env.example`).

---

## Deployment

### Branch rule (since 2026-12-24)

```
feature/*  ->  main  ->  production  ->  deployed
```

- `main` holds finished, tested work. `production` holds what is approved for deployment and should match the live site; deploy soon after merging, because the next deploy ships whatever is on it. Every push or merge to it is a deploy request and needs the owner's go-ahead.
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
- **2026-12-25 (record pages without analytics)** — `16f055e` deployed by the owner. `b5cd942` sends `Cache-Control: no-store, no-transform` on the record pages, so Cloudflare no longer adds its script. Checked live: no script in `/verify/…` and `/r/…` (made-up links, "not found" pages), header present, database connected, sign-in and Zeckathon launch addresses redirect. Not checked: a real player's record page (needs a sign-in). The game page still has the script (see Open Items).
- **2026-12-25 (record design)** — `a52242a` deployed by the owner: one design for the Result Record in the player's view, the hosted pages and both PDFs. Checked live: script, style and text files identical to the local build, new design on `/verify/…`. This check found the Cloudflare script on the record pages; their security policy kept it from sending anything.
- **2026-12-25 (later)** — Result Record version deployed by the deployment session; `/api/status` has the `notice` block and `/verify/rr_x` answers 404. **Fault found:** the live `assessments` table was made by the first version and still required `top_career` and `careers`, which the code stopped filling on 2026-09-28, so every practice save failed (confirmed in the backend log). Earlier versions hid this with a browser copy. Fix `2cf98c2` makes the two columns optional at start and keeps their contents; test: `scratch/test_original_database.mjs`. Redeployed the same day (`20ff576`); a signed-in practice run was saved and showed its record.
- **2026-12-25** — repo only: the Result Record work (phases 0 to 5) merged into `main`, and `production` fast-forwarded `e180415` → `ace7f05` with the owner's approval. Checked the same day: the live `/api/status` has no `notice` block, so the old version is still running.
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

**Verification for the Result Record features:** `/api/status` includes a `notice` block with the privacy policy address and contact filled in; `/verify/rr_x` → 404 with the record check page (a 200 with the game's start page means the request does not reach the backend: old sidecar config or the hub's edge nginx); `POST /api/runs/start` signed out → 401; then one guest run in the browser: notice, five puzzles, record, My data, delete.

---

## Environment Variables

Frontend (Vite):
- `VITE_AUTH_MODE` — build-time; set to `local` to show the username/password form (dev only, e.g. via shell env; `.env*` is git-ignored except `.env.example`). Absent = zetheta mode.

Backend (`server/index.js`):
- `DATABASE_URL` (preferred), or `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `PORT` (default 5000)
- **Auth (required in production; backend fails fast if missing):**
  - `SESSION_SECRET` — min 32 chars; signs session cookies and record links, and derives the display handles, so changing it breaks links already given out. **Must be present in the VM `.env` before deploy.**
  - `REDIS_URL` — session store (compose wires `redis://redis:6379`; in-memory dev fallback only when not production)
  - `ZETHETA_API_URL` — token validation endpoint (default `https://www.zetheta.com/wp-json/promptwar/v1/user`)
  - `AUTH_MODE` — `zetheta` (default; platform login only, register/login endpoints 404) | `local` (adds username/password + guest) | `oauth` (OIDC Authorization Code + PKCE against any standards IdP; §3.6 of AUTH_INTEGRATION_REQUIREMENTS.md, implemented 2026-11-29 — pending-state in Redis `auth:oauth:<state>` per the doc, diverging from the promptwars reference's cookie storage)
  - OAuth mode only (all required when `AUTH_MODE=oauth`; boot fails fast otherwise): `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_AUTHORIZATION_URL`, `OAUTH_TOKEN_URL`, `OAUTH_JWKS_URL`, `OAUTH_REDIRECT_URI`, `OAUTH_ISSUER`, `OAUTH_AUDIENCE`
  - `SESSION_NAME` (default `auth.sid`), `SESSION_MAX_AGE_MS` (default 30 days), `SESSION_DOMAIN` (unset = host-only cookie)
  - `AUTH_LOGIN_REDIRECT` (default `/`), `AUTH_LOGOUT_REDIRECT` (default `/login`)
  - `MOCK_MODE=true` — dev only: lets the server run without a database; never set in production
- **Result Record (`RESULT_RECORD_STANDARD.md`):**
  - `DATA_RETENTION_DAYS` (default 365; an unusable value falls back to 365): runs, reports and notice answers older than this are deleted at boot and once a day
  - `PRIVACY_POLICY_URL` (https only), `PRIVACY_CONTACT`: shown on the notice screen; while unset it shows a "not set yet" placeholder and the server warns at boot
  - `RESULT_RECORD_REPORTING` — `true` adds the full record (`data.report`) to results sent to either platform, for adults who agreed to employer sharing; **leave off** until both platforms confirm how they treat it
- **Event mode (Zeckathon; all optional — missing vars boot-WARN and event endpoints 503, deliberate staged-rollout policy, `EVENT_MODE_REQUIREMENTS.md` §4.5; implemented 2026-12-03, see `EVENT_VERIFICATION.md`):**
  - `JWT_HANDOFF_JWKS_URL`, `JWT_HANDOFF_ISSUER`, `JWT_HANDOFF_AUDIENCE` — RS256 launch-token verification (third auth strategy, `server/auth/jwtHandoff.js`)
  - `EVENT_PROVISIONING_API_KEYS` — comma-separated **sha256 hashes** of provisioning keys
  - `ZECKATHON_RESULTS_URL` (default `https://www.zeckathon.com/api/games/round-results`), `ZECKATHON_API_KEY` — completion-time score report (server-side only, never logged)
  - `PUBLIC_BASE_URL` (default `https://escaperoom.zetheta.online`) — used to build the `launchUrl` returned by provisioning, and record links (`/r/`, `/verify/`)
  - `ZECKATHON_RETURN_ORIGIN` (default `https://www.zeckathon.com`) — the only origin a launch token's `return_url` may use; also the "Back to Zeckathon" fallback
  - `REPORT_DRAIN_INTERVAL_MS` (default 30000) — drain tick for both outboxes (tests use 1000)
- **Practice reporting to ZeTheta (oauth mode only; not set on the VM):**
  - `ZETHETA_PRACTICE_REPORTING` — `true` to send normal runs to ZeTheta; **leave unset** until the practice score mapping (decision D5, `IMPLEMENTATION_DECISIONS.md` §8) is ratified
  - `ZETHETA_RESULTS_URL` (default `https://zetheta.online/api/v1/games/results`), `ZETHETA_GAMES_URL` (default `https://zetheta.online/candidate/games`, the "Back to ZeTheta" target)

---

## Testing & Debugging

- All server suites: `bash scratch/run_all_tests.sh` (needs the two test containers; slow or busy machines can make the 2 s database connection limit fail, so rerun when idle)
- Browser checks, after `npm run build`: `node scratch/ui_notice.mjs`, `ui_record.mjs`, `ui_play.mjs` (each takes an optional screenshot folder). `TEST_PG_CONTAINER`, `TEST_PG_PORT` and `TEST_REDIS_PORT` point the suites that use `scratch/lib/harness.mjs` at other containers, so groups can run side by side
- The old `?autosolve`, `?bypass` and `?puzzle=N` shortcuts no longer exist, so `scratch/verify_puzzles.js`, which used them, does not work.

---

## Consent and player data

- **Who owns a run:** `player_id` is `u:<username>` for accounts and `g:<uuid>` for guests. A guest gets the same id back under the same name on the same device (signed cookie `escape.guest`). The typed name is never used to look anything up.
- **Notice:** shown before the first run and again when `NOTICE_VERSION` in `server/privacy/consent.js` changes. The server refuses to save a run without a current answer (403 `consent_required`).
- **Age:** one yes/no question. "No" or no answer means sharing with employers is stored as false and cannot be turned on. A platform "minor" signal (`age_band: "minor"` or `is_minor: true` in the verified claims) always wins; neither platform sends one today.
- **My data:** see, download, change sharing, delete. Deleting an account's data removes the account too; contest rows keep only score and time, without a name.
- **Record links** work only for an adult with sharing on, and stop when sharing is turned off, the data is deleted or retention has passed. Results still waiting to be sent then lose their details too.
- **Old runs** saved without a `player_id`: contest runs and practice runs that were reported to ZeTheta are matched to the account. Other old practice runs carry only a typed name that anyone could have used, so they are shown to nobody and leave through retention.
- **Contest standings** show a derived handle (for example `Orion-04217`), never a name. Changing `SESSION_SECRET` changes the handles.

---

## Open Items (as of 2026-12-25)

- **Cloudflare Web Analytics** adds its script to every page of the site. The record pages (`/r/`, `/verify/`) must have no tracking and refuse it with `Cache-Control: no-transform`; after a deploy, check that `cloudflareinsights` is not in their HTML. The game pages still get it: turn it off in the Cloudflare dashboard or name it in the privacy policy (owner).
- **`PRIVACY_POLICY_URL` and `PRIVACY_CONTACT` are not set on the live site** (checked 2026-12-25): the notice shows "not set yet". The owner has to supply both.
- **Owner decisions:** confirm the contest score (mean of the three tasks); keep saving guest runs or not; show the score on the contest end screen or not (D4, shows none today).
- **To settle with ZeTheta and Zeckathon:** how they treat `data.report`; that facet names changed and facets are now often absent; whether the game id `psychometric-ar-game` can change, since it contains a word the standard forbids. The contest activity label also still reads "Escape Thea".
- **Translations:** the Hindi, Spanish and Gujarati texts of the notice, My data and the record still need a check by a native speaker.
- **Not tried yet:** a physical phone (touch was tested at phone size in a browser) and a live contest run on this version.
- **Old address is down** (checked 2026-12-24): `https://escaperoom.zetheta.me` times out instead of redirecting to `.zetheta.online`, so old links and any Zeckathon launch URL still on it fail. `ZECKATHON_INTEGRATION.md`, `EVENT_VERIFICATION.md` and `AUTH_VERIFICATION.md` still show the old address.
- **D5 — practice score mapping** (`IMPLEMENTATION_DECISIONS.md` §8): the score now exists (mean of the three tasks, same as a contest run) but until the owner confirms it for practice, `ZETHETA_PRACTICE_REPORTING` stays unset and normal runs are not sent to ZeTheta (the "Back to ZeTheta" button on the report is live regardless).
- **First real Zeckathon round on the new code**: end screen → "Back to Zeckathon", leave-mid-run and launch-error return are covered by `scratch/test_return_flow_linking.mjs` but not yet exercised by a live Zeckathon launch.
- **Stale test runs in prod**: `Escape Theta Tester` and `test` each hold one abandoned `IN_PROGRESS` event run (no outbox rows; harmless).

---

## Before deploying the Result Record version

Deployed 2026-12-25; kept as the checklist for the settings.

- New settings for the VM `.env`: `PRIVACY_POLICY_URL`, `PRIVACY_CONTACT`; optional `DATA_RETENTION_DAYS` (365), `PUBLIC_BASE_URL` (record links; defaults to `https://escaperoom.zetheta.online`). Leave `RESULT_RECORD_REPORTING` unset.
- Deploy while no contest round is live: open pages of the old version cannot submit, and older runs in a round have score 0 while new ones have a real score.
- Check that `pending_reports` is empty first: a result queued by the old version still carries its old facets.
- The database changes only add tables and columns (checked by starting this version on a database made by the production code).
- `/r/` and `/verify/` must reach this app through the hub's edge nginx (the sidecar here already forwards them).
- Server and proxy logs hold IP addresses: they must not be kept longer than `DATA_RETENTION_DAYS`. This repo cannot enforce that.
- `SESSION_SECRET` also signs record links and derives display handles: changing it breaks every link already given out.

---

## Known Gaps

- No `README.md` exists.
- `render.yaml` references `Dockerfile.prod` which does not exist (deployment is the GCP VM, not Render).
- No test command is wired into `package.json`.
- Internal identifiers (DB name `psychometric`, container names, repo name) still use the old branding — changing `POSTGRES_DB` would orphan the existing volume data.
- Locale tags (`LOGIC`/`MEMORY`/…) are Latin in en/hi/gu but Spanish in es; some untouched keys in hi/es/gu still use old module/phase vocabulary (see `REBRAND.md` follow-ups).
- Components `GameScene2D.jsx` and `PuzzleHUD.jsx` are very large and mix rendering, physics, and game logic; P3 handlers are split across both.
- The pattern answer key is in both `src/data/patterns.js` (the game shows the right answer after each item) and `server/scoring/plan.js`; `scratch/test_scoring.mjs` fails if they differ. Change `CONTENT_VERSION` in `plan.js` when the items change.
- Because the right answers are in the browser, a log that is made up but keeps to every rule and time limit cannot be told apart from real play.
- Password hashing uses SHA-256, not bcrypt/Argon2.

