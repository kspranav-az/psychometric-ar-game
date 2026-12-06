// =============================================================================
// Auth Module — OAuth 2.0 + OIDC Strategy (ported from promptwars, per doc §3.6)
// =============================================================================
// Authorization Code Flow with PKCE against any standards-compliant IdP:
//
//   GET /auth/login
//     -> generate state (CSRF), PKCE code_verifier + code_challenge (S256),
//        OIDC nonce
//     -> store short-lived (<= 10 min), single-use in Redis as
//        auth:oauth:<state>  (requirements doc mandates Redis; the promptwars
//        reference stores it in a session cookie — we follow the doc)
//     -> redirect to OAUTH_AUTHORIZATION_URL with the §3.6 param set
//
//   GET /auth/callback?code=...&state=...
//     -> validate state against the stored value and delete the pending key
//        (single-use: read-and-delete)
//     -> exchange code + code_verifier at OAUTH_TOKEN_URL (server-side only)
//     -> verify the ID token (RS256-only, JWKS, iss/aud/exp/nbf — oauthVerify.js)
//     -> nonce check + replay guard (Redis SET NX EX on auth:oauth:nonce:<nonce>)
//     -> upsert user by (oidc_issuer, oidc_sub), link-on-email on first login
//     -> create session + signed HTTP-only cookie -> redirect AUTH_LOGIN_REDIRECT
//
// Security: PKCE S256, state CSRF check, nonce replay prevention, RS256-only
// algorithm enforcement. ID/access tokens are NEVER logged or sent to the
// browser — errors are sanitized.
// =============================================================================

import crypto from 'crypto';

const PENDING_KEY_PREFIX = 'auth:oauth:';
const NONCE_KEY_PREFIX = 'auth:oauth:nonce:';
const PENDING_TTL_SECONDS = 600;       // <= 10 min per §3.6
const NONCE_REPLAY_TTL_SECONDS = 600;  // consumed nonces remembered 10 min
const EXCHANGE_TIMEOUT_MS = 10_000;

function base64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sanitiseReturnTo(returnTo, fallback) {
  // Only same-app relative paths — blocks open redirects (//evil.com).
  if (typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    return returnTo;
  }
  return fallback;
}

export function createOAuthStrategy({
  redis,
  oauthConfig,
  verifyIdToken,
  mapClaimsToUser,
  sessionService,
  loginRedirect,
  logoutRedirect,
  sessionOrigin = null, // e.g. 'zetheta' — lets /auth/me tell sign-in sessions apart (A7)
  logger = console,
}) {
  async function handleLogin(req, res) {
    // 1. CSRF state (32 bytes), PKCE verifier + challenge, OIDC nonce
    const state = base64url(crypto.randomBytes(32));
    const codeVerifier = base64url(crypto.randomBytes(32));
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const oidcNonce = base64url(crypto.randomBytes(16));

    // 2. Persist pending state — single-use by construction (deleted on read)
    const returnTo = sanitiseReturnTo(req.query['returnTo'], '/');
    try {
      await redis.set(
        PENDING_KEY_PREFIX + state,
        JSON.stringify({ codeVerifier, oidcNonce, returnTo }),
        'PX', PENDING_TTL_SECONDS * 1000
      );
    } catch (err) {
      logger.error(`OAuth: could not store pending state: ${err.message}`);
      return res.status(503).send('Session store unavailable. Please try again.');
    }

    // 3. Redirect to the IdP authorization endpoint
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: oauthConfig.clientId,
      redirect_uri: oauthConfig.redirectUri,
      scope: 'openid profile email',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      nonce: oidcNonce,
    });
    return res.redirect(`${oauthConfig.authorizationUrl}?${params.toString()}`);
  }

  async function handleCallback(req, res) {
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : null;
    const receivedState = typeof req.query['state'] === 'string' ? req.query['state'] : null;
    const errorParam = typeof req.query['error'] === 'string' ? req.query['error'] : null;

    // IdP-side errors (user denied consent, etc.)
    if (errorParam) {
      const errorDesc = typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : 'Access denied';
      logger.warn(`OAuth: IdP returned an error in callback: ${errorParam}`);
      return res.redirect(`${logoutRedirect}?error=${encodeURIComponent(errorDesc)}`);
    }

    if (!code || !receivedState) {
      logger.warn('OAuth: callback missing code or state parameter.');
      return res.status(400).send('Bad Request: missing OAuth parameters.');
    }

    // Read-and-delete the pending key: single-use; absent = CSRF or stale tab.
    let pendingRaw;
    try {
      pendingRaw = await redis.getdel(PENDING_KEY_PREFIX + receivedState);
    } catch (err) {
      logger.error(`OAuth: pending-state read failed: ${err.message}`);
      return res.status(503).send('Session store unavailable. Please try again.');
    }
    if (!pendingRaw) {
      logger.warn('OAuth: no pending OAuth state found (CSRF or stale browser tab).');
      return res.status(400).send('Authentication session expired. Please try logging in again.');
    }
    let pending;
    try {
      pending = JSON.parse(pendingRaw);
    } catch {
      return res.status(400).send('Authentication session expired. Please try logging in again.');
    }
    if (!pending || pending.oidcNonce === undefined) {
      return res.status(400).send('Authentication session expired. Please try logging in again.');
    }

    // 3. Exchange the authorization code for tokens (server-side only)
    let tokenResponse;
    try {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: oauthConfig.clientId,
        client_secret: oauthConfig.clientSecret,
        code,
        redirect_uri: oauthConfig.redirectUri,
        code_verifier: pending.codeVerifier,
      });
      const response = await fetch(oauthConfig.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`Token endpoint returned ${response.status}.`);
      }
      tokenResponse = await response.json();
      if (typeof tokenResponse.id_token !== 'string') {
        throw new Error('Token response missing id_token. Ensure the "openid" scope is requested.');
      }
    } catch (err) {
      logger.error(`OAuth: token exchange failed: ${err.message}`);
      return res.status(502).send('Authentication failed: could not exchange authorization code.');
    }

    // 4. Verify the ID token (RS256-only, JWKS, iss/aud/exp/nbf)
    let claims;
    try {
      claims = await verifyIdToken(tokenResponse.id_token, {
        jwksUrl: oauthConfig.jwksUrl,
        issuer: oauthConfig.issuer,
        audience: oauthConfig.audience,
      });
    } catch (err) {
      logger.error(`OAuth: ID token verification failed: ${err.message}`);
      return res.status(401).send('Authentication failed: invalid identity token.');
    }

    // 5. Nonce validation + replay prevention (single-use via SET NX)
    if (claims.nonce !== pending.oidcNonce) {
      logger.warn('OAuth: OIDC nonce mismatch — possible replay attack.');
      return res.status(401).send('Authentication failed: security check failed.');
    }
    try {
      const acquired = await redis.set(NONCE_KEY_PREFIX + claims.nonce, '1', 'NX', 'EX', NONCE_REPLAY_TTL_SECONDS);
      if (acquired !== 'OK') {
        logger.warn('OAuth: reused OIDC nonce — replay rejected.');
        return res.status(401).send('Authentication failed: security check failed.');
      }
    } catch (err) {
      logger.error(`OAuth: nonce replay-guard failed: ${err.message}`);
      return res.status(503).send('Session store unavailable. Please try again.');
    }

    // 6. Map claims to an internal user (upsert by issuer+sub, link-on-email)
    let user;
    try {
      user = await mapClaimsToUser(claims);
    } catch (err) {
      logger.error(`OAuth: user mapping failed for sub ${claims.sub}: ${err.message}`);
      return res.status(500).send('Authentication failed: user setup error.');
    }

    // 7. Create the authenticated session and redirect
    try {
      await sessionService.createSession(req, res, {
        username: user.username,
        role: user.role || 'student',
        ...(sessionOrigin ? { origin: sessionOrigin } : {}),
      });
    } catch (err) {
      logger.error(`OAuth: session creation failed: ${err.message}`);
      return res.redirect(`${logoutRedirect}?error=auth_failed`);
    }
    const destination = sanitiseReturnTo(pending.returnTo, loginRedirect);
    logger.info && logger.info(`OAuth login successful for ${user.username}. Redirecting to ${destination}`);
    return res.redirect(destination);
  }

  return { handleLogin, handleCallback };
}
