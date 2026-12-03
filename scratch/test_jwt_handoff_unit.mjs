// Unit tests: Zeckathon jwt-handoff strategy (server/auth/jwtHandoff.js).
// Local JWKS endpoint + generated RSA keypair; a fake in-memory Redis for the
// jti nonce store.
//
// Run: node scratch/test_jwt_handoff_unit.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
const { createJwtHandoffStrategy } = await import('../server/auth/jwtHandoff.js');
const { verifyIdToken, __clearJwksCache } = await import('../server/auth/oauthVerify.js');

const ISSUER = 'https://www.zeckathon.com';
const AUDIENCE = 'escape-theta';
const PORT = 5642;

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'handoff-key';
jwk.use = 'sig';
jwk.alg = 'RS256';

const jwksServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ keys: [jwk] }));
});

// Minimal in-memory Redis facade: only what jwtHandoff uses (set with NX EX).
function fakeRedis() {
  const store = new Map();
  return {
    store,
    async set(key, value, ...args) {
      if (args[0] === 'NX') {
        if (store.has(key)) return null;
        store.set(key, value);
        return 'OK';
      }
      store.set(key, value);
      return 'OK';
    },
  };
}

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

function signLaunch(overrides = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: 'player-42',
    jti: crypto.randomBytes(12).toString('base64url'),
    iat: now,
    exp: now + 300,
    ...overrides,
  };
  return { token: jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'handoff-key', ...header } }), payload };
}

const strategy = () => createJwtHandoffStrategy({
  redis: fakeRedis(),
  handoffConfig: { jwksUrl: `http://localhost:${PORT}/jwks`, issuer: ISSUER, audience: AUDIENCE },
  verifyIdToken,
});

await new Promise((resolve) => jwksServer.listen(PORT, resolve));

await test('happy path: valid launch token returns claims and consumes jti', async () => {
  __clearJwksCache();
  const redis = fakeRedis();
  const s = createJwtHandoffStrategy({
    redis,
    handoffConfig: { jwksUrl: `http://localhost:${PORT}/jwks`, issuer: ISSUER, audience: AUDIENCE },
    verifyIdToken,
  });
  const { token, payload } = signLaunch();
  const claims = await s.verifyLaunchToken(token);
  assert.equal(claims.sub, 'player-42');
  assert.equal(redis.store.has(`auth:nonce:${payload.jti}`), true);
});

await test('replayed jti (same token twice) → replay error', async () => {
  __clearJwksCache();
  const s = strategy();
  const { token } = signLaunch();
  await s.verifyLaunchToken(token);
  await assert.rejects(s.verifyLaunchToken(token), /replay/);
});

await test('missing jti → invalid_token', async () => {
  __clearJwksCache();
  const s = strategy();
  const { token } = signLaunch();
  const payload = jwt.decode(token);
  delete payload.jti;
  const noJti = jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'handoff-key' } });
  await assert.rejects(s.verifyLaunchToken(noJti), /invalid_token/);
});

await test('HS256 token → invalid_token (RS256-only)', async () => {
  __clearJwksCache();
  const s = strategy();
  const hs = jwt.sign({ iss: ISSUER, aud: AUDIENCE, sub: 'x', jti: 'a' }, 'sym-secret', { algorithm: 'HS256' });
  await assert.rejects(s.verifyLaunchToken(hs), /invalid_token/);
});

await test('wrong issuer / audience → invalid_token', async () => {
  __clearJwksCache();
  await assert.rejects(strategy().verifyLaunchToken(signLaunch({ iss: 'https://evil.example.com' }).token), /invalid_token/);
  __clearJwksCache();
  await assert.rejects(strategy().verifyLaunchToken(signLaunch({ aud: 'other-game' }).token), /invalid_token/);
});

await test('expired token → invalid_token; future nbf → invalid_token', async () => {
  __clearJwksCache();
  const now = Math.floor(Date.now() / 1000);
  await assert.rejects(strategy().verifyLaunchToken(signLaunch({ iat: now - 3600, exp: now - 60 }).token), /invalid_token/);
  __clearJwksCache();
  await assert.rejects(strategy().verifyLaunchToken(signLaunch({ nbf: now + 3600 }).token), /invalid_token/);
});

await test('tampered signature → invalid_token', async () => {
  __clearJwksCache();
  const parts = signLaunch().token.split('.');
  const payload = Buffer.from(parts[1], 'base64url').toString().replace('player-42', 'player-99');
  parts[1] = Buffer.from(payload).toString('base64url');
  await assert.rejects(strategy().verifyLaunchToken(parts.join('.')), /invalid_token/);
});

await test('empty token → missing_token', async () => {
  const s = strategy();
  await assert.rejects(s.verifyLaunchToken(''), /missing_token/);
  await assert.rejects(s.verifyLaunchToken(undefined), /missing_token/);
});

await test('nonce store failure → store_unavailable', async () => {
  __clearJwksCache();
  const s = createJwtHandoffStrategy({
    redis: { set: async () => { throw new Error('connection refused'); } },
    handoffConfig: { jwksUrl: `http://localhost:${PORT}/jwks`, issuer: ISSUER, audience: AUDIENCE },
    verifyIdToken,
  });
  await assert.rejects(s.verifyLaunchToken(signLaunch().token), /store_unavailable/);
});

jwksServer.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
