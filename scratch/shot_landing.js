import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1470, height: 956 } });
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'scratch/landing_top.png' });
// check for overlaps: footer vs last card, header vs badge
const check = await page.evaluate(() => {
  const els = [...document.querySelectorAll('*')];
  const overlap = (a, b) => {
    const r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect();
    return !(r1.bottom < r2.top || r1.top > r2.bottom || r1.right < r2.left || r1.left > r2.right);
  };
  const footer = document.querySelector('.welcome-footer');
  const header = document.querySelector('.welcome-header');
  const bad = [];
  for (const el of els) {
    if (el === footer || el.contains(footer)) continue;
    if (footer.contains(el)) continue;
    if (el.children.length === 0 && overlap(footer, el) && el.getBoundingClientRect().height > 4) {
      bad.push(`footer overlaps: ${el.tagName}.${el.className} "${el.textContent.slice(0,30)}"`);
    }
  }
  return { scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight, bad: bad.slice(0, 5) };
});
console.log(JSON.stringify(check, null, 1));
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(600);
await page.screenshot({ path: 'scratch/landing_bottom.png' });
await browser.close();
console.log('done');
