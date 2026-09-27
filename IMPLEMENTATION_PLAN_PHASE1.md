# Implementation Plan — Phase 1+2 (Escape Theta integrity + 3-construct scoring rebuild)

> **How to use this file:** hand it to the coding agent as its goal, together with
> `IMPLEMENTATION_DECISIONS.md` (read both first). The decisions in
> `IMPLEMENTATION_DECISIONS.md` are final — do not re-litigate them. Where this plan
> supplies a concrete mechanism the brief left open, the mechanism IS the decision
> (see "Baked-in decisions" below). Line numbers were accurate on 2026-09-28; symbols
> are the source of truth — if a line number and the code disagree, trust the code and
> note the drift in your final report.

---

## Baked-in decisions — ALL CONFIRMED by the owner on 2026-09-28. Final; do not change without an explicit instruction.

| # | Decision | Default baked into this plan |
|---|----------|------------------------------|
| D1 | P2 has only 5 authored patterns (`patternShapeData`, PuzzleHUD.jsx:7-93). 15 trials need 10 more. | The implementing agent authors 10 new patterns (ids 6–15) in the same visual style (5-shape sequence, 4 options, one defensible correct answer) plus their title/description/explanation/option-label translations in all 4 locales. English copy is authoritative; es/hi/gu are agent translations flagged for human review in the final report. |
| D2 | P5 retry semantics with scoring. Current code allows infinite same-trial retries. | **One guess per trial.** A wrong guess scores 0 for that trial and the run advances to the next trial (no same-trial retry). `retry_trial` action is deleted. |
| D3 | `/api/assessments` auth mechanism (no token system exists today). | Login/register issue an HMAC-signed bearer token (`username.expiry.hmac-sha256`, 12 h expiry, key = `AUTH_SECRET` env var). Client keeps it in `sessionStorage` and sends `Authorization: Bearer`. **Guest mode stays**; guests receive the same kind of token from a new `POST /api/auth/guest` endpoint (no password, username = supplied full name), so the save pipeline is uniform. |
| D4 | Brief's P4 formula `Pairs/(TotalFlips − MinFlips)` divides by zero at 12 flips and explodes toward infinity just above it. | Use `memoryEfficiency = min(1, 12 / totalFlips)` (perfect game = 1.0). `pairsMatched` is still captured/persisted for future analysis. Flagged in the final report as a deviation-with-cause. |
| D5 | Incomplete-session report display. | If any scored module (P2/P4/P5) is incomplete, the report shows an "INCOMPLETE" status and **no module scores at all**; it lists which scored modules are missing. No partial scores anywhere. |
| D6 | Test hooks. `scratch/verify_puzzles.js` does **not** use autosolve/bypass/puzzle= (verified). | Hooks are **removed entirely**, not env-gated. No synthetic-session flag is therefore needed server-side, but the server still persists a `synthetic` boolean if a client ever sends one (default false), so the column-level support exists if hooks are ever reintroduced. |
| D7 | Score display format. Raw scores are 0–1 proportions. | Reported as whole-number percentages (e.g., `73%`). This is a unit change only — no clamping, no norming. |

---

## Hard rules (violations = failed task)

1. Do NOT change puzzle gameplay/feel except: P2 trial count 5→15, P5 1→10 trials with one-guess-per-trial, removal of cheat hooks, P5 shuffle speed/count randomization per trial.
2. Do NOT reintroduce any number claiming cohort standing, grades, or personality traits.
3. Do NOT start anything under "Explicitly DEFERRED" in the brief (no P1 score, no P3 rebuild, no norming, no IRT).
4. UI copy lives in `public/locales/{en,hi,es,gu}/translation.json` — **always edit all four together**; key sets and array lengths must stay identical across locales (parity check script provided in Task 10).
5. Work on a new branch `phase1-scoring-rebuild`. Commit in small logical commits per task.
6. If code contradicts this plan or the brief, STOP that sub-task and report the contradiction — do not silently pick a side.

---

## Phase 0 — Preflight

1. `git checkout staging && git pull` (branch: `staging`; remote is SSH `git@github.com:kspranav-az/psychometric-ar-game.git`).
2. `git checkout -b phase1-scoring-rebuild`.
3. Baseline check: `npm install` (if needed), `npm run build` must succeed before any edit. Record the result.
4. Read `IMPLEMENTATION_DECISIONS.md`, `CONTEXT.md`, and this plan fully before touching code.

---

## Task 1 — Remove all cheat/test URL hooks

Goal: no production build can contain autosolve/bypass/puzzle= hooks; zero references remain.

1. **`src/App.jsx`**
   - `useState` initializer for `screen` (line ~222-225): remove the `bypass` param read; initialize to `'welcome'`.
   - `useState` initializer for `username` (line ~226-229): remove the `bypass` read; initialize to `''`.
   - `useState` initializer for `activePuzzle` (line ~231-235): remove the `puzzle` param read; initialize to `PUZZLE_SEQUENCE[0]` (value 2) directly.
   - `useState` initializer for `telemetry` (line ~236-242): remove the `bypass` branch; initialize to `null`.
   - Delete the entire autosolve `useEffect` (lines ~341-389, the block starting `// Autosolve testing hook`).
2. **`src/components/WelcomeScreen.jsx`** — delete the `useEffect` at lines ~21-26 that calls `onStart` when `autosolve=true`.
3. **`src/components/PuzzleHUD.jsx`**
   - Delete `handleSkipPuzzle` entirely (lines ~932-989).
   - Delete the commented-out Skip button JSX block (lines ~2098-2106).
   - In `handleP5Action`, delete the `retry_trial` branch (lines ~1079-1086) — see Task 5 for the replacement flow.
4. **Locale cleanup** — delete the now-orphaned key block `hud.skip` (`button`, `confirm`) from all 4 locale files.
5. **Sweep**: `grep -rn "autosolve\|bypass" src/` and `grep -rn "puzzle=" src/` must return nothing. `scratch/` scripts are allowed to keep any references, but verify none exist.

**Check:** `npm run build` succeeds; the grep sweeps are empty; starting the dev server shows the welcome screen with no query params.

---

## Task 2 — Server: auth on `/api/assessments`, kill mock auto-accept

Goal: only authenticated clients post assessments; mock behaviors exist only when explicitly enabled for dev.

1. **`server/index.js`**
   - Add near the top after `hashPassword`:
     ```js
     const AUTH_SECRET = process.env.AUTH_SECRET || 'dev-only-insecure-secret';
     if (!process.env.AUTH_SECRET) {
       console.warn('⚠️ AUTH_SECRET not set; using insecure development secret. Set AUTH_SECRET in production.');
     }
     const MOCK_MODE = process.env.MOCK_MODE === 'true'; // explicit dev-only flag

     function signToken(username) {
       const expiry = Date.now() + 12 * 60 * 60 * 1000; // 12 h
       const payload = `${username}.${expiry}`;
       const hmac = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('hex');
       return `${payload}.${hmac}`;
     }

     function verifyToken(token) {
       if (!token) return null;
       const parts = token.split('.');
       if (parts.length !== 3) return null;
       const [username, expiry, hmac] = parts;
       const payload = `${username}.${expiry}`;
       const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('hex');
       if (hmac !== expected) return null;
       if (Date.now() > Number(expiry)) return null;
       return username;
     }

     function requireAuth(req, res, next) {
       const header = req.headers.authorization || '';
       const token = header.startsWith('Bearer ') ? header.slice(7) : null;
       const username = verifyToken(token);
       if (!username) return res.status(401).json({ success: false, error: 'Authentication required.' });
       req.authenticatedUser = username;
       next();
     }
     ```
   - Apply `requireAuth` to `POST /api/assessments`. Inside the handler, after destructuring, add:
     ```js
     if (req.authenticatedUser !== username) {
       return res.status(403).json({ success: false, error: 'Token username does not match payload username.' });
     }
     ```
   - In `initDb`: remove `top_career VARCHAR(255) NOT NULL` and `careers JSONB NOT NULL` from the `CREATE TABLE assessments` statement (see Task 9).
   - In the assessments INSERT: drop `top_career`/`careers` columns and their parameters. Before the insert, normalize the flag: `telemetry.synthetic = req.body.synthetic === true;` (server-side control of the flag).
   - Login handler: on success (Postgres path and mock path) return `token: signToken(username)` in the JSON response.
   - Register handler: same — return `token: signToken(username)`.
   - **Delete the mock auto-accept** (lines ~191-199): the `else { mockUsers.set(username, hashedPassword); }` branch must go. When `pool` is null and `MOCK_MODE` is false, unknown-user login returns 401 `Incorrect username or password.` Keep mock login (verify against `mockUsers` map, no auto-create) only under `MOCK_MODE === true`.
   - When `pool` is null and `MOCK_MODE` is false: `POST /api/assessments` must **fail closed** with 503 `{ success: false, error: 'Storage unavailable.' }` instead of the current mock acknowledgment. Keep the mock acknowledgment only under `MOCK_MODE === true`.
   - Add a new endpoint:
     ```js
     app.post('/api/auth/guest', (req, res) => {
       const { username } = req.body;
       if (!username || !String(username).trim()) {
         return res.status(400).json({ success: false, error: 'A display name is required.' });
       }
       const name = String(username).trim().slice(0, 255);
       console.log(`👤 Guest session started for: ${name}`);
       return res.status(200).json({ success: true, token: signToken(name), mode: pool ? 'postgres' : 'mock_postgres' });
     });
     ```
   - Update the `/api/status` endpoint listing to include `guest: 'POST /api/auth/guest'`.
2. **Client auth wiring**
   - `src/components/WelcomeScreen.jsx`: in `handleSubmit`, guest branch (line ~155-158) must first `POST /api/auth/guest` with `{ username }`, store `data.token` via `sessionStorage.setItem('escape_theta_token', data.token)`, then `onStart`. Login/register paths: after a successful response, store `data.token` the same way. If the server response has no token, show the existing error UI path (treat as failed login).
   - `src/firebase.js`: in the `fetch('/api/assessments', ...)` call add header `Authorization: \`Bearer ${sessionStorage.getItem('escape_theta_token') || ''}\``.
3. **Dev env**: add `MOCK_MODE=true` and `AUTH_SECRET=local-dev-secret` to any local dev `.env`/`docker-compose.local.yml` workflow (do not commit real secrets; document both vars in the final report). Do NOT add `MOCK_MODE` to `docker-compose.yml` (production).

**Check (local, with server running on :5000):**
- `curl -X POST localhost:5000/api/assessments -H 'Content-Type: application/json' -d '{}'` → 401.
- Login via `/api/auth/login` with a registered user → response contains `token`; replay the assessments POST with `Authorization: Bearer <token>` and matching username → 201 (or 503 if no DB in pure-mock env **without** MOCK_MODE — verify both).
- Token with wrong username in payload → 403. Garbage token → 401.
- With `MOCK_MODE=true`: unknown login → 401 (no auto-register); previously mock-registered user can still log in.
- Guest flow from the welcome screen saves an assessment end-to-end.

---

## Task 3 — Rewrite `src/utils/scoring.js` (3 constructs, no clamp, no traits)

Replace the entire file content with the contract below. Export name stays `calculatePsychometrics` (App.jsx imports it).

```js
/**
 * Escape Theta scoring — 3 constructs only.
 * All scores are raw proportions in [0, 1]; null = module not completed / not scoreable.
 * No clamping, no letter grades, no traits, no sub-metrics.
 */

const MIN_VALID_LATENCY_MS = 300; // anticipatory responses are discarded

export const calculatePsychometrics = (telemetry) => {
  const p = telemetry?.puzzles || {};
  const result = {
    complete: false,
    fluidReasoning: null,
    visualSpatialMemory: null,
    sustainedAttention: null
  };

  // --- P2 Pattern Core → Fluid Reasoning (Gf) ---
  const p2 = p.puzzle2 || {};
  if (p2.completed && !p2.skipped && Array.isArray(p2.trialResults) && p2.trialResults.length > 0) {
    const valid = p2.trialResults.filter(tr => (tr.responseTime || 0) >= MIN_VALID_LATENCY_MS);
    if (valid.length > 0) {
      result.fluidReasoning = valid.filter(tr => tr.correct).length / valid.length;
    }
  }

  // --- P4 Memory Vault → Visual-Spatial Working Memory efficiency ---
  const p4 = p.puzzle4 || {};
  const MIN_FLIPS = 12; // 6 pairs × 2 flips
  if (p4.completed && !p4.skipped && typeof p4.totalMoves === 'number' && p4.totalMoves > 0) {
    result.visualSpatialMemory = Math.min(1, MIN_FLIPS / p4.totalMoves);
  }

  // --- P5 Signal Tracker → Sustained Attention ---
  const p5 = p.puzzle5 || {};
  if (p5.completed && !p5.skipped && Array.isArray(p5.trialResults) && p5.trialResults.length > 0) {
    result.sustainedAttention = p5.trialResults.filter(tr => tr.success).length / p5.trialResults.length;
  }

  result.complete = result.fluidReasoning !== null
                 && result.visualSpatialMemory !== null
                 && result.sustainedAttention !== null;

  return result;
};
```

**Notes:**
- P1 and P3 contribute **nothing**. Do not invent scores for them.
- The 15–99 clamp, all five traits, and all five sub-metrics are gone. Old DB rows containing them are historical data — leave them.
- P4 timeout → `failed` state → free retry (existing behavior) is unchanged; the module only counts when `completed: true`.

**Check:** write a scratch node script (e.g. `scratch/test_scoring.mjs`, may be committed) with fixture payloads covering: perfect run, all-wrong run, mixed, missing module (incomplete), all P2 responses <300 ms (fluidReasoning null → complete false), P4 with totalMoves 12 (score 1) and 24 (score 0.5). Assert expected values; run it with `node scratch/test_scoring.mjs`.

---

## Task 4 — P2 (Pattern Core): 15 trials

1. **`src/App.jsx`** `initializePuzzleState`: `p2TotalTrials: 5` → `15`; add `p2TrialResults: []` to the P2 block.
2. **`src/components/PuzzleHUD.jsx`**
   - Near `patternShapeData` add `const P2_TOTAL_TRIALS = 15;` (module scope).
   - `handleP2HUDAction` 'start' branch: `p2TotalTrials: 5` → `P2_TOTAL_TRIALS`; also reset `p2TrialResults: []`.
   - 'submit' branch: build `const trialRecord = { correct, responseTime };` inside the `setTimeout` before state update; push it into `p2TrialResults` in BOTH the advance and finish state updates. Change the advance guard `if (prev.p2CurrentTrialIndex < 4)` → `if (prev.p2CurrentTrialIndex < P2_TOTAL_TRIALS - 1)`.
   - 'complete' branch payload: `totalTrials: 5` → `totalTrials: P2_TOTAL_TRIALS`, and add `trialResults: puzzleState.p2TrialResults`. (Also keep existing fields: correctAnswers, incorrectAnswers, averageResponseTime, maxStreak.)
   - Hardcoded trial-count UI: line ~702 (`total: 5` in logs), line ~1589 (`patternProgress ... total: 5`), line ~2230 (`hud.progress.p2 ... total: 5`) — all become `puzzleState.p2TotalTrials`.
   - **Author 10 new patterns**: extend `patternShapeData` with ids 6–15. Rules for each: 5-element `sequence` (last element `shape: "question"`), 4 options (ids A–D), exactly one defensible `correctOption`; vary the rule type across the set (color cycle, shape progression, size/scale progression, rotation progression, height offset progression, spin speed, and 2–3 two-attribute combinations). Wrong options must each break the rule in exactly one attribute (same shape wrong color, same color wrong shape, etc. — mirror the style of ids 1–5).
   - Extend `hud.patterns` in **all 4 locales** to 15 entries, matching the array shape of entries 1–5 (`title`, `description`, `explanation`, `sequence` [5 strings], `options` [4 × {label, desc}]). Entry `i` corresponds to `patternShapeData[i]`. English first, then es/hi/gu translations.
3. **`src/components/GameScene2D.jsx`** — grep for any P2/trial-count references; update if present (P2 logic lives in PuzzleHUD; verify).

**Check:** parity script (Task 10) passes; `hud.patterns` has 15 entries in all locales; a full P2 run plays exactly 15 trials and the completion payload contains `trialResults` with 15 records.

---

## Task 5 — P5 (Signal Tracker): 10 trials, one guess per trial

1. **`src/App.jsx`** `initializePuzzleState`: `p5TotalTrials: 1` → `10`; add `p5TrialResults: []`.
2. **`src/components/PuzzleHUD.jsx`**
   - Reset effect (line ~1089-1105): `p5TotalTrials: 1` → `10`; add `p5TrialResults: []`.
   - `handleP5Action('confirm_selections')` success branch (lines ~1053-1068): after computing `isCorrect`, append the trial record:
     - success: `p5TrialResults: [...prev.p5TrialResults, { trial: prev.p5TrialIndex, success: true }]`
     - failure: `p5TrialResults: [...prev.p5TrialResults, { trial: prev.p5TrialIndex, success: false }]`
     Remove the unused `isCompleted` computation.
   - Delete the `retry_trial` branch.
   - Success-state UI (lines ~1826-1846): the single "finish" button becomes conditional:
     - if `p5TrialIndex >= p5TotalTrials` → existing finish button, payload:
       ```js
       {
         accuracy: puzzleState.p5TrialResults.filter(r => r.success).length / puzzleState.p5TrialResults.length,
         successes: puzzleState.p5Successes,
         totalErrors: puzzleState.p5TotalErrors,
         trialResults: puzzleState.p5TrialResults,
         completed: true
       }
       ```
     - else → "NEXT TRIAL" button (`new key hud.controls.phase5.nextTrialButton`) that sets: `p5State: 'briefing'`, `p5TrialIndex + 1`, `p5Cones: generateP5Cones()`, `p5SelectedCones: []`, `p5IncorrectAttempts: 0`.
   - Failure-state UI (lines ~1848-1861): replace the "TRY AGAIN" button with the same "NEXT TRIAL" button (no confetti, existing failure message stays). The failed trial is already recorded in `p5TrialResults` at guess time.
   - Progress label line ~2230 area: `hud.progress.p5` value `"Successes: {{count}} / 1"` → `"Successes: {{count}} / {{total}}"` in all 4 locales; pass `total: puzzleState.p5TotalTrials` at the call site.
3. **`src/components/GameScene2D.jsx`** — Shuffle Sequence Coordinator (lines ~527-651):
   - When entering 'lowering'→'shuffling' (the 1000 ms timeout branch), generate a per-trial config and store it in puzzleState: `p5TrialConfig: { swaps: <n>, speed: <ms> }` where:
     - `swaps = 5 + Math.floor(Math.random() * 4)` (5–8 swaps)
     - `speed = Math.max(280, Math.round(750 - (prev.p5TrialIndex - 1) * 45 + (Math.random() * 120 - 60)))` (ramps ~750→~350 ms across 10 trials with ±60 ms jitter; hard floor 280 ms)
   - Replace `const swapsCount = 6;` with the config's `swaps`, and replace the `swapSpeed` ternary (line ~567) with the config's `speed`. Add `puzzleState.p5TrialConfig` to the effect dependency array (or read it via functional updates — keep the effect's swap stepping driven by `p5ActiveSwapIndex`/`p5Swaps` as today).
   - Initialize `p5TrialConfig: null` in App state and in the PuzzleHUD reset effect.

**Check:** a full P5 run is exactly 10 trials; a wrong guess advances (no retry); shuffle speeds visibly vary across trials; completion payload has `trialResults` of length 10; score = successes/10.

---

## Task 6 — Telemetry: persist what's captured

1. **`src/utils/telemetry.js`**
   - Add a device detector and include it at session init:
     ```js
     const detectDevice = () => {
       const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
       const w = window.innerWidth;
       const viewport = w < 768 ? 'small' : w < 1200 ? 'medium' : 'large';
       return { input: touch ? 'touch' : 'mouse', viewport };
     };
     ```
     `initTelemetry` return object gains `device: detectDevice()` and `synthetic: false`.
2. **`src/firebase.js`** `saveAssessmentResult` payload:
   - `telemetry`: change to `{ puzzles: telemetry.puzzles, actionsCount: telemetry.actionsLog.length, actionsLog: telemetry.actionsLog }`.
   - Top level: add `device: telemetry.device || null`, `synthetic: telemetry.synthetic === true`.
   - **Delete** `topCareer: "N/A"` and `careers: []` from the payload.
   - Add the `Authorization` header (Task 2).
3. **P4 payload** (`PuzzleHUD.jsx` lines ~1742-1754, the `p4State === 'success'` complete button): replace with:
   ```js
   onPuzzleCompleteRef.current('puzzle4', {
     pairsMatched: puzzleState.p4PairsMatched || 0,
     totalMoves: puzzleState.p4TotalMoves || 0,
     timeRemaining: puzzleState.p4TimeRemaining || 0,
     incorrectAttempts: puzzleState.p4IncorrectAttempts || 0,
     completed: true
   })
   ```
   Remove `maxDigitSpan` from the payload. Then remove the internal `p4MaxDigitSpan` entirely: App.jsx state init (`p4MaxDigitSpan: 3`), the two assignment sites in `GameScene2D.jsx` (lines ~410, 421 and the success branch), and the reset sites (GameScene2D ~472, PuzzleHUD reset ~890 area if present). Grep `p4MaxDigitSpan` to zero after edits.
4. **P3 payload** (`PuzzleHUD.jsx` `handleDecision`, lines ~1678-1683): add `discoveredNPCs: puzzleState.p3DiscoveredNPCs || []`. Keep all existing fields (prioritization etc. are persisted data, not displayed scores).
5. **RNG seeds** (`src/App.jsx`):
   - Add a seeded RNG: `const mulberry32 = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };`
   - `generateP4Cards(seed)`: replace internal `Math.random()` in the shuffle with the seeded RNG; keep the rest identical.
   - `generateP1Layout(seed)`: same — replace every `Math.random()` inside with the seeded RNG.
   - `initializePuzzleState`: create `const p4ShuffleSeed = Math.floor(Math.random() * 2147483647);` pass to `generateP4Cards(p4ShuffleSeed)`; add `p4ShuffleSeed` to state. For P1: add `p1LayoutSeed` to state; in the P1 re-entry effect (lines ~258-276) generate a fresh `p1LayoutSeed = Math.floor(Math.random() * 2147483647)` alongside `generateP1Layout(p1LayoutSeed)` and store both.
   - Payloads: P1 completion (`GameScene2D.jsx` lines ~898-905) gains `layoutSeed: prev.p1LayoutSeed`; P4 completion (step 3) gains `shuffleSeed: puzzleState.p4ShuffleSeed`.
6. **P2/P5 payloads** already gain `trialResults` in Tasks 4–5.

**Check:** after a full autosolved-free playthrough (manual or scripted), the saved row (Postgres or mock log) contains: full `actionsLog` array, `device`, `synthetic: false`, P4 `pairsMatched/totalMoves/timeRemaining/shuffleSeed`, P3 `discoveredNPCs`, P1 `layoutSeed`, P2/P5 `trialResults`; no `topCareer`/`careers`.

---

## Task 7 — `ResultsDashboard.jsx` rewrite (honest report)

Rewrite the component (same file). Keep: overall layout shell, `matte-card` styling, header with badge/title, Play Again button, save-status footer (section 5's sync badge), Zetheta footer, print CSS. Keep confetti only when the session is complete.

**New structure:**
1. **Header** — badge + title as today; profile line uses `telemetry.username` (NOT `telemetry.operator`, which does not exist — today it always prints "Guest Operator"; this is a bug fix); Reference ID: show `#{dbSyncStatus.id}` only when `dbSyncStatus?.id` exists, otherwise omit the segment entirely.
2. **Status card** —
   - `psychometrics.complete === true`: three score cards in a row (responsive: wrap on narrow screens):
     - Pattern Reasoning (P2) — `fluidReasoning` as % — one-line label: "Accuracy across 15 pattern-continuation trials."
     - Memory Efficiency (P4) — `visualSpatialMemory` as % — "Card-matching efficiency vs. the fewest possible moves."
     - Attention (P5) — `sustainedAttention` as % — "Accuracy tracking the target across 10 shuffle trials."
   - `complete === false`: an "INCOMPLETE ASSESSMENT" card (amber, AlertTriangle icon) listing which of the three scored modules are missing (derive from which of the three scores is `null`, using the `results.phases` display names), with the line "This report shows no scores until all three scored systems are completed." No score numbers anywhere in this state.
3. **Engagement modules card** — P1 (Trajectory Lab) and P3 (Crew Comms) listed with the label "Engagement — not scored" each. No numbers.
4. **Save-status footer** — reuse the existing sync badge logic (`dbSyncStatus` loading/firebase/local).
5. Delete entirely: the grade block and `gradeScale`, percentile chip, verification/benchmark chips, radar SVG + `traitsList`, per-trait cards, `getInsights` strengths/weaknesses section, the comparative benchmarks section, the commented-out email section, and `skippedPuzzles`/`hasSkipped` block (skip no longer exists). Clean up unused lucide imports.

**New i18n keys** (all 4 locales, under `results`):
- `results.status.completeTitle` = "Assessment Complete" / equivalents
- `results.status.incompleteTitle` = "INCOMPLETE ASSESSMENT"
- `results.status.incompleteDesc` = "This report shows no scores until all three scored systems are completed."
- `results.status.missingModules` = "Missing scored systems: {{modules}}"
- `results.modules.patternReasoning.label|desc`, `results.modules.memoryEfficiency.label|desc`, `results.modules.attention.label|desc` (descs as the one-liners above, translated)
- `results.modules.engagementNotScored` = "Engagement — not scored"
- `results.referenceIdPrefix` = "Reference ID: #"
**Delete keys** (all 4 locales): everything under `results.grade`, `results.traits`, `results.insights`, `results.benchmarks`, `results.radar`, `results.email`, `results.metrics.percentileRank`, `results.metrics.benchmarkCategory`, `results.metrics.enterpriseCores`, `results.metrics.verificationProfile`, `results.metrics.securedLogs`, `results.skippedPhases`, `results.header.shareLinkedIn`, `results.header.printReport`, `results.header.shareText`, `results.header.guestOperator` (username always exists now), `results.header.referenceId` (replaced by `results.referenceIdPrefix`).

**Check:** report after a complete run shows exactly 3 percentages + 2 not-scored modules + save badge; after an incomplete run shows only the incomplete card; `grep -in "percentile\|benchmark\|grade\|S-CLASS" src/components/ResultsDashboard.jsx` finds nothing (case-insensitive, excluding the word "upgrade"-like false positives — check matches manually).

---

## Task 8 — Careers engine removal (server + client)

1. `server/index.js`: done in Task 2 (schema + INSERT). Also grep server for `top_career|careers` → zero.
2. `src/firebase.js`: done in Task 6.
3. Grep entire repo (`src/ server/`) for `topCareer|top_career|careers` → zero matches outside historical docs.
4. Note for final report: the live Postgres table already exists with the old columns; `CREATE TABLE IF NOT EXISTS` will not drop them, so the live DB keeps two always-NULL legacy columns until a manual migration. This is accepted — do NOT run any DROP COLUMN.

---

## Task 9 — Localization pass

1. Apply all locale edits from Tasks 1, 4, 5, 7 in **all four files**: `public/locales/{en,es,hi,gu}/translation.json`.
2. Translate new English copy into es/hi/gu (agent translation is acceptable; flag for human review in the final report, especially P2 pattern explanations and P3-adjacent copy).
3. Run the parity check (Task 10 script). All four locales must have identical key sets and identical array lengths for `hud.patterns` (15), `welcome/phases` (5), `hud/logs/initial` (3), `hud/checklist/p1` (3).
4. Update `src/i18n.js` cache-bust query (`v=2`) → `v=3` so browsers refetch locale JSON.

**Check:** parity script passes; app renders correctly when switched to each of the 4 languages on welcome, P2 briefing, P5 briefing, and results screens.

---

## Task 10 — Verification & final report

1. **Build**: `npm run build` — zero errors.
2. **Parity script** — create `scratch/check_locale_parity.py`:
   ```python
   import json
   locales = {}
   for loc in ['en', 'es', 'hi', 'gu']:
       with open(f'public/locales/{loc}/translation.json') as f:
           locales[loc] = json.load(f)
   def keyset(o, prefix=''):
       keys = set()
       if isinstance(o, dict):
           for k, v in o.items():
               keys |= keyset(v, f'{prefix}/{k}')
       elif isinstance(o, list):
           keys.add(f'{prefix}#[{len(o)}]')
       else:
           keys.add(prefix)
       return keys
   base = keyset(locales['en'])
   ok = True
   for loc in ['es', 'hi', 'gu']:
       other = keyset(locales[loc])
       if other != base:
           ok = False
           print(f'{loc}: MISSING {sorted(base - other)}')
           print(f'{loc}: EXTRA   {sorted(other - base)}')
   print('PARITY OK' if ok else 'PARITY FAILED')
   ```
   Must print `PARITY OK`.
3. **Scoring fixtures**: `node scratch/test_scoring.mjs` passes (from Task 3).
4. **Hook sweep**: `grep -rn "autosolve\|bypass\|puzzle=" src/` → empty.
5. **Honesty sweep**: `grep -rn "percentile\|benchmark\|topCareer\|careers\|S-CLASS\|subMetrics\|empathyRigor" src/ server/` → empty (case-insensitive; manually inspect any hit).
6. **Server auth checks** from Task 2, all passing.
7. **E2E**: run `node scratch/verify_puzzles.js` (Playwright; install browsers if needed). If it breaks due to removed hooks, update the script to play without them — it must pass. Also do a manual full pass: register → play all 5 systems → verify report shows 3 scores; then verify the incomplete state by checking the code path (or abandoning mid-session via a scripted run) shows INCOMPLETE with no scores.
8. **Docker (optional but recommended)**: `docker compose -f docker-compose.local.yml up --build` smoke test — full stack works, assessment row appears in Postgres on host `:5433` with the new fields.
9. **Commit** per-task logical commits on `phase1-scoring-rebuild`; do NOT merge to `staging`, do NOT deploy to the VM, do NOT push without explicit instruction.
10. **Final report must include:** summary of each task done; the D1–D7 flags (especially D4 formula deviation); any plan/code contradictions found with line drift notes; locale parity result; verification results; list of new env vars (`AUTH_SECRET` required in production, `MOCK_MODE` dev-only) with the note that `AUTH_SECRET` must be added to the VM's `.env` before any deploy; and the residual risk note that the Firestore/localStorage fallback paths still accept writes without server auth (client-side fallback, by design).

---

## Explicitly out of scope (do NOT do)

- Any P1 scoring/metric definition (capture only).
- Any P3 scoring/situational-judgment rebuild.
- Percentiles, T-scores, norming, benchmark displays of any kind.
- bcrypt/Argon2 password migration (separate decision).
- Dropping legacy DB columns on the live database.
- Deploying, merging to staging, or pushing.
- Re-enabling LinkedIn/print/email/skip features.
