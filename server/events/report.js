// =============================================================================
// Event Mode — Zeckathon score reporting + reliability (spec §8)
// =============================================================================
//   ✓ assembleReport: exact §8.1 body, no unknown fields
//   ✓ reportOnce: §8.2 response matrix (201 SENT / 200 DUPLICATE / 400,401,404
//     FAILED_NO_RETRY / 5xx,network RETRY)
//   ✓ Authorization: Bearer $ZECKATHON_API_KEY, 10 s timeout (≈5 s for the
//     inline attempt at finish), key never logged
//   ✓ Drain worker over pending_reports: exponential backoff 1m→5m→30m→…
//     capped 24h, ≤8 attempts then ops alert (bounded, never silent drop)
//   ✓ At-least-once from our side; Zeckathon dedupes by launch_id (200 duplicate)
// =============================================================================

export const GAME_NAME = 'psychometric-ar-game';
const REPORT_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 8;
// attempts 1,2,3 → 1m, 5m, 30m; then exponential doubling capped at 24h.
const BASE_DELAYS_S = [60, 300, 1800];

export function nextDelaySeconds(attempts) {
  if (attempts <= BASE_DELAYS_S.length) return BASE_DELAYS_S[attempts - 1];
  const extra = attempts - BASE_DELAYS_S.length;
  return Math.min(BASE_DELAYS_S.at(-1) * 2 ** extra, 24 * 3600);
}

// §8.1 exact body. occurredAt = completion time, never future.
export function assembleReport({ launchId, profile, completed, eventId, occurredAt }) {
  const at = new Date(occurredAt);
  const now = Date.now();
  const occurred = Number.isNaN(at.getTime()) ? new Date(now) : (at.getTime() > now ? new Date(now) : at);
  return {
    launchId,
    score: profile.primary.score,
    maxScore: profile.primary.maxScore,
    completed: completed === true,
    durationSeconds: profile.durationSeconds,
    occurredAt: occurred.toISOString(),
    activity: profile.activityLabel,
    data: {
      facets: profile.facets,
      game: GAME_NAME,
      eventId,
    },
  };
}

// §8.2 response matrix. Returns { outcome: 'SENT'|'DUPLICATE'|'FAILED_NO_RETRY'|'RETRY', status }.
export async function reportOnce(body, { resultsUrl, apiKey, fetchImpl = fetch, timeoutMs = REPORT_TIMEOUT_MS }) {
  let res;
  try {
    res = await fetchImpl(resultsUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return { outcome: 'RETRY', detail: `network: ${err.message}` };
  }
  if (res.status === 201) return { outcome: 'SENT', status: 201 };
  if (res.status === 200) return { outcome: 'DUPLICATE', status: 200 };
  if ([400, 401, 404].includes(res.status)) return { outcome: 'FAILED_NO_RETRY', status: res.status };
  return { outcome: 'RETRY', status: res.status };
}

// ── Drain worker ─────────────────────────────────────────────────────────────
export function createReportDrain({ getPool, resultsUrl, apiKey, logger = console, fetchImpl = fetch, now = () => new Date() }) {
  let running = false;

  async function attemptOne(client, row) {
    const body = typeof row.body === 'string' ? JSON.parse(row.body) : row.body;
    const outcome = await reportOnce(body, { resultsUrl, apiKey, fetchImpl });

    if (outcome.outcome === 'SENT' || outcome.outcome === 'DUPLICATE') {
      await client.query('DELETE FROM pending_reports WHERE id = $1', [row.id]);
      await client.query(
        `UPDATE event_runs SET report_status = $1, last_report_response = $2, reported_at = CURRENT_TIMESTAMP
          WHERE id = $3`,
        [`REPORTED_${outcome.outcome}`, String(outcome.status ?? outcome.detail), row.event_run_id]
      );
      logger.log(`Zeckathon report ${outcome.outcome} (launch ${body.launchId})${outcome.status ? ` status=${outcome.status}` : ''}.`);
      return;
    }

    if (outcome.outcome === 'FAILED_NO_RETRY') {
      // Permanent failure — remove from outbox, loud alert, never silently dropped.
      await client.query('DELETE FROM pending_reports WHERE id = $1', [row.id]);
      await client.query(
        `UPDATE event_runs SET report_status = 'FAILED', last_report_response = $1 WHERE id = $2`,
        [`${outcome.status} no-retry`, row.event_run_id]
      );
      logger.error(`⚠️ Zeckathon report FAILED_NO_RETRY (launch ${body.launchId}) status=${outcome.status} — manual intervention required. Body retained in event_runs audit trail.`);
      return;
    }

    // RETRY
    const attempts = row.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await client.query('DELETE FROM pending_reports WHERE id = $1', [row.id]);
      await client.query(
        `UPDATE event_runs SET report_status = 'FAILED', last_report_response = $2 WHERE id = $3`,
        [`exhausted ${MAX_ATTEMPTS} attempts: ${outcome.detail ?? `status ${outcome.status}`}`, row.event_run_id]
      );
      logger.error(`⚠️ Zeckathon report exhausted ${MAX_ATTEMPTS} attempts (launch ${body.launchId}) — ops alert, report NOT delivered.`);
      return;
    }
    const delay = nextDelaySeconds(attempts);
    await client.query(
      `UPDATE pending_reports SET attempts = $2, next_attempt_at = $3 WHERE id = $1`,
      [row.id, attempts, new Date(now().getTime() + delay * 1000).toISOString()]
    );
    await client.query(
      `UPDATE event_runs SET report_attempts = $1, last_report_response = $2 WHERE id = $3`,
      [attempts, outcome.detail ?? `status ${outcome.status}`, row.event_run_id]
    );
    logger.warn(`Zeckathon report RETRY ${attempts}/${MAX_ATTEMPTS} (launch ${body.launchId}) in ${delay}s.`);
  }

  async function tick() {
    if (running) return;
    running = true;
    const pool = getPool();
    if (!pool || !resultsUrl || !apiKey) { running = false; return; }
    let client;
    try {
      client = await pool.connect();
      const due = await client.query(
        `SELECT id, event_run_id, body, attempts FROM pending_reports
          WHERE next_attempt_at <= $1 ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [now().toISOString()]
      );
      for (const row of due.rows) {
        try {
          await attemptOne(client, row);
        } catch (err) {
          logger.error(`Zeckathon drain: row ${row.id} failed: ${err.message}`);
        }
      }
    } catch (err) {
      logger.error(`Zeckathon drain tick failed: ${err.message}`);
    } finally {
      client?.release();
      running = false;
    }
  }

  function start(intervalMs = 30_000) {
    const timer = setInterval(() => { tick().catch(() => {}); }, intervalMs);
    timer.unref?.();
    return timer;
  }

  return { tick, start };
}
