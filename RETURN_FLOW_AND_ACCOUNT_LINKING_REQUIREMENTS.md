# Return Flow + Account Linking — Requirements

**Status:** ✅ Implemented in this repo on branch `feat/return-flow-account-linking` (2026-12-06; not merged/deployed — see `IMPLEMENTATION_PLAN_RETURN_FLOW.md` §4). Written 2026-12-06 from a cross-game code review.
**Audience:** this repo's coding agent. Read the whole file, then write an implementation plan
(phases, files, tests) **before** changing code. Record decisions in `IMPLEMENTATION_DECISIONS.md`.
**Scope:** two related changes that must ship together safely:

- **Part A — Return flow:** after a run, send the player back to where they came from
  (Zeckathon contest page or ZeTheta Games page), per the Zeckathon platform's new rule.
- **Part B — Account linking:** one account per email across ZeTheta sign-in and Zeckathon
  launches, without overwriting identities and without breaking score routing.

This file is identical across the five portfolio games in §1–§4 (the shared contract);
**§5 is specific to this repo** (current state, files, gaps). The portfolio-level spec is
`../EVENT_MODE_INTEGRATION_SPEC.md` — do not fork it here; this file adds to it.

> **Developer kit §4 not required:** Zeckathon mentioned an updated developer kit **§4 "When the
> player finishes"**, but it was not received. **Proceed on the information in this file** — the
> Zeckathon notice in §1 covers the required behaviour. Assumptions made without the kit:
> `return_url` hosts are limited to `ZECKATHON_RETURN_ORIGIN` (default `https://www.zeckathon.com`,
> change the env var if Zeckathon uses another host); tokens without `return_url` fall back to
> `https://www.zeckathon.com`. If the kit arrives later and differs, update this file and the code.

---

## 1. Source: Zeckathon platform notice (received 2026-12-06, paraphrased)

Applies to every game played in Zeckathon contests and from ZeTheta.

**Contest play** (player arrived via the Zeckathon launch URL):
- The launch token carries a new claim **`return_url`**, e.g.
  `"return_url": "https://www.zeckathon.com/hackathons/38#round-1"`. Store it on the player's
  session next to `launch_id`.
- When the play ends: **(a)** POST the result to `round-results` first; **(b)** show an end
  screen with the player's score and a **"Back to Zeckathon"** button, shown once
  `round-results` replied **201 or 200**; **(c)** the button opens `return_url` **in the same tab,
  exactly as given** — never build the URL yourself.
- The target page is the contest page at that round's card (team members who played, the
  player's score per game; refreshes every 30 s while the round is open).
- If the POST keeps failing, **still show the button**, tell the player their score will appear
  shortly, and keep retrying from the server (only on network errors and 5xx).
- **No auto-redirect** — the player must see their score first.
- If they **quit before finishing**, the same button takes them back.

**Practice play** (signed in with ZeTheta, not via a launch):
- After POSTing the result to ZeTheta, show a **"Back to ZeTheta"** button that opens
  **`https://zetheta.online/candidate/games`** (their Games page, listing every attempt).

**Telling them apart:** a session that came in through the launch URL has a `launch_id` and a
`return_url`; a ZeTheta sign-in session has neither.

---

## 2. Part A — Return flow requirements (all games)

### A1. Accept and store `return_url`
- Read `return_url` from the verified launch token (optional claim — tokens without it must still
  launch; fall back per A5).
- **Validate before storing** (defence in depth, even though the token is signed): must parse as an
  absolute URL with scheme `https` and host exactly `www.zeckathon.com` (make the allowed origin an
  env var, e.g. `ZECKATHON_RETURN_ORIGIN=https://www.zeckathon.com`). Invalid → store nothing, log
  a warning, use the fallback.
- Store it **server-side on the session's event binding**, next to `launchId`. Never trust a
  `return_url` sent by the browser.

### A2. Event finish tells the client the report outcome
- On event-run completion keep the existing order: **internal write → report to Zeckathon**.
- Make **one immediate report attempt** with a short timeout (≈5 s) before responding, if the game
  doesn't already. Retryable failures stay PENDING for the existing drain/outbox worker (unchanged:
  retry only on network error / 5xx, same body).
- The finish response must include, for event runs:
  `{ eventRun: true, report: "recorded" | "pending" | "failed", returnUrl: "<stored url or fallback>" }`
  (`recorded` = Zeckathon replied 201 or 200 duplicate; `failed` = terminal 4xx — still show the button).
- The binding may be released at finish (some games do this) — so the **finish response** must carry
  `returnUrl`; the end screen must not depend on re-reading the session.
- Optional: a lightweight `GET` status endpoint for the current run so a "pending" screen can flip to
  "recorded" without reloading.

### A3. Event end screen
- Shows the player's score first. **No automatic redirect.**
- **"Back to Zeckathon"** button → `window.location.assign(returnUrl)` (same tab, URL used exactly
  as returned by the server).
- `report = recorded` → normal confirmation. `pending`/`failed` → still show the button, plus
  "Your score will appear on Zeckathon shortly."
- i18n: add the new strings to every locale the game ships.

### A4. Quit before finishing
- In event mode, the game UI shows a **"Leave and go back to Zeckathon"** control during play.
- Leaving must **release the one-live-run lock** for this player/event (today some games keep it until
  the round ends — that locks out a crashed/quitting player even when `attempt_rule` is `best`).
- **Owner decision (D1):** on quit, report an abandoned run to Zeckathon (`completed: false`) or just
  navigate away? Default until decided: navigate away, release the lock, mark the internal run
  ABANDONED, do **not** report.

### A5. Launch error pages
- Token **verified** but launch refused (unknown/closed event, already playing, attempt limit): the
  error page offers "Back to Zeckathon" using the token's validated `return_url`.
- Token **not verified** (bad signature, expired, missing): its claims are untrusted — link to the
  fixed fallback `https://www.zeckathon.com` instead.
- Error pages must be the friendly "Rejoin from the Zeckathon page" state (spec §4.3), never raw
  text/JSON.

### A6. Practice (ZeTheta) end screen
- Normal-mode finish in a **ZeTheta sign-in session** → after the practice result is queued/sent,
  show **"Back to ZeTheta"** → `https://zetheta.online/candidate/games` (same tab; make it an env var,
  e.g. `ZETHETA_GAMES_URL`).
- Guests / local / legacy-handoff sessions: no ZeTheta button.

### A7. Which button? Decide by **session**, not account
- Session has an event binding with `launchId` → contest flow (Zeckathon button).
- Session created by ZeTheta OIDC sign-in → practice flow (ZeTheta button).
- This stays true after Part B merges accounts.
- Expose this to the client via the existing session/me endpoint, e.g.
  `{ origin: "zeckathon" | "zetheta" | "other", returnUrl? }` — never expose `launchId`.

---

## 3. Part B — Account linking requirements (all games)

### B1. Target model
- One account can hold **both** external identities:
  **ZeTheta OIDC** (`iss = https://zetheta.online`, `sub`) and **Zeckathon** (`iss = https://www.zeckathon.com`, `sub` like `zk:123`).
  Store them in **separate slots** (separate columns/fields or an identities table) — never a single
  shared `(oidcIssuer, oidcSub)` pair that one sign-in overwrites for the other.
- Lookup is always by `(iss, sub)` first.

### B2. Linking rule (email)
- If `(iss, sub)` is unknown and the token has an email: find an account with the **same email**
  whose slot for **this** issuer is **empty**, and which already holds the **other** platform's
  identity (ZeTheta ↔ Zeckathon). Fill the empty slot.
- **Never overwrite** a filled slot. **Never throw** on a conflict — create a new account instead.
- **Never link onto** password/local, admin, or legacy-handoff-only accounts (owner decision D2 may
  relax this — default is no). Reason: neither platform guarantees verified email (ZeTheta sends
  `email_verified: false`; Zeckathon sends no `email_verified`), so email linking onto privileged or
  password accounts is an account-takeover path.
- Linking must work in **both orders** (ZeTheta first, or Zeckathon first).
- Respect existing unique-email constraints: a new account created without linking may need the email
  omitted or a placeholder, as the schema requires.

### B3. Score routing must stay exactly as it is
- **Event runs → Zeckathon only**, via the session's `launchId` (account-independent — unchanged).
- **Normal runs → ZeTheta** only when the account has a **ZeTheta** identity, reported with the
  **ZeTheta `sub`** (never the Zeckathon `sub`).
- An event run must never be reported to ZeTheta, and a practice run never to Zeckathon.
- **Owner decision (D3):** a session that arrived from Zeckathon, on a merged account, plays a normal
  run after the event — report it to ZeTheta? Default: **yes** (gate on the account having a ZeTheta
  identity), while the end-screen button still follows the session (A7 → Zeckathon).

### B4. Existing production data
- Before deploying, run **read-only** queries on the production DB to list accounts the old logic
  already touched (Zeckathon identity attached to an existing account by email; ZeTheta identity
  overwritten; duplicate accounts per email). Report the list to the owner. **No data repair without
  explicit owner approval.** Write the migration so existing single-slot data maps into the new slots.

---

## 4. Shared acceptance criteria and process

- [ ] Launch tokens with and without `return_url` both work; an off-origin `return_url` is rejected and the fallback used.
- [ ] Event finish returns `report` + `returnUrl`; end screen shows score then the Zeckathon button; no auto-redirect.
- [ ] Zeckathon outage simulated (5xx/network): button still shown with "appears shortly"; drain later delivers the same body once.
- [ ] Quit mid-run → back to `returnUrl`; live-run lock released; relaunch works (for `best`).
- [ ] Practice finish in a ZeTheta session → ZeTheta button to the Games page; guests see none.
- [ ] Linking: ZeTheta-then-Zeckathon and Zeckathon-then-ZeTheta with the same email → **one** account holding both identities; neither sign-in breaks the other.
- [ ] Linking never attaches to password/admin/legacy accounts; conflicts create a new account, never an error page.
- [ ] Routing: merged account — event run reported only to Zeckathon (launchId), normal run only to ZeTheta (ZeTheta sub).
- [ ] All existing unit/integration/E2E suites green; new tests cover every case above.
- [ ] Read-only production data audit (B4) done and reported before deploy.

**Process rules**
- Work on a branch (suggested `feat/return-flow-account-linking`). No commit to `main`, no push, no
  production deploy, no SSH to the VM, no data change **without explicit owner approval**.
- Suggested phasing: **(1)** linking safety fix (stop overwrites / stop failing launches — no schema change)
  → **(2)** Part A return flow → **(3)** Part B full linking with schema/migration → **(4)** game-specific extras in §5.
- Owner decisions to collect before the relevant phase: **D1** (report on quit), **D2** (link onto
  non-platform accounts — default no), **D3** (normal runs from a Zeckathon session on a merged account).

---
## 5. This repo — Escape Thea (`psychometric-ar-game`: React client in `src/`, Express in `server/`)

> Live in production with event mode (reference implementation). Changes here affect real contests.

### Current state (code-reviewed 2026-12-06)
| Area | Where | Today |
|---|---|---|
| Launch-token verifier | `server/auth/jwtHandoff.js` → `server/auth/oauthVerify.js` `verifyIdToken` | jsonwebtoken, RS256 only, exact iss/aud, ±30 s; nonce `auth:nonce:<jti>` 600 s. Whole payload returned → `return_url` available but unused. |
| Launch route | `server/index.js` ≈ L620–720 (`GET /auth/zeckathon`) | event check → `mapOidcClaimsToUser` → live key `auth:event:live:<event>:<user>` **TTL until `ends_at` (60 s–24 h), released only on completion (≈ L801)** → `event_runs` IN_PROGRESS → session `{username, role, eventId, launchId, attemptRule, enteredAt}`. Failures → `AUTH_LOGOUT_REDIRECT?error=<code>`. |
| Event finish + report | `server/index.js` ≈ L760–830 | event_runs write → `pending_reports` enqueue → `reportOnce(...)` **fire-and-forget** (`.then`) → response does not know the outcome. |
| Practice report to ZeTheta | — | **Not implemented.** Normal runs are never sent to ZeTheta (dev-kit §2 gap). |
| Identity storage / linking | `server/index.js` `findUserByOidc` L251, `attachOidcToUser` L271, `createOidcUser` L285, `mapOidcClaimsToUser` L310; `users` table (`username` PK, `email` non-unique, **single** `oidc_issuer/oidc_sub` + unique index) | `mapOidcClaimsToUser` is shared by ZeTheta OIDC **and** Zeckathon launch. It links by email, and **throws** if the email's account already holds a different OIDC identity → 🔴 **a player who used "Sign in with ZeTheta" cannot launch from Zeckathon with the same email (`auth_failed`), and vice versa.** |
| Frontend | `src/components/ResultsDashboard.jsx` (end screen, not event-aware), `src/components/WelcomeScreen.jsx` (event UI) | No return_url / back buttons. |
| Rate limits | `server/index.js` (no `trust proxy`) | `req.ip` = sidecar container IP → launch limit 120/min, leaderboard 240/min and provisioning 30/min are effectively **global**. |

### Gaps vs this spec
- **Phase 1 (urgent, live bug):** stop `mapOidcClaimsToUser` throwing for Zeckathon launches — give Zeckathon its own lookup path; conflict → new account, never an error.
- **A1:** store validated `return_url` on the session at launch.
- **A2:** await one report attempt (≈5 s timeout) before responding; return `report` + `returnUrl`.
- **A3/A4:** make `ResultsDashboard.jsx` event-aware (score + "Back to Zeckathon"; first check what it shows for event runs today — event data must stay out of the screening report path); leave control in play; **release the live key on leave** (fixes the lockout until `ends_at`).
- **A5:** the error-redirect landing page shows the Zeckathon button.
- **A6:** requires **building ZeTheta practice reporting first** (dev-kit §2: `POST https://zetheta.online/api/v1/games/results`, Bearer = `OAUTH_CLIENT_SECRET`, body `{sub, launchId, score, maxScore, completed, durationSeconds, occurredAt}`, internal record first, drain/retry like the event outbox). Scoring/telemetry rule: the practice score mapping needs an entry in `IMPLEMENTATION_DECISIONS.md` (psychometric instrument — validity rule).
- **B:** add a separate Zeckathon slot (e.g. `zeckathon_issuer/zeckathon_sub` + unique index) via the self-applied additive migration in `initDb`; move existing Zeckathon identities (`oidc_issuer = https://www.zeckathon.com`) into it.
- **B4:** read-only audit of prod `users` (rows whose `oidc_issuer` is Zeckathon but which also have password/company_user_id; duplicate emails) before deploy.

### Related known issues (separate work)
- Set `app.set('trust proxy', …)` correctly for Cloudflare → sidecar so per-IP limits are per player.
- Redis in `docker-compose.yml` has no volume/AOF (sessions + nonce store lost on recreate).
- `main` was 1 commit ahead of origin as of 2026-12-04.
