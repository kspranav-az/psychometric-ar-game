// =============================================================================
// The player's data (RESULT_RECORD_STANDARD.md section 6): view, download,
// delete. Consent and sharing live in consent.js.
// =============================================================================
// Runs saved before player ids existed carry only a typed name. Event rows are
// always accounts, and assessments with a practice report too, so those are
// matched by username. Other old rows could belong to a guest who typed the
// same name: they are never shown to anyone and leave through retention.
// =============================================================================

import { randomUUID } from 'crypto';

const RUNS_OF_PLAYER = `(player_id = $1 OR (player_id IS NULL AND $2::text IS NOT NULL
  AND id IN (SELECT assessment_id FROM practice_reports WHERE username = $2)))`;
const EVENT_RUNS_OF_PLAYER = '(player_id = $1 OR (player_id IS NULL AND $2::text IS NOT NULL AND username = $2))';

const params = (player) => [player.playerId, player.isGuest ? null : player.username];

export async function listRuns(pool, player) {
  const [practice, contest] = await Promise.all([
    pool.query(`SELECT * FROM assessments WHERE ${RUNS_OF_PLAYER} ORDER BY id DESC`, params(player)),
    pool.query(
      `SELECT r.*, e.name AS event_name FROM event_runs r LEFT JOIN events e ON e.id = r.event_id
        WHERE ${EVENT_RUNS_OF_PLAYER.replaceAll('player_id', 'r.player_id').replaceAll('username', 'r.username')}
        ORDER BY r.id DESC`, params(player)),
  ]);
  return { practice: practice.rows, contest: contest.rows };
}

export async function exportPlayer(pool, player, consentHistory) {
  const runs = await listRuns(pool, player);
  const account = player.isGuest ? null : (await pool.query(
    'SELECT username, email, role, created_at, last_login_at FROM users WHERE username = $1', [player.username]
  )).rows[0] || null;
  const sent = await pool.query(
    'SELECT launch_id, body, status, created_at, reported_at FROM practice_reports WHERE assessment_id = ANY($1::int[])',
    [runs.practice.map((r) => r.id)]
  );
  const started = await pool.query('SELECT * FROM game_runs WHERE player_id = $1 ORDER BY started_at', [player.playerId]);
  const records = await pool.query('SELECT record FROM result_records WHERE player_id = $1 ORDER BY created_at', [player.playerId]);
  return {
    exportedAt: new Date().toISOString(),
    game: 'Escape Theta',
    player: { name: player.username, guest: player.isGuest, account },
    consentHistory,
    resultRecords: records.rows.map((r) => r.record),
    startedRuns: started.rows,
    practiceRuns: runs.practice,
    contestRuns: runs.contest,
    sentToZeTheta: sent.rows,
  };
}

// Contest rows stay as standings entries, but without anything personal: the
// name is replaced and only the score and time are kept.
export async function deletePlayer(pool, player) {
  const p = params(player);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ids = (await client.query(`SELECT id FROM assessments WHERE ${RUNS_OF_PLAYER} FOR UPDATE`, p)).rows.map((r) => r.id);
    await client.query('DELETE FROM practice_reports WHERE assessment_id = ANY($1::int[])', [ids]);
    await client.query('DELETE FROM assessments WHERE id = ANY($1::int[])', [ids]);
    // A result still waiting for Zeckathon goes out as the bare score.
    await client.query(
      `UPDATE pending_reports SET body = body #- '{data,facets}' #- '{data,report}'
        WHERE event_run_id IN (SELECT id FROM event_runs WHERE ${EVENT_RUNS_OF_PLAYER})`, p);
    const anonymous = `deleted-${randomUUID()}`;
    const events = await client.query(
      `UPDATE event_runs
          SET username = $3, player_id = NULL,
              score_profile = CASE WHEN score_profile IS NULL THEN NULL ELSE jsonb_build_object(
                'primary', score_profile->'primary',
                'durationSeconds', score_profile->'durationSeconds',
                'completedPuzzles', score_profile->'completedPuzzles') END
        WHERE ${EVENT_RUNS_OF_PLAYER}`, [...p, anonymous]);
    await client.query('DELETE FROM result_records WHERE player_id = $1', [player.playerId]);
    await client.query('DELETE FROM game_runs WHERE player_id = $1', [player.playerId]);
    await client.query('DELETE FROM player_consents WHERE player_id = $1', [player.playerId]);
    if (!player.isGuest) await client.query('DELETE FROM users WHERE username = $1', [player.username]);
    await client.query('COMMIT');
    return { runs: ids.length, eventRuns: events.rowCount };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
