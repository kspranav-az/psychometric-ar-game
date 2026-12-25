// =============================================================================
// The `data` field of a result sent to ZeTheta or Zeckathon
// (RESULT_RECORD_STANDARD.md section 10)
//   adult who agreed to employer sharing   game, eventId, facets, report*
//   everybody else                         game, eventId
//   * only with RESULT_RECORD_REPORTING=true
// =============================================================================
export const GAME_NAME = 'psychometric-ar-game'; // the id both platforms know this game by
const MAX_BYTES = 16 * 1024;

export function resultData({ consent, eventId, facets, record = null, links = null, reporting = false }) {
  const data = { game: GAME_NAME, ...(eventId ? { eventId } : {}) };
  // shareEmployers is only ever true for an adult (privacy/consent.js); the age
  // is checked again here because this is where data leaves the game.
  if (consent?.shareEmployers !== true || consent?.ageBand !== 'adult') return data;
  data.facets = facets;
  if (reporting === true && record && links) {
    const report = { ...record, reportUrl: links.reportUrl(record.recordId), verifyUrl: links.verifyUrl(record.recordId) };
    if (Buffer.byteLength(JSON.stringify({ ...data, report })) < MAX_BYTES) data.report = report;
  }
  return data;
}

// Results still waiting to be sent go out as the bare score once the player
// has turned sharing off.
export async function stripPending(db, player) {
  const name = player.isGuest ? null : player.username;
  await db.query(
    `UPDATE pending_reports SET body = body #- '{data,facets}' #- '{data,report}'
      WHERE event_run_id IN (SELECT id FROM event_runs
        WHERE player_id = $1 OR (player_id IS NULL AND $2::text IS NOT NULL AND username = $2))`, [player.playerId, name]);
  await db.query(
    `UPDATE practice_reports SET body = body #- '{data,facets}' #- '{data,report}'
      WHERE status = 'PENDING' AND assessment_id IN (SELECT id FROM assessments WHERE player_id = $1)`, [player.playerId]);
}
