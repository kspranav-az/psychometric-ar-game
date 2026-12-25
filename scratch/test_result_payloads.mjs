// What is sent to ZeTheta and Zeckathon, field by field, for the three cases
// of RESULT_RECORD_STANDARD.md section 10, with RESULT_RECORD_REPORTING off and on.
// Run: node scratch/test_result_payloads.mjs   (containers: see run_all_tests.sh)
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN, sleep } from './lib/harness.mjs';
import { finishRun } from './lib/player.mjs';
import { resultData } from '../server/records/payload.js';
import { NEVER, leaves } from './lib/wording.mjs';

const t = createRunner();
const { test } = t;
const PLAY = { patternWrong: [1, 2, 3], misses: 6, trackingWrong: [1, 2, 3], hints: 2, seconds: 640 };
const FACETS = {
  patternTask: { score: 0.8, scale: 'ratio' }, matchingTask: { score: 0.5, scale: 'ratio' }, trackingTask: { score: 0.7, scale: 'ratio' },
  p2Correct: { score: 12, scale: 'raw' }, p4TotalMoves: { score: 12, scale: 'raw' }, p4PairsMatched: { score: 6, scale: 'raw' },
  p5Successes: { score: 7, scale: 'raw' }, hintsUsed: { score: 2, scale: 'raw' }, completion: { score: 1, scale: 'ratio' },
};
const CASES = [
  ['adult who agreed', { adult: true, share: true }, true],
  ['adult who did not agree', { adult: true, share: false }, false],
  ['under 18', { adult: false, share: true }, false],
  ['age not answered', { adult: null, share: true }, false],
];
const h = await startHarness({ port: 5638, stubPort: 5668, env: { PUBLIC_BASE_URL: 'http://localhost:5638', REPORT_DRAIN_INTERVAL_MS: '500' } });
const eventId = await h.provision('pay', 'Payload Round');

// → { body sent, record stored } for one finished run.
async function contest(consent, claims) {
  const d = h.device();
  await h.launch(d, eventId, claims);
  await d.consent(consent);
  const from = h.received.zeckathon.length;
  const fin = await finishRun(d, PLAY);
  const body = h.received.zeckathon[from];
  return { d, body, record: JSON.parse(psql(`SELECT record FROM result_records WHERE run_id = '${fin.run.runId}'`)) };
}
let n = 0;
async function practice(consent) {
  const d = h.device();
  n += 1;
  await h.signIn(d, { sub: `pay-${RUN}-${n}`, email: `pay${n}-${RUN}@mail.test`, name: `Pay ${n} ${RUN}` });
  await d.consent(consent);
  const from = h.received.zetheta.length;
  const fin = await finishRun(d, PLAY);
  return { d, sub: `pay-${RUN}-${n}`, body: h.received.zetheta[from], record: fin.body.record.record };
}
const common = (body) => {
  assert.ok(Math.abs(Date.now() - new Date(body.occurredAt).getTime()) < 60_000 && new Date(body.occurredAt).getTime() <= Date.now());
  assert.ok(typeof body.launchId === 'string' && body.launchId.length > 8);
  return { launchId: body.launchId, occurredAt: body.occurredAt, score: 67, maxScore: 100, completed: true, durationSeconds: 640 };
};
const reportOf = (record, body) => {
  assert.match(body.data.report.reportUrl, new RegExp(`^http://localhost:5638/r/${record.recordId}\\.[\\w-]{43}$`));
  return { ...record, reportUrl: body.data.report.reportUrl, verifyUrl: `http://localhost:5638/verify/${record.recordId}` };
};

async function matrix(reporting) {
  for (const [name, consent, detailed] of CASES) {
    const extra = (record, body) => (detailed ? { facets: FACETS, ...(reporting ? { report: reportOf(record, body) } : {}) } : {});
    await test(`Zeckathon, report setting ${reporting ? 'on' : 'off'}: ${name}`, async () => {
      const { body, record } = await contest(consent);
      assert.deepEqual(body, {
        ...common(body), activity: 'Escape Thea — Payload Round', data: { game: 'psychometric-ar-game', eventId, ...extra(record, body) },
      });
    });
    await test(`ZeTheta, report setting ${reporting ? 'on' : 'off'}: ${name}`, async () => {
      const { body, record, sub } = await practice(consent);
      assert.deepEqual(body, {
        ...common(body), sub, activity: 'Escape Theta — Practice', data: { game: 'psychometric-ar-game', ...extra(record, body) },
      });
    });
  }
}

try {
  await matrix(false);

  await test('a "minor" signal from the platform wins over the player\'s own answer', async () => {
    const { body } = await contest({ adult: true, share: true }, { is_minor: true });
    assert.deepEqual(body.data, { game: 'psychometric-ar-game', eventId });
  });

  await h.restart({ RESULT_RECORD_REPORTING: 'true' });
  await matrix(true);

  await test('report: link works, no email, under 16 KB in every language, wording rules', async () => {
    for (const language of ['en', 'hi', 'es', 'gu']) {
      const d = h.device();
      await h.launch(d, eventId);
      await d.consent({ share: true, locale: language });
      const from = h.received.zeckathon.length;
      await finishRun(d, { ...PLAY, timeouts: 1, missesPerTimeout: 1, seconds: 800, send: { language } });
      const { data } = h.received.zeckathon[from];
      assert.equal(data.report.session.language, language);
      assert.ok(Buffer.byteLength(JSON.stringify(data)) < 16 * 1024);
      assert.ok(!/@/.test(JSON.stringify(data)));
      assert.equal((await fetch(data.report.reportUrl)).status, 200);
      const { caution, ...how } = data.report.howToRead;
      const { displayName, ...rest } = { ...data.report, howToRead: how, player: null, displayName: '' };
      for (const [k, v] of leaves(JSON.parse(JSON.stringify(rest, (_, x) => (typeof x === 'number' || typeof x === 'boolean' || x === null ? String(x) : x))))) {
        assert.ok(!NEVER[language].test(v), `${k}: ${v}`);
      }
    }
  });

  await test('unit: too large a record is left out, the result still goes', () => {
    const consent = { shareEmployers: true, ageBand: 'adult' };
    const links = { reportUrl: () => 'r', verifyUrl: () => 'v' };
    const data = resultData({ consent, eventId: 'e', facets: {}, record: { recordId: 'x', big: 'x'.repeat(17000) }, links, reporting: true });
    assert.deepEqual(data, { game: 'psychometric-ar-game', eventId: 'e', facets: {} });
    assert.deepEqual(resultData({ consent: { shareEmployers: true, ageBand: 'minor' }, facets: {}, reporting: true }), { game: 'psychometric-ar-game' });
    assert.deepEqual(resultData({ consent: undefined, facets: {} }), { game: 'psychometric-ar-game' });
  });

  await test('sharing turned off while a result is waiting: it goes out as the bare score', async () => {
    h.answer.status = 503;
    const c = await contest({ adult: true, share: true });
    const p = await practice({ adult: true, share: true });
    assert.ok(c.body.data.report && p.body.data.report);
    await c.d.json('POST', '/api/my-data/sharing', { share: false, locale: 'en' });
    await p.d.json('POST', '/api/my-data/sharing', { share: false, locale: 'en' });
    const from = [h.received.zeckathon.length, h.received.zetheta.length];
    h.answer.status = 201;
    psql('UPDATE pending_reports SET next_attempt_at = now(); UPDATE practice_reports SET next_attempt_at = now() WHERE status = \'PENDING\'');
    const find = () => [
      h.received.zeckathon.slice(from[0]).filter((b) => b.launchId === c.body.launchId).at(-1),
      h.received.zetheta.slice(from[1]).filter((b) => b.launchId === p.body.launchId).at(-1),
    ];
    for (let i = 0; i < 40 && find().some((b) => !b); i += 1) await sleep(250);
    const [zk, zt] = find();
    assert.deepEqual(zk, { ...c.body, data: { game: 'psychometric-ar-game', eventId } });
    assert.deepEqual(zt, { ...p.body, data: { game: 'psychometric-ar-game' } });
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
if (t.failed) console.error(h.log.split('\n').filter((l) => /fail|error|unavailable|timeout/i.test(l)).slice(-30).join('\n'));
t.finish();
