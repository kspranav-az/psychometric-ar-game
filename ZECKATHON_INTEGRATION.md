# Zeckathon ↔ Escape Thea — Event Mode Integration Guide

**For the Zeckathon platform team.** This document describes everything your
platform needs to do to run events on **Escape Thea** (`psychometric-ar-game`,
live at `https://escaperoom.zetheta.me`), what you will receive back, and what
we need from you to go fully functional. Contracts referenced: portfolio spec
`EVENT_MODE_INTEGRATION_SPEC.md`, `EVENT_MODE_REQUIREMENTS.md`,
`AUTH_INTEGRATION_REQUIREMENTS.md` §Event Mode (this repo), and
`EVENT_VERIFICATION.md` (internal mechanism details).

**Current status:** all game-side code is deployed (2026-12-03). Event
endpoints return `503` until the credentials listed in §6 are provisioned —
this is the deliberate staged-rollout policy. Nothing else is pending on our
side.

---

## 1. Lifecycle at a glance

```
1. PROVISION   your backend ──POST /api/events/external──► our backend   (once per round)
2. LAUNCH      player browser ──GET /auth/zeckathon?token=<JWT>──► our backend
               ←── 302 ── session cookie, lands in the game logged in
3. PLAY        player completes the 5 puzzles (or abandons)
4. RESULT      our backend ──POST <your results endpoint>──► your backend (once per run)
```

---

## 2. Provisioning an event (your backend → us)

Base URL: `https://escaperoom.zetheta.me`. All provisioning calls are
authenticated with the provisioning key(s) we agree on:

```
Authorization: Bearer <provisioning-key>
Content-Type: application/json
```

Rate limit: 30 requests/min/IP (generous; provisioning is low-volume).

### 2.1 Create (idempotent)

```bash
curl -X POST https://escaperoom.zetheta.me/api/events/external \
  -H "Authorization: Bearer <provisioning-key>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalRoundId": "zeckathon-round-42",
    "name": "Zeckathon Round 42 — Finals",
    "endsAt": "2026-12-20T18:00:00Z",
    "attemptRule": "best",
    "config": { "roundCount": 1, "maxAttemptsPerPlayer": 1 }
  }'
```

- `externalRoundId` (**required**) — your unique round identifier. The create
  is **idempotent on this field**: retrying the same `externalRoundId`
  returns `200` with the **same** `eventId` (first call returns `201`).
  Safe to retry on network failure.
- `name` (**required**) — shown to players ("You're playing in …") and used
  in the reported `activity` label.
- `endsAt` (**required**, ISO-8601) — start of the "played past deadline"
  state. Runs finishing after `endsAt` still complete and score (warn-logged);
  launches are still accepted but flagged. There is deliberately **no hard
  cut-off mid-run** — players who started before the deadline always finish.
- `attemptRule` (**required**) — `"best"` | `"last"` | `"unlimited"`.
  Stored and echoed in the session; enforced/combined with
  `config.maxAttemptsPerPlayer` on your side.
- `config` (optional) — whitelisted keys only: `timeLimitSeconds`,
  `roundCount`, `maxAttemptsPerPlayer`. Anything else → `422`.

**Response `201` (first) / `200` (idempotent replay):**

```json
{
  "success": true,
  "eventId": "evt_9f3c2ab1d4e5f6078",
  "externalRoundId": "zeckathon-round-42",
  "name": "Zeckathon Round 42 — Finals",
  "endsAt": "2026-12-20T18:00:00Z",
  "attemptRule": "best",
  "status": "ACTIVE",
  "launchUrl": "https://escaperoom.zetheta.me/auth/zeckathon",
  "participants": 0, "results": 0, "reported": 0
}
```

**`launchUrl` is stable** (`…/auth/zeckathon`) — you launch every round
through the same URL; the round is selected by the token's `event.id` claim,
not the URL.

Errors: `401` (missing/invalid key), `422` (validation), `429` (rate limit),
`503` (event mode not yet configured — see §6).

### 2.2 Update / close early

```bash
# rename or move the deadline (ACTIVE events only)
curl -X PATCH https://escaperoom.zetheta.me/api/events/external/evt_9f3c2ab1d4e5f6078 \
  -H "Authorization: Bearer <provisioning-key>" \
  -d '{"name": "Round 42 — Grand Finals", "endsAt": "2026-12-21T18:00:00Z"}'

# close the round — no new launches afterwards (in-flight runs still finish)
curl -X PATCH https://escaperoom.zetheta.me/api/events/external/evt_9f3c2ab1d4e5f6078 \
  -H "Authorization: Bearer <provisioning-key>" \
  -d '{"status": "CLOSED"}'
```

`404` unknown event, `409` already CLOSED.

### 2.3 Read-back / dashboard counts

```bash
curl https://escaperoom.zetheta.me/api/events/external/evt_9f3c2ab1d4e5f6078 \
  -H "Authorization: Bearer <provisioning-key>"
```

Returns the event with `participants` (distinct players who launched),
`results` (completed runs), `reported` (deliveries to your results
endpoint), plus per-run report states. No DELETE endpoint — events are
immutable history.

---

## 3. Launching a player (JWT handoff redirect)

### 3.1 Build the launch token

When a player clicks "Play" on your platform, issue a **short-lived RS256
JWT** (we recommend ≤ 5 minutes — it only has to live long enough for the
browser to open the game) and redirect:

```
302 → https://escaperoom.zetheta.me/auth/zeckathon?token=<JWT>
```

Required claims:

| Claim | Value |
|---|---|
| `iss` | Your issuer URL — must match `JWT_HANDOFF_ISSUER` exactly |
| `aud` | `escape-theta` |
| `sub` | Stable player ID on your platform (see identity note below) |
| `jti` | **Unique per launch** — this is the single-use nonce and the result correlation ID (`launchId`). A new launch (even for the same player re-entering) needs a fresh `jti` |
| `iat`, `exp` | Issued-at and expiry (`exp` strictly enforced, ~5 min) |
| `event` | **Nested object**: `{ "id": "<eventId from provisioning>", "name": "<round name>", "ends_at": "<ISO-8601>", "attempt_rule": "best" }` |
| `email`, `name` | Optional — used for account linking/display name |

Identity: we find-or-create a **permanent real account** keyed on
`(iss, sub)` — never email-keyed, never guest. The same player relaunching
any event maps to the same account.

Rate limit: 120 requests/min/IP on the launch route.

### 3.2 What happens next

1. We verify the signature against your JWKS (unknown `kid` triggers a
   refetch), then `iss`, `aud`, `exp`/`nbf`, then consume `jti`
   (replay → error).
2. `event.id` must match one of **your** provisioned events.
3. One live run per player per event — a player with an in-progress run who
   opens a second launch gets an error page telling them to resume (the
   guard releases when the run is submitted or its TTL lapses).
4. Session cookie is set; the browser lands on `/` **already logged in** —
   no login screen, no consent step. The welcome screen shows the event
   banner and a live standings table.

### 3.3 Failure redirects (all `302` to `/login?error=<code>` — display these)

| Code | Cause | Guidance for the player |
|---|---|---|
| `missing_token` | no `?token=` | re-enter from the Zeckathon page |
| `invalid_token` | bad signature/unknown kid/wrong iss/aud/expired | re-launch from the Zeckathon page (tokens are short-lived) |
| `replay` | `jti` already consumed | this launch was already used — use a fresh launch |
| `unknown_event` | `event.id` not provisioned (or missing `event` claim) | provision first / check the event id |
| `event_closed` | event is CLOSED | round is over |
| `run_in_progress` | player already has a live run | resume the existing session (open the game on the same browser/device) |
| `auth_failed` | our internal failure | retry; if it persists, contact us |

---

## 4. Receiving results (us → your platform)

For **every submitted run** (completed *and* abandoned — you always know a
player entered), we POST to your results endpoint:

```
POST <ZECKATHON_RESULTS_URL>        (default https://www.zeckathon.com/api/games/round-results)
Authorization: Bearer <ZECKATHON_API_KEY>
Content-Type: application/json
```

### 4.1 Body (exact shape, no extra fields)

```json
{
  "launchId": "abc123…",
  "score": 78,
  "maxScore": 100,
  "completed": true,
  "durationSeconds": 312,
  "occurredAt": "2026-12-20T14:03:11.000Z",
  "activity": "Escape Thea — Zeckathon Round 42 — Finals",
  "data": {
    "game": "psychometric-ar-game",
    "eventId": "evt_9f3c2ab1d4e5f6078",
    "facets": {
      "patternTask":    { "score": 0.8667, "scale": "ratio" },
      "matchingTask":   { "score": 0.6667, "scale": "ratio" },
      "trackingTask":   { "score": 0.8,    "scale": "ratio" },
      "p2Correct":      { "score": 13,     "scale": "raw" },
      "p4TotalMoves":   { "score": 9,      "scale": "raw" },
      "p4PairsMatched": { "score": 6,      "scale": "raw" },
      "p5Successes":    { "score": 8,      "scale": "raw" },
      "hintsUsed":      { "score": 1,      "scale": "raw" },
      "completion":     { "score": 1,      "scale": "ratio" }
    }
  }
}
```

- **What is in `data` depends on the player's own choice in the game:**

  | Player | `game`, `eventId` | `facets` | `report` |
  |---|---|---|---|
  | 18 or older and agreed to employers seeing the record | yes | yes | only once you have confirmed how you treat it |
  | 18 or older, did not agree | yes | no | no |
  | Under 18, or age not answered | yes | no | no |

  All other fields are always sent. **Do not rely on `facets` being there.**
- **`report`** (off today) is the Result Record: the counts of the run, fixed
  sentences, conditions and how to read it, plus `reportUrl` (stops working
  when the player withdraws) and `verifyUrl`. `data` stays under 16 KB. Please
  tell us whether you store, show or ignore unknown keys in `data` before we
  switch it on.
- You may send `is_minor: true`, `age_band` (`"adult"` or `"minor"`) or
  `share_employers: false` in the launch token. The stricter of your signal and
  the player's answer applies.
- **`launchId` = your token's `jti`** — the correlation key for dedup.
- **`score`** is the mean of the three scored tasks as a whole number out of
  100: patterns correct ÷ 15, 6 ÷ turns used in the matching task, tracking
  trials correct ÷ 10. The server counts them from the player's actions. It is
  a plain game score, not a measure of ability. A run whose action log could
  not have happened is sent with `score: 0` and `completed: false`.
- The facet names changed in December 2026: `fluidReasoning`,
  `visualSpatialMemory` and `sustainedAttention` are now `patternTask`,
  `matchingTask` and `trackingTask`; response times and streaks are gone.
- **`completed: false`** = the player abandoned mid-run (still reported;
  `durationSeconds`/`occurredAt` reflect the last submitted state).
- `occurredAt` is the completion time and never in the future.
- Two of the five puzzles are not scored, so no facets exist for them.

### 4.2 Response contract — please implement exactly

| Your response | Our behavior |
|---|---|
| `201 Created` | success, done |
| `200 OK` | **duplicate** — you already have this `launchId`; treated as success (this is your idempotent dedup path) |
| `400 Bad Request` | **no retry** — we stop and alert (means the body/contract broke; tell us) |
| `401 Unauthorized` | no retry, alert (reporting key mismatch — tell us) |
| `404 Not Found` | no retry, alert (wrong results URL — tell us) |
| `5xx / timeout / network` | **we retry**: outbox + drain, backoff 1 min → 5 min → 30 min (then doubling, capped at 24h), max 8 attempts, then a loud ops alert. Delivery is at-least-once — dedup on your side by `launchId` |

Timeout on our side: 10 s. We never log the key.

---

## 5. Public leaderboard (optional display for you)

`GET https://escaperoom.zetheta.me/api/events/<eventId>/leaderboard` — public,
no auth, rate-limited 240/min. Returns event meta + standings (rank, player handle,
`score/maxScore`, `durationSeconds`, `completedAt`), ranked by score desc,
tie-break fastest duration. **Standings only — facets and `launchId` are
never exposed here.**

---

## 6. What we need from Zeckathon to become fully functional

Send us these (via the usual secure channel), we append them to the VM
`.env`, restart, and we're live — no further deploy needed:

| # | Item | Goes into | Used for |
|---|---|---|---|
| 1 | **JWKS URL** for launch-token signing keys | `JWT_HANDOFF_JWKS_URL` | verifying `?token=` signatures (RS256, kid-based key rollover supported) |
| 2 | **Issuer** (`iss` you will use) | `JWT_HANDOFF_ISSUER` | exact-match claim check |
| 3 | **Audience** (confirm `escape-theta`) | `JWT_HANDOFF_AUDIENCE` | exact-match claim check |
| 4 | **Provisioning key(s)** (we recommend 2: primary + spare) | `EVENT_PROVISIONING_API_KEYS` | we store **sha256 hashes** — send raw keys, rotate by telling us a new hash to add |
| 5 | **Reporting key** (`zkg_…`) | `ZECKATHON_API_KEY` | `Authorization: Bearer` on every results POST |
| 6 | **Results endpoint URL** (confirm the default or give us yours) | `ZECKATHON_RESULTS_URL` | where we POST §4.1 bodies |

Plus one confirmation: the **launch redirect target** on your side points at
`https://escaperoom.zetheta.me/auth/zeckathon?token=<JWT>` and the token
contains the nested `event` claim exactly as in §3.1.

Once those land we run the live contract loop (provision → launch → play →
report → visible on your dashboard) as the final end-to-end verification.

---

## 7. Test environment

We recommend a shared test round before any real event:
provision `externalRoundId: "contract-test-1"` (§2.1), launch with a
short-lived token from your test issuer, and watch your results endpoint for
the §4.1 body. Every failure path in §3.3 can be exercised safely — the
game-side matrix (signature tamper, replay, unknown event, closed event,
live-run guard, report retries) is already covered by our integration suites
(`EVENT_VERIFICATION.md` §5.1) and needs no coordination.
