# Auth Integration Requirements — psychometric-ar-game (Escape Theta)

**For:** the coding agent maintaining this game.
**Task:** replace the hand-rolled HMAC bearer-token auth with the shared "Prompt Wars" auth module — signed HTTP-only session cookie backed by Redis, primary login via the Zetheta school platform, guest mode preserved. Keep username/password login for **local/dev only**.
**Do NOT touch:** puzzle content, psychometric scoring formulas, telemetry payload shape, or the Firestore fallback logic (telemetry only). This file is auth-only.

---

## 1. Background — what you are integrating

Reference implementation (read it; **port, never import cross-repo**):

```
/Users/pranav/zetheta/projects/promptwars/src/auth/        (Express/TypeScript code)
/Users/pranav/zetheta/projects/promptwars/docs/AUTH.md     (full design doc)
```

This game is plain-JS Express — port the module to JavaScript in the same style as the existing `server/` code (no TS build step added).

Shared contract (identical across all five games — portfolio-wide SSO depends on the names matching exactly):

- **Login entry:** `GET /auth/login?token=<opaque_bearer_token>`
  - Validate: `GET $ZETHETA_API_URL` with `Authorization: Bearer <token>`.
  - Success shape: `{ success: true, data: { id, name, email } }`.
  - On success: upsert user by `companyUserId` (= `data.id`) → create Redis session → set signed HTTP-only cookie → redirect to `AUTH_LOGIN_REDIRECT`.
  - Failure: redirect to `AUTH_LOGOUT_REDIRECT?error=<code>`.
- **Cookie:** name `auth.sid` (`SESSION_NAME`), value `{sessionId}.{hmacSha256(sessionId, SESSION_SECRET)}`, HTTP-only, SameSite=Lax, Secure in production, sliding expiry (default 30 days via `SESSION_MAX_AGE_MS`).
- **Sessions in Redis:** key `auth:session:<sessionId>`, JSON payload with `userId/username/role`, TTL touched on every authenticated request. **Redis is NOT currently in this game's stack — add it** (`ioredis`, reuse the same Redis the portfolio deploy plan already provisions; fail closed in production if unreachable).
- **Middleware:** `requireAuth` (401 `{ success:false, error:'Authentication required.' }` — keep this game's existing error envelope), `optionalAuth` (never blocks).
- **Endpoints:** `GET /auth/login`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/status`.

## 2. Current state of this game (verified)

- `server/index.js` implements `signToken`/`verifyToken` (custom HMAC bearer, lines ~67–98), `requireAuth` reading `Authorization: Bearer`, and three endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/guest` — all issuing `signToken()` results.
- The frontend (`src/firebase.js`, `App.jsx`, `WelcomeScreen.jsx`) stores that token in **sessionStorage** under `escape_theta_token` and sends it as a bearer header.
- Users table: `users(username, password)` — password is a custom SHA-based `hashPassword` (not bcrypt; acceptable to retire rather than upgrade).
- `POST /api/assessments` requires the token and rejects mismatched usernames (403 path, lines ~132–137).
- Firestore is a telemetry-write fallback only — auth is unrelated to it.

## 3. Required work

### 3.1 Port the session layer (new files under `server/auth/`)

- `session.js` — `SessionStore` interface + `RedisSessionStore` (ioredis, key prefix `auth:session:`, `PX` expiry); cookie sign/verify helpers (`crypto.createHmac('sha256', SESSION_SECRET)` — same construction the game already uses, but server-side only now).
- `middleware.js` — `requireAuth`, `optionalAuth`; populate `req.authenticatedUser` (keep the existing property name so downstream code changes stay minimal).
- `zetheta.js` — the zetheta strategy (token validation, user upsert, session creation, redirect).
- `routes.js` — mounted at `/auth`.

### 3.2 Auth modes

`AUTH_MODE` (default `zetheta`):

| Mode | Behavior |
|---|---|
| `zetheta` (default, production) | `/auth/login?token=` flow; `/api/auth/register` + `/api/auth/login` **disabled** (404 or 403) |
| `local` (dev) | Existing register/login keep working, but return a **session cookie instead of a token**; useful for development without the Zetheta platform |
| `oauth` (optional) | Full OAuth 2.0 + OIDC Authorization Code Flow with PKCE against any standards IdP via env config; see §3.6 |

### 3.3 Database migration

```sql
ALTER TABLE users
  ADD COLUMN company_user_id TEXT UNIQUE,
  ADD COLUMN role TEXT NOT NULL DEFAULT 'student',
  ADD COLUMN last_login_at TIMESTAMPTZ;
```

Upsert on login by `company_userId` (zetheta) or `username` (local). Keep the `password` column for local mode.

### 3.4 Endpoint rework

- `POST /api/auth/guest` → creates a **guest session** (same cookie, `role: 'guest'`, display name from the existing `username` body field), response `{ success, mode }` — no more `token` in the response body.
- `POST /api/assessments`: drop the bearer check. New rule: `requireAuth` (guest or full session both accepted); take `username` from the session, and **reject when the payload's `username` differs from the session's** (keep the current 403 protection, same error text).
- Remove `signToken`/`verifyToken` and the `Authorization` header parsing entirely — no code path should read bearer tokens after this change.

### 3.5 Frontend changes

- Delete sessionStorage token usage: no more `escape_theta_token`, no `Authorization` header in `firebase.js`'s fetch.
- All fetches to the API send `credentials: 'include'`.
- Welcome screen guest flow: same UX, but the response now relies on the cookie — nothing to store client-side.
- Session restore: on app load call `GET /auth/me`; show logged-in name when present.
- Production entry: Zetheta redirects the browser to `/auth/login?token=...`; the React app never renders a password form in `zetheta` mode (keep it only for `local` mode, gated by an env flag exposed at build time).

### 3.6 OAuth 2.0 strategy (optional mode)

> **Status: IMPLEMENTED (2026-11-29, branch `phase1-scoring-rebuild`).** `server/auth/oauth.js`
> (strategy) + `server/auth/oauthVerify.js` (RS256-only JWKS verifier) + migration
> (`oidc_issuer`/`oidc_sub` + unique index) + wiring (`AUTH_MODE=oauth`, `GET /auth/callback`,
> fail-fast `OAUTH_*` boot check). Tests: 12/12 unit (`scratch/test_oauth_unit.mjs`),
> 19/19 integration incl. stubbed-IdP round trip and all negative paths
> (`scratch/test_oauth_integration.mjs`). One deliberate deviation: pending OAuth state is
> stored in Redis `auth:oauth:<state>` (single-use, ≤10 min) **per this document**, not in a
> session cookie as the promptwars reference does.

Add `oauth` as a third `AUTH_MODE`, matching the full Prompt Wars reference (`src/auth/strategies/oauth.strategy.ts` + `docs/AUTH.md` §"oauth"). This is an **optional capability** — zetheta stays the default; implement so any standards-compliant IdP works via env config alone:

1. `GET /auth/login` (no `?token`) → generate `state` (CSRF), PKCE `code_verifier` + `code_challenge` (SHA-256, method S256), and an OIDC `nonce` → store short-lived (≤ 10 min, single-use) in Redis as `auth:oauth:<state>` → redirect to `OAUTH_AUTHORIZATION_URL` with `client_id`, `redirect_uri`, `scope=openid profile email`, `code_challenge`, `code_challenge_method=S256`, `state`.
2. `GET /auth/callback?code=...&state=...` → validate `state` and delete the pending key → exchange `code` + `code_verifier` at `OAUTH_TOKEN_URL` (server-side only) → verify the ID token: **RS256-only with explicit `alg` allow-list**, signature via JWKS from `OAUTH_JWKS_URL` (cache keys), and `iss` / `aud` / `exp` / `nbf` / `nonce` claims → consume the nonce via a Redis `SET NX EX` replay guard → upsert user by (`oidc_issuer`, `oidc_sub`) → create session + cookie → redirect `AUTH_LOGIN_REDIRECT`.

Non-negotiable security properties (from the reference): PKCE S256, state CSRF check, nonce replay prevention, RS256-only algorithm enforcement, and ID/access tokens never logged or sent to the browser.

- In `oauth` mode the zetheta `?token=` path is disabled; local-mode endpoints stay disabled exactly as in zetheta mode.
- **IdP error params (2026-11-29):** if the callback carries `error` (e.g. `access_denied` for a disallowed account type), redirect to `AUTH_LOGOUT_REDIRECT?error=<error_description ?? error>` — never attempt the token exchange.
- **Email-linking policy (2026-11-29):** the IdP currently sends `email_verified: false`. Since Zetheta OAuth is this game's **sole** identity source, an email from the IdP is trusted by definition — link-on-email merge is allowed. If a second identity provider is ever added, tighten to verified-only. **Superseded 2026-12-06:** Zeckathon launch tokens became a second identity source, so linking is now restricted (separate identity slots, link only between a ZeTheta and a Zeckathon identity, never onto password/legacy/non-student rows) — `RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md` §3, `server/auth/identities.js`.
- Add to the §3.3 migration: `oidc_issuer TEXT`, `oidc_sub TEXT`, `UNIQUE (oidc_issuer, oidc_sub)`. Link-on-email match follows the same merge rule as zetheta mode.

## 4. Environment variables

```env
AUTH_MODE=zetheta
SESSION_SECRET=<min 32 chars>            # REQUIRED in production
SESSION_NAME=auth.sid
SESSION_MAX_AGE_MS=2592000000
ZETHETA_API_URL=https://www.zetheta.com/wp-json/promptwar/v1/user
AUTH_LOGIN_REDIRECT=/
AUTH_LOGOUT_REDIRECT=/login
REDIS_URL=redis://...                    # REQUIRED in production (new dependency)

# OAuth mode only (AUTH_MODE=oauth)
OAUTH_CLIENT_ID=...
OAUTH_CLIENT_SECRET=...
OAUTH_AUTHORIZATION_URL=...
OAUTH_TOKEN_URL=...
OAUTH_JWKS_URL=...
OAUTH_REDIRECT_URI=...
OAUTH_ISSUER=...
OAUTH_AUDIENCE=...
```

Boot check (production): fail fast if `SESSION_SECRET`, `ZETHETA_API_URL`, or `REDIS_URL` missing.

## 5. Test plan (all must pass)

**Unit**
- Cookie sign/verify round-trip; tampered value/wrong secret → null.
- Zetheta strategy against a mocked API: success / `{success:false}` / HTTP 500 / invalid JSON → correct redirect each time.
- Local-mode register/login return `Set-Cookie`, no `token` field.

**Integration (server + Redis + test Postgres)**
- Zetheta login success → 302, cookie set, Redis key exists, user upserted (second login = same row, `last_login_at` bumped).
- Zetheta login failure → 302 to error URL, no cookie.
- `/api/auth/guest` → cookie with `role: 'guest'`; `POST /api/assessments` with that cookie succeeds and attributes the assessment to the guest name.
- Assessment with mismatched payload username → 403 (regression of current behavior).
- No cookie → 401 on `/api/assessments`.
- Forged cookie → 401.
- Sliding expiry: TTL extends on activity (assert via Redis `PTTL` before/after `/auth/me`).
- Logout → session key deleted, cookie cleared, subsequent `/api/assessments` → 401.
- Redis down → all protected routes 401/503 (fail closed), guest-facing static content unaffected.
- ✅ OAuth (stubbed OIDC IdP with a local RSA keypair + JWKS): full login→callback→session round trip; user upserted by (`oidc_issuer`, `oidc_sub`), second login reuses the row.
- ✅ OAuth negative paths: wrong/missing `state` → 400 and pending key deleted; replayed callback (same `code`/`state` twice) → rejected second time; ID token with wrong `iss`/`aud`, expired `exp`, `alg` other than RS256, or reused `nonce` → 401 and no session created.

**E2E**
- Stub the Zetheta URL, simulate the redirect, complete a full assessment, verify the row in Postgres has the session's username.
- Local mode: register → login → assessment round trip still works.

## 6. Acceptance criteria

- [ ] No bearer token, `signToken`, or sessionStorage token anywhere in client or server code.
- [ ] `AUTH_MODE=zetheta` end-to-end against a stubbed Zetheta API.
- [ ] Guest assessment flow unchanged in UX and still persisted.
- [ ] Session survives server restart; Redis loss fails closed.
- [ ] Cookie: HTTP-only, SameSite=Lax, Secure in production.
- [ ] Firestore fallback path untouched and still functional.
- [x] `AUTH_MODE=oauth` passes end-to-end against a stubbed OIDC IdP; state/PKCE/nonce/JWKS checks all enforced; no IdP tokens in logs or responses. *(2026-11-29: 19/19 integration, `scratch/test_oauth_integration.mjs`)*
- [ ] All tests above added and passing.


---

## Event Mode (Zeckathon) — Additional Auth Requirement *(added 2026-12-03; Escape Thea identity noted 2026-12-03)*

> **This game IS Escape Thea** — branded "Escape Thea — A Zetheta Rescue Mission", live at `https://escaperoom.zetheta.me` (GCP VM `escaperoom`, asia-south1-c; auth build live since 2026-11-22). Internal identifiers keep the `psychometric-ar-game` name on purpose (see `CONTEXT.md` §Naming history). Escape Thea is the game named in Zeckathon's launch integration doc (`aud: escape-theta`, launch URL `…/auth/login`) — i.e. **Zeckathon's platform side already expects this game to accept launch tokens**, which makes this game the portfolio's reference implementation for event mode and raises the urgency of the gap below.
>
> **Verify the prod VM before implementing.** This local repo (branch `phase1-scoring-rebuild`) has **no** Zeckathon/jwt-handoff code — only the OIDC verifier (`server/auth/oauthVerify.js`, RS256 vs IdP JWKS, which is a different mechanism). The prod VM is an rsync mirror with no git (`~/psychometric-ar-game`, per `CONTEXT.md`), so any jwt-handoff work done directly on the VM would exist *only* there. **Step 0: SSH to the VM and check whether a jwt-handoff strategy is already present in `~/psychometric-ar-game/server/auth/` and in the VM's `.env` (`JWT_HANDOFF_*` vars).** If yes: commit it back to this repo first, then continue from there. If no: implement here per this section and deploy normally.

Portfolio spec: `../EVENT_MODE_INTEGRATION_SPEC.md` (one dir up). This game's shared-auth foundation is complete (Redis `auth:session:` sessions, zetheta `?token=` login) — **the gap for event mode is the Zeckathon `jwt-handoff` strategy, which does not exist in this repo yet.**

Required, on top of the completed shared auth (all six **implemented 2026-12-03** on `phase1-scoring-rebuild`, deployed same day — see `EVENT_VERIFICATION.md`):

1. **[x] jwt-handoff strategy** (`server/auth/jwtHandoff.js`): RS256 verification of external launch tokens against `JWT_HANDOFF_JWKS_URL`, JWKS caching + re-fetch on unknown `kid` (via `oauthVerify.verifyIdToken`); exact `iss`/`aud` from env; `exp`/`nbf` enforcement. **Distinct from the existing zetheta handoff** (opaque bearer → session) and the Google OIDC path — a third, separate strategy.
2. **[x] `jti` single-use nonce store**: `auth:nonce:<jti>` with `SET NX EX 600` on the existing Redis client (fail-closed on store errors).
3. **[x] Launch route**: `GET /auth/zeckathon?token=<JWT>` — dedicated route; normal login and `AUTH_MODE` unchanged. On success: find-or-create **real** user by `(iss, sub)` — never email-keyed — then creates the standard Redis session carrying `{eventId, launchId, attemptRule, enteredAt}` (eventId must match a provisioned ACTIVE event; one-live-run guard `auth:event:live:<event>:<user>`; sanitized `?error=` redirects).
4. **[x] Event players do NOT route through the guest assessment flow.** Event players are permanent real accounts (`mapOidcClaimsToUser`); the guest path is unchanged.
5. **[x] Report key**: `ZECKATHON_API_KEY` (server-side only, never logged) + `ZECKATHON_RESULTS_URL` for the completion-time score report, with an outbox + drain (`pending_reports`) for at-least-once delivery.
6. **[x] Tests**: signature/tamper, wrong iss/aud, expired, replayed jti, unknown event.id, happy path → session bound — `scratch/test_jwt_handoff_unit.mjs` (9/9), `scratch/test_event_integration.mjs` (15/15), `scratch/test_event_score_profile.mjs` (7/7), `scratch/test_event_reporting.mjs` (7/7), `scratch/test_event_leaderboard.mjs` (4/4).

Acceptance: ✅ launch token → real account → session bound to event; guest flow and Firestore fallback untouched (existing integration suites green — auth unit 19/19, auth integration 15/15, oauth unit 12/12, oauth integration 19/19).
