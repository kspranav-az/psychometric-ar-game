# Event Mode (JWT Auth + Zeckathon) — Validation Playbook for Other Games

A portable, step-by-step verification playbook for agents who have just
implemented **JWT launch-token auth** and **Zeckathon event mode** in a
sibling game. It encodes everything validated in Escape Thea
(`psychometric-ar-game`, branch `phase1-scoring-rebuild`, production-live
2026-12-03) so the same evidence bar applies everywhere.

Reference implementation (read these — treat as ground truth for contract
details):
- `server/auth/jwtHandoff.js`, `server/events/{provisioning,rateLimit,scoreProfile,report}.js` — the four building blocks.
- `scratch/test_jwt_handoff_unit.mjs`, `scratch/test_event_integration.mjs`, `scratch/test_event_score_profile.mjs`, `scratch/test_event_reporting.mjs`, `scratch/test_event_leaderboard.mjs` — the five suites this playbook distills (9 + 15 + 7 + 7 + 4 tests).
- `ZECKATHON_INTEGRATION.md` — the exact contract you must satisfy (provisioning bodies, token claims, report body, response matrix).

**Rule of this playbook: every check must be executed against a real running
backend + real Redis + real Postgres (throwaway containers are fine). No
mocked-only verification counts.** A locally-signed RSA keypair + a tiny JWKS
stub server is the accepted substitute for the real Zeckathon IdP (that is
how the reference suites do it).

---

## Phase 0 — Test rig (build this first, reuse for all phases)

```bash
docker run -d --name <game>-test-redis -p 6390:6379 redis:7-alpine
docker run -d --name <game>-test-pg -p 5435:5432 \
  -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:16-alpine
```

In the suite: generate an RSA keypair, serve the public key as JWKS on a stub
port (`kid` set), spawn the backend with env pointing at the stub and the
test containers. Pattern (from the reference suites):

```
JWT_HANDOFF_JWKS_URL=http://localhost:<stub>/jwks
JWT_HANDOFF_ISSUER=https://www.zeckathon.test    (any test issuer)
JWT_HANDOFF_AUDIENCE=<this game's audience>
EVENT_PROVISIONING_API_KEYS=<sha256 hex of "provkey-suite">   (hash computed in-file)
ZECKATHON_API_KEY=zkg_test_dummy
ZECKATHON_RESULTS_URL=http://localhost:<stub>/results
PUBLIC_BASE_URL=http://localhost:<backend port>
AUTH_MODE=<each mode the game ships — the launch route must be AUTH_MODE-independent>
```

**Idempotency requirement (learned the hard way):** every suite run must be
re-runnable against the same containers — use a per-run suffix on
`externalRoundId` and on player subs/emails, or wipe rows in setup. The
reference suites use `const RUN = Date.now().toString(36)` suffixes.

---

## Phase 1 — JWT handoff strategy (unit)

Verify `verifyLaunchToken` in isolation:

| # | Check | Pass criterion |
|---|---|---|
| 1 | Happy path: RS256 token, correct kid/iss/aud/exp | returns claims |
| 2 | Tampered payload | throws `invalid_token` |
| 3 | HS256 (alg confusion) | rejected — **only RS256 accepted** |
| 4 | Wrong `iss` | `invalid_token` |
| 5 | Wrong `aud` | `invalid_token` |
| 6 | Expired (`exp` in past) | `invalid_token` |
| 7 | `nbf` in future | `invalid_token` |
| 8 | Missing `jti` | `invalid_token` |
| 9 | Same `jti` twice (replay) | second call throws `replay`; nonce key `auth:nonce:<jti>` exists in Redis with TTL ≤ 600 s |
| 10 | Redis down at nonce step | `store_unavailable` (fail closed — never "let them in") |
| 11 | Unknown `kid` after JWKS rotation | refetch resolves it (cache + refetch works) |

Also: the raw token must **never appear in logs** — grep your suite's captured
stderr for the token string and assert absence.

## Phase 2 — Provisioning API

| # | Check | Pass criterion |
|---|---|---|
| 1 | `POST /api/events/external` valid body | `201`, returns `eventId` (`evt_` prefix), `launchUrl`, `status: ACTIVE` |
| 2 | Same `externalRoundId` again (any key order/whitespace) | `200` with the **same** `eventId` — safe to retry |
| 3 | No Bearer key / wrong key | `401` |
| 4 | Missing required field (`name`/`endsAt`/`attemptRule`) | `422` |
| 5 | Config key outside whitelist | `422` |
| 6 | `PATCH` rename/`endsAt` | `200`; second `PATCH {status:"CLOSED"}` → `200`, third → `409` |
| 7 | `GET` read-back | `200` with `participants`/`results`/`reported` counts (all 0 pre-launch) |
| 8 | Rate limit | 31st request in a minute → `429` (30/min provisioning) |
| 9 | Unconfigured (env vars unset) | `503` — boot warns, does **not** fail fast |

Key-storage invariant: env holds **sha256 hashes**, comparison via
`crypto.timingSafeEqual`; raw provisioning keys must not be derivable from
anything in the repo or logs.

## Phase 3 — Launch route + session binding

Launch = `GET /auth/zeckathon?token=<signed JWT>` with a nested
`event: {id, name, ends_at, attempt_rule}` claim. Assert on every row:

| # | Scenario | Pass criterion |
|---|---|---|
| 1 | Happy launch | `302` to the app's post-login redirect, `auth.sid` cookie set |
| 2 | Session payload | `GET /auth/me` with cookie returns user object carrying `eventId`, `launchId` (= jti), `attemptRule`, `enteredAt` |
| 3 | Real account | user row keyed `(oidc_issuer, oidc_sub)` — **not** email-keyed, **not** guest; relaunching same `(iss,sub)` reuses the account |
| 4 | Run record | `event_runs` row `IN_PROGRESS` keyed by `launch_id = jti` (unique index) |
| 5 | Redis keys | `auth:nonce:<jti>` set; `auth:event:live:<eventId>:<username>` set with TTL in [60 s, 86400 s] |
| 6 | Second live launch, fresh jti, same user | `302 …?error=run_in_progress` (one live run per user per event) |
| 7 | Replayed token (same jti) | `302 …?error=replay` |
| 8 | `event.id` not provisioned / missing `event` claim | `302 …?error=unknown_event` |
| 9 | CLOSED event | `302 …?error=event_closed` |
| 10 | Bad kid / wrong iss / wrong aud / expired | `302 …?error=invalid_token` (all four) |
| 11 | Missing token | `302 …?error=missing_token` (once configured; `503` while unconfigured) |
| 12 | **AUTH_MODE independence** | launch works with the game in *each* shipped auth mode — event mode is a third strategy, it must not depend on or alter the normal login mode |

Failure UX: every `?error=` code maps to an i18n message shown on the login
screen (all shipped locales, key-parity check green), then the query param is
stripped from the URL. No dead-end blank pages.

**Privacy invariant:** `launchId` appears only in (a) the reporting body to
Zeckathon and (b) the player's own `/auth/me` session restore. It must never
appear in leaderboards, other players' payloads, or unauthenticated
responses.

## Phase 4 — Score Profile + completion routing

1. **Facet audit first (gate).** Enumerate every score the game's scoring
   pipeline actually emits (dimension scores, per-task measures, trial-level
   latencies). Record the inventory in the requirements doc; facet names are
   then **frozen** (extend, never trim). If some puzzles emit no scores
   (Escape Thea's P1/P3 don't), record that as a finding — persist their raw
   telemetry internally, never fabricate facets.
2. Builder unit checks: `primary = {score: 0, maxScore: 100}` (interim);
   every audited score present as `{score, scale: "ratio"|"raw"}`; unscored →
   `score: null`; `durationSeconds` clamped 0–604800; `activityLabel`
   "<Game> — <event name>"; deterministic (same payload → byte-identical
   facets).
3. Completion gate (decision-recorded definition — Escape Thea: all puzzles
   finished **and** results screen reached): full run → `event_runs`
   `COMPLETED`; partial run → `ABANDONED` with `completed: false`, still
   persisted, still reported.
4. **Isolation (critical):** with an event session, `POST` the assessment →
   row lands in `event_runs`, and `SELECT COUNT(*) FROM assessments WHERE
   username=…` is **0**. Non-event sessions still write `assessments`
   byte-identically to pre-event behavior (regression: run the game's
   pre-existing assessment suite).
5. **Regression guard:** same payload through the builder directly vs.
   stored in `event_runs` → `deepEqual` on facets.
6. Guard release: after submission (any completion state) the Redis
   `auth:event:live:` key is deleted → the player can launch again.
7. Mid-run event CLOSED or `ends_at` passed → run still completes and scores;
   warn-log only. New launches accepted but flagged.

## Phase 5 — Reporting + reliability

Stub the results endpoint with a **controllable status code** (in-memory
variable the test flips).

| # | Check | Pass criterion |
|---|---|---|
| 1 | Body shape | exact spec body — assert the key set precisely (`launchId, score, maxScore, completed, durationSeconds, occurredAt, activity, data{facets, game, eventId}`); `occurredAt` never future; `data.game` = the portfolio game id |
| 2 | `201` | `report_status` → `REPORTED_SENT`, outbox row gone, stub saw `Authorization: Bearer <key>` |
| 3 | `200` | treated as success (`REPORTED_DUPLICATE`) — this is Zeckathon's dedup path |
| 4 | `400` / `401` / `404` | **no retry**: outbox row removed, `report_status FAILED`, loud error logged |
| 5 | `5xx` | stays in `pending_reports`, `report_attempts` increments; flip stub to `200`, tick the drain → delivered `REPORTED_DUPLICATE` |
| 6 | Stub down at submit (network error) | run row safe (`COMPLETED`), outbox queued; stub back up + drain tick → `REPORTED_SENT` |
| 7 | Backoff | unit-check the schedule: attempts 1,2,3 → 1m/5m/30m, then doubling, capped 24h; max 8 attempts then ops alert, never silent drop |
| 8 | Key hygiene | API key in the `Authorization` header only; grep stub-captured bodies and backend logs — key absent from both |

Ordering invariant: the internal run record is durable **before** any report
attempt (write `event_runs` first, enqueue, then attempt). A lost report must
never mean a lost run.

## Phase 6 — Leaderboard + player-facing UI

| # | Check | Pass criterion |
|---|---|---|
| 1 | Ranked standings | seed 3 completed runs with distinct durations (primary is the interim constant, so this exercises the tie-break): order is duration asc, `rank` 1..n, abandoned runs excluded |
| 2 | Payload | standings-only: `{rank, username, primary, durationSeconds, completedAt}` — **no facets, no launchId** |
| 3 | Public + limited | `200` with no auth cookie; unknown event → `404`; rate limit exists (240/min) |
| 4 | UI | session with `eventId` → welcome screen shows event banner (name from the leaderboard's event meta) + standings table; all locales, key-parity green, production build clean |

## Phase 7 — Production go-live checklist

1. `docker compose config -q` passes locally (with a dummy `SESSION_SECRET`
   if the compose requires one).
2. Deploy code first, **before** keys exist: boot must **warn** (not crash)
   and event endpoints must `503`. This staged-rollout behavior is deliberate
   — do not fail-fast on missing event vars.
3. Zeckathon sends the six items (JWKS URL, issuer, audience, provisioning
   keys, reporting key, results URL — see `ZECKATHON_INTEGRATION.md` §6).
   Append to the VM `.env`; store **hashes** of provisioning keys.
4. Recreate backend; boot log clean. Verify through the public edge:
   provisioning `201`/idempotent `200`, both keys valid + bad key `401`,
   launch error 302s (`missing_token`, `invalid_token`), leaderboard `200`,
   JWKS URL reachable **from the VM** (egress matters).
5. Confirm the game's normal auth flow is untouched (OAuth/zetheta login
   redirect, guest play).
6. Ask Zeckathon to press Play on a real round. Confirm server-side trail:
   auto-provisioned event → `IN_PROGRESS` run → `COMPLETED` →
   `REPORTED_SENT` (201) → repeat deliveries `REPORTED_DUPLICATE` (200) →
   result with facets on their dashboard. **Only now is the integration
   done.**

---

## Anti-patterns observed/fixed during the reference build (do not repeat)

- **Mount-time pool capture:** event handlers must take `getPool: () => pool`
  — capturing `pool` at module load gives `null` because DB connect is
  async. Every handler in the reference uses a getter.
- **pg parameter numbering:** `SET x = $2 … WHERE id = $3` with a 2-element
  array leaves `$1` unbound → `could not determine data type of parameter
  $1`. Number placeholders from `$1` and match the array exactly.
- **Non-idempotent suites:** reusing `externalRoundId`/sub/emails across runs
  collides with persisted rows (provisioning returns `200` not `201`; OIDC
  linker appends dedup suffixes to usernames). Per-run suffixes fix it.
- **Missing `exp` in test tokens:** a "missing claim" test that forgets `exp`
  fails with `invalid_token` for the wrong reason — issue valid tokens and
  vary only the intended dimension.
- **Deleting outbox rows by run id** instead of the specific pending row id —
  deletes are always keyed by the outbox row's own id.

## Done means

All six phases executed against a real running stack, every invariant above
asserted (not eyeballed), the pre-existing auth/assessment regression suites
still green, locale parity green, production build clean — and the final
Zeckathon press-Play trail confirmed in your server logs and their dashboard.
