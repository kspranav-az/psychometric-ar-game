// Integration tests: Event mode (Zeckathon) — Score Profile + completion routing.
// Phase D of IMPLEMENTATION_PLAN_EVENT_MODE.md.
//
// Prerequisites (same as test_event_integration.mjs):
//   docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine
//   docker run -d --name psy-auth-test-pg -p 5435:5432 -e POSTGRES_USER=psytest
//     -e POSTGRES_PASSWORD=psytest -e POSTGRES_DB=psytest postgres:16-alpine
//
// Run: node scratch/test_event_score_profile.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { giveConsent } from './lib/player.mjs';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
const { buildScoreProfile, isRunCompleted } = require('../server/events/scoreProfile.js');

const REDIS_CONTAINER = 'psy-auth-test-redis';
const PG_CONTAINER = 'psy-auth-test-pg';
const BACKEND_PORT = 5618;
const JWKS_PORT = 5644;
const ISSUER = 'https://www.zeckathon.test';
const AUDIENCE = 'escape-theta';
const PROV_KEY = 'provkey-event-suite';
const RUN = Date.now().toString(36);

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'zeckathon-key'; jwk.use = 'sig'; jwk.alg = 'RS256';

const jwksServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ keys: [jwk] }));
});

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  PASS ${name}`); }
  catch (err) { failed++; console.error(`  FAIL ${name}: ${err.message}`); }
}
function redisCli(...args) {
  return execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', ...args], { encoding: 'utf8' }).trim();
}
function psql(sql) {
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', 'psytest', '-d', 'psytest', '-tAc', sql], { encoding: 'utf8' }).trim();
}
function cookieHeader(raw) { return raw.split(';')[0]; }

function signLaunch(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER, aud: AUDIENCE, sub: 'player-9101', jti: crypto.randomBytes(12).toString('base64url'),
    name: 'Scoring Player', email: 'scoring@zeckathon.test',
    event: { id: null, name: 'Scoring Round', ends_at: null, attempt_rule: 'best' },
    iat: now, exp: now + 300, ...overrides,
  };
  return { token: jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'zeckathon-key' } }), payload };
}

// ── Fixture: a full 5-puzzle run payload (mirrors what App.jsx submits) ──────
function fullRunPayload(username, totalTime = 420) {
  const p2trials = Array.from({ length: 15 }, (_, i) => ({
    correct: i !== 3 && i !== 9, responseTime: 600 + i * 40,
  }));
  p2trials[7].responseTime = 150; // anticipatory — excluded from latency percentiles
  return {
    username, totalTime,
    telemetry: {
      puzzles: {
        puzzle1: { completed: true, clicks: 12, hintsUsed: 1, errors: 0, foundClues: ['c1', 'c2'] },
        puzzle2: { completed: true, correctAnswers: 13, totalTrials: 15, incorrectAnswers: 2, averageResponseTime: 872, maxStreak: 9, trialResults: p2trials },
        puzzle3: { completed: true, resets: 1, errors: 2, hintsUsed: 0 },
        puzzle4: { completed: true, pairsMatched: 6, totalMoves: 18, timeRemaining: 47, incorrectAttempts: 3 },
        puzzle5: { completed: true, accuracy: 0.8, incorrectAttempts: 2, totalErrors: 2, successes: 8, trialResults: Array.from({ length: 10 }, (_, i) => ({ trial: i, success: i < 8 })) },
      },
      actionsLog: [{ timestamp: 1, puzzleId: 'puzzle1', actionType: 'start' }],
    },
    psychometrics: { complete: true, patternTask: 0.9231, matchingTask: 0.6667, trackingTask: 0.8 },
  };
}

const server = spawn('node', ['index.js'], {
  cwd: new URL('../server/', import.meta.url).pathname,
  env: {
    ...process.env,
    PORT: String(BACKEND_PORT),
    POSTGRES_HOST: 'localhost', POSTGRES_PORT: '5435', POSTGRES_USER: 'psytest',
    POSTGRES_PASSWORD: 'psytest', POSTGRES_DB: 'psytest',
    REDIS_URL: 'redis://localhost:6390',
    SESSION_SECRET: 'event-score-test-secret-0123456',
    AUTH_MODE: 'local',
    MOCK_MODE: 'true',
    JWT_HANDOFF_JWKS_URL: `http://localhost:${JWKS_PORT}/jwks`,
    JWT_HANDOFF_ISSUER: ISSUER,
    JWT_HANDOFF_AUDIENCE: AUDIENCE,
    PUBLIC_BASE_URL: `http://localhost:${BACKEND_PORT}`,
    EVENT_PROVISIONING_API_KEYS: crypto.createHash('sha256').update(PROV_KEY, 'utf8').digest('hex'),
    ZECKATHON_API_KEY: 'zkg_test_dummy',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', (d) => process.stderr.write(`[srv] ${d}`));

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok && (await r.json()).database_connected) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not start: ${url}`);
}

await new Promise((resolve) => jwksServer.listen(JWKS_PORT, resolve));

try {
  // ── Unit: builder contract ────────────────────────────────────────────────
  await test('unit: primary is interim {score:0,maxScore:100} and label is set', () => {
    const p = buildScoreProfile({ psychometrics: {}, telemetry: {}, totalTime: 10, event: { name: 'R1' } });
    assert.deepEqual(p.primary, { score: 0, maxScore: 100 });
    assert.equal(p.activityLabel, 'Escape Thea — R1');
    assert.equal(p.durationSeconds, 10);
    assert.equal(p.activityGame, 'psychometric-ar-game');
  });

  await test('unit: facet inventory — every audited score type present, P1/P3 never fabricated', () => {
    const { psychometrics, telemetry, totalTime } = fullRunPayload('u');
    const p = buildScoreProfile({ psychometrics, telemetry, totalTime, event: { name: 'R' } });
    for (const k of ['patternTask', 'matchingTask', 'trackingTask',
      'p2Accuracy', 'p2AverageResponseTimeMs', 'p2ResponseTimeMsP50', 'p2ResponseTimeMsP90', 'p2MaxStreak',
      'p4TotalMoves', 'p4PairsMatched', 'p4TimeRemainingSeconds',
      'p5Accuracy', 'p5Successes', 'p5Errors', 'completion']) {
      assert.ok(p.facets[k], `facet ${k} missing`);
      assert.ok('score' in p.facets[k] && 'scale' in p.facets[k]);
    }
    assert.ok(!('p1Score' in p.facets) && !('puzzle1' in p.facets) && !('p3Score' in p.facets));
    // dimension scores flow verbatim
    assert.equal(p.facets.patternTask.score, 0.9231);
    assert.equal(p.facets.matchingTask.score, 0.6667);
    assert.equal(p.facets.trackingTask.score, 0.8);
    // latency percentiles exclude the anticipatory 150ms trial
    assert.ok(p.facets.p2ResponseTimeMsP50.score > 300);
    assert.equal(p.facets.completion.score, 1);
    // telemetry retained internally, never in facets
    assert.ok(p.telemetry.actionsLog.length === 1);
  });

  await test('unit: duration clamped to 0..604800; unscored modules → null scores', () => {
    const p = buildScoreProfile({ psychometrics: {}, telemetry: {}, totalTime: 999999, event: {} });
    assert.equal(p.durationSeconds, 604800);
    const q = buildScoreProfile({ psychometrics: {}, telemetry: {}, totalTime: -5, event: {} });
    assert.equal(q.durationSeconds, 0);
    assert.equal(p.facets.patternTask.score, null);
  });

  await test('unit: isRunCompleted requires complete=true AND all five puzzles', () => {
    const { psychometrics, telemetry, totalTime } = fullRunPayload('u');
    assert.equal(isRunCompleted(psychometrics, telemetry), true);
    const missing = JSON.parse(JSON.stringify(telemetry));
    delete missing.puzzles.puzzle3;
    assert.equal(isRunCompleted(psychometrics, missing), false);
    assert.equal(isRunCompleted({ ...psychometrics, complete: false }, telemetry), false);
  });

  // ── Integration: event path in POST /api/assessments ──────────────────────
  await waitFor(`http://localhost:${BACKEND_PORT}/api/status`);
  const provRes = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalRoundId: `zk-score-${RUN}`, name: 'Scoring Round', endsAt: '2027-06-01T00:00:00Z', attemptRule: 'best', config: {} }),
  });
  const eventId = (await provRes.json()).eventId;

  async function launchSession() {
    const sub = `player-9101-${RUN}-${crypto.randomBytes(4).toString('hex')}`;
    const { token, payload } = signLaunch({
      sub,
      email: `${sub}@zeckathon.test`,
      event: { id: eventId, name: 'Scoring Round', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' },
    });
    const res = await fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    const raw = res.headers.getSetCookie().find((c) => c.startsWith('auth.sid='));
    await giveConsent(`http://localhost:${BACKEND_PORT}`, cookieHeader(raw));
    return { cookie: cookieHeader(raw), jti: payload.jti, username: null };
  }

  await test('happy event run: COMPLETED, facets identical to builder output, no assessments row, guard released', async () => {
    const { cookie, jti } = await launchSession();
    const me = await (await fetch(`http://localhost:${BACKEND_PORT}/auth/me`, { headers: { cookie } })).json();
    const username = me.user.username;

    const payload = fullRunPayload(username);
    const expected = buildScoreProfile({ psychometrics: payload.psychometrics, telemetry: { ...payload.telemetry, synthetic: false, device: null }, totalTime: payload.totalTime, event: { id: eventId, name: 'Scoring Round' } });

    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/assessments`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(payload),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.mode, 'event');
    assert.equal(body.completed, true);

    const row = psql(`SELECT status, completed, score_profile FROM event_runs WHERE launch_id='${jti}'`);
    assert.match(row, /COMPLETED/);
    const stored = JSON.parse(row.split('|')[2]);
    // Regression guard: same payload → identical facets in both paths.
    assert.deepEqual(stored.facets, expected.facets);
    assert.deepEqual(stored.primary, { score: 0, maxScore: 100 });
    assert.equal(stored.durationSeconds, 420);

    // Isolation: nothing landed in assessments.
    const n = psql(`SELECT COUNT(*) FROM assessments WHERE username='${username.replace(/'/g, "''")}'`);
    assert.equal(n, '0');
    // Live-run guard released.
    assert.equal(redisCli('EXISTS', `auth:event:live:${eventId}:${username}`), '0');
  });

  await test('abandoned run: incomplete puzzles → ABANDONED, completed=false, still persisted', async () => {
    const { cookie, jti } = await launchSession();
    const me = await (await fetch(`http://localhost:${BACKEND_PORT}/auth/me`, { headers: { cookie } })).json();
    const username = me.user.username;

    const payload = fullRunPayload(username);
    delete payload.telemetry.puzzles.puzzle4;
    delete payload.telemetry.puzzles.puzzle5;
    payload.psychometrics = { complete: false, patternTask: 0.5, matchingTask: null, trackingTask: null };

    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/assessments`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(payload),
    });
    assert.equal(res.status, 201);
    assert.equal((await res.json()).completed, false);

    const row = psql(`SELECT status, completed FROM event_runs WHERE launch_id='${jti}'`);
    assert.match(row, /ABANDONED/);
    assert.match(row, /\|f$/);
  });

  await test('username mismatch still 403 on the event path', async () => {
    const { cookie } = await launchSession();
    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/assessments`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(fullRunPayload('someone-else')),
    });
    assert.equal(res.status, 403);
  });
} finally {
  server.kill('SIGTERM');
  jwksServer.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
