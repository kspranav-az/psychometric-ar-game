# Escape Theta Rebrand — Progress Checklist

Rebrand from "Psychometric Assessment Game" to **Escape Theta** (spelling: **Zetheta**).
Module names adopt the five-system naming from the reference copy:
Shape Patterns→Pattern Core, Card Memory Match→Memory Vault, Crew Rescue→Crew Comms,
Trajectory Sandbox→Trajectory Lab, Cup Visual Tracker→Signal Tracker.
"Phase" wording → "System".

## Phase 1 — English

- [ ] `welcome.title` → Escape Theta
- [ ] `welcome.badge` → A ZETHETA RESCUE MISSION
- [ ] `welcome.description` → distress-signal copy
- [ ] `welcome.phases[0..4].title/description` → five-system names + dump copy
- [ ] `welcome.form.meta` → "5 systems ..."
- [ ] `welcome.form.loginTitle/loginSubtitle` → Boarding Terminal framing
- [ ] `welcome.form.submitLogin/submitGuest` → "Launch Escape Theta"
- [ ] `welcome.form.guestSubtitle` → guest report-not-saved note
- [ ] `hud.header.title` → ESCAPE THETA
- [ ] `hud.header.phaseLabel` → System {{num}}
- [ ] `hud.phase.title.*` (+default) → System {{num}}: <name>
- [ ] `hud.progress.p5Complete` → All Systems Restored
- [ ] `hud.controls.phase5.finishButton` → COMPLETE MISSION
- [ ] `hud.skip.confirm` → Skip System {{phase}}?
- [ ] `results.phases.*` → System / System 1..5
- [ ] `results.skippedPhases.title` → Skipped Systems
- [ ] `results.header.shareText` → Escape Theta wording
- [ ] `index.html` title + meta description
- [ ] `server/index.js` status strings ×2
- [ ] Build passes
- [ ] Committed + pushed to staging
- [ ] Deployed to VM (escaperoom.zetheta.me)
- [ ] Verified live (new bundle hash, 200s)

## Phase 2 — Translations (hi / es / gu)

Changed keys (from Phase 1) translated in each locale:

- [ ] `welcome.title`
- [ ] `welcome.badge`
- [ ] `welcome.description`
- [ ] `welcome.phases[0..4].title/description`
- [ ] `welcome.form.meta`
- [ ] `welcome.form.loginTitle/loginSubtitle`
- [ ] `welcome.form.submitLogin/submitGuest`
- [ ] `welcome.form.guestSubtitle`
- [ ] `hud.header.title`
- [ ] `hud.header.phaseLabel`
- [ ] `hud.phase.title.*`
- [ ] `hud.progress.p5Complete`
- [ ] `hud.controls.phase5.finishButton`
- [ ] `hud.skip.confirm`
- [ ] `results.phases.*`
- [ ] `results.skippedPhases.title`
- [ ] `results.header.shareText`
- [ ] Key parity check en == hi == es == gu (427 keys each)
- [ ] Build passes
- [ ] Committed + pushed to staging
- [ ] Deployed to VM
- [ ] Verified live

## Deliberately unchanged

- `game.*` (already ship/rescue themed), `hud.controls.*`, `hud.hints.*`,
  `hud.walkthrough.*`, `hud.checklist.*`, `hud.patterns`, `hud.radar.*`
- Report keeps assessment framing (`results.header.title` "Cognitive Assessment Report",
  `results.grade.title` "COGNITIVE GRADE") per reference copy
- Server auth messages, DB/container/Firebase/package.json internals, repo name
- ZETHETA wordmark spelling in JSX (already correct spelling)
