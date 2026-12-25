// Consent and "My data" endpoints. All of them act on the session's own player.
import { Router } from 'express';
import { NOTICE_VERSION } from './consent.js';
import { listRuns, exportPlayer, deletePlayer } from './playerData.js';
import { playerIdOf, handleFor } from './players.js';
import { recordsByRun } from '../records/store.js';
import { stripPending } from '../records/payload.js';

export function createPrivacyRouter({
  requireAuth, consents, getPool, handleSecret, onDeleted, runView, logger = console,
}) {
  const router = Router();
  const playerOf = (req) => ({
    playerId: playerIdOf(req.authUser),
    username: req.authUser.username,
    isGuest: req.authUser.role === 'guest',
  });
  const guard = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      logger.error(`${req.method} ${req.path} failed: ${err.message}`);
      res.status(503).json({ success: false, error: 'Storage unavailable.' });
    }
  };
  const needPool = (res) => {
    const pool = getPool();
    if (!pool) res.status(503).json({ success: false, error: 'Storage unavailable.' });
    return pool;
  };

  // Turning sharing off also covers results that have not been sent yet.
  const applyChoice = async (req, consent) => {
    const pool = getPool();
    if (pool && !consent.shareEmployers) await stripPending(pool, playerOf(req));
  };

  router.get('/consent', requireAuth, guard(async (req, res) => {
    res.json({ success: true, currentVersion: NOTICE_VERSION, consent: await consents.state(playerIdOf(req.authUser)) });
  }));

  router.post('/consent', requireAuth, guard(async (req, res) => {
    const { recording, shareEmployers, adult, locale, noticeVersion } = req.body || {};
    if (recording !== true) return res.status(400).json({ success: false, error: 'Agreement to recording is needed to play.' });
    // The player must have seen the wording that is stored with the answer.
    if (noticeVersion !== NOTICE_VERSION) return res.status(409).json({ success: false, error: 'The notice has changed. Reload the page.' });
    const consent = await consents.saveAnswer(playerIdOf(req.authUser), { adult, shareEmployers, locale });
    await applyChoice(req, consent);
    return res.status(201).json({ success: true, currentVersion: NOTICE_VERSION, consent });
  }));

  router.get('/my-data', requireAuth, guard(async (req, res) => {
    const pool = needPool(res);
    if (!pool) return;
    const player = playerOf(req);
    const [history, state, runs, records, account] = await Promise.all([
      consents.history(player.playerId),
      consents.state(player.playerId),
      listRuns(pool, player),
      recordsByRun(pool, player.playerId),
      player.isGuest ? null : pool.query('SELECT email FROM users WHERE username = $1', [player.username]),
    ]);
    res.json({
      success: true,
      player: {
        name: player.username, guest: player.isGuest, email: account?.rows[0]?.email ?? null,
        handle: handleFor(player.playerId, handleSecret),
      },
      consent: state,
      consentHistory: history,
      runs: [...runs.practice.map((r) => runView('practice', r, records.get(r.run_id), state)), ...runs.contest.map((r) => runView('contest', r, records.get(r.run_id), state))]
        .sort((a, b) => new Date(b.date) - new Date(a.date)),
    });
  }));

  router.get('/my-data/download', requireAuth, guard(async (req, res) => {
    const pool = needPool(res);
    if (!pool) return;
    const player = playerOf(req);
    const data = await exportPlayer(pool, player, await consents.history(player.playerId));
    res.setHeader('Content-Disposition', 'attachment; filename="escape-theta-my-data.json"');
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json').send(JSON.stringify(data, null, 2));
  }));

  router.post('/my-data/sharing', requireAuth, guard(async (req, res) => {
    if (typeof req.body?.share !== 'boolean') return res.status(400).json({ success: false, error: 'share must be true or false.' });
    const consent = await consents.setSharing(playerIdOf(req.authUser), req.body.share, req.body.locale);
    if (!consent) return res.status(409).json({ success: false, error: 'Sharing is not available.' });
    await applyChoice(req, consent);
    return res.json({ success: true, consent });
  }));

  router.delete('/my-data', requireAuth, guard(async (req, res) => {
    const pool = needPool(res);
    if (!pool) return;
    if (req.body?.confirm !== true) {
      res.status(400).json({ success: false, error: 'Confirmation is needed.' });
      return;
    }
    const player = playerOf(req);
    const out = await deletePlayer(pool, player);
    consents.forget(player.playerId);
    await onDeleted(req, res);
    logger.log(`My data: deleted ${out.runs} runs, cleared ${out.eventRuns} event rows.`);
    res.json({ success: true, ...out });
  }));

  return router;
}
