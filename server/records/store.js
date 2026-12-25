// Stored Result Records: one per run, written with the run, never updated.
import { buildRecord } from './build.js';

export const RECORDS_DDL = `
  CREATE TABLE IF NOT EXISTS result_records (
    record_id TEXT PRIMARY KEY,
    run_id TEXT UNIQUE NOT NULL,
    player_id TEXT NOT NULL,
    record JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS result_records_player_idx ON result_records (player_id);
`;

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Call inside the transaction that stores the run, after the run is stored.
export async function createRecord(client, { runId, playerId, startedRuns, ...rest }) {
  const { rows } = await client.query(
    `SELECT (SELECT count(*) FROM assessments WHERE player_id = $1 AND run_id IS DISTINCT FROM $2
               AND 'true' IN (psychometrics->>'completed', psychometrics->>'complete'))::int
          + (SELECT count(*) FROM event_runs WHERE player_id = $1 AND run_id IS DISTINCT FROM $2 AND completed)::int AS completed`,
    [playerId, runId]
  );
  const earlier = rows[0].completed;
  const record = buildRecord({ ...rest, completedRun: earlier + 1, unfinishedRuns: Math.max(0, startedRuns - 1 - earlier) });
  if (!record) return null;
  await client.query(
    'INSERT INTO result_records (record_id, run_id, player_id, record) VALUES ($1, $2, $3, $4)',
    [record.recordId, runId, playerId, JSON.stringify(record)]
  );
  return record;
}

export async function recordOfRun(pool, runId) {
  if (!runId) return null;
  return (await pool.query('SELECT record FROM result_records WHERE run_id = $1', [runId])).rows[0]?.record ?? null;
}

export async function recordsByRun(pool, playerId) {
  const { rows } = await pool.query('SELECT run_id, record FROM result_records WHERE player_id = $1', [playerId]);
  return new Map(rows.map((r) => [r.run_id, r.record]));
}
