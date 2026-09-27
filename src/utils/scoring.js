/**
 * Escape Theta scoring — 3 constructs only.
 * All scores are raw proportions in [0, 1]; null = module not completed / not scoreable.
 * No clamping, no letter grades, no traits, no sub-metrics.
 *
 * Scored modules:
 *   P2 Pattern Core   → Fluid Reasoning (Gf): unweighted proportion correct over 15 trials,
 *                       discarding anticipatory responses (< 300 ms) from numerator and denominator.
 *   P4 Memory Vault   → Visual-Spatial Working Memory efficiency: min(1, 12 / totalFlips).
 *   P5 Signal Tracker → Sustained Attention: mean per-trial accuracy over 10 trials (one guess per trial).
 *
 * P1 (Trajectory Lab) and P3 (Crew Comms) are unscored this phase — their telemetry is
 * persisted for later metric definition and validation.
 */

const MIN_VALID_LATENCY_MS = 300; // anticipatory responses are discarded

export const calculatePsychometrics = (telemetry) => {
  const p = telemetry?.puzzles || {};
  const result = {
    complete: false,
    fluidReasoning: null,
    visualSpatialMemory: null,
    sustainedAttention: null
  };

  // --- P2 Pattern Core → Fluid Reasoning (Gf) ---
  const p2 = p.puzzle2 || {};
  if (p2.completed && !p2.skipped && Array.isArray(p2.trialResults) && p2.trialResults.length > 0) {
    const valid = p2.trialResults.filter(tr => (tr.responseTime || 0) >= MIN_VALID_LATENCY_MS);
    if (valid.length > 0) {
      result.fluidReasoning = valid.filter(tr => tr.correct).length / valid.length;
    }
  }

  // --- P4 Memory Vault → Visual-Spatial Working Memory efficiency ---
  const p4 = p.puzzle4 || {};
  const MIN_FLIPS = 12; // 6 pairs × 2 flips — the theoretical minimum
  if (p4.completed && !p4.skipped && typeof p4.totalMoves === 'number' && p4.totalMoves > 0) {
    result.visualSpatialMemory = Math.min(1, MIN_FLIPS / p4.totalMoves);
  }

  // --- P5 Signal Tracker → Sustained Attention ---
  const p5 = p.puzzle5 || {};
  if (p5.completed && !p5.skipped && Array.isArray(p5.trialResults) && p5.trialResults.length > 0) {
    result.sustainedAttention = p5.trialResults.filter(tr => tr.success).length / p5.trialResults.length;
  }

  result.complete = result.fluidReasoning !== null
                 && result.visualSpatialMemory !== null
                 && result.sustainedAttention !== null;

  return result;
};
