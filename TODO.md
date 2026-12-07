# i18n Refactor TODO — psychometric-ar-game

## Goal
Prepare the psychometric-ar-game frontend for future localization by extracting hardcoded UI and narrative strings into an i18n dictionary. There is no AI-generated content in this game; all user-facing text should be localizable.

## Constraints
- ✅ Do **not** change the visual UI or user experience.
- ✅ Do **not** add a language toggle button in this initial refactor.
- ✅ All user-facing labels, headings, instructions, narrative dialogue, hints, and result text must be moved to locale files.
- ✅ Puzzle logic and visual behavior must remain unchanged.

## Suggested i18n stack
- `react-i18next` for the Vite React SPA.

## Branching & commit process
1. Create a new branch named `staging` from the current default branch.
2. Make an initial commit on `staging` with the current codebase state.
3. Perform the refactor entirely on the `staging` branch.
4. Commit incrementally as components are converted.

## Refactor steps
1. Install `react-i18next`, `i18next`, and `i18next-http-backend`.
2. Create `public/locales/en/translation.json`.
3. Create `src/i18n.ts` and import it in `src/main.jsx`.
4. Extract strings from:
   - `src/components/WelcomeScreen.jsx`
   - `src/components/PuzzleHUD.jsx`
   - `src/components/GameScene2D.jsx`
   - `src/components/ResultsDashboard.jsx`
   - `src/App.jsx`
5. Replace hardcoded strings with `const { t } = useTranslation()` and `t('key')`.
6. Be careful with narrative text tied to game logic (e.g., NPC dialogues in phase 3); move text to JSON but keep the logic intact.
7. Do not add a language switcher UI yet.
8. Run the app and verify every puzzle phase renders identically to before.

## Validation
- Visual regression: compare welcome screen and all 5 puzzle phases before/after.
- No console errors.
- `public/locales/en/translation.json` contains all extracted strings.
- No hardcoded user-facing strings remain in components.

## Notes
- See `../TRANSLATOR_TOOL_PRD.md` for the shared translation tool that will produce `hi.json`, `es.json`, etc. from `en.json`.


---

## Return flow + account linking — review follow-ups (2026-12-07)

Source: read-only cross-game code review of the merged/deployed return-flow + account-linking work
(spec: `RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md`). Plan each fix first; record decisions in
`IMPLEMENTATION_DECISIONS.md`; no push/deploy/data change without explicit owner approval.

**Fixes**
- [ ] **Leave bypasses `attempt_rule: first`** (`server/index.js` `POST /api/events/leave`): Leave always releases `auth:event:live:*` and reports nothing (D1), so a player can abandon a bad run and relaunch for a fresh one. Either keep the lock for `first` rounds or report abandoned runs (`completed:false`) for `first`.
- [ ] **Client event/normal routing depends on one `/auth/me` fetch** (`src/App.jsx` ≈ L295/L343): if it fails, an event run goes down the normal client path (localStorage, Firestore fallback, screening `ResultsDashboard`). Server routing is correct; fix the client.
- [ ] **End screen says "appears shortly" when nothing was stored:** if our own save fails, `saveEventRun` returns `failed` but no run/outbox row exists. Show a real error + retry instead.
- [ ] **One failed DDL breaks all logins:** `PRACTICE_REPORTS_DDL` runs before `migrateIdentitySlots` in the same try in `initDb` (≈ L368) and errors are swallowed → no `zeckathon_*` columns → every sign-in/launch fails. Separate the steps and fail boot loudly.
- [ ] **Retry classes:** `server/events/report.js` retries 403/409/422/429 — spec says retry only network/5xx.
- [ ] **Drain row locks are no-ops:** `FOR UPDATE SKIP LOCKED` used outside a transaction (event + practice drains) → duplicates if >1 replica. `report_attempts` counter is overwritten by the drain.
- [ ] **Launch error page:** Back button renders only after `/api/status` loads — add a fixed fallback link if it fails.
- [ ] **No DB-free unit tests** for `server/events/returnUrl.js` and `server/auth/identities.js`; run `scratch/test_return_flow_linking.mjs` in CI.

**Decisions open**
- [ ] **D4:** event end screen shows no score number (systems restored + time only) — confirm; Zeckathon asked for the score to be shown.
- [ ] **D5 (blocking):** practice score mapping for ZeTheta reporting not ratified → `ZETHETA_PRACTICE_REPORTING` stays off; "Back to ZeTheta" currently shows even though nothing is sent.

**Owner to confirm (portfolio-wide)**
- [ ] **Email-linking takeover is accepted?** Neither platform verifies email, so a Zeckathon (or ZeTheta) account carrying someone else's email is linked onto their game account and gets their session; under D3 its normal runs are then reported to ZeTheta under the victim's `sub`. Works in both directions. Confirm, or restrict linking.
- [ ] **D1–D3 were taken as defaults** (agent cited "complete all phases") and differ across games — confirm this game's choices (see `IMPLEMENTATION_DECISIONS.md`).
- [ ] **End-to-end run not done:** a real Zeckathon contest launch with `return_url` + a real "Sign in with ZeTheta" practice run.

---
## Domain move to zetheta.online (2026-12-08)
Source: `../games-hub/DOMAIN_MIGRATION.md`. Game moves to **escaperoom.zetheta.online** on the shared `games-hub` VM. Plan first, no deploy without owner approval.
- [ ] `server/index.js:74` default `PUBLIC_BASE_URL` → new host (hub env sets it anyway)
- [ ] Hub env: `PUBLIC_BASE_URL`, `OAUTH_REDIRECT_URI` → new host
- [ ] `app.set('trust proxy', 1)` + sidecar `X-Forwarded-For`/`X-Real-IP` = `$http_cf_connecting_ip` (games-hub/PLAN.md §4)
