// =============================================================================
// Event Mode — Provisioning API (EVENT_MODE_INTEGRATION_SPEC.md §3)
// Server-to-server endpoints Zeckathon calls to create/manage events on us.
// Byte-identical contract across the portfolio.
//
//   POST   /api/events/external            create (idempotent on externalRoundId)
//   PATCH  /api/events/external/:eventId   rename / move endsAt / close early
//   GET    /api/events/external/:eventId   dashboard read-back (counts/status)
//
// Auth: Authorization: Bearer <provisioning key> (decision 2026-12-03, one
// mechanism portfolio-wide). Keys are stored sha256-HASHED (comma-separated in
// EVENT_PROVISIONING_API_KEYS) with a two-hash overlap window for rotation.
// Constant-time comparison; never logged. No DELETE (spec §3.3).
// =============================================================================

import crypto from 'crypto';
import { Router } from 'express';

const CONFIG_KEYS = new Set(['timeLimitSeconds', 'roundCount', 'maxAttemptsPerPlayer']);

function newEventId() {
  return `evt_${crypto.randomBytes(9).toString('hex')}`;
}

function sha256(s) {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

function keyMatches(provided, hashes) {
  const given = Buffer.from(sha256(provided), 'utf8');
  return hashes.some((h) => {
    const expected = Buffer.from(h, 'utf8');
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  });
}

function sendError(res, status, message) {
  return res.status(status).json({ success: false, error: message });
}

export function createEventProvisioning({ getPool, keyHashes, publicBaseUrl, logger = console }) {
  const router = Router();

  // ── Auth (hashed, rotatable, constant-time) ─────────────────────────────
  router.use((req, res, next) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/.exec(header);
    if (!match || keyHashes.length === 0 || !keyMatches(match[1].trim(), keyHashes)) {
      return sendError(res, 401, 'Unauthorized.');
    }
    next();
  });

  // ── POST /api/events/external ───────────────────────────────────────────
  router.post('/', async (req, res) => {
    const pool = getPool();
    if (!pool) return sendError(res, 503, 'Database unavailable.');
    const { externalRoundId, name, endsAt, attemptRule, config } = req.body || {};
    if (typeof externalRoundId !== 'string' || externalRoundId.length === 0 || externalRoundId.length > 128) {
      return sendError(res, 422, 'externalRoundId is required (string, ≤128 chars).');
    }
    if (typeof name !== 'string' || name.length === 0 || name.length > 255) {
      return sendError(res, 422, 'name is required (string, ≤255 chars).');
    }
    const endsAtDate = new Date(endsAt);
    if (!endsAt || Number.isNaN(endsAtDate.getTime())) {
      return sendError(res, 422, 'endsAt is required (ISO 8601).');
    }
    if (attemptRule !== 'best' && attemptRule !== 'first') {
      return sendError(res, 422, 'attemptRule must be "best" or "first".');
    }
    const cfg = config && typeof config === 'object' ? config : {};
    for (const key of Object.keys(cfg)) {
      if (!CONFIG_KEYS.has(key) || typeof cfg[key] !== 'number' || !Number.isFinite(cfg[key])) {
        return sendError(res, 422, `Unknown or invalid config key: ${key}.`);
      }
    }

    try {
      // Idempotency: retried creates return the existing event.
      const existing = await pool.query(
        'SELECT id, status FROM events WHERE external_round_id = $1', [externalRoundId]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        return res.status(200).json({
          eventId: row.id,
          launchUrl: `${publicBaseUrl}/auth/zeckathon`,
          status: row.status,
        });
      }
      const id = newEventId();
      await pool.query(
        `INSERT INTO events (id, external_round_id, name, ends_at, attempt_rule, config, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')`,
        [id, externalRoundId, name, endsAtDate.toISOString(), attemptRule, JSON.stringify(cfg)]
      );
      logger.info && logger.info(`Event provisioned: ${id} (externalRoundId=${externalRoundId})`);
      return res.status(201).json({ eventId: id, launchUrl: `${publicBaseUrl}/auth/zeckathon`, status: 'ACTIVE' });
    } catch (err) {
      logger.error(`Provisioning create failed: ${err.message}`);
      return sendError(res, 500, 'Provisioning failed.');
    }
  });

  // ── PATCH /api/events/external/:eventId ─────────────────────────────────
  router.patch('/:eventId', async (req, res) => {
    const pool = getPool();
    if (!pool) return sendError(res, 503, 'Database unavailable.');
    const { eventId } = req.params;
    const { name, endsAt, status } = req.body || {};
    try {
      const found = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (found.rows.length === 0) return sendError(res, 404, 'Unknown eventId.');
      const event = found.rows[0];
      if (event.status === 'CLOSED') {
        return sendError(res, 409, 'Event is CLOSED and cannot be modified.');
      }
      if (status !== undefined && status !== 'CLOSED') {
        return sendError(res, 422, 'status may only be set to "CLOSED" (close early).');
      }
      const newName = name !== undefined ? String(name).slice(0, 255) : event.name;
      let newEndsAt = event.ends_at;
      if (endsAt !== undefined) {
        const d = new Date(endsAt);
        if (Number.isNaN(d.getTime())) return sendError(res, 422, 'endsAt must be ISO 8601.');
        newEndsAt = d.toISOString();
      }
      const newStatus = status === 'CLOSED' ? 'CLOSED' : event.status;
      await pool.query(
        `UPDATE events SET name = $2, ends_at = $3, status = $4, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [eventId, newName, newEndsAt, newStatus]
      );
      return res.status(200).json({ eventId, status: newStatus, name: newName, endsAt: newEndsAt });
    } catch (err) {
      logger.error(`Provisioning patch failed: ${err.message}`);
      return sendError(res, 500, 'Update failed.');
    }
  });

  // ── GET /api/events/external/:eventId (dashboard read-back) ─────────────
  router.get('/:eventId', async (req, res) => {
    const pool = getPool();
    if (!pool) return sendError(res, 503, 'Database unavailable.');
    const { eventId } = req.params;
    try {
      const found = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
      if (found.rows.length === 0) return sendError(res, 404, 'Unknown eventId.');
      const event = found.rows[0];
      const counts = await pool.query(
        `SELECT COUNT(DISTINCT username) AS participants,
                COUNT(*) FILTER (WHERE completed) AS results,
                COUNT(*) FILTER (WHERE report_status IN ('SENT','DUPLICATE')) AS reported
         FROM event_runs WHERE event_id = $1`,
        [eventId]
      );
      const c = counts.rows[0];
      return res.status(200).json({
        eventId: event.id,
        externalRoundId: event.external_round_id,
        name: event.name,
        status: event.status,
        endsAt: event.ends_at,
        attemptRule: event.attempt_rule,
        config: event.config,
        participants: Number(c.participants),
        results: Number(c.results),
        reported: Number(c.reported),
      });
    } catch (err) {
      logger.error(`Provisioning read-back failed: ${err.message}`);
      return sendError(res, 500, 'Read-back failed.');
    }
  });

  return router;
}
