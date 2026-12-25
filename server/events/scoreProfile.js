// =============================================================================
// Score profile: a scored run (server/scoring/score.js) in the shape stored on
// event_runs and used for the reports to Zeckathon and ZeTheta.
// =============================================================================
import { GAME_NAME } from '../records/payload.js';

const MAX_DURATION_SECONDS = 604800; // 7 days

const clampDuration = (n) => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), MAX_DURATION_SECONDS) : 0);

// Facets: the three task results, their counts, hints and completion.
// null = that task was not finished.
export function buildFacets(result) {
  const c = result.counts;
  const count = (task, value) => ({ score: result[task] === null ? null : value, scale: 'raw' });
  return {
    patternTask: { score: result.patternTask, scale: 'ratio' },
    matchingTask: { score: result.matchingTask, scale: 'ratio' },
    trackingTask: { score: result.trackingTask, scale: 'ratio' },
    p2Correct: count('patternTask', c?.patternCorrect ?? null),
    p4TotalMoves: count('matchingTask', c?.matchingTurns ?? null),
    p4PairsMatched: count('matchingTask', c?.matchingPairs ?? null),
    p5Successes: count('trackingTask', c?.trackingCorrect ?? null),
    hintsUsed: { score: c?.hints ?? null, scale: 'raw' },
    completion: { score: result.puzzlesCompleted / 5, scale: 'ratio' },
  };
}

export function buildScoreProfile({ result, event = {}, telemetry = null }) {
  return {
    primary: { score: result.score, maxScore: 100 },
    facets: buildFacets(result),
    durationSeconds: clampDuration(result.durationSeconds),
    activityLabel: `Escape Thea — ${event.name ?? 'Event'}`,
    activityGame: GAME_NAME,
    completedPuzzles: result.puzzlesCompleted,
    result,
    telemetry, // never sent anywhere
  };
}
