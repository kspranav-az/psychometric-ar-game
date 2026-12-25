# Result Record plan: Escape Room

Date: 26 December 2026. For the agent working on this repo.

Goal: make this game's results presentable to employers. That means consent, trustworthy numbers, one standard document per run (the Result Record), and a way to send it to ZeTheta and Zeckathon.

**Read first, in this order:**
1. `RESULT_RECORD_STANDARD.md` in this folder. It defines the consent screen, the record format, the wording rules, the hosted page and the payload rules. This plan only adds what is specific to this game.
2. This file.

File and line references below come from a code read on 25 December 2026 at commit `5e3cbce`. Confirm each one before changing it; the code may have moved.

Work phase by phase. After each phase run the checks (`npm run build` in the repo root. `bash scratch/run_all_tests.sh`; `node scratch/ui_play.mjs` after a build) and report to the owner before starting the next. Rules for commits, branches and pushes are in section 13 of the standard.

## Where this game stands

| | |
|---|---|
| Report today | An on-screen "Evaluation Dossier" (`src/components/ResultsDashboard.jsx`). No download. |
| Evidence level today | 0 |
| Level after this plan | 1, once scoring runs on the server |
| Score sent to ZeTheta and Zeckathon | Fixed at 0 out of 100 for every player (`server/events/scoreProfile.js:103`), plus the three task values and timings |
| Consent today | None |

## Phase 0: stop the harm

Small changes that remove untrue statements, unsupported claims and data leaving the game without a basis. Do these first, as one or two small pull requests.

- [x] Rename "EVALUATION DOSSIER", "Cognitive Assessment Report" and "Candidate Profile:" (`public/locales/en/translation.json` and hi, es, gu) to "Session summary" and "Player".
- [x] Remove the EMPATHY and CREATIVITY tags from the welcome screen and "you leave with a report on how you think". Those two modules are not scored.
- [x] Remove in-play text "analyzing candidate value ranking" and "Logging social evaluation choices".
- [x] The guest screen says "Guest reports are shown once and not saved". They are saved to Postgres and to the browser (`server/index.js:970`; `src/firebase.js:88-92`). Correct the text, or stop saving guest runs.
- [x] The welcome form says "no right or wrong answers" while the description says "it is scored". Keep one true statement.
- [x] Stop storing the rescue choice (child, scientist, engineer) and dialogue choices from puzzle 3; nothing uses them.
- [x] Rename the internal facet names `fluidReasoning`, `visualSpatialMemory`, `sustainedAttention` (`src/utils/scoring.js:18-25`) to `patternTask`, `matchingTask`, `trackingTask` before they are sent anywhere else.

Notes on phase 0 (26 December 2026):

- The guest text was corrected and guest runs are still saved (owner question 2).
- Other untrue statements found and removed: "Increases your score on subsequent systems", "Deducts 5 points per mismatch", "+10 PTS", "Answer all 5 shape patterns" (there are 15), and the telemetry-style log lines about measuring the player.
- The two unscored systems now carry the tag NOT SCORED.
- `scratch/test_wording.mjs` checks every string in all four languages.
- Correction to this plan: the repo does have tests, 11 suites in `scratch/`, run by `scratch/run_all_tests.sh`.

## Phase 1: consent, age and the player's data

Build exactly what sections 4, 5 and 6 of the standard describe:

- [x] Notice screen before the first run, with the two choices and the age question.
- [x] Consent table (additive migration) with the fields in section 4.3.
- [x] "My data": view, download, change sharing, delete.
- [x] `DATA_RETENTION_DAYS` setting (default 365) and a scheduled purge.
- [x] Privacy policy link and contact on the notice screen (ask the owner for the address and contact).

Specific to this game:

- [x] Game-specific line for the notice: "Every click and its timing in each puzzle."
- [x] Runs are also copied to browser localStorage and, if configured, Firestore (`src/firebase.js:88-133`). Find out whether Firestore is configured in production; remove the fallback or cover it in delete and retention.
- [x] The event leaderboard is public and shows usernames (`server/index.js:562-586`). Show handles.

Notes (2026-12-25): Firestore is not configured in production (checked in the live bundle), so the Firestore and localStorage copies were removed. Copies that older versions left in the browser are deleted after the retention period, or at once with "Delete my data". The privacy policy address and contact are the settings `PRIVACY_POLICY_URL` and `PRIVACY_CONTACT`, with a visible placeholder until the owner supplies them. Tests: `scratch/test_consent_and_data.mjs`, `scratch/ui_notice.mjs`.

## Phase 2: trustworthy numbers

Nothing enters the record until it is computed on the server from raw actions (rule 4 of the standard).

- [x] **Score on the server.** `POST /api/assessments` stores `psychometrics` exactly as the browser sends it (`server/index.js:970-977`). Move the formulas in `src/utils/scoring.js:27-47` to the server and compute from the stored action log and per-trial data. Ignore any score the browser sends. _Done: `server/scoring/score.js` replays the log; `src/utils/scoring.js` is gone._
- [x] **Check the log.** Reject or flag a run whose log is impossible: fewer events than the puzzles need, trials faster than the animation allows, times out of order. _Done: an unreadable or empty log is refused (400); a log that could not have happened is stored without results and scores 0. A made-up log that keeps to every rule cannot be told apart from play._
- [x] **Matching formula.** Memory = min(1, 12 ÷ totalMoves), but `totalMoves` counts pair-turns (`src/components/GameScene2D.jsx:342-346`), so the fewest possible is 6 and anyone under 12 gets 100%. Use 6 as the minimum, and count turns across retries (`src/components/PuzzleHUD.jsx:1634-1646` resets them). _Done: 6 ÷ turns, over all decks of the run._
- [x] **Pattern task replays.** 15 fixed items, and the right option is revealed after an error. Record the attempt number; shuffle item order and option positions per run. _Done: the server makes the order and positions (`server/scoring/plan.js`) and counts every started run as an attempt._
- [x] **Tracking task difficulty.** Swap count and speed per trial are not stored (`GameScene2D.jsx:485-506`). Store them so the 10 trials can be described. _Done: stored per trial in the plan and the result._
- [x] **Touch.** Puzzle 1 has mouse handlers only (`GameScene2D.jsx:1482-1485`) and is required to complete. Add touch handlers. _Done, and the whole game now fits a phone. Played end to end by `scratch/ui_play.mjs`._
- [x] The `synthetic` flag is client-supplied (`server/index.js:864`). Remove it or set it on the server. _Done: removed._
- [x] **Contest score.** Replace the fixed 0 with the mean of the three task results as a percentage, out of 100 (owner decision: a plain score, no ranking claim). _Done: rounded to a whole number._

## Phase 3: the Result Record

- [x] Record built and stored with the run (`server/records/`), rule sheet in `docs/RESULT_RECORD_RULES.md`, tests in `scratch/test_result_record.mjs`. _`session.attempt` counts completed runs, as the standard says; earlier unfinished runs are a note. A run whose log could not have happened gets a level-0 record that says only that the player took part, not "Completed the activity", because that could not be confirmed either._

Build the record described in section 7 of the standard, with this content. Write the facts and statement rules into a rule sheet in the repo (`docs/RESULT_RECORD_RULES.md`), with `rulesVersion: 1`.

**Task text**

> The player completed five short puzzles. Three were scored: a pattern task with 15 items, a card-matching task with 6 pairs, and a tracking task with 10 trials.

**Facts**

| id | Label | Value | Out of |
|---|---|---|---|
| `pattern_correct` | Pattern items answered correctly | count | 15 |
| `pairs_found` | Card pairs found | count | 6 |
| `matching_turns` | Turns used in the matching task (fewest possible is 6) | count | |
| `tracking_correct` | Tracking trials answered correctly | count | 10 |
| `puzzles_completed` | Puzzles completed | count | 5 |
| `hints_used` | Hints used | count | |
| `timeouts` | Puzzles that ran out of time | count | 5 |

**Session statements**

| id | Condition | Minimum data | Text |
|---|---|---|---|
| `matching_turns` | all 6 pairs found | task completed | "Completed the matching task in {n} turns; the fewest possible is 6." |
| `pattern_streak` | longest run of correct answers ≥ 5 | 15 items | "Answered {n} pattern items in a row correctly." |
| `hints` | hints ≥ 1 | any | "Used {n} hints." |
| `retries` | a puzzle was retried after a time-out | any | "{n} puzzles were retried after running out of time." |

**Conditions to record:** Touch or mouse, language, hints, time-outs, retries, attempt number.

**Removed from the record, the payloads and anything an employer can open**

- The three percentages shown as "Pattern Reasoning", "Memory Efficiency" and "Attention": show the counts above with task names.
- Any wording about thinking, reasoning ability, memory capacity or attention as properties of the person.
- Puzzle 3 choices are not recorded and not shown.

**How to read this (fixed text):** what the record shows is the task text plus "the counts above are taken from the server's record of the run". What it does not show: "how the player would perform on a different task, on another day, or in a job". Then the standard caution.

## Phase 4: the hosted page

Build section 9 of the standard: `/r/<token>`, `/verify/<recordId>`, the "My data" list with copy-link and PDF, and the withdrawn page.

- [x] `/r/<token>`, `/verify/<recordId>`, the withdrawn page (`server/records/pages.js`, `links.js`) and the "My data" list with copy-link and PDF. Tests: `scratch/test_record_pages.mjs`, `scratch/ui_record.mjs`. _A record that could never be shared (under 18, or age not given) shows as "not found" on the verify page, so its existence is not confirmed. After a delete nothing is kept, so verify says "not found" while the old link says "withdrawn"._
- [x] `ResultsDashboard.jsx` becomes the player's view of the stored record. Add the PDF through the print stylesheet.

## Phase 5: sending it out

Apply section 10 of the standard to both reporters:

- [x] `server/practice/report.js:30-43` and `server/events/report.js:27-45`: apply the three cases. _Done in one place for both: `server/records/payload.js`. Results still waiting in an outbox lose `facets` and `report` when the player turns sharing off._
- [x] Contest score: mean of the three task percentages, out of 100, computed on the server.
- [x] Allowed keys in `data.facets`: patternTask, matchingTask, trackingTask, their counts, hints, completion. Remove the P50 and P90 response times and maximum streak.
- [x] Add `RESULT_RECORD_REPORTING` (default off) and `DATA_RETENTION_DAYS` to `.env.example`, and list them for the deployment session.
- [x] Tests assert the exact payload for the three cases in section 10: adult with consent, adult without, minor or unknown. _`scratch/test_result_payloads.mjs`, with the setting off and on._

## Done when

- [x] Every box in section 12 of the standard is ticked, with a test for each.
- [x] Every box in this plan is ticked.
- [x] A request that posts a perfect `psychometrics` object with an empty log is rejected or scored from the log.
- [x] Puzzle 1 can be completed on a phone.
- [x] Scoring has unit tests.
- [x] The repo's own docs describe the consent step, the record and the new settings.

### Acceptance checks (section 12 of the standard) and their tests

All in `scratch/`.

| Check | Test |
|---|---|
| [x] Notice before the first run, optional box unticked, play works without it | `ui_notice.mjs`, `ui_play.mjs`, `test_consent_and_data.mjs` |
| [x] Consent row stored with version, time, choices, age; visible in My data | `test_consent_and_data.mjs` |
| [x] Minor or unknown age: no link, no `report`, no facets in either payload | `test_result_payloads.mjs`, `test_record_pages.mjs` |
| [x] Adult without employer consent: same payload as a minor | `test_result_payloads.mjs` |
| [x] A forged or altered submission cannot change a fact | `test_result_record.mjs`, `test_trusted_runs.mjs` |
| [x] Record built once; rebuilding the page does not change it | `test_result_record.mjs`, `test_record_pages.mjs` |
| [x] None of the section 8 words, every language | `test_wording.mjs`, `test_result_payloads.mjs` |
| [x] `/r/<token>` "withdrawn" after sharing off, delete, retention | `test_record_pages.mjs` |
| [x] `/verify/<recordId>` shows only game, date, status | `test_record_pages.mjs` |
| [x] Download and delete, signed-in player and guest | `test_consent_and_data.mjs`, `test_result_record.mjs` |
| [x] Retention deletes old runs and records (no free text is stored) | `test_consent_and_data.mjs`, `test_result_record.mjs` |
| [x] No email on any page reachable without signing in | `test_record_pages.mjs`, `test_consent_and_data.mjs` |
| [x] On-screen text agrees with the notice | `test_wording.mjs` (withdrawn statements), `ui_notice.mjs` |

## Questions to put to the owner before or during the work

1. Confirm the contest score: mean of the three task percentages. _Built as proposed; still to be confirmed._
2. Should guest runs be saved at all? If not, the simplest fix is to stop storing them. _Built: saved after the notice, with view, download and delete on the same device. Still the owner's decision._
3. Is Firestore configured in production? _No. The fallback is removed._
