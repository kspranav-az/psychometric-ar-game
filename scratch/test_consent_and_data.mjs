// Consent, age, My data, retention and handles (RESULT_RECORD_STANDARD.md §4–6, §11).
// Run: node scratch/test_consent_and_data.mjs   (containers: see run_all_tests.sh)
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN, sleep } from './lib/harness.mjs';
import { retentionDays } from '../server/privacy/retention.js';
import { consentState, platformSignal } from '../server/privacy/consent.js';
import { finishRun } from './lib/player.mjs';

const t = createRunner();
const { test } = t;
const h = await startHarness({ port: 5631, stubPort: 5661, env: { PRIVACY_CONTACT: 'privacy@example.test', PRIVACY_POLICY_URL: 'https://example.test/privacy' } });

try {
  await test('retention setting: default 365, unusable values never shorten it', () => {
    assert.deepEqual([undefined, '', 'abc', '0', '-3', '1.5', '90'].map(retentionDays), [365, 365, 365, 365, 365, 365, 90]);
  });

  await test('platform signal: minor always wins, sharing only ever gets stricter', () => {
    const yes = { source: 'game', notice_version: '2026-12-draft', recording: true, share_employers: true, age_band: 'adult' };
    const p = (age_band, share_employers) => ({ source: 'platform', notice_version: '2026-12-draft', recording: false, age_band, share_employers });
    assert.equal(consentState([yes]).shareEmployers, true);
    assert.equal(consentState([yes, p('adult', true)]).shareEmployers, true);
    assert.equal(consentState([yes, p('unknown', false)]).shareEmployers, false);
    assert.equal(consentState([yes, p('minor', false)]).ageBand, 'minor');
    assert.equal(consentState([p('minor', false), yes]).ageBand, 'minor', 'a later answer in the game does not undo it');
    assert.equal(consentState([p('minor', false), yes]).shareEmployers, false);
    assert.equal(consentState([p('adult', true)]).needed, true, 'a platform cannot consent for the player');
    assert.equal(platformSignal({ sub: 'x' }), null);
    assert.deepEqual(platformSignal({ is_minor: true, share_employers: true }), { ageBand: 'minor', shareEmployers: false });
  });

  await test('status gives the notice screen its version, contact, policy link and retention', async () => {
    const { body } = await h.device().json('GET', '/api/status');
    assert.deepEqual(body.notice, { version: '2026-12-draft', retentionDays: 365, privacyPolicyUrl: 'https://example.test/privacy', contact: 'privacy@example.test' });
  });

  await test('nothing is saved before the notice is accepted', async () => {
    const d = h.device();
    await d.guest(`Early ${RUN}`);
    assert.equal((await d.json('GET', '/api/consent')).body.consent.needed, true);
    const save = await finishRun(d);
    assert.equal(save.status, 403);
    assert.equal(save.body.code, 'consent_required');
    assert.equal((await d.consent({ recording: false })).status, 400);
    assert.equal((await d.consent({ version: 'old' })).status, 409);
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username = 'Early ${RUN}'`), '0');
  });

  await test('play works without the optional box; the row holds every field', async () => {
    const d = h.device();
    await d.guest(`Plain ${RUN}`);
    const { body } = await d.consent({ share: false, locale: 'gu' });
    assert.equal(body.consent.needed, false);
    assert.equal(body.consent.shareEmployers, false);
    assert.equal((await finishRun(d)).status, 201);
    const mine = (await d.json('GET', '/api/my-data')).body;
    const { recorded_at: at, ...row } = mine.consentHistory[0];
    assert.deepEqual(row, { notice_version: '2026-12-draft', recording: true, share_employers: false, age_band: 'adult', locale: 'gu', source: 'game' });
    assert.ok(Math.abs(Date.now() - new Date(at)) < 60000);
    assert.equal(mine.runs.length, 1);
  });

  await test('under 18 or no answer: sharing is stored as false and cannot be turned on', async () => {
    for (const [adult, band] of [[false, 'minor'], [null, 'unknown'], ['yes', 'unknown']]) {
      const d = h.device();
      await d.guest(`Young ${band} ${RUN}`);
      const { body } = await d.consent({ adult, share: true });
      assert.equal(body.consent.ageBand, band);
      assert.equal(body.consent.shareEmployers, false);
      assert.equal(body.consent.shareAvailable, false);
      assert.equal((await d.json('POST', '/api/my-data/sharing', { share: true })).status, 409);
    }
    assert.equal(psql("SELECT count(*) FROM player_consents WHERE share_employers AND age_band <> 'adult'"), '0');
  });

  await test('changing sharing adds rows and keeps the old ones', async () => {
    const d = h.device();
    await d.guest(`Changer ${RUN}`);
    await d.consent({ share: true });
    assert.equal((await d.json('POST', '/api/my-data/sharing', { share: false })).body.consent.shareEmployers, false);
    assert.equal((await d.json('POST', '/api/my-data/sharing', { share: true })).body.consent.shareEmployers, true);
    const { body } = await d.json('GET', '/api/my-data');
    assert.deepEqual(body.consentHistory.map((c) => c.share_employers), [true, false, true]);
  });

  await test('guest: same name on the same device keeps the consent; another name or device does not', async () => {
    const d = h.device();
    await d.guest(`Twin ${RUN}`);
    await d.consent();
    await finishRun(d);
    await d.fetch('/auth/logout');
    await d.guest(`twin ${RUN} `);
    assert.equal((await d.json('GET', '/api/consent')).body.consent.needed, false);
    assert.equal((await d.json('GET', '/api/my-data')).body.runs.length, 1);
    await d.guest(`Sibling ${RUN}`);
    assert.equal((await d.json('GET', '/api/consent')).body.consent.needed, true);
    const other = h.device();
    await other.guest(`Twin ${RUN}`);
    assert.equal((await other.json('GET', '/api/consent')).body.consent.needed, true);
    assert.equal((await other.json('GET', '/api/my-data')).body.runs.length, 0, 'the same typed name shows nobody else\'s runs');
  });

  await test('a platform "minor" signal in the launch token overrides the player\'s answer', async () => {
    const eventId = await h.provision('minor');
    const d = h.device();
    await h.launch(d, eventId, { is_minor: true });
    const { body } = await d.consent({ adult: true, share: true });
    assert.equal(body.consent.ageBand, 'minor');
    assert.equal(body.consent.shareEmployers, false);
    assert.equal(body.consent.shareAvailable, false);
  });

  await test('guest: download holds the full data, delete removes it all', async () => {
    const d = h.device();
    const name = `Leaver ${RUN}`;
    await d.guest(name);
    await d.consent();
    await finishRun(d);
    const res = await d.fetch('/api/my-data/download');
    assert.match(res.headers.get('content-disposition'), /attachment; filename=".*\.json"/);
    const file = await res.json();
    assert.equal(file.practiceRuns.length, 1);
    assert.ok(file.practiceRuns[0].telemetry);
    assert.equal(file.consentHistory.length, 1);
    assert.equal((await d.json('DELETE', '/api/my-data', {})).status, 400, 'needs a confirmation');
    const owner = psql(`SELECT player_id FROM assessments WHERE username = '${name}'`);
    assert.match(owner, /^g:/);
    assert.equal((await d.json('DELETE', '/api/my-data', { confirm: true })).status, 200);
    assert.equal(await d.me(), null, 'session ended');
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username = '${name}'`), '0');
    assert.equal(psql(`SELECT count(*) FROM player_consents WHERE player_id = '${owner}'`), '0');
    await d.guest(name);
    assert.equal((await d.json('GET', '/api/consent')).body.consent.needed, true);
  });

  let standings;
  await test('standings show handles only and mark the caller\'s own row', async () => {
    const eventId = await h.provision('board');
    const d = h.device();
    await h.launch(d, eventId, { name: 'someone@example.test', email: `someone-${RUN}@example.test` });
    await d.consent();
    assert.equal((await finishRun(d)).status, 201);
    const raw = await (await fetch(`${h.base}/api/events/${eventId}/leaderboard`)).text();
    assert.ok(!raw.includes('@') && !raw.includes('someone') && !raw.includes('username'), raw);
    standings = { eventId, d };
    const [row] = JSON.parse(raw).standings;
    assert.match(row.handle, /^[A-Z][a-z]+-\d{5}$/);
    assert.equal(row.you, undefined);
    const own = (await d.json('GET', `/api/events/${eventId}/leaderboard`)).body.standings[0];
    assert.equal(own.you, true);
    assert.equal((await d.json('GET', '/api/my-data')).body.player.handle, row.handle);
  });

  await test('account: delete removes the account and strips the contest row, others untouched', async () => {
    const { d, eventId } = standings;
    const before = psql('SELECT count(*) FROM player_consents');
    assert.equal((await d.json('DELETE', '/api/my-data', { confirm: true })).status, 200);
    assert.equal(psql(`SELECT count(*) FROM users WHERE email = 'someone-${RUN}@example.test'`), '0');
    const row = psql(`SELECT username || '|' || COALESCE(player_id, '-') || '|' || score_profile::text FROM event_runs WHERE event_id = '${eventId}'`);
    assert.match(row, /^deleted-/);
    assert.ok(!row.includes('telemetry') && !row.includes('facets') && !row.includes('someone'), row);
    assert.equal(Number(before) - Number(psql('SELECT count(*) FROM player_consents')), 1);
  });

  await test('My data and consent need a session', async () => {
    const d = h.device();
    for (const [m, p] of [['GET', '/api/consent'], ['GET', '/api/my-data'], ['GET', '/api/my-data/download'], ['DELETE', '/api/my-data']]) {
      assert.equal((await d.json(m, p)).status, 401, `${m} ${p}`);
    }
  });

  await test('retention: old runs, reports and consents go at boot; recent ones stay', async () => {
    const eventId = await h.provision('old');
    psql(`INSERT INTO assessments (username, total_time, telemetry, psychometrics, created_at, player_id) VALUES
      ('old-${RUN}', 1, '{}', '{}', now() - interval '366 days', 'g:old-${RUN}'), ('new-${RUN}', 1, '{}', '{}', now() - interval '364 days', 'g:new-${RUN}')`);
    psql(`INSERT INTO practice_reports (assessment_id, username, launch_id, body, status) SELECT id, username, 'old-${RUN}', '{}', 'FAILED' FROM assessments WHERE username = 'old-${RUN}'`);
    psql(`INSERT INTO event_runs (event_id, username, launch_id, started_at, finished_at) VALUES ('${eventId}', 'old-${RUN}', 'old-${RUN}', now() - interval '400 days', now() - interval '400 days')`);
    psql(`INSERT INTO pending_reports (event_run_id, body, next_attempt_at) SELECT id, '{}', now() + interval '1 day' FROM event_runs WHERE launch_id = 'old-${RUN}'`);
    psql(`INSERT INTO player_consents (player_id, notice_version, recording, age_band, locale, source, recorded_at) VALUES
      ('g:old-${RUN}', 'v', true, 'adult', 'en', 'game', now() - interval '366 days'), ('g:new-${RUN}', 'v', true, 'adult', 'en', 'game', now() - interval '366 days')`);
    const recent = psql("SELECT count(*) FROM assessments WHERE created_at > now() - interval '1 day'");
    await h.restart();
    await sleep(500);
    assert.equal(psql(`SELECT count(*) FROM assessments WHERE username IN ('old-${RUN}', 'new-${RUN}')`), '1');
    assert.equal(psql(`SELECT count(*) FROM event_runs WHERE launch_id = 'old-${RUN}'`), '0');
    assert.equal(psql(`SELECT count(*) FROM practice_reports WHERE launch_id = 'old-${RUN}'`), '0');
    assert.equal(psql(`SELECT player_id FROM player_consents WHERE player_id LIKE 'g:%-${RUN}'`), `g:new-${RUN}`, 'kept while the player still has a run');
    assert.equal(psql("SELECT count(*) FROM assessments WHERE created_at > now() - interval '1 day'"), recent);
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
if (t.failed) console.error(h.log.split('\n').filter((l) => /fail|error|unavailable|timeout/i.test(l)).slice(-30).join('\n'));
t.finish();
