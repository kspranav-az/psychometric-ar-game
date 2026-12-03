# Event Mode (Zeckathon) — Implementation Requirements

**Game:** psychometric-ar-game — **this game IS Escape Thea** (live at `https://escaperoom.zetheta.me`; see `CONTEXT.md` §Naming history). Zeckathon's launch doc already names it (`aud: escape-theta`) — treat this game as the **portfolio reference implementation** for event mode.
**Date:** 2026-12-03
**Authoritative contract:** `../EVENT_MODE_INTEGRATION_SPEC.md` (read it first — this file only carries what's specific to this game)
**Auth prerequisites:** `AUTH_INTEGRATION_REQUIREMENTS.md` §"Event Mode (Zeckathon)" in this same directory — **complete auth items first; event mode builds on top of them.** Note the section's *Step 0*: check the prod VM (`~/psychometric-ar-game`, no git) for jwt-handoff code that may exist only there, and commit it back before starting.

---

## 0. Scope

Add the Zeckathon-provisioned, account-backed event mode. No changes to the guest assessment flow or core psychometric scoring logic beyond the completion hook here. **One agent implements this file end-to-end.**

## 1. Auth prerequisites (from `AUTH_INTEGRATION_REQUIREMENTS.md`)

1. jwt-handoff strategy (`server/auth/`) — RS256 vs `JWT_HANDOFF_JWKS_URL`, JWKS cache + unknown-`kid` refetch, exact `iss`/`aud`, `exp`/`nbf`. Distinct from zetheta handoff and Google OIDC.
2. `auth:nonce:<jti>` single-use store on Redis (`SET NX EX`; in-memory only for local dev, same fail-closed rule as sessions).
3. Launch route `GET /auth/zeckathon?token=<JWT>` — find-or-create **real** user by `(iss, sub)`, never email-keyed; session on the standard Redis store.

If any is missing, do that first.

## 2. What to build (event mode)

### 2.1 Provisioning API
- `POST /api/events/external` — idempotent on `externalRoundId`; provisioning-key auth (hashed, rotatable); body/response per spec §3.1/§3.2.
- `PATCH /api/events/external/:eventId` — rename / move `endsAt` / close early.
- `GET /api/events/external/:eventId` — status read-back.
- No DELETE. Rate-limited.

### 2.2 Session ↔ event binding
Session carries server-side `{ userId, eventId, launchId, attemptRule, enteredAt }`. Client never sees `launchId`. One live event run per user per event.

### 2.3 Gameplay gating
Event config from provisioned record where applicable; existing assessment flow unchanged. **Event players are real accounts — never route them through the guest assessment path.** Round ended mid-run → still complete and score it.

### 2.4 Completion — Score Profile (interim: primary = 0)
Per spec §7.1:
- **`primary`: constant `{ score: 0, maxScore: 100 }`** — placeholder until ratified (§4.1).
- **`facets`: every score type the scoring pipeline computes**, `{ score, scale: "ratio" | "raw" }`, stable names. Minimum set:
  - each **P1-derived dimension score** (all of them, by their existing names)
  - `taskPerformanceComposite`
  - `accuracy` / completion measures
  - response-latency percentiles the pipeline emits
- `durationSeconds`, `activityLabel` ("<AR game name> — <event name>"), `telemetry` internal-only.
- **The softened/derived trait values flow as facets verbatim** — no re-normalization, no rounding beyond what the pipeline already does. Deterministic per run.

> **Facet audit finding (2026-12-03, Phase D):** the current pipeline emits scores for **P2 (Pattern Core → fluidReasoning), P4 (Memory Vault → visualSpatialMemory), P5 (Signal Tracker → sustainedAttention) only**. **P1 (Trajectory Lab) and P3 (Crew Comms) are unscored this phase** — their telemetry (clicks, hints, errors, latencies) is persisted inside the internal `telemetry` block for later metric definition, but no P1-derived dimension scores exist to flow. There is no `taskPerformanceComposite` in the pipeline either. Facets therefore carry **every score that exists** (15 frozen facets: 3 dimension scores, P2 accuracy/avg-response/p50/p90/maxStreak, P4 moves/pairs/time-remaining, P5 accuracy/successes/errors, completion ratio) — extend, never trim. `EVENT_MODE_REQUIREMENTS.md` facet names are **frozen as of this audit** (spec §7.1).

### 2.5 Dual-write on completion
1. Internal event-run record first (user, eventId, launchId, full Score Profile, status, timestamps) — existing persistence.
2. Report to Zeckathon per spec §8.1 (`data: { facets, game: "psychometric-ar-game", eventId }`), retry same body on network/5xx; response-code matrix per §8.2; failed reports never lose a run.

### 2.6 Isolation
Event runs do not touch screening pipelines, global stats, or any norming datasets. Psychometric validity of the instrument is the product — event mode must be a pure shell around it.

## 3. Env vars
| Var | Purpose |
|---|---|
| `JWT_HANDOFF_JWKS_URL`, `JWT_HANDOFF_ISSUER`, `JWT_HANDOFF_AUDIENCE` | launch-token verification (auth prerequisite) |
| `EVENT_PROVISIONING_API_KEYS` | hashed provisioning keys |
| `ZECKATHON_RESULTS_URL` | default `https://www.zeckathon.com/api/games/round-results` |
| `ZECKATHON_API_KEY` | server-side only |

## 4. Decisions recorded / open
1. **Primary score: NOT RATIFIED** — interim constant 0 (spec §7.3). Given this game's psychometric nature, ratification needs extra care (a competitive primary score on a screening instrument has fairness implications) — blocked for production until decided here. *(Leaderboard ranks by primary desc, tie-break durationSeconds asc — with the interim constant this effectively ranks by completion speed; recorded, acceptable for Zeckathon rounds.)*
2. **Facet inventory:** §2.4 minimum — extend, never trim. ✅ **Frozen 2026-12-03** — 15 facets, see the Phase D audit finding under §2.4.
3. **"Complete" definition: ✅ decided 2026-12-03** — a run counts complete **iff the player finishes all five puzzles AND reaches the results screen** (payload submitted from the results flow): `psychometrics.complete === true` AND all five puzzle keys `completed` in `telemetry.puzzles`. Server-side enforced (`isRunCompleted`); runs submitted otherwise are stored and reported as `ABANDONED` with `completed: false`.
4. Event players' access to normal modes: default = gated (screening instrument) — **confirmed 2026-12-03**; event sessions carry `eventId` and are routed entirely through the event path (`event_runs`), never `assessments`.
5. **Boot-warn deviation (deliberate, 2026-12-03):** missing event-mode env vars produce a boot **warning**, not fail-fast — event endpoints 503 while unconfigured. Staged rollout: code deployed 2026-12-03, real Zeckathon keys land later via the VM `.env` (compose passthroughs already live). Flip to fail-fast later if desired.

## 5. Test plan
1. Unit: Score Profile builder, report assembly, response matrix.
2. Integration: provisioning idempotency/PATCH lifecycle; JWT verify negative paths (bad kid, expired, replayed jti, unknown event.id); session binding.
3. Contract (Zeckathon test env): full loop provision → play → report → visible with facets.
4. Resilience: report path down → drain on recovery; duplicates.
5. Regression: guest flow + Firestore fallback + zetheta mode suites green; scoring outputs bit-identical in event vs normal mode (same run → same facets).

## 6. Acceptance criteria
- [x] §1 auth prerequisites green. *(all six ticked in `AUTH_INTEGRATION_REQUIREMENTS.md` §Event Mode; suites 9/9, 15/15, 7/7, 7/7, 4/4)*
- [x] §2 implemented, contract byte-identical to portfolio spec. *(§8.1 report body asserted key-exact in tests; §8.2 matrix tested live against a stub)*
- [x] Client never sees `launchId`/`ZECKATHON_API_KEY`. *(launchId stays server-side in the session store + DB; it appears only in the reporting body to Zeckathon. The leaderboard payload has no launchId, no facets beyond standings; the API key is server-side only, never logged — asserted in tests)*
- [x] primary `{0,100}` placeholder + full facets; scoring pipeline unmodified except the completion hook. *(`src/utils/scoring.js` untouched; hook lives server-side in the event path of `POST /api/assessments`)*
- [x] §5 tests passing. *(unit + integration green; §5.3 contract test closed 2026-12-03 — real Zeckathon round `zk-h38-r1` auto-provisioned, COMPLETED run reported SENT(201) with DUPLICATE(200) dedup verified, facets visible on their dashboard)*

**Pending external step:** none — ✅ resolved 2026-12-03. The §5.3 contract test passed against Zeckathon's production platform: real round `zk-h38-r1` auto-provisioned, real launches, a COMPLETED run reported (`REPORTED_SENT`, 201) with duplicates deduped (200), result visible on their dashboard with facets. See `EVENT_VERIFICATION.md` §5.3.
