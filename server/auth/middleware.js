// =============================================================================
// Auth Module — Middleware (ported from promptwars/src/auth/middleware)
// =============================================================================
// requireAuth  — hard guard: 401 JSON when unauthenticated; populates
//                req.authenticatedUser (this game's existing property name) and
//                req.authUser (full session user object).
// optionalAuth — soft enrichment: never blocks.
// =============================================================================

export function createAuthMiddleware(sessionService, { production = false, logger = console } = {}) {
  async function requireAuth(req, res, next) {
    let user = null;
    try {
      user = await sessionService.getUser(req, res);
    } catch (err) {
      // Session store unreachable (e.g. Redis down) — fail closed.
      logger.error && logger.error(`requireAuth: session store error: ${err.message}`);
      return res.status(production ? 503 : 401).json({
        success: false,
        error: production ? 'Session store unavailable.' : 'Authentication required.',
      });
    }

    if (!user) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    req.authUser = user;
    req.authenticatedUser = user.username;
    next();
  }

  async function optionalAuth(req, res, next) {
    try {
      const user = await sessionService.getUser(req, res);
      if (user) {
        req.authUser = user;
        req.authenticatedUser = user.username;
      }
    } catch (err) {
      // Never block on optional auth.
      logger.warn && logger.warn(`optionalAuth: session store error: ${err.message}`);
    }
    next();
  }

  return { requireAuth, optionalAuth };
}
