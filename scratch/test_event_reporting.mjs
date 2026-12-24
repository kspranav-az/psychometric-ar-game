// Integration tests: Event mode (Zeckathon) — score reporting + reliability.
// Phase E of IMPLEMENTATION_PLAN_EVENT_MODE.md (spec §8).
//
// Prerequisites (same containers as the other event suites).
// Run: node scratch/test_event_reporting.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { giveConsent } from './lib/player.mjs';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
const { Client } = require('pg');
const { assembleReport, reportOnce, nextDelaySeconds, createReportDrain, GAME_NAME } = require('../server/events/report.js');

const REDIS_CONTAINER = 'psy-auth-test-redis';
const PG_CONTAINER = 'psy-auth-test-pg';
const BACKEND_PORT = 5619;
const JWKS_PORT = 5646;
const RESULTS_PORT = 5647;
const ISSUER = 'https://www.zeckathon.test';
const AUDIENCE = 'escape-theta';
const PROV_KEY = 'provkey-event-suite';
const API_KEY = 'zkg_test_reporting';
const RUN = Date.now().toString(36);

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'zeckathon-key'; jwk.use = 'sig'; jwk.alg = 'RS256';

const jwksServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ keys: [jwk] }));
});

// ── Stub Zeckathon results endpoint with a controllable status ───────────────
let stubStatus = 201;
let stubRequests = [];
let stubAlive = true;
const resultsStub = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    stubRequests.push({ headers: req.headers, body: body ? JSON.parse(body) : null });
    res.statusCode = stubStatus;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: stubStatus < 300 }));
  });
});

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  PASS ${name}`); }
  catch (err) { failed++; console.error(`  FAIL ${name}: ${err.message}`); }
}
function psql(sql) {
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', 'psytest', '-d', 'psytest', '-tAc', sql], { encoding: 'utf8' }).trim();
}
function cookieHeader(raw) { return raw.split(';')[0]; }

function signLaunch(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER, aud: AUDIENCE, sub: 'player-9201', jti: crypto.randomBytes(12).toString('base64url'),
    name: 'Reporting Player', email: `rep-${crypto.randomBytes(4).toString('hex')}@zeckathon.test`,
    event: { id: null, name: 'Reporting Round', ends_at: null, attempt_rule: 'best' },
    iat: now, exp: now + 300, ...overrides,
  };
  return { token: jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'zeckathon-key' } }), payload };
}

function fullRunPayload(username) {
  return {
    username, totalTime: 300,
    telemetry: {
      puzzles: {
        puzzle1: { completed: true }, puzzle2: { completed: true, correctAnswers: 14, totalTrials: 15, averageResponseTime: 800, maxStreak: 10, trialResults: Array.from({ length: 15 }, (_, i) => ({ correct: i !== 4, responseTime: 700 + i * 30 })) },
        puzzle3: { completed: true }, puzzle4: { completed: true, pairsMatched: 6, totalMoves: 16, timeRemaining: 60 },
        puzzle5: { completed: true, accuracy: 0.9, successes: 9, totalErrors: 1, trialResults: Array.from({ length: 10 }, (_, i) => ({ trial: i, success: i !== 5 })) },
      },
      actionsLog: [],
    },
    psychometrics: { complete: true, patternTask: 14 / 15, matchingTask: 0.75, trackingTask: 0.9 },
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
    SESSION_SECRET: 'event-report-test-secret-012345',
    AUTH_MODE: 'local',
    MOCK_MODE: 'true',
    JWT_HANDOFF_JWKS_URL: `http://localhost:${JWKS_PORT}/jwks`,
    JWT_HANDOFF_ISSUER: ISSUER,
    JWT_HANDOFF_AUDIENCE: AUDIENCE,
    PUBLIC_BASE_URL: `http://localhost:${BACKEND_PORT}`,
    EVENT_PROVISIONING_API_KEYS: crypto.createHash('sha256').update(PROV_KEY, 'utf8').digest('hex'),
    ZECKATHON_API_KEY: API_KEY,
    ZECKATHON_RESULTS_URL: `http://localhost:${RESULTS_PORT}/results`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', (d) => process.stderr.write(`[srv] ${d}`));

const pgClient = new Client({ host: 'localhost', port: 5435, user: 'psytest', password: 'psytest', database: 'psytest' });
await pgClient.connect();
const fakePool = { connect: async () => ({ query: (text, params) => pgClient.query(text, params), release: () => {} }) };
const manualDrain = createReportDrain({
  getPool: () => fakePool,
  resultsUrl: `http://localhost:${RESULTS_PORT}/results`,
  apiKey: API_KEY,
});

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok && (await r.json()).database_connected) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not start: ${url}`);
}

async function waitForSql(sql, match, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const out = psql(sql);
    if (out.includes(match)) return out;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timed out waiting for "${match}" from: ${sql}`);
}

await new Promise((resolve) => jwksServer.listen(JWKS_PORT, resolve));
await new Promise((resolve) => resultsStub.listen(RESULTS_PORT, resolve));

try {
  // ── Unit: assembleReport exact §8.1 body ──────────────────────────────────
  await test('unit: assembleReport emits exact §8.1 body, occurredAt never future', () => {
    const profile = { primary: { score: 0, maxScore: 100 }, facets: { f: { score: 1, scale: 'ratio' } }, durationSeconds: 60, activityLabel: 'Escape Thea — R' };
    const body = assembleReport({ launchId: 'launch-1', profile, completed: true, eventId: 'evt_1', occurredAt: new Date(Date.now() + 3600_000) });
    assert.deepEqual(Object.keys(body).sort(), ['activity', 'completed', 'data', 'durationSeconds', 'launchId', 'maxScore', 'occurredAt', 'score'].sort());
    assert.deepEqual(Object.keys(body.data).sort(), ['eventId', 'facets', 'game'].sort());
    assert.equal(body.score, 0);
    assert.equal(body.maxScore, 100);
    assert.equal(body.completed, true);
    assert.equal(body.activity, 'Escape Thea — R');
    assert.equal(body.data.game, GAME_NAME);
    assert.ok(new Date(body.occurredAt).getTime() <= Date.now());
  });

  await test('unit: reportOnce §8.2 response matrix', async () => {
    const mk = (status) => async () => ({ status });
    const body = { launchId: 'x' };
    for (const [status, expected] of [[201, 'SENT'], [200, 'DUPLICATE'], [400, 'FAILED_NO_RETRY'], [401, 'FAILED_NO_RETRY'], [404, 'FAILED_NO_RETRY'], [500, 'RETRY'], [502, 'RETRY']]) {
      const out = await reportOnce(body, { resultsUrl: 'http://x', apiKey: 'k', fetchImpl: mk(status) });
      assert.equal(out.outcome, expected, `status ${status}`);
    }
    const net = await reportOnce(body, { resultsUrl: 'http://x', apiKey: 'k', fetchImpl: async () => { throw new Error('boom'); } });
    assert.equal(net.outcome, 'RETRY');
    // Bearer header + timeout configured, key in header not body/logs
    let seenAuth;
    await reportOnce(body, { resultsUrl: 'http://x', apiKey: 'secret-key', fetchImpl: async (_u, opts) => { seenAuth = opts.headers.authorization; return { status: 201 }; } });
    assert.equal(seenAuth, 'Bearer secret-key');
    assert.ok(!JSON.stringify(body).includes('secret-key'));
  });

  await test('unit: backoff schedule 1m/5m/30m doubling capped 24h', () => {
    assert.deepEqual([1, 2, 3, 4, 5].map(nextDelaySeconds), [60, 300, 1800, 3600, 7200]);
    assert.equal(nextDelaySeconds(20), 86400);
  });

  // ── Integration: full reporting lifecycle ─────────────────────────────────
  await waitFor(`http://localhost:${BACKEND_PORT}/api/status`);
  const provRes = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalRoundId: `zk-rep-${RUN}`, name: 'Reporting Round', endsAt: '2027-06-01T00:00:00Z', attemptRule: 'best', config: {} }),
  });
  const eventId = (await provRes.json()).eventId;

  async function completeARun() {
    const sub = `player-9201-${RUN}-${crypto.randomBytes(4).toString('hex')}`;
    const { token, payload } = signLaunch({
      sub, email: `${sub}@zeckathon.test`,
      event: { id: eventId, name: 'Reporting Round', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' },
    });
    const res = await fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    const cookie = cookieHeader(res.headers.getSetCookie().find((c) => c.startsWith('auth.sid=')));
    const me = await (await fetch(`http://localhost:${BACKEND_PORT}/auth/me`, { headers: { cookie } })).json();
    await giveConsent(`http://localhost:${BACKEND_PORT}`, cookie);
    const pres = await fetch(`http://localhost:${BACKEND_PORT}/api/assessments`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(fullRunPayload(me.user.username)),
    });
    assert.equal(pres.status, 201);
    return { jti: payload.jti, runId: (await pres.json()).runId };
  }

  await test('happy report: 201 → SENT, outbox drained, body shape + Bearer header correct', async () => {
    stubStatus = 201;
    stubRequests = [];
    const { jti } = await completeARun();
    await waitForSql(`SELECT report_status FROM event_runs WHERE launch_id='${jti}'`, 'REPORTED_SENT');
    assert.equal(psql(`SELECT COUNT(*) FROM pending_reports pr JOIN event_runs r ON r.id=pr.event_run_id WHERE r.launch_id='${jti}'`), '0');
    const req = stubRequests.find((r) => r.body?.launchId === jti);
    assert.ok(req, 'stub saw the launch');
    assert.equal(req.headers.authorization, `Bearer ${API_KEY}`);
    assert.equal(req.body.score, 0);
    assert.equal(req.body.maxScore, 100);
    assert.equal(req.body.completed, true);
    assert.equal(req.body.durationSeconds, 300);
    assert.equal(req.body.activity, 'Escape Thea — Reporting Round');
    assert.equal(req.body.data.eventId, eventId);
    assert.equal(req.body.data.game, GAME_NAME);
    assert.ok(req.body.data.facets.patternTask);
  });

  await test('5xx → stays in outbox, drain recovers and delivers on 200-duplicate', async () => {
    stubStatus = 500;
    stubRequests = [];
    const { jti } = await completeARun();
    // immediate attempt fails, row remains queued
    await waitForSql(`SELECT last_report_response FROM event_runs WHERE launch_id='${jti}'`, 'status 500');
    assert.equal(psql(`SELECT COUNT(*) FROM pending_reports pr JOIN event_runs r ON r.id=pr.event_run_id WHERE r.launch_id='${jti}'`), '1');
    stubStatus = 200; // Zeckathon already had it → duplicate
    await manualDrain.tick();
    await waitForSql(`SELECT report_status FROM event_runs WHERE launch_id='${jti}'`, 'REPORTED_DUPLICATE');
    assert.equal(psql(`SELECT COUNT(*) FROM pending_reports pr JOIN event_runs r ON r.id=pr.event_run_id WHERE r.launch_id='${jti}'`), '0');
  });

  await test('network down at submit → queued; stub back up → drain delivers', async () => {
    await new Promise((resolve) => resultsStub.close(resolve));
    stubAlive = false;
    const { jti } = await completeARun();
    await waitForSql(`SELECT COUNT(*) FROM pending_reports pr JOIN event_runs r ON r.id=pr.event_run_id WHERE r.launch_id='${jti}'`, '1');
    // internal record intact regardless
    assert.match(psql(`SELECT status FROM event_runs WHERE launch_id='${jti}'`), /COMPLETED/);
    await new Promise((resolve) => resultsStub.listen(RESULTS_PORT, resolve));
    stubAlive = true;
    stubStatus = 201;
    await manualDrain.tick();
    await waitForSql(`SELECT report_status FROM event_runs WHERE launch_id='${jti}'`, 'REPORTED_SENT');
  });

  await test('400 → FAILED_NO_RETRY: outbox row removed, loud failure state recorded', async () => {
    stubStatus = 400;
    const { jti } = await completeARun();
    await waitForSql(`SELECT report_status FROM event_runs WHERE launch_id='${jti}'`, 'FAILED');
    assert.equal(psql(`SELECT COUNT(*) FROM pending_reports pr JOIN event_runs r ON r.id=pr.event_run_id WHERE r.launch_id='${jti}'`), '0');
    assert.match(psql(`SELECT last_report_response FROM event_runs WHERE launch_id='${jti}'`), /400 no-retry/);
  });
} finally {
  server.kill('SIGTERM');
  jwksServer.close();
  if (stubAlive) resultsStub.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
