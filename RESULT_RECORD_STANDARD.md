# Result Record standard (version 1)

Date: 26 December 2026. Applies to all eight games. Each game repo holds a copy of this file next to its own `RESULT_RECORD_PLAN.md`. If the two disagree, this file wins; tell the owner.

Purpose: every game produces the same kind of document about a finished run, the **Result Record**, in a form that can be shown to the player, to ZeTheta, to Zeckathon and to an employer.

This is a technical standard, not legal advice. The consent wording and all public claims are drafts until independent verification is complete. Do not state anywhere, in the product or in documents, who has or has not reviewed them.

## 1. Three layers

| Layer | Contents | May reach an employer |
|---|---|---|
| 1. Facts | What the player did, as counts with denominators | Yes, when server-verified and the player consented |
| 2. Session statements | Plain sentences about this session, produced by fixed rules | Yes, same conditions |
| 3. Interpretations | Levels, bands, comparisons with other players, skill or trait labels, readiness | No, until the game holds the evidence in section 2 |

Layer 3 items may stay inside the game as game flavour for the player (a title, a badge) if they make no claim about the person. They never enter the Result Record, the result payloads or any page an employer can open.

## 2. Evidence levels

| Level | Name | Requirement | Record may say |
|---|---|---|---|
| 0 | Participation | Completion is recorded | "Completed the activity" |
| 1 | Observed result | This standard is met; facts are server-verified; the game's listed scoring defects are fixed | Facts and session statements |
| 2 | Benchmarked | Level 1; a few hundred real runs; measured consistency between repeat plays; a named comparison group | Comparison with that group |
| 3 | Validated for a stated use | Level 2; a study for that use; a fairness check; a technical manual; independent verification | A claim about that use only |

The level is a constant in the game's configuration. It is raised only by the owner. Every game ships at 0 or 1.

## 3. The nine rules

1. Consent is specific, recorded and revocable (section 4).
2. The player sees the record first; the employer copy is the same document.
3. Under 18 or age unknown: no record is shared and no detailed values are sent (section 5).
4. Only server-verified numbers. Nothing the browser computed or asserted.
5. Every number has its denominator and its conditions.
6. Words describe the session, not the person (section 8).
7. No comparison without a real, named comparison group.
8. The evidence level and the standard caution are printed on the record.
9. The player can correct, delete and withdraw (section 6).

## 4. Consent and notice

### 4.1 When

Before the first run, and again whenever the wording version changes. A returning player with a stored consent of the current version is not asked again but can change it under "My data".

### 4.2 The notice (draft wording, version `2026-12-draft`)

The notice is a standalone screen, not a paragraph inside other text. It is shown in the language the player is using.

> **What this game records**
> Your choices and answers, how long you took, and the kind of device you used. If you sign in, your name and email are kept with your results. [Game-specific line: anything else recorded, such as text you type.]
>
> **Who receives your results**
> If you came from ZeTheta or Zeckathon, your score for this run is sent back to that platform.
>
> **Your choices**
> ☐ I agree to this game recording my play as described above. *(needed to play)*
> ☐ I agree to my Result Record being shown to employers and recruiters through ZeTheta, Zeckathon or a link I share. *(optional)*
>
> You can see, download or delete your data, or change these choices, at any time under "My data". Results are kept for one year. Questions or complaints: [contact].

Rules:

- No box is ticked in advance. The optional box must not block play.
- The notice names every kind of data the game records. If the game records typed text, time away from the tab, or anything not in the list, say so in the game-specific line.
- Nothing on any screen may contradict the notice (for example "results are not saved").
- A link to the privacy policy and to the contact is on the screen.

### 4.3 What is stored

One consent row per player per wording version:

| Field | Meaning |
|---|---|
| `player_id` | The player (including a guest id) |
| `notice_version` | For example `2026-12-draft` |
| `recording` | true (required) |
| `share_employers` | true or false |
| `age_band` | `adult`, `minor` or `unknown` (section 5) |
| `locale` | Language the notice was shown in |
| `recorded_at` | Server time |
| `source` | `game` or `platform` (section 4.4) |

Changes add a new row; old rows are kept so the history can be shown.

### 4.4 Signals from a platform

Employers look in three places: ZeTheta, Zeckathon and the games' own pages. So each game keeps its own consent record. If a launch token or sign-in later carries an age or sharing signal from a platform, the game applies the stricter of the two: sharing is on only if the player agreed in the game, and a platform "minor" signal always wins.

## 5. Age

- Ask one question on the notice screen: "Are you 18 or older?" Yes or No. Do not collect a date of birth.
- No, or no answer: `age_band` is `minor` or `unknown`. Then:
  - the "show to employers" choice is not offered and is stored as false;
  - no Result Record page link is issued and no `report` or detailed values are sent to any platform;
  - the player still gets their own on-screen result.
- From 13 May 2027 Indian law requires verifiable parental consent before processing a child's data at all. That is a separate decision for the owner and is outside this standard; build the age step so a parental-consent step can be added in front of it.

## 6. The player's data

Each game provides, for a signed-in player and for a guest on the same device:

| Action | Effect |
|---|---|
| View | List of runs with their Result Records |
| Download | The player's data as one JSON file |
| Change sharing | Turns `share_employers` on or off; turning it off disables every record link at once |
| Delete | Removes the player's runs, records, free text and consent history, and personal fields from event rows |

Retention: a setting, `DATA_RETENTION_DAYS`, default 365. A scheduled job deletes runs, records and free text older than that. Server and proxy logs that contain IP addresses follow the same limit.

Deleting or withdrawing cannot recall a copy a platform already holds. Until the platforms offer a delete call, the record sent to them stays small (section 10) and the game-hosted page is the copy that can be switched off.

## 7. The Result Record

### 7.1 Built once, on the server

- Built when a run completes, from stored raw actions and the server's own answer key or rules.
- Stored with the run. Never rebuilt with different rules: a rule change applies to new runs and bumps `rulesVersion`.
- A run whose numbers cannot be verified gets a level-0 record (participation only).

### 7.2 Data form

```jsonc
{
  "schema": "result-record/1",
  "recordId": "rr_…",                 // random, unguessable
  "game": "spot-the-phish",
  "rulesVersion": "1",
  "evidenceLevel": 1,
  "player": { "displayName": "…" },    // never email
  "session": {
    "mode": "practice" | "contest",
    "occurredAt": "2026-12-26T10:15:00Z",
    "durationSeconds": 340,
    "language": "en",
    "device": "desktop" | "mobile",
    "attempt": 2,                       // nth completed run of this game by this player
    "contentVersion": "…"               // question set, snippet bank, scenario, pack
  },
  "task": "Two or three fixed sentences describing the task.",
  "facts": [
    { "id": "phish_identified", "label": "Phishing messages identified", "value": 9, "outOf": 12 },
    { "id": "median_seconds", "label": "Median time per message", "value": 14, "unit": "seconds", "context": true }
  ],
  "statements": [
    { "id": "false_alarms", "text": "Flagged 4 of 12 genuine messages as phishing." }
  ],
  "conditions": {
    "interrupted": false,
    "skipped": 0,
    "timedOut": false,
    "assistanceUsed": false,
    "notes": []
  },
  "howToRead": {
    "shows": "…",
    "doesNotShow": "…",
    "caution": "<standard caution>"
  },
  "sharing": { "employers": true, "noticeVersion": "2026-12-draft", "recordedAt": "…" }
}
```

- `context: true` marks a fact shown for background and never used as a score.
- Facts are counts wherever possible. A percentage is allowed only next to its count and only when the denominator is at least 10.
- At most 12 facts and 5 statements on the page. More may be kept in storage.

### 7.3 Session statements

Each statement comes from a rule written down in the game's rule sheet:

| Part | Example |
|---|---|
| id | `false_alarms` |
| Condition | genuine messages flagged ≥ 3 |
| Minimum data | 12 genuine messages answered |
| Text | "Flagged {n} of {m} genuine messages as phishing." |

- The text states what happened, with numbers. No adjectives about the player.
- If the minimum is not met the statement is not produced.
- Statements are fixed strings with numbers filled in. No generated prose.

### 7.4 The standard caution

Printed on every record, in the record's language:

> This is a record of one session on a specific task. It is not a validated assessment and does not measure ability, personality or suitability for a role. It should not be the sole basis for any decision about a person.

## 8. Wording rules

Allowed: "In this session…", "identified n of m", "completed", "used", "chose", "took".

Not allowed in a Result Record, a result payload, or any page an employer can open:

- Words about the person: is, tends to be, has a tendency, strength, weakness, talent, potential, aptitude, ability, skill level, proficiency.
- Clinical or psychological vocabulary: cognitive, neural, psychometric, personality, trait, bias, empathy, creativity, emotional, impulse, attention span, intelligence, IQ, EQ.
- Hiring vocabulary: job-ready, readiness, hire, hiring signal, shortlist, candidate quality, employable, recommended.
- Comparisons: percentile, top, above or below average, better than, benchmark, rank (a contest standing shown inside the contest is fine).
- Unsupported claims: validated, scientifically, calibrated, proven, predicts.

The same list applies to landing pages and marketing text inside the game.

## 9. The hosted page

| Address | Who can open it | Shows |
|---|---|---|
| `/r/<token>` | Anyone holding the link | The Result Record page |
| `/verify/<recordId>` | Anyone | Game, date, and one of: valid, withdrawn, not found. Nothing else |
| "My data" | The player | Their records, with a button to copy the link or download a PDF |

- `<token>` is signed by the server and tied to one record. It is issued only when `share_employers` is true and `age_band` is `adult`.
- The page checks consent on every request. If sharing is off, the record is deleted, or retention has passed, it returns the "withdrawn" page.
- The page is marked not to be indexed by search engines and sets no tracking.
- PDF: a print stylesheet on the same page. Do not add a server-side PDF library unless the game already has one.
- Layout order: header, task, facts, session statements, conditions, how to read this, footer (sharing statement, verify link, contact). Same order in every game.
- The page is shown in the language of the run, with English as the fallback.

## 10. Sending to ZeTheta and Zeckathon

Both result calls keep their current required fields. The `data` field changes by case:

| Case | `score`, `maxScore`, `completed`, `durationSeconds`, `occurredAt`, `activity` | `data.game`, `data.eventId` | `data.facets` | `data.report` |
|---|---|---|---|---|
| Adult, agreed to employer sharing | sent | sent | sent, facts only (no layer-3 values) | sent |
| Adult, did not agree | sent | sent | not sent | not sent |
| Minor or age unknown | sent | sent | not sent | not sent |

`data.report` is the data form in section 7.2 with two additions:

```jsonc
"reportUrl": "https://<game host>/r/<token>",
"verifyUrl": "https://<game host>/verify/<recordId>"
```

- Keep `data` under 16 KB.
- Never include an email, typed text, or an IP address in `data`.
- `data.facets` must not contain any layer-3 value (category, band, level, readiness, trait or bias flag). Remove those keys; do not rename them.
- The reporting code path is unchanged otherwise: same retry rules, same idempotency.
- Until the platforms confirm how they treat `data.report`, sending it is behind a setting, `RESULT_RECORD_REPORTING`, default off. The hosted page and "My data" do not depend on that setting.

## 11. Public pages

- Leaderboards and standings show a display handle. Never an email. A real name only if the player chose it as their display name.
- Share pages and share images are created only when the player asks for one, and carry the same caution in short form: "Record of one session. Not a validated assessment."
- No public page lists players without a session, unless it is a contest standing with handles.

## 12. Acceptance checks for every game

- [ ] Notice screen shown before the first run; optional box unticked by default; play works without it.
- [ ] Consent row stored with version, time, choices and age band; visible under "My data".
- [ ] Minor or unknown age: no record link, no `report`, no facets in either payload (test asserts the payload).
- [ ] Adult without employer consent: same payload as a minor.
- [ ] A forged or altered submission cannot change any fact in the record (test with a modified request).
- [ ] Record built once and stored; rebuilding the page does not change it.
- [ ] Record contains none of the words in section 8 (automated test over all strings in every shipped language).
- [ ] `/r/<token>` returns "withdrawn" after sharing is turned off, after delete, and after retention.
- [ ] `/verify/<recordId>` reveals nothing beyond game, date and status.
- [ ] Download and delete work for a signed-in player and for a guest.
- [ ] Retention job deletes old runs, records and free text.
- [ ] No email on any page reachable without signing in.
- [ ] On-screen text agrees with the notice.

## 13. Working rules for the game agents

1. No AI attribution in commits or pull requests.
2. Branch flow is `feature/* → main → production`. Nothing is committed directly on `production`. A merge to `production` is a deploy request and needs the owner's go-ahead.
3. Push only with the owner's go-ahead. Never force-push `main` or `production`.
4. Do not touch the VM or its env files. New settings go into `.env.example` with safe defaults, and are listed for the deployment session.
5. Database changes are additive migrations. Take a backup before any migration that moves or deletes data.
6. No secrets in git, logs or documents.
7. Do not state who reviewed the wording or scoring rules.
8. Work phase by phase. After each phase, run the tests and report to the owner before starting the next.
