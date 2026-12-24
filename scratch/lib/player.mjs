// Shared by the integration suites: accept the notice the way the client does.
import assert from 'node:assert/strict';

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

const PUZZLES_DONE = Object.fromEntries(['puzzle1', 'puzzle2', 'puzzle3', 'puzzle4', 'puzzle5'].map((k) => [k, { completed: true }]));

// Finish a run on a harness Device.
export async function finishRun(device) {
  const { username } = await device.me();
  return device.json('POST', '/api/assessments', {
    username, totalTime: 300, telemetry: { puzzles: PUZZLES_DONE, actionsLog: [] },
    psychometrics: { complete: true, patternTask: 1, matchingTask: 1, trackingTask: 1 },
  });
}
