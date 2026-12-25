// Shared by the integration suites: accept the notice the way the client does.
import assert from 'node:assert/strict';
import { psql } from './harness.mjs';
import { PATTERN_KEY } from '../../server/scoring/plan.js';
import { SEQUENCE, finalSlot } from '../../server/scoring/score.js';

export async function giveConsent(base, cookie, { adult = true, share = false, locale = 'en' } = {}) {
  const status = await (await fetch(`${base}/api/status`)).json();
  const res = await fetch(`${base}/api/consent`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ recording: true, shareEmployers: share, adult, locale, noticeVersion: status.notice.version }),
  });
  assert.equal(res.status, 201, `consent answered ${res.status}`);
  return (await res.json()).consent;
}

// A log the game itself could have produced for this plan. Options:
//   patternWrong / trackingWrong  numbers of trials answered wrongly
//   misses                        turns that find no pair (last deck)
//   timeouts, missesPerTimeout    decks lost to the clock, with this many misses each
//   hints                         hint clicks during the pattern task
//   stopAfter                     last puzzle finished (2, 4, 3, 1 or 5)
export function buildLog(plan, { patternWrong = [], trackingWrong = [], misses = 0, timeouts = 0, missesPerTimeout = 0, hints = 0, stopAfter = 5 } = {}) {
  const log = [];
  let t = 0;
  const add = (wait, puzzle, action, details = {}) => { t += wait; log.push({ t, puzzle, action, ...details }); };
  const miss = () => { add(700, 4, 'flip', { card: 0 }); add(700, 4, 'flip', { card: 2 }); t += 1200; };
  const steps = {
    2() {
      add(2000, 2, 'begin');
      for (let i = 0; i < hints; i += 1) add(300, 2, 'hint');
      plan.patterns.forEach((item, i) => {
        const right = item.options.indexOf(PATTERN_KEY[item.id]);
        add(i === 0 ? 2500 : 3700, 2, 'answer', { trial: i + 1, position: patternWrong.includes(i + 1) ? (right + 1) % 4 : right });
      });
      t += 1200;
    },
    4() {
      for (let d = 1; d <= timeouts + 1; d += 1) {
        add(1000, 4, 'deck', { deck: d });
        const from = t + 10000;
        t = from;
        if (d <= timeouts) {
          for (let i = 0; i < missesPerTimeout; i += 1) miss();
          t = from + 60000;
          add(0, 4, 'timeout');
        } else {
          for (let i = 0; i < misses; i += 1) miss();
          for (let c = 0; c < 12; c += 1) add(700, 4, 'flip', { card: c });
        }
      }
    },
    3() { for (const who of ['engineer', 'scientist', 'child']) { add(3000, 3, 'inspect', { who }); add(2000, 3, 'reply'); } },
    1() { add(3000, 1, 'add', { tool: 'ramp' }); add(900, 1, 'select'); add(900, 1, 'move'); add(900, 1, 'adjust', { field: 'x' }); add(900, 1, 'launch'); t += 2000; },
    5() {
      plan.tracking.forEach((trial, i) => {
        add(1500, 5, 'shuffle', { trial: i + 1 });
        t += 1000 + trial.swaps.length * (trial.speedMs + 50);
        const slot = finalSlot(trial);
        add(1500, 5, 'guess', { trial: i + 1, slot: trackingWrong.includes(i + 1) ? (slot + 1) % 6 : slot });
        t += 1000;
      });
    },
  };
  for (const puzzle of SEQUENCE) {
    add(0, puzzle, 'start');
    steps[puzzle]();
    add(800, puzzle, 'complete');
    t += 2500;
    if (puzzle === stopAfter) break;
  }
  return log;
}

// Start a run and send a finished one. `seconds` moves the server's start time
// back, because the test does not really play for that long.
export async function playRun(base, cookie, { seconds = 600, send = {}, ...play } = {}) {
  const headers = { cookie, 'content-type': 'application/json' };
  const { user } = await (await fetch(`${base}/auth/me`, { headers })).json();
  const start = await fetch(`${base}/api/runs/start`, { method: 'POST', headers });
  const run = await start.json();
  if (start.status !== 201) return { status: start.status, body: run };
  psql(`UPDATE game_runs SET started_at = now() - interval '${seconds} seconds' WHERE id = '${run.runId}'`);
  const payload = { username: user.username, runId: run.runId, device: { input: 'mouse', viewport: 'large' }, language: 'en', log: buildLog(run.plan, play), ...send };
  const save = () => fetch(`${base}/api/assessments`, { method: 'POST', headers, body: JSON.stringify(payload) });
  const res = await save();
  return { status: res.status, body: await res.json(), run, payload, again: async () => { const r = await save(); return { status: r.status, body: await r.json() }; } };
}

// The same for a harness Device.
export const finishRun = (device, play) => playRun(device.base, [...device.jar].map(([k, v]) => `${k}=${v}`).join('; '), play);
