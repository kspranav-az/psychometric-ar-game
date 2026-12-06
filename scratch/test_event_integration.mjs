// Integration tests: Event mode (Zeckathon) — provisioning + JWT launch + session binding.
// Server + Redis + test Postgres + a local JWKS stub (RSA keypair), per
// IMPLEMENTATION_PLAN_EVENT_MODE.md Phases B/C.
//
// Prerequisites:
//   docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine
//   docker run -d --name psy-auth-test-pg -p 5435:5432 -e POSTGRES_USER=psytest
//     -e POSTGRES_PASSWORD=psytest -e POSTGRES_DB=psytest postgres:16-alpine
//
// Run: node scratch/test_event_integration.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');

const REDIS_CONTAINER = 'psy-auth-test-redis';
const PG_CONTAINER = 'psy-auth-test-pg';
const BACKEND_PORT = 5617;
const JWKS_PORT = 5643;
const ISSUER = 'https://www.zeckathon.test';
const AUDIENCE = 'escape-theta';
const PROV_KEY = 'provkey-event-suite';
const PROV_HASH = crypto.createHash('sha256').update(PROV_KEY, 'utf8').digest('hex');
// Unique per run so the suite is idempotent against a reused test database.
const RUN = Date.now().toString(36);

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'zeckathon-key';
jwk.use = 'sig';
jwk.alg = 'RS256';

const jwksServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ keys: [jwk] }));
});

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL ${name}: ${err.message}`);
  }
}

function redisCli(...args) {
  return execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', ...args], { encoding: 'utf8' }).trim();
}
function psql(sql) {
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', 'psytest', '-d', 'psytest', '-tAc', sql], { encoding: 'utf8' }).trim();
}

function signLaunch(overrides = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: 'player-9001',
    jti: crypto.randomBytes(12).toString('base64url'),
    name: 'Event Player One',
    email: 'player@zeckathon.test',
    event: { id: null, name: 'Round 1', ends_at: null, attempt_rule: 'best' },
    iat: now,
    exp: now + 300,
    ...overrides,
  };
  return { token: jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'zeckathon-key', ...header } }), payload };
}

function startServer() {
  return spawn('node', ['index.js'], {
    cwd: new URL('../server/', import.meta.url).pathname,
    env: {
      ...process.env,
      PORT: String(BACKEND_PORT),
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: '5435',
      POSTGRES_USER: 'psytest',
      POSTGRES_PASSWORD: 'psytest',
      POSTGRES_DB: 'psytest',
      SESSION_SECRET: 'event-integration-secret-0123456',
      REDIS_URL: 'redis://localhost:6390',
      AUTH_MODE: 'zetheta', // launch route must be AUTH_MODE-independent
      JWT_HANDOFF_JWKS_URL: `http://localhost:${JWKS_PORT}/jwks.json`,
      JWT_HANDOFF_ISSUER: ISSUER,
      JWT_HANDOFF_AUDIENCE: AUDIENCE,
      ZECKATHON_API_KEY: 'zkg_test_dummy',
      EVENT_PROVISIONING_API_KEYS: PROV_HASH,
      PUBLIC_BASE_URL: `http://localhost:${BACKEND_PORT}`,
      MOCK_MODE: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitFor(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data.database_connected) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function cookieHeader(rawSetCookie) {
  return rawSetCookie.split(';')[0];
}

await new Promise((resolve) => jwksServer.listen(JWKS_PORT, resolve));
const server = startServer();

async function provision(externalRoundId, name = 'Event Round') {
  const res = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalRoundId, name, endsAt: '2027-06-01T00:00:00Z', attemptRule: 'best', config: { roundCount: 1 } }),
  });
  return res;
}

async function launch(token) {
  return fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
}

let eventId;
try {
  await waitFor(`http://localhost:${BACKEND_PORT}/api/status`);

  await test('provision → 201 with eventId + launchUrl', async () => {
    const res = await provision('zk-ev-1-' + RUN);
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.match(body.eventId, /^evt_/);
    assert.equal(body.launchUrl, `http://localhost:${BACKEND_PORT}/auth/zeckathon`);
    assert.equal(body.status, 'ACTIVE');
    eventId = body.eventId;
  });

  await test('provisioning idempotent replay → 200 same eventId', async () => {
    const res = await provision('zk-ev-1-' + RUN);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).eventId, eventId);
  });

  await test('happy launch: 302 + cookie + session bound + run row + nonce + live guard', async () => {
    const { token, payload } = signLaunch({ event: { id: eventId, name: 'R', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' } });
    const res = await launch(token);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    const raw = res.headers.getSetCookie().find((c) => c.startsWith('auth.sid='));
    assert.ok(raw, 'auth.sid cookie expected');

    const me = await fetch(`http://localhost:${BACKEND_PORT}/auth/me`, { headers: { cookie: cookieHeader(raw) } });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.user.username, 'Event Player One');
    assert.equal(meBody.user.eventId, eventId, 'session must carry eventId');
    // launchId/attemptRule stay server-side (return-flow A7); origin tells the client which button to show
    assert.equal(meBody.user.launchId, undefined, '/auth/me must not expose launchId');
    assert.equal(meBody.user.attemptRule, undefined);
    assert.equal(meBody.user.origin, 'zeckathon');
    const sid = decodeURIComponent(cookieHeader(raw).split('=')[1]).split('.')[0];
    assert.match(redisCli('GET', `auth:session:${sid}`), new RegExp(payload.jti), 'launchId must be bound in the server-side session');

    const row = psql(`SELECT status, launch_id FROM event_runs WHERE event_id='${eventId}' AND launch_id='${payload.jti}'`);
    assert.match(row, /IN_PROGRESS/);
    assert.equal(redisCli('EXISTS', `auth:nonce:${payload.jti}`), '1');
    assert.equal(redisCli('EXISTS', `auth:event:live:${eventId}:Event Player One`), '1');
  });

  await test('real account created keyed (iss, sub)', async () => {
    // Zeckathon identities live in their own slot (account linking, 2026-12-06)
    const n = psql(`SELECT COUNT(*) FROM users WHERE zeckathon_issuer='${ISSUER}' AND zeckathon_sub='player-9001' AND oidc_issuer IS NULL`);
    assert.equal(n, '1');
  });

  await test('second live launch (fresh jti, same user) → run_in_progress', async () => {
    const { token } = signLaunch({ event: { id: eventId, name: 'R', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' } });
    const res = await launch(token);
    assert.equal(res.status, 302);
    assert.ok(res.headers.get('location').includes('error=run_in_progress'), res.headers.get('location'));
  });

  await test('replayed token → error=replay', async () => {
    const { token, payload } = signLaunch({ event: { id: eventId, name: 'R', ends_at: '2027-06-01T00:00:00Z', attempt_rule: 'best' }, sub: 'player-9002' });
    const first = await launch(token);
    assert.equal(first.status, 302);
    assert.equal(redisCli('EXISTS', `auth:nonce:${payload.jti}`), '1');
    const second = await launch(token);
    assert.ok(second.headers.get('location').includes('error=replay'), second.headers.get('location'));
  });

  await test('unknown event.id → error=unknown_event', async () => {
    const { token } = signLaunch({ event: { id: 'evt_doesnotexist', name: 'R', ends_at: null, attempt_rule: 'best' }, sub: 'player-9003' });
    const res = await launch(token);
    assert.ok(res.headers.get('location').includes('error=unknown_event'), res.headers.get('location'));
  });

  await test('token without event claim → error=unknown_event', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: ISSUER, aud: AUDIENCE, sub: 'player-9004', jti: crypto.randomBytes(12).toString('base64url'), iat: now, exp: now + 300 };
    const token = jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'zeckathon-key' } });
    const res = await launch(token);
    assert.ok(res.headers.get('location').includes('error=unknown_event'), res.headers.get('location'));
  });

  await test('CLOSED event → error=event_closed', async () => {
    const closed = await provision('zk-ev-closed-' + RUN, 'Closing Round');
    const closedId = (await closed.json()).eventId;
    const patch = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external/${closedId}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'CLOSED' }),
    });
    assert.equal(patch.status, 200);
    const { token } = signLaunch({ event: { id: closedId, name: 'R', ends_at: null, attempt_rule: 'best' }, sub: 'player-9005' });
    const res = await launch(token);
    assert.ok(res.headers.get('location').includes('error=event_closed'), res.headers.get('location'));
  });

  for (const [label, overrides, header] of [
    ['bad kid', {}, { kid: 'unknown-kid' }],
    ['wrong issuer', { iss: 'https://evil.test' }, {}],
    ['wrong audience', { aud: 'other-game' }, {}],
    ['expired', {}, {}],
  ]) {
    await test(`launch with ${label} → error=invalid_token`, async () => {
      const base = { iss: ISSUER, aud: AUDIENCE, sub: 'player-9006', jti: crypto.randomBytes(12).toString('base64url'), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300, event: { id: eventId, name: 'R', ends_at: null, attempt_rule: 'best' } };
      const payload = label === 'bad kid' ? { ...base }
        : label === 'wrong issuer' ? { ...base, iss: 'https://evil.test' }
        : label === 'wrong audience' ? { ...base, aud: 'other-game' }
        : { ...base, iat: Math.floor(Date.now() / 1000) - 3600, exp: Math.floor(Date.now() / 1000) - 60 };
      const kid = label === 'bad kid' ? 'unknown-kid' : 'zeckathon-key';
      const token = jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid } });
      const res = await launch(token);
      assert.ok(res.headers.get('location').includes('error=invalid_token'), res.headers.get('location'));
    });
  }

  await test('missing token → error=missing_token', async () => {
    const res = await fetch(`http://localhost:${BACKEND_PORT}/auth/zeckathon`, { redirect: 'manual' });
    assert.ok(res.headers.get('location').includes('error=missing_token'), res.headers.get('location'));
  });

  await test('dashboard read-back counts participants', async () => {
    const res = await fetch(`http://localhost:${BACKEND_PORT}/api/events/external/${eventId}`, {
      headers: { authorization: `Bearer ${PROV_KEY}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    // player-9001 + player-9002. 9002 shares 9001's email: before the 2026-12-06
    // linking fix its launch threw auth_failed (not counted); now it gets its own
    // account (RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md Phase 1).
    assert.equal(body.participants, 2);
    assert.equal(body.results, 0);
  });
} finally {
  server.kill('SIGTERM');
  jwksServer.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
