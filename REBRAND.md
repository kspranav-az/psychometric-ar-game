# Escape Theta Rebrand — Progress Checklist

Rebrand from "Psychometric Assessment Game" to **Escape Theta** (spelling: **Zetheta**).
Module names adopt the five-system naming from the reference copy:
Shape Patterns→Pattern Core, Card Memory Match→Memory Vault, Crew Rescue→Crew Comms,
Trajectory Sandbox→Trajectory Lab, Cup Visual Tracker→Signal Tracker.
"Phase" wording → "System".

## Phase 1 — English ✅ DEPLOYED 2026-09-18 (commit 3755ffc, live verified)

- [x] `welcome.title` → Escape Theta
- [x] `welcome.badge` → A ZETHETA RESCUE MISSION
- [x] `welcome.description` → distress-signal copy
- [x] `welcome.phases[0..4].title/description` → five-system names + dump copy
- [x] `welcome.form.meta` → "5 systems ..."
- [x] `welcome.form.loginTitle/loginSubtitle` → Boarding Terminal framing
- [x] `welcome.form.submitLogin/submitGuest` → "Launch Escape Theta"
- [x] `welcome.form.guestSubtitle` → guest report-not-saved note
- [x] `hud.header.title` → ESCAPE THETA
- [x] `hud.header.phaseLabel` → System {{num}}
- [x] `hud.phase.title.*` (+default) → System {{num}}: <name>
- [x] `hud.progress.p5Complete` → All Systems Restored
- [x] `hud.controls.phase5.finishButton` → COMPLETE MISSION
- [x] `hud.skip.confirm` → Skip System {{phase}}?
- [x] `results.phases.*` → System / System 1..5
- [x] `results.skippedPhases.title` → Skipped Systems
- [x] `results.header.shareText` → Escape Theta wording
- [x] `results.grade.unassessed.*` → system wording (No Systems Restored)
- [x] `index.html` title + meta description
- [x] `server/index.js` status strings ×2
- [x] Build passes
- [x] Committed + pushed to staging (commits 3755ffc, 6febb37, 5735d24; remote switched to SSH `git@github.com:kspranav-az/psychometric-ar-game.git` after HTTPS credential was lost from keychain)
- [x] Deployed to VM (escaperoom.zetheta.me)
- [x] Verified live (new copy in served locale JSON, title tag, 200s, no "psychometric"/"PHASE" left)

## Phase 2 — Translations (hi / es / gu) ✅ DEPLOYED 2026-09-18 (commit 6febb37, live verified)

Changed keys (from Phase 1) translated in each locale (37 keys / 42 values per locale):

- [x] `welcome.title` / `welcome.badge` / `welcome.description`
- [x] `welcome.phases[0..4].title/description` — hi/gu transliterate names (पैटर्न कोर, મેમરી વૉલ્ટ…), es translates (Núcleo de Patrones, Bóveda de Memoria, Comunicaciones de Tripulación, Laboratorio de Trayectorias, Rastreador de Señales)
- [x] `welcome.form.meta` / `loginTitle` / `loginSubtitle` / `submitLogin` / `submitGuest` / `guestSubtitle`
- [x] `hud.header.title` (Latin "ESCAPE THETA" in all) / `phaseLabel` / `multiplierTooltip`
- [x] `hud.phase.title.*` — "System" → सिस्टम / Sistema / સિસ્ટમ
- [x] `hud.progress.p5Complete` / `hud.controls.phase5.finishButton` / `hud.skip.confirm`
- [x] `results.header.shareText` (brands Latin) / `results.grade.unassessed.*` / `results.skippedPhases.title` / `results.phases.*`
- [x] Key parity check en == hi == es == gu — 524 leaf keys each, no missing/extra (verified by script)
- [x] Placeholder parity check ({{num}}/{{phase}}/{{label}}/{{desc}}) on all changed keys — no mismatches
- [x] Build passes
- [x] Committed + pushed to staging (pushed together with 3755ffc and 5735d24 via SSH remote)
- [x] Deployed to VM
- [x] Verified live (all 4 locale JSONs serve new copy, landing 200, no "psychometric" in any locale)

### Follow-up notes (non-blocking)

- **Tag inconsistency:** hi and gu `welcome.phases[].tag` were switched to Latin LOGIC/MEMORY/EMPATHY/CREATIVITY/ATTENTION; es kept its localized tags (LÓGICA, MEMORIA…). Decide one convention later.
- **Untouched keys still use old vocabulary** in hi/es/gu (e.g. `hud.phase.description.*`, walkthrough): "module/phase" wording outside the 37 rebranded keys. Full-locale consistency pass is possible follow-up.

## Deliberately unchanged

- `game.*` (already ship/rescue themed), `hud.controls.*`, `hud.hints.*`,
  `hud.walkthrough.*`, `hud.checklist.*`, `hud.patterns`, `hud.radar.*`
- Report keeps assessment framing (`results.header.title` "Cognitive Assessment Report",
  `results.grade.title` "COGNITIVE GRADE") per reference copy
- Server auth messages, DB/container/Firebase/package.json internals, repo name
- ZETHETA wordmark spelling in JSX (already correct spelling)
