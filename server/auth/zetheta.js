// =============================================================================
// Auth Module — Zetheta Strategy (ported from promptwars/src/auth/strategies)
// =============================================================================
// Validates an opaque bearer token handed off from the Zetheta school platform:
//
//   GET /auth/login?token=<opaque_bearer_token>
//     -> GET $ZETHETA_API_URL with Authorization: Bearer <token>
//     -> { success: true, data: { id, name, email } }
//     -> upsert user by companyUserId (= `zetheta-<id>`)
//     -> create Redis-backed session, set signed HTTP-only cookie
//     -> redirect to AUTH_LOGIN_REDIRECT (token cleared from URL)
//   Failure -> redirect to AUTH_LOGOUT_REDIRECT?error=<code>
// =============================================================================

export function createZethetaStrategy({
  sessionService,
  findUserByCompanyUserId,
  createUser,
  updateLastLogin,
  zethetaApiUrl,
  loginRedirect,
  logoutRedirect,
  logger = console,
}) {
  async function handleLogin(req, res) {
    // 1. Extract token from query string
    const rawToken = req.query['token'];
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      logger.warn('Zetheta: no token found in query parameter "token".');
      return res.redirect(`${logoutRedirect}?error=missing_token`);
    }

    // 2. Validate token against the Zetheta API
    let zethetaData;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15_000);
      const response = await fetch(zethetaApiUrl, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${rawToken}` },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const body = await response.json();

      if (!body || body.success !== true || !body.data) {
        logger.warn(`Zetheta: token validation failed. code=${body?.code} message=${body?.message}`);
        return res.redirect(`${logoutRedirect}?error=invalid_token`);
      }

      zethetaData = body.data;
    } catch (err) {
      logger.error(`Zetheta: API call failed: ${err.message}`);
      return res.redirect(`${logoutRedirect}?error=auth_failed`);
    }

    // 3. Upsert user by companyUserId
    const companyUserId = `zetheta-${zethetaData.id}`;
    const email = zethetaData.email ?? null;
    const name = String(zethetaData.name || companyUserId);

    let user;
    try {
      const existing = await findUserByCompanyUserId(companyUserId);
      const now = new Date();
      if (existing) {
        await updateLastLogin(existing.username, now);
        user = { username: existing.username, role: existing.role || 'student' };
      } else {
        const created = await createUser({ companyUserId, username: name, email, role: 'student' });
        user = { username: created.username, role: created.role || 'student' };
      }
    } catch (err) {
      logger.error(`Zetheta: user upsert failed: ${err.message}`);
      return res.redirect(`${logoutRedirect}?error=auth_failed`);
    }

    // 4. Create authenticated session (signed HTTP-only cookie)
    try {
      await sessionService.createSession(req, res, user);
    } catch (err) {
      logger.error(`Zetheta: session creation failed: ${err.message}`);
      return res.redirect(`${logoutRedirect}?error=auth_failed`);
    }

    // 5. Redirect WITHOUT the token in the URL
    const returnTo = sanitiseReturnTo(typeof req.query['returnTo'] === 'string' ? req.query['returnTo'] : '/');
    const destination = returnTo !== '/' ? returnTo : loginRedirect;
    logger.info && logger.info(`Zetheta login successful for ${user.username}. Redirecting to ${destination}`);
    return res.redirect(destination);
  }

  return { handleLogin };
}

function sanitiseReturnTo(returnTo) {
  if (returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    return returnTo;
  }
  return '/';
}
