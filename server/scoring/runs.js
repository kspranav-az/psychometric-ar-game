// =============================================================================
// Runs: started by the server, finished once.
// =============================================================================
import { randomUUID } from 'crypto';
import { createPlan, CONTENT_VERSION } from './plan.js';

export const RUNS_DDL = `
  CREATE TABLE IF NOT EXISTS game_runs (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    launch_id TEXT,
    attempt INTEGER NOT NULL,
    content_version TEXT NOT NULL,
    plan JSONB NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS game_runs_player_idx ON game_runs (player_id);
  ALTER TABLE assessments ADD COLUMN IF NOT EXISTS run_id TEXT;
  ALTER TABLE event_runs ADD COLUMN IF NOT EXISTS run_id TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS assessments_run_unique ON assessments (run_id);
`;

export function createRunRepository({ getPool, allowMemory = false }) {
  const memory = new Map(); // MOCK_MODE without a database (development only)
  const needMemory = () => { if (!allowMemory) throw new Error('Storage unavailable.'); };

  return {
    // attempt = 1 + every run this player started before, finished or not: the
    // 15 pattern items have been seen from the first start on.
    async start(playerId, launchId = null) {
      const run = { id: `run_${randomUUID()}`, plan: createPlan() };
      const pool = getPool();
      if (!pool) {
        needMemory();
        run.attempt = 1 + [...memory.values()].filter((r) => r.playerId === playerId).length;
        memory.set(run.id, { ...run, playerId, launchId, startedAt: Date.now() });
        return run;
      }
      const q = await pool.query(
        `INSERT INTO game_runs (id, player_id, launch_id, content_version, plan, attempt)
         SELECT $1, $2, $3, $4, $5, 1
           + (SELECT count(*) FROM game_runs WHERE player_id = $2)
           + (SELECT count(*) FROM assessments WHERE player_id = $2 AND run_id IS NULL)
           + (SELECT count(*) FROM event_runs WHERE player_id = $2 AND run_id IS NULL AND finished_at IS NOT NULL)
         RETURNING attempt`,
        [run.id, playerId, launchId, CONTENT_VERSION, JSON.stringify(run.plan)]
      );
      run.attempt = q.rows[0].attempt;
      return run;
    },

    // The player's own run with the server's elapsed time, or null.
    async find(playerId, runId) {
      if (typeof runId !== 'string') return null;
      const pool = getPool();
      if (!pool) {
        needMemory();
        const r = memory.get(runId);
        return r && r.playerId === playerId ? { ...r, contentVersion: CONTENT_VERSION, elapsedMs: Date.now() - r.startedAt } : null;
      }
      const q = await pool.query(
        `SELECT id, launch_id, attempt, content_version, plan,
                EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - started_at)) * 1000 AS elapsed
           FROM game_runs WHERE id = $1 AND player_id = $2`, [runId, playerId]);
      const r = q.rows[0];
      return r ? {
        id: r.id, launchId: r.launch_id, attempt: r.attempt, contentVersion: r.content_version, plan: r.plan, elapsedMs: Number(r.elapsed),
      } : null;
    },
  };
}
