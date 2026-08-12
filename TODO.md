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
