// Integration tests: Return flow + account linking
// (RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md, IMPLEMENTATION_PLAN_RETURN_FLOW.md).
//
// One server in AUTH_MODE=oauth with event mode on, against:
//   • a stub ZeTheta IdP (authorize/token/jwks; claims set per test)
//   • a stub Zeckathon (launch-token JWKS + round-results with controllable status/delay)
//   • a stub ZeTheta practice-results endpoint (Phase 4)
//
// Prerequisites (same containers as the other suites):
//   docker run -d --name psy-auth-test-redis -p 6390:6379 redis:7-alpine
//   docker run -d --name psy-auth-test-pg -p 5435:5432 -e POSTGRES_USER=psytest
//     -e POSTGRES_PASSWORD=psytest -e POSTGRES_DB=psytest postgres:16-alpine
//
// Run: node scratch/test_return_flow_linking.mjs
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');

const REDIS_CONTAINER = 'psy-auth-test-redis';
const PG_CONTAINER = 'psy-auth-test-pg';
const BACKEND_PORT = 5621;
const STUB_PORT = 5651;
const BASE = `http://localhost:${BACKEND_PORT}`;
const STUB = `http://localhost:${STUB_PORT}`;
const ZT_ISSUER = 'https://zetheta.test';
const ZT_AUDIENCE = 'escape-theta-client';
const ZK_ISSUER = 'https://www.zeckathon.test';
const ZK_AUDIENCE = 'escape-theta';
const RETURN_ORIGIN = 'https://www.zeckathon.test';
const PROV_KEY = 'provkey-return-flow';
const PROV_HASH = crypto.createHash('sha256').update(PROV_KEY, 'utf8').digest('hex');
const RUN = Date.now().toString(36);

function keypair(kid) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  Object.assign(jwk, { kid, use: 'sig', alg: 'RS256' });
  return { privateKey, jwk };
}
const ztKey = keypair('zt-key');
const zkKey = keypair('zk-key');

// ── Stubs ────────────────────────────────────────────────────────────────────
let nextIdpClaims = { sub: 'zt-default', email: 'default@example.test', name: 'Default User' };
const pendingCodes = new Map();
let codeCounter = 0;

const zk = { status: 201, delayMs: 0, requests: [] };
const ztResults = { status: 201, delayMs: 0, requests: [] };

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => resolve(body));
  });
}

const stub = http.createServer(async (req, res) => {
  const url = new URL(req.url, STUB);
  const json = (code, obj) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
  if (url.pathname === '/zt/jwks.json') return json(200, { keys: [ztKey.jwk] });
  if (url.pathname === '/zk/jwks.json') return json(200, { keys: [zkKey.jwk] });
  if (url.pathname === '/zt/authorize') {
    const code = `code-${++codeCounter}`;
    pendingCodes.set(code, { nonce: url.searchParams.get('nonce'), claims: { ...nextIdpClaims } });
    const target = new URL(url.searchParams.get('redirect_uri'));
    target.searchParams.set('code', code);
    target.searchParams.set('state', url.searchParams.get('state'));
    res.statusCode = 302; res.setHeader('location', target.toString()); return res.end();
  }
  if (url.pathname === '/zt/token' && req.method === 'POST') {
    const params = new URLSearchParams(await readBody(req));
    const grant = pendingCodes.get(params.get('code') || '');
    if (!grant) return json(400, { error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    const idToken = jwt.sign(
      { iss: ZT_ISSUER, aud: ZT_AUDIENCE, nonce: grant.nonce, iat: now, exp: now + 300, ...grant.claims },
      ztKey.privateKey, { algorithm: 'RS256', header: { kid: 'zt-key' } }
    );
    return json(200, { access_token: 'stub', id_token: idToken, token_type: 'Bearer', expires_in: 3600 });
  }
  if (url.pathname === '/zk/results' && req.method === 'POST') {
    const body = await readBody(req);
    zk.requests.push({ headers: req.headers, body: JSON.parse(body) });
    if (zk.delayMs) await new Promise((r) => setTimeout(r, zk.delayMs));
    if (zk.status === 'drop') { res.destroy(); return undefined; }
    return json(zk.status, { ok: zk.status < 300 });
  }
  if (url.pathname === '/zt/results' && req.method === 'POST') {
    const body = await readBody(req);
    ztResults.requests.push({ headers: req.headers, body: JSON.parse(body) });
    if (ztResults.delayMs) await new Promise((r) => setTimeout(r, ztResults.delayMs));
    return json(ztResults.status, { ok: ztResults.status < 300 });
  }
  res.statusCode = 404; res.end();
});

// ── Scaffolding ──────────────────────────────────────────────────────────────
let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  PASS ${name}`); }
  catch (err) { failed++; console.error(`  FAIL ${name}: ${err.message}`); }
}
function psql(sql) {
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', 'psytest', '-d', 'psytest', '-tAc', sql], { encoding: 'utf8' }).trim();
}
function redisCli(...args) {
  return execFileSync('docker', ['exec', REDIS_CONTAINER, 'redis-cli', ...args], { encoding: 'utf8' }).trim();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookieOf = (res) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith('auth.sid='));
  return raw ? raw.split(';')[0] : null;
};

function startServer(extraEnv = {}) {
  return spawn('node', ['index.js'], {
    cwd: new URL('../server/', import.meta.url).pathname,
    env: {
      ...process.env,
      PORT: String(BACKEND_PORT),
      POSTGRES_HOST: 'localhost', POSTGRES_PORT: '5435',
      POSTGRES_USER: 'psytest', POSTGRES_PASSWORD: 'psytest', POSTGRES_DB: 'psytest',
      SESSION_SECRET: 'return-flow-integration-secret-0123',
      REDIS_URL: 'redis://localhost:6390',
      AUTH_MODE: 'oauth',
      OAUTH_CLIENT_ID: ZT_AUDIENCE,
      OAUTH_CLIENT_SECRET: 'zt-client-secret',
      OAUTH_AUTHORIZATION_URL: `${STUB}/zt/authorize`,
      OAUTH_TOKEN_URL: `${STUB}/zt/token`,
      OAUTH_JWKS_URL: `${STUB}/zt/jwks.json`,
      OAUTH_REDIRECT_URI: `${BASE}/auth/callback`,
      OAUTH_ISSUER: ZT_ISSUER,
      OAUTH_AUDIENCE: ZT_AUDIENCE,
      JWT_HANDOFF_JWKS_URL: `${STUB}/zk/jwks.json`,
      JWT_HANDOFF_ISSUER: ZK_ISSUER,
      JWT_HANDOFF_AUDIENCE: ZK_AUDIENCE,
      ZECKATHON_RESULTS_URL: `${STUB}/zk/results`,
      ZECKATHON_API_KEY: 'zkg_test_return_flow',
      ZECKATHON_RETURN_ORIGIN: RETURN_ORIGIN,
      EVENT_PROVISIONING_API_KEYS: PROV_HASH,
      PUBLIC_BASE_URL: BASE,
      ZETHETA_RESULTS_URL: `${STUB}/zt/results`,
      ZETHETA_GAMES_URL: 'https://zetheta.test/candidate/games',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitFor(timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const data = await (await fetch(`${BASE}/api/status`)).json();
      if (data.database_connected) return;
    } catch {}
    await sleep(400);
  }
  throw new Error('server did not come up');
}

// ZeTheta sign-in round trip with the given id_token claims → session cookie.
async function zethetaLogin(claims) {
  nextIdpClaims = claims;
  const login = await fetch(`${BASE}/auth/login`, { redirect: 'manual' });
  assert.equal(login.status, 302);
  const auth = await fetch(login.headers.get('location'), { redirect: 'manual' });
  const cb = await fetch(auth.headers.get('location'), { redirect: 'manual' });
  return { status: cb.status, location: cb.headers.get('location'), cookie: cookieOf(cb) };
}

async function provision(externalRoundId, attemptRule = 'best') {
  const res = await fetch(`${BASE}/api/events/external`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalRoundId, name: 'Return Flow Round', endsAt: '2027-06-01T00:00:00Z', attemptRule, config: { roundCount: 1 } }),
  });
  assert.ok([200, 201].includes(res.status), `provision ${res.status}`);
  return (await res.json()).eventId;
}

function launchToken(eventId, overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ZK_ISSUER, aud: ZK_AUDIENCE,
    sub: 'zk:1', jti: crypto.randomBytes(12).toString('base64url'),
    name: 'Zk Player', email: 'zk.player@example.test',
    event: { id: eventId, name: 'Round', attempt_rule: 'best' },
    iat: now, exp: now + 300,
    ...overrides,
  };
  return { token: jwt.sign(payload, zkKey.privateKey, { algorithm: 'RS256', header: { kid: 'zk-key' } }), payload };
}

async function zeckathonLaunch(eventId, overrides = {}) {
  const { token, payload } = launchToken(eventId, overrides);
  const res = await fetch(`${BASE}/auth/zeckathon?token=${encodeURIComponent(token)}`, { redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location'), cookie: cookieOf(res), payload };
}

const PUZZLES_DONE = Object.fromEntries(['puzzle1', 'puzzle2', 'puzzle3', 'puzzle4', 'puzzle5']
  .map((k) => [k, { completed: true, skipped: false }]));
function runPayload(username, { complete = true } = {}) {
  return {
    username, totalTime: 321,
    telemetry: { puzzles: complete ? PUZZLES_DONE : { puzzle2: { completed: true } }, actionsCount: 0, actionsLog: [] },
    psychometrics: { complete, fluidReasoning: 0.5 },
  };
}
async function postRun(cookie, username, opts) {
  const res = await fetch(`${BASE}/api/assessments`, {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(runPayload(username, opts)),
  });
  return { status: res.status, body: await res.json() };
}
async function me(cookie) {
  const res = await fetch(`${BASE}/auth/me`, { headers: { cookie } });
  return res.status === 200 ? (await res.json()).user : null;
}

// ── Run ──────────────────────────────────────────────────────────────────────
await new Promise((resolve) => stub.listen(STUB_PORT, resolve));
let server = startServer();
let serverLog = '';
const collect = (proc) => { proc.stdout.on('data', (d) => { serverLog += d; }); proc.stderr.on('data', (d) => { serverLog += d; }); };
collect(server);

try {
  await waitFor();
  const eventId = await provision(`rf-${RUN}`);

  // ── Phase 1: linking safety ─────────────────────────────────────────────────
  console.log('Phase 1 — linking safety');

  await test('ZeTheta then Zeckathon, same email: both succeed (no auth_failed)', async () => {
    const email = `both-${RUN}@example.test`;
    const zt = await zethetaLogin({ sub: `zt-a-${RUN}`, email, name: `Alice ${RUN}` });
    assert.equal(zt.status, 302); assert.equal(zt.location, '/'); assert.ok(zt.cookie);
    const launch = await zeckathonLaunch(eventId, { sub: `zk:a-${RUN}`, email, name: `Alice ${RUN}` });
    assert.equal(launch.status, 302);
    assert.equal(launch.location, '/', `launch redirected to ${launch.location}`);
  });

  await test('Zeckathon then ZeTheta, same email: both succeed', async () => {
    const email = `rev-${RUN}@example.test`;
    const launch = await zeckathonLaunch(eventId, { sub: `zk:b-${RUN}`, email, name: `Bob ${RUN}` });
    assert.equal(launch.location, '/');
    const zt = await zethetaLogin({ sub: `zt-b-${RUN}`, email, name: `Bob ${RUN}` });
    assert.equal(zt.status, 302); assert.equal(zt.location, '/');
  });

  await test('password row keeps no external identity; sign-in got its own account', async () => {
    const email = `pw2-${RUN}@example.test`;
    psql(`INSERT INTO users (username, password, email, role) VALUES ('pw2-user-${RUN}', 'hash', '${email}', 'student')`);
    const zt = await zethetaLogin({ sub: `zt-pw2-${RUN}`, email, name: `Pw2 ${RUN}` });
    assert.equal(zt.location, '/');
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE username='pw2-user-${RUN}' AND oidc_issuer IS NULL`), '1');
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE oidc_sub='zt-pw2-${RUN}' AND username <> 'pw2-user-${RUN}'`), '1');
  });

  await test('repeat sign-in reuses the same row', async () => {
    const claims = { sub: `zt-rep-${RUN}`, email: `rep-${RUN}@example.test`, name: `Rep ${RUN}` };
    await zethetaLogin(claims); await zethetaLogin(claims);
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE oidc_sub='zt-rep-${RUN}'`), '1');
  });

  // @@PHASE2@@
} catch (err) {
  failed++;
  console.error(`  FATAL ${err.message}`);
} finally {
  server.kill('SIGTERM');
  stub.close();
}

if (failed > 0) {
  console.error('--- server log (tail) ---');
  console.error(serverLog.split('\n').slice(-40).join('\n'));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
