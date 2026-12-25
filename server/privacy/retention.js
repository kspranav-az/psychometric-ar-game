// =============================================================================
// Retention (RESULT_RECORD_STANDARD.md section 6): runs older than
// DATA_RETENTION_DAYS are deleted together with everything stored with them.
// =============================================================================

export const DEFAULT_RETENTION_DAYS = 365;

// A missing or unusable value falls back to the default: a typo must never
// shorten the period.
export function retentionDays(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_RETENTION_DAYS;
}

export async function purgeExpired(pool, days) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cutoff = (await client.query(`SELECT now() - make_interval(days => $1) AS t`, [days])).rows[0].t;
    await client.query(
      `DELETE FROM practice_reports WHERE created_at < $1
          OR assessment_id IN (SELECT id FROM assessments WHERE created_at < $1)`, [cutoff]);
    const runs = await client.query('DELETE FROM assessments WHERE created_at < $1', [cutoff]);
    await client.query(
      `DELETE FROM pending_reports WHERE event_run_id IN
        (SELECT id FROM event_runs WHERE COALESCE(finished_at, started_at) < $1)`, [cutoff]);
    const eventRuns = await client.query('DELETE FROM event_runs WHERE COALESCE(finished_at, started_at) < $1', [cutoff]);
    await client.query('DELETE FROM result_records WHERE created_at < $1', [cutoff]);
    await client.query('DELETE FROM game_runs WHERE started_at < $1', [cutoff]);
    // Consent history outlives a player's last run only until it is itself expired.
    const consents = await client.query(
      `DELETE FROM player_consents c
        WHERE NOT EXISTS (SELECT 1 FROM player_consents n WHERE n.player_id = c.player_id AND n.recorded_at >= $1)
          AND NOT EXISTS (SELECT 1 FROM assessments a WHERE a.player_id = c.player_id)
          AND NOT EXISTS (SELECT 1 FROM event_runs e WHERE e.player_id = c.player_id)
          AND NOT EXISTS (SELECT 1 FROM game_runs g WHERE g.player_id = c.player_id)`, [cutoff]);
    await client.query('COMMIT');
    return { runs: runs.rowCount, eventRuns: eventRuns.rowCount, consents: consents.rowCount };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function createRetentionJob({ getPool, days, logger = console }) {
  async function run() {
    const pool = getPool();
    if (!pool) return null;
    try {
      const out = await purgeExpired(pool, days);
      if (out.runs + out.eventRuns + out.consents > 0) {
        logger.log(`Retention: deleted ${out.runs} runs, ${out.eventRuns} event runs, ${out.consents} consent rows older than ${days} days.`);
      }
      return out;
    } catch (err) {
      logger.error(`Retention job failed: ${err.message}`);
      return null;
    }
  }
  function start(intervalMs) {
    const timer = setInterval(run, intervalMs);
    timer.unref?.();
    return timer;
  }
  return { run, start };
}
