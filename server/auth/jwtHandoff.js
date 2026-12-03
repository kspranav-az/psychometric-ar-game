// =============================================================================
// Auth Module — JWT Handoff Strategy (Zeckathon launch tokens)
// =============================================================================
// Verifies short-lived RS256 launch tokens issued by the Zeckathon platform
// and hands them off to a standard Redis-backed session. Distinct from:
//   - the zetheta handoff (opaque bearer token validated over HTTP), and
//   - the OAuth/OIDC strategy (Authorization Code + PKCE flow).
//
// Contract (EVENT_MODE_INTEGRATION_SPEC.md §4.2 + AUTH_INTEGRATION_REQUIREMENTS
// §"Event Mode (Zeckathon)"):
//   ✓ RS256 signature vs JWT_HANDOFF_JWKS_URL (JWKS cache + unknown-kid refetch)
//   ✓ exact iss / aud from env
//   ✓ exp / nbf enforced (token lives ~5 minutes — time to OPEN the game)
//   ✓ jti single-use: SET auth:nonce:<jti> 1 NX EX 600 on the Redis client
//   ✓ token never logged; errors sanitized
//
// Verification itself is delegated to server/auth/oauthVerify.js (same RS256 /
// JWKS / iss / aud / exp / nbf machinery, different config values).
// =============================================================================

const NONCE_PREFIX = 'auth:nonce:';
const NONCE_TTL_SECONDS = 600;

export function createJwtHandoffStrategy({ redis, handoffConfig, verifyIdToken, logger = console }) {
  async function verifyLaunchToken(rawToken) {
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      throw new Error('missing_token');
    }

    // 1. Signature + claims (RS256-only, JWKS, iss/aud, exp/nbf)
    let claims;
    try {
      claims = await verifyIdToken(rawToken, {
        jwksUrl: handoffConfig.jwksUrl,
        issuer: handoffConfig.issuer,
        audience: handoffConfig.audience,
      });
    } catch (err) {
      logger.warn(`jwt-handoff: token verification failed: ${err.message}`);
      throw new Error('invalid_token');
    }

    // 2. jti required — it is the single-use launch nonce
    if (!claims.jti || typeof claims.jti !== 'string') {
      logger.warn('jwt-handoff: token missing jti claim.');
      throw new Error('invalid_token');
    }

    // 3. Single-use enforcement (replay rejection)
    try {
      const acquired = await redis.set(NONCE_PREFIX + claims.jti, '1', 'NX', 'EX', NONCE_TTL_SECONDS);
      if (acquired !== 'OK') {
        logger.warn('jwt-handoff: replayed jti rejected.');
        throw new Error('replay');
      }
    } catch (err) {
      if (err.message === 'replay') throw err;
      logger.error(`jwt-handoff: nonce store unavailable: ${err.message}`);
      throw new Error('store_unavailable');
    }

    return claims;
  }

  return { verifyLaunchToken };
}
