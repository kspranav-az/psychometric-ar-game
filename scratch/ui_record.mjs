// Browser check of the record: My data view, copy link, hosted page, PDF
// (needs `npm run build` first). Run: node scratch/ui_record.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startHarness, createRunner, RUN } from './lib/harness.mjs';
import { finishRun } from './lib/player.mjs';
import { TEXT } from '../server/records/text.js';

const shots = process.argv[2];
// The fullest record (every note and statement) must still print on one page.
const pages = (pdf) => pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length;
const t = createRunner();
const h = await startHarness({ port: 5637, stubPort: 5667, env: { PUBLIC_BASE_URL: 'http://localhost:5637', PRIVACY_CONTACT: 'contact desk' } });
const browser = await chromium.launch();
try {
  for (const [label, viewport, lang] of [['desktop', { width: 1280, height: 900 }, 'en'], ['phone-hi', { width: 375, height: 812 }, 'hi'], ['phone-gu', { width: 375, height: 812 }, 'gu'], ['phone-es', { width: 375, height: 812 }, 'es']]) {
    await t.test(`${label}: record in My data, link, hosted page, PDF`, async () => {
      const d = h.device();
      await d.guest(`Rec ${label} ${RUN}`);
      await d.consent({ share: true, locale: lang });
      await finishRun(d, { patternWrong: [3], misses: 3, hints: 2, timeouts: 1, missesPerTimeout: 2, seconds: 700, send: { language: lang, device: { input: 'touch', viewport: 'small' } } });
      const context = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
      await context.addCookies([...d.jar].map(([name, value]) => ({ name, value, url: h.base })));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'page scrolls sideways');
      const aligned = async () => assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.record td:last-child')].map((x) => Math.round(x.getBoundingClientRect().right))).size), 1, 'counts line up');
      const shot = (n) => (shots ? page.screenshot({ path: `${shots}/record-${label}-${n}.png`, fullPage: true }) : null);
      await page.goto(h.base);
      const s = await page.evaluate(async () => (await fetch('/locales/en/translation.json')).json());
      const text = TEXT[lang];
      await page.getByRole('button', { name: s.mydata.title }).click();
      await page.getByRole('button', { name: s.mydata.openRecord }).click();
      await page.getByRole('heading', { name: text.page.title }).waitFor();
      assert.ok((await page.locator('.record').innerText()).includes(text.caution));
      const mine = (await page.locator('.record').evaluate((e) => [...e.querySelectorAll('h1,h2,h3,p,li,th,td,dt,dd')].map((x) => x.innerText.replace(/\s+/g, ' ').trim())));
      await fits();
      await aligned();
      await shot('mine');
      await page.getByRole('button', { name: s.mydata.copyLink }).click();
      await page.getByText(s.mydata.linkCopied).waitFor();
      const link = await page.evaluate(() => navigator.clipboard.readText());
      const pdf = await page.pdf({ format: 'A4', ...(shots ? { path: `${shots}/record-${label}-mine.pdf` } : {}) });
      assert.ok(pdf.length > 5000);
      assert.equal(pages(pdf), 1);
      await page.goto(link);
      await page.getByRole('heading', { name: text.page.title, level: 1 }).waitFor();
      await fits();
      await aligned();
      // The employer copy is the same document as the player's.
      const hosted = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      for (const line of mine) assert.ok(hosted.includes(line), `hosted page lacks: ${line}`);
      await shot('hosted');
      await page.evaluate(() => { window.printed = 0; window.print = () => { window.printed += 1; }; });
      await page.getByRole('button', { name: text.page.print }).click();
      assert.equal(await page.evaluate(() => window.printed), 1);
      assert.equal(pages(await page.pdf({ format: 'A4', ...(shots ? { path: `${shots}/record-${label}-hosted.pdf` } : {}) })), 1);
      await page.locator('footer a').click();
      await page.getByRole('heading', { level: 1 }).waitFor();
      await shot('verify');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
} catch (err) { t.fatal(err); } finally { await browser.close(); await h.stop(); }
t.finish();
