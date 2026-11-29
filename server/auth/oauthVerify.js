// =============================================================================
// Auth Module — OAuth ID Token Verifier (ported from promptwars tokenVerifier)
// =============================================================================
// Verifies OIDC ID tokens (JWTs) RS256-only against the IdP's JWKS endpoint.
//
// Security properties (non-negotiable, per AUTH_INTEGRATION_REQUIREMENTS §3.6):
//   ✓ Explicit algorithm allow-list: RS256 only — HS256 / "none" rejected
//   ✓ Signature verification via public key from JWKS (kid-keyed, cached)
//   ✓ iss / aud / exp / nbf claim validation (30 s clock-skew tolerance)
//   ✓ "sub" and "exp" required — infinite-lifetime or subject-less tokens rejected
//   ✓ Tokens are never logged and never returned — errors are sanitized
//
// The nonce claim is compared against the pending-login nonce by the strategy
// (oauth.js); replay prevention lives there (Redis SET NX EX).
// =============================================================================

import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000; // cache keys at most 10 minutes
const FETCH_TIMEOUT_MS = 10_000;

// kid → { pem, fetchedAt } per jwksUrl. In-memory only; a restart refetches.
const jwksCache = new Map();

async function fetchJwks(jwksUrl) {
  const response = await fetch(jwksUrl, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`JWKS endpoint returned ${response.status}.`);
  }
  const jwks = await response.json();
  if (!jwks || !Array.isArray(jwks.keys)) {
    throw new Error('JWKS endpoint returned no "keys" array.');
  }
  return jwks.keys;
}

function jwkToPem(jwk) {
  // Node's createPublicKey accepts JWK objects directly; export as SPKI PEM
  // so jsonwebtoken verifies against a plain RSA public key.
  const keyObject = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  return keyObject.export({ type: 'spki', format: 'pem' });
}

// getSigningKey with cache + kid rollover: on an unknown kid, refetch the JWKS
// once (key rotation) before failing.
async function getSigningKey(jwksUrl, kid, { bypassCache = false } = {}) {
  const cacheKey = `${jwksUrl}#${kid}`;
  if (!bypassCache) {
    const cached = jwksCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
      return cached.pem;
    }
  }

  const keys = await fetchJwks(jwksUrl);
  const jwk = keys.find((k) => k && k.kid === kid && k.use !== 'enc');
  if (!jwk) {
    throw new Error(`No signing key found in JWKS for kid "${kid}".`);
  }
  const pem = jwkToPem(jwk);
  jwksCache.set(cacheKey, { pem, fetchedAt: Date.now() });
  return pem;
}

/**
 * Verifies an OIDC ID token. Returns decoded claims on success, throws otherwise.
 * `issuer` and `audience` come from OAUTH_ISSUER / OAUTH_AUDIENCE.
 */
export async function verifyIdToken(idToken, { jwksUrl, issuer, audience }) {
  if (typeof idToken !== 'string' || idToken.length === 0) {
    throw new Error('Missing ID token.');
  }

  // Decode header WITHOUT verifying — only to extract alg + kid.
  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded || typeof decoded === 'string' || typeof decoded.payload === 'string') {
    throw new Error('Invalid JWT format — could not decode header.');
  }

  // RS256-only enforcement (reject HS256, none, anything else).
  if (decoded.header.alg !== 'RS256') {
    throw new Error(`Rejected token with algorithm "${decoded.header.alg}". Only RS256 is accepted.`);
  }

  const kid = decoded.header.kid ?? '';
  let publicKeyPem;
  try {
    publicKeyPem = await getSigningKey(jwksUrl, kid);
  } catch (err) {
    if (err.message.startsWith('No signing key')) {
      // Unknown kid — refetch once for key rollover, then give up.
      publicKeyPem = await getSigningKey(jwksUrl, kid, { bypassCache: true });
    } else {
      throw err;
    }
  }

  let claims;
  try {
    claims = jwt.verify(idToken, publicKeyPem, {
      algorithms: ['RS256'],
      issuer,
      audience,
      clockTolerance: 30,
    });
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new Error('Token has expired.');
    }
    if (err instanceof jwt.NotBeforeError) {
      throw new Error('Token is not yet valid (nbf).');
    }
    if (err instanceof jwt.JsonWebTokenError) {
      throw new Error(`Token verification failed: ${err.message}`);
    }
    throw err;
  }

  // Required claims: sub is the stable identifier, exp bounds the lifetime.
  if (!claims.sub) {
    throw new Error('JWT is missing required "sub" claim.');
  }
  if (!claims.exp) {
    throw new Error('JWT is missing "exp" claim. Rejecting infinite-lifetime token.');
  }

  return claims;
}

// Test hook: clear the JWKS cache (unit tests use rotating kids).
export function __clearJwksCache() {
  jwksCache.clear();
}
