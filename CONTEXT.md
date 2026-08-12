# Project Context

## What This Is

A browser-based **gamified psychometric assessment platform**. Users complete five interactive puzzle phases while the system records behavioral telemetry, then generates a cognitive/personality report with career recommendations.

> **Clarification on naming:** Files and documents refer to an "AR" escape room, but the actual implementation is a **2D HTML5 Canvas + React web app** with no AR/VR, camera, or sensor usage.

---

## Quick Facts

| Item | Value |
|------|-------|
| Stack | React 18, Vite, HTML5 Canvas, Node.js, Express, PostgreSQL |
| Auth | SHA-256 hashed passwords via `/api/auth/*` |
| Persistence | PostgreSQL → Firebase Firestore → LocalStorage |
| Tests | Playwright (`scratch/verify_puzzles.js`) |
| Deployment | Docker + Docker Compose; Render config present (`render.yaml`) |

---

## Puzzle Sequence

Phases run in this order: `2 → 4 → 3 → 1 → 5`

| Phase | Internal Puzzle | Gameplay | Measures |
|-------|-----------------|----------|----------|
| 1 | `puzzle2` | Shape pattern prediction | Logic, conscientiousness |
| 2 | `puzzle4` | 12-card memory match | Working memory, attention |
| 3 | `puzzle3` | Crew rescue dialogue + prioritization | Empathy, EQ |
| 4 | `puzzle1` | Physics trajectory sandbox | Creativity, spatial planning |
| 5 | `puzzle5` | Cup/ball tracking | Attention, composure |

Sequence is defined in `src/App.jsx`:
```js
export const PUZZLE_SEQUENCE = [2, 4, 3, 1, 5];
```

---

## Key Files

| File | Responsibility |
|------|----------------|
| `src/App.jsx` | App orchestrator, state initialization, puzzle completion lifecycle |
| `src/components/GameScene2D.jsx` | Canvas rendering and per-puzzle input handling |
| `src/components/PuzzleHUD.jsx` | Controls, timers, walkthrough, HUD, phase transitions |
| `src/components/WelcomeScreen.jsx` | Login / register screen |
| `src/components/ResultsDashboard.jsx` | Final report with radar chart and benchmarks |
| `src/utils/telemetry.js` | Behavioral event logging |
| `src/utils/scoring.js` | Telemetry → psychometric trait scores |
| `src/firebase.js` | Save pipeline with Postgres/Firebase/LocalStorage fallbacks |
| `server/index.js` | Express API, auth, assessment writes, DB schema init |
| `sidecar.conf` | nginx config for static + `/api` proxy |

---

## Local Development

Frontend dev server proxies `/api` to `localhost:5000`:
```js
// vite.config.js
proxy: {
  '/api': {
    target: 'http://localhost:5000',
    changeOrigin: true,
    secure: false
  }
}
```

Run backend:
```bash
cd server
npm install
npm start
```

Run frontend:
```bash
npm install
npm run dev
```

---

## Environment Variables

Frontend (Vite):
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Backend:
- `DATABASE_URL` (preferred)
- Or `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
- `PORT` (default 5000)

---

## Testing & Debugging

- Playwright E2E: `scratch/verify_puzzles.js`
- Autosolve shortcut: append `?autosolve=true` to URL
- Bypass welcome screen: append `?bypass=true`
- Direct puzzle: append `?puzzle=N` (1–5)

---

## Known Gaps

- No `README.md` exists.
- `render.yaml` references `Dockerfile.prod` which does not exist.
- No test command is wired into `package.json`.
- "AI-powered" / "AR" branding does not match the actual 2D heuristic implementation.
- Components `GameScene2D.jsx` and `PuzzleHUD.jsx` are very large and mix rendering, physics, and game logic.
- Pattern data (`PATTERNS`) is duplicated across components.
- Password hashing uses SHA-256, not bcrypt/Argon2.
