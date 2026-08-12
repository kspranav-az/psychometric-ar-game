import { chromium } from 'playwright';

async function check() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', err => {
    errors.push(err.stack || err.message);
  });

  const url = process.argv[2] || 'http://localhost:5173';
  console.log(`Checking ${url}...`);
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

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
