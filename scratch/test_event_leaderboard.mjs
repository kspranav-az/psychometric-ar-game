// Integration tests: Event mode (Zeckathon) — public in-game leaderboard.
// Phase F of IMPLEMENTATION_PLAN_EVENT_MODE.md (decision #4).
//
// Prerequisites (same containers as the other event suites).
// Run: node scratch/test_event_leaderboard.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { giveConsent } from './lib/player.mjs';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');

const BACKEND_PORT = 5621;
const JWKS_PORT = 5649;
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
function cookieHeader(raw) { return raw.split(';')[0]; }

function signLaunch(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER, aud: AUDIENCE, sub: 'player-9301', jti: crypto.randomBytes(12).toString('base64url'),
    name: 'Board Player', email: `board-${crypto.randomBytes(4).toString('hex')}@zeckathon.test`,
    event: { id: null, name: 'Board Round', ends_at: null, attempt_rule: 'best' },
    iat: now, exp: now + 300, ...overrides,
  };
  return { token: jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'zeckathon-key' } }), payload };
}

function runPayload(username, totalTime) {
  return {
    username, totalTime,
    telemetry: {
      puzzles: {
        puzzle1: { completed: true }, puzzle2: { completed: true, correctAnswers: 15, totalTrials: 15, averageResponseTime: 700, maxStreak: 15, trialResults: Array.from({ length: 15 }, () => ({ correct: true, responseTime: 700 })) },
        puzzle3: { completed: true }, puzzle4: { completed: true, pairsMatched: 6, totalMoves: 12 },
        puzzle5: { completed: true, accuracy: 1, successes: 10, totalErrors: 0, trialResults: Array.from({ length: 10 }, (_, i) => ({ trial: i, success: true })) },
      },
      actionsLog: [],
    },
    psychometrics: { complete: true, patternTask: 1, matchingTask: 1, trackingTask: 1 },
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
    SESSION_SECRET: 'event-board-test-secret-012345',
    AUTH_MODE: 'local',
    MOCK_MODE: 'true',
    JWT_HANDOFF_JWKS_URL: `http://localhost:${JWKS_PORT}/jwks`,
    JWT_HANDOFF_ISSUER: ISSUER,
    JWT_HANDOFF_AUDIENCE: AUDIENCE,
    PUBLIC_BASE_URL: `http://localhost:${BACKEND_PORT}`,
    EVENT_PROVISIONING_API_KEYS: crypto.createHash('sha256').update(PROV_KEY, 'utf8').digest('hex'),
    ZECKATHON_API_KEY: 'zkg_test_dummy',
    ZECKATHON_RESULTS_URL: `http://localhost:9/results`, // unroutable — reports queue, don't block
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
  await waitFor(`http://localhost:${BACKEND_PORT}/api/status`);
  const provRes = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalRoundId: `zk-board-${RUN}`, name: 'Board Round', endsAt: '2027-06-01T00:00:00Z', attemptRule: 'best', config: {} }),
  });
  const eventId = (await provRes.json()).eventId;

  async function completeRunAs(name, totalTime) {
    const sub = `player-9301-${RUN}-${crypto.randomBytes(4).toString('hex')}`;
    const { token } = signLaunch({
      sub, name, email: `${sub}@zeckathon.test`,
      event: { id: eventId, name: 'Board Round', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' },
    });
    const res = await fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    const cookie = cookieHeader(res.headers.getSetCookie().find((c) => c.startsWith('auth.sid=')));
    const me = await (await fetch(`http://localhost:${BACKEND_PORT}/auth/me`, { headers: { cookie } })).json();
    await giveConsent(`http://localhost:${BACKEND_PORT}`, cookie);
    const pres = await fetch(`http://localhost:${BACKEND_PORT}/api/assessments`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(runPayload(me.user.username, totalTime)),
    });
    assert.equal(pres.status, 201);
    return me.user.username;
  }

  // primary is the interim constant (0/100 for everyone) → ordering exercises
  // the durationSeconds tie-break; ranks 1..3 by ascending duration.
  await test('seed: three completed runs (600s, 300s, 450s) + one abandoned', async () => {
    await completeRunAs('Alpha Board', 600);
    await completeRunAs('Beta Board', 300);
    await completeRunAs('Gamma Board', 450);
    // abandoned: launch but never submit
    const sub = `player-9301-${RUN}-abandoned`;
    const { token } = signLaunch({
      sub, name: 'Delta Board', email: `${sub}@zeckathon.test`,
      event: { id: eventId, name: 'Board Round', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' },
    });
    const res = await fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
  });

  await test('leaderboard: completed runs only, ranked, tie-break by duration asc', async () => {
    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/events/${eventId}/leaderboard`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.event.id, eventId);
    assert.equal(body.event.name, 'Board Round');
    assert.equal(body.event.status, 'ACTIVE');
    assert.equal(body.standings.length, 3, 'abandoned run excluded');
    for (const s of body.standings) assert.match(s.handle, /^[A-Z][a-z]+-\d{5}$/, 'handles, not names');
    assert.ok(!JSON.stringify(body).includes('Board"') || !/Alpha|Beta|Gamma/.test(JSON.stringify(body)), 'no player names in the public payload');
    assert.deepEqual(body.standings.map((s) => s.rank), [1, 2, 3]);
    assert.deepEqual(body.standings.map((s) => s.durationSeconds), [300, 450, 600]);
    for (const s of body.standings) {
      assert.deepEqual(s.primary, { score: 0, maxScore: 100 });
      assert.ok(s.completedAt);
      assert.ok(!('facets' in s), 'facets must not leak into the public payload');
    }
  });

  await test('leaderboard: unknown event → 404', async () => {
    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/events/evt_doesnotexist/leaderboard`);
    assert.equal(res.status, 404);
  });

  await test('leaderboard is public (no auth cookie required)', async () => {
    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/events/${eventId}/leaderboard`, { headers: {} });
    assert.equal(res.status, 200);
  });
} finally {
  server.kill('SIGTERM');
  jwksServer.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
