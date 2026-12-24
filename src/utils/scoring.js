/**
 * Escape Theta scoring: three tasks, each a proportion in [0, 1].
 * null = task not completed / not scoreable.
 *
 *   patternTask   Pattern Core: share of the 15 items answered correctly.
 *   matchingTask  Memory Vault: fewest possible turns / turns used.
 *   trackingTask  Signal Tracker: share of the 10 trials answered correctly.
 *
 * Trajectory Lab and Crew Comms are not scored.
 */

const MIN_VALID_LATENCY_MS = 300; // anticipatory responses are discarded

export const calculatePsychometrics = (telemetry) => {
  const p = telemetry?.puzzles || {};
  const result = {
    complete: false,
    patternTask: null,
    matchingTask: null,
    trackingTask: null
  };

  // --- P2 Pattern Core ---
  const p2 = p.puzzle2 || {};
  if (p2.completed && !p2.skipped && Array.isArray(p2.trialResults) && p2.trialResults.length > 0) {
    const valid = p2.trialResults.filter(tr => (tr.responseTime || 0) >= MIN_VALID_LATENCY_MS);
    if (valid.length > 0) {
      result.patternTask = valid.filter(tr => tr.correct).length / valid.length;
    }
  }

  // --- P4 Memory Vault ---
  const p4 = p.puzzle4 || {};
  const MIN_FLIPS = 12; // 6 pairs × 2 flips — the theoretical minimum
  if (p4.completed && !p4.skipped && typeof p4.totalMoves === 'number' && p4.totalMoves > 0) {
    result.matchingTask = Math.min(1, MIN_FLIPS / p4.totalMoves);
  }

  // --- P5 Signal Tracker ---
  const p5 = p.puzzle5 || {};
  if (p5.completed && !p5.skipped && Array.isArray(p5.trialResults) && p5.trialResults.length > 0) {
    result.trackingTask = p5.trialResults.filter(tr => tr.success).length / p5.trialResults.length;
  }

  result.complete = result.patternTask !== null
                 && result.matchingTask !== null
                 && result.trackingTask !== null;

  return result;
};
