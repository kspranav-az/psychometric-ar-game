# Psychometric Research Questions — psychometric-ar-game (Escape Theta)

## 1. Claims Made by Current Scoring

| # | Claim (as implemented) | Why it matters for an employer | Confidence in claim's correctness (as code) | What evidence would confirm or refute it |
|---|---|---|---|---|
| 1 | `analytical` (0-99) measures logical reasoning | Headline trait on report; drives grade | Low — mixture of accuracy, flat bases, and attempt counts across 4 unrelated puzzles (`scoring.js:35,69,96,127,154`) | Correlation with validated reasoning tests (e.g., Raven's) in a pilot sample |
| 2 | `conscientiousness` measures consistency/care | Employers read it as diligence | Low — mostly accuracy proxies; P4 contributes a binary +10/+4 (`scoring.js:128-140`) | Compare vs Big-5 conscientiousness inventory; test-retest over 2 weeks |
| 3 | `stressManagement` measures composure under pressure | Used to judge fit for high-pressure roles | Low — no actual pressure manipulation except one optional 60s timer; largely flat scores (`scoring.js:37,71,129,155`) | Experimental condition with/without time pressure; physiological or self-report stress validation |
| 4 | `eq` measures empathy/EQ | Informs people-facing role fit | Very low — scored solely from which NPC is saved + dialogue choice labels; "child first = +8 EQ" is a value judgment (`scoring.js:95-116`) | Expert panel review of choice→trait mapping; comparison with MSCEIT/EQ-i |
| 5 | `creativity` measures creative thinking | Signals innovation potential | Very low — only "≥2 item types" in physics sandbox and 'strategic' dialogue picks (`scoring.js:38,52,107`) | Divergent-thinking battery comparison (AUT); human rating of sandbox solutions |
| 6 | `logicalMapping` / `attentionConsistency` / `composureUnderPressure` / `empathyRigor` / `spatialInnovation` sub-metrics | Radar "trait map" detail | Low — 2–3 hard thresholds each; `empathyRigor`'s NPC-discovery bonus is unreachable in code (`scoring.js:112` vs `PuzzleHUD.jsx:1678-1683`) | Item-level factor analysis on a replay dataset; fix the unreachable bonus first |
| 7 | Grade S/A/B/C from trait average ≥85/≥75/≥60 | Single summary hiring signal | Low — thresholds arbitrary; clamp floors at 15 distort the low end (`scoring.js:166-169`, `ResultsDashboard.jsx:52-59`) | Criterion study against job performance; sensitivity analysis of thresholds |
| 8 | Percentile "Top 2.8%/11.5%/35.4%" | Cohort standing claim | **Invalid as code** — hardcoded constants, no cohort data exists (`ResultsDashboard.jsx:323`) | Any real norming sample; until then remove or label as illustrative |
| 9 | Benchmark bars vs "Enterprise cores" cohort (72/70/65/68/64) | Relative-performance framing | **Invalid as code** — hardcoded (`ResultsDashboard.jsx:568-572,331`) | Collect ≥100 real assessments per cohort; recompute |
| 10 | Careers recommendation | Career guidance | Not implemented — always N/A (`firebase.js:43-44`) | Build engine; validate via known-group method |

## 2. Points Requiring Deep Research

### 2a. Construct validity — does the score actually measure the trait it claims to?
- Does P2 pattern accuracy (`scoring.js:66-88`) load on general fluid intelligence (g), or is it a narrow visual-sequencing skill? Falsifiable: P2 accuracy should correlate ≥0.5 with Raven's-style matrices in a 100+ person sample.
- Is "save the child first → higher EQ" (`scoring.js:99`) a defensible empathy operationalization, or a cultural/moral-preference artifact? Falsifiable: expert judges' empathy ratings of the same dialogue transcripts should rank order child/scientist/engineer choices consistently.
- Does P4 "maxDigitSpan" (= pairs matched, `GameScene2D.jsx:402`) measure working memory at all, given the label and the 60s ceiling? Falsifiable: correlate with digit-span and n-back tasks.
- Can a single-trial P5 (1 guess → 0% or 100%, `PuzzleHUD.jsx:1096`) support an "attentionConsistency" claim? Falsifiable: extend to 5 trials and check test-retest of the accuracy metric.

### 2b. Reliability — would the same player get a similar score on replay?
- Internal consistency: the 5 traits each pool points from up to 5 heterogeneous puzzle behaviors — do they form unidimensional scales (Cronbach's α / ω)? Current code gives no item-level data per trait beyond 2-3 thresholded inputs.
- Test-retest: randomized P1 layouts and P4 shuffles (`App.jsx:46-142`) mean no two sessions share items — is score variance dominated by item difficulty rather than person ability? Falsifiable: 2-week test-retest ICC should exceed 0.7 for each trait.
- The discarded actionsLog (§2b of File 1) prevents any response-time reliability analysis; is per-trial RT stable within person?

### 2c. Criterion / predictive validity — does the score correlate with real-world job performance?
- Does the S/A/B/C grade predict supervisor-rated performance or 6-month retention in software/engineering roles, given the "Enterprise cores" framing? No criterion data is collected anywhere in code.
- Do the EQ and creativity traits predict anything in people-facing vs technical roles respectively, or are they noise? Falsifiable: known-group comparison (sales vs backend engineers) should separate on EQ if valid.

### 2d. Scoring normalization — is absolute score interpretation meaningful?
- The 15–99 clamp (`scoring.js:166-169`) makes absolute values non-linear at the floor — is a "15" meaningful, and how should skipped-puzzle inflation be reported? (Note: UI also shows 50 for missing traits at `ResultsDashboard.jsx:130`, contradicting the "unassessed" grade.)
- What norming sample (size, occupation, language, region) would make the percentile and cohort bars replaceable with real values? Currently zero cohort data exists.
- Should scores be normalized by puzzle difficulty (P1 layout randomness, P4 shuffle) before aggregation — i.e., an IRT or z-score layer instead of raw point sums?

### 2e. Fairness & adverse impact — does the score disadvantage any group?
- Four UI locales (en/hi/es/gu) share identical scoring, but instructions and P2/P3 stimuli are language-bound — do non-English speakers score lower on language-loaded items independent of ability?
- Device effects: canvas physics (P1) and shuffle animations (P5) are frame-rate dependent — do low-end devices or touch vs mouse inputs shift timing-based bonuses (planningTime, avgResponseTime)?
- The EQ prioritization scoring embeds a moral hierarchy (child > scientist > engineer, `scoring.js:99-101`) — does it penalize cultural response styles?
- Demographic parity: with no age/gender/locale fields collected, adverse-impact analysis is currently impossible — is collecting norming strata (§4 of File 1) acceptable under the privacy model?

### 2f. Data sufficiency — is the volume/variety of recorded data enough to score this parameter at all?
- P5 attention: 1 binary trial per session — is that sufficient to score "attentionConsistency" at all, or should multi-trial be mandatory before reporting?
- P3 empathy: 1 prioritization + ~2 dialogue choices per session — is n≈3 categorical observations enough for a reported EQ percentage?
- P1 creativity: is counting distinct item types (`scoring.js:52`) sufficient, or is solution-path geometry (in state, unpersisted) the real signal?
- With actionsLog discarded, each trait rests on 2-4 aggregate numbers per session — is the telemetry schema itself too thin for psychometric analysis?

## 3. Suggested Research Methods

- Literature review: mapping game behaviors to Big-5/g factors (items 2a-1, 2a-2); established operationalizations of empathy and creativity for 2a-3; time-pressure stress paradigms for 2a-3 (stress).
- Expert review: choice→trait mapping in P3 dialogue and prioritization (2a-2); face validity of grade thresholds and the S/A/B/C cutoffs (1-7); audit of hardcoded percentile/benchmark claims (1-8, 1-9) for legal/compliance exposure.
- Replay dataset analysis: enabling actionsLog persistence (File 1 §4) then running internal-consistency and factor analyses (2b-1, 2b-3, 2f-4); response-time distributions per trial (2b-3).
- Pilot study with known-group comparison: concurrent validity vs Raven's + Big-5 + MSCEIT batteries (2a-1, 2a-2, 2c-2); occupational known groups for EQ/creativity (2c-2); device-class stratification (2e-2).
- Statistical re-analysis of existing logs: current `assessments` table supports distributional checks of trait scores and clamp artifacts (2d-1) and skip-inflation effects; not sufficient for reliability (needs within-person repeats).

## 4. Relative vs Absolute Scoring Assessment

| Parameter | Absolute score defensible? | Relative (cohort percentile) defensible? | What would make it defensible |
|---|---|---|---|
| analytical | Partially — accuracy components yes; flat bases and clamp no | Not currently — no norm data | Difficulty-normalized item scores + norming sample n≥200 per cohort |
| conscientiousness | Weak — mostly accuracy proxy | No | Multi-item consistency scale within/across puzzles; norms |
| stressManagement | Weak — no manipulated pressure in 4/5 puzzles | No | Actual pressure manipulation + validated stress criterion; norms |
| eq | No — 3 categorical observations, value-laden mapping | No | Expert-validated scoring rubric; more dialogue items; known-group validation |
| creativity | No — item-type count is not creativity | No | Human-rated solution divergent-thinking rubric; norms |
| logicalMapping / attentionConsistency (sub) | Partially — thresholded accuracy | No | More trials per metric (esp. P5 multi-trial); IRT calibration |
| composureUnderPressure | No — timing bonus on one puzzle only | No | Cross-puzzle latency modeling; norms |
| empathyRigor | No — bonus partially unreachable in code | No | Fix payload bug; validated rubric |
| spatialInnovation | Weak — single binary input | No | Solution-geometry features; norms |
| Grade S/A/B/C | No — arbitrary cutoffs on non-normalized sums | No | Calibrate cutoffs on criterion-validated norm sample |
| Percentile / cohort benchmark | **No — hardcoded, no data** | **No — fabricated** | Real cohort collection; until then remove from UI |
