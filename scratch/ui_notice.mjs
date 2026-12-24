// Browser check of the notice and My data screens (needs `npm run build` first).
// Run: node scratch/ui_notice.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startHarness, createRunner, RUN } from './lib/harness.mjs';

const shots = process.argv[2];
const t = createRunner();
const h = await startHarness({ port: 5632, stubPort: 5662 });
const browser = await chromium.launch();
try {
  for (const [label, viewport, lang] of [['desktop', { width: 1280, height: 800 }, 'en'], ['phone', { width: 375, height: 812 }, 'hi'], ['phone-gu', { width: 375, height: 812 }, 'gu'], ['phone-es', { width: 375, height: 812 }, 'es']]) {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (n) => (shots ? page.screenshot({ path: `${shots}/${label}-${n}.png`, fullPage: true }) : null);
    const noSideScroll = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'page scrolls sideways');
    await t.test(`${label}: notice, then My data, then delete`, async () => {
      // A guest session made the way the form does it; the UI continues from there.
      await page.goto(h.base);
      await page.evaluate(async (u) => fetch('/api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u }) }), `UI ${label} ${RUN}`);
      await page.reload();
      await shot('welcome');
      const s = await page.evaluate(async (l) => (await fetch(`/locales/${l}/translation.json`)).json(), lang);
      const en = await page.evaluate(async () => (await fetch('/locales/en/translation.json')).json());
      await page.getByRole('button', { name: en.mydata.title }).click();
      await page.getByRole('button', { name: en.mydata.answerAgain }).click();
      await page.locator('.paper-select').selectOption(lang);
      await page.getByRole('heading', { name: s.notice.title }).waitFor();
      const go = page.getByRole('button', { name: s.notice.continue, exact: true });
      assert.equal(await page.locator('input:checked').count(), 0, 'nothing is ticked in advance');
      assert.equal(await go.isDisabled(), true);
      assert.equal(await page.locator('input[name=share]').count(), 0, 'sharing is not offered before the age answer');
      await page.getByRole('radio', { name: s.notice.no, exact: true }).check();
      assert.equal(await page.locator('input[name=share]').count(), 0, 'sharing is not offered under 18');
      await page.getByRole('radio', { name: s.notice.yes, exact: true }).check();
      assert.equal(await page.locator('input[name=share]').isChecked(), false);
      await page.locator('input[name=recording]').check();
      await noSideScroll();
      await shot('notice');
      await go.click();
      await page.getByText(s.mydata.sharingOff).waitFor();
      await page.getByRole('button', { name: s.mydata.turnOn, exact: true }).click();
      await page.getByText(s.mydata.sharingOn).waitFor();
      await noSideScroll();
      await page.getByRole('button', { name: s.mydata.delete }).click();
      await shot('mydata');
      await page.getByRole('button', { name: s.mydata.confirmDelete }).click();
      await page.locator('.paper').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(async () => (await fetch('/auth/me')).status), 401);
      assert.deepEqual(errors, []);
    });
    await page.context().close();
  }
} catch (err) { t.fatal(err); } finally { await browser.close(); await h.stop(); }
t.finish();
