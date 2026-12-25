// =============================================================================
// Scoring from the raw action log (RESULT_RECORD_STANDARD.md rule 4)
// =============================================================================
// The browser sends only what the player did and when. This file replays those
// actions against the run's stored plan and counts the results. Any score,
// "correct" flag or total sent by the browser is ignored.
//
// Entries: { t, puzzle, action, ... }   t = ms since the run started
//   every puzzle   start | hint | complete
//   2 patterns     begin | answer { trial, position }
//   4 matching     deck { deck } | flip { card } | timeout
//   3 story        inspect { who } | reply          (which reply is never sent)
//   1 path         add { tool } | select | move | adjust | delete | launch | reset | new_layout
//   5 tracking     shuffle { trial } | guess { trial, slot }
//
// A log that could not have come from the game (steps missing or out of order,
// faster than the animations allow, longer than the time since the server
// started the run) gets no results at all. What this cannot rule out: a
// program that invents a complete and correctly timed log in real time.
// =============================================================================
import { PATTERN_KEY, PATTERN_ITEMS, PAIRS, TRACKING_TRIALS, CUPS } from './plan.js';

export const SEQUENCE = [2, 4, 3, 1, 5];
const MAX_ENTRIES = 6000;
const MAX_T = 7 * 86400 * 1000;

// Times the screens themselves enforce, in ms (src/components/PuzzleHUD.jsx, GameScene2D.jsx).
const NEXT_PUZZLE = 2500;
const ANSWER_SHOWN = 1200;
const LOOK_AT_CARDS = 10000;
const MATCHING_LIMIT = 60000;
const MISMATCH_SHOWN = 1200;
const CUPS_LOWER = 1000;
const SWAP_PAUSE = 50;
const REVEAL = 1000;
const TIMER_SLACK = 500; // browser timers are not exact
const CLOCK_SLACK = 5000;

const int = (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);
const FIELDS = {
  1: {
    add: { tool: oneOf('ramp', 'spring', 'lever', 'portal') },
    select: {}, move: {}, adjust: { field: oneOf('x', 'y', 'rotation') }, delete: {}, launch: {}, reset: {}, new_layout: {},
  },
  2: { begin: {}, answer: { trial: int(1, PATTERN_ITEMS), position: int(0, 3) } },
  3: { inspect: { who: oneOf('scientist', 'engineer', 'child') }, reply: {} },
  4: { deck: { deck: int(1, 1000) }, flip: { card: int(0, PAIRS * 2 - 1) }, timeout: {} },
  5: { shuffle: { trial: int(1, TRACKING_TRIALS) }, guess: { trial: int(1, TRACKING_TRIALS), slot: int(0, CUPS - 1) } },
};

// Keeps only known actions and known fields, so nothing else a browser sends
// is ever stored. Returns null when the log cannot be read at all.
export function cleanLog(log) {
  if (!Array.isArray(log) || log.length === 0 || log.length > MAX_ENTRIES) return null;
  const out = [];
  for (const e of log) {
    if (!e || typeof e !== 'object' || !Number.isFinite(e.t) || e.t < 0 || e.t > MAX_T || !SEQUENCE.includes(e.puzzle)) return null;
    const fields = ['start', 'hint', 'complete'].includes(e.action) ? {}
      : Object.hasOwn(FIELDS[e.puzzle], e.action) ? FIELDS[e.puzzle][e.action] : null;
    if (!fields) continue;
    const entry = { t: Math.round(e.t), puzzle: e.puzzle, action: e.action };
    for (const [name, read] of Object.entries(fields)) {
      const value = read(e[name]);
      if (value === undefined) return null;
      entry[name] = value;
    }
    out.push(entry);
  }
  return out.length > 0 ? out : null;
}

export function finalSlot({ ball, swaps }) {
  return swaps.reduce((slot, [a, b]) => (slot === a ? b : slot === b ? a : slot), ball);
}

class Impossible extends Error {}
const must = (condition, reason) => { if (!condition) throw new Impossible(reason); };

function replay(plan, log, elapsedMs) {
  const s = {
    completed: [], hints: 0,
    pattern: { answers: [] },
    matching: { turns: 0, pairs: 0, timeouts: 0, decks: 0 },
    tracking: { trials: [] },
  };
  const story = new Set();
  let launches = 0;
  let active = null;
  let last = 0;
  let readyAt = 0; // earliest time the next step was possible
  let begun = false;
  let deck = null; // { from, matched:Set, open:null|card, lockedUntil }
  let shuffle = null; // { trial, guessFrom }

  must(log.at(-1).t <= elapsedMs + CLOCK_SLACK, 'log is longer than the run');
  for (const e of log) {
    must(e.t >= last, 'times are out of order');
    last = e.t;
    const early = (what) => must(e.t >= readyAt - TIMER_SLACK, `${what} too soon`);

    if (e.action === 'hint') { s.hints += 1; continue; }
    if (e.action === 'start') {
      must(active === null && e.puzzle === SEQUENCE[s.completed.length], 'puzzles are out of order');
      early('next puzzle');
      active = e.puzzle;
      readyAt = e.t;
      continue;
    }
    // The last screen stays up for a moment after a puzzle is done.
    if (active === null && [1, 3].includes(e.puzzle) && s.completed.at(-1) === e.puzzle && e.action !== 'complete') continue;
    must(e.puzzle === active, 'action outside its puzzle');

    if (e.action === 'complete') {
      early('completion');
      if (active === 1) must(launches > 0, 'path puzzle without a launch');
      if (active === 2) must(s.pattern.answers.length === PATTERN_ITEMS, 'pattern answers missing');
      if (active === 3) must(story.size === 3, 'story steps missing');
      if (active === 4) must(s.matching.pairs === PAIRS, 'card pairs missing');
      if (active === 5) must(s.tracking.trials.length === TRACKING_TRIALS, 'tracking trials missing');
      s.completed.push(active);
      active = null;
      readyAt = e.t + NEXT_PUZZLE;
    } else if (e.action === 'begin') {
      must(!begun, 'pattern task begun twice');
      begun = true;
    } else if (e.action === 'answer') {
      const item = plan.patterns[s.pattern.answers.length];
      must(begun && item && e.trial === s.pattern.answers.length + 1, 'pattern answer out of order');
      early('pattern answer');
      s.pattern.answers.push(item.options[e.position] === PATTERN_KEY[item.id]);
      readyAt = e.t + ANSWER_SHOWN;
    } else if (e.action === 'deck') {
      must(deck === null && s.matching.pairs < PAIRS && e.deck === s.matching.decks + 1, 'card deck out of order');
      s.matching.decks += 1;
      s.matching.pairs = 0;
      deck = { from: e.t + LOOK_AT_CARDS, matched: new Set(), open: null };
      readyAt = deck.from;
    } else if (e.action === 'flip') {
      must(deck && !deck.matched.has(e.card) && deck.open !== e.card, 'card could not be turned');
      early('card');
      readyAt = e.t;
      if (deck.open === null) { deck.open = e.card; continue; }
      s.matching.turns += 1;
      if (Math.floor(deck.open / 2) === Math.floor(e.card / 2)) {
        deck.matched.add(deck.open).add(e.card);
        s.matching.pairs += 1;
        if (s.matching.pairs === PAIRS) deck = null;
      } else {
        readyAt = e.t + MISMATCH_SHOWN;
      }
      if (deck) deck.open = null;
    } else if (e.action === 'timeout') {
      must(deck && e.t >= deck.from + MATCHING_LIMIT - 2 * TIMER_SLACK, 'time-out too soon');
      s.matching.timeouts += 1;
      s.matching.pairs = 0;
      deck = null;
      readyAt = e.t;
    } else if (e.action === 'shuffle') {
      must(shuffle === null && e.trial === s.tracking.trials.length + 1, 'tracking trial out of order');
      early('tracking trial');
      const { swaps, speedMs } = plan.tracking[e.trial - 1];
      shuffle = e.trial;
      readyAt = e.t + CUPS_LOWER + swaps.length * (speedMs + SWAP_PAUSE);
    } else if (e.action === 'guess') {
      must(shuffle === e.trial, 'tracking answer out of order');
      early('tracking answer');
      const trial = plan.tracking[e.trial - 1];
      s.tracking.trials.push({ swaps: trial.swaps.length, speedMs: trial.speedMs, correct: finalSlot(trial) === e.slot });
      shuffle = null;
      readyAt = e.t + REVEAL;
    } else if (e.action === 'inspect') {
      story.add(e.who);
    } else if (e.action === 'launch') {
      launches += 1;
    }
  }
  return s;
}

// No action for this long counts as an interruption. The longest screens (10 s
// of cards, 60 s to clear them) are far shorter.
const INTERRUPTION = 5 * 60_000;

const longestRun = (answers) => {
  let best = 0;
  let now = 0;
  for (const ok of answers) { now = ok ? now + 1 : 0; best = Math.max(best, now); }
  return best;
};
const round4 = (n) => Math.round(n * 10000) / 10000;

// log: from cleanLog(). elapsedMs: server time since the run was started.
export function scoreRun({ plan, log, elapsedMs }) {
  const durationSeconds = Math.max(0, Math.round(elapsedMs / 1000));
  let s;
  try {
    s = replay(plan, log, elapsedMs);
  } catch (err) {
    if (!(err instanceof Impossible)) throw err;
    return {
      verified: false, problem: err.message, completed: false, durationSeconds, puzzlesCompleted: 0,
      patternTask: null, matchingTask: null, trackingTask: null, score: 0, counts: null,
    };
  }
  const done = (n) => s.completed.includes(n);
  const correct = s.pattern.answers.filter(Boolean).length;
  const tracked = s.tracking.trials.filter((x) => x.correct).length;
  const patternTask = done(2) ? round4(correct / PATTERN_ITEMS) : null;
  // Turns count over every deck, so a retry after a time-out is not free.
  const matchingTask = done(4) ? round4(Math.min(1, PAIRS / s.matching.turns)) : null;
  const trackingTask = done(5) ? round4(tracked / TRACKING_TRIALS) : null;
  return {
    verified: true,
    completed: s.completed.length === SEQUENCE.length,
    interrupted: log.some((e, i) => i > 0 && e.t - log[i - 1].t > INTERRUPTION),
    durationSeconds,
    puzzlesCompleted: s.completed.length,
    patternTask,
    matchingTask,
    trackingTask,
    // Mean of the three task results out of 100; an unfinished task counts 0.
    score: Math.round(((patternTask ?? 0) + (matchingTask ?? 0) + (trackingTask ?? 0)) * 100 / 3),
    counts: {
      patternAnswered: s.pattern.answers.length,
      patternCorrect: correct,
      patternLongestRun: longestRun(s.pattern.answers),
      matchingPairs: s.matching.pairs,
      matchingTurns: s.matching.turns,
      matchingTimeouts: s.matching.timeouts,
      matchingRetries: Math.max(0, s.matching.decks - 1),
      trackingAnswered: s.tracking.trials.length,
      trackingCorrect: tracked,
      trackingTrials: s.tracking.trials,
      hints: s.hints,
    },
  };
}
