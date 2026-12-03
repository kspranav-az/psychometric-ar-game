import express from 'express';
import cors from 'cors';
import pg from 'pg';
import dotenv from 'dotenv';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import Redis from 'ioredis';
import {
  SessionService,
  RedisSessionStore,
  InMemorySessionStore,
} from './auth/session.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { createZethetaStrategy } from './auth/zetheta.js';
import { createOAuthStrategy } from './auth/oauth.js';
import { verifyIdToken } from './auth/oauthVerify.js';
import { createJwtHandoffStrategy } from './auth/jwtHandoff.js';
import { createAuthRouter } from './auth/routes.js';
import { createEventProvisioning } from './events/provisioning.js';
import { createRateLimiter, rateLimitMiddleware } from './events/rateLimit.js';
import { buildScoreProfile, isRunCompleted } from './events/scoreProfile.js';
import { assembleReport, reportOnce, createReportDrain } from './events/report.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// ── Auth configuration ───────────────────────────────────────────────────────
const AUTH_MODE = process.env.AUTH_MODE || 'zetheta'; // 'zetheta' | 'local' | 'oauth'
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const SESSION_NAME = process.env.SESSION_NAME || 'auth.sid';
const SESSION_MAX_AGE_MS = Number(process.env.SESSION_MAX_AGE_MS || 30 * 24 * 60 * 60 * 1000);
const ZETHETA_API_URL = process.env.ZETHETA_API_URL || 'https://www.zetheta.com/wp-json/promptwar/v1/user';
const AUTH_LOGIN_REDIRECT = process.env.AUTH_LOGIN_REDIRECT || '/';
const AUTH_LOGOUT_REDIRECT = process.env.AUTH_LOGOUT_REDIRECT || '/login';
const REDIS_URL = process.env.REDIS_URL || '';
const MOCK_MODE = process.env.MOCK_MODE === 'true'; // explicit dev-only flag

// OAuth mode (AUTH_MODE=oauth) configuration — all required when the mode is on
const OAUTH_CONFIG = AUTH_MODE === 'oauth' ? {
  clientId: process.env.OAUTH_CLIENT_ID || '',
  clientSecret: process.env.OAUTH_CLIENT_SECRET || '',
  authorizationUrl: process.env.OAUTH_AUTHORIZATION_URL || '',
  tokenUrl: process.env.OAUTH_TOKEN_URL || '',
  jwksUrl: process.env.OAUTH_JWKS_URL || '',
  redirectUri: process.env.OAUTH_REDIRECT_URI || '',
  issuer: process.env.OAUTH_ISSUER || '',
  audience: process.env.OAUTH_AUDIENCE || '',
} : null;

// Event mode (Zeckathon) configuration — required for event features to activate.
// Boot POLICY (deliberate deviation from the auth fail-fast rule): warn, don't
// fail — production must keep booting before Zeckathon issues keys; the event
// endpoints return 503 when unconfigured.
const ZECKATHON_RESULTS_URL = process.env.ZECKATHON_RESULTS_URL || 'https://www.zeckathon.com/api/games/round-results';
const ZECKATHON_API_KEY = process.env.ZECKATHON_API_KEY || '';
const EVENT_PROVISIONING_KEY_HASHES = (process.env.EVENT_PROVISIONING_API_KEYS || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const HANDOFF_CONFIG = {
  jwksUrl: process.env.JWT_HANDOFF_JWKS_URL || '',
  issuer: process.env.JWT_HANDOFF_ISSUER || '',
  audience: process.env.JWT_HANDOFF_AUDIENCE || '',
};
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'https://escaperoom.zetheta.me';
const eventModeConfigured = () => (
  HANDOFF_CONFIG.jwksUrl && HANDOFF_CONFIG.issuer && HANDOFF_CONFIG.audience
  && ZECKATHON_API_KEY && EVENT_PROVISIONING_KEY_HASHES.length > 0
);
if (!eventModeConfigured()) {
  console.warn('⚠️ Event mode (Zeckathon) not fully configured — event endpoints will 503 until JWT_HANDOFF_* / ZECKATHON_* / EVENT_PROVISIONING_API_KEYS are set.');
}
// Zeckathon score-report drain: 30 s ticks over pending_reports, exponential
// backoff, at-least-once delivery (Zeckathon dedupes by launch_id — §8).
const reportDrain = createReportDrain({
  getPool: () => pool,
  resultsUrl: ZECKATHON_RESULTS_URL,
  apiKey: ZECKATHON_API_KEY,
});
reportDrain.start();

// Boot check (production): fail fast on missing critical configuration
if (IS_PRODUCTION) {
  const missing = [];
  if (!SESSION_SECRET || SESSION_SECRET.length < 32) missing.push('SESSION_SECRET (min 32 chars)');
  if (!process.env.ZETHETA_API_URL) missing.push('ZETHETA_API_URL');
  if (!REDIS_URL) missing.push('REDIS_URL');
  if (OAUTH_CONFIG) {
    for (const [envName, value] of Object.entries({
      OAUTH_CLIENT_ID: OAUTH_CONFIG.clientId,
      OAUTH_CLIENT_SECRET: OAUTH_CONFIG.clientSecret,
      OAUTH_AUTHORIZATION_URL: OAUTH_CONFIG.authorizationUrl,
      OAUTH_TOKEN_URL: OAUTH_CONFIG.tokenUrl,
      OAUTH_JWKS_URL: OAUTH_CONFIG.jwksUrl,
      OAUTH_REDIRECT_URI: OAUTH_CONFIG.redirectUri,
      OAUTH_ISSUER: OAUTH_CONFIG.issuer,
      OAUTH_AUDIENCE: OAUTH_CONFIG.audience,
    })) {
      if (!value) missing.push(envName);
    }
  }
  if (missing.length > 0) {
    console.error(`❌ Fatal: missing required production environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
}
if (OAUTH_CONFIG && !REDIS_URL) {
  console.error('❌ Fatal: AUTH_MODE=oauth requires REDIS_URL (pending OAuth state is stored in Redis).');
  process.exit(1);
}
if (!SESSION_SECRET) {
  console.warn('⚠️ SESSION_SECRET not set; using insecure development secret. Set SESSION_SECRET in production.');
}

const sessionConfig = {
  name: SESSION_NAME,
  secret: SESSION_SECRET || 'dev-only-insecure-session-secret',
  maxAgeMs: SESSION_MAX_AGE_MS,
  secure: IS_PRODUCTION, // Secure cookies only over HTTPS in production
  sameSite: 'Lax',
  domain: process.env.SESSION_DOMAIN || undefined,
  path: '/',
};

// ── Session store (Redis in production / when configured; in-memory otherwise)
let sessionStore;
let redis = null;
if (REDIS_URL) {
  redis = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 2,
    commandTimeout: 3000, // a hung Redis must reject, not block forever (fail closed)
    connectTimeout: 5000,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  redis.on('error', (err) => console.error('❌ Redis error:', err.message));
  redis.on('connect', () => console.log('✅ Connected to Redis session store.'));
  sessionStore = new RedisSessionStore(redis);
} else {
  if (IS_PRODUCTION) {
    console.error('❌ Fatal: REDIS_URL is required in production.');
    process.exit(1);
  }
  console.warn('⚠️ REDIS_URL not set; using in-memory session store (development only).');
  sessionStore = new InMemorySessionStore();
}

const sessionService = new SessionService(sessionStore, sessionConfig);
const { requireAuth, optionalAuth } = createAuthMiddleware(sessionService, { production: IS_PRODUCTION });

// Zeckathon jwt-handoff strategy (event mode launch tokens). Inert until the
// launch route is called; the route 503s when event mode is unconfigured.
const jwtHandoff = createJwtHandoffStrategy({
  redis,
  handoffConfig: HANDOFF_CONFIG,
  verifyIdToken,
});

// ── PostgreSQL ───────────────────────────────────────────────────────────────
const pgHost = process.env.POSTGRES_HOST;
const pgPort = process.env.POSTGRES_PORT || '5432';
const pgUser = process.env.POSTGRES_USER;
const pgPassword = process.env.POSTGRES_PASSWORD;
const pgDb = process.env.POSTGRES_DB;

let databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && pgHost && pgUser && pgPassword && pgDb) {
  databaseUrl = `postgresql://${pgUser}:${pgPassword}@${pgHost}:${pgPort}/${pgDb}`;
}

let pool = null;
const mockUsers = new Map();

async function connectWithRetry(retries = 2, delay = 1000) {
  const { Pool } = pg;
  const tempPool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 2000,
  });

  for (let i = 0; i < retries; i++) {
    try {
      const res = await tempPool.query('SELECT NOW()');
      console.log('✅ Connected to PostgreSQL successfully at', res.rows[0].now);
      pool = tempPool;
      await initDb();
      return;
    } catch (err) {
      console.error(`⚠️ PostgreSQL connection attempt ${i + 1} failed:`, err.message);
      if (i < retries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  console.error('❌ Could not connect to PostgreSQL. Operating in mock mode.');
  pool = null;
  try { await tempPool.end(); } catch (e) {}
}

if (databaseUrl) {
  connectWithRetry();
} else {
  console.warn('⚠️ DATABASE_URL environment variable is missing.');
  console.warn('The server will operate in dry-run/mock mode.');
}

// Hash helper (local mode only)
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// ── User repository (shared by local mode and the zetheta strategy) ──────────
async function findUserByCompanyUserId(companyUserId) {
  if (!pool) return null;
  const result = await pool.query('SELECT username, role FROM users WHERE company_user_id = $1', [companyUserId]);
  return result.rows[0] || null;
}

async function updateLastLogin(username, when) {
  if (!pool) return;
  await pool.query('UPDATE users SET last_login_at = $2 WHERE username = $1', [username, when]);
}

async function createUser({ companyUserId, username, email, role }) {
  if (!pool) throw new Error('Database unavailable.');
  // Preferred username is the display name; fall back to a suffixed form on conflict.
  const attempt = await pool.query(
    `INSERT INTO users (username, password, company_user_id, email, role, last_login_at)
     VALUES ($1, NULL, $2, $3, $4, CURRENT_TIMESTAMP)
     ON CONFLICT (username) DO NOTHING
     RETURNING username, role`,
    [username, companyUserId, email, role]
  );
  if (attempt.rows.length > 0) return attempt.rows[0];
  const fallback = `${username} (${companyUserId})`;
  const result = await pool.query(
    `INSERT INTO users (username, password, company_user_id, email, role, last_login_at)
     VALUES ($1, NULL, $2, $3, $4, CURRENT_TIMESTAMP)
     ON CONFLICT (username) DO NOTHING
     RETURNING username, role`,
    [fallback, companyUserId, email, role]
  );
  if (result.rows.length === 0) throw new Error(`Could not allocate username for ${companyUserId}`);
  return result.rows[0];
}

// ── OIDC user repository (oauth mode) ─────────────────────────────────────────
async function findUserByOidc(issuer, sub) {
  if (!pool) return null;
  const result = await pool.query(
    'SELECT username, role FROM users WHERE oidc_issuer = $1 AND oidc_sub = $2',
    [issuer, sub]
  );
  return result.rows[0] || null;
}

async function findUserByEmail(email) {
  if (!pool) return null;
  const result = await pool.query(
    'SELECT username, role, oidc_issuer, oidc_sub FROM users WHERE email = $1 ORDER BY created_at LIMIT 1',
    [email]
  );
  return result.rows[0] || null;
}

// Link-on-email: attach this OIDC identity to an existing row matched by email.
// Refuses to steal a row that already has a different OIDC identity.
async function attachOidcToUser({ email, issuer, sub }) {
  const existing = await findUserByEmail(email);
  if (!existing) return null;
  if (existing.oidc_issuer && existing.oidc_sub && (existing.oidc_issuer !== issuer || existing.oidc_sub !== sub)) {
    throw new Error(`Email ${email} is already linked to a different OIDC identity.`);
  }
  const result = await pool.query(
    `UPDATE users SET oidc_issuer = $2, oidc_sub = $3, last_login_at = CURRENT_TIMESTAMP
     WHERE username = $1 RETURNING username, role`,
    [existing.username, issuer, sub]
  );
  return result.rows[0] || null;
}

async function createOidcUser({ issuer, sub, username, email, role = 'student' }) {
  if (!pool) throw new Error('Database unavailable.');
  const name = String(username || email || `oidc-${sub}`).slice(0, 255);
  const attempt = await pool.query(
    `INSERT INTO users (username, password, oidc_issuer, oidc_sub, email, role, last_login_at)
     VALUES ($1, NULL, $2, $3, $4, $5, CURRENT_TIMESTAMP)
     ON CONFLICT (username) DO NOTHING
     RETURNING username, role`,
    [name, issuer, sub, email, role]
  );
  if (attempt.rows.length > 0) return attempt.rows[0];
  const fallback = `${name} (${sub})`.slice(0, 255);
  const result = await pool.query(
    `INSERT INTO users (username, password, oidc_issuer, oidc_sub, email, role, last_login_at)
     VALUES ($1, NULL, $2, $3, $4, $5, CURRENT_TIMESTAMP)
     ON CONFLICT (username) DO NOTHING
     RETURNING username, role`,
    [fallback, issuer, sub, email, role]
  );
  if (result.rows.length === 0) throw new Error(`Could not allocate username for oidc:${sub}`);
  return result.rows[0];
}

// Map OIDC claims to an internal user: reuse the (issuer, sub) row if present,
// otherwise link-on-email to an existing account, otherwise create a new row.
async function mapOidcClaimsToUser(claims) {
  const issuer = claims.iss;
  const sub = claims.sub;
  const email = typeof claims.email === 'string' && claims.email.length > 0 ? claims.email : null;
  const username = claims.name || claims.preferred_username
    || (email ? email.split('@')[0] : `user-${String(sub).slice(0, 24)}`);

  const existing = await findUserByOidc(issuer, sub);
  if (existing) {
    await updateLastLogin(existing.username, new Date());
    return existing;
  }
  if (email) {
    const attached = await attachOidcToUser({ email, issuer, sub });
    if (attached) return attached;
  }
  return createOidcUser({ issuer, sub, username, email, role: 'student' });
}

// ── Schema (with migration for the auth columns) ─────────────────────────────
async function initDb() {
  if (!pool) return;
  const createUsersTable = `
    CREATE TABLE IF NOT EXISTS users (
      username VARCHAR(255) PRIMARY KEY,
      password VARCHAR(255),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `;
  const createAssessmentsTable = `
    CREATE TABLE IF NOT EXISTS assessments (
      id SERIAL PRIMARY KEY,
      username VARCHAR(255) NOT NULL,
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      total_time INTEGER NOT NULL,
      telemetry JSONB NOT NULL,
      psychometrics JSONB NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `;
  // Migration 2026-11: shared "Prompt Wars" auth columns
  const migrateUsers = `
    ALTER TABLE users ADD COLUMN IF NOT EXISTS company_user_id TEXT UNIQUE;
    ALTER TABLE users ALTER COLUMN password DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'student';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
  `;
  // Migration 2026-11 (oauth): OIDC identity columns — additive, idempotent.
  // Postgres unique indexes treat NULLs as distinct, so zetheta/local rows
  // (NULL, NULL) do not collide.
  const migrateOidc = `
    ALTER TABLE users ADD COLUMN IF NOT EXISTS oidc_issuer TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS oidc_sub TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS users_oidc_unique ON users (oidc_issuer, oidc_sub);
  `;
  // Migration 2026-12 (event mode / Zeckathon): events, runs, report outbox —
  // additive/idempotent. Event runs are isolated from `assessments` by design
  // (spec §9): screening data and event data never mix.
  const migrateEvents = `
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      external_round_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      attempt_rule TEXT NOT NULL,
      config JSONB NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS event_runs (
      id SERIAL PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id),
      username TEXT NOT NULL,
      launch_id TEXT NOT NULL,
      score_profile JSONB,
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
      completed BOOLEAN NOT NULL DEFAULT false,
      started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      finished_at TIMESTAMPTZ,
      report_status TEXT NOT NULL DEFAULT 'PENDING',
      report_attempts INT NOT NULL DEFAULT 0,
      last_report_response TEXT,
      reported_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS event_runs_launch_unique ON event_runs (launch_id);
    CREATE TABLE IF NOT EXISTS pending_reports (
      id SERIAL PRIMARY KEY,
      event_run_id INT NOT NULL REFERENCES event_runs(id),
      body JSONB NOT NULL,
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      attempts INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS pending_reports_due_idx ON pending_reports (next_attempt_at);
  `;
  try {
    await pool.query(createUsersTable);
    await pool.query(createAssessmentsTable);
    await pool.query(migrateUsers);
    await pool.query(migrateOidc);
    await pool.query(migrateEvents);
    console.log('✅ Database schema initialized ("users" and "assessments" tables ready).');
  } catch (error) {
    console.error('❌ Failed to initialize database schema:', error.message);
  }
}

// ── Auth endpoints ───────────────────────────────────────────────────────────
// Mounted at /auth in ALL modes. In zetheta/local modes: GET /auth/login?token=...
// performs the Zetheta platform handoff (kept live in local mode too, against
// the stub or the real API). In oauth mode: /auth/login redirects to the IdP
// and GET /auth/callback completes the flow; the zetheta ?token= path is 404.
if (AUTH_MODE === 'oauth') {
  const oauthStrategy = createOAuthStrategy({
    redis,
    oauthConfig: OAUTH_CONFIG,
    verifyIdToken,
    mapClaimsToUser: mapOidcClaimsToUser,
    sessionService,
    loginRedirect: AUTH_LOGIN_REDIRECT,
    logoutRedirect: AUTH_LOGOUT_REDIRECT,
  });
  const strategy = {
    handleLogin: (req, res) => {
      // The zetheta handoff is disabled in oauth mode — a stray ?token= must
      // not silently fall through to the oauth redirect.
      if (req.query['token'] !== undefined) {
        return res.status(404).json({ success: false, error: 'Not found.' });
      }
      return oauthStrategy.handleLogin(req, res);
    },
  };
  app.use('/auth', createAuthRouter({
    strategy,
    sessionService,
    logoutRedirect: AUTH_LOGOUT_REDIRECT,
    callbackHandler: oauthStrategy.handleCallback,
  }));
} else {
  const zethetaStrategy = createZethetaStrategy({
    sessionService,
    findUserByCompanyUserId,
    createUser,
    updateLastLogin,
    zethetaApiUrl: ZETHETA_API_URL,
    loginRedirect: AUTH_LOGIN_REDIRECT,
    logoutRedirect: AUTH_LOGOUT_REDIRECT,
  });
  app.use('/auth', createAuthRouter({
    strategy: zethetaStrategy,
    sessionService,
    logoutRedirect: AUTH_LOGOUT_REDIRECT,
  }));
}

// Local-mode-only register/login (session cookie instead of bearer token)
if (AUTH_MODE === 'local') {
  app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password are required.' });
    }

    const name = String(username).trim().slice(0, 255);
    const hashedPassword = hashPassword(password);

    if (pool) {
      try {
        const existing = await pool.query('SELECT username FROM users WHERE username = $1', [name]);
        if (existing.rows.length > 0) {
          return res.status(400).json({ success: false, error: 'Username already exists.' });
        }

        await pool.query(
          `INSERT INTO users (username, password, role, last_login_at) VALUES ($1, $2, 'student', CURRENT_TIMESTAMP)`,
          [name, hashedPassword]
        );
        console.log(`👤 User registered in Postgres: ${name}`);
        await sessionService.createSession(req, res, { username: name, role: 'student' });
        return res.status(201).json({ success: true, mode: 'postgres', message: 'Registration successful.' });
      } catch (error) {
        console.error('❌ Error during user registration in Postgres:', error.message);
        return res.status(500).json({ success: false, error: 'Registration failed.' });
      }
    }

    if (!MOCK_MODE) {
      return res.status(503).json({ success: false, error: 'Storage unavailable.' });
    }

    if (mockUsers.has(name)) {
      return res.status(400).json({ success: false, error: 'Username already exists.' });
    }
    mockUsers.set(name, hashedPassword);
    console.log(`👤 [Mock Mode] User registered: ${name}`);
    await sessionService.createSession(req, res, { username: name, role: 'student' });
    return res.status(201).json({ success: true, mode: 'mock_postgres', message: 'Mock registration successful.' });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password are required.' });
    }

    const name = String(username).trim().slice(0, 255);
    const hashedPassword = hashPassword(password);

    if (pool) {
      try {
        const result = await pool.query('SELECT password, role FROM users WHERE username = $1', [name]);
        if (result.rows.length > 0) {
          if (result.rows[0].password !== hashedPassword) {
            return res.status(401).json({ success: false, error: 'Incorrect username or password.' });
          }
          await updateLastLogin(name, new Date());
          console.log(`👤 User logged in via Postgres: ${name}`);
          await sessionService.createSession(req, res, { username: name, role: result.rows[0].role || 'student' });
          return res.status(200).json({ success: true, mode: 'postgres', message: 'Login successful.' });
        }
      } catch (error) {
        console.error('❌ Error during user login query in Postgres:', error.message);
      }
    }

    if (MOCK_MODE) {
      if (mockUsers.has(name)) {
        if (mockUsers.get(name) !== hashedPassword) {
          return res.status(401).json({ success: false, error: 'Incorrect username or password.' });
        }
        console.log(`👤 [Mock Mode] User logged in: ${name}`);
        await sessionService.createSession(req, res, { username: name, role: 'student' });
        return res.status(200).json({ success: true, mode: 'mock_postgres', message: 'Login successful.' });
      }
    }

    return res.status(401).json({ success: false, error: 'Incorrect username or password.' });
  });
} else {
  // zetheta mode: username/password endpoints are disabled
  const disabled = (req, res) => res.status(404).json({ success: false, error: 'Not found.' });
  app.post('/api/auth/register', disabled);
  app.post('/api/auth/login', disabled);
}

// ── Event mode (Zeckathon) provisioning API (spec §3) ────────────────────────
// Bearer provisioning-key auth (hashed, rotatable), rate-limited, idempotent
// creates. 503 while event mode is unconfigured (staged key rollout).
const eventProvisionLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
app.use('/api/events/external',
  rateLimitMiddleware(eventProvisionLimiter, (req) => `prov:${req.ip}`),
  (req, res, next) => {
    if (!pool || EVENT_PROVISIONING_KEY_HASHES.length === 0) {
      return res.status(503).json({ success: false, error: 'Event mode not configured.' });
    }
    next();
  },
  createEventProvisioning({
    getPool: () => pool,
    keyHashes: EVENT_PROVISIONING_KEY_HASHES,
    publicBaseUrl: PUBLIC_BASE_URL,
  })
);

// ── Public in-game leaderboard (decision #4): standings only, no facets ──────
const leaderboardLimiter = createRateLimiter({ windowMs: 60_000, max: 240 });
app.get('/api/events/:eventId/leaderboard',
  rateLimitMiddleware(leaderboardLimiter, (req) => `lb:${req.ip}`),
  async (req, res) => {
    if (!pool) return res.status(503).json({ success: false, error: 'Storage unavailable.' });
    try {
      const ev = await pool.query(
        `SELECT id, name, ends_at, status FROM events WHERE id = $1 AND status IN ('ACTIVE','CLOSED')`,
        [req.params.eventId]
      );
      if (ev.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Event not found.' });
      }
      const event = ev.rows[0];
      const runs = await pool.query(
        `SELECT username, score_profile, finished_at FROM event_runs
          WHERE event_id = $1 AND completed = true AND score_profile IS NOT NULL`,
        [event.id]
      );
      const standings = runs.rows
        .map((row) => ({
          username: row.username,
          primary: row.score_profile?.primary ?? { score: 0, maxScore: 100 },
          durationSeconds: row.score_profile?.durationSeconds ?? null,
          completedAt: row.finished_at,
        }))
        .sort((a, b) =>
          (b.primary.score - a.primary.score)
          || ((a.durationSeconds ?? Number.MAX_SAFE_INTEGER) - (b.durationSeconds ?? Number.MAX_SAFE_INTEGER)))
        .map((s, i) => ({ rank: i + 1, ...s }));
      return res.json({
        success: true,
        event: { id: event.id, name: event.name, endsAt: event.ends_at, status: event.status },
        standings,
      });
    } catch (err) {
      console.error(`Leaderboard lookup failed for ${req.params.eventId}: ${err.message}`);
      return res.status(500).json({ success: false, error: 'Leaderboard unavailable.' });
    }
  }
);

// ── Event mode: Zeckathon launch route (spec §4) ─────────────────────────────
// Dedicated route — normal login and AUTH_MODE untouched. On success: real
// account by (iss, sub), session bound server-side to {eventId, launchId,
// attemptRule}, event_runs row opened, one-live-run guard set. Failures
// redirect to AUTH_LOGOUT_REDIRECT?error=<code> (frontend shows a
// "rejoin from the Zeckathon page" state, never a dead-end login wall).
const eventLaunchLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
app.get('/auth/zeckathon',
  rateLimitMiddleware(eventLaunchLimiter, (req) => `launch:${req.ip}`),
  async (req, res) => {
    if (!pool || !eventModeConfigured()) {
      return res.status(503).json({ success: false, error: 'Event mode not configured.' });
    }
    const rawToken = req.query['token'];
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=missing_token`);
    }

    // 1. Verify the launch token (RS256/JWKS/iss/aud/exp/nbf + single-use jti)
    let claims;
    try {
      claims = await jwtHandoff.verifyLaunchToken(rawToken);
    } catch (err) {
      const code = ['missing_token', 'replay'].includes(err.message)
        ? err.message
        : err.message === 'store_unavailable' ? 'auth_failed' : 'invalid_token';
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=${code}`);
    }

    // 2. event.id must match a provisioned event (spec §5.1)
    const eventClaim = claims['event'];
    const eventId = eventClaim && typeof eventClaim === 'object' ? eventClaim.id : undefined;
    if (typeof eventId !== 'string' || eventId.length === 0) {
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=unknown_event`);
    }
    let event;
    try {
      const found = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (found.rows.length === 0) {
        console.warn(`Zeckathon launch: unknown event.id ${eventId} (provisioning skipped or mismatched).`);
        return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=unknown_event`);
      }
      event = found.rows[0];
    } catch (err) {
      console.error(`Zeckathon launch: event lookup failed: ${err.message}`);
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=auth_failed`);
    }
    if (event.status !== 'ACTIVE') {
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=event_closed`);
    }
    if (eventClaim.ends_at) {
      const theirs = new Date(eventClaim.ends_at).getTime();
      if (!Number.isNaN(theirs) && theirs !== new Date(event.ends_at).getTime()) {
        console.warn(`Zeckathon launch: event.ends_at mismatch for ${eventId} (token vs ours) — trusting ours.`);
      }
    }

    // 3. Real account by (iss, sub) — never email-keyed (spec §5.1)
    let user;
    try {
      user = await mapOidcClaimsToUser({
        iss: claims.iss,
        sub: claims.sub,
        email: claims.email,
        name: claims.name || claims.preferred_username,
      });
    } catch (err) {
      console.error(`Zeckathon launch: user provisioning failed for sub ${claims.sub}: ${err.message}`);
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=auth_failed`);
    }

    // 4. One live event run per user per event (spec §6)
    const liveKey = `auth:event:live:${event.id}:${user.username}`;
    const ttlSeconds = Math.min(Math.max(Math.floor((new Date(event.ends_at).getTime() - Date.now()) / 1000), 60), 86400);
    const liveAcquired = await redis.set(liveKey, '1', 'NX', 'EX', ttlSeconds);
    if (liveAcquired !== 'OK') {
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=run_in_progress`);
    }

    // 5. Open the internal run record + bind the session (launchId server-side only)
    try {
      await pool.query(
        `INSERT INTO event_runs (event_id, username, launch_id, status)
         VALUES ($1, $2, $3, 'IN_PROGRESS') ON CONFLICT (launch_id) DO NOTHING`,
        [event.id, user.username, claims.jti]
      );
      await sessionService.createSession(req, res, {
        username: user.username,
        role: user.role || 'student',
        eventId: event.id,
        launchId: claims.jti,
        attemptRule: event.attempt_rule,
        enteredAt: new Date().toISOString(),
      });
    } catch (err) {
      await redis.del(liveKey).catch(() => {});
      console.error(`Zeckathon launch: session/run binding failed: ${err.message}`);
      return res.redirect(`${AUTH_LOGOUT_REDIRECT}?error=auth_failed`);
    }

    console.log(`Zeckathon launch: ${user.username} → event ${event.id} (launch ${claims.jti})`);
    return res.redirect(AUTH_LOGIN_REDIRECT);
  }
);

// Guest sessions — available in both modes, UX unchanged, cookie-based now.
app.post('/api/auth/guest', async (req, res) => {
  const { username } = req.body;
  if (!username || !String(username).trim()) {
    return res.status(400).json({ success: false, error: 'A display name is required.' });
  }
  const name = String(username).trim().slice(0, 255);
  try {
    await sessionService.createSession(req, res, { username: name, role: 'guest' });
  } catch (err) {
    console.error('❌ Guest session creation failed:', err.message);
    return res.status(503).json({ success: false, error: 'Session store unavailable.' });
  }
  console.log(`👤 Guest session started for: ${name}`);
  return res.status(200).json({ success: true, mode: pool ? 'postgres' : 'mock_postgres' });
});

// ── Assessment endpoint (session-authenticated) ──────────────────────────────
app.post('/api/assessments', requireAuth, async (req, res) => {
  const { username, totalTime, telemetry, psychometrics } = req.body;
  console.log(`📥 Received assessment payload for: ${username}`);

  if (req.authenticatedUser !== username) {
    return res.status(403).json({ success: false, error: 'Token username does not match payload username.' });
  }

  // Server-side control of the synthetic flag (client cannot force false on a synthetic build)
  const normalizedTelemetry = {
    ...(telemetry || {}),
    synthetic: req.body.synthetic === true,
    device: req.body.device || null
  };

  // ── Event mode path (decision #5): a session carrying eventId is a Zeckathon
  //    event run — the payload is persisted to event_runs and NEVER inserted
  //    into `assessments` (screening data and event data stay isolated, spec §9).
  if (req.authUser?.eventId) {
    if (!pool) {
      return res.status(503).json({ success: false, error: 'Storage unavailable.' });
    }
    const { eventId, launchId } = req.authUser;
    try {
      const ev = await pool.query('SELECT id, name, ends_at, status FROM events WHERE id = $1', [eventId]);
      const event = ev.rows[0] || { id: eventId, name: 'Event' };
      if (ev.rows[0] && ev.rows[0].status !== 'ACTIVE') {
        console.warn(`Event run finishing on non-ACTIVE event ${eventId} (status ${ev.rows[0].status}) — accepting per spec §6.2.`);
      }
      if (ev.rows[0] && new Date(event.ends_at).getTime() < Date.now()) {
        console.warn(`Event run finishing after ends_at for ${eventId} — accepting per spec §6.2 (no time enforcement on completion).`);
      }

      const profile = buildScoreProfile({ psychometrics: psychometrics || {}, telemetry: normalizedTelemetry, totalTime, event });
      const completed = isRunCompleted(psychometrics || {}, normalizedTelemetry);

      // Internal record first, always (spec §8.3), keyed by launch_id.
      const upd = await pool.query(
        `UPDATE event_runs
            SET score_profile = $1, status = $2, completed = $3, finished_at = CURRENT_TIMESTAMP
          WHERE launch_id = $4
          RETURNING id`,
        [JSON.stringify(profile), completed ? 'COMPLETED' : 'ABANDONED', completed, launchId]
      );
      let runId = upd.rows[0]?.id;
      if (runId === undefined) {
        const ins = await pool.query(
          `INSERT INTO event_runs (event_id, username, launch_id, score_profile, status, completed, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
           ON CONFLICT (launch_id) DO UPDATE
             SET score_profile = EXCLUDED.score_profile, status = EXCLUDED.status,
                 completed = EXCLUDED.completed, finished_at = EXCLUDED.finished_at
           RETURNING id`,
          [eventId, username, launchId, JSON.stringify(profile), completed ? 'COMPLETED' : 'ABANDONED', completed]
        );
        runId = ins.rows[0].id;
      }

      // Release the one-live-run guard regardless of completion (launch consumed).
      await redis.del(`auth:event:live:${eventId}:${username}`).catch(() => {});

      // ── Zeckathon reporting (spec §8): internal record is already durable
      //    (§8.3). Enqueue the outbox row, then attempt immediate delivery;
      //    failures stay in pending_reports for the drain worker.
      const reportBody = assembleReport({ launchId, profile, completed, eventId, occurredAt: new Date() });
      let pendingId = null;
      try {
        const q = await pool.query(
          'INSERT INTO pending_reports (event_run_id, body) VALUES ($1, $2) RETURNING id',
          [runId, JSON.stringify(reportBody)]
        );
        pendingId = q.rows[0].id;
      } catch (e) {
        console.error(`❌ pending_reports enqueue failed (launch ${launchId}): ${e.message}`);
      }
      if (pendingId !== null && ZECKATHON_API_KEY) {
        reportOnce(reportBody, { resultsUrl: ZECKATHON_RESULTS_URL, apiKey: ZECKATHON_API_KEY })
          .then(async (outcome) => {
            try {
              if (outcome.outcome === 'SENT' || outcome.outcome === 'DUPLICATE') {
                await pool.query('DELETE FROM pending_reports WHERE id = $1', [pendingId]);
                await pool.query(
                  `UPDATE event_runs SET report_status = $1, last_report_response = $2, reported_at = CURRENT_TIMESTAMP WHERE id = $3`,
                  [`REPORTED_${outcome.outcome}`, String(outcome.status), runId]
                );
                console.log(`✅ Zeckathon report ${outcome.outcome} (run ${runId}, status ${outcome.status}).`);
              } else if (outcome.outcome === 'FAILED_NO_RETRY') {
                await pool.query('DELETE FROM pending_reports WHERE id = $1', [pendingId]);
                await pool.query(
                  `UPDATE event_runs SET report_status = 'FAILED', last_report_response = $1 WHERE id = $2`,
                  [`${outcome.status} no-retry`, runId]
                );
                console.error(`⚠️ Zeckathon report FAILED_NO_RETRY (run ${runId}) status=${outcome.status} — manual intervention required.`);
              } else {
                await pool.query(
                  `UPDATE event_runs SET report_attempts = report_attempts + 1, last_report_response = $1 WHERE id = $2`,
                  [outcome.detail ?? `status ${outcome.status}`, runId]
                );
                console.warn(`⚠️ Zeckathon report deferred to drain (run ${runId}): ${outcome.detail ?? `status ${outcome.status}`}`);
              }
            } catch (e) {
              console.error(`❌ report post-processing failed (run ${runId}): ${e.message}`);
            }
          })
          .catch(() => {});
      }

      console.log(`✅ Event run saved: ${runId} (event ${eventId}, completed=${completed})`);
      return res.status(201).json({ success: true, mode: 'event', runId, completed });
    } catch (error) {
      console.error('❌ Error persisting event run:', error.message);
      return res.status(500).json({ success: false, error: 'Failed to save event run.' });
    }
  }

  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO assessments (username, total_time, telemetry, psychometrics)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [
          username,
          totalTime,
          JSON.stringify(normalizedTelemetry),
          JSON.stringify(psychometrics)
        ]
      );

      console.log(`✅ Assessment saved. Assigned Postgres ID: ${result.rows[0].id}`);
      return res.status(201).json({
        success: true,
        mode: 'postgres',
        id: result.rows[0].id
      });
    } catch (error) {
      console.error('❌ Error inserting record into PostgreSQL:', error.message);
      return res.status(500).json({ success: false, error: 'Failed to save assessment.' });
    }
  }

  if (!MOCK_MODE) {
    // Fail closed in production without a database
    return res.status(503).json({ success: false, error: 'Storage unavailable.' });
  }

  console.log('⚠️ Server running in mock mode. Payload acknowledged.');
  return res.status(200).json({
    success: true,
    mode: 'mock_postgres',
    message: 'Mock save successful.'
  });
});

// ── Static frontend + status ─────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.join(__dirname, '../dist');

app.use(express.static(frontendDistPath));

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

app.get('/api/status', (req, res) => {
  res.json({
    status: 'online',
    message: 'Escape Theta Backend API is active.',
    database_connected: pool !== null,
    auth_mode: AUTH_MODE,
    endpoints: {
      auth: AUTH_MODE === 'local'
        ? {
            register: 'POST /api/auth/register',
            login: 'POST /api/auth/login',
            guest: 'POST /api/auth/guest',
            me: 'GET /auth/me',
            logout: 'POST /auth/logout'
          }
        : AUTH_MODE === 'oauth'
          ? {
              login: 'GET /auth/login (redirects to IdP)',
              callback: 'GET /auth/callback',
              guest: 'POST /api/auth/guest',
              me: 'GET /auth/me',
              logout: 'POST /auth/logout'
            }
          : {
              login: 'GET /auth/login?token=...',
              guest: 'POST /api/auth/guest',
              me: 'GET /auth/me',
              logout: 'POST /auth/logout'
            },
      assessments: {
        save: 'POST /api/assessments'
      }
    }
  });
});

// Fallback to serve index.html for any frontend client-side routes
app.get('*', (req, res, next) => {
  // Do not serve index.html for API requests (let them 404/fail normally)
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(frontendDistPath, 'index.html'), (err) => {
    if (err) {
      // If index.html is missing (e.g., local standalone backend dev), serve JSON status fallback
      res.status(200).json({
        status: 'online',
        message: 'Escape Theta Backend API is active. (Static frontend build not found)',
        database_connected: pool !== null
      });
    }
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Express server listening on http://localhost:${PORT} (AUTH_MODE=${AUTH_MODE})`);
});
