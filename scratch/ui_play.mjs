// Plays all five puzzles in a real browser: desktop with a mouse, phone with
// touch (needs `npm run build` first; takes about four minutes).
// Run: node scratch/ui_play.mjs [screenshot folder] [desktop|phone]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startHarness, createRunner, psql, RUN } from './lib/harness.mjs';
import { PATTERN_KEY } from '../server/scoring/plan.js';
import { finalSlot } from '../server/scoring/score.js';

const [, , shots, only] = process.argv;
const t = createRunner();
const h = await startHarness(only === 'phone' ? { port: 5639, stubPort: 5669 } : { port: 5634, stubPort: 5664 });
const browser = await chromium.launch();

// The path puzzle's layout comes from Math.random, which the page has fixed at
// 0.5 for this test (same generator as generateP1Layout in src/App.jsx).
function pathLayout() {
  let seed = Math.floor(0.5 * 2147483647);
  const rand = () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const spawn = { x: -1.2 + rand() * 0.4, y: 1.9 + rand() * 0.3 };
  return { spawn, target: { x: 0.8 + rand() * 0.4, y: 0.6 + rand() * 0.6 } };
}

async function play(label, contextOptions, { timeout }) {
  const touch = contextOptions.hasTouch === true;
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await page.addInitScript(() => { Math.random = () => 0.5; });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => (shots ? page.screenshot({ path: `${shots}/play-${label}-${n}.png` }) : null);
  const press = (locator) => (touch ? locator.tap() : locator.click());
  const button = (name) => page.getByRole('button', { name });
  // Nothing may be cut off at the side, also inside areas that hide what does not fit.
  const noSideScroll = async (where) => assert.deepEqual(await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('.hud-main, .hud-workspace, .hud-controls')]
      .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className || e.tagName} ${e.scrollWidth}/${e.clientWidth}`)), [], `${where}: cut off at the side`);

  let plan;
  page.on('response', async (r) => { if (r.url().endsWith('/api/runs/start')) plan = (await r.json()).plan; });
  await page.goto(h.base);
  const s = await page.evaluate(async () => (await fetch('/locales/en/translation.json')).json());
  await page.locator('input[type=text]').first().fill(`Play ${label} ${RUN}`);
  await press(page.locator('button[type=submit]').first());
  await press(page.getByRole('radio', { name: 'Yes', exact: true }));
  await page.locator('input[name=recording]').check();
  await press(button(s.notice.continue));

  // Patterns: items 2 and 5 answered wrongly.
  await press(button(s.hud.controls.phase2.startButton));
  for (let i = 0; i < 15; i += 1) {
    await page.getByText(`PATTERN ${i + 1} OF 15`, { exact: true }).waitFor();
    const right = plan.patterns[i].options.indexOf(PATTERN_KEY[plan.patterns[i].id]);
    if (i === 0) { await noSideScroll('patterns'); await shot('patterns'); }
    await press(page.locator('.hud-options button').nth([1, 4].includes(i) ? (right + 1) % 4 : right));
  }
  await press(button(s.hud.controls.phase2.completeButton));

  // Cards: read the shapes while they are shown, then turn the pairs.
  await press(button(s.hud.controls.phase4.startButton));
  const cards = page.locator('.p4-card-wrapper');
  if (timeout) {
    // Let the clock run out once: the retry must work and keep counting turns.
    const retry = button(s.hud.controls.phase4.retryButton);
    await retry.waitFor({ timeout: 90000 });
    await press(retry);
  }
  await page.waitForTimeout(500);
  const shapes = await cards.evaluateAll((els) => els.map((e) => e.innerText.split('\n').map((x) => x.trim()).filter((x) => /^(SPHERE|CONE|CYLINDER|BOX|TORUS|OCTAHEDRON)$/.test(x))[0]));
  assert.equal(shapes.filter(Boolean).length, 12, `cards read: ${shapes}`);
  await noSideScroll('cards');
  await shot('cards');
  await page.waitForTimeout(10500);
  const turn = async (a, b) => { await press(cards.nth(a)); await page.waitForTimeout(150); await press(cards.nth(b)); await page.waitForTimeout(150); };
  await turn(0, shapes.findIndex((x) => x !== shapes[0])); // one turn without a pair
  await page.waitForTimeout(1300);
  for (const shape of new Set(shapes)) await turn(shapes.indexOf(shape), shapes.lastIndexOf(shape));
  await press(button(s.hud.controls.phase4.completeButton));

  // Story.
  await press(button(s.hud.controls.phase3.startButton));
  await shot('story');
  await noSideScroll('story');
  for (let i = 0; i < 3; i += 1) {
    await press(button(s.game.p3.button.talk).first());
    await press(page.locator('.scene-survivors button').filter({ hasText: /^> / }).first());
  }
  await press(button(s.hud.controls.phase3.startRescueButton));
  await press(button(s.hud.controls.phase3.saveEngineer));

  // Path: one portal on the start, the other on the target, moved by dragging.
  const canvas = page.locator('canvas');
  await canvas.waitFor();
  await press(button(s.hud.controls.phase1.addPortal));
  // The board must stand still, or a drag would miss its target.
  await page.waitForTimeout(500);
  const places = [];
  // Selecting a tool or pointing at a button must not resize the board either.
  if (!touch) { places.push(JSON.stringify(await canvas.boundingBox())); await button(s.hud.controls.phase1.addLever).hover(); await page.waitForTimeout(400); }
  for (let i = 0; i < 10; i += 1) { places.push(JSON.stringify(await canvas.boundingBox())); await page.waitForTimeout(60); }
  assert.equal(new Set(places).size, 1, `board moves: ${places.slice(0, 4)}`);
  await canvas.scrollIntoViewIfNeeded();
  await noSideScroll('path');
  const box = await canvas.boundingBox();
  const at = ({ x, y }) => ({ x: box.x + (((x + 1.5) / 3) * 840 + 20) * (box.width / 880), y: box.y + (540 - (y / 2.5) * 520) * (box.height / 560) });
  const cdp = await context.newCDPSession(page);
  const drag = async (from, to) => {
    const a = at(from); const b = at(to);
    const steps = Array.from({ length: 13 }, (_, i) => ({ x: a.x + (b.x - a.x) * (i / 12), y: a.y + (b.y - a.y) * (i / 12) }));
    if (!touch) {
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      for (const p of steps) { await page.mouse.move(p.x, p.y); await page.waitForTimeout(20); }
      await page.mouse.up();
      return;
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    for (const p of steps) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); await page.waitForTimeout(20); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await noSideScroll('path, tool selected');
  if (!touch) {
    const area = await page.locator('.hud-workspace').boundingBox();
    assert.ok(box.y >= area.y && box.y + box.height <= area.y + area.height, 'the whole board is visible');
  }
  const { spawn, target } = pathLayout();
  await drag({ x: -0.35, y: 1.25 }, spawn);
  await drag({ x: 0.35, y: 1.25 }, target);
  await shot('path');
  await press(button(s.hud.controls.phase1.launchButton));

  // Tracking: the last trial is answered wrongly, which used to lead to a trial 11.
  for (let i = 0; i < 10; i += 1) {
    await press(button(s.hud.controls.phase5.startButton));
    await page.getByText(s.hud.controls.phase5.chooseCup).waitFor({ timeout: 15000 });
    const slot = (finalSlot(plan.tracking[i]) + (i === 9 ? 1 : 0)) % 6;
    await press(page.locator('.scene-cup').filter({ hasText: new RegExp(`${slot + 1}$`) }));
    await page.getByText(`Selected: CUP ${slot + 1}`, { exact: true }).waitFor();
    if (i === 0) { await noSideScroll('cups'); await shot('cups'); }
    await press(button(s.hud.controls.phase5.confirmButton));
    if (i < 9) await press(button(/NEXT TRIAL/));
  }
  await press(button(s.hud.controls.phase5.finishButton));
  await page.getByRole('heading', { name: s.results.header.title }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.locator('.record').waitFor();
  const shown = await page.locator('.record').innerText();
  for (const part of ['13 of 15', '6 of 6', '9 of 10', 'Completed the matching task in 7 turns', 'not a validated assessment']) assert.ok(shown.includes(part), `record shows: ${part}`);
  const screen = await page.locator('body').innerText();
  for (const part of [s.mydata.linkOff, s.results.sync.cloud]) assert.ok(screen.includes(part), `screen shows: ${part}`);
  assert.ok(!screen.includes('%'), 'no percentages');
  await shot('results');
  await noSideScroll('results');

  const result = JSON.parse(psql(`SELECT psychometrics FROM assessments WHERE username = 'Play ${label} ${RUN}'`));
  assert.equal(result.problem, undefined);
  assert.equal(result.completed, true);
  assert.equal(result.counts.patternCorrect, 13);
  assert.equal(result.counts.matchingTurns, 7);
  assert.equal(result.counts.matchingTimeouts, timeout ? 1 : 0);
  assert.equal(result.counts.trackingCorrect, 9);
  const device = JSON.parse(psql(`SELECT telemetry->'device' FROM assessments WHERE username = 'Play ${label} ${RUN}'`));
  assert.equal(device.input, touch ? 'touch' : 'mouse');
  assert.deepEqual(errors, []);
  await context.close();
}

const runs = {
  desktop: () => play('desktop', { viewport: { width: 1366, height: 820 } }, { timeout: true }),
  phone: () => play('phone', { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, { timeout: false }),
};
for (const [name, run] of Object.entries(runs)) if (!only || only === name) await t.test(`${name}: all five puzzles, counted by the server`, run);
await browser.close();
await h.stop();
t.finish();
