// A real server against the test Postgres and Redis, plus stubs for the two
// platforms' result endpoints and the Zeckathon launch keys. Used by the
// Result Record suites.
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../../server/package.json', import.meta.url));
export const jwt = require('jsonwebtoken');

export const RUN = Date.now().toString(36);
const ISSUER = 'https://www.zeckathon.test';
const PROV_KEY = 'provkey-result-record';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Another pair of test containers, so groups of suites can run side by side.
const PG = process.env.TEST_PG_CONTAINER || 'psy-auth-test-pg';
const PG_PORT = process.env.TEST_PG_PORT || '5435';
const REDIS_PORT = process.env.TEST_REDIS_PORT || '6390';
export const psql = (sql) => execFileSync('docker', ['exec', PG, 'psql', '-U', 'psytest', '-d', 'psytest', '-tAc', sql], { encoding: 'utf8' }).trim();

export function createRunner() {
  let passed = 0;
  let failed = 0;
  return {
    async test(name, fn) {
      try { await fn(); passed += 1; console.log(`  PASS ${name}`); } catch (err) { failed += 1; console.error(`  FAIL ${name}: ${err.message}${err.cause ? ` (${err.cause.code || err.cause.message})` : ''}`); }
    },
    fatal(err) { failed += 1; console.error(`  FATAL ${err.stack}`); },
    finish() { console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0); },
    get failed() { return failed; },
  };
}

// The cookies a browser would hold for this device.
export class Device {
  constructor(base) { this.base = base; this.jar = new Map(); }

  async fetch(path, options = {}) {
    const res = await fetch(`${this.base}${path}`, {
      redirect: 'manual', ...options,
      headers: {
        // psql() blocks this process; a kept-alive socket could be closed by then.
        connection: 'close',
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers,
      },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const at = pair.indexOf('=');
      if (/Max-Age=0/.test(c)) this.jar.delete(pair.slice(0, at)); else this.jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return res;
  }

  async json(method, path, body) {
    const res = await this.fetch(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  guest(username) { return this.json('POST', '/api/auth/guest', { username }); }
  async me() { return (await this.json('GET', '/auth/me')).body?.user ?? null; }
  async consent({ adult = true, share = false, locale = 'en', recording = true, version } = {}) {
    const noticeVersion = version ?? (await this.json('GET', '/api/status')).body.notice.version;
    return this.json('POST', '/api/consent', { recording, shareEmployers: share, adult, locale, noticeVersion });
  }
}

const SECRET = 'result-record-suite-secret-0123456789';

export async function startHarness({ port, stubPort, env = {} }) {
  const base = `http://localhost:${port}`;
  const stub = `http://localhost:${stubPort}`;
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = Object.assign(publicKey.export({ format: 'jwk' }), { kid: 'k', use: 'sig', alg: 'RS256' });
  const received = { zeckathon: [], zetheta: [] };
  const answer = { status: 201 }; // what both platforms reply to a result
  const codes = new Map();
  let claims = {};
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, stub);
      const json = (code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (url.pathname === '/jwks') return json(200, { keys: [jwk] });
      if (url.pathname === '/zk') { received.zeckathon.push(JSON.parse(body)); return json(answer.status, {}); }
      if (url.pathname === '/zt') { received.zetheta.push(JSON.parse(body)); return json(answer.status, {}); }
      if (url.pathname === '/authorize') {
        const code = crypto.randomUUID();
        codes.set(code, { nonce: url.searchParams.get('nonce'), ...claims });
        const to = new URL(url.searchParams.get('redirect_uri'));
        to.searchParams.set('code', code); to.searchParams.set('state', url.searchParams.get('state'));
        res.statusCode = 302; res.setHeader('location', to.toString()); return res.end();
      }
      if (url.pathname === '/token') {
        const now = Math.floor(Date.now() / 1000);
        const id_token = jwt.sign({ iss: 'https://zetheta.test', aud: 'client', iat: now, exp: now + 300, ...codes.get(new URLSearchParams(body).get('code')) },
          privateKey, { algorithm: 'RS256', header: { kid: 'k' } });
        return json(200, { id_token, access_token: 'x', token_type: 'Bearer' });
      }
      return json(404, {});
    });
  });
  await new Promise((r) => server.listen(stubPort, r));

  let proc;
  let log = '';
  async function boot(extra = {}) {
    proc = spawn('node', ['index.js'], {
      cwd: new URL('../../server/', import.meta.url).pathname,
      env: {
        ...process.env, PORT: String(port),
        POSTGRES_HOST: 'localhost', POSTGRES_PORT: PG_PORT, POSTGRES_USER: 'psytest', POSTGRES_PASSWORD: 'psytest', POSTGRES_DB: 'psytest',
        REDIS_URL: `redis://localhost:${REDIS_PORT}`, SESSION_SECRET: SECRET, PUBLIC_BASE_URL: base,
        AUTH_MODE: 'oauth', OAUTH_CLIENT_ID: 'client', OAUTH_CLIENT_SECRET: 'secret',
        OAUTH_AUTHORIZATION_URL: `${stub}/authorize`, OAUTH_TOKEN_URL: `${stub}/token`, OAUTH_JWKS_URL: `${stub}/jwks`,
        OAUTH_REDIRECT_URI: `${base}/auth/callback`, OAUTH_ISSUER: 'https://zetheta.test', OAUTH_AUDIENCE: 'client',
        JWT_HANDOFF_JWKS_URL: `${stub}/jwks`, JWT_HANDOFF_ISSUER: ISSUER, JWT_HANDOFF_AUDIENCE: 'escape-theta',
        ZECKATHON_API_KEY: 'zkg_test', ZECKATHON_RESULTS_URL: `${stub}/zk`,
        EVENT_PROVISIONING_API_KEYS: crypto.createHash('sha256').update(PROV_KEY).digest('hex'),
        ZETHETA_PRACTICE_REPORTING: 'true', ZETHETA_RESULTS_URL: `${stub}/zt`,
        ...env, ...extra,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Never leave a server behind when a suite crashes.
    process.once('exit', () => proc.kill('SIGKILL'));
    proc.stdout.on('data', (d) => { log += d; });
    proc.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 300; i += 1) {
      if (log.includes('schema initialized')) { await sleep(300); return; }
      await sleep(100);
    }
    throw new Error(`server did not start:\n${log.slice(-2000)}`);
  }
  async function halt() {
    if (!proc || proc.exitCode !== null) return;
    const gone = new Promise((r) => { proc.once('exit', r); });
    proc.kill('SIGTERM');
    await gone;
  }
  await boot();

  const device = () => new Device(base);
  return {
    secret: SECRET,
    base, received, answer, device,
    get log() { return log; },
    async restart(extra) { await halt(); log = ''; await boot(extra); },
    async stop() { await halt(); server.close(); server.closeAllConnections?.(); },
    async provision(id, name = 'Test Round') {
      const res = await fetch(`${base}/api/events/external`, {
        method: 'POST', headers: { authorization: `Bearer ${PROV_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ externalRoundId: `${id}-${RUN}`, name, endsAt: '2027-06-01T00:00:00Z', attemptRule: 'best', config: {} }),
      });
      return (await res.json()).eventId;
    },
    // Zeckathon launch on this device; returns the launch id.
    async launch(dev, eventId, extra = {}) {
      const now = Math.floor(Date.now() / 1000);
      const payload = {
        iss: ISSUER, aud: 'escape-theta', sub: `zk-${crypto.randomUUID()}`, jti: crypto.randomUUID(), name: 'Contest Player',
        event: { id: eventId, name: 'R', attempt_rule: 'best' }, iat: now, exp: now + 300, ...extra,
      };
      const res = await dev.fetch(`/auth/zeckathon?token=${jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'k' } })}`);
      assert.equal(res.headers.get('location'), '/', `launch answered ${res.headers.get('location')}`);
      return payload.jti;
    },
    // ZeTheta sign-in on this device.
    async signIn(dev, c) {
      claims = c;
      const login = await dev.fetch('/auth/login');
      const back = await fetch(login.headers.get('location'), { redirect: 'manual' });
      const cb = await dev.fetch(new URL(back.headers.get('location')).pathname + new URL(back.headers.get('location')).search);
      assert.equal(cb.status, 302, `sign-in answered ${cb.status}`);
    },
  };
}
