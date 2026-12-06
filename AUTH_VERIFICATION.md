# Auth Verification Guide — psychometric-ar-game (Escape Theta)

**Purpose:** give an agent everything needed to understand and independently verify how
authentication actually works in this project — against the live site, a local stack, or
the test suites. Read this together with `AUTH_INTEGRATION_REQUIREMENTS.md` (the contract)
and `CONTEXT.md` (deployment facts).

**Last verified end-to-end:** 2026-12-02 — real OAuth login via the Zetheta IdP
(`Harsh_Company` row in the live DB, `oidc_issuer` populated; backend logged
`OAuth login successful for Harsh_Company`).

---

## 1. The mechanism, precisely

### 1.1 Session model (all modes)

- **Cookie:** `auth.sid` (`SESSION_NAME`), value `{sessionId}.{hmacSha256(sessionId, SESSION_SECRET)}`,
  signed with `crypto.createHmac('sha256', …)` — `server/auth/session.js`.
- **Flags:** HTTP-only, SameSite=Lax, `Secure` when `NODE_ENV=production`,
  `Domain` unset (host-only), 30-day sliding expiry (`SESSION_MAX_AGE_MS`).
- **Storage:** Redis (key prefix `auth:session:`), JSON payload
  `{ username, role }`, `PX` TTL **touched on every authenticated request**
  (sliding). In-memory fallback exists for dev without Redis — **disabled in production**
  (boot fails fast without `REDIS_URL`).
- **Middleware:** `requireAuth` → 401 `{ success:false, error:'Authentication required.' }`;
  `optionalAuth` never blocks. Populates `req.authenticatedUser` — `server/auth/middleware.js`.
- **Logout:** deletes the Redis key, clears the cookie, redirects to `AUTH_LOGOUT_REDIRECT`.

### 1.2 The three auth modes (`AUTH_MODE`, default `zetheta`)

| Mode | `/auth/login?token=` (zetheta handoff) | `/auth/login` (no token) | register/login endpoints | guest |
|---|---|---|---|---|
| `zetheta` (production default) | ✅ validates token vs `ZETHETA_API_URL` (`{success:true,data:{id,name,email}}`), upserts by `company_user_id` | redirect `?error=missing_token` | 404 | ✅ |
| `local` (dev) | ✅ also live (deliberate deviation — both paths testable locally) | — | ✅ cookie session (SHA-256 password check) | ✅ |
| `oauth` | **404** (disabled, guarded against silent fallthrough) | ✅ OAuth 2.0 + OIDC redirect (below) | 404 | ✅ |

### 1.3 OAuth mode — Authorization Code + PKCE (full sequence)

1. Browser `GET /auth/login` → server generates `state` (32B), `code_verifier` (32B),
   `code_challenge = base64url(sha256(verifier))`, `nonce` (16B); stores
   `auth:oauth:<state>` = `{codeVerifier, oidcNonce, returnTo}` with 10-min PX (single-use);
   302 to `OAUTH_AUTHORIZATION_URL` with `response_type=code`, `client_id`,
   `redirect_uri`, `scope=openid profile email`, `state`, PKCE params, `nonce`.
   — `server/auth/oauth.js`
2. IdP authenticates the user, redirects to `OAUTH_REDIRECT_URI`
   (= `https://escaperoom.zetheta.me/auth/callback`) with `?code=&state=`.
3. `GET /auth/callback`:
   - IdP `error` param → redirect `AUTH_LOGOUT_REDIRECT?error=<desc>`.
   - Missing `code`/`state` → 400.
   - `GETDEL auth:oauth:<state>` — absent → 400 (CSRF/stale); mismatch → 400. Single-use by construction.
   - Token exchange: POST `OAUTH_TOKEN_URL`, form body (`client_secret` server-side only,
     10 s timeout, `id_token` required) → failure 502.
   - ID token verification (`server/auth/oauthVerify.js`): decode header (no verify) →
     **RS256-only allow-list** → JWKS from `OAUTH_JWKS_URL` (per-kid cache, 10 min, one
     refetch on unknown kid for rotation) → `jwt.verify(algorithms:['RS256'], issuer,
     audience, clockTolerance 30)` → required `sub` + `exp`. Failure → 401.
   - `nonce` must equal the pending nonce, then replay guard:
     `SET auth:oauth:nonce:<nonce> 1 NX EX 600` must win → else 401.
   - User mapping (`server/auth/identities.js`, since 2026-12-06): find by `(oidc_issuer,
     oidc_sub)` — the ZeTheta slot — → bump `last_login_at`; else link-on-email ONLY onto the
     single student account with that email whose ZeTheta slot is empty and which already holds
     a Zeckathon identity (never password/legacy/non-student rows, never on ambiguity); else
     create (username = `name` → email prefix → `user-<sub>`, suffixed fallback on conflict).
     Never throws on an identity conflict. Session gets `origin: 'zetheta'`.
   - `sessionService.createSession` → cookie → 302 to `AUTH_LOGIN_REDIRECT` (or sanitized
     `returnTo` — relative paths only).
4. **Invariants:** IdP `id_token`/`access_token` never logged, never sent to the browser.
   JWKS/token fetch failures fail closed (bounded timeouts). Frontend: the React app never
   renders a password form in `zetheta`/`oauth`; the **"Login with Zetheta"** button
   (`welcome.form.loginWithZetheta`) renders only when `GET /api/status` reports
   `auth_mode === 'oauth'` and no session exists; clicking navigates to `/auth/login`.

### 1.4 What auth protects

- `POST /api/assessments` — `requireAuth`; **403 if payload `username` ≠ session username**
  (same error text as the old bearer era). Body `synthetic` flag is server-normalized.
- Everything else (static, locales, `/api/status`, `/auth/status`) is public by design.

---

## 2. Code map

| File | Responsibility |
|---|---|
| `server/auth/session.js` | cookie sign/verify, InMemory + Redis stores, `SessionService` (create/destroy/get/touch) |
| `server/auth/middleware.js` | `requireAuth`, `optionalAuth` |
| `server/auth/zetheta.js` | zetheta token-handoff strategy (`handleLogin`) |
| `server/auth/oauth.js` | oauth strategy (`handleLogin`, `handleCallback`) — §1.3 |
| `server/auth/oauthVerify.js` | RS256-only JWKS verifier + cache |
| `server/auth/routes.js` | `/auth` router: login, callback (oauth only), logout, me, status |
| `server/index.js` | env config + boot checks, mode wiring, user repository (local/zetheta/OIDC), migration, assessments endpoint |
| `src/components/WelcomeScreen.jsx` | session restore (`/auth/me`), oauth button, guest form, local-mode login/register |
| `src/firebase.js` | all API fetches `credentials: 'include'` |
| `public/locales/{en,es,hi,gu}/translation.json` | `welcome.form.loginWithZetheta` etc. (key parity enforced) |

---

## 3. Verification procedures

### 3.1 Live site, read-only (no credentials needed)

```bash
BASE=https://escaperoom.zetheta.me
curl -s $BASE/api/status            # expect JSON: auth_mode=<current>, database_connected:true
curl -s $BASE/auth/status           # expect {"authenticated":false} (or true with cookie)
curl -s -o /dev/null -w '%{http_code}' $BASE/auth/me          # expect 401 without cookie
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/auth/login?token=fake"
#   zetheta mode → 302 to /login?error=invalid_token
#   oauth mode   → 404 (handoff disabled)
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' $BASE/auth/login
#   oauth mode → 302 to the IdP authorize URL with response_type=code&code_challenge_method=S256
```

On the VM (`ssh pranav@escaperoom.asia-south1-c.promptwars-497703`):

```bash
docker ps --format '{{.Names}}\t{{.Status}}' | grep psychometric   # 4 containers, backend+redis+postgres healthy
docker logs psychometric-ar-game-backend 2>&1 | grep -E 'listening|Redis|schema|OAuth|Zetheta'
docker exec psychometric-ar-game-postgres psql -U psyuser -d psychometric -tAc \
  "SELECT username, oidc_issuer, company_user_id, role, last_login_at FROM users ORDER BY last_login_at DESC NULLS LAST LIMIT 5"
```

### 3.2 Verify a real OAuth login (live)

1. Browser: open `$BASE`, confirm the **"Login with Zetheta"** button is present
   (absent ⇒ frontend not seeing `auth_mode:oauth` — check `/api/status` and bundle).
2. Click it → IdP login page → authenticate → redirected back, land on the game with the
   **"Signed in as …"** banner.
3. Evidence to collect on the VM right after:
   - `docker logs psychometric-ar-game-backend --since 10m | grep 'OAuth login successful'`
   - Redis: `docker exec psychometric-ar-game-redis redis-cli --scan --pattern 'auth:session:*'`
     (key exists) and `... --pattern 'auth:oauth:*'` (pending key **gone** — single-use;
     only `auth:oauth:nonce:*` entries may remain).
   - DB: the row for the user with `oidc_issuer` set and fresh `last_login_at` (§3.1 query).
   - Second login with the same account must reuse the same row (`COUNT(*)` unchanged, `last_login_at` bumped).
4. In the browser: play/save works; `POST /api/assessments` succeeds with the cookie and
   the DB row carries the session username.

### 3.3 Guest flow (any mode)

```bash
curl -s -c /tmp/cj -X POST -H 'content-type: application/json' \
  -d '{"username":"Verify Guest"}' $BASE/api/auth/guest      # 200, Set-Cookie auth.sid
curl -s -b /tmp/cj $BASE/auth/me                              # 200 {"user":{"username":"Verify Guest","role":"guest"}}
curl -s -b /tmp/cj -X POST -H 'content-type: application/json' \
  -d '{"username":"Verify Guest","totalTime":60,"telemetry":{},"psychometrics":{}}' \
  $BASE/api/assessments                                       # 201 in zetheta/oauth modes
```

### 3.4 Local reproduction (no VM)

```bash
docker compose -f docker-compose.local.yml up -d   # API on :5001 (AUTH_MODE=local by default)
VITE_AUTH_MODE=local npx vite --port 5178          # UI with username/password form
```
- zetheta handoff offline: `node scratch/zetheta_stub.mjs` (port 5600), point the backend's
  `ZETHETA_API_URL` at `http://host.docker.internal:5600/user`, token `good-token` validates.
- Local OAuth E2E **without a browser or real IdP**: `node scratch/test_oauth_integration.mjs`
  (§3.5) — this is the stubbed-IdP equivalent of §3.2.

### 3.5 Test suites (the authoritative verification)

| Suite | Covers | Prerequisites | Expected |
|---|---|---|---|
| `node scratch/test_oauth_unit.mjs` | RS256-only verifier: alg/iss/aud/exp/nbf/sub/exp tamper, JWKS cache + kid rollover | none (local keypair + JWKS) | 12/12 |
| `node scratch/test_oauth_integration.mjs` | Full §1.3 flow vs stubbed IdP: round trip, row reuse, state/PKCE/nonce negatives incl. genuinely-exercised SET NX replay guard, `?token=` 404, register/login 404, guest, E2E assessment attribution, Redis-down fail-closed | `docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine` and a psytest postgres on 5435 (see file header) | 19/19 |
| `node scratch/test_auth_unit.mjs` | cookie sign/verify, zetheta strategy (mocked API), local mode | none | 19/19 |
| `node scratch/test_auth_integration.mjs` | zetheta + local modes: cookie lifecycle, sliding TTL (`PTTL`), forged cookie, logout, fail-closed | same test containers, stub port 5630 | 15/15 |
| `python3 scratch/check_locale_parity.py` | locale key parity en/es/hi/gu | none | `PARITY OK` |
| `npm run build` | frontend builds clean | none | ✓ built |

Always run the two regression suites after touching `server/auth/*` or `server/index.js`.

### 3.6 Negative checks (quick, live or local)

| Check | Command shape | Expected |
|---|---|---|
| No cookie | `POST /api/assessments` without cookie | 401 |
| Forged cookie | same, `cookie: auth.sid=forged.value` | 401 (`Invalid session cookie signature detected` in backend log) |
| Username mismatch | valid guest cookie, payload `username` different | 403 `Token username does not match payload username.` |
| Unknown oauth state | `GET /auth/callback?code=x&state=forged` (oauth mode) | 400, log `no pending OAuth state found` |
| Replayed oauth callback | repeat an exact successful callback URL | 400 (pending key single-use) |
| zetheta bad token | `/auth/login?token=fake` (zetheta mode) | 302 → `/login?error=invalid_token` |

---

## 4. Failure signatures (backend log → diagnosis)

| Log line | Meaning |
|---|---|
| `Fatal: missing required production environment variables: …` | Boot check — each named var missing/short; fix env (on the VM: `~/psychometric-ar-game/.env` + compose passthroughs) |
| `OAuth login successful for <user>` | Happy path — session created, user mapped |
| `OAuth: ID token verification failed: Rejected token with algorithm "HS256"` | IdP not signing RS256 (contract violation) |
| `OAuth: ID token verification failed: jwt issuer/audience invalid` | `OAUTH_ISSUER`/`OAUTH_AUDIENCE` mismatch with IdP metadata |
| `OAuth: no signing key found in JWKS for kid "…"` | Key rotation beyond one refetch, or wrong `OAUTH_JWKS_URL` |
| `OAuth: OIDC nonce mismatch` / `reused OIDC nonce` | Replay attempt or stale pending state |
| `OAuth: token exchange failed: Token endpoint returned …` | Bad `OAUTH_TOKEN_URL`/client credentials, or IdP down |
| `Zetheta: token validation failed. code=…` | Real Zetheta API reachable, rejected the token (correct fail path) |
| `Invalid session cookie signature detected` | Forged/tampered cookie — correctly rejected |
| `❌ Redis error` bursts + 503s | Redis unreachable — fail closed, sessions unavailable (by design) |

---

## 5. Environment variables (see CONTEXT.md for full list)

Boot fail-fast (production): `SESSION_SECRET` (≥32), `ZETHETA_API_URL`, `REDIS_URL`, and
(when `AUTH_MODE=oauth`) all 8 `OAUTH_*` vars. OAuth additionally requires `REDIS_URL` in
every environment. `MOCK_MODE=true` is dev-only; never set in production.

## 6. Current live state (2026-12-04)

- `AUTH_MODE=oauth` on the VM, IdP `https://zetheta.online` (moved 2026-12-04 from the retired
  `https://34.100.229.153.sslip.io`, whose cert lapsed; client id/secret/redirect unchanged), RS256, PKCE S256,
  `client_secret_post` — contract verified against the IdP discovery document.
- Platform-token entry (`/auth/login?token=…`) is **off** in oauth mode; restore by setting
  `AUTH_MODE=zetheta` in the VM `.env` + `docker compose up -d`.
- Live verified: §3.1 checks green; real login produced `Harsh_Company`
  (`oidc_issuer=https://34.100.229.153.sslip.io`, `role=student`) on 2026-12-02. Rows created under
  the old issuer do not auto-relink to the new one (lookup is by `(iss, sub)`; the old
  `attachOidcToUser` refused a different identity — replaced 2026-12-06 by `identities.js`);
  the one such row (`Harsh_Company`, sub `a90ed170-…`) was repointed to `https://zetheta.online` by
  hand on 2026-12-04 (assumes the IdP kept the same `sub` across the domain move).
- 2026-12-04: `/auth/login` → 302 `https://zetheta.online/oauth/authorize?…` (PKCE S256), IdP accepts
  client + redirect (forwards to its `/login`).
