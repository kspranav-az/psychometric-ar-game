// Unit tests for the ported auth module.
// Run: node scratch/test_auth_unit.mjs
import assert from 'node:assert/strict';
import {
  signCookieValue,
  verifySignedCookieValue,
  InMemorySessionStore,
  SessionService,
} from '../server/auth/session.js';
import { createAuthMiddleware } from '../server/auth/middleware.js';
import { createZethetaStrategy } from '../server/auth/zetheta.js';

let passed = 0;
let failed = 0;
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

const SECRET = 'unit-test-secret-unit-test-secret-32c';

// ── 1. Cookie sign/verify ────────────────────────────────────────────────────
await test('cookie sign/verify round-trip', () => {
  const signed = signCookieValue('abc123', SECRET);
  assert.equal(verifySignedCookieValue(signed, SECRET), 'abc123');
});

await test('tampered signature -> null', () => {
  const signed = signCookieValue('abc123', SECRET);
  const tampered = signed.slice(0, -2) + (signed.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(verifySignedCookieValue(tampered, SECRET), null);
});

await test('tampered session id -> null', () => {
  const signed = signCookieValue('abc123', SECRET);
  const [_, sig] = signed.split('.');
  assert.equal(verifySignedCookieValue(`zzz456.${sig}`, SECRET), null);
});

await test('wrong secret -> null', () => {
  const signed = signCookieValue('abc123', SECRET);
  assert.equal(verifySignedCookieValue(signed, 'wrong-secret-wrong-secret-wrong!'), null);
});

await test('garbage values -> null', () => {
  assert.equal(verifySignedCookieValue('', SECRET), null);
  assert.equal(verifySignedCookieValue('nodotsignhere', SECRET), null);
  assert.equal(verifySignedCookieValue('.onlysig', SECRET), null);
  assert.equal(verifySignedCookieValue('id.', SECRET), null);
  assert.equal(verifySignedCookieValue(null, SECRET), null);
  assert.equal(verifySignedCookieValue(undefined, SECRET), null);
});

// ── 2. SessionService over in-memory store ───────────────────────────────────
function makeService() {
  const store = new InMemorySessionStore();
  const svc = new SessionService(store, {
    name: 'auth.sid', secret: SECRET, maxAgeMs: 60_000, secure: false, sameSite: 'Lax', path: '/',
  }, { warn() {}, debug() {}, error() {}, info() {} });
  return { store, svc };
}

function fakeRes() {
  const res = {
    headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    getHeader(k) { return this.headers[k.toLowerCase()]; },
  };
  return res;
}

await test('createSession -> Set-Cookie with HttpOnly + SameSite=Lax, no Secure (dev)', async () => {
  const { svc } = makeService();
  const res = fakeRes();
  await svc.createSession({ headers: {} }, res, { username: 'alice', role: 'student' });
  const cookie = res.getHeader('set-cookie');
  assert.ok(cookie.includes('auth.sid='));
  assert.ok(cookie.includes('HttpOnly'));
  assert.ok(cookie.includes('SameSite=Lax'));
  assert.ok(!cookie.includes('Secure'));
});

await test('readSession round-trip via cookie header; sliding re-write', async () => {
  const { svc } = makeService();
  const res = fakeRes();
  await svc.createSession({ headers: {} }, res, { username: 'alice', role: 'student' });
  const cookie = res.getHeader('set-cookie').split(';')[0];
  const req = { headers: { cookie } };
  const res2 = fakeRes();
  const session = await svc.readSession(req, res2);
  assert.equal(session.user.username, 'alice');
  assert.ok(res2.getHeader('set-cookie'), 'sliding expiry must re-write the cookie');
});

await test('destroySession deletes store entry and clears cookie', async () => {
  const { store, svc } = makeService();
  const res = fakeRes();
  await svc.createSession({ headers: {} }, res, { username: 'alice', role: 'student' });
  const cookie = res.getHeader('set-cookie').split(';')[0];
  const sessionId = verifySignedCookieValue(cookie.split('=')[1], SECRET);
  assert.equal(await store.keyExists(sessionId), true);
  const res2 = fakeRes();
  await svc.destroySession({ headers: { cookie } }, res2);
  assert.equal(await store.keyExists(sessionId), false);
  assert.ok(res2.getHeader('set-cookie').includes('Max-Age=0'));
});

// ── 3. Middleware ────────────────────────────────────────────────────────────
await test('requireAuth: no cookie -> 401 with game error envelope', async () => {
  const { svc } = makeService();
  const { requireAuth } = createAuthMiddleware(svc, { logger: { warn() {}, error() {} } });
  const req = { headers: {} };
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; } };
  let nexted = false;
  await requireAuth(req, res, () => { nexted = true; });
  assert.equal(nexted, false);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { success: false, error: 'Authentication required.' });
});

await test('requireAuth: valid cookie -> next() + req.authenticatedUser', async () => {
  const { svc } = makeService();
  const { requireAuth } = createAuthMiddleware(svc, { logger: { warn() {}, error() {} } });
  const res = fakeRes();
  await svc.createSession({ headers: {} }, res, { username: 'bob', role: 'guest', guestId: 'g-1' });
  const cookie = res.getHeader('set-cookie').split(';')[0];
  const req = { headers: { cookie } };
  const res2 = fakeRes();
  let nexted = false;
  await requireAuth(req, res2, () => { nexted = true; });
  assert.equal(nexted, true);
  assert.equal(req.authenticatedUser, 'bob');
  assert.equal(req.authUser.role, 'guest');
});

await test('requireAuth: forged cookie -> 401', async () => {
  const { svc } = makeService();
  const { requireAuth } = createAuthMiddleware(svc, { logger: { warn() {}, error() {} } });
  const req = { headers: { cookie: 'auth.sid=forgedsessionid.forgedsignature' } };
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; } };
  let nexted = false;
  await requireAuth(req, res, () => { nexted = true; });
  assert.equal(nexted, false);
  assert.equal(res.statusCode, 401);
});

await test('requireAuth: store down -> 503 in production, 401 in dev', async () => {
  const throwingStore = {
    get: async () => { throw new Error('redis down'); },
    set: async () => { throw new Error('redis down'); },
    delete: async () => { throw new Error('redis down'); },
    touch: async () => { throw new Error('redis down'); },
  };
  const config = { name: 'auth.sid', secret: SECRET, maxAgeMs: 60_000, secure: true, sameSite: 'Lax', path: '/' };
  const mk = (production) => createAuthMiddleware(new SessionService(throwingStore, config), { production, logger: { warn() {}, error() {} } });

  const cookie = `auth.sid=${signCookieValue('sid', SECRET)}`;
  for (const [production, expected] of [[true, 503], [false, 401]]) {
    const { requireAuth } = mk(production);
    const req = { headers: { cookie } };
    const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; } };
    await requireAuth(req, res, () => {});
    assert.equal(res.statusCode, expected, `production=${production}`);
  }
});

await test('optionalAuth: never blocks; populates when valid', async () => {
  const { svc } = makeService();
  const { optionalAuth } = createAuthMiddleware(svc, { logger: { warn() {}, error() {} } });
  let nexted = false;
  await optionalAuth({ headers: {} }, fakeRes(), () => { nexted = true; });
  assert.equal(nexted, true);

  const res = fakeRes();
  await svc.createSession({ headers: {} }, res, { username: 'carol', role: 'student' });
  const cookie = res.getHeader('set-cookie').split(';')[0];
  const req = { headers: { cookie } };
  await optionalAuth(req, fakeRes(), () => {});
  assert.equal(req.authenticatedUser, 'carol');
});

// ── 4. Zetheta strategy against a mocked API ─────────────────────────────────
function makeStrategy({ fetchImpl, users, created }) {
  const store = new InMemorySessionStore();
  const svc = new SessionService(store, {
    name: 'auth.sid', secret: SECRET, maxAgeMs: 60_000, secure: false, sameSite: 'Lax', path: '/',
  }, { warn() {}, debug() {}, error() {}, info() {} });
  const strategy = createZethetaStrategy({
    sessionService: svc,
    findUserByCompanyUserId: async (id) => users.get(id) || null,
    createUser: async ({ companyUserId, username, role }) => {
      const u = { username, role };
      users.set(companyUserId, u);
      created.push(companyUserId);
      return u;
    },
    updateLastLogin: async () => {},
    zethetaApiUrl: 'https://zetheta.example/api/user',
    loginRedirect: '/',
    logoutRedirect: '/login',
    logger: { warn() {}, error() {}, info() {} },
  });
  return { strategy, store, svc };
}

function fakeResWithRedirect() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    getHeader(k) { return this.headers[k.toLowerCase()]; },
    redirects: [],
    redirect(url) { this.redirects.push(url); },
  };
}

const validApiBody = { success: true, data: { id: 42, name: 'Student One', email: 's@example.com' } };

await test('zetheta: success -> session cookie + redirect to login redirect', async () => {
  const users = new Map();
  const { strategy, store } = makeStrategy({ users, created: [] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => validApiBody });
  try {
    const res = fakeResWithRedirect();
    await strategy.handleLogin({ query: { token: 'opaque-token' }, headers: {} }, res);
    assert.deepEqual(res.redirects, ['/']);
    assert.ok(res.getHeader('set-cookie').includes('auth.sid='));
    assert.equal(users.get('zetheta-42').username, 'Student One');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test('zetheta: {success:false} -> redirect invalid_token, no cookie', async () => {
  const users = new Map();
  const { strategy } = makeStrategy({ users, created: [] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => ({ success: false, code: 'x', message: 'bad' }) });
  try {
    const res = fakeResWithRedirect();
    await strategy.handleLogin({ query: { token: 'bad' }, headers: {} }, res);
    assert.deepEqual(res.redirects, ['/login?error=invalid_token']);
    assert.equal(res.getHeader('set-cookie'), undefined);
    assert.equal(users.size, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test('zetheta: HTTP 500 -> redirect auth_failed, no cookie', async () => {
  const { strategy } = makeStrategy({ users: new Map(), created: [] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const err = new Error('Internal Server Error');
    err.status = 500;
    throw err;
  };
  try {
    const res = fakeResWithRedirect();
    await strategy.handleLogin({ query: { token: 'x' }, headers: {} }, res);
    assert.deepEqual(res.redirects, ['/login?error=auth_failed']);
    assert.equal(res.getHeader('set-cookie'), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test('zetheta: invalid JSON -> redirect auth_failed', async () => {
  const { strategy } = makeStrategy({ users: new Map(), created: [] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => { throw new SyntaxError('Unexpected token'); } });
  try {
    const res = fakeResWithRedirect();
    await strategy.handleLogin({ query: { token: 'x' }, headers: {} }, res);
    assert.deepEqual(res.redirects, ['/login?error=auth_failed']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test('zetheta: missing token -> redirect missing_token', async () => {
  const { strategy } = makeStrategy({ users: new Map(), created: [] });
  const res = fakeResWithRedirect();
  await strategy.handleLogin({ query: {}, headers: {} }, res);
  assert.deepEqual(res.redirects, ['/login?error=missing_token']);
});

await test('zetheta: second login reuses the same user row (no duplicate create)', async () => {
  const users = new Map();
  const created = [];
  const { strategy } = makeStrategy({ users, created });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => validApiBody });
  try {
    await strategy.handleLogin({ query: { token: 't1' }, headers: {} }, fakeResWithRedirect());
    await strategy.handleLogin({ query: { token: 't2' }, headers: {} }, fakeResWithRedirect());
    assert.equal(created.length, 1, 'createUser must run once for repeat logins');
    assert.equal(users.size, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
