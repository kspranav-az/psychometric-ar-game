# Implementation Brief — Decided Changes (psychometric-ar-game / Escape Theta)

> Section 3 (scoring) is replaced by the server-side scoring described in `CONTEXT.md`, "How a run is scored".

> **For the coding agent:** this document records decisions already taken. Do not re-litigate them; implement them.
> If something here contradicts what you find in code, flag it in your final report — do not silently pick one.
> Do NOT change puzzle gameplay/feel except where stated (trial counts, hooks). Do NOT reintroduce any number that
> claims cohort standing, grades, or personality traits we can't defend. Full analysis backing these decisions:
> `GAME_MECHANISM_AND_DATA.md` and `PSYCHOMETRIC_RESEARCH_QUESTIONS.md` in this directory (verified against code).

**Context:** Escape Theta is a candidate-screening tool (portfolio positioning decided 2026-09-28). The package
below is Phase 1+2: integrity + a 3-construct scoring rebuild. It is engineering-complete; no further approvals
are needed for anything listed here. Items under "Deferred" must NOT be started.

---

## 1. Close the cheat and API holes (do first)

- [ ] Remove the `?autosolve`, `?bypass`, `?puzzle=N` URL hooks entirely (`src/App.jsx:224-239, 341-389` and the
      `WelcomeScreen.jsx` / `PuzzleHUD.jsx` autosolve checks). If test automation needs hooks, gate them behind
      an explicit non-production env flag AND mark the resulting session server-side as synthetic — default builds
      must not contain them.
- [ ] Add authentication to `/api/assessments` (`server/index.js:99`) — only the game's authenticated flow may
      post assessments.
- [ ] Remove the mock-mode login fallback (`server/index.js:191-199`) from production; gate behind dev env only.

## 2. Honest reporting (delete fabricated claims)

- [ ] Delete the hardcoded percentile strings per grade tier (`ResultsDashboard.jsx:323` — "2.8%"/"11.5%"/"35.4%").
- [ ] Delete the hardcoded "Enterprise cores" cohort benchmark bars (`ResultsDashboard.jsx:568-572,331`).
- [ ] Remove the S/A/B/C grade logic (`ResultsDashboard.jsx:42-59`) — no letter grades anywhere.
- [ ] Remove the 15–99 clamp (`src/utils/scoring.js:166-169`) — report raw module scores.
- [ ] Fix the radar/default of 50 for missing traits (`ResultsDashboard.jsx:130,447`) — show "not assessed".
- [ ] Remove the fabricated report reference ID (`ResultsDashboard.jsx:219`) or replace with the real assessment ID.

## 3. Scoring rebuild (`src/utils/scoring.js` rewrite) — 3 constructs only

- [ ] **Fluid Reasoning (Gf)** = unweighted proportion correct over **15** P2 Pattern Core trials (currently 5).
      Expand `totalTrials` to 15 using the existing trial machinery (`PuzzleHUD.jsx:1191-1198`).
- [ ] **Visual-Spatial Working Memory** = `Pairs Matched / (Total Flips − Theoretical Minimum Flips)` from P4.
      This replaces the mislabeled "maxDigitSpan". Pairs matched and total flips must actually be sent (see §5).
- [ ] **Sustained Attention** = mean accuracy over **10** P5 Signal Tracker trials (currently 1;
      `p5TotalTrials = 1` at `PuzzleHUD.jsx:1096` → 10, randomize shuffle speeds/displacements per trial).
- [ ] **DELETE** the trait scoring for: eq, creativity, conscientiousness, stressManagement, and all five
      sub-metrics (logicalMapping, attentionConsistency, composureUnderPressure, empathyRigor, spatialInnovation).
      These are not reported anywhere (UI, API, DB columns may remain for history but must never be displayed).
- [ ] **P3 Crew Comms: unscored.** No points from prioritization or dialogue choices. Keep the module in the game
      as engagement content; the report labels it "not scored."
- [ ] **P1 Trajectory Lab: unscored this phase.** Remove its current scoring contributions (item-type counts,
      planning-time thresholds). Keep ALL of its event capture (see §5) — P1 metrics will be defined and
      validated later from that data. Do not invent a replacement P1 score.
- [ ] Session completeness rule: if any of the three scored modules (P2, P4, P5) is incomplete, the session is
      "Incomplete" — no partial hiring scores.

## 4. Report screen

- [ ] Shows exactly three scores: Pattern Reasoning (P2), Memory Efficiency (P4), Attention (P5), each with a
      one-line plain-language label. P1 and P3 appear as "Engagement — not scored."
- [ ] No radar "trait map," no grades, no percentiles, no benchmark bars.

## 5. Telemetry (persist what is captured)

- [ ] Send and persist the **full `actionsLog`** (per-trial response times, card flips, sandbox actions) instead
      of only `actionsCount` (`firebase.js:38-41`; the DB column is already JSONB).
- [ ] Add to the P4 completion payload: `pairsMatched`, `totalMoves`, `timeRemaining` (tracked at
      `App.jsx:191-194` but never sent).
- [ ] Add to the P3 completion payload: `discoveredNPCs` (tracked but omitted; this also makes the old
      empathyRigor bonus reachable — that bonus stays deleted, but the data is worth keeping for future analysis).
- [ ] Record the RNG seed per P1 layout / P4 shuffle (`App.jsx:46-142`) in the payload for later comparability.
- [ ] Capture coarse device class (touch vs mouse, viewport bucket) at session start.
- [ ] Delete or repair the dead skip-handler (`PuzzleHUD.jsx:932-989`) — it injects synthetic telemetry with
      field names that don't match scoring.
- [ ] Discard trial latencies < 300 ms as anticipatory (do not score them).

## 6. Localization (approved)

- [ ] Translate P2 instructions and P3 dialogue/content into the shipped locales (es, hi, gu). P2 pattern stimuli
      are largely visual — translation weight is instructions + P3. Remove any now-orphaned i18n keys in all
      locales after UI changes.

## 7. Careers engine — dropped

- [ ] Remove the always-"N/A" careers fields from the save payload (`firebase.js:43-44`), the DB columns
      (`server/index.js:85-86`), and any UI/report mention. The "Career Recommendation Engine" is off the roadmap.

---

## 8. Return flow + account linking (2026-12-06)

Source: `RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md`; plan + status: `IMPLEMENTATION_PLAN_RETURN_FLOW.md`
(branch `feat/return-flow-account-linking`). The owner said "complete all phases" without answering the
individual questions, so the **documented defaults are implemented**; each is a small, isolated change if
the owner decides otherwise.

| ID | Decision (as implemented) | Status |
|---|---|---|
| **D1** | Quitting mid-run (`POST /api/events/leave`) does **not** report to Zeckathon. The run is marked `ABANDONED` / `report_status NOT_REPORTED`, the one-live-run lock is released and the session ends. | Default — owner to confirm |
| **D2** | Email linking **never** attaches to password/local, legacy-handoff (`company_user_id`) or non-`student` rows, nor when more than one candidate shares the email. | Default — owner to confirm |
| **D3** | A normal run goes to ZeTheta when the **account** holds a ZeTheta identity (ZeTheta `sub`), whatever the session's origin; the button follows the **session**. In this game, event sessions can't start normal runs (decision #2 of the event plan), so the merged-account case reduces to "ZeTheta session on a merged account". | Default — owner to confirm |
| **D4** | The event end screen shows **no score number** (systems restored + time) while the primary score is the interim `0/100` placeholder. Revisit when §7.3's primary score is ratified. _Dec 2026: contest runs now have a real score (mean of the three tasks); the end screen still shows none until the owner decides._ | Default — owner to confirm |
| **D5** | **Open.** Practice score mapping for ZeTheta reports is not ratified, and only a one-line summary of the dev-kit §2 contract exists. Practice reporting is built with the interim primary (`0/100`, the same as event mode) but ships **off** (`ZETHETA_PRACTICE_REPORTING` unset). _Dec 2026: the score is now the mean of the three tasks, the same as in a contest._ Turn it on only after (a) a practice score mapping is recorded here and (b) ZeTheta confirms the endpoint, auth and response codes. | **Blocking for go-live of practice reporting** |
| **D6** | Event runs are server-side only on the client: no `localStorage` copy, no Firestore fallback, and the screening report (`ResultsDashboard`) is never shown for them. | Default — owner to confirm |

Validity note (psychometric instrument): nothing in this change alters scoring formulas, facets or the
screening report contents. The ZeTheta practice body reuses the event-mode interim primary deliberately, so
that a single ratification fixes both platforms.

## Explicitly DEFERRED (do not implement now)

- **P1 metric definition/validation** — data accumulates this phase; metrics come later. Do not show any P1 score.
- **P3 situational-judgment rebuild** — shelved unless separately funded.
- **Norming program** (T-scores M=50/SD=10, empirical percentiles at N ≥ 1,000 per job-tier table) — waiting on
  business decision about the population; do not build percentile displays now.
- **Measurement-invariance testing** after translation — a later study, not code work now.
- **Device-class fairness correction** — deferred portfolio-wide; capturing device class (§5) is the interim step.
- **IRT calibration / item banks** — no basis yet.

## Open (non-blocking) questions

- Norming population for N ≥ 1,000 completed sessions stratified by job tier — business decision pending.

## Acceptance checklist

- [ ] No production build contains autosolve/bypass hooks; `/api/assessments` rejects unauthenticated posts.
- [ ] No UI surface (any locale) shows percentiles, benchmark bars, letter grades, or the four removed traits.
- [ ] Report shows exactly 3 module scores + P1/P3 labeled "not scored."
- [ ] P2 runs 15 trials, P5 runs 10 trials; scores match the formulas in §3.
- [ ] New sessions persist the full actionsLog with P4/P3 fields and layout seeds.
- [ ] Sessions missing a scored module are marked "Incomplete," not partially scored.
