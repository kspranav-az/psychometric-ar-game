import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1470, height: 956 } });
// UNASSESSED state (skip all)
await page.goto('http://localhost:5173/?bypass=true', { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
// bypass starts playing; skip through puzzles via SKIP if present — instead use autosolve=false + skip buttons is complex.
// Simpler: check header on report reached via autosolve (graded) and header on results from skip-all:
await page.goto('http://localhost:5173/?autosolve=true', { waitUntil: 'networkidle' });
await page.waitForTimeout(42000);
await page.screenshot({ path: 'scratch/report_graded.png' });
await browser.close();
console.log('done');
