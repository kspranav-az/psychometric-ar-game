# Game Mechanism & Data — psychometric-ar-game (Escape Theta)

> **Historical audit of the original build.** Scoring, data collection and the report have been replaced since; see "How a run is scored" in `CONTEXT.md` and `RESULT_RECORD_STANDARD.md`.

## 1. Game Mechanism

- Browser "escape ship" assessment: player boards as guest or account user, works through five fixed-order systems (`PUZZLE_SEQUENCE = [2,4,3,1,5]`, `src/App.jsx:219`), each completing → door transition → next, ending in a results report. [VERIFIED]
- The five systems: Pattern Core (shape pattern prediction, 5 trials), Memory Vault (12-card match, 10s memorize + 60s limit), Crew Comms (dialogue with 3 NPCs + rescue prioritization), Trajectory Lab (physics sandbox, build a path for a ball to a target), Signal Tracker (follow the ball under 6 cups, 1 trial). [VERIFIED]
- Win/end condition: completing puzzle 5 triggers telemetry finalization, trait scoring, and the report screen (`src/App.jsx:315-333`). Lose conditions are soft: Memory Vault timeout → `failed` state with free retry (`src/components/PuzzleHUD.jsx:899-904`), no puzzle blocks progression permanently. [VERIFIED]
- Session length: 5 modules, marketing copy says ~15 minutes (`totalTime` in seconds recorded, `src/utils/telemetry.js:95`). [VERIFIED]
- Deliberately disabled: skip-level button (commented out, `src/components/PuzzleHUD.jsx:2098-2106`), email report, LinkedIn/Print buttons. URL test hooks `?autosolve=true`, `?bypass=true`, `?puzzle=N` inject synthetic perfect runs indistinguishable from real ones (`src/App.jsx:341-389`). [VERIFIED]

```mermaid
flowchart LR
  A[Welcome: login / register / guest] --> B[System 1..5 in fixed order]
  B --> C[Per-puzzle telemetry: clicks, hints, errors, timings, choices]
  C --> D[finalizeTelemetry + calculatePsychometrics]
  D --> E[ResultsDashboard: grade, traits, hardcoded percentile/benchmark]
  D --> F[Save: localStorage -> POST /api/assessments -> Postgres / Firestore fallback]
```

## 2. Data Recorded

| # | Signal / data point | How & where recorded (file:line) | When captured | Raw or derived | Stored where |
|---|--------------------|----------------------------------|---------------|----------------|--------------|
| 1 | username / operator name | `initTelemetry(username)` `src/App.jsx:282`; guest name direct `WelcomeScreen.jsx:155-158` | session start | raw | Postgres `assessments.username`, Firestore, localStorage |
| 2 | Account credentials | SHA-256 hash `server/index.js:63-65`; register/login `:137-203` | auth | raw (hashed) | Postgres `users` |
| 3 | Session total time (s) | `finalizeTelemetry` `src/utils/telemetry.js:93-96` | final puzzle complete | derived | Postgres `total_time`, payload |
| 4 | Per-puzzle start/end time, completed flag | `logMicroAction` `telemetry.js:66-71` | each puzzle start/complete | raw | Postgres `telemetry` JSONB |
| 5 | Clicks, hints, errors, attempts, resets (per puzzle) | `telemetry.js:72-83`, hint button `PuzzleHUD.jsx:925-930` | continuous | raw | Postgres JSONB |
| 6 | Chronological micro-action log (timestamp, puzzleId, actionType, details) | `telemetry.js:85-90` | continuous | raw | **Payload only sends `actionsCount`, log itself dropped** — `firebase.js:38-41` |
| 7 | P1: attempts, itemsCount, itemTypesUsedCount, planningTime (ms), adjustments | `GameScene2D.jsx:898-906` | P1 complete | raw/derived | Postgres JSONB |
| 8 | P1: every sandbox action (add/drag/adjust/launch/reset) | `GameScene2D.jsx:182` | continuous | raw | actionsLog (not persisted) |
| 9 | P2: correctAnswers, totalTrials(5), incorrectAnswers, averageResponseTime, maxStreak | `PuzzleHUD.jsx:1191-1198` | P2 complete | derived | Postgres JSONB |
| 10 | P2: per-trial {trial, correct, responseTime, selected, patternId} | `PuzzleHUD.jsx:1150-1156` | per trial | raw | actionsLog (not persisted) |
| 11 | P3: prioritization (child/scientist/engineer), dialogueChoices, helpFrequency | `PuzzleHUD.jsx:1678-1683` | P3 complete | raw | Postgres JSONB |
| 12 | P3: inspect_npc, dialogue_choice events | `GameScene2D.jsx:344,358` | continuous | raw | actionsLog (not persisted) |
| 13 | P4: maxDigitSpan (=pairs matched, max 6), incorrectAttempts, totalAttempts | `PuzzleHUD.jsx:1744-1748` | P4 complete | derived | Postgres JSONB |
| 14 | P4: card_flip/card_match/card_mismatch {cardIds, shape} | `GameScene2D.jsx:388,397,426` | continuous | raw | actionsLog (not persisted) |
| 15 | P5: accuracy (successes/1 trial), incorrectAttempts, successes | `PuzzleHUD.jsx:1831-1837` | P5 complete | derived | Postgres JSONB |
| 16 | P5: cone selections, shuffle/confirm actions | `PuzzleHUD.jsx:1014,1031` | continuous | raw | actionsLog (not persisted) |
| 17 | Trait scores (5) + 5 sub-metrics | `src/utils/scoring.js:171-184` | report time | derived | Postgres `psychometrics` JSONB |
| 18 | topCareer, careers | hardcoded `"N/A"` / `[]` `firebase.js:43-44` | report time | n/a | Postgres columns (always N/A) |
| 19 | Timestamp | `firebase.js:36`; DB default `server/index.js:81,87` | save | raw | Postgres `timestamp`/`created_at` |

### 2a. Declared but unverified (in schema/types but no write path found)
- `assessments.top_career` / `careers` columns exist (`server/index.js:85-86`) but the client always writes `"N/A"`/`[]` (`firebase.js:43-44`) — the "Career Recommendation Engine" in `scoring.js`'s header is not implemented. [VERIFIED]
- `users.created_at` (`server/index.js:74`) — written by DB default, never read. [VERIFIED]

### 2b. Computed but not persisted (calculated in code, thrown away)
- Full `telemetry.actionsLog` (all micro-events: per-trial responses, card flips, sandbox actions) — only its length is sent (`firebase.js:40`). [VERIFIED]
- P4: pairsMatched, totalMoves, timeRemaining, memorize time — tracked in state (`App.jsx:191-194`) but never sent in completion payload. [VERIFIED]
- P3: discoveredNPCs — tracked but omitted from completion payload, so the scoring bonus at `scoring.js:112` is unreachable. [VERIFIED]
- P1 ball trail, per-item placements — in React state only. [VERIFIED]

## 3. Scoring Method

All in `src/utils/scoring.js`; a puzzle contributes only if `completed && !skipped` (`:33,66,93,125,150`). Final values clamped to 15–99, or 0 if nothing completed (`:166-169`).

| Parameter / trait scored | What it claims to measure | Formula or heuristic (cite code) | Absolute or relative | Visible to player? | Visible to employer/report? |
|---|---|---|---|---|---|
| analytical | Logical reasoning | Sum of per-puzzle bases + accuracy-based points (P1 base 12, P2 acc×20, P3 base 8+choice pts, P4 base 10, P5 acc×15) `scoring.js:35,69,96,127,154` | Absolute (0-99) | Yes, as % | Yes |
| conscientiousness | Consistency/care | P1 base 12 (+adjustments), P2 acc×18 (+streak), P4 10 or +10/+4 by incorrectAttempts, P5 acc×20 `scoring.js:36,70,128-140,153` | Absolute | Yes | Yes |
| stressManagement | Composure | P1 12+ by attempts≤4/≤8, P2 12+8 if fast & accurate, P4 flat 10, P5 20/10 by errors `scoring.js:37,49-51,71,82,129,155` | Absolute | Yes | Yes |
| eq | Empathy/EQ | P3 only: base 12 + prioritization bonus (child +8 / scientist +6 / engineer +4) + dialogue choice points `scoring.js:95-116` | Absolute | Yes | Yes |
| creativity | Creativity | P1 base 12 (+8 if ≥2 item types), P3 +3 per 'strategic' choice `scoring.js:38,52,107` | Absolute | Yes | Yes |
| logicalMapping (sub) | Logic & patterns | P1 +15 if planning>6s; P2 +25/+15 by accuracy ≥0.8/0.6; P4 +20 if "digit span" ≥5 `scoring.js:40,73,131` | Absolute | Yes (trait map) | Yes |
| attentionConsistency (sub) | Focus & attention | P2 +20 if streak≥3; P4 +20 if ≤2 incorrect; P5 +25 if accuracy≥0.8 `scoring.js:77,135,157` | Absolute | Yes | Yes |
| composureUnderPressure (sub) | Pressure handling | P2 +20 if avgResponse<4s & acc≥0.6; P5 +25 if zero errors `scoring.js:80,158` | Absolute | Yes | Yes |
| empathyRigor (sub) | Empathy depth | P3 +25/18/15 by prioritization +10 if ≥3 NPCs (unreachable) `scoring.js:99-115` | Absolute | Yes | Yes |
| spatialInnovation (sub) | Spatial planning | P1 +18 if ≥2 item types `scoring.js:52-54` | Absolute | Yes | Yes |
| Overall grade S/A/B/C | Cognitive grade | Avg of 5 traits: ≥85 S, ≥75 A, ≥60 B, else C; 0 → unassessed `ResultsDashboard.jsx:42-59` | Absolute, hardcoded thresholds | Yes | Yes |
| Percentile ("Top 35.4%") | Cohort standing | **Hardcoded** per grade tier (2.8%/11.5%/35.4%) `ResultsDashboard.jsx:323` | Neither — fake | Yes | Yes |
| Benchmark vs cohort | Comparison to peers | Cohort bars hardcoded (72/70/65/68/64), cohort name "Enterprise cores" hardcoded `ResultsDashboard.jsx:568-572,331` | Neither — fake | Yes | Yes |
| Careers recommendation | Career fit | Not implemented — `"N/A"` `firebase.js:43` | n/a | No | No |

### 3a. Scoring concerns noticed in code
- **Hardcoded percentile and cohort benchmark** presented as if computed from data (`ResultsDashboard.jsx:323,331,568-572`). [VERIFIED]
- Arbitrary point bases (8/10/12) and thresholds (6000ms planning, accuracy 0.8/0.6, attempts ≤4) with no cited validation (`scoring.js:40,44,49,73`). [VERIFIED]
- clamp floors every nonzero score at 15 — a near-all-skip run still shows traits ≥15 (`scoring.js:166-169`); conversely radar chart defaults missing traits to 50 (`ResultsDashboard.jsx:130,447`). [VERIFIED]
- P5 accuracy is over exactly **1 trial** (`p5TotalTrials = 1`, `PuzzleHUD.jsx:1096`) — a single guess yields 0% or 100%. [VERIFIED]
- P4 "maxDigitSpan" is just pairs-matched capped at 6 (`GameScene2D.jsx:402,410`) — mislabeled construct. [VERIFIED]
- P3 EQ bonus for discovering all NPCs is unreachable (field never sent) (`scoring.js:112` vs `PuzzleHUD.jsx:1678-1683`). [VERIFIED]
- No normalization by difficulty: P1 layout is randomized each run (`App.jsx:92-142`), P4 cards shuffled (`App.jsx:46-51`), yet scores are absolute. [VERIFIED]
- `?autosolve=true` and `?bypass=true` generate fully synthetic perfect assessments with no server-side distinction (`App.jsx:341-389`). [VERIFIED]
- Micro-action log with the richest data (per-trial response times, card-level behavior) is discarded at save time (`firebase.js:38-41`). [VERIFIED]

## 4. Additional Data Points That Could Be Collected

| New signal | How to collect (minimal-code) | Strengthens / enables | Cost / risk |
|---|---|---|---|
| Full actionsLog persistence | Send `telemetry.actionsLog` instead of only its count (`firebase.js:38-41`); column already JSONB | Enables replay analysis, reliability, response-time distributions | Low; privacy (stores fine-grained behavior) |
| Per-trial P2 response times | Already logged in actionsLog; persist it | logicalMapping, attentionConsistency reliability | Low |
| P4 pairsMatched / timeRemaining / totalMoves | Add to completion payload (`PuzzleHUD.jsx:1744-1748`) | Working-memory construct validity | Low |
| P3 discoveredNPCs | Add to completion payload | Makes empathyRigor bonus reachable; order-of-inspection effects | Low |
| P5 multi-trial (e.g. 3–5 trials) | Change `p5TotalTrials` (`PuzzleHUD.jsx:1096`) + loop existing trial machinery | Attention score reliability (single-trial → multi-trial) | Low UX cost |
| Difficulty seed per layout | Record RNG seed of P1 layout / P4 shuffle | Normalization across difficulty; fairness | Low |
| Abandonment point | Persist telemetry on `beforeunload` / tab close | Data sufficiency; distinguishes quit vs skip | Medium; partial-session semantics |
| Hint→action latency | actionsLog already timestamps hints; diff with next action | Help-seeking style; new "resourcefulness" metric | Low |
| Hover/pause before answers | Pointer-event timestamps on options (new listeners) | Confidence/hesitation signal | Medium UX/privacy |
| Device, viewport, locale, connection | Capture `navigator`/i18n language at session start | Fairness analysis (§2e), norming strata | Low privacy (device fingerprinting mild) |
| Retry/failed-state counts on P4 | Counter on existing retry path (`PuzzleHUD.jsx:1757-1778`) | Stress/composure under failure | Low |
| Time-of-day / session context | Server `created_at` already stored; expose in analysis | Fatigue effects | Low |

## 5. Gaps & Notes

- Careers/recommendation engine named in `scoring.js:1-4` header is not implemented; `top_career`/`careers` always `"N/A"`/`[]`. [VERIFIED]
- `handleSkipPuzzle` dead code injects synthetic telemetry (`PuzzleHUD.jsx:932-989`); its synthetic P5/P2 field names don't match what `scoring.js` reads. [VERIFIED]
- Email report section commented out (`ResultsDashboard.jsx:627-674`); LinkedIn/Print removed earlier. [VERIFIED]
- Reference ID on report is fake (`telemetry.operator?.slice(0,4)}-${Date.now()...}`, `ResultsDashboard.jsx:219`). [VERIFIED]
- Server has no auth on `/api/assessments` — any client can post arbitrary telemetry/psychometrics (`server/index.js:99`). [VERIFIED]
- Mock-mode fallback silently accepts logins for unregistered users (`server/index.js:191-199`). [VERIFIED]
