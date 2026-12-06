// =============================================================================
// Auth Module — Routes (ported from promptwars/src/auth/routes)
// =============================================================================
// Mounted at /auth:
//   GET  /login     → initiate login (zetheta token handoff / oauth redirect)
//   GET  /callback  → oauth mode only (callbackHandler): IdP authorization
//                     code callback
//   POST /logout    → destroy session, clear cookie, redirect
//   GET  /logout    → convenience variant
//   GET  /me        → { user } (publicUser projection) for the current session, else 401
//   GET  /status    → { authenticated: bool } — never blocks
// =============================================================================

import { Router } from 'express';

export function createAuthRouter({ strategy, sessionService, logoutRedirect, callbackHandler, publicUser = (u) => u, logger = console }) {
  const router = Router();

  router.get('/login', (req, res) => {
    void strategy.handleLogin(req, res);
  });

  if (callbackHandler) {
    router.get('/callback', (req, res) => {
      void callbackHandler(req, res);
    });
  }

  router.post('/logout', (req, res) => {
    sessionService.destroySession(req, res)
      .then(() => res.redirect(logoutRedirect))
      .catch((err) => {
        logger.error && logger.error(`Logout failed: ${err.message}`);
        res.redirect(logoutRedirect);
      });
  });

  router.get('/logout', (req, res) => {
    sessionService.destroySession(req, res)
      .then(() => res.redirect(logoutRedirect))
      .catch((err) => {
        logger.error && logger.error(`Logout failed: ${err.message}`);
        res.redirect(logoutRedirect);
      });
  });

  router.get('/me', (req, res) => {
    sessionService.getUser(req, res)
      .then((user) => {
        if (!user) {
          return res.status(401).json({ success: false, error: 'Not authenticated' });
        }
        res.json({ user: publicUser(user) });
      })
      .catch((err) => {
        logger.error && logger.error(`/auth/me failed: ${err.message}`);
        res.status(503).json({ success: false, error: 'Session store unavailable.' });
      });
  });

  router.get('/status', (req, res) => {
    sessionService.getUser(req, res)
      .then((user) => {
        if (!user) {
          return res.json({ authenticated: false });
        }
        res.json({ authenticated: true, username: user.username, role: user.role });
      })
      .catch(() => res.json({ authenticated: false }));
  });

  return router;
}
