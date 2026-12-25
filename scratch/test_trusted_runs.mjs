// Runs through the API: server plans, one submission per run, no browser scores.
// Run: node scratch/test_trusted_runs.mjs   (containers: see run_all_tests.sh)
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN } from './lib/harness.mjs';
import { finishRun, buildLog } from './lib/player.mjs';

const t = createRunner();
const { test } = t;
const h = await startHarness({ port: 5633, stubPort: 5663 });
const player = async (name) => { const d = h.device(); await d.guest(`${name} ${RUN}`); await d.consent(); return d; };

try {
  await test('a run needs a session and consent', async () => {
    const d = h.device();
    assert.equal((await d.json('POST', '/api/runs/start')).status, 401);
    await d.guest(`Nobody ${RUN}`);
    assert.equal((await d.json('POST', '/api/runs/start')).body.code, 'consent_required');
  });

  await test('perfect scores with an empty log are rejected and nothing is stored', async () => {
    const d = await player('Cheat');
    const { body: run } = await d.json('POST', '/api/runs/start');
    const res = await d.json('POST', '/api/assessments', {
      username: `Cheat ${RUN}`, runId: run.runId, log: [], totalTime: 300,
      psychometrics: { complete: true, patternTask: 1, matchingTask: 1, trackingTask: 1 },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'invalid_log');
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username = 'Cheat ${RUN}'`), '0');
  });

  await test('browser scores beside a real log are ignored', async () => {
    const d = await player('Claims');
    const { status, body } = await finishRun(d, {
      patternWrong: [1, 2, 3], send: { totalTime: 1, synthetic: true, psychometrics: { complete: true, patternTask: 1 }, score: 100 }, seconds: 700,
    });
    assert.equal(status, 201);
    assert.equal(body.result.patternTask, 0.8);
    assert.equal(body.result.durationSeconds, 700);
    const stored = psql(`SELECT total_time || telemetry::text || psychometrics::text FROM assessments WHERE username = 'Claims ${RUN}'`);
    assert.match(stored, /^700/);
    assert.ok(!stored.includes('synthetic'));
  });

  await test('an instant perfect log is stored without results', async () => {
    const d = await player('Instant');
    const { status, body } = await finishRun(d, { seconds: 2 });
    assert.equal(status, 201);
    assert.equal(body.result.verified, false);
    assert.equal(body.result.score, 0);
    assert.equal(body.result.completed, false);
  });

  await test('one submission per run; a repeat gets the stored result', async () => {
    const d = await player('Twice');
    const first = await finishRun(d, { trackingWrong: [1] });
    first.payload.log = buildLog(first.run.plan);
    const second = await first.again();
    assert.equal(second.status, 200);
    assert.equal(second.body.alreadyFinished, true);
    assert.equal(second.body.id, first.body.id);
    assert.equal(second.body.result.trackingTask, 0.9);
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username = 'Twice ${RUN}'`), '1');
  });

  await test("another player's run, an invented run and a run without an id are refused", async () => {
    const owner = await player('Owner');
    const other = await player('Other');
    const { body: run } = await owner.json('POST', '/api/runs/start');
    for (const runId of [run.runId, 'run_invented', undefined, { $ne: 1 }]) {
      const res = await other.json('POST', '/api/assessments', { username: `Other ${RUN}`, runId, log: buildLog(run.plan) });
      assert.equal(res.status, 409, JSON.stringify(runId));
    }
  });

  await test('attempt number counts every run the player started', async () => {
    const d = await player('Again');
    await d.json('POST', '/api/runs/start'); // started, never finished
    assert.equal((await finishRun(d)).body.result.attempt, 2);
    assert.equal((await finishRun(d)).body.result.attempt, 3);
  });

  await test('contest: score is the mean of the tasks; a practice run cannot be used for it', async () => {
    const eventId = await h.provision('trust');
    const d = h.device();
    await h.launch(d, eventId);
    await d.consent();
    const practice = await player('Practice');
    const { body: run } = await practice.json('POST', '/api/runs/start');
    const { username } = await d.me();
    assert.equal((await d.json('POST', '/api/assessments', { username, runId: run.runId, log: buildLog(run.plan) })).status, 409);
    const fin = await finishRun(d, { patternWrong: [1, 2, 3], misses: 6, trackingWrong: [1, 2, 3] });
    assert.equal(fin.status, 201);
    assert.equal(h.received.zeckathon.at(-1).score, 67);
    assert.equal(h.received.zeckathon.at(-1).maxScore, 100);
    assert.equal((await d.json('POST', '/api/runs/start')).body.code, 'run_finished');
  });

  await test('contest: an impossible log scores 0, is not completed and is not in the standings', async () => {
    const eventId = await h.provision('fake');
    const d = h.device();
    await h.launch(d, eventId);
    await d.consent();
    const fin = await finishRun(d, { seconds: 1 });
    assert.equal(fin.body.completed, false);
    assert.equal(h.received.zeckathon.at(-1).score, 0);
    assert.equal(h.received.zeckathon.at(-1).completed, false);
    assert.equal((await d.json('GET', `/api/events/${eventId}/leaderboard`)).body.standings.length, 0);
  });

  await test('delete also removes started runs', async () => {
    const d = await player('Gone');
    await finishRun(d);
    const owner = psql(`SELECT player_id FROM assessments WHERE username = 'Gone ${RUN}'`);
    assert.equal(psql(`SELECT count(*) FROM game_runs WHERE player_id = '${owner}'`), '1');
    await d.json('DELETE', '/api/my-data', { confirm: true });
    assert.equal(psql(`SELECT count(*) FROM game_runs WHERE player_id = '${owner}'`), '0');
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
if (t.failed) console.error(h.log.split('\n').filter((l) => /fail|error|unavailable|timeout/i.test(l)).slice(-30).join('\n'));
t.finish();
