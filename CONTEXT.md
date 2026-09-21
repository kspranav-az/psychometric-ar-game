# Project Context

## What This Is

A browser-based **gamified psychometric assessment platform**, branded **Escape Theta — A Zetheta Rescue Mission**. Users board a drifting ship, restore five interactive systems while the game records behavioral telemetry, then receive a cognitive/personality report with benchmark comparisons.

> **Naming history:** the project was originally the "Psychometric Assessment Game" (files, DB, containers still carry `psychometric-ar-game` names — internal identifiers were deliberately left unchanged). In Sept 2026 the UI copy was rebranded to "Escape Theta"; see `REBRAND.md` for the full checklist and follow-ups.
>
> **Clarification on "AR":** older files/documents refer to an "AR" escape room, but the actual implementation is a **2D HTML5 Canvas + React web app** with no AR/VR, camera, or sensor usage.

---

## Quick Facts

| Item | Value |
|------|-------|
| Stack | React 18, Vite, HTML5 Canvas, Node.js, Express, PostgreSQL |
| Auth | SHA-256 hashed passwords via `/api/auth/*` |
| Persistence | PostgreSQL → Firebase Firestore → LocalStorage |
| i18n | i18next + http-backend; 4 locales: `en`, `hi`, `es`, `gu` (524 leaf keys each, key parity enforced) |
| Tests | Playwright (`scratch/verify_puzzles.js`) |
| Live URL | https://escaperoom.zetheta.me (Cloudflare flexible → GCP VM `escaperoom`, asia-south1-c, project `promptwars-497703`) |
| Deployment | VM runs `docker compose up --build -d` (postgres + backend + nginx sidecar on :8080); local mirror via `docker-compose.local.yml` |

---

## The Five Systems (UI order)

Internal puzzle keys are unchanged from the original build; only display copy was rebranded. Display order is still `2 → 4 → 3 → 1 → 5` (defined by `PUZZLE_SEQUENCE` in `src/App.jsx`):

| System (UI) | Internal Puzzle | Gameplay | Measures |
|-------------|-----------------|----------|----------|
| 1 — Pattern Core | `puzzle2` | Shape pattern prediction | Logic, conscientiousness |
| 2 — Memory Vault | `puzzle4` | 12-card memory match | Working memory, attention |
| 3 — Crew Comms | `puzzle3` | Crew rescue dialogue + prioritization | Empathy, EQ |
| 4 — Trajectory Lab | `puzzle1` | Physics trajectory sandbox | Creativity, spatial planning |
| 5 — Signal Tracker | `puzzle5` | Cup/ball tracking | Attention, composure |

---

## Key Files

| File | Responsibility |
|------|----------------|
| `src/App.jsx` | App orchestrator, state initialization, puzzle completion lifecycle |
| `src/components/GameScene2D.jsx` | Canvas rendering and per-puzzle input handling |
| `src/components/PuzzleHUD.jsx` | Controls, timers, walkthrough, HUD, phase transitions |
| `src/components/WelcomeScreen.jsx` | Landing / login / register / guest screen |
| `src/components/ResultsDashboard.jsx` | Final report with radar chart and benchmarks |
| `src/utils/telemetry.js` | Behavioral event logging |
| `src/utils/scoring.js` | Telemetry → psychometric trait scores |
| `src/firebase.js` | Save pipeline with Postgres/Firebase/LocalStorage fallbacks |
| `src/i18n.js` | i18next config (fallback `en`, cache-bust `v=2`) |
| `server/index.js` | Express API, auth, assessment writes, DB schema init |
| `sidecar.conf` | nginx config for static + `/api` proxy (single exposed port in compose) |
| `REBRAND.md` | Escape Theta rebrand checklist + follow-up notes |

UI copy lives in `public/locales/{en,hi,es,gu}/translation.json` — always edit all four together (key + placeholder parity).

---

## Local Development

Full stack via Docker (recommended):
```bash
docker compose -f docker-compose.local.yml up --build
# frontend → http://localhost:5173, backend API proxied, postgres on host :5433
# (host 5432 is taken by another local stack — do not change the mapping)
```

Manual dev:
```bash
cd server && npm install && npm start   # API on :5000
npm install && npm run dev              # Vite dev server, proxies /api → :5000
```

Frontend dev server proxies `/api` to `localhost:5000` (`vite.config.js`).

---

## Deployment to the VM

```bash
# from project root — mirror source (excludes node_modules/dist/.git/.env*)
rsync -az --delete --exclude node_modules --exclude dist --exclude .git \
  --exclude '.env*' --exclude 'scratch/*.png' -e ssh ./ \
  pranav@escaperoom.asia-south1-c.promptwars-497703:~/psychometric-ar-game/

# rebuild + restart on the VM
ssh pranav@escaperoom.asia-south1-c.promptwars-497703 \
  'cd ~/psychometric-ar-game && docker compose up --build -d --remove-orphans'
```

The SSH alias works because of `gcloud compute config-ssh --project promptwars-497703`. Git remote is SSH: `git@github.com:kspranav-az/psychometric-ar-game.git` (HTTPS credential was removed from the macOS keychain; branch `staging`).

Verification after deploy: check `https://escaperoom.zetheta.me/` (200), the served locale JSONs (`/locales/en/translation.json` etc.), and that the JS bundle hash in the HTML matches the local build.

---

## Environment Variables

Frontend (Vite):
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`

Backend:
- `DATABASE_URL` (preferred), or `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`
- `PORT` (default 5000)

---

## Testing & Debugging

- Playwright E2E: `scratch/verify_puzzles.js`
- Autosolve shortcut: append `?autosolve=true` to URL
- Bypass welcome screen: append `?bypass=true`
- Direct puzzle: append `?puzzle=N` (1–5)

---

## UI Feature Status (deliberate disables, easy to restore)

- **LinkedIn share + Print buttons** — removed from report header (commit `7f2ed8f`)
- **Email report section** — commented out on report page (commit `98d8cf4`)
- **Skip level button** — commented out in puzzle HUD (commit `2bf310c`)

---

## Known Gaps

- No `README.md` exists.
- `render.yaml` references `Dockerfile.prod` which does not exist (deployment is the GCP VM, not Render).
- No test command is wired into `package.json`.
- Internal identifiers (DB name `psychometric`, container names, repo name) still use the old branding — changing `POSTGRES_DB` would orphan the existing volume data.
- Locale tags (`LOGIC`/`MEMORY`/…) are Latin in en/hi/gu but Spanish in es; some untouched keys in hi/es/gu still use old module/phase vocabulary (see `REBRAND.md` follow-ups).
- Components `GameScene2D.jsx` and `PuzzleHUD.jsx` are very large and mix rendering, physics, and game logic.
- Pattern data (`PATTERNS`) is duplicated across components.
- Password hashing uses SHA-256, not bcrypt/Argon2.
