// =============================================================================
// Practice mode — result reporting to ZeTheta (RETURN_FLOW… A6 / B3, dev-kit §2)
// =============================================================================
// A normal (non-event) run by an account holding a ZeTheta identity is sent to
// ZeTheta's games-results API so it shows on the player's Games page:
//   POST $ZETHETA_RESULTS_URL   (default https://zetheta.online/api/v1/games/results)
//   Authorization: Bearer $OAUTH_CLIENT_SECRET
//   { sub, launchId, score, maxScore, completed, durationSeconds, occurredAt,
//     activity, data }   data: records/payload.js
//
//   ✓ internal record first (the `assessments` row), then an outbox row in
//     practice_reports, then one awaited attempt (≈5 s); retry only on network
//     errors and 5xx, same body, exponential backoff — like the event outbox
//   ✓ `sub` is ALWAYS the ZeTheta sub (never the Zeckathon one); event runs
//     never come here (B3)
//   ✓ `launchId` is our idempotency key for the attempt (practice-<uuid>)
//   ✓ score/maxScore: the same score as a contest run. The whole feature stays
//     behind ZETHETA_PRACTICE_REPORTING=true (default off) until the owner
//     confirms D5
// =============================================================================

const REPORT_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 8;
const BASE_DELAYS_S = [60, 300, 1800];

export function nextPracticeDelaySeconds(attempts) {
  if (attempts <= BASE_DELAYS_S.length) return BASE_DELAYS_S[attempts - 1];
  return Math.min(BASE_DELAYS_S.at(-1) * 2 ** (attempts - BASE_DELAYS_S.length), 24 * 3600);
}

export function assemblePracticeReport({ sub, launchId, profile, completed, occurredAt, data }) {
  const at = new Date(occurredAt);
  const now = Date.now();
  const occurred = Number.isNaN(at.getTime()) || at.getTime() > now ? new Date(now) : at;
  return {
    sub: String(sub),
    launchId,
    score: profile.primary.score,
    maxScore: profile.primary.maxScore,
    completed: completed === true,
    durationSeconds: profile.durationSeconds,
    occurredAt: occurred.toISOString(),
    activity: 'Escape Theta — Practice',
    data,
  };
}

// → { outcome: 'SENT'|'DUPLICATE'|'FAILED_NO_RETRY'|'RETRY', status?, detail? }
export async function reportPracticeOnce(body, { resultsUrl, clientSecret, fetchImpl = fetch, timeoutMs = REPORT_TIMEOUT_MS }) {
  let res;
  try {
    res = await fetchImpl(resultsUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${clientSecret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return { outcome: 'RETRY', detail: `network: ${err.message}` };
  }
  if (res.status === 200) return { outcome: 'DUPLICATE', status: 200 };
  if (res.status >= 200 && res.status < 300) return { outcome: 'SENT', status: res.status };
  if (res.status >= 500) return { outcome: 'RETRY', status: res.status };
  return { outcome: 'FAILED_NO_RETRY', status: res.status };
}

export function practiceReportState(status) {
  if (status === 'REPORTED_SENT' || status === 'REPORTED_DUPLICATE') return 'recorded';
  if (status === 'FAILED') return 'failed';
  return 'pending';
}

// Records an outcome on the practice_reports row; returns recorded|pending|failed.
export async function applyPracticeOutcome(client, row, outcome, { now = () => new Date(), logger = console } = {}) {
  if (outcome.outcome === 'SENT' || outcome.outcome === 'DUPLICATE') {
    await client.query(
      `UPDATE practice_reports SET status = $2, last_response = $3, reported_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [row.id, `REPORTED_${outcome.outcome}`, String(outcome.status)]
    );
    logger.log && logger.log(`ZeTheta practice report ${outcome.outcome} (${row.launch_id}) status=${outcome.status}.`);
    return 'recorded';
  }
  if (outcome.outcome === 'FAILED_NO_RETRY') {
    await client.query(
      `UPDATE practice_reports SET status = 'FAILED', last_response = $2 WHERE id = $1`,
      [row.id, `${outcome.status} no-retry`]
    );
    logger.error && logger.error(`⚠️ ZeTheta practice report FAILED_NO_RETRY (${row.launch_id}) status=${outcome.status}.`);
    return 'failed';
  }
  const attempts = (row.attempts ?? 0) + 1;
  if (attempts >= MAX_ATTEMPTS) {
    await client.query(
      `UPDATE practice_reports SET status = 'FAILED', attempts = $2, last_response = $3 WHERE id = $1`,
      [row.id, attempts, `exhausted ${MAX_ATTEMPTS} attempts: ${outcome.detail ?? `status ${outcome.status}`}`]
    );
    logger.error && logger.error(`⚠️ ZeTheta practice report exhausted ${MAX_ATTEMPTS} attempts (${row.launch_id}).`);
    return 'failed';
  }
  // First failure (the inline attempt) retries on the next drain tick; later
  // failures back off.
  const delay = attempts === 1 ? 0 : nextPracticeDelaySeconds(attempts - 1);
  await client.query(
    `UPDATE practice_reports SET attempts = $2, next_attempt_at = $3, last_response = $4 WHERE id = $1`,
    [row.id, attempts, new Date(now().getTime() + delay * 1000).toISOString(), outcome.detail ?? `status ${outcome.status}`]
  );
  logger.warn && logger.warn(`ZeTheta practice report RETRY ${attempts}/${MAX_ATTEMPTS} (${row.launch_id}) in ${delay}s.`);
  return 'pending';
}

export function createPracticeDrain({ getPool, resultsUrl, clientSecret, enabled, logger = console, fetchImpl = fetch, now = () => new Date() }) {
  let running = false;
  async function tick() {
    if (running) return;
    const pool = getPool();
    if (!enabled || !pool || !resultsUrl || !clientSecret) return;
    running = true;
    let client;
    try {
      client = await pool.connect();
      const due = await client.query(
        `SELECT id, launch_id, body, attempts FROM practice_reports
          WHERE status = 'PENDING' AND next_attempt_at <= $1
          ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [now().toISOString()]
      );
      for (const row of due.rows) {
        try {
          const body = typeof row.body === 'string' ? JSON.parse(row.body) : row.body;
          const outcome = await reportPracticeOnce(body, { resultsUrl, clientSecret, fetchImpl });
          await applyPracticeOutcome(client, row, outcome, { now, logger });
        } catch (err) {
          logger.error(`ZeTheta practice drain: row ${row.id} failed: ${err.message}`);
        }
      }
    } catch (err) {
      logger.error(`ZeTheta practice drain tick failed: ${err.message}`);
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

export const PRACTICE_REPORTS_DDL = `
  CREATE TABLE IF NOT EXISTS practice_reports (
    id SERIAL PRIMARY KEY,
    assessment_id INT REFERENCES assessments(id),
    username TEXT NOT NULL,
    launch_id TEXT UNIQUE NOT NULL,
    body JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts INT NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_response TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reported_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS practice_reports_due_idx ON practice_reports (status, next_attempt_at);
`;
