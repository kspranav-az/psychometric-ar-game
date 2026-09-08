import { chromium } from 'playwright';

async function check() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  for (let i = 0; i < 8; i++) {
    const metrics = await page.evaluate(() => {
      const de = document.documentElement;
      // find the deepest element whose bottom exceeds viewport height significantly
      const vh = window.innerHeight;
      const all = document.querySelectorAll('*');
      let culprit = null;
      let maxBottom = 0;
      all.forEach(el => {
        const r = el.getBoundingClientRect();
        const bottom = r.bottom;
        if (bottom > maxBottom) {
          maxBottom = bottom;
          culprit = el;
        }
      });
      return {
        scrollHeight: de.scrollHeight,
        bodyScrollHeight: document.body.scrollHeight,
        innerHeight: vh,
        maxBottom: Math.round(maxBottom),
        culprit: culprit
          ? `${culprit.tagName}.${(culprit.className && culprit.className.baseVal !== undefined ? '' : culprit.className) || ''} id=${culprit.id} rectBottom=${Math.round(culprit.getBoundingClientRect().bottom)}`
          : 'none'
      };
    });
    console.log(`t=${i * 3}s`, JSON.stringify(metrics));
    await page.waitForTimeout(3000);
  }

  await browser.close();
}

check().catch(e => { console.error(e); process.exit(1); });
