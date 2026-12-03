// =============================================================================
// Event Mode — Score Profile builder (pure)
// =============================================================================
// Turns the run's psychometrics + telemetry into the canonical score_profile
// stored on event_runs and (facets only) reported to Zeckathon.
//
// Contract (IMPLEMENTATION_PLAN_EVENT_MODE.md Phase D #13–14 + spec §7):
//   ✓ primary = { score: 0, maxScore: 100 } (interim — decision §7.3)
//   ✓ facets = every score type the pipeline emits (facet names are FROZEN
//     once live — spec §7.1); P1/P3 emit no scores (audit finding) so they
//     contribute completion counters only, never fabricated metrics
//   ✓ durationSeconds clamped 0..604800
//   ✓ activityLabel "Escape Thea — <event name>"
//   ✓ deterministic per payload; telemetry kept internal-only (spec §7.2)
//
// Audited score inventory (src/utils/scoring.js + PuzzleHUD completion payloads):
//   psychometrics: fluidReasoning | visualSpatialMemory | sustainedAttention
//     (ratio [0,1], null when module unscored), complete (bool — not a facet)
//   puzzle2 (15 trials): correctAnswers, totalTrials, incorrectAnswers,
//     averageResponseTime, maxStreak, trialResults[{correct, responseTime(ms)}]
//   puzzle4: pairsMatched, totalMoves, timeRemaining, incorrectAttempts
//   puzzle5 (10 trials): accuracy, successes, totalErrors, incorrectAttempts,
//     trialResults[{trial, success}] (no per-trial latency)
//   puzzle1/puzzle3: clicks, hintsUsed, errors, resets (counts, not scores)
//   actionsLog: [{timestamp, puzzleId, actionType, ...}]
// =============================================================================

const GAME_NAME = 'psychometric-ar-game';
const MAX_DURATION_SECONDS = 604800; // 7 days — spec clamp

function clampDuration(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n), MAX_DURATION_SECONDS);
}

// Deterministic percentile (linear interpolation, same rule as numpy default).
function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const val = sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  return Math.round(val);
}

function round4(n) {
  return n === null || n === undefined ? null : Math.round(n * 10000) / 10000;
}

export function buildScoreProfile({ psychometrics = {}, telemetry = {}, totalTime = 0, event = {}, gameName = GAME_NAME }) {
  const puzzles = telemetry.puzzles || {};
  const p2 = puzzles.puzzle2 || {};
  const p4 = puzzles.puzzle4 || {};
  const p5 = puzzles.puzzle5 || {};

  // P2 latency percentiles over valid (non-anticipatory) trial latencies.
  const p2Latencies = (Array.isArray(p2.trialResults) ? p2.trialResults : [])
    .map((tr) => (typeof tr?.responseTime === 'number' && tr.responseTime >= 300 ? tr.responseTime : null))
    .filter((v) => v !== null)
    .sort((a, b) => a - b);

  const p2TotalTrials = typeof p2.totalTrials === 'number' ? p2.totalTrials
    : (Array.isArray(p2.trialResults) ? p2.trialResults.length : 0);
  const p2Correct = typeof p2.correctAnswers === 'number' ? p2.correctAnswers
    : (Array.isArray(p2.trialResults) ? p2.trialResults.filter((tr) => tr.correct).length : 0);

  const p5Trials = Array.isArray(p5.trialResults) ? p5.trialResults.length : 0;
  const p5Successes = typeof p5.successes === 'number' ? p5.successes
    : (Array.isArray(p5.trialResults) ? p5.trialResults.filter((tr) => tr.success).length : 0);

  const completedPuzzles = ['puzzle1', 'puzzle2', 'puzzle3', 'puzzle4', 'puzzle5']
    .filter((key) => puzzles[key]?.completed === true).length;

  const facets = {
    // Dimension scores (psychometrics, verbatim — never re-normalized)
    fluidReasoning: { score: psychometrics.fluidReasoning ?? null, scale: 'ratio' },
    visualSpatialMemory: { score: psychometrics.visualSpatialMemory ?? null, scale: 'ratio' },
    sustainedAttention: { score: psychometrics.sustainedAttention ?? null, scale: 'ratio' },

    // P2 — Pattern Core / Fluid Reasoning task performance
    p2Accuracy: { score: p2TotalTrials > 0 ? round4(p2Correct / p2TotalTrials) : null, scale: 'ratio' },
    p2AverageResponseTimeMs: { score: typeof p2.averageResponseTime === 'number' ? Math.round(p2.averageResponseTime) : null, scale: 'raw' },
    p2ResponseTimeMsP50: { score: percentile(p2Latencies, 0.5), scale: 'raw' },
    p2ResponseTimeMsP90: { score: percentile(p2Latencies, 0.9), scale: 'raw' },
    p2MaxStreak: { score: typeof p2.maxStreak === 'number' ? p2.maxStreak : null, scale: 'raw' },

    // P4 — Memory Vault / Visual-Spatial Working Memory task performance
    p4TotalMoves: { score: typeof p4.totalMoves === 'number' ? p4.totalMoves : null, scale: 'raw' },
    p4PairsMatched: { score: typeof p4.pairsMatched === 'number' ? p4.pairsMatched : null, scale: 'raw' },
    p4TimeRemainingSeconds: { score: typeof p4.timeRemaining === 'number' ? Math.round(p4.timeRemaining) : null, scale: 'raw' },

    // P5 — Signal Tracker / Sustained Attention task performance
    p5Accuracy: { score: typeof p5.accuracy === 'number' ? round4(p5.accuracy) : (p5Trials > 0 ? round4(p5Successes / p5Trials) : null), scale: 'ratio' },
    p5Successes: { score: p5Trials > 0 || typeof p5.successes === 'number' ? p5Successes : null, scale: 'raw' },
    p5Errors: { score: typeof p5.totalErrors === 'number' ? p5.totalErrors : null, scale: 'raw' },

    // Completion across all five puzzles (decision #1 gate is stricter)
    completion: { score: round4(completedPuzzles / 5), scale: 'ratio' },
  };

  return {
    primary: { score: 0, maxScore: 100 }, // interim — decision §7.3
    facets,
    durationSeconds: clampDuration(totalTime ?? telemetry.totalTime),
    activityLabel: `Escape Thea — ${event.name ?? 'Event'}`,
    activityGame: gameName,
    completedPuzzles,
    telemetry: {
      // Internal-only (spec §7.2): full fidelity for later metric definition.
      puzzles,
      actionsCount: Array.isArray(telemetry.actionsLog) ? telemetry.actionsLog.length : 0,
      actionsLog: telemetry.actionsLog || [],
      device: telemetry.device || null,
      synthetic: telemetry.synthetic === true,
    },
  };
}

// Decision #1 — a run counts complete iff all five puzzles finished AND the
// results screen was reached (payload submitted from the results flow).
export function isRunCompleted(psychometrics = {}, telemetry = {}) {
  const puzzles = telemetry.puzzles || {};
  const allFive = ['puzzle1', 'puzzle2', 'puzzle3', 'puzzle4', 'puzzle5']
    .every((key) => puzzles[key]?.completed === true);
  return psychometrics.complete === true && allFive;
}
