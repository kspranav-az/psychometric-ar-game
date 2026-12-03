import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1470, height: 956 } });
await page.goto('http://localhost:5173/?autosolve=true', { waitUntil: 'networkidle' });
await page.waitForTimeout(45000);
await page.screenshot({ path: 'scratch/report_check.png' });
await browser.close();
console.log('done');
