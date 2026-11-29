# Implementation Plan — OAuth 2.0 / OIDC Auth Mode

**Branch:** `phase1-scoring-rebuild` (logical commits; do NOT merge to `staging`, do NOT push, do NOT deploy)
**Scope:** AUTH_INTEGRATION_REQUIREMENTS.md **§3.6 only** — the optional third `AUTH_MODE=oauth`.
Everything else in that document is already implemented, tested, and live (deployed 2026-11-22).
**Explicitly out of scope:** puzzle content, scoring formulas, telemetry payload shape, Firestore fallback, zetheta/local behavior.

---

## 1. Current state (verified 2026-11-29)

All §3.6 components are absent:

| Component | Status |
|---|---|
| `AUTH_MODE=oauth` branch in `server/index.js` | ❌ only `zetheta` / `local` handled |
| `server/auth/oauth.js` strategy (`handleLogin` / `handleCallback`) | ❌ |
| `GET /auth/callback` route (`server/auth/routes.js`) | ❌ router has `/login`, `/logout`, `/me`, `/status` only |
| ID token verifier (RS256-only, JWKS fetch + cache, `iss`/`aud`/`exp`/`nbf`/`nonce`) | ❌ no JWT lib in `server/package.json` |
| User mapping: upsert by (`oidc_issuer`, `oidc_sub`) + email merge | ❌ helpers are username/`company_user_id`-keyed only |
| Migration: `oidc_issuer TEXT`, `oidc_sub TEXT`, `UNIQUE (oidc_issuer, oidc_sub)` | ❌ |
| Pending-state storage in Redis `auth:oauth:<state>` (≤10 min, single-use) | ❌ |
| 7 × `OAUTH_*` env vars + boot validation | ❌ |
| Disable zetheta `?token=` path in oauth mode | ❌ |
| Frontend changes | ✅ **none needed** — `/auth/login` redirect + `/auth/me` restore already work generically |
| §5 OAuth tests (stubbed OIDC IdP, RSA keypair + JWKS, negative paths) | ❌ |

Reference to port (read-only, never import cross-repo):
`/Users/pranav/zetheta/projects/promptwars/src/auth/strategies/oauth.strategy.ts` (251 lines),
`.../services/tokenVerifier.service.ts` (200), `.../services/userMapping.service.ts` (140).

**Doc-vs-reference divergence (follow the doc):** the reference stores pending OAuth state in a
session cookie; AUTH_INTEGRATION_REQUIREMENTS.md §3.6 mandates Redis keys `auth:oauth:<state>`
(≤ 10 min, single-use). The plan follows the doc — Redis also gives atomic single-use semantics
(`GETDEL` / delete-on-read).

## 2. Architecture

```
GET /auth/login   → oauth.js handleLogin
                    state + PKCE S256 verifier/challenge + nonce (node:crypto)
                    → Redis SET auth:oauth:<state> JSON{codeVerifier,oidcNonce,returnTo} PX 600000
                    → 302 to OAUTH_AUTHORIZATION_URL (response_type=code, client_id,
                      redirect_uri, scope="openid profile email", state,
                      code_challenge, code_challenge_method=S256, nonce)

GET /auth/callback?code=&state=
                    → IdP error param → 302 AUTH_LOGOUT_REDIRECT?error=<desc>
                    → missing code/state → 400
                    → read-and-DELETE auth:oauth:<state> (single-use; absent → 400)
                    → state mismatch → 400 (CSRF)
                    → POST OAUTH_TOKEN_URL (server-side only; 10 s timeout; id_token required)
                    → oauthVerify.js: JWKS verify, algorithms:['RS256'] only,
                      iss/aud/exp/nbf/nonce claims
                    → nonce replay guard: Redis SET auth:oauth:nonce:<nonce> NX EX 600 must win
                    → user mapping: by (oidc_issuer, oidc_sub); email merge on first login
                    → sessionService.createSession → signed auth.sid cookie → 302 AUTH_LOGIN_REDIRECT
```

## 3. Tasks

### Phase A — foundations
1. `server/package.json` — add `jsonwebtoken@^9` (server-side only; matches reference).
2. `server/index.js` `initDb()` — extend migration (additive, idempotent, same pattern as the
   2026-11 auth migration): `ALTER TABLE users ADD COLUMN IF NOT EXISTS oidc_issuer TEXT`,
   `ADD COLUMN IF NOT EXISTS oidc_sub TEXT`, `CREATE UNIQUE INDEX IF NOT EXISTS users_oidc_unique
   ON users (oidc_issuer, oidc_sub)` (partial-safe: two NULLs are allowed by Postgres unique index).
3. `server/index.js` user helpers: `findUserByOidc(issuer, sub)`, `createOidcUser({issuer, sub,
   username, email, role})`, `attachOidcToUser(username, issuer, sub)` (email-merge rule: first
   login with a known email links the OIDC identity to the existing row, same merge rule as
   zetheta mode).

### Phase B — verifier
4. New `server/auth/oauthVerify.js` (pure functions, no express): `verifyIdToken(idToken,
   {jwksUrl, issuer, audience})` — fetch JWKS (in-memory cache keyed by `kid`, TTL ≤ 10 min,
   refetch on unknown kid with rollover), `jwt.verify` with **explicit
   `algorithms: ['RS256']`**, claim checks `iss`, `aud` (array or string), `exp`, `nbf`, `nonce`
   presence. Unit-testable offline with `crypto.generateKeyPairSync('rsa', {modulusLength: 2048})`.

### Phase C — strategy
5. New `server/auth/oauth.js` — `createOAuthStrategy({redis, oauthConfig, verifyIdToken,
   userMapping, sessionService, loginRedirect, logoutRedirect, logger})` returning
   `{ handleLogin, handleCallback }` (same duck-type as the zetheta strategy).
   - `handleLogin`: 32-byte `state`, `code_verifier`; challenge = base64url(sha256(verifier));
     16-byte `nonce`; Redis `SET auth:oauth:<state>` JSON `{codeVerifier, oidcNonce, returnTo}`
     `PX 600000` (single-use by construction); `returnTo` sanitised to relative paths only
     (`/` prefix, reject `//` — open-redirect guard); redirect with the exact §3.6 param set.
   - `handleCallback`: error param → redirect logout-redirect with encoded description; missing
     code/state → 400; pending key read **and deleted atomically** (absent → 400 "expired, try
     again"); state mismatch → 400; token exchange `application/x-www-form-urlencoded`
     (`grant_type=authorization_code`, client_id, client_secret, code, redirect_uri,
     code_verifier), `AbortSignal.timeout(10000)`, non-OK → 502, missing `id_token` → 502;
     verify → nonce mismatch → 401; nonce replay: `SET auth:oauth:nonce:<nonce> 1 NX EX 600`
     must succeed → 401 on replay; map user; create session; redirect.
   - **Non-negotiable:** IdP `id_token`/`access_token` never logged, never sent to the browser.

### Phase D — wiring
6. `server/index.js`:
   - Read the 7 `OAUTH_*` env vars into an `oauthConfig` (all required when used).
   - `AUTH_MODE === 'oauth'` branch: mount the oauth strategy at `/auth/login`, and register
     `GET /auth/callback` (extend `server/auth/routes.js` with an optional `callbackHandler`).
     Zetheta `?token=` path disabled in oauth mode (404 pattern, same as disabled local
     register/login in zetheta mode — note `/auth/login` with a stray `?token=` must not fall
     through to oauth login silently; log and 404).
   - `/api/auth/register` + `/api/auth/login` remain local-mode-only (already gated) — oauth
     mode keeps them disabled per §3.6.
   - `POST /api/auth/guest` untouched — works in all three modes.
   - Boot check: when `AUTH_MODE=oauth`, fail fast listing any missing `OAUTH_*` var (same style
     as the existing production check). `SESSION_SECRET`/`REDIS_URL` requirements unchanged.

### Phase E — tests (AUTH_INTEGRATION_REQUIREMENTS.md §5)
7. Unit (`scratch/` test runner, same style as existing auth unit tests):
   - PKCE challenge math (sha256 → base64url) round-trip against a known vector.
   - Verifier happy path with locally generated RSA keypair + self-signed JWKS endpoint.
   - Negatives: HS256-signed token → reject; wrong `iss`/`aud`; expired `exp`; future `nbf`;
     missing/wrong `nonce`.
   - Cookie sign/verify untouched (already covered).
8. Integration (`scratch/test_oauth_integration.mjs`, same harness/containers as
   `scratch/test_auth_integration.mjs`; note that suite uses stub port **5630**):
   - Stub OIDC IdP on localhost: `/oauth/authorize` (returns `?code=&state=` immediately —
     full browser flow simulated by following redirects server-side), `/oauth/token` (issues RS256
     `id_token` signed with the test keypair), `/.well-known/jwks.json`.
   - Full round trip: `/auth/login` → 302 to stub → callback → 302, cookie set, Redis session
     key + `auth:oauth:*` keys cleaned, user upserted; **second login reuses the same row**.
   - Negatives: wrong/missing `state` → 400 and pending key deleted; replayed callback (same
     code/state twice) → second rejected; ID token wrong iss/aud, expired, alg≠RS256, reused
     nonce → 401, no session created.
   - Redis down → protected routes 401/503, static content unaffected.
9. E2E: oauth-mode backend booted against the stub IdP; simulate redirect, complete a full
   assessment, verify the Postgres row carries the session's username.

### Phase F — docs & hygiene
10. Locale files: **no UI strings are added** (browser-level redirects only) — parity check
    (`python3 scratch/check_locale_parity.py`) must stay green.
11. Docs: add the `OAUTH_*` block to CONTEXT.md's Environment Variables section (marked
    "oauth mode only"); tick the §3.6 and §6 OAuth items in AUTH_INTEGRATION_REQUIREMENTS.md
    once tests pass, with the doc-vs-reference storage divergence noted.

## 4. Verification checklist (all must pass before the final commit)

- [ ] `AUTH_MODE=oauth` full login→callback→session round trip against the stub IdP
- [ ] Second login reuses the same `users` row; `last_login_at` bumped
- [ ] All §3.6 negatives: state (missing/wrong/replay), PKCE, nonce replay, wrong alg, bad iss/aud/exp/nbf → correct status, no session
- [ ] Zetheta `?token=` returns 404 (not silent fallback) in oauth mode
- [ ] register/login stay 404 in oauth mode; guest works in all three modes
- [ ] Boot fails fast with a clear message for each missing `OAUTH_*` var
- [ ] No IdP tokens in any log line or response body
- [ ] zetheta + local modes: existing unit/integration suites still green (19/19, 15/15)
- [ ] `vite build` clean; locale parity green
- [ ] No merge to `staging`, no push, no deploy

## 5. Risks & notes

- **JWKS outage** → verify fails closed (no cached-key fallback beyond TTL); login degrades to
  502/401, sessions unaffected.
- **Replay semantics** — single-use enforced three ways: pending-key delete-on-read, nonce
  `SET NX`, short TTLs. Redis is the single source of truth (matches doc; diverges from the
  reference's cookie storage — document in final report).
- **Migration safety** — additive `IF NOT EXISTS` DDL, same as the live 2026-11 migration;
  zetheta-mode rows untouched; NULLs in `(oidc_issuer, oidc_sub)` don't collide in the unique
  index.
- **Deployment impact: zero unless `AUTH_MODE=oauth` is set.** Production default stays
  `zetheta`; the migration and new code path are inert without oauth env config.
- **Timeouts** — token exchange and JWKS fetch both bounded (10 s); a hung IdP must reject,
  never block (same "fail closed" policy as the existing Redis client).
