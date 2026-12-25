// =============================================================================
// Run plan: everything random about a run is chosen by the server when the run
// starts, stored, and later used to score the raw log.
// =============================================================================
import { randomInt } from 'crypto';

// Change when the tasks themselves change (items, card count, trial rules).
export const CONTENT_VERSION = '2026-12';

// Right option per pattern item, by the option's id in src/data/patterns.js
// (scratch/test_scoring.mjs checks that the two files agree).
export const PATTERN_KEY = {
  1: 'A', 2: 'B', 3: 'A', 4: 'A', 5: 'A', 6: 'A', 7: 'A', 8: 'A',
  9: 'A', 10: 'A', 11: 'A', 12: 'A', 13: 'A', 14: 'A', 15: 'A',
};
export const PATTERN_ITEMS = Object.keys(PATTERN_KEY).length;
export const PAIRS = 6;
export const TRACKING_TRIALS = 10;
export const CUPS = 6;

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 5 to 8 swaps; the time per swap goes down over the 10 trials (about 750 ms
// to 350 ms, ±60 ms, never under 280 ms). No pair of cups swaps twice in a row.
function trackingTrial(trial) {
  const swaps = [];
  const count = 5 + randomInt(4);
  while (swaps.length < count) {
    const a = randomInt(CUPS);
    const b = randomInt(CUPS);
    const last = swaps.at(-1);
    if (a !== b && !(last && last.includes(a) && last.includes(b))) swaps.push([a, b]);
  }
  return { ball: randomInt(CUPS), swaps, speedMs: Math.max(280, 750 - (trial - 1) * 45 + randomInt(-60, 61)) };
}

export function createPlan() {
  return {
    // Items in the order shown; options[position] = original option id.
    patterns: shuffled(Object.keys(PATTERN_KEY).map(Number)).map((id) => ({ id, options: shuffled(['A', 'B', 'C', 'D']) })),
    // Card positions: the client derives the layout of deck n from seed + n.
    matchingSeed: randomInt(2 ** 31 - 1000),
    tracking: Array.from({ length: TRACKING_TRIALS }, (_, i) => trackingTrial(i + 1)),
  };
}
