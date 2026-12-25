// The server on a database made by the first version of the game (36999c4),
// whose `assessments` table has two required columns that no longer exist in the code.
// Resets the test database. Run: node scratch/test_original_database.mjs
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN } from './lib/harness.mjs';
import { finishRun } from './lib/player.mjs';

psql(`SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;
  CREATE TABLE users (username VARCHAR(255) PRIMARY KEY, password VARCHAR(255) NOT NULL, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE assessments (id SERIAL PRIMARY KEY, username VARCHAR(255) NOT NULL, timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    total_time INTEGER NOT NULL, telemetry JSONB NOT NULL, psychometrics JSONB NOT NULL,
    top_career VARCHAR(255) NOT NULL, careers JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP);
  INSERT INTO assessments (username, total_time, telemetry, psychometrics, top_career, careers) VALUES ('Old', 1, '{}', '{}', 'kept', '[1]')`);

const t = createRunner();
const { test } = t;
const h = await startHarness({ port: 5640, stubPort: 5670 });
try {
  await test('practice run of a signed-in player is saved with its record', async () => {
    const d = h.device();
    await h.signIn(d, { sub: `old-${RUN}`, email: `old-${RUN}@mail.test`, name: `Pat K.S ${RUN}` });
    await d.consent({ adult: true, share: true });
    const fin = await finishRun(d, {});
    assert.equal(fin.status, 201);
    assert.ok(fin.body.record.record.recordId);
  });
  await test('practice run of a guest is saved', async () => {
    const d = h.device();
    await d.guest(`Guest ${RUN}`);
    await d.consent();
    assert.equal((await finishRun(d, {})).status, 201);
  });
  await test('contest run is saved', async () => {
    const d = h.device();
    await h.launch(d, await h.provision('old', 'Old Round'));
    await d.consent();
    assert.equal((await finishRun(d, {})).status, 201);
  });
  await test('old rows keep their values, also after a second start', async () => {
    await h.restart();
    assert.equal(psql(`SELECT top_career || careers::text FROM assessments WHERE username = 'Old'`), 'kept[1]');
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
t.finish();
