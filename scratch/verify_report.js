// Verifies ResultsDashboard renders the complete report (3 scores) and the
// incomplete state (INCOMPLETE, no scores) from fixture props.
// Run: E2E_BASE_URL=http://localhost:5176 node scratch/verify_report.js
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173/';

async function verify() {
  console.log('🚀 Starting report fixture verification...');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);

  page.on('pageerror', err => console.error(`[BROWSER ERROR]: ${err.message}`));
  page.on('console', msg => { if (msg.type() === 'error') console.error(`[CONSOLE ERROR]: ${msg.text()}`); });

  await page.goto(new URL('/scratch/report-harness.html', BASE).href);
  await page.waitForSelector('h1:has-text("Cognitive Assessment Report")', { timeout: 20000 });
  // wait for i18n resources to load and both mounts to render
  await page.waitForFunction(() => document.body.innerText.includes('INCOMPLETE ASSESSMENT'), null, { timeout: 20000 });
  await page.waitForTimeout(1000);

  const result = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('#root-complete, #root-incomplete')].map(el => {
      const text = el.innerText;
      return {
        incomplete: text.includes('INCOMPLETE ASSESSMENT'),
        complete: text.includes('Assessment Complete'),
        pct: (text.match(/\d+%/g) || []).length,
        missingModules: text.includes('Missing scored systems:'),
        notScored: (text.match(/Engagement — not scored/g) || []).length
      };
    });
    return { completeBlock: blocks[0], incompleteBlock: blocks[1] };
  });
  console.log('📋 Fixture render:', JSON.stringify(result, null, 2));

  const { completeBlock, incompleteBlock } = result;
  if (!completeBlock.complete) throw new Error('Complete fixture did not render "Assessment Complete"');
  if (completeBlock.incomplete) throw new Error('Complete fixture wrongly shows INCOMPLETE');
  if (completeBlock.pct !== 3) throw new Error(`Complete fixture should show exactly 3 scores, got ${completeBlock.pct}`);
  if (completeBlock.notScored !== 2) throw new Error('Complete fixture missing engagement rows');

  if (!incompleteBlock.incomplete) throw new Error('Incomplete fixture did not render INCOMPLETE state');
  if (incompleteBlock.complete) throw new Error('Incomplete fixture wrongly shows "Assessment Complete"');
  if (incompleteBlock.pct !== 0) throw new Error(`Incomplete fixture must show no scores, got ${incompleteBlock.pct}`);
  if (!incompleteBlock.missingModules) throw new Error('Incomplete fixture missing missing-modules list');
  if (incompleteBlock.notScored !== 2) throw new Error('Incomplete fixture missing engagement rows');

  await browser.close();
  console.log('🎉 Report fixture verification PASSED (complete + incomplete render paths).');
}

verify().catch(err => {
  console.error('❌ Report verification failed:', err);
  process.exit(1);
});
