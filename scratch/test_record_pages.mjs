// Hosted record pages: /r/<token>, /verify/<recordId>, and every way a link stops working.
// Run: node scratch/test_record_pages.mjs   (containers: see run_all_tests.sh)
import assert from 'node:assert/strict';
import { startHarness, createRunner, psql, RUN } from './lib/harness.mjs';
import { finishRun } from './lib/player.mjs';
import { linkToken, readLinkToken } from '../server/records/links.js';

const t = createRunner();
const { test } = t;
const h = await startHarness({ port: 5636, stubPort: 5666, env: { PUBLIC_BASE_URL: 'http://localhost:5636', PRIVACY_CONTACT: 'Contact desk' } });
const get = async (url, lang = 'en') => {
  const res = await fetch(url.startsWith('http') ? url : `${h.base}${url}`, { headers: { 'accept-language': lang, connection: 'close' } });
  // Every page, also "withdrawn" and "not found": never cached, and nothing added on the way (Cloudflare).
  assert.equal(res.headers.get('cache-control'), 'no-store, no-transform');
  return { status: res.status, headers: res.headers, html: await res.text() };
};
const player = async (name, consent = { share: true }) => { const d = h.device(); await d.guest(`${name} ${RUN}`); await d.consent(consent); return d; };
const withRecord = async (name, consent, play) => {
  const d = await player(name, consent);
  const { record, link } = (await finishRun(d, play)).body.record;
  return { d, record, link, verify: `/verify/${record.recordId}` };
};
const text = (html) => html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

try {
  await test('unit: a token fits one record and one secret', () => {
    const token = linkToken('rr_a', 's1');
    assert.equal(readLinkToken(token, 's1'), 'rr_a');
    for (const bad of [token.replace('rr_a', 'rr_b'), `${token}x`, token.slice(0, -1), 'rr_a', '', '.', 'rr_a.']) assert.equal(readLinkToken(bad, 's1'), null, bad);
    assert.equal(readLinkToken(token, 's2'), null);
  });

  await test('the page shows the stored record, sections in the fixed order', async () => {
    const { record, link } = await withRecord('Page', { share: true }, { patternWrong: [1, 2], misses: 2, hints: 1 });
    const { status, headers, html } = await get(link);
    assert.equal(status, 200);
    const seen = text(html);
    const order = ['Result Record', `Page ${RUN}`, 'The task', record.task, 'What was counted', '13 of 15', 'In this session', 'Completed the matching task in 8 turns',
      'Conditions', 'Played with a mouse.', 'How to read this', 'What it does not show', record.howToRead.caution, 'The player agreed to show this record.', `/verify/${record.recordId}`, 'Contact desk'];
    let at = -1;
    for (const part of order) { const i = seen.indexOf(part, at + 1); assert.ok(i > at, `missing or out of order: ${part}`); at = i; }
    for (const f of record.facts) assert.ok(seen.includes(f.label), f.label);
    assert.match(headers.get('x-robots-tag'), /noindex/);
    assert.match(html, /<meta name="robots" content="noindex/);
    assert.equal(headers.get('set-cookie'), null);
    assert.equal(headers.get('referrer-policy'), 'no-referrer');
    assert.ok(!/<(img|link|iframe)\b|src=/i.test(html), 'nothing loaded from elsewhere');
    assert.match(html, /@media print/);
  });

  await test('a name cannot put markup on the page, an email name is never shown', async () => {
    const d = h.device();
    await d.guest(`<b onclick=x>&"${RUN}`);
    await d.consent({ share: true });
    const { html } = await get((await finishRun(d)).body.record.link);
    assert.ok(!html.includes('<b onclick'));
    const e = h.device();
    await e.guest(`person${RUN}@mail.test`);
    await e.consent({ share: true });
    const fin = await finishRun(e);
    assert.ok(!(await get(fin.body.record.link)).html.includes('@mail.test'));
  });

  await test('language of the run for the record, of the visitor for the rest', async () => {
    const { link, d } = await withRecord('Bhasha', { share: true }, { send: { language: 'hi' } });
    const { html } = await get(link, 'es');
    assert.match(html, /<html lang="hi">/);
    assert.ok(html.includes('परिणाम रिकॉर्ड'));
    await d.json('POST', '/api/my-data/sharing', { share: false, locale: 'hi' });
    assert.ok((await get(link, 'es')).html.includes('Registro retirado'));
    assert.ok((await get(link, 'fr')).html.includes('Record withdrawn'));
  });

  await test('the link given to the player is the signed address', async () => {
    const { link, record } = await withRecord('Link');
    assert.equal(link, `${h.base}/r/${linkToken(record.recordId, h.secret)}`);
  });

  await test('sharing off: withdrawn at once; on again: works again', async () => {
    const { d, link, verify, record } = await withRecord('Switch');
    assert.equal((await get(link)).status, 200);
    assert.ok(text((await get(verify)).html).includes('Valid'));
    await d.json('POST', '/api/my-data/sharing', { share: false, locale: 'en' });
    const off = await get(link);
    assert.equal(off.status, 410);
    assert.ok(off.html.includes('Record withdrawn'));
    for (const secret of [`Switch ${RUN}`, record.recordId, 'Pattern items']) assert.ok(!off.html.includes(secret), secret);
    assert.ok(text((await get(verify)).html).includes('Withdrawn'));
    assert.equal((await d.json('GET', '/api/my-data')).body.runs[0].record.link, null);
    await d.json('POST', '/api/my-data/sharing', { share: true, locale: 'en' });
    assert.equal((await get(link)).status, 200);
  });

  await test('after delete: withdrawn, and not found on verify', async () => {
    const { d, link, verify } = await withRecord('Gone');
    await d.json('DELETE', '/api/my-data', { confirm: true });
    const page = await get(link);
    assert.equal(page.status, 410);
    assert.ok(page.html.includes('Record withdrawn'));
    assert.equal((await get(verify)).status, 404);
  });

  await test('after the retention period: withdrawn even before the clean-up job runs', async () => {
    const { link, record, verify } = await withRecord('Old');
    psql(`UPDATE result_records SET created_at = now() - interval '366 days' WHERE record_id = '${record.recordId}'`);
    assert.equal((await get(link)).status, 410);
    assert.ok(text((await get(verify)).html).includes('Withdrawn'));
  });

  await test('no link for an adult who did not agree, for under 18 or an open age question', async () => {
    for (const [name, consent, verifyStatus] of [['No', { share: false }, 200], ['Teen', { adult: false, share: true }, 404], ['Open', { adult: null, share: true }, 404]]) {
      const { d, link, record, verify } = await withRecord(name, consent);
      assert.equal(link, null, name);
      assert.equal((await d.json('GET', '/api/my-data')).body.runs[0].record.link, null);
      // Even a correctly signed address shows nothing.
      assert.equal((await get(`/r/${linkToken(record.recordId, h.secret)}`)).status, 410, name);
      const v = await get(verify);
      assert.equal(v.status, verifyStatus, name);
      assert.ok(!v.html.includes('Valid'), name);
    }
  });

  await test('verify shows game, date and status only', async () => {
    const { verify } = await withRecord('Check');
    const { html, status } = await get(verify);
    assert.equal(status, 200);
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date());
    assert.equal(text(html.slice(html.indexOf('<body>'))).trim(), `Escape Theta Record check Game Escape Theta Date ${date} Status Valid`);
    const none = await get('/verify/rr_doesnotexist');
    assert.equal(none.status, 404);
    assert.equal(text(none.html.slice(none.html.indexOf('<body>'))).trim(), 'Escape Theta Record check Game Escape Theta Status Not found');
  });

  await test('altered and invented addresses: not found', async () => {
    const { link } = await withRecord('Alter');
    for (const bad of [link.slice(0, -2), `${link}a`, `${h.base}/r/rr_x.y`, `${h.base}/r/%00`]) {
      const { status, html } = await get(bad);
      assert.equal(status, 404, bad);
      assert.ok(html.includes('Record not found'));
    }
  });

  await test('opening the page again does not change the stored record', async () => {
    const { link, record } = await withRecord('Same');
    const first = (await get(link)).html.replace(/nonce="[^"]+"/g, '');
    assert.equal((await get(link)).html.replace(/nonce="[^"]+"/g, ''), first);
    assert.deepEqual(JSON.parse(psql(`SELECT record FROM result_records WHERE record_id = '${record.recordId}'`)), record);
  });

  await test('contest record is under My data with a link', async () => {
    const eventId = await h.provision('page');
    const d = h.device();
    await h.launch(d, eventId);
    await d.consent({ share: true });
    await finishRun(d);
    const run = (await d.json('GET', '/api/my-data')).body.runs[0];
    assert.equal(run.record.record.session.mode, 'contest');
    assert.equal((await get(run.record.link)).status, 200);
  });
} catch (err) {
  t.fatal(err);
} finally {
  await h.stop();
}
if (t.failed) console.error(h.log.split('\n').filter((l) => /fail|error|unavailable|timeout/i.test(l)).slice(-30).join('\n'));
t.finish();
