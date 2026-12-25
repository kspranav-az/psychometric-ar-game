// Scoring rules and log checks (server/scoring/). No server or database needed.
// Run: node scratch/test_scoring.mjs
import assert from 'node:assert/strict';
import { patternShapeData } from '../src/data/patterns.js';
import { createPlan, PATTERN_KEY } from '../server/scoring/plan.js';
import { cleanLog, scoreRun, finalSlot } from '../server/scoring/score.js';
import { buildLog } from './lib/player.mjs';
import { createRunner } from './lib/harness.mjs';

const t = createRunner();
const { test } = t;
const plan = createPlan();
const HOUR = 3600_000;
const score = (log, elapsedMs = HOUR, p = plan) => scoreRun({ plan: p, log, elapsedMs });
const played = (options) => score(buildLog(plan, options));
// Change a copy of a valid log and score it.
const edited = (change, options) => { const log = structuredClone(buildLog(plan, options)); return score(change(log) ?? log); };
const refused = (result, problem) => {
  assert.equal(result.verified, false, 'log should not be accepted');
  assert.match(result.problem, problem);
  assert.deepEqual([result.patternTask, result.matchingTask, result.trackingTask, result.score, result.completed, result.counts], [null, null, null, 0, false, null]);
};

await test('answer key matches the item file', () => {
  assert.deepEqual(PATTERN_KEY, Object.fromEntries(patternShapeData.map((p) => [p.id, p.correctOption])));
  for (const p of patternShapeData) assert.deepEqual(p.options.map((o) => o.id), ['A', 'B', 'C', 'D']);
});

await test('plans: every item once, options shuffled, tracking trials within their limits', () => {
  const orders = new Set();
  const rightPositions = new Set();
  for (let i = 0; i < 50; i += 1) {
    const p = createPlan();
    orders.add(p.patterns.map((x) => x.id).join());
    assert.deepEqual(p.patterns.map((x) => x.id).sort((a, b) => a - b), Object.keys(PATTERN_KEY).map(Number));
    for (const x of p.patterns) { assert.equal([...x.options].sort().join(''), 'ABCD'); rightPositions.add(x.options.indexOf(PATTERN_KEY[x.id])); }
    assert.equal(p.tracking.length, 10);
    for (const { ball, swaps, speedMs } of p.tracking) {
      assert.ok(ball >= 0 && ball < 6 && swaps.length >= 5 && swaps.length <= 8 && speedMs >= 280 && speedMs <= 810);
      for (const [a, b] of swaps) assert.notEqual(a, b);
    }
  }
  assert.equal(orders.size, 50);
  assert.equal(rightPositions.size, 4);
});

await test('perfect run: 100, six turns', () => {
  const r = played();
  assert.deepEqual([r.verified, r.completed, r.patternTask, r.matchingTask, r.trackingTask, r.score], [true, true, 1, 1, 1, 100]);
  assert.equal(r.counts.matchingTurns, 6);
  assert.equal(r.counts.patternLongestRun, 15);
});

await test('mixed run: counts and the mean of the three tasks', () => {
  const r = played({ patternWrong: [3, 9, 10], misses: 6, trackingWrong: [2, 5, 7], hints: 2 });
  assert.equal(r.counts.patternCorrect, 12);
  assert.equal(r.counts.patternLongestRun, 5);
  assert.equal(r.counts.matchingTurns, 12);
  assert.equal(r.counts.trackingCorrect, 7);
  assert.equal(r.counts.hints, 2);
  assert.deepEqual([r.patternTask, r.matchingTask, r.trackingTask], [0.8, 0.5, 0.7]);
  assert.equal(r.score, 67);
});

await test('all wrong: patterns and tracking 0, matching still counts its turns', () => {
  const all = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const r = played({ patternWrong: all(15), trackingWrong: all(10), misses: 18 });
  assert.deepEqual([r.patternTask, r.matchingTask, r.trackingTask, r.score], [0, 0.25, 0, 8]);
});

await test('matching: under 12 turns is no longer 100%, and a retry keeps its turns', () => {
  assert.equal(played({ misses: 3 }).matchingTask, 0.6667);
  const r = played({ timeouts: 1, missesPerTimeout: 4, misses: 2 });
  assert.equal(r.counts.matchingTurns, 12);
  assert.equal(r.counts.matchingTimeouts, 1);
  assert.equal(r.counts.matchingRetries, 1);
  assert.equal(r.matchingTask, 0.5);
});

await test('tracking: swap count and speed are kept for each trial', () => {
  const { trackingTrials } = played({ trackingWrong: [4] }).counts;
  assert.deepEqual(trackingTrials.map((x) => [x.swaps, x.speedMs]), plan.tracking.map((x) => [x.swaps.length, x.speedMs]));
  assert.deepEqual(trackingTrials.map((x) => x.correct), plan.tracking.map((_, i) => i !== 3));
  assert.equal(finalSlot({ ball: 0, swaps: [[0, 1], [2, 1], [3, 4]] }), 2);
});

await test('unfinished run: finished tasks have results, the rest are null', () => {
  const r = played({ stopAfter: 4 });
  assert.deepEqual([r.verified, r.completed, r.puzzlesCompleted, r.patternTask, r.matchingTask, r.trackingTask, r.score], [true, false, 2, 1, 1, null, 67]);
});

await test('scores and "correct" flags from the browser are dropped, unknown fields are not kept', () => {
  const log = buildLog(plan, { patternWrong: [1] }).map((e) => ({ ...e, correct: true, score: 100, note: 'x' }));
  const clean = cleanLog(log);
  assert.ok(!JSON.stringify(clean).includes('note') && !JSON.stringify(clean).includes('correct'));
  assert.equal(score(clean).counts.patternCorrect, 14);
});

await test('unreadable logs are refused outright', () => {
  for (const bad of [undefined, null, [], {}, 'x', [null], [{ t: -1, puzzle: 2, action: 'start' }], [{ t: NaN, puzzle: 2, action: 'start' }],
    [{ t: 1, puzzle: 9, action: 'start' }], [{ t: 1, puzzle: 'constructor', action: 'start' }], [{ t: 1, puzzle: 2, action: 'answer', trial: 1, position: 7 }],
    [{ t: 1, puzzle: 2, action: 'toString' }], Array(6001).fill({ t: 1, puzzle: 2, action: 'start' })]) {
    assert.equal(cleanLog(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
});

await test('impossible logs give no results', () => {
  const at = (log, puzzle, action) => log.findIndex((e) => e.puzzle === puzzle && e.action === action);
  const without = (puzzle, action) => edited((log) => { log.splice(at(log, puzzle, action), 1); });
  refused(edited((log) => { log[5].t = 0; }), /out of order/);
  refused(score(buildLog(plan), 60_000), /longer than the run/);
  refused(edited((log) => log.filter((e) => ['start', 'complete'].includes(e.action))), /missing/);
  refused(without(2, 'answer'), /out of order/);
  refused(without(4, 'flip'), /missing|could not/);
  refused(without(5, 'guess'), /out of order/);
  refused(without(1, 'launch'), /without a launch/);
  refused(without(3, 'inspect'), /story/);
  refused(edited((log) => log.filter((e) => e.puzzle !== 3)), /out of order/);
  // Same steps, played ten times faster than the screens allow.
  refused(edited((log) => log.map((e) => ({ ...e, t: Math.round(e.t / 10) }))), /too soon/);
  // The same pair turned over again and again.
  refused(edited((log) => log.map((e) => (e.puzzle === 4 && e.action === 'flip' ? { ...e, card: e.card % 2 } : e))), /could not be turned/);
  // Answering before the cups have stopped.
  refused(edited((log) => { const i = at(log, 5, 'guess'); log[i].t = log[i - 1].t + 1000; }), /too soon/);
});

await test('small timer differences and late clicks after a finished puzzle are fine', () => {
  const r = edited((log) => {
    const i = log.findIndex((e) => e.puzzle === 1 && e.action === 'complete');
    log.splice(i + 1, 0, { t: log[i].t + 400, puzzle: 1, action: 'reset' }, { t: log[i].t + 900, puzzle: 1, action: 'hint' });
    const g = log.findIndex((e) => e.puzzle === 5 && e.action === 'guess');
    log[g].t -= 1700;
  });
  assert.equal(r.problem, undefined);
  assert.equal(r.counts.hints, 1);
});

t.finish();
