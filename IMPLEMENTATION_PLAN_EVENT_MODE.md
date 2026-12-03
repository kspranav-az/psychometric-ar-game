# Implementation Plan — Event Mode (Zeckathon) for psychometric-ar-game / Escape Thea

**Branch:** `phase1-scoring-rebuild` (logical commits; do NOT merge to `staging`, do NOT push, do NOT deploy except the final approved VM deploy step)
**Contracts:**
- `EVENT_MODE_REQUIREMENTS.md` (this repo — game-specific)
- `AUTH_INTEGRATION_REQUIREMENTS.md` §"Event Mode (Zeckathon)" (this repo — auth prerequisites)
- `../EVENT_MODE_INTEGRATION_SPEC.md` (portfolio — byte-identical cross-game contract: §3 provisioning, §7 score profile, §8 reporting)
- `AUTH_VERIFICATION.md` (this repo — how the existing auth mechanism works; event mode builds on it)

**Status basis:** Step 0 verified 2026-12-03 — prod VM has NO jwt-handoff code and no `JWT_HANDOFF_*` vars (only our zetheta/oauth files). Implement here per the doc; this game is Escape Thea, the portfolio's reference implementation, so keep the shape contract-faithful.

**Decisions locked (user, 2026-12-03):**
1. **"Complete"** = player finishes all five puzzles AND reaches the results screen (server-side: `psychometrics.complete === true` + all 5 puzzle keys present in telemetry).
2. **Event players are gated** from normal modes: event completions never touch the `assessments`/guest path; enforcement is server-side, UI shows event context.
3. **Provisioning auth:** `Authorization: Bearer <key>` (one mechanism portfolio-wide).
4. **In-game leaderboard: YES** (standings view in the UI) **plus** `GET /api/events/external/:eventId` per spec §3.3 (Zeckathon dashboard read-back: participant count, result count, status).
5. **Isolation confirmed:** event runs write to `event_runs` only, never `assessments`; ALL event data persists (full score profile, telemetry internal-only, timestamps, status, report audit trail).
6. **Rate limiting:** in-memory sliding window (single-container deploy; no IP allowlist).
8. **Launch URL:** `GET /auth/zeckathon?token=<JWT>` (dedicated route; `/auth/login` and `AUTH_MODE` untouched).

**Explicit non-goals:** no changes to puzzle content, psychometric scoring formulas, or the guest assessment flow; no DELETE for events; no primary-score ratification (placeholder `{0,100}` — production event launch stays blocked until ratified, doc change only).

---

## Architecture (target)

```
Zeckathon ──POST /api/events/external (Bearer provisioning key)──► events table
         ◄── 201/200 { eventId, launchUrl: https://escaperoom.zetheta.me/auth/zeckathon }

Player ──GET /auth/zeckathon?token=<JWT>──► jwt-handoff: verify RS256 vs JWT_HANDOFF_JWKS_URL
                                            (kid cache+refetch, exact iss/aud, exp/nbf)
                                            + jti single-use: SET auth:nonce:<jti> NX EX
                                            + event.id must match provisioned event
                                            + find-or-create user by (iss, sub) [oidc cols]
                                            + session {username, role, eventId, launchId,
                                               attemptRule, enteredAt} on auth:session:*
                                            + one-live-run guard SET NX auth:event:live:...
Run complete ──POST /api/assessments (event session)──► Score Profile builder
    1) INSERT event_runs (full profile, status, timestamps)          [internal first]
    2) POST ZECKATHON_RESULTS_URL (§8.1 body) → response matrix §8.2
       5xx/network → pending_reports outbox + drain worker (retry same body)
Leaderboard: GET /api/events/:eventId/leaderboard (internal) + standings UI for event sessions
Zeckathon dashboard: GET /api/events/external/:eventId (Bearer key)
```

---

## Phase 0 — Commit the contracts

1. `git add AUTH_INTEGRATION_REQUIREMENTS.md EVENT_MODE_REQUIREMENTS.md` — both are uncommitted working-tree additions (2026-12-03); the branch must reflect the contract being implemented.
2. Commit: "Event mode: commit contract docs (requirements + game-specific requirements)".

## Phase A — jwt-handoff strategy (auth prerequisite §1)

3. `server/auth/jwtHandoff.js` — `createJwtHandoffStrategy({ redis, handoffConfig, verifyIdToken, logger })` returning `verifyLaunchToken(jwt)`:
   - Reuses `server/auth/oauthVerify.js` `verifyIdToken(token, {jwksUrl, issuer, audience})` — RS256-only, JWKS kid cache + unknown-kid refetch, iss/aud exact, exp/nbf, clock tolerance 30 s. **No verifier changes expected; if a handoff-specific need appears (e.g., `aud` array), extend without weakening the OAuth path.**
   - After verify: `jti` claim required → `SET auth:nonce:<jti> 1 NX EX 600` must win (replay → reject). Prefix is exactly `auth:nonce:` per contract (distinct from `auth:oauth:nonce:`).
   - Returns claims. Never logs the token; errors sanitized.
4. `server/index.js`:
   - Env: `JWT_HANDOFF_JWKS_URL`, `JWT_HANDOFF_ISSUER`, `JWT_HANDOFF_AUDIENCE` (+ `ZECKATHON_RESULTS_URL` default `https://www.zeckathon.com/api/games/round-results`, `ZECKATHON_API_KEY`, `EVENT_PROVISIONING_API_KEYS` — comma-separated **hashes**).
   - Boot policy: if any event-mode var is missing → **warn at boot, do not fail** (production must keep booting before Zeckathon issues keys); event endpoints return 503 with a clear body when unconfigured. Document this deviation from the auth fail-fast pattern (rationale: staged rollout).
   - Compose passthroughs for all new vars (lesson from the OAUTH deploy: `.env` values don't reach the container without explicit `environment:` entries).
5. Unit tests (scratch, same harness as `test_oauth_unit.mjs`): sign launch tokens with a local RSA keypair + JWKS stub → happy path claims; tampered signature; HS256; wrong iss/aud; expired; future nbf; missing jti; **replayed jti rejected second time**.

## Phase B — Events schema + Provisioning API (spec §3)

6. `initDb()` migration (additive/idempotent, same pattern as 2026-11/12 migrations):
   - `events`: `id TEXT PRIMARY KEY` (`evt_<ulid>`), `external_round_id TEXT UNIQUE NOT NULL`, `name TEXT NOT NULL`, `ends_at TIMESTAMPTZ NOT NULL`, `attempt_rule TEXT NOT NULL`, `config JSONB NOT NULL DEFAULT '{}'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'` (ACTIVE|CLOSED), `created_at`, `updated_at`.
   - `event_runs`: `id SERIAL PK`, `event_id TEXT REFERENCES events`, `username TEXT`, `launch_id TEXT`, `score_profile JSONB NOT NULL`, `status TEXT NOT NULL` (IN_PROGRESS|COMPLETED|ABANDONED), `completed BOOLEAN NOT NULL DEFAULT false`, `started_at`, `finished_at`, `report_status TEXT NOT NULL DEFAULT 'PENDING'` (PENDING|SENT|DUPLICATE|FAILED_NO_RETRY), `report_attempts INT DEFAULT 0`, `last_report_response TEXT`, `reported_at`.
   - `pending_reports`: `id SERIAL PK`, `event_run_id INT REFERENCES event_runs`, `body JSONB NOT NULL` (the exact §8.1 body), `next_attempt_at TIMESTAMPTZ`, `attempts INT DEFAULT 0`, `created_at`. Unique partial index on `event_runs.launch_id` where `completed` (one primary result per launch, spec §2.1.3).
7. `server/events/provisioning.js` + routes:
   - `POST /api/events/external` — Bearer key auth (see #8), validate body (`externalRoundId`, `name`, `endsAt` valid future ISO, `attemptRule ∈ {best, first}`, optional `config` keys whitelist — this game accepts `timeLimitSeconds?` (informational), `roundCount?`, `maxAttemptsPerPlayer?`; unknown config keys → 422 per spec). Idempotent on `externalRoundId`: existing → `200` with same `eventId`/`launchUrl`; new → `201`. `launchUrl = https://<host>/auth/zeckathon` (derive from request Host or env `PUBLIC_BASE_URL`; default `https://escaperoom.zetheta.me`).
   - `PATCH /api/events/external/:eventId` — rename / move `endsAt` / close early (`status: CLOSED`, idempotent). 404 unknown, 422 bad values, 409 on PATCH of CLOSED event (re-open not allowed).
   - `GET /api/events/external/:eventId` — `{ eventId, externalRoundId, name, status, endsAt, participants, results, reported }` (dashboard read-back per §3.3).
8. Provisioning key handling (spec §3.4): `EVENT_PROVISIONING_API_KEYS` = comma-separated **sha256 hashes** (two-key overlap for rotation). Constant-time compare (`crypto.timingSafeEqual`). Never logged; 401 for missing/unknown.
9. In-memory rate limit middleware (`server/events/rateLimit.js`): sliding window per IP+route (provisioning 30/min; launch 120/min; leaderboard 240/min) — decision #6. Return 429 with `Retry-After`.
10. Integration tests: create → idempotent replay (same eventId, no dup row) → PATCH rename/move/close → GET read-back counts → 401 wrong key → 422 bad endsAt/attemptRule/unknown config key → 429 under burst.

## Phase C — Launch route + session binding (auth §1.3, spec §4–6)

11. `GET /auth/zeckathon?token=<JWT>` in `server/index.js` (dedicated route; `AUTH_MODE` and `/auth/login` untouched — decision #8):
    - `strategy.verifyLaunchToken` → claims. Failures → redirect `AUTH_LOGOUT_REDIRECT?error=<code>` (codes: `invalid_token`, `expired_token`, `replay`, `unknown_event`, `auth_failed`); frontend maps these to a "Rejoin from the Zeckathon page" state (spec §4.3 — never a dead-end login wall).
    - `event.id` claim must equal a provisioned, ACTIVE event → else `unknown_event`.
    - If `event.ends_at` ≠ stored `endsAt` → log warning, trust ours (spec §5.1).
    - **Replay semantics:** Zeckathon re-issues tokens per launch; `jti` single-use enforced (a re-click issues a fresh token). A *replayed same-token* lands on the consumed `auth:nonce:<jti>` → reject. Mid-flow retry UX = rejoin from Zeckathon (fresh token), per spec.
    - Find-or-create user by `(iss = JWT_HANDOFF_ISSUER, sub)` — reuse the `oidc_issuer`/`oidc_sub` columns (Zeckathon issuer value; distinct from the Google-OIDC issuer). Never email-keyed (spec §5.1). Email stored for later linking only.
    - One live run per user per event: `SET auth:event:live:<eventId>:<username> 1 NX EX <seconds to endsAt, capped 24h>` — loss (NX fail) → friendly "run already in progress" redirect; deleted on run completion/abandon.
    - Session: `sessionService.createSession(req, res, { username, role, eventId, launchId, attemptRule, enteredAt })` — payload extension only; `session.js` stores arbitrary JSON. Client never sees `launchId` (it is server-side data in Redis; the cookie format is unchanged).
12. Integration tests (extend the oauth-suite harness): sign launch JWTs against a stub JWKS → happy path (302, cookie, session contains eventId/launchId, user row with `(iss,sub)`); bad kid; expired; wrong iss/aud; replayed jti; unknown event.id; `event.id` of a CLOSED event; second concurrent launch (live-run guard); user row reuse on relaunch.

## Phase D — Gameplay gating + completion hook (requirements §2.3, §2.4; spec §7)

13. **Scoring facet audit** (first task, gates the builder): enumerate every score the pipeline emits from `src/utils/scoring.js` (or wherever the report's psychometrics are computed): the 3 module scores (by exact existing names), P2/P5 trial-level results, completion/accuracy measures, and response latencies available in telemetry (`actionsLog` timestamps, per-trial data). **Reconcile with `EVENT_MODE_REQUIREMENTS.md` §2.4's "P1-derived dimension scores (all of them)":** the current pipeline emits nothing for P1/P3 ("not scored") — record the finding in the final report; facets = every score that exists (extend, never trim). No formula changes (§2.6 isolation).
14. `server/events/scoreProfile.js` — pure `buildScoreProfile({ psychometrics, telemetry, totalTime, event, gameName })`:
    - `primary: { score: 0, maxScore: 100 }` (interim, decision recorded §7.3 spec).
    - `facets`: `{ <existingName>: { score, scale: "ratio"|"raw" } }` for every audited score type (dimension scores, task-performance composite, accuracy/completion, latency percentiles the pipeline emits — e.g. p50/p90 response ms).
    - `durationSeconds` (0–604800), `activityLabel: "Escape Thea — <event name>"`, `telemetry` internal-only (not sent to Zeckathon, spec §7.2).
    - Deterministic per run; softened/derived trait values flow verbatim (no re-normalization).
15. Completion routing in `POST /api/assessments`: if session payload has `eventId` → **event path** (never insert into `assessments` — decision #5); else existing behavior byte-identical.
    - `completed` (decision #1): `psychometrics.complete === true` AND all 5 puzzle keys present in `telemetry.puzzles` → `COMPLETED` + report; else `ABANDONED` (stored, reported with `completed:false`, spec §8.1).
    - `endsAt` passed mid-run → still complete + score (spec §6.2): no time enforcement on completion; new launches after `endsAt` accepted but flagged (log).
    - Write `event_runs` row **first** (internal before external, spec §8.3), release the live-run guard, then enqueue/report.
16. Regression guard: same payload through normal vs event path produces identical facet values (test asserts).

## Phase E — Zeckathon reporting + reliability (spec §8)

17. `server/events/report.js`:
    - `assembleReport(eventRun)` → exact §8.1 body: `{ launchId, score, maxScore, completed, durationSeconds, occurredAt, activity, data: { facets, game: "psychometric-ar-game", eventId } }`. **Never unknown fields.** `occurredAt` = completion time, never future.
    - `reportOnce(body)` → response matrix (§8.2): 201 → SENT; 200 duplicate → DUPLICATE (success); 400/401/404 → FAILED_NO_RETRY + loud error log (no blind retry); network/5xx → requeue.
    - Headers: `Authorization: Bearer $ZECKATHON_API_KEY`, 10 s timeout. Key never logged.
18. Drain worker: `setInterval` (30 s) in `server/index.js` — `SELECT pending_reports WHERE next_attempt_at <= now FOR UPDATE SKIP LOCKED` (single process; plain select+update fine), retry same body with exponential backoff (1m, 5m, 30m, cap 24h; attempts ≤ 8 then ops alert log — bounded, never silent drop). Mark `event_runs.report_status` transitions. At-least-once from our side; Zeckathon dedupes (200 duplicate).
19. Tests: 201/200-duplicate/400/401/404/5xx matrix against a stub results endpoint; kill-the-stub mid-run → internal record intact → start stub → drain delivers; duplicate delivery → duplicate row prevented by unique `launch_id` partial index.

## Phase F — Leaderboard + dashboard (decision #4)

20. `GET /api/events/:eventId/leaderboard` (public, rate-limited, only ACTIVE/CLOSED events): standings from `event_runs` where `completed` — rank by `score_profile.primary.score` desc, tie-break `durationSeconds` asc; return `{ event: {id, name, endsAt, status}, standings: [{ username, primary, durationSeconds, completedAt }] }`. Facets stay out of this payload (leaderboard is standings-only).
21. UI (minimal, `src/components/`): when the session payload has an eventId (extend the existing `/auth/me` restore to surface `eventId`/event name — or fetch `/api/status` + leaderboard), the welcome screen shows (a) an event banner "You're playing in <event name>" and (b) a standings section fed by the leaderboard endpoint. New i18n keys in **all 4 locales** (parity gate). No new route/page — welcome-screen sections only.
22. Zeckathon dashboard read-back is the Phase B `GET /api/events/external/:eventId` (decision #4 second half) — verify participant/results/reported counts update across the lifecycle.

## Phase G — Deployment wiring + VM deploy

23. `docker-compose.yml`: passthroughs for `JWT_HANDOFF_JWKS_URL/ISSUER/AUDIENCE`, `EVENT_PROVISIONING_API_KEYS`, `ZECKATHON_RESULTS_URL`, `ZECKATHON_API_KEY`, `PUBLIC_BASE_URL` (empty defaults; inert without them).
24. VM `.env`: add the four groups **as Zeckathon issues them** (provisioning hashes = sha256 of the keys Zeckathon gives; `zkg_…` reporting key; JWKS/iss/aud from their launch doc). If keys aren't issued yet: deploy code anyway (boot-warn policy, Phase A #4), flip on when keys arrive.
25. Deploy via the established rsync + `compose up --build -d --remove-orphans`; run the AUTH_VERIFICATION.md §3.1 live checks + new event smoke (provision a test event with a local key, launch with a locally-signed JWT if Zeckathon keys pending → else real contract loop). Update CONTEXT.md deploy log.

## Phase H — Docs

26. CONTEXT.md: env vars (new block), deploy log entry, event-mode section pointer.
27. `AUTH_INTEGRATION_REQUIREMENTS.md` §Event Mode: tick the 6 items as they land (jwht-handoff → Phase A; nonce → A; launch route → C; tests → H).
28. `EVENT_MODE_REQUIREMENTS.md`: tick §6 acceptance criteria; record the P1-facet audit finding (§2.4 reconciliation) and the boot-warn deviation.
29. New `EVENT_VERIFICATION.md` (or extend `AUTH_VERIFICATION.md` §3): agent-facing "how event mode works + how to verify" mirroring the auth guide (mechanism, Redis keys, curl recipes, failure signatures).

---

## Verification checklist (all must pass before final commit)

- [ ] Phase A: launch-token unit suite green (happy/tamper/HS256/iss/aud/exp/nbf/missing-jti/replayed-jti)
- [ ] Phase B: provisioning matrix (201/200-idempotent/401/422/429) + PATCH lifecycle + GET read-back
- [ ] Phase C: launch matrix (happy/bad-kid/expired/replay/unknown-event/closed-event/live-run-guard/row-reuse)
- [ ] Phase D: score profile contains every audited score type; `primary={0,100}`; deterministic (same payload → same facets); event path never inserts into `assessments`; completed vs abandoned per decision #1; regression suites (auth unit 19/19, auth integration 15/15, oauth unit 12/12, oauth integration 19/19) all green
- [ ] Phase E: §8.2 response matrix honored; 5xx → outbox → drain on recovery; 400/401/404 no-retry; `launchId`/API key never in any client response or log
- [ ] Phase F: leaderboard ranks correctly with tie-breaks; welcome-screen event banner + standings in all 4 locales (parity OK); dashboard counts accurate
- [ ] `vite build` clean; locale parity OK; `docker compose config -q` passes
- [ ] VM deploy verified live (or documented as pending-Zeckathon-keys with boot-warn policy active)
- [ ] No merge to `staging`, no push

## Risks & notes

- **Facet naming stability** — facet names become analytics columns/Zeckathon keys; the Phase D audit output must be recorded in `EVENT_MODE_REQUIREMENTS.md` and treated as frozen once live (spec §7.1).
- **Reference-implementation weight** — this game is the portfolio template (Escape Thea); keep files/naming contract-shaped (provisioning/report bodies byte-identical to spec) so sibling games can port.
- **Boot-warn vs fail-fast** — deliberate deviation for staged rollout (keys arrive after code); flip to fail-fast later if desired.
- **Live-run guard TTL** — Redis loss releases the guard (acceptable: sessions fail closed anyway; a stale guard would block relaunch until TTL).
- **P1/P3 not scored** — audit finding, not a blocker; facets carry what exists.
- **Contract test against real Zeckathon** (spec §11.3) needs their test env + issued keys — scheduled as the last step, not gateable locally.
