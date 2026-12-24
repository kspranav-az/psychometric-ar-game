// Integration tests: server + Redis + test Postgres, per AUTH_INTEGRATION_REQUIREMENTS.md §5.
//
// Prerequisites (started by the caller):
//   docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine
//   docker run -d --name psy-auth-test-pg -p 5435:5432 -e POSTGRES_USER=psytest
//     -e POSTGRES_PASSWORD=psytest -e POSTGRES_DB=psytest postgres:16-alpine
//
// Run: node scratch/test_auth_integration.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert/strict';
import { giveConsent } from './lib/player.mjs';

const REDIS_CONTAINER = 'psy-auth-test-redis';
const PG_CONTAINER = 'psy-auth-test-pg';
const STUB_PORT = 5630; // 5600 is the always-on local demo stub — keep suites separate
const ZETHEta_PORT = 5601; // (typo guard) — real const below
const Z_PORT = 5601;
const L_PORT = 5602;
const P_PORT = 5603;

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

// ── Zetheta API stub ─────────────────────────────────────────────────────────
const stub = http.createServer((req, res) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (token === 'good-token') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ success: true, data: { id: 42, name: 'Student One', email: 's@example.com' } }));
  } else if (token === 'bad-token') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ success: false, code: 'invalid_token', message: 'bad', data: { status: 403 } }));
  } else if (token === 'boom-token') {
    res.statusCode = 500;
    res.end('internal error');
  } else if (token === 'garbage-token') {
    res.setHeader('content-type', 'application/json');
    res.end('{not json');
  } else {
    res.statusCode = 401;
    res.end(JSON.stringify({ success: false }));
  }
});

// ── Server process management ────────────────────────────────────────────────
function startServer(port, extraEnv) {
  const proc = spawn('node', ['index.js'], {
    cwd: new URL('../server/', import.meta.url).pathname,
    env: {
      ...process.env,
      PORT: String(port),
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: '5435',
      POSTGRES_USER: 'psytest',
      POSTGRES_PASSWORD: 'psytest',
      POSTGRES_DB: 'psytest',
      SESSION_SECRET: 'integration-test-session-secret-0123456',
      SESSION_MAX_AGE_MS: '10000',
      REDIS_URL: 'redis://localhost:6390',
      ZETHETA_API_URL: `http://localhost:${STUB_PORT}/user`,
      AUTH_LOGIN_REDIRECT: '/',
      AUTH_LOGOUT_REDIRECT: '/login',
      MOCK_MODE: 'true',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr.on('data', (d) => process.stderr.write(`[server:${port}] ${d}`));
  return proc;
}

async function waitFor(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function waitForDb(port) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://localhost:${port}/api/status`);
      const data = await res.json();
      if (data.database_connected) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for database on :${port}`);
}

function killServer(proc) {
  if (proc && !proc.killed) proc.kill('SIGTERM');
}

// Cookie helpers (node fetch does not persist cookies)
function sessionCookie(res) {
  const setCookies = res.headers.getSetCookie();
  const raw = setCookies.find((c) => c.startsWith('auth.sid='));
  assert.ok(raw, 'expected auth.sid Set-Cookie header');
  return raw;
}
function cookieHeader(rawSetCookie) {
  return rawSetCookie.split(';')[0];
}
function sessionIdFrom(rawSetCookie) {
  const value = rawSetCookie.split(';')[0].split('=')[1];
  return decodeURIComponent(value).split('.')[0];
}

const ASSESSMENT = (username) => ({
  username,
  totalTime: 60,
  device: { input: 'mouse', viewport: 'large' },
  synthetic: false,
  telemetry: { puzzles: {}, actionsCount: 0, actionsLog: [] },
  psychometrics: { complete: false, patternTask: null, matchingTask: null, trackingTask: null },
});

// ── Boot infrastructure ──────────────────────────────────────────────────────
console.log('🔧 Starting Zetheta stub…');
await new Promise((resolve) => stub.listen(STUB_PORT, resolve));

// ── Suite ────────────────────────────────────────────────────────────────────
let zServer = null;
try {
  console.log('🔧 Booting server in zetheta mode…');
  zServer = startServer(Z_PORT, { AUTH_MODE: 'zetheta' });
  await waitFor(`http://localhost:${Z_PORT}/health`);
  await waitForDb(Z_PORT);

  await test('zetheta: login success -> 302, cookie, Redis key, user upserted', async () => {
    const res = await fetch(`http://localhost:${Z_PORT}/auth/login?token=good-token`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    const cookie = sessionCookie(res);
    assert.ok(cookie.includes('HttpOnly'));
    assert.ok(/SameSite=Lax/i.test(cookie));
    assert.ok(!cookie.includes('Secure'), 'no Secure flag outside production');
    const key = sessionIdFrom(cookie);
    assert.equal(redisCli('exists', `auth:session:${key}`), '1');
    assert.equal(psql(`SELECT role FROM users WHERE company_user_id='zetheta-42'`), 'student');
    assert.equal(psql(`SELECT username FROM users WHERE company_user_id='zetheta-42'`), 'Student One');
    assert.ok(psql(`SELECT last_login_at IS NOT NULL FROM users WHERE company_user_id='zetheta-42'`), 't');
  });

  await test('zetheta: second login reuses row, bumps last_login_at', async () => {
    const first = psql(`SELECT last_login_at FROM users WHERE company_user_id='zetheta-42'`);
    await new Promise((r) => setTimeout(r, 1200)); // ensure measurably different timestamp
    const res = await fetch(`http://localhost:${Z_PORT}/auth/login?token=good-token`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    const second = psql(`SELECT last_login_at FROM users WHERE company_user_id='zetheta-42'`);
    assert.ok(new Date(second) > new Date(first), `last_login_at did not bump: ${first} -> ${second}`);
    assert.equal(psql(`SELECT count(*) FROM users WHERE company_user_id='zetheta-42'`), '1');
  });

  await test('zetheta: API failure -> 302 to error URL, no cookie', async () => {
    for (const [token, error] of [['bad-token', 'invalid_token'], ['boom-token', 'auth_failed'], ['garbage-token', 'auth_failed']]) {
      const res = await fetch(`http://localhost:${Z_PORT}/auth/login?token=${token}`, { redirect: 'manual' });
      assert.equal(res.status, 302, token);
      assert.equal(res.headers.get('location'), `/login?error=${error}`, token);
      assert.equal(res.headers.getSetCookie().length, 0, `${token}: no cookie expected`);
    }
  });

  await test('zetheta: /api/auth/register + login are disabled (404)', async () => {
    for (const endpoint of ['register', 'login']) {
      const res = await fetch(`http://localhost:${Z_PORT}/api/auth/${endpoint}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'x', password: 'y' }),
      });
      assert.equal(res.status, 404, endpoint);
    }
  });

  await test('guest: cookie with role guest; assessment succeeds and is attributed to guest', async () => {
    const res = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Guest Player' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(!('token' in body), 'guest response must not contain a token');
    const cookie = cookieHeader(sessionCookie(res));
    await giveConsent(`http://localhost:${Z_PORT}`, cookie);

    const save = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(ASSESSMENT('Guest Player')),
    });
    assert.equal(save.status, 201);
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username='Guest Player'`), '1');
  });

  await test('assessment: mismatched payload username -> 403 (same error text)', async () => {
    const g = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Real User' }),
    });
    const cookie = cookieHeader(sessionCookie(g));
    await giveConsent(`http://localhost:${Z_PORT}`, cookie);
    const res = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(ASSESSMENT('Someone Else')),
    });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { success: false, error: 'Token username does not match payload username.' });
  });

  await test('assessment: no cookie -> 401; forged cookie -> 401', async () => {
    const noCookie = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ASSESSMENT('x')),
    });
    assert.equal(noCookie.status, 401);

    const forged = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'auth.sid=deadbeef.forgedsignature' },
      body: JSON.stringify(ASSESSMENT('x')),
    });
    assert.equal(forged.status, 401);
  });

  await test('sliding expiry: /auth/me extends the Redis TTL', async () => {
    const g = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Slider' }),
    });
    const raw = sessionCookie(g);
    const key = sessionIdFrom(raw);
    const cookie = cookieHeader(raw);
    await new Promise((r) => setTimeout(r, 2500)); // let TTL decay (~7.5s of 10s left)
    const before = Number(redisCli('pttl', `auth:session:${key}`));
    const me = await fetch(`http://localhost:${Z_PORT}/auth/me`, { headers: { cookie } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.username, 'Slider');
    const after = Number(redisCli('pttl', `auth:session:${key}`));
    assert.ok(after > before + 1000, `TTL did not slide: before=${before} after=${after}`);
  });

  await test('/auth/status: authenticated true/false', async () => {
    const anon = await fetch(`http://localhost:${Z_PORT}/auth/status`);
    assert.deepEqual(await anon.json(), { authenticated: false });
    const g = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Status Check' }),
    });
    const cookie = cookieHeader(sessionCookie(g));
    const authed = await fetch(`http://localhost:${Z_PORT}/auth/status`, { headers: { cookie } });
    const body = await authed.json();
    assert.equal(body.authenticated, true);
    assert.equal(body.username, 'Status Check');
    assert.equal(body.role, 'guest');
  });

  await test('logout: session key deleted, cookie cleared, subsequent assessment -> 401', async () => {
    const g = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Logout User' }),
    });
    const raw = sessionCookie(g);
    const key = sessionIdFrom(raw);
    const cookie = cookieHeader(raw);
    const out = await fetch(`http://localhost:${Z_PORT}/auth/logout`, {
      method: 'POST',
      headers: { cookie },
      redirect: 'manual',
    });
    assert.equal(out.status, 302);
    assert.ok(sessionCookie(out).includes('Max-Age=0'), 'logout must clear the cookie');
    assert.equal(redisCli('exists', `auth:session:${key}`), '0');
    const after = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(ASSESSMENT('Logout User')),
    });
    assert.equal(after.status, 401);
  });

  await test('Redis down -> protected routes fail closed, static unaffected', async () => {
    execFileSync('docker', ['pause', REDIS_CONTAINER]);
    try {
      // allow ioredis to notice the failure
      await new Promise((r) => setTimeout(r, 2500));
      const res = await fetch(`http://localhost:${Z_PORT}/api/assessments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: 'auth.sid=x.y' },
        body: JSON.stringify(ASSESSMENT('x')),
      });
      assert.ok([401, 503].includes(res.status), `expected 401/503, got ${res.status}`);
      const guest = await fetch(`http://localhost:${Z_PORT}/api/auth/guest`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'No Redis' }),
      });
      assert.ok([401, 503].includes(guest.status), `expected 401/503, got ${guest.status}`);
      const health = await fetch(`http://localhost:${Z_PORT}/health`);
      assert.equal(health.status, 200, 'static content must stay up');
    } finally {
      execFileSync('docker', ['unpause', REDIS_CONTAINER]);
      await new Promise((r) => setTimeout(r, 1500));
    }
  });

  killServer(zServer);
  zServer = null;
  await new Promise((r) => setTimeout(r, 500));

  // ── Local mode ─────────────────────────────────────────────────────────────
  console.log('🔧 Booting server in local mode…');
  const lServer = startServer(L_PORT, { AUTH_MODE: 'local' });
  try {
    await waitFor(`http://localhost:${L_PORT}/health`);
    await waitForDb(L_PORT);

    await test('local: register -> Set-Cookie, no token in body', async () => {
      const res = await fetch(`http://localhost:${L_PORT}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'local_user', password: 'password123' }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(!('token' in body), 'register response must not contain a token');
      const cookie = sessionCookie(res);
      assert.ok(cookie.includes('HttpOnly'));
    });

    await test('local: login -> Set-Cookie, no token; wrong password -> 401', async () => {
      const bad = await fetch(`http://localhost:${L_PORT}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'local_user', password: 'wrong' }),
      });
      assert.equal(bad.status, 401);

      const res = await fetch(`http://localhost:${L_PORT}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'local_user', password: 'password123' }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(!('token' in body), 'login response must not contain a token');
      const cookie = cookieHeader(sessionCookie(res));
      await giveConsent(`http://localhost:${L_PORT}`, cookie);

      const save = await fetch(`http://localhost:${L_PORT}/api/assessments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(ASSESSMENT('local_user')),
      });
      assert.equal(save.status, 201);
    });

    await test('local: session survives a server restart (Redis-backed)', async () => {
      const res = await fetch(`http://localhost:${L_PORT}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'local_user', password: 'password123' }),
      });
      const cookie = cookieHeader(sessionCookie(res));
      killServer(lServer);
      await new Promise((r) => setTimeout(r, 500));
      const lServer2 = startServer(L_PORT, { AUTH_MODE: 'local' });
      try {
        await waitFor(`http://localhost:${L_PORT}/health`);
        await waitForDb(L_PORT);
        const me = await fetch(`http://localhost:${L_PORT}/auth/me`, { headers: { cookie } });
        assert.equal(me.status, 200);
        assert.equal((await me.json()).user.username, 'local_user');
      } finally {
        killServer(lServer2);
      }
    });

    // ── Production cookie flags ──────────────────────────────────────────────
    console.log('🔧 Booting server with NODE_ENV=production…');
    const pServer = startServer(P_PORT, { AUTH_MODE: 'zetheta', NODE_ENV: 'production' });
    try {
      await waitFor(`http://localhost:${P_PORT}/health`);
      await test('production: Secure cookie flag set on login', async () => {
        const res = await fetch(`http://localhost:${P_PORT}/auth/login?token=good-token`, { redirect: 'manual' });
        assert.equal(res.status, 302);
        assert.ok(sessionCookie(res).includes('Secure'), 'production cookie must be Secure');
      });
    } finally {
      killServer(pServer);
    }
  } finally {
    killServer(lServer);
  }
} finally {
  killServer(zServer);
  stub.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
