import { chromium } from 'playwright';

async function check() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.stack || err.message));

  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  // Open language dropdown
  await page.click('button[aria-label="Change language"]');
  await page.waitForTimeout(200);

  // Click Hindi
  await page.click('button:has-text("हिन्दी")');
  await page.waitForTimeout(1000);

  // Verify title changed
  const title = await page.locator('.welcome-hero').textContent();
  console.log('Title after switching to Hindi:', title.trim());

  // Check current language in HTML or by re-opening dropdown
  await page.click('button[aria-label="भाषा बदलें"]');
  await page.waitForTimeout(200);

  // Switch to Spanish
  await page.click('button:has-text("Español")');
  await page.waitForTimeout(1000);

  const titleEs = await page.locator('.welcome-hero').textContent();
  console.log('Title after switching to Spanish:', titleEs.trim());

  if (errors.length === 0) {
    console.log('No console errors.');
  } else {
    console.log('Console errors:');
    errors.forEach(e => console.log(e));
  }

  await browser.close();
}

check().catch(err => {
  console.error(err);
  process.exit(1);
});
