# Event Mode (Zeckathon) — Mechanism & Verification Guide

Agent-facing companion to `AUTH_VERIFICATION.md` (auth modes) — how event mode
actually works end-to-end in this repo, and how to verify each piece. Written
2026-12-03 on branch `phase1-scoring-rebuild` (deployed same day, see
`CONTEXT.md` deploy log). Contracts: `EVENT_MODE_REQUIREMENTS.md`,
`AUTH_INTEGRATION_REQUIREMENTS.md` §Event Mode, portfolio spec
`../EVENT_MODE_INTEGRATION_SPEC.md`.

---

## 1. Architecture at a glance

```
Zeckathon platform                        this game (Escape Thea)
─────────────────────                     ──────────────────────────────────────────
POST /api/events/external  ───────────►   provision event (row in `events`,
(Bearer provisioning key)                  external_round_id UNIQUE, status ACTIVE)
       ◄───────────  { eventId, launchUrl }

GET /auth/zeckathon?token=<RS256 JWT>     verify sig vs JWKS (JWT_HANDOFF_*),
(player browser)                          jti single-use, event.id must match
       ◼ 302 + auth.sid cookie            an ACTIVE provisioned event →
                                           find/create real user by (iss,sub)
                                           → one-live-run guard → event_runs
                                           row (launch_id = jti) → Redis session
                                           {username, role, eventId, launchId,
                                           attemptRule, enteredAt} → redirect /

player plays (all 5 puzzles)              session carries eventId → client posts
       │                                  results to POST /api/assessments
       ▼                                  (same endpoint as normal runs!)
POST /api/assessments                     event path: build Score Profile →
                                           UPDATE event_runs (COMPLETED iff all
                                           5 puzzles + psychometrics.complete,
                                           else ABANDONED) → NEVER insert into
                                           `assessments` → release live guard →
                                           enqueue pending_reports → immediate
                                           report attempt → 30 s drain worker

       ──────────────────────────────►   POST ZECKATHON_RESULTS_URL
                                           Authorization: Bearer $ZECKATHON_API_KEY
                                           exact §8.1 body (launchId, score,
                                           maxScore, completed, durationSeconds,
                                           occurredAt, activity, data{game, eventId,
                                           facets* , report*})  * only with the
                                           player's consent: records/payload.js
```

Public in-game leaderboard:
`GET /api/events/:eventId/leaderboard` (no auth, 240/min) → completed runs
ranked by `score_profile.primary.score` desc, tie-break `durationSeconds` asc;
standings-only — no facets, no launchId.

## 2. The moving parts (file → responsibility)

| File | What it does |
|---|---|
| `server/auth/jwtHandoff.js` | `createJwtHandoffStrategy` → `verifyLaunchToken`: RS256 vs `JWT_HANDOFF_JWKS_URL` (JWKS cache + unknown-kid refetch via `oauthVerify.verifyIdToken`), exact iss/aud, exp/nbf, `jti` single-use via `SET auth:nonce:<jti> 1 NX EX 600`. Sanitized errors: `missing_token` / `invalid_token` / `replay` / `store_unavailable`. Token never logged. |
| `server/events/provisioning.js` | `POST /api/events/external` (idempotent on `externalRoundId` → 201 new / 200 same eventId), `PATCH` (rename/endsAt/CLOSED → 409 if already closed), `GET` read-back with participants/results/reported counts. Bearer key vs sha256 hashes (`crypto.timingSafeEqual`). Config whitelist: `timeLimitSeconds` / `roundCount` / `maxAttemptsPerPlayer`. |
| `server/events/rateLimit.js` | In-memory sliding-window limiter + middleware. 30/min provisioning, 120/min launch, 240/min leaderboard. |
| `server/index.js` (launch route) | `GET /auth/zeckathon` — the gate order is: 503 if unconfigured → missing_token → verify (replay/invalid) → event.id ∈ provisioned ACTIVE events (`unknown_event`, CLOSED → `event_closed`) → `identities.mapZeckathonClaims` (real account keyed `(zeckathon_issuer, zeckathon_sub)`; email-links only onto a student account that holds a ZeTheta identity and an empty Zeckathon slot — see `server/auth/identities.js`) → validated `return_url` (https, origin `ZECKATHON_RETURN_ORIGIN`, else fallback = that origin) → one-live-run guard `SET auth:event:live:<eventId>:<username> NX EX <ttl>` (fail → `run_in_progress`) → `INSERT event_runs … ON CONFLICT (launch_id) DO NOTHING` → session `{…, origin: 'zeckathon', returnUrl}` → 302 `AUTH_LOGIN_REDIRECT`. Failures redirect `AUTH_LOGOUT_REDIRECT?error=<code>&src=zeckathon`, plus `&return=<validated url>` only once the token verified. `ends_at` mismatch → warning only. |
| `server/events/scoreProfile.js` | Pure `buildScoreProfile` from the server's own scoring (`server/scoring/score.js`) → `primary {score, 100}` (mean of the three scored tasks), 9 facets (three tasks, their counts, hints, completion), `durationSeconds` clamped 0–604800, `activityLabel` "Escape Thea — <event>", internal-only `telemetry`. |
| `server/index.js` (event path) | `POST /api/assessments` branches on `req.authUser.eventId` — event runs go to `event_runs` **never** `assessments` (spec §9 isolation); non-event sessions are byte-identical to prior behavior. Mid-run CLOSED/ended events still complete (spec §6.2, warn log). |
| `server/events/report.js` | `assembleReport` (exact §8.1 body, `occurredAt` never future), `reportOnce` (201 SENT / 200 DUPLICATE / 400,401,404 FAILED_NO_RETRY / 5xx+network RETRY; 10 s timeout; key never logged), `createReportDrain` (30 s ticks, `FOR UPDATE SKIP LOCKED`, backoff 1m→5m→30m doubling capped 24h, ≤8 attempts then loud ops alert). |
| `server/index.js` (finish) | A run finishes once: only an `IN_PROGRESS` row is updated; a repeat finish returns the stored outcome (`alreadyFinished: true`). Outbox row is enqueued with a 60 s drain deferral, then ONE awaited attempt (5 s timeout); response `{eventRun: true, report: recorded\|pending\|failed, returnUrl, summary}`; a retryable outcome makes the row due immediately. |
| `server/index.js` (leave / status) | `POST /api/events/leave` → `ABANDONED` + `report_status NOT_REPORTED` (not reported, D1), live key deleted, session destroyed, `{returnUrl}`. `GET /api/events/run-status` → `{finished, report, returnUrl}`. |
| `server/index.js` (drain) | `reportDrain.start()` at boot (`REPORT_DRAIN_INTERVAL_MS`, default 30 s); post-states on `event_runs.report_status`: `PENDING` / `REPORTED_SENT` / `REPORTED_DUPLICATE` / `FAILED` / `NOT_REPORTED` (left mid-run). |
| DB tables (`initDb`, additive/idempotent) | `events`, `event_runs` (UNIQUE `launch_id`, status IN_PROGRESS/COMPLETED/ABANDONED, `score_profile` JSONB, `completed` bool), `pending_reports` (outbox, indexed `next_attempt_at`). |
| `src/components/WelcomeScreen.jsx` | Session restore (`/auth/me`) surfaces `eventId` → polls `GET /api/events/:eventId/leaderboard` every 30 s → event banner + standings table (top 10) + leave button. `?error=<code>` param → i18n message (`welcome.errors.zeckathon_*`) then stripped; with `src=zeckathon` a "Back to Zeckathon" button (the `return` param is used only if https on `zeckathon_return_origin` from `/api/status`). |
| `src/components/EventEndScreen.jsx` / `EventLeaveControl.jsx` | Event runs end here instead of the screening report: systems restored + time (no score number, D4), report status (polls run-status while pending), "Back to Zeckathon" = `location.assign(returnUrl)`, no auto-redirect. Leave control during play. `src/firebase.js` saves event runs to the server only (no localStorage/Firestore, D6). |

## 3. Redis keys

| Key | TTL | Purpose |
|---|---|---|
| `auth:nonce:<jti>` | 600 s | launch-token single-use (replay rejection) |
| `auth:event:live:<eventId>:<username>` | min(remaining event time, 60 s..86400 s) | one live run per user per event; released on run submission (any completion state) or when the TTL lapses |

Session itself: `auth:session:<id>` (standard session store, payload carries
`eventId`/`launchId`/`attemptRule`/`origin`/`returnUrl` — server-side). Since
2026-12-06 `/auth/me` returns a projection `{username, role, origin, eventId?,
returnUrl?}`: `launchId`/`attemptRule` are no longer exposed (return-flow A7).
The live key is also released by `POST /api/events/leave`.

## 4. Failure signatures (what you should see)

| Symptom | Meaning |
|---|---|
| Boot log: `⚠️ Event mode (Zeckathon) not fully configured` | expected until Zeckathon keys land in the VM `.env`; event endpoints 503 |
| `GET /auth/zeckathon` → 503 | event mode unconfigured (gate runs first — correct) |
| Redirect `…/login?error=missing_token` | no `?token=` (when configured) |
| `…/login?error=invalid_token` | bad signature/kid, wrong iss/aud, expired |
| `…/login?error=replay` | jti already consumed (refresh = relaunch from Zeckathon) |
| `…/login?error=unknown_event` | token's `event.id` not provisioned here, or no `event` claim |
| `…/login?error=event_closed` | provisioned event is CLOSED |
| `…/login?error=run_in_progress` | same user already has a live run in this event (guard key set) |
| `…/login?error=auth_failed` | user provisioning / session / DB failure (check backend logs) |
| Backend: `Zeckathon report FAILED_NO_RETRY … status=400` | Zeckathon rejected the body — do NOT retry blindly; fix the contract |
| Backend: `exhausted 8 attempts` | report undelivered after bounded retries — ops alert; run is safe in `event_runs` + `pending_reports` history |
| `report_status = REPORTED_DUPLICATE` | Zeckathon already had this launchId — success, dedup working |

## 5. How to verify

### 5.1 Local test suites (all must be green)

Prereqs: test containers —
`docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine` and
`docker run -d --name psy-auth-test-pg -p 5435:5432 -e POSTGRES_USER=psytest
-e POSTGRES_PASSWORD=psytest -e POSTGRES_DB=psytest postgres:16-alpine`.

```bash
node scratch/test_jwt_handoff_unit.mjs        # 9/9   Phase A
node scratch/test_event_integration.mjs       # 15/15 Phase B+C (provisioning + launch)
node scratch/test_event_score_profile.mjs     # 7/7   Phase D (builder + completion routing)
node scratch/test_event_reporting.mjs         # 7/7   Phase E (report matrix + drain)
node scratch/test_event_leaderboard.mjs       # 4/4   Phase F (ranking + tie-break)
# regressions:
node scratch/test_auth_unit.mjs               # 19/19
node scratch/test_auth_integration.mjs        # 15/15
node scratch/test_oauth_unit.mjs              # 12/12
node scratch/test_oauth_integration.mjs       # 19/19
node scratch/test_return_flow_linking.mjs     # 36/36 return flow + account linking + practice reporting
python3 scratch/check_locale_parity.py        # PARITY OK
npx vite build                                # clean
```

Or all at once against freshly reset containers: `scratch/run_all_tests.sh`
(several suites use fixed ids and are not idempotent on a reused database).

(Suite filenames for the pre-existing auth suites follow the same
`scratch/test_*` convention — if a name differs, `ls scratch/test_*.mjs`.)

### 5.2 Live (production) smoke — unconfigured phase

*Superseded 2026-12-03: event mode is now configured (see §5.3). Kept for
fresh-environment reference.*

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://escaperoom.zetheta.me/                 # 200
curl -s https://escaperoom.zetheta.me/api/status | jq .auth_mode                        # oauth
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://escaperoom.zetheta.me/api/events/external   # 503 (until keys)
curl -s -o /dev/null -w '%{http_code}\n' https://escaperoom.zetheta.me/api/events/evt_x/leaderboard  # 404
curl -s -o /dev/null -w '%{http_code}\n' https://escaperoom.zetheta.me/auth/login       # 302 to IdP (OAuth intact)
```

### 5.3 Live configured phase (active since 2026-12-03)

Verified live after the VM `.env` update (backend boot log clean):

```bash
# 1. boot: no event-mode warning in docker logs …backend
# 2. provisioning with the real primary key → 201; replay → 200 same eventId;
#    spare key valid; bad key 401
curl -X POST https://escaperoom.zetheta.me/api/events/external \
  -H "authorization: Bearer <provisioning-key>" -H "content-type: application/json" \
  -d '{"externalRoundId":"zk-contract-test-1","name":"Contract Test Round","endsAt":"2027-01-15T18:00:00Z","attemptRule":"best","config":{}}'
# 3. launch error paths through the edge:
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://escaperoom.zetheta.me/auth/zeckathon
#   → 302 …/login?error=missing_token ; ?token=garbage → error=invalid_token
# 4. leaderboard → 200; JWKS URL reachable from the VM → 200
```

**Contract loop: ✅ CLOSED 2026-12-03 (IST evening).** Zeckathon pressed Play on their real round `zk-h38-r1` (auto-provisioned as `evt_56141c080ecd2b0d86`). Full trail confirmed server-side: launch → session → run **COMPLETED** → report **SENT (201)** → repeat deliveries correctly deduped as **DUPLICATE (200)**; their `ends_at`-in-token vs provisioned mismatch hit the warn-and-trust-ours path (by design). Zeckathon confirmed the result with facets on their dashboard. Contract test in `EVENT_MODE_REQUIREMENTS.md` §5.3 satisfied.

## 6. Security invariants to re-check on any change

- `ZECKATHON_API_KEY` and provisioning keys appear only server-side; hashes
  (not raw keys) in env; `timingSafeEqual` comparison; never logged.
- `launchId` never in leaderboard, never in any client payload except the
  player's own `/auth/me` session restore.
- Event runs never write `assessments`; screening rows never write `event_runs`.
- Replay nonce and live-run guard are Redis `SET NX` — fail closed on store
  errors (`auth_failed`, not "let them in").
- Leaderboard is public but standings-only and rate-limited; facets and
  telemetry stay internal.
