# Result Record: rule sheet

`rulesVersion: 1` · evidence level 1 (observed result) · code: `server/records/build.js`, texts: `server/records/text.js`, scoring: `server/scoring/score.js`

A record is built once, on the server, when a run is saved. It is stored in `result_records` and never rebuilt. **Any change to a rule or text on this page applies to new runs only and needs a new `RULES_VERSION`.** The evidence level is raised only by the owner.

## Which runs get a record

| Run | Record |
|---|---|
| All five puzzles completed, log accepted | Level 1: facts and statements |
| Log could not have happened (order, times, missing steps) | Level 0: says only that the player took part. No facts, no statements |
| Not completed | None |

## Task text

> The player completed five short puzzles. Three were scored: a pattern task with 15 items, a card-matching task with 6 pairs, and a tracking task with 10 trials.

## Facts

All are counts from replaying the action log. There are no percentages. Facts marked *context* are background and never a score.

| id | Label | Out of | How it is counted |
|---|---|---|---|
| `pattern_correct` | Pattern items answered correctly | 15 | One answer per item, against the server's answer key |
| `pairs_found` | Card pairs found | 6 | Pairs in the last deck |
| `matching_turns` | Turns used in the matching task (fewest possible is 6) | | Two cards turned = one turn, over all decks, also those lost to the clock |
| `tracking_correct` | Tracking trials answered correctly | 10 | One guess per trial, against the server's swaps |
| `puzzles_completed` | Puzzles completed | 5 | |
| `hints_used` | Hints used | | *context* |
| `timeouts` | Puzzles that ran out of time | 5 | *context*; only the card puzzle has a time limit, so 0 or 1 |

## Session statements

| id | Condition | Minimum data | Text |
|---|---|---|---|
| `matching_turns` | all 6 pairs found | task completed | "Completed the matching task in {n} turns; the fewest possible is 6." |
| `pattern_streak` | longest run of correct answers ≥ 5 | 15 items answered | "Answered {n} pattern items in a row correctly." |
| `hints` | hints ≥ 1 | any | "Used {n} hints." |
| `retries` | a puzzle was retried after a time-out | any | "{n} puzzles were retried after running out of time." |

For n = 1 the singular is used ("Used 1 hint.").

## Conditions

| Field | Rule |
|---|---|
| `interrupted` | More than five minutes between two actions |
| `skipped` | Always 0: a puzzle cannot be skipped |
| `timedOut` | At least one card deck ran out of time |
| `assistanceUsed` | At least one hint |
| `notes` | Touch or mouse, number of hints, decks that ran out of time, decks started again, earlier runs started and not finished |

`session.attempt` is the player's nth **completed** run (as in the standard). Earlier unfinished runs are a note, because their pattern items were seen too. `session.device` and touch/mouse are what the browser reports; every number comes from the server.

## How to read this

- Shows: the task text, then "The counts above are taken from the server's record of the run."
- Does not show: "How the player would perform on a different task, on another day, or in a job."
- Then the standard caution (`RESULT_RECORD_STANDARD.md` section 7.4), word for word.

## Never in a record

The three percentages, times per answer, longest streak as a score, the choices in the story puzzle, an email address, anything the browser claims as a result.

## Contest and practice score

Not part of the record. Mean of pattern correct ÷ 15, 6 ÷ turns, and tracking correct ÷ 10, times 100, rounded.
