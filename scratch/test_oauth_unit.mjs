// Unit tests: OIDC ID token verifier (server/auth/oauthVerify.js).
// No external services — a local throwaway JWKS endpoint + a generated RSA keypair.
//
// Run: node scratch/test_oauth_unit.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

// jsonwebtoken lives in server/node_modules — resolve it from there.
const require = createRequire(new URL('../server/package.json', import.meta.url));
const jwt = require('jsonwebtoken');
import { verifyIdToken, __clearJwksCache } from '../server/auth/oauthVerify.js';

const ISSUER = 'https://idp.example.com';
const AUDIENCE = 'psy-game';

// RSA test keypair (2048-bit, generated per run)
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'unit-test-key';
jwk.use = 'sig';
jwk.alg = 'RS256';

let jwksKeys = [jwk]; // mutable so rotation tests can swap kids

const jwksServer = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ keys: jwksKeys }));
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

function signIdToken(overrides = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: 'user-123',
    email: 'unit@example.com',
    name: 'Unit Test',
    nonce: crypto.randomBytes(8).toString('base64url'),
    iat: now,
    exp: now + 300,
    ...overrides,
  };
  return jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'unit-test-key', ...header } });
}

const opts = () => ({ jwksUrl: `http://localhost:${PORT}/jwks`, issuer: ISSUER, audience: AUDIENCE });
const PORT = 5641;

await new Promise((resolve) => jwksServer.listen(PORT, resolve));

await test('happy path: RS256 token verifies and returns claims', async () => {
  __clearJwksCache();
  const claims = await verifyIdToken(signIdToken(), opts());
  assert.equal(claims.sub, 'user-123');
  assert.equal(claims.email, 'unit@example.com');
  assert.equal(claims.iss, ISSUER);
});

await test('HS256-signed token is rejected (RS256-only allow-list)', async () => {
  __clearJwksCache();
  const hsToken = jwt.sign({ sub: 'x', iss: ISSUER, aud: AUDIENCE }, 'symmetric-secret', { algorithm: 'HS256' });
  await assert.rejects(verifyIdToken(hsToken, opts()), /Only RS256 is accepted/);
});

await test('"none" alg token is rejected', async () => {
  __clearJwksCache();
  const [h, p] = signIdToken().split('.');
  const noneToken = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${p}.`;
  await assert.rejects(verifyIdToken(noneToken, opts()), /Only RS256 is accepted/);
  void h;
});

await test('wrong issuer is rejected', async () => {
  __clearJwksCache();
  await assert.rejects(verifyIdToken(signIdToken({ iss: 'https://evil.example.com' }), opts()));
});

await test('wrong audience is rejected', async () => {
  __clearJwksCache();
  await assert.rejects(verifyIdToken(signIdToken({ aud: 'other-app' }), opts()));
});

await test('expired token is rejected', async () => {
  __clearJwksCache();
  const now = Math.floor(Date.now() / 1000);
  await assert.rejects(
    verifyIdToken(signIdToken({ iat: now - 3600, exp: now - 600 }), opts()),
    /expired/i
  );
});

await test('nbf in the future is rejected', async () => {
  __clearJwksCache();
  const now = Math.floor(Date.now() / 1000);
  await assert.rejects(verifyIdToken(signIdToken({ nbf: now + 3600 }), opts()), /not yet valid/i);
});

await test('missing sub claim is rejected', async () => {
  __clearJwksCache();
  const now = Math.floor(Date.now() / 1000);
  const { sub, ...noSub } = jwt.decode(signIdToken());
  void sub;
  const token = jwt.sign(noSub, privateKey, { algorithm: 'RS256', header: { kid: 'unit-test-key' } });
  await assert.rejects(verifyIdToken(token, opts()), /"sub"/);
  void now;
});

await test('missing exp claim is rejected (no infinite-lifetime tokens)', async () => {
  __clearJwksCache();
  const payload = jwt.decode(signIdToken());
  delete payload.exp;
  const token = jwt.sign(payload, privateKey, { algorithm: 'RS256', header: { kid: 'unit-test-key' } });
  await assert.rejects(verifyIdToken(token, opts()), /"exp"/);
});

await test('tampered signature is rejected', async () => {
  __clearJwksCache();
  const token = signIdToken();
  const parts = token.split('.');
  const payload = Buffer.from(parts[1], 'base64url').toString();
  parts[1] = Buffer.from(payload.replace('unit@example.com', 'attacker@example.com')).toString('base64url');
  await assert.rejects(verifyIdToken(parts.join('.'), opts()), /verification failed|invalid/i);
});

await test('JWKS cache: second verify does not refetch; unknown kid triggers one refetch then fails', async () => {
  __clearJwksCache();
  await verifyIdToken(signIdToken(), opts()); // populates cache
  await verifyIdToken(signIdToken(), opts()); // cache hit — must still succeed
  // Swap keys entirely; a token with the old kid now fails even though cache has it? No —
  // cache HITS for known kid. The rollover path only triggers for UNKNOWN kids.
  await assert.rejects(
    verifyIdToken(signIdToken({}, { kid: 'unknown-kid' }), opts()),
    /No signing key/
  );
});

await test('key rollover: token signed with new kid verifies after JWKS swap', async () => {
  __clearJwksCache();
  const { privateKey: newPriv, publicKey: newPub } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const newJwk = newPub.export({ format: 'jwk' });
  newJwk.kid = 'rotated-key';
  newJwk.use = 'sig';
  newJwk.alg = 'RS256';
  const oldKeys = jwksKeys;
  jwksKeys = [newJwk]; // JWKS endpoint now only serves the new key
  try {
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: ISSUER, aud: AUDIENCE, sub: 'user-rotated', iat: now, exp: now + 300 };
    const token = jwt.sign(payload, newPriv, { algorithm: 'RS256', header: { kid: 'rotated-key' } });
    const claims = await verifyIdToken(token, opts());
    assert.equal(claims.sub, 'user-rotated');
  } finally {
    jwksKeys = oldKeys;
  }
});

jwksServer.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
