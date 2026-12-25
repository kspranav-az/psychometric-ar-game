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
import { createIdentityRepository, migrateIdentitySlots } from './auth/identities.js';
import { createEventProvisioning } from './events/provisioning.js';
import { createRateLimiter, rateLimitMiddleware } from './events/rateLimit.js';
import { buildScoreProfile } from './events/scoreProfile.js';
import { assembleReport, reportOnce, createReportDrain } from './events/report.js';
import { normaliseReturnOrigin, validateReturnUrl } from './events/returnUrl.js';
import {
  assemblePracticeReport, reportPracticeOnce, applyPracticeOutcome, createPracticeDrain, PRACTICE_REPORTS_DDL,
} from './practice/report.js';

import { createConsentRepository, platformSignal, CONSENT_DDL, NOTICE_VERSION, LOCALES } from './privacy/consent.js';
import { createGuestIdentity, playerIdOf, handleFor, displayNameFor } from './privacy/players.js';
import { createPrivacyRouter } from './privacy/routes.js';
import { cleanLog, scoreRun } from './scoring/score.js';
import { createRunRepository, RUNS_DDL } from './scoring/runs.js';
import { createRecord, recordOfRun, withTransaction, RECORDS_DDL } from './records/store.js';
import { textFor } from './records/text.js';
import { createRecordPages } from './records/pages.js';
import { resultData } from './records/payload.js';
import { createRetentionJob, retentionDays } from './privacy/retention.js';

dotenv.config();

const app = express();
// One proxy hop (the sidecar nginx) sits in front: req.ip = the client IP it forwards.
app.set('trust proxy', 1);
app.use(cors());
app.use('/api/assessments', express.json({ limit: '1mb' })); // a full action log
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
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'https://escaperoom.zetheta.online';
// "Back to Zeckathon": the launch token's return_url must be on this origin;
// it is also the fallback when the claim is missing/invalid (A1/A5).
const ZECKATHON_RETURN_ORIGIN = normaliseReturnOrigin(process.env.ZECKATHON_RETURN_ORIGIN);
// One immediate report attempt is awaited at finish so the end screen can say
// "recorded" (A2); slower replies fall through to the drain.
const INLINE_REPORT_TIMEOUT_MS = 5_000;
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
reportDrain.start(Number(process.env.REPORT_DRAIN_INTERVAL_MS) || 30_000);

// ZeTheta practice reporting (RETURN_FLOW… A6/B3). Off unless
// ZETHETA_PRACTICE_REPORTING=true: the practice score mapping (D5) is not
// ratified, so sending would put 0/100 on every Games-page attempt. Needs
// oauth mode (Bearer = OAUTH_CLIENT_SECRET, ZeTheta sub from the oidc slot).
const ZETHETA_RESULTS_URL = process.env.ZETHETA_RESULTS_URL || 'https://zetheta.online/api/v1/games/results';
const ZETHETA_GAMES_URL = process.env.ZETHETA_GAMES_URL || 'https://zetheta.online/candidate/games';
const ZETHETA_PRACTICE_REPORTING = process.env.ZETHETA_PRACTICE_REPORTING === 'true' && Boolean(OAUTH_CONFIG?.clientSecret);
if (process.env.ZETHETA_PRACTICE_REPORTING === 'true' && !ZETHETA_PRACTICE_REPORTING) {
  console.warn('⚠️ ZETHETA_PRACTICE_REPORTING=true ignored: practice reporting needs AUTH_MODE=oauth with OAUTH_CLIENT_SECRET.');
}
const practiceDrain = createPracticeDrain({
  getPool: () => pool,
  resultsUrl: ZETHETA_RESULTS_URL,
  clientSecret: OAUTH_CONFIG?.clientSecret || '',
  enabled: ZETHETA_PRACTICE_REPORTING,
});
practiceDrain.start(Number(process.env.REPORT_DRAIN_INTERVAL_MS) || 30_000);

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

// ── Consent, player data and retention (RESULT_RECORD_STANDARD.md §4–6) ──────
const DATA_RETENTION_DAYS = retentionDays(process.env.DATA_RETENTION_DAYS);
const PRIVACY_POLICY_URL = /^https:\/\//.test(process.env.PRIVACY_POLICY_URL || '') ? process.env.PRIVACY_POLICY_URL : '';
const PRIVACY_CONTACT = (process.env.PRIVACY_CONTACT || '').trim();
if (!PRIVACY_POLICY_URL || !PRIVACY_CONTACT) {
  console.warn('⚠️ PRIVACY_POLICY_URL / PRIVACY_CONTACT not set: the notice screen shows a "not set yet" placeholder.');
}
const HANDLE_SECRET = sessionConfig.secret;
const consents = createConsentRepository({ getPool: () => pool, allowMemory: MOCK_MODE && !IS_PRODUCTION });
const runs = createRunRepository({ getPool: () => pool, allowMemory: MOCK_MODE && !IS_PRODUCTION });
const guestIdentity = createGuestIdentity({
  secret: sessionConfig.secret, secure: IS_PRODUCTION, maxAgeSeconds: DATA_RETENTION_DAYS * 86400,
});
const retentionJob = createRetentionJob({ getPool: () => pool, days: DATA_RETENTION_DAYS });
retentionJob.start(24 * 60 * 60 * 1000); // and once after each boot, see connectWithRetry

// A platform's age or sharing signal, if its verified claims carry one, is
// stored before the player gets a session.
async function mapWithSignal(mapClaims, claims) {
  const user = await mapClaims(claims);
  const signal = platformSignal(claims);
  if (signal) await consents.applyPlatformSignal(playerIdOf(user), signal);
  return user;
}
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
      await retentionJob.run();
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

// ── External identities (ZeTheta OIDC + Zeckathon launch) — see auth/identities.js
const identities = createIdentityRepository({ getPool: () => pool });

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
    // Migration 2026-12 (account linking): separate Zeckathon identity slot.
    // Skipped move if the two issuers were ever configured identically.
    await pool.query(PRACTICE_REPORTS_DDL);
    // Migration 2026-12 (Result Record phase 1): consent rows, run ownership.
    await pool.query(CONSENT_DDL);
    await pool.query(`
      ALTER TABLE assessments ADD COLUMN IF NOT EXISTS player_id TEXT;
      ALTER TABLE event_runs ADD COLUMN IF NOT EXISTS player_id TEXT;
      CREATE INDEX IF NOT EXISTS assessments_player_idx ON assessments (player_id);
      CREATE INDEX IF NOT EXISTS event_runs_player_idx ON event_runs (player_id);
    `);
    // Databases made before 2026-09-28 still have two required columns that the
    // code no longer fills, so every practice save failed there. The columns and
    // what is in them stay; they are only no longer required.
    await pool.query(`
      DO $$ DECLARE col TEXT; BEGIN
        FOR col IN SELECT column_name FROM information_schema.columns
          WHERE table_schema = current_schema() AND table_name = 'assessments'
            AND column_name IN ('top_career', 'careers') AND is_nullable = 'NO'
        LOOP EXECUTE format('ALTER TABLE assessments ALTER COLUMN %I DROP NOT NULL', col); END LOOP;
      END $$;
    `);
    await pool.query(RUNS_DDL); // Result Record phase 2: runs started by the server
    await pool.query(RECORDS_DDL); // phase 3: the stored records
    await migrateIdentitySlots(pool, {
      zeckathonIssuer: HANDOFF_CONFIG.issuer && HANDOFF_CONFIG.issuer !== OAUTH_CONFIG?.issuer ? HANDOFF_CONFIG.issuer : '',
    });
    console.log('✅ Database schema initialized ("users" and "assessments" tables ready).');
  } catch (error) {
    console.error('❌ Failed to initialize database schema:', error.message);
  }
}

// ── Session → client projection (A7) ─────────────────────────────────────────
// Which "back" button a player sees is decided by the SESSION, not the account:
// a launch-bound session (eventId) is a Zeckathon contest; a ZeTheta OIDC
// sign-in is practice; everything else (guest/local/legacy handoff) is "other".
// launchId / attemptRule stay server-side.
function sessionOrigin(user) {
  if (user?.eventId) return 'zeckathon';
  return user?.origin === 'zetheta' ? 'zetheta' : 'other';
}
function publicSessionUser(user) {
  const origin = sessionOrigin(user);
  const out = { username: user.username, role: user.role, origin };
  if (origin === 'zeckathon') {
    out.eventId = user.eventId;
    out.returnUrl = user.returnUrl || ZECKATHON_RETURN_ORIGIN;
  }
  if (origin === 'zetheta') out.returnUrl = ZETHETA_GAMES_URL;
  return out;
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
    mapClaimsToUser: (claims) => mapWithSignal(identities.mapZethetaClaims, claims),
    sessionOrigin: 'zetheta',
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
    publicUser: publicSessionUser,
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
    publicUser: publicSessionUser,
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
  optionalAuth, // only to mark the caller's own row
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
        `SELECT username, player_id, score_profile, finished_at FROM event_runs
          WHERE event_id = $1 AND completed = true AND score_profile IS NOT NULL`,
        [event.id]
      );
      const me = playerIdOf(req.authUser);
      // Handles only: never a name, username or email on a public page (§11).
      const standings = runs.rows
        .map((row) => ({ row, owner: row.player_id ?? `u:${row.username}` }))
        .map(({ row, owner }) => ({
          handle: handleFor(owner, HANDLE_SECRET),
          ...(me && me === owner ? { you: true } : {}),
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
// Launch failures land on the welcome screen's "rejoin from Zeckathon" state.
// `src=zeckathon` marks them as launch errors; `return` is the token's
// validated return_url and is only ever added after signature verification
// (the client re-checks its origin before using it — A5).
function launchError(res, code, returnUrl = null) {
  const q = new URLSearchParams({ error: code, src: 'zeckathon' });
  if (returnUrl) q.set('return', returnUrl);
  return res.redirect(`${AUTH_LOGOUT_REDIRECT}?${q.toString()}`);
}
app.get('/auth/zeckathon',
  rateLimitMiddleware(eventLaunchLimiter, (req) => `launch:${req.ip}`),
  async (req, res) => {
    if (!pool || !eventModeConfigured()) {
      return res.status(503).json({ success: false, error: 'Event mode not configured.' });
    }
    const rawToken = req.query['token'];
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      return launchError(res, 'missing_token');
    }

    // 1. Verify the launch token (RS256/JWKS/iss/aud/exp/nbf + single-use jti)
    let claims;
    try {
      claims = await jwtHandoff.verifyLaunchToken(rawToken);
    } catch (err) {
      const code = ['missing_token', 'replay'].includes(err.message)
        ? err.message
        : err.message === 'store_unavailable' ? 'auth_failed' : 'invalid_token';
      return launchError(res, code); // unverified → claims untrusted, no return link
    }
    const returnUrl = validateReturnUrl(claims['return_url'], ZECKATHON_RETURN_ORIGIN);
    if (claims['return_url'] !== undefined && returnUrl === null) {
      console.warn(`Zeckathon launch: return_url rejected (not https on ${ZECKATHON_RETURN_ORIGIN}) — using the fallback.`);
    }

    // 2. event.id must match a provisioned event (spec §5.1)
    const eventClaim = claims['event'];
    const eventId = eventClaim && typeof eventClaim === 'object' ? eventClaim.id : undefined;
    if (typeof eventId !== 'string' || eventId.length === 0) {
      return launchError(res, 'unknown_event', returnUrl);
    }
    let event;
    try {
      const found = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (found.rows.length === 0) {
        console.warn(`Zeckathon launch: unknown event.id ${eventId} (provisioning skipped or mismatched).`);
        return launchError(res, 'unknown_event', returnUrl);
      }
      event = found.rows[0];
    } catch (err) {
      console.error(`Zeckathon launch: event lookup failed: ${err.message}`);
      return launchError(res, 'auth_failed', returnUrl);
    }
    if (event.status !== 'ACTIVE') {
      return launchError(res, 'event_closed', returnUrl);
    }
    if (eventClaim.ends_at) {
      const theirs = new Date(eventClaim.ends_at).getTime();
      if (!Number.isNaN(theirs) && theirs !== new Date(event.ends_at).getTime()) {
        console.warn(`Zeckathon launch: event.ends_at mismatch for ${eventId} (token vs ours) — trusting ours.`);
      }
    }

    // 3. Real account by (iss, sub) — never email-keyed (spec §5.1). Identity
    //    conflicts create a new account; only real DB errors fail the launch.
    let user;
    try {
      user = await mapWithSignal(identities.mapZeckathonClaims, {
        iss: claims.iss,
        sub: claims.sub,
        email: claims.email,
        name: claims.name || claims.preferred_username,
        age_band: claims.age_band,
        is_minor: claims.is_minor,
        share_employers: claims.share_employers,
      });
    } catch (err) {
      console.error(`Zeckathon launch: user provisioning failed for sub ${claims.sub}: ${err.message}`);
      return launchError(res, 'auth_failed', returnUrl);
    }

    // 4. One live event run per user per event (spec §6)
    const liveKey = `auth:event:live:${event.id}:${user.username}`;
    const ttlSeconds = Math.min(Math.max(Math.floor((new Date(event.ends_at).getTime() - Date.now()) / 1000), 60), 86400);
    const liveAcquired = await redis.set(liveKey, '1', 'NX', 'EX', ttlSeconds);
    if (liveAcquired !== 'OK') {
      return launchError(res, 'run_in_progress', returnUrl);
    }

    // 5. Open the internal run record + bind the session (launchId server-side only)
    try {
      await pool.query(
        `INSERT INTO event_runs (event_id, username, launch_id, status, player_id)
         VALUES ($1, $2, $3, 'IN_PROGRESS', $4) ON CONFLICT (launch_id) DO NOTHING`,
        [event.id, user.username, claims.jti, playerIdOf(user)]
      );
      await sessionService.createSession(req, res, {
        username: user.username,
        role: user.role || 'student',
        eventId: event.id,
        launchId: claims.jti,
        attemptRule: event.attempt_rule,
        enteredAt: new Date().toISOString(),
        origin: 'zeckathon',
        returnUrl: returnUrl ?? ZECKATHON_RETURN_ORIGIN,
      });
    } catch (err) {
      await redis.del(liveKey).catch(() => {});
      console.error(`Zeckathon launch: session/run binding failed: ${err.message}`);
      return launchError(res, 'auth_failed', returnUrl);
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
    await sessionService.createSession(req, res, {
      username: name, role: 'guest', guestId: guestIdentity.resolve(req, res, name),
    });
  } catch (err) {
    console.error('❌ Guest session creation failed:', err.message);
    return res.status(503).json({ success: false, error: 'Session store unavailable.' });
  }
  console.log('👤 Guest session started.');
  return res.status(200).json({ success: true, mode: pool ? 'postgres' : 'mock_postgres' });
});

// ── Event run helpers (return flow A2) ───────────────────────────────────────
// event_runs.report_status → what the end screen shows.
function reportStateOf(reportStatus) {
  if (reportStatus === 'REPORTED_SENT' || reportStatus === 'REPORTED_DUPLICATE') return 'recorded';
  if (reportStatus === 'FAILED' || reportStatus === 'NOT_REPORTED') return 'failed';
  return 'pending';
}

// D4 (default b): no number until a primary score is ratified — the end screen
// shows completion + time. The reported primary stays the interim placeholder.
function runSummary(profile, completed) {
  return {
    completed: completed === true,
    systemsRestored: typeof profile?.completedPuzzles === 'number' ? profile.completedPuzzles : null,
    systemsTotal: 5,
    durationSeconds: typeof profile?.durationSeconds === 'number' ? profile.durationSeconds : null,
  };
}

// Applies the inline report attempt's outcome (same rules as the drain) and
// returns 'recorded' | 'pending' | 'failed'.
async function applyInlineReportOutcome(outcome, { pendingId, runId }) {
  try {
    if (outcome.outcome === 'SENT' || outcome.outcome === 'DUPLICATE') {
      if (pendingId !== null) await pool.query('DELETE FROM pending_reports WHERE id = $1', [pendingId]);
      await pool.query(
        `UPDATE event_runs SET report_status = $1, last_report_response = $2, reported_at = CURRENT_TIMESTAMP WHERE id = $3`,
        [`REPORTED_${outcome.outcome}`, String(outcome.status), runId]
      );
      console.log(`✅ Zeckathon report ${outcome.outcome} (run ${runId}, status ${outcome.status}).`);
      return 'recorded';
    }
    if (outcome.outcome === 'FAILED_NO_RETRY') {
      if (pendingId !== null) await pool.query('DELETE FROM pending_reports WHERE id = $1', [pendingId]);
      await pool.query(
        `UPDATE event_runs SET report_status = 'FAILED', last_report_response = $1 WHERE id = $2`,
        [`${outcome.status} no-retry`, runId]
      );
      console.error(`⚠️ Zeckathon report FAILED_NO_RETRY (run ${runId}) status=${outcome.status} — manual intervention required.`);
      return 'failed';
    }
    await pool.query(
      `UPDATE event_runs SET report_attempts = report_attempts + 1, last_report_response = $1 WHERE id = $2`,
      [outcome.detail ?? `status ${outcome.status}`, runId]
    );
    if (pendingId === null) {
      console.error(`⚠️ Zeckathon report not delivered and no outbox row (run ${runId}) — manual intervention required.`);
      return 'failed';
    }
    // The 60 s enqueue deferral only guarded the in-flight inline attempt —
    // now that it is over, hand the row to the drain straight away.
    await pool.query('UPDATE pending_reports SET next_attempt_at = CURRENT_TIMESTAMP WHERE id = $1', [pendingId]);
    console.warn(`⚠️ Zeckathon report deferred to drain (run ${runId}): ${outcome.detail ?? `status ${outcome.status}`}`);
    return 'pending';
  } catch (e) {
    console.error(`❌ report post-processing failed (run ${runId}): ${e.message}`);
    return 'pending';
  }
}

// ── Practice reporting to ZeTheta (A6/B3) ────────────────────────────────────
// Normal runs only (never event sessions, never guests). Goes to ZeTheta only
// when the ACCOUNT holds a ZeTheta identity, with the ZeTheta sub (D3 default:
// regardless of how the session started). The "Back to ZeTheta" link follows
// the SESSION: only ZeTheta sign-in sessions get returnUrl (A7).
// Returns null (no practice block) or { report, returnUrl? } where report is
// recorded | pending | failed | disabled | not_applicable.
async function maybeReportPractice(sessionUser, { assessmentId, result, record, consent }) {
  const origin = sessionOrigin(sessionUser);
  if (origin === 'zeckathon' || sessionUser.role === 'guest') return null;
  const withReturn = (report) => ({ report, ...(origin === 'zetheta' ? { returnUrl: ZETHETA_GAMES_URL } : {}) });

  let target = null;
  try {
    target = OAUTH_CONFIG ? await identities.getZethetaIdentity(sessionUser.username, OAUTH_CONFIG.issuer) : null;
  } catch (err) {
    console.error(`Practice report: identity lookup failed for ${sessionUser.username}: ${err.message}`);
  }
  if (!target) return origin === 'zetheta' ? withReturn('not_applicable') : null;
  if (!ZETHETA_PRACTICE_REPORTING) return withReturn('disabled');

  const profile = buildScoreProfile({ result, event: { name: 'Practice' } });
  const { completed } = result;
  const launchId = `practice-${crypto.randomUUID()}`;
  const body = assemblePracticeReport({ sub: target.sub, launchId, profile, completed, occurredAt: new Date(), data: reportData({ consent, profile, record }) });
  let row;
  try {
    // Internal record (assessments) already written; outbox row next, its
    // drain pick-up deferred while the inline attempt is in flight.
    row = (await pool.query(
      `INSERT INTO practice_reports (assessment_id, username, launch_id, body, next_attempt_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP + INTERVAL '60 seconds')
       RETURNING id, launch_id, attempts`,
      [assessmentId, sessionUser.username, launchId, JSON.stringify(body)]
    )).rows[0];
  } catch (err) {
    console.error(`❌ practice_reports enqueue failed (${sessionUser.username}): ${err.message}`);
    return withReturn('failed');
  }
  try {
    const outcome = await reportPracticeOnce(body, {
      resultsUrl: ZETHETA_RESULTS_URL, clientSecret: OAUTH_CONFIG.clientSecret, timeoutMs: INLINE_REPORT_TIMEOUT_MS,
    });
    return withReturn(await applyPracticeOutcome(pool, row, outcome));
  } catch (err) {
    console.error(`❌ practice report post-processing failed (${launchId}): ${err.message}`);
    return withReturn('pending');
  }
}

// Result Record pages for people holding a link: /r/<token>, /verify/<recordId>.
const recordPages = createRecordPages({
  getPool: () => pool, consents, secret: HANDLE_SECRET, retentionDays: DATA_RETENTION_DAYS, contact: PRIVACY_CONTACT, baseUrl: PUBLIC_BASE_URL,
});
app.use(recordPages.router);

// Sends the full record along with a result (section 10). Off until both
// platforms have confirmed how they treat data.report.
const RESULT_RECORD_REPORTING = process.env.RESULT_RECORD_REPORTING === 'true';
const reportData = ({ consent, profile, record, eventId }) => resultData({
  consent, eventId, record, facets: profile.facets, links: recordPages.links, reporting: RESULT_RECORD_REPORTING,
});

// A stored record for the player's own screens: headings in its language, and
// the link only while it would work.
const recordView = (record, consent) => (record ? {
  record,
  headings: textFor(record.session.language).page,
  link: consent.shareEmployers ? recordPages.links.reportUrl(record.recordId) : null,
} : null);

// ── Consent + My data ────────────────────────────────────────────────────────
function runView(mode, row, record, consent) {
  if (mode === 'contest') {
    return {
      record: recordView(record, consent), mode, id: row.id, date: row.finished_at ?? row.started_at, event: row.event_name ?? null,
      completed: row.completed === true, finished: row.status !== 'IN_PROGRESS',
      durationSeconds: row.score_profile?.durationSeconds ?? null,
    };
  }
  return {
    record: recordView(record, consent), mode, id: row.id, date: row.created_at, finished: true,
    completed: row.psychometrics?.completed === true,
    durationSeconds: row.total_time,
  };
}
app.use('/api', createPrivacyRouter({
  requireAuth,
  consents,
  getPool: () => pool,
  handleSecret: HANDLE_SECRET,
  runView,
  onDeleted: async (req, res) => {
    const { eventId, username, guestId } = req.authUser;
    if (eventId) await redis?.del(`auth:event:live:${eventId}:${username}`).catch(() => {});
    if (guestId) guestIdentity.forget(req, res, guestId);
    await sessionService.destroySession(req, res);
  },
}));

// Nothing is recorded before the player has agreed to the current notice.
async function requireConsent(req, res, next) {
  try {
    const consent = await consents.state(playerIdOf(req.authUser));
    if (consent.needed) {
      return res.status(403).json({ success: false, code: 'consent_required', error: 'The notice has not been accepted yet.' });
    }
    req.consent = consent;
    return next();
  } catch (err) {
    console.error(`Consent lookup failed: ${err.message}`);
    return res.status(503).json({ success: false, error: 'Storage unavailable.' });
  }
}

// ── Assessment endpoint (session-authenticated) ──────────────────────────────
// A run starts here: the server picks the item order, option positions, card
// decks and tracking trials, and its clock starts.
const runStartLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
app.post(
  '/api/runs/start',
  requireAuth,
  rateLimitMiddleware(runStartLimiter, (req) => `run:${playerIdOf(req.authUser)}`),
  requireConsent,
  async (req, res) => {
    const { eventId, launchId } = req.authUser;
    try {
      if (eventId && pool) {
        const q = await pool.query('SELECT status FROM event_runs WHERE launch_id = $1', [launchId]);
        if (q.rows[0]?.status !== 'IN_PROGRESS') {
          return res.status(409).json({ success: false, code: 'run_finished', error: 'This contest run is already finished.' });
        }
      }
      const run = await runs.start(playerIdOf(req.authUser), eventId ? launchId : null);
      return res.status(201).json({ success: true, runId: run.id, attempt: run.attempt, plan: run.plan });
    } catch (err) {
      console.error(`Run start failed: ${err.message}`);
      return res.status(503).json({ success: false, error: 'Storage unavailable.' });
    }
  }
);

const DEVICE = { input: ['touch', 'mouse'], viewport: ['small', 'medium', 'large'] };
const cleanDevice = (d) => ({
  input: DEVICE.input.includes(d?.input) ? d.input : null,
  viewport: DEVICE.viewport.includes(d?.viewport) ? d.viewport : null,
});

// Body: { username, runId, log, device, language }. Scores are worked out here
// from the log; any score in the body is ignored.
app.post('/api/assessments', requireAuth, requireConsent, async (req, res) => {
  const { username } = req.body;

  if (req.authenticatedUser !== username) {
    return res.status(403).json({ success: false, error: 'Token username does not match payload username.' });
  }

  const log = cleanLog(req.body.log);
  if (!log) return res.status(400).json({ success: false, code: 'invalid_log', error: 'The action log is missing or cannot be read.' });
  let run;
  try {
    run = await runs.find(playerIdOf(req.authUser), req.body.runId);
  } catch (err) {
    console.error(`Run lookup failed: ${err.message}`);
    return res.status(503).json({ success: false, error: 'Storage unavailable.' });
  }
  if (!run || (run.launchId ?? null) !== (req.authUser.launchId ?? null)) {
    return res.status(409).json({ success: false, code: 'run_unknown', error: 'This run was not started on the server.' });
  }
  const result = { ...scoreRun({ plan: run.plan, log, elapsedMs: run.elapsedMs }), attempt: run.attempt, contentVersion: run.contentVersion };
  if (!result.verified) console.warn(`Run ${run.id}: log not accepted (${result.problem}); stored without results.`);
  const telemetry = { log, device: cleanDevice(req.body.device), language: LOCALES.includes(req.body.language) ? req.body.language : 'en' };

  // The Result Record is written in the same transaction as the run it describes.
  const playerId = playerIdOf(req.authUser);
  const recordFor = (client, mode) => createRecord(client, {
    runId: run.id, playerId, startedRuns: run.attempt, result, mode,
    language: telemetry.language, device: telemetry.device, consent: req.consent,
    displayName: displayNameFor(username, playerId, HANDLE_SECRET),
  });

  // ── Event mode path (decision #5): a session carrying eventId is a Zeckathon
  //    event run — the payload is persisted to event_runs and NEVER inserted
  //    into `assessments` (screening data and event data stay isolated, spec §9).
  if (req.authUser?.eventId) {
    if (!pool) {
      return res.status(503).json({ success: false, error: 'Storage unavailable.' });
    }
    const { eventId, launchId } = req.authUser;
    const returnUrl = req.authUser.returnUrl || ZECKATHON_RETURN_ORIGIN;
    try {
      const ev = await pool.query('SELECT id, name, ends_at, status FROM events WHERE id = $1', [eventId]);
      const event = ev.rows[0] || { id: eventId, name: 'Event' };
      if (ev.rows[0] && ev.rows[0].status !== 'ACTIVE') {
        console.warn(`Event run finishing on non-ACTIVE event ${eventId} (status ${ev.rows[0].status}) — accepting per spec §6.2.`);
      }
      if (ev.rows[0] && new Date(event.ends_at).getTime() < Date.now()) {
        console.warn(`Event run finishing after ends_at for ${eventId} — accepting per spec §6.2 (no time enforcement on completion).`);
      }

      const profile = buildScoreProfile({ result, event, telemetry });
      const { completed } = result;
      const status = completed ? 'COMPLETED' : 'ABANDONED';

      // Internal record first, always (spec §8.3), keyed by launch_id. A run
      // finishes exactly once: only an IN_PROGRESS row is updated, and the
      // fallback insert never overwrites — a repeat finish returns the stored
      // outcome instead of re-scoring or re-reporting.
      const saved = await withTransaction(pool, async (client) => {
      const upd = await client.query(
        `UPDATE event_runs
            SET score_profile = $1, status = $2, completed = $3, finished_at = CURRENT_TIMESTAMP, run_id = $5
          WHERE launch_id = $4 AND status = 'IN_PROGRESS'
          RETURNING id`,
        [JSON.stringify(profile), status, completed, launchId, run.id]
      );
      let id = upd.rows[0]?.id;
      if (id === undefined) {
        const ins = await client.query(
          `INSERT INTO event_runs (event_id, username, launch_id, score_profile, status, completed, finished_at, player_id, run_id)
           VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, $7, $8)
           ON CONFLICT (launch_id) DO NOTHING
           RETURNING id`,
          [eventId, username, launchId, JSON.stringify(profile), status, completed, playerIdOf(req.authUser), run.id]
        );
        id = ins.rows[0]?.id;
      }
      return { id, record: id === undefined ? null : await recordFor(client, 'contest') };
      });
      const runId = saved.id;
      if (runId === undefined) {
        const prior = await pool.query(
          'SELECT id, completed, report_status, score_profile FROM event_runs WHERE launch_id = $1',
          [launchId]
        );
        const row = prior.rows[0];
        console.warn(`Event run ${row?.id} (launch ${launchId}) already finished — repeat finish ignored.`);
        return res.status(200).json({
          success: true, mode: 'event', runId: row?.id ?? null, completed: row?.completed === true,
          eventRun: true, report: reportStateOf(row?.report_status), returnUrl,
          summary: runSummary(row?.score_profile, row?.completed === true), alreadyFinished: true,
        });
      }

      // Release the one-live-run guard regardless of completion (launch consumed).
      await redis.del(`auth:event:live:${eventId}:${username}`).catch(() => {});

      // ── Zeckathon reporting (spec §8): internal record is already durable
      //    (§8.3). Enqueue the outbox row (drain pick-up deferred 60 s so it
      //    never races the inline attempt; a retryable outcome makes it due at
      //    once, a crash mid-attempt leaves it for the drain), then make ONE awaited attempt
      //    bounded at ≈5 s so the end screen knows the outcome (A2). Anything
      //    retryable stays in pending_reports for the drain worker.
      const reportBody = assembleReport({
        launchId, profile, completed, occurredAt: new Date(),
        data: reportData({ consent: req.consent, profile, record: saved.record, eventId }),
      });
      let pendingId = null;
      try {
        const q = await pool.query(
          `INSERT INTO pending_reports (event_run_id, body, next_attempt_at)
           VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '60 seconds') RETURNING id`,
          [runId, JSON.stringify(reportBody)]
        );
        pendingId = q.rows[0].id;
      } catch (e) {
        console.error(`❌ pending_reports enqueue failed (launch ${launchId}): ${e.message}`);
      }
      let report = 'pending';
      if (ZECKATHON_API_KEY) {
        const outcome = await reportOnce(reportBody, {
          resultsUrl: ZECKATHON_RESULTS_URL, apiKey: ZECKATHON_API_KEY, timeoutMs: INLINE_REPORT_TIMEOUT_MS,
        });
        report = await applyInlineReportOutcome(outcome, { pendingId, runId });
      }

      console.log(`✅ Event run saved: ${runId} (event ${eventId}, completed=${completed}, report=${report})`);
      return res.status(201).json({
        success: true, mode: 'event', runId, completed,
        eventRun: true, report, returnUrl, summary: runSummary(profile, completed),
      });
    } catch (error) {
      console.error('❌ Error persisting event run:', error.message);
      return res.status(500).json({ success: false, error: 'Failed to save event run.' });
    }
  }

  if (pool) {
    try {
      // One submission per run: a repeat (lost answer, retry) gets the stored result.
      const saved = await withTransaction(pool, async (client) => {
        const { rows } = await client.query(
          `INSERT INTO assessments (username, total_time, telemetry, psychometrics, player_id, run_id)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (run_id) DO NOTHING RETURNING id`,
          [username, result.durationSeconds, JSON.stringify(telemetry), JSON.stringify(result), playerId, run.id]
        );
        return rows[0] ? { id: rows[0].id, record: await recordFor(client, 'practice') } : null;
      });
      if (!saved) {
        const prior = await pool.query('SELECT id, psychometrics FROM assessments WHERE run_id = $1', [run.id]);
        return res.status(200).json({
          success: true, mode: 'postgres', id: prior.rows[0]?.id, result: prior.rows[0]?.psychometrics,
          record: recordView(await recordOfRun(pool, run.id), req.consent), alreadyFinished: true,
        });
      }

      const { id, record } = saved;
      console.log(`✅ Assessment saved. Assigned Postgres ID: ${id}`);
      const practice = await maybeReportPractice(req.authUser, { assessmentId: id, result, record, consent: req.consent });
      return res.status(201).json({ success: true, mode: 'postgres', id, result, record: recordView(record, req.consent), ...(practice ? { practice } : {}) });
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
    message: 'Mock save successful.',
    result,
  });
});

// ── Event mode: leave mid-run (A4) ───────────────────────────────────────────
// "Leave and go back to Zeckathon": marks an unfinished run ABANDONED, frees
// the one-live-run lock (so a `best` round can be relaunched instead of being
// locked until ends_at), ends the session and hands back the return URL.
// D1 default: an abandoned run is NOT reported to Zeckathon.
app.post('/api/events/leave', requireAuth, async (req, res) => {
  const { eventId, launchId, username } = req.authUser;
  if (!eventId) {
    return res.status(400).json({ success: false, error: 'Not an event session.' });
  }
  const returnUrl = req.authUser.returnUrl || ZECKATHON_RETURN_ORIGIN;
  let abandoned = false;
  try {
    if (pool) {
      const upd = await pool.query(
        `UPDATE event_runs
            SET status = 'ABANDONED', completed = false, finished_at = CURRENT_TIMESTAMP,
                report_status = 'NOT_REPORTED'
          WHERE launch_id = $1 AND status = 'IN_PROGRESS'
          RETURNING id`,
        [launchId]
      );
      abandoned = upd.rows.length > 0;
    }
  } catch (err) {
    console.error(`Event leave: could not mark run abandoned (launch ${launchId}): ${err.message}`);
  } finally {
    await redis?.del(`auth:event:live:${eventId}:${username}`).catch(() => {});
  }
  await sessionService.destroySession(req, res).catch(() => {});
  console.log(`Event leave: ${username} left event ${eventId} (run abandoned=${abandoned}).`);
  return res.json({ success: true, returnUrl });
});

// Report state of the current event run, so a "pending" end screen can flip
// to "recorded" without a reload (A2, optional endpoint). launchId stays server-side.
app.get('/api/events/run-status', requireAuth, async (req, res) => {
  const { eventId, launchId } = req.authUser;
  if (!eventId) {
    return res.status(400).json({ success: false, error: 'Not an event session.' });
  }
  if (!pool) return res.status(503).json({ success: false, error: 'Storage unavailable.' });
  try {
    const q = await pool.query('SELECT status, report_status FROM event_runs WHERE launch_id = $1', [launchId]);
    const row = q.rows[0];
    return res.json({
      success: true,
      finished: Boolean(row && row.status !== 'IN_PROGRESS'),
      report: row ? reportStateOf(row.report_status) : 'pending',
      returnUrl: req.authUser.returnUrl || ZECKATHON_RETURN_ORIGIN,
    });
  } catch (err) {
    console.error(`Event run-status failed: ${err.message}`);
    return res.status(500).json({ success: false, error: 'Status unavailable.' });
  }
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
    // Allowed origin for "Back to Zeckathon" links (the client re-checks the
    // ?return= on launch-error pages against it — A5).
    zeckathon_return_origin: ZECKATHON_RETURN_ORIGIN,
    // What the notice screen needs to show (§4.2).
    notice: {
      version: NOTICE_VERSION,
      retentionDays: DATA_RETENTION_DAYS,
      privacyPolicyUrl: PRIVACY_POLICY_URL || null,
      contact: PRIVACY_CONTACT || null,
    },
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
