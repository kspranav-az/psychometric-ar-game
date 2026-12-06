# Implementation Plan — Return Flow + Account Linking (Escape Theta)

**Contract:** `RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md` (§1–§4 shared, §5 this repo); portfolio spec `../EVENT_MODE_INTEGRATION_SPEC.md` (unchanged).
**Branch:** `feat/return-flow-account-linking` (from `main` @ `8cead27`). One logical commit per phase. No merge to `main`, push, VM SSH, deploy or data change without explicit owner approval.
**Status:** 📝 plan only — written 2026-12-06, code verified against `main`. Nothing implemented yet.

---

## 0. Verified current state (beyond the requirements doc §5)

The §5 table is accurate. Extra findings from reading the code:

| # | Finding | Where | Impact |
|---|---|---|---|
| F1 | `mapOidcClaimsToUser` is shared by ZeTheta OIDC (`oauth.js:197`) **and** Zeckathon launch (`index.js:679`). Email match + different identity → `attachOidcToUser` **throws** → `auth_failed`. Confirmed live bug. | `index.js:271-327` | 🔴 cross-platform players locked out (either order) |
| F2 | `attachOidcToUser` links onto **any** row matching the email, including password (`local` register), `company_user_id` (legacy handoff) and non-student rows. Neither IdP verifies email. | `index.js:271-283` | 🔴 account-takeover path (B2) |
| F3 | `/auth/me` returns the **whole** session user, including `launchId` and `attemptRule`; `test_event_integration.mjs:170` asserts `launchId` is present. | `routes.js` `/me`, `session.js` `getUser` | A7 violation ("never expose launchId") |
| F4 | OAuth callback session is `{username, role}` only; nothing marks it as a ZeTheta sign-in, so the server can't tell "zetheta" from "other". | `oauth.js:205` | A7 needs a session origin marker |
| F5 | Event primary score is the interim placeholder `primary = {score: 0, maxScore: 100}` (decision §7.3). | `scoreProfile.js:8`, `report.js:32` | A3 "show the score first" would show **0** → **decision D4** |
| F6 | For event runs the client still renders the full screening `ResultsDashboard`, always writes `localStorage`, and on POST failure falls back to **Firestore `assessments`**. | `App.jsx:320-335`, `firebase.js:50-98` | Event data can leak into the screening path |
| F7 | After finish, the session keeps `eventId`/`launchId`; a second `POST /api/assessments` **overwrites** the finished `event_runs` row (`UPDATE … WHERE launch_id`) and enqueues a second report. | `index.js:779-798` | Re-finish / score overwrite (fix in Phase 2) |
| F8 | `reportOnce` timeout is a hard-coded 10 s constant. | `report.js:14,57` | needs a per-call timeout for the ≈5 s inline attempt |
| F9 | No ZeTheta practice reporting exists; the dev-kit §2 contract is only known from the requirements doc's one-line summary (`POST https://zetheta.online/api/v1/games/results`). | — | Phase 4 blocked on contract + D5 |

---

## 1. Owner decisions needed

| ID | Question | Default if not answered | Needed before |
|---|---|---|---|
| **D1** | On quit, report an abandoned run to Zeckathon (`completed:false`)? | No report; release lock; mark run ABANDONED | Phase 2 |
| **D2** | Allow email-linking onto password/local, admin or legacy-handoff accounts? | **No** | Phase 1 |
| **D3** | Merged account, Zeckathon session, plays a normal run → report it to ZeTheta? | Yes, if the account has a ZeTheta identity | Phase 4 |
| **D4** *(new)* | Event end screen "score": the primary score is a 0/100 placeholder. Show (a) the placeholder, (b) a completion summary with no number ("Run recorded — 5/5 systems restored", time taken), or (c) ratify a real primary score first? | **(b)** — no number shown until a primary score is ratified | Phase 2 |
| **D5** *(new)* | Practice score mapping for ZeTheta reports (validity rule in `IMPLEMENTATION_DECISIONS.md`), and the full dev-kit §2 contract (response codes, idempotency key, `launchId` for practice). | Phase 4 doesn't start; no "Back to ZeTheta" button yet | Phase 4 |
| **D6** *(new)* | Event runs on the client: hide the screening report and skip `localStorage`/Firestore for event sessions? | **Yes** to both (event data server-side only, spec §9) | Phase 2 |

---

## 2. Phases

### Phase 1 — Linking safety fix (urgent; no schema change)
Goal: no sign-in or launch ever fails because of an email collision; no linking onto privileged/password rows.

- `server/index.js`
  - Split identity mapping into `mapZethetaClaimsToUser` (OAuth callback) and `mapZeckathonClaimsToUser` (launch route). Both look up by `(iss, sub)` first.
  - New `isLinkableRow(row)`: `password IS NULL AND company_user_id IS NULL AND role = 'student' AND oidc_issuer IS NULL`. Only such rows are email-linked (D2 default).
  - `attachOidcToUser` → returns `null` instead of throwing on conflict; caller creates a new account.
  - Zeckathon path in Phase 1: `(iss, sub)` lookup → else email link only onto a linkable row → else create. Never throws on conflict.
  - Launch route: keep the `try/catch`; `auth_failed` now only for real DB errors.
- Tests: extend `scratch/test_oauth_integration.mjs` + `scratch/test_event_integration.mjs`:
  ZeTheta-then-Zeckathon and Zeckathon-then-ZeTheta with the same email → both sign in, no error page (two accounts for now; merged in Phase 3); a password account with the same email is never linked.
- Deployable on its own (with owner approval) — it fixes a live bug.

### Phase 2 — Part A: return flow (server + client)
**Server**
- New `server/events/returnUrl.js`: `validateReturnUrl(raw, allowedOrigin)` → https, `URL.origin === ZECKATHON_RETURN_ORIGIN`, no credentials; returns the string unchanged or `null` (+ warn). Fallback constant = the allowed origin.
- New env `ZECKATHON_RETURN_ORIGIN` (default `https://www.zeckathon.com`) + compose passthrough in `docker-compose.yml`; documented in `CONTEXT.md` and `EVENT_VERIFICATION.md`.
- Launch route (`index.js:626-721`):
  - Store `returnUrl` (validated or fallback) and `origin: 'zeckathon'` on the session next to `launchId` (A1).
  - A5: refusals *after* verification (`unknown_event`, `event_closed`, `run_in_progress`, provisioning failure) redirect to `/login?error=<code>&return=<validated url>`; *unverified* failures carry no `return`. The client accepts `return` **only** if its origin equals the allowed origin from `/api/status` (no open redirect), else uses the fallback.
- OAuth callback (`oauth.js:205`): session gets `origin: 'zetheta'` (F4). Guest/local/legacy sessions: no origin → `"other"`.
- `/auth/me` (`routes.js`): return a **public projection** `{username, role, eventId?, origin, returnUrl?}` — drop `launchId`/`attemptRule` (F3, A7); update the test that asserts `launchId`.
- Event finish (`index.js:757-855`):
  - Refactor the `.then` outcome handler into `applyReportOutcome(outcome, {pendingId, runId})`.
  - `reportOnce(body, {…, timeoutMs})` (F8); finish awaits **one** attempt raced against 5 s → `report: "recorded" | "pending" | "failed"`. A late reply is still applied by the same handler; RETRY stays in `pending_reports` for the drain (unchanged).
  - Response: `{ success, mode: 'event', runId, completed, eventRun: true, report, returnUrl, summary }` (summary per D4).
  - F7: finish only from `IN_PROGRESS`; a repeat finish returns the stored outcome and does not re-score or re-enqueue.
- A4 leave: `POST /api/events/leave` (requireAuth, event session only) → if the run is `IN_PROGRESS`, mark it `ABANDONED` with `finished_at`; delete `auth:event:live:<event>:<user>`; (D1: no report by default); respond `{ returnUrl }`; destroy the session.
- Optional A2 status endpoint: `GET /api/events/run-status` → `{ report }` for the session's launch (only while the session exists) so a "pending" screen can flip to "recorded".

**Client**
- `App.jsx`: fetch `/auth/me` once at start (shared with `WelcomeScreen`) and keep `sessionInfo` (`origin`, `returnUrl`, `eventId`).
- `firebase.js` (D6): for event sessions, POST only — no `localStorage`, no Firestore fallback; return the server's `{report, returnUrl, summary}`.
- New `src/components/EventEndScreen.jsx`: summary (D4) → **"Back to Zeckathon"** = `window.location.assign(returnUrl)`; `pending`/`failed`/network error → button + "Your score will appear on Zeckathon shortly." No auto-redirect. Rendered instead of `ResultsDashboard` for event sessions (D6).
- Leave control: "Leave and go back to Zeckathon" in the play HUD (`PuzzleHUD.jsx`) and on the event welcome view, with a confirm step → `POST /api/events/leave` → `location.assign(returnUrl)`.
- `WelcomeScreen.jsx` error state: add the "Back to Zeckathon" button (validated `return` or fallback).
- i18n: new keys in all four locales (`en`, `hi`, `es`, `gu`), with key parity: `event.end.*`, `event.leave.*`, `welcome.errors.backToZeckathon`.

**Tests**: new `scratch/test_return_flow.mjs` (integration, against the compose stack with the existing fake JWKS/Zeckathon stubs): with/without/off-origin `return_url`; finish → `recorded` (201), `recorded` (200 duplicate), `pending` (stub 503 + stub hang > 5 s), `failed` (4xx); the drain later delivers the same body once; leave → lock released, relaunch works under `best`; repeat finish doesn't overwrite; `/auth/me` has no `launchId`. Unit tests for `validateReturnUrl`. Playwright: end screen shows summary then the button, with no navigation until clicked.

### Phase 3 — Part B: two identity slots + migration
- `initDb` additive migration `migrateIdentitySlots`:
  - `ALTER TABLE users ADD COLUMN IF NOT EXISTS zeckathon_issuer TEXT, ADD COLUMN IF NOT EXISTS zeckathon_sub TEXT;` + `CREATE UNIQUE INDEX IF NOT EXISTS users_zeckathon_unique ON users (zeckathon_issuer, zeckathon_sub);`
  - Move existing Zeckathon identities: `UPDATE users SET zeckathon_issuer = oidc_issuer, zeckathon_sub = oidc_sub, oidc_issuer = NULL, oidc_sub = NULL WHERE oidc_issuer = <JWT_HANDOFF_ISSUER>` — idempotent; `oidc_*` becomes the ZeTheta slot. It runs at boot, so it's a data change → it ships only after the B4 audit and owner approval.
- Mapping (B2), both directions:
  - ZeTheta sign-in: `(oidc_issuer, oidc_sub)` → else email match where `oidc_*` is empty **and** `zeckathon_*` is filled **and** `isLinkableRow` (minus the oidc check) → fill the ZeTheta slot → else create.
  - Zeckathon launch: mirror image on the `zeckathon_*` slot.
  - Multiple candidate rows → pick none (create new), log a warning. Never overwrite, never throw.
- Score routing (B3) helper `practiceReportTarget(user)` → ZeTheta `sub` from the `oidc_*` slot or `null`; the event path is untouched (by `launchId`).
- Tests: both linking orders → one row, both slots; a conflict creates a new account; routing: an event run is never reported to ZeTheta, and a practice run is reported with the ZeTheta `sub` only.
- **B4 (read-only, before deploy, owner approval to SSH):** queries on prod `users`: rows with `oidc_issuer = zeckathon` that also have `password`/`company_user_id`; emails held by >1 row; rows whose `oidc_issuer` changed since creation (not recorded — so list ZeTheta-issuer rows whose email also appears on a Zeckathon row). Report to the owner; no repair without approval. (Known today: 2 Zeckathon rows, 1 ZeTheta row — `Harsh_Company`, repointed 2026-12-04.)

### Phase 4 — Practice reporting to ZeTheta + "Back to ZeTheta" (blocked on D5)
- New `server/practice/report.js` + `practice_reports` outbox table (internal record first, the same retry rules as the event drain); sent only for normal runs on accounts with a ZeTheta slot (D3), with `sub` = ZeTheta sub; `Authorization: Bearer $OAUTH_CLIENT_SECRET`.
- The normal finish response adds `{ practice: { report, returnUrl: ZETHETA_GAMES_URL } }` for `origin === 'zetheta'` sessions; new env `ZETHETA_GAMES_URL` (default `https://zetheta.online/candidate/games`).
- `ResultsDashboard.jsx`: a "Back to ZeTheta" button only for `origin === 'zetheta'`; guests and local users see none.
- Score mapping recorded in `IMPLEMENTATION_DECISIONS.md` per D5 before any code.

### Separate work (not in this branch, listed in the requirements doc)
- `app.set('trust proxy', …)` for Cloudflare → sidecar so the per-IP rate limits are per player.
- Redis volume/AOF in `docker-compose.yml`.

---

## 3. Order, risk, rollout

1. Phase 1 → owner review → (optional) deploy: fixes the live lockout; no schema change.
2. Phase 2 → deploy needs the `ZECKATHON_RETURN_ORIGIN` passthrough (it has a default, so no `.env` edit is required).
3. B4 audit → owner approval → Phase 3 deploy (the boot migration moves the Zeckathon identities).
4. Phase 4 after D5.

Rollback: Phases 1–2 are code-only. In Phase 3 the column move is reversible (`UPDATE … SET oidc_* = zeckathon_* WHERE zeckathon_issuer IS NOT NULL AND oidc_issuer IS NULL`); keep that SQL in `EVENT_VERIFICATION.md`.

**Done when:** every §4 acceptance box in the requirements doc is ticked, all 10 existing suites + the new ones are green, and `IMPLEMENTATION_DECISIONS.md` records D1–D6 as answered.
