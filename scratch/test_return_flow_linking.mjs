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
import { giveConsent } from './lib/player.mjs';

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
    const answered = zk.status;
    zk.requests.push({ headers: req.headers, body: JSON.parse(body), answered });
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
      REPORT_DRAIN_INTERVAL_MS: '1000',
      ZETHETA_PRACTICE_REPORTING: 'true',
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
    psychometrics: { complete, patternTask: 0.5 },
  };
}
async function postRun(cookie, username, opts) {
  await giveConsent(BASE, cookie);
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

async function restart(extraEnv = {}) {
  server.kill('SIGTERM');
  await new Promise((r) => server.once('exit', r));
  server = startServer(extraEnv);
  collect(server);
  await waitFor();
  await sleep(500); // initDb (migrations) runs right after the pool connects
}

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

  // ── Phase 2: return flow ────────────────────────────────────────────────────
  console.log('Phase 2 — return flow');
  const RET = `${RETURN_ORIGIN}/hackathons/38#round-1`;
  let seq = 0;
  const fresh = (extra = {}) => ({ sub: `zk:p2-${RUN}-${++seq}`, email: `p2-${RUN}-${seq}@example.test`, name: `P2 ${RUN} ${seq}`, ...extra });
  const reqsFor = (launchId) => zk.requests.filter((r) => r.body?.launchId === launchId);
  const finishWith = async (status, { delayMs = 0, extra = {} } = {}) => {
    zk.status = status; zk.delayMs = delayMs;
    const l = await zeckathonLaunch(eventId, fresh({ return_url: RET, ...extra }));
    assert.equal(l.location, '/', `launch → ${l.location}`);
    const user = await me(l.cookie);
    const t0 = Date.now();
    const fin = await postRun(l.cookie, user.username);
    zk.status = 201; zk.delayMs = 0;
    return { ...l, user, fin, ms: Date.now() - t0 };
  };

  await test('A1: valid return_url stored exactly; /auth/me shows origin + returnUrl, never launchId', async () => {
    const l = await zeckathonLaunch(eventId, fresh({ return_url: RET }));
    const u = await me(l.cookie);
    assert.equal(u.origin, 'zeckathon');
    assert.equal(u.returnUrl, RET);
    assert.equal(u.launchId, undefined);
    assert.equal(u.eventId, eventId);
  });

  await test('A1: token without return_url launches; fallback is the Zeckathon origin', async () => {
    const l = await zeckathonLaunch(eventId, fresh());
    assert.equal(l.location, '/');
    assert.equal((await me(l.cookie)).returnUrl, RETURN_ORIGIN);
  });

  await test('A1: off-origin / http / userinfo return_url rejected → fallback', async () => {
    for (const bad of ['https://evil.test/x', `http://www.zeckathon.test/x`, 'https://user:pw@www.zeckathon.test/x', 'javascript:alert(1)']) {
      const l = await zeckathonLaunch(eventId, fresh({ return_url: bad }));
      assert.equal(l.location, '/');
      assert.equal((await me(l.cookie)).returnUrl, RETURN_ORIGIN, bad);
    }
    assert.match(serverLog, /return_url rejected/);
  });

  await test('A5: verified refusal (run_in_progress, unknown_event) carries src + validated return', async () => {
    const claims = fresh({ return_url: RET });
    await zeckathonLaunch(eventId, claims);
    const again = await zeckathonLaunch(eventId, claims);
    const u = new URL(again.location, BASE);
    assert.equal(u.searchParams.get('error'), 'run_in_progress');
    assert.equal(u.searchParams.get('src'), 'zeckathon');
    assert.equal(u.searchParams.get('return'), RET);
    const unknown = new URL((await zeckathonLaunch('evt_nope', fresh({ return_url: RET }))).location, BASE);
    assert.equal(unknown.searchParams.get('error'), 'unknown_event');
    assert.equal(unknown.searchParams.get('return'), RET);
  });

  await test('A5: unverified token → no return link (claims untrusted)', async () => {
    const now = Math.floor(Date.now() / 1000);
    const forged = (await import('node:module')).createRequire(new URL('../server/package.json', import.meta.url))('jsonwebtoken')
      .sign({ iss: ZK_ISSUER, aud: 'escape-theta', sub: 'zk:forged', jti: `f-${RUN}`, return_url: 'https://www.zeckathon.test/evil', iat: now, exp: now + 300 }, 'not-the-key', { algorithm: 'HS256' });
    const res = await fetch(`${BASE}/auth/zeckathon?token=${encodeURIComponent(forged)}`, { redirect: 'manual' });
    const u = new URL(res.headers.get('location'), BASE);
    assert.equal(u.searchParams.get('error'), 'invalid_token');
    assert.equal(u.searchParams.get('src'), 'zeckathon');
    assert.equal(u.searchParams.get('return'), null);
  });

  await test('A2: finish + Zeckathon 201 → report recorded, returnUrl, summary (no score number)', async () => {
    const { fin, payload } = await finishWith(201);
    assert.equal(fin.status, 201);
    assert.equal(fin.body.eventRun, true);
    assert.equal(fin.body.report, 'recorded');
    assert.equal(fin.body.returnUrl, RET);
    assert.deepEqual(fin.body.summary, { completed: true, systemsRestored: 5, systemsTotal: 5, durationSeconds: 321 });
    assert.equal(reqsFor(payload.jti).length, 1);
    assert.equal(psql(`SELECT report_status FROM event_runs WHERE launch_id='${payload.jti}'`), 'REPORTED_SENT');
  });

  await test('A2: Zeckathon 200 duplicate → recorded', async () => {
    const { fin } = await finishWith(200);
    assert.equal(fin.body.report, 'recorded');
  });

  await test('A2: Zeckathon 400 (terminal) → failed, button still offered', async () => {
    const { fin } = await finishWith(400);
    assert.equal(fin.body.report, 'failed');
    assert.equal(fin.body.returnUrl, RET);
  });

  let pendingLaunch;
  await test('A2: Zeckathon 503 → pending; outbox row kept', async () => {
    const { fin, payload } = await finishWith(503);
    assert.equal(fin.body.report, 'pending');
    assert.equal(psql(`SELECT COUNT(*) FROM pending_reports p JOIN event_runs r ON r.id=p.event_run_id WHERE r.launch_id='${payload.jti}'`), '1');
    pendingLaunch = payload.jti;
  });

  await test('A2: outage recovers → drain delivers the SAME body once; run-status flips to recorded', async () => {
    zk.status = 201;
    psql(`UPDATE pending_reports SET next_attempt_at = now() FROM event_runs r WHERE r.id=pending_reports.event_run_id AND r.launch_id='${pendingLaunch}'`);
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && psql(`SELECT report_status FROM event_runs WHERE launch_id='${pendingLaunch}'`) !== 'REPORTED_SENT') await sleep(250);
    assert.equal(psql(`SELECT report_status FROM event_runs WHERE launch_id='${pendingLaunch}'`), 'REPORTED_SENT');
    const sent = reqsFor(pendingLaunch);
    // The inline 503 normally reaches the stub (2+ requests); a network-level
    // failure of that attempt (stale keep-alive socket) is also a valid retry
    // path, so assert the invariants rather than an exact request count.
    assert.ok(sent.length >= 1, 'drain delivered');
    assert.equal(sent.filter((r) => r.answered === 201).length, 1, `exactly one successful delivery; got ${JSON.stringify(sent.map((r) => r.answered))}`);
    assert.equal(sent.at(-1).answered, 201, 'the successful delivery is the last one');
    for (const r of sent) assert.deepEqual(r.body, sent[0].body, 'every retry resends the identical body');
    const count = sent.length;
    await sleep(2500);
    assert.equal(reqsFor(pendingLaunch).length, count, 'no further deliveries after success');
  });

  await test('A2: slow Zeckathon (7 s) → response within ≈5 s as pending', async () => {
    const { fin, ms } = await finishWith(201, { delayMs: 7000 });
    assert.equal(fin.body.report, 'pending');
    assert.ok(ms < 6500, `finish took ${ms} ms`);
  });

  await test('A2: network drop → pending', async () => {
    const { fin } = await finishWith('drop');
    assert.equal(fin.body.report, 'pending');
  });

  await test('F7: repeat finish returns the stored outcome; no re-score, no re-report', async () => {
    const { fin, cookie, user, payload } = await finishWith(201);
    const before = psql(`SELECT score_profile::text FROM event_runs WHERE launch_id='${payload.jti}'`);
    const again = await postRun(cookie, user.username, { complete: false });
    assert.equal(again.status, 200);
    assert.equal(again.body.alreadyFinished, true);
    assert.equal(again.body.report, 'recorded');
    assert.equal(again.body.completed, true);
    assert.equal(psql(`SELECT score_profile::text FROM event_runs WHERE launch_id='${payload.jti}'`), before);
    assert.equal(reqsFor(payload.jti).length, 1);
    assert.equal(fin.body.report, 'recorded');
  });

  await test('A2: run-status endpoint reports the run state', async () => {
    const { cookie } = await finishWith(201);
    const st = await (await fetch(`${BASE}/api/events/run-status`, { headers: { cookie } })).json();
    assert.equal(st.finished, true);
    assert.equal(st.report, 'recorded');
    assert.equal(st.returnUrl, RET);
  });

  await test('A4: leave mid-run → ABANDONED, not reported, lock released, session ended, relaunch works', async () => {
    const claims = fresh({ return_url: RET });
    const l = await zeckathonLaunch(eventId, claims);
    const u = await me(l.cookie);
    assert.equal(redisCli('EXISTS', `auth:event:live:${eventId}:${u.username}`), '1');
    const res = await fetch(`${BASE}/api/events/leave`, { method: 'POST', headers: { cookie: l.cookie } });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.returnUrl, RET);
    assert.equal(psql(`SELECT status || ':' || report_status FROM event_runs WHERE launch_id='${l.payload.jti}'`), 'ABANDONED:NOT_REPORTED');
    assert.equal(redisCli('EXISTS', `auth:event:live:${eventId}:${u.username}`), '0');
    assert.equal(await me(l.cookie), null, 'session must be destroyed');
    assert.equal(reqsFor(l.payload.jti).length, 0, 'D1 default: abandoned run not reported');
    const relaunch = await zeckathonLaunch(eventId, claims);
    assert.equal(relaunch.location, '/', `relaunch → ${relaunch.location}`);
  });

  await test('A4: leave without an event session → 400', async () => {
    const zt = await zethetaLogin({ sub: `zt-leave-${RUN}`, email: `leave-${RUN}@example.test`, name: `Leave ${RUN}` });
    const res = await fetch(`${BASE}/api/events/leave`, { method: 'POST', headers: { cookie: zt.cookie } });
    assert.equal(res.status, 400);
  });

  await test('A7: ZeTheta sign-in session → origin zetheta; guest → other', async () => {
    const zt = await zethetaLogin({ sub: `zt-org-${RUN}`, email: `org-${RUN}@example.test`, name: `Org ${RUN}` });
    assert.equal((await me(zt.cookie)).origin, 'zetheta');
    const g = await fetch(`${BASE}/api/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: `Guest ${RUN}` }) });
    const gu = await me(cookieOf(g));
    assert.equal(gu.origin, 'other');
    assert.equal(gu.returnUrl, undefined);
  });

  await test('A5: /api/status exposes the allowed return origin', async () => {
    const st = await (await fetch(`${BASE}/api/status`)).json();
    assert.equal(st.zeckathon_return_origin, RETURN_ORIGIN);
  });

  // ── Phase 3: two identity slots + linking ──────────────────────────────────
  console.log('Phase 3 — account linking');
  const rowsFor = (where) => psql(`SELECT username || '|' || COALESCE(oidc_sub,'-') || '|' || COALESCE(zeckathon_sub,'-') FROM users WHERE ${where} ORDER BY created_at`);

  await test('B2: ZeTheta then Zeckathon, same email → ONE account holding both identities', async () => {
    const email = `link1-${RUN}@example.test`;
    const zt = await zethetaLogin({ sub: `zt-l1-${RUN}`, email, name: `Link One ${RUN}` });
    const l = await zeckathonLaunch(eventId, { sub: `zk:l1-${RUN}`, email, name: `Zk Link One ${RUN}` });
    assert.equal(l.location, '/');
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE lower(email)=lower('${email}')`), '1', rowsFor(`email='${email}'`));
    assert.equal(rowsFor(`email='${email}'`), `Link One ${RUN}|zt-l1-${RUN}|zk:l1-${RUN}`);
    assert.equal((await me(zt.cookie)).username, (await me(l.cookie)).username);
    // both sign-ins keep working afterwards
    const zt2 = await zethetaLogin({ sub: `zt-l1-${RUN}`, email, name: `Link One ${RUN}` });
    assert.equal((await me(zt2.cookie)).origin, 'zetheta');
  });

  await test('B2: Zeckathon then ZeTheta (email case differs) → ONE account', async () => {
    const email = `Link2-${RUN}@Example.test`;
    await zeckathonLaunch(eventId, { sub: `zk:l2-${RUN}`, email, name: `Link Two ${RUN}` });
    await zethetaLogin({ sub: `zt-l2-${RUN}`, email: email.toLowerCase(), name: `Link Two ${RUN}` });
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE lower(email)=lower('${email}')`), '1');
    assert.equal(rowsFor(`lower(email)=lower('${email}')`), `Link Two ${RUN}|zt-l2-${RUN}|zk:l2-${RUN}`);
  });

  await test('B2: a filled slot is never overwritten — second Zeckathon identity gets a new account', async () => {
    const email = `link1-${RUN}@example.test`;
    const l = await zeckathonLaunch(eventId, { sub: `zk:l1b-${RUN}`, email, name: `Intruder ${RUN}` });
    assert.equal(l.location, '/');
    assert.equal(psql(`SELECT zeckathon_sub FROM users WHERE oidc_sub='zt-l1-${RUN}'`), `zk:l1-${RUN}`);
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE zeckathon_sub='zk:l1b-${RUN}' AND oidc_sub IS NULL`), '1');
  });

  await test('B2: same-platform-only accounts are not merged (two Zeckathon players, same email)', async () => {
    const email = `same-${RUN}@example.test`;
    await zeckathonLaunch(eventId, { sub: `zk:s1-${RUN}`, email, name: `Same A ${RUN}` });
    await zeckathonLaunch(eventId, { sub: `zk:s2-${RUN}`, email, name: `Same B ${RUN}` });
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE email='${email}'`), '2');
  });

  await test('B2: ambiguous (2 Zeckathon accounts share the email) → ZeTheta gets a new account, no error', async () => {
    const email = `same-${RUN}@example.test`;
    const zt = await zethetaLogin({ sub: `zt-s-${RUN}`, email, name: `Same Z ${RUN}` });
    assert.equal(zt.location, '/');
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE email='${email}' AND oidc_sub IS NOT NULL AND zeckathon_sub IS NOT NULL`), '0');
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE email='${email}'`), '3');
  });

  await test('B2: never links onto legacy-handoff / non-student rows', async () => {
    const e1 = `legacy-${RUN}@example.test`;
    psql(`INSERT INTO users (username, company_user_id, email, role, zeckathon_issuer, zeckathon_sub) VALUES ('legacy-${RUN}', 'cu-${RUN}', '${e1}', 'student', '${ZK_ISSUER}', 'zk:legacy-${RUN}')`);
    await zethetaLogin({ sub: `zt-legacy-${RUN}`, email: e1, name: `Legacy Z ${RUN}` });
    assert.equal(psql(`SELECT COALESCE(oidc_sub,'') FROM users WHERE username='legacy-${RUN}'`), '');
    const e2 = `admin-${RUN}@example.test`;
    psql(`INSERT INTO users (username, email, role, zeckathon_issuer, zeckathon_sub) VALUES ('admin-${RUN}', '${e2}', 'admin', '${ZK_ISSUER}', 'zk:admin-${RUN}')`);
    await zethetaLogin({ sub: `zt-admin-${RUN}`, email: e2, name: `Admin Z ${RUN}` });
    assert.equal(psql(`SELECT COALESCE(oidc_sub,'') FROM users WHERE username='admin-${RUN}'`), '');
  });

  await test('B1: pre-split Zeckathon row (identity in the oidc slot) is still found — no duplicate', async () => {
    psql(`INSERT INTO users (username, email, role, oidc_issuer, oidc_sub) VALUES ('presplit-${RUN}', 'presplit-${RUN}@example.test', 'student', '${ZK_ISSUER}', 'zk:presplit-${RUN}')`);
    const l = await zeckathonLaunch(eventId, { sub: `zk:presplit-${RUN}`, email: `presplit-${RUN}@example.test`, name: 'Other Name' });
    assert.equal((await me(l.cookie)).username, `presplit-${RUN}`);
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE email='presplit-${RUN}@example.test'`), '1');
  });

  await test('B4 migration: boot moves Zeckathon identities into their slot; ZeTheta rows untouched', async () => {
    psql(`INSERT INTO users (username, email, role, oidc_issuer, oidc_sub) VALUES ('mig-${RUN}', 'mig-${RUN}@example.test', 'student', '${ZK_ISSUER}', 'zk:mig-${RUN}')`);
    await restart();
    assert.equal(rowsFor(`username IN ('mig-${RUN}','presplit-${RUN}')`), `presplit-${RUN}|-|zk:presplit-${RUN}\nmig-${RUN}|-|zk:mig-${RUN}`);
    assert.equal(psql(`SELECT COUNT(*) FROM users WHERE oidc_issuer='${ZK_ISSUER}'`), '0');
    assert.equal(psql(`SELECT zeckathon_sub FROM users WHERE oidc_sub='zt-l1-${RUN}'`), `zk:l1-${RUN}`);
    const l = await zeckathonLaunch(eventId, { sub: `zk:mig-${RUN}`, email: `mig-${RUN}@example.test` });
    assert.equal((await me(l.cookie)).username, `mig-${RUN}`);
  });

  // ── Phase 4: practice reporting to ZeTheta + routing ───────────────────────
  console.log('Phase 4 — practice reporting + routing');
  const GAMES_URL = 'https://zetheta.test/candidate/games';
  const ztFor = (sub) => ztResults.requests.filter((r) => r.body?.sub === sub);

  await test('A6: ZeTheta session normal run → reported with ZeTheta sub; Back to ZeTheta link', async () => {
    ztResults.status = 201;
    const zt = await zethetaLogin({ sub: `zt-p4-${RUN}`, email: `p4-${RUN}@example.test`, name: `P4 ${RUN}` });
    const u = await me(zt.cookie);
    assert.equal(u.returnUrl, GAMES_URL);
    const fin = await postRun(zt.cookie, u.username);
    assert.equal(fin.status, 201);
    assert.equal(fin.body.mode, 'postgres');
    assert.deepEqual(fin.body.practice, { report: 'recorded', returnUrl: GAMES_URL });
    const sent = ztFor(`zt-p4-${RUN}`);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers.authorization, 'Bearer zt-client-secret');
    assert.deepEqual(Object.keys(sent[0].body).sort(), ['completed', 'durationSeconds', 'launchId', 'maxScore', 'occurredAt', 'score', 'sub']);
    assert.match(sent[0].body.launchId, /^practice-/);
    assert.equal(sent[0].body.completed, true);
    assert.equal(sent[0].body.durationSeconds, 321);
    assert.equal(psql(`SELECT status FROM practice_reports WHERE launch_id='${sent[0].body.launchId}'`), 'REPORTED_SENT');
  });

  await test('B3: merged account — normal run uses the ZeTheta sub; event run goes only to Zeckathon', async () => {
    const email = `link1-${RUN}@example.test`; // merged in Phase 3: zt-l1 + zk:l1
    const zt = await zethetaLogin({ sub: `zt-l1-${RUN}`, email, name: `Link One ${RUN}` });
    const u = await me(zt.cookie);
    await postRun(zt.cookie, u.username);
    assert.equal(ztFor(`zt-l1-${RUN}`).length, 1);
    assert.equal(ztResults.requests.filter((r) => r.body?.sub === `zk:l1-${RUN}`).length, 0, 'never the Zeckathon sub');
    // event run on the same merged account
    const ztBefore = ztResults.requests.length;
    const ev2 = await provision(`rf2-${RUN}`);
    const l = await zeckathonLaunch(ev2, { sub: `zk:l1-${RUN}`, email, return_url: `${RETURN_ORIGIN}/x` });
    assert.equal((await me(l.cookie)).username, u.username, 'same merged account');
    const fin = await postRun(l.cookie, u.username);
    assert.equal(fin.body.eventRun, true);
    assert.equal(fin.body.practice, undefined);
    assert.equal(zk.requests.filter((r) => r.body?.launchId === l.payload.jti).length, 1, 'reported to Zeckathon by launchId');
    assert.equal(ztResults.requests.length, ztBefore, 'event run never reported to ZeTheta');
  });

  await test('B3: guest run → never reported, no practice block', async () => {
    const before = ztResults.requests.length;
    const g = await fetch(`${BASE}/api/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: `Link One ${RUN}` }) });
    const fin = await postRun(cookieOf(g), `Link One ${RUN}`);
    assert.equal(fin.status, 201);
    assert.equal(fin.body.practice, undefined);
    assert.equal(ztResults.requests.length, before, 'a guest named like a real account must not report as them');
  });

  await test('A6: ZeTheta 503 → pending; drain delivers the same body', async () => {
    ztResults.status = 503;
    const zt = await zethetaLogin({ sub: `zt-p4b-${RUN}`, email: `p4b-${RUN}@example.test`, name: `P4b ${RUN}` });
    const u = await me(zt.cookie);
    const fin = await postRun(zt.cookie, u.username);
    ztResults.status = 201;
    assert.equal(fin.body.practice.report, 'pending');
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && ztFor(`zt-p4b-${RUN}`).filter((r) => r.headers).length < 2) await sleep(250);
    await sleep(300);
    const sent = ztFor(`zt-p4b-${RUN}`);
    assert.ok(sent.length >= 2, `expected a drained retry, got ${sent.length}`);
    for (const r of sent) assert.deepEqual(r.body, sent[0].body);
    assert.equal(psql(`SELECT status FROM practice_reports WHERE launch_id='${sent[0].body.launchId}'`), 'REPORTED_SENT');
  });

  await test('A6: ZeTheta 4xx → failed (no retry)', async () => {
    ztResults.status = 422;
    const zt = await zethetaLogin({ sub: `zt-p4c-${RUN}`, email: `p4c-${RUN}@example.test`, name: `P4c ${RUN}` });
    const fin = await postRun(zt.cookie, (await me(zt.cookie)).username);
    ztResults.status = 201;
    assert.equal(fin.body.practice.report, 'failed');
    await sleep(2500);
    assert.equal(ztFor(`zt-p4c-${RUN}`).length, 1);
  });

  await test('A6: reporting flag off → nothing sent, Back to ZeTheta still offered', async () => {
    await restart({ ZETHETA_PRACTICE_REPORTING: 'false' });
    const before = ztResults.requests.length;
    const zt = await zethetaLogin({ sub: `zt-p4d-${RUN}`, email: `p4d-${RUN}@example.test`, name: `P4d ${RUN}` });
    const fin = await postRun(zt.cookie, (await me(zt.cookie)).username);
    assert.deepEqual(fin.body.practice, { report: 'disabled', returnUrl: GAMES_URL });
    assert.equal(ztResults.requests.length, before);
  });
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
