// The Result Record: content, storage, and that a request cannot change it.
// Run: node scratch/test_result_record.mjs   (containers: see run_all_tests.sh)
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN } from './lib/harness.mjs';
import { finishRun, buildLog } from './lib/player.mjs';
import { buildRecord } from '../server/records/build.js';
import { TEXT } from '../server/records/text.js';
import { createPlan } from '../server/scoring/plan.js';
import { scoreRun } from '../server/scoring/score.js';

const t = createRunner();
const { test } = t;
const plan = createPlan();
const build = (play = {}, extra = {}, elapsedMs = 3600_000) => buildRecord({
  result: { ...scoreRun({ plan, log: buildLog(plan, play), elapsedMs }), contentVersion: '2026-12' },
  displayName: 'Mira', mode: 'practice', language: 'en', device: { input: 'mouse', viewport: 'large' }, completedRun: 1,
  consent: { shareEmployers: true, noticeVersion: '2026-12-draft', recordedAt: '2026-12-25T10:00:00Z' },
  occurredAt: '2026-12-25T10:20:00Z', recordId: 'rr_x', ...extra,
});
const facts = (r) => Object.fromEntries(r.facts.map((f) => [f.id, f.value]));
const statements = (r) => Object.fromEntries(r.statements.map((s) => [s.id, s.text]));

await test('data form of section 7.2, whole document', () => {
  const r = build({ patternWrong: [1, 9], misses: 5, trackingWrong: [3], hints: 2 });
  assert.deepEqual(r, {
    schema: 'result-record/1', recordId: 'rr_x', game: 'escape-theta', rulesVersion: '1', evidenceLevel: 1,
    player: { displayName: 'Mira' },
    session: { mode: 'practice', occurredAt: '2026-12-25T10:20:00.000Z', durationSeconds: 3600, language: 'en', device: 'desktop', attempt: 1, contentVersion: '2026-12' },
    task: 'The player completed five short puzzles. Three were scored: a pattern task with 15 items, a card-matching task with 6 pairs, and a tracking task with 10 trials.',
    facts: [
      { id: 'pattern_correct', label: 'Pattern items answered correctly', value: 13, outOf: 15 },
      { id: 'pairs_found', label: 'Card pairs found', value: 6, outOf: 6 },
      { id: 'matching_turns', label: 'Turns used in the matching task (fewest possible is 6)', value: 11 },
      { id: 'tracking_correct', label: 'Tracking trials answered correctly', value: 9, outOf: 10 },
      { id: 'puzzles_completed', label: 'Puzzles completed', value: 5, outOf: 5 },
      { id: 'hints_used', label: 'Hints used', value: 2, context: true },
      { id: 'timeouts', label: 'Puzzles that ran out of time', value: 0, outOf: 5, context: true },
    ],
    statements: [
      { id: 'matching_turns', text: 'Completed the matching task in 11 turns; the fewest possible is 6.' },
      { id: 'pattern_streak', text: 'Answered 7 pattern items in a row correctly.' },
      { id: 'hints', text: 'Used 2 hints.' },
    ],
    conditions: { interrupted: false, skipped: 0, timedOut: false, assistanceUsed: true, notes: ['Played with a mouse.', 'Hints used: 2.'] },
    howToRead: {
      shows: "The player completed five short puzzles. Three were scored: a pattern task with 15 items, a card-matching task with 6 pairs, and a tracking task with 10 trials. The counts above are taken from the server's record of the run.",
      doesNotShow: 'How the player would perform on a different task, on another day, or in a job.',
      caution: TEXT.en.caution,
    },
    sharing: { employers: true, noticeVersion: '2026-12-draft', recordedAt: '2026-12-25T10:00:00.000Z' },
  });
});

await test('statement rules: minimums, singular, retries', () => {
  const none = build({ patternWrong: [5, 10, 15] });
  assert.equal(statements(none).pattern_streak, undefined, 'longest run is 4');
  assert.equal(statements(none).hints, undefined);
  const r = build({ timeouts: 2, missesPerTimeout: 3, hints: 1, patternWrong: [6] });
  assert.equal(statements(r).hints, 'Used 1 hint.');
  assert.equal(statements(r).retries, '1 puzzle was retried after running out of time.');
  assert.equal(facts(r).timeouts, 1);
  assert.equal(facts(r).matching_turns, 12);
  assert.equal(r.conditions.timedOut, true);
  assert.ok(r.conditions.notes.includes('Card decks that ran out of time: 2.'));
});

await test('conditions: phone, unfinished runs, interruption', () => {
  const r = build({}, { device: { input: 'touch', viewport: 'small' }, completedRun: 2, unfinishedRuns: 3 });
  assert.equal(r.session.device, 'mobile');
  assert.equal(r.session.attempt, 2);
  assert.deepEqual(r.conditions.notes, ['Played by touch.', 'Earlier runs started and not finished: 3.']);
  const log = buildLog(plan).map((e, i) => (i > 8 ? { ...e, t: e.t + 301_000 } : e));
  assert.equal(scoreRun({ plan, log, elapsedMs: 3600_000 }).interrupted, true);
});

await test('a run that cannot be confirmed: level 0, no facts or statements', () => {
  const r = build({}, {}, 1000);
  assert.equal(r.evidenceLevel, 0);
  assert.deepEqual([r.facts, r.statements], [[], []]);
  assert.match(r.task, /took part/);
  assert.ok(!JSON.stringify(r).includes('completed five'));
});

await test('an unfinished run has no record', () => assert.equal(build({ stopAfter: 4 }), null));

await test('language of the run, English as fallback', () => {
  for (const language of ['hi', 'es', 'gu']) {
    const r = build({ hints: 1 }, { language });
    assert.equal(r.howToRead.caution, TEXT[language].caution);
    assert.equal(r.facts[0].label, TEXT[language].facts.pattern_correct);
    assert.ok(!JSON.stringify(r).includes('{n}'));
  }
  assert.equal(build({}, { language: 'fr' }).session.language, 'en');
});

const h = await startHarness({ port: 5635, stubPort: 5665 });
const player = async (name, consent) => { const d = h.device(); await d.guest(`${name} ${RUN}`); await d.consent(consent); return d; };
const stored = (id) => psql(`SELECT record::text FROM result_records WHERE record_id = '${id}'`);
try {
  await test('built once and stored; a repeat submission returns the same record', async () => {
    const d = await player('Once');
    const first = await finishRun(d, { patternWrong: [2] });
    const { record, headings } = first.body.record;
    assert.match(record.recordId, /^rr_[\w-]{20,}$/);
    assert.equal(facts(record).pattern_correct, 14);
    assert.equal(headings.title, 'Result Record');
    const before = stored(record.recordId);
    first.payload.log = buildLog(first.run.plan);
    const again = await first.again();
    assert.deepEqual(again.body.record.record, record);
    assert.equal(stored(record.recordId), before);
    assert.equal(psql(`SELECT count(*) FROM result_records WHERE run_id = '${first.run.runId}'`), '1');
  });

  await test('an altered submission cannot change a fact', async () => {
    const d = await player('Forge');
    const { body } = await finishRun(d, {
      patternWrong: [1, 2, 3, 4], trackingWrong: [1],
      send: {
        psychometrics: { patternTask: 1 }, result: { counts: { patternCorrect: 15 } }, facts: [{ id: 'pattern_correct', value: 15 }],
        record: { evidenceLevel: 3 }, evidenceLevel: 3, attempt: 1, hints: 0, contentVersion: 'x', recordId: 'rr_mine',
      },
    });
    const { record } = body.record;
    assert.equal(facts(record).pattern_correct, 11);
    assert.equal(record.evidenceLevel, 1);
    assert.equal(record.session.contentVersion, '2026-12');
    assert.notEqual(record.recordId, 'rr_mine');
  });

  await test('attempt is the nth completed run; unfinished starts are a note', async () => {
    const d = await player('Count');
    await d.json('POST', '/api/runs/start');
    const one = (await finishRun(d)).body.record.record;
    assert.equal(one.session.attempt, 1);
    assert.ok(one.conditions.notes.includes('Earlier runs started and not finished: 1.'));
    assert.equal((await finishRun(d)).body.record.record.session.attempt, 2);
  });

  await test('contest run: record stored with the run, no email even as a user name', async () => {
    const eventId = await h.provision('rec');
    const d = h.device();
    await h.launch(d, eventId);
    await d.consent();
    const { username } = await d.me();
    const fin = await finishRun(d, { misses: 1 });
    const record = JSON.parse(psql(`SELECT record FROM result_records WHERE run_id = '${fin.run.runId}'`));
    assert.equal(record.session.mode, 'contest');
    assert.equal(record.session.durationSeconds, 600);
    assert.ok(!JSON.stringify(record).includes('@'));
    if (!username.includes('@')) assert.equal(record.player.displayName, username);
  });

  await test('sharing is noted as it was when the run was saved', async () => {
    const minor = await player('Minor', { adult: false });
    assert.deepEqual((await finishRun(minor)).body.record.record.sharing.employers, false);
  });

  await test('download contains the records; delete removes them', async () => {
    const d = await player('Leave');
    const { record } = (await finishRun(d)).body.record;
    const data = await (await d.fetch('/api/my-data/download')).json();
    assert.deepEqual(data.resultRecords, [record]);
    await d.json('DELETE', '/api/my-data', { confirm: true });
    assert.equal(stored(record.recordId), '');
  });

  await test('retention deletes old records', async () => {
    const d = await player('Old');
    const { record } = (await finishRun(d)).body.record;
    psql(`UPDATE result_records SET created_at = now() - interval '400 days' WHERE record_id = '${record.recordId}'`);
    const { purgeExpired } = await import('../server/privacy/retention.js');
    const { createRequire } = await import('node:module');
    const { Pool } = createRequire(new URL('../server/package.json', import.meta.url))('pg');
    const pool = new Pool({ host: 'localhost', port: 5435, user: 'psytest', password: 'psytest', database: 'psytest' });
    await purgeExpired(pool, 365);
    await pool.end();
    assert.equal(stored(record.recordId), '');
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
if (t.failed) console.error(h.log.split('\n').filter((l) => /fail|error|unavailable|timeout/i.test(l)).slice(-30).join('\n'));
t.finish();
