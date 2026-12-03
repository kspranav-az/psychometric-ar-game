import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1470, height: 956 } });
await page.goto('http://localhost:5173/?autosolve=true', { waitUntil: 'networkidle' });
await page.waitForTimeout(42000);
const result = await page.evaluate(() => {
  const spans = [...document.querySelectorAll('span')];
  const grade = spans.find(s => s.textContent.trim() === 'C-CLASS');
  if (!grade) return 'grade span not found';
  grade.textContent = 'UNASSESSED';
  grade.style.fontSize = '1.9rem';
  grade.style.whiteSpace = 'nowrap';
  const card = grade.closest('div');
  const gr = grade.getBoundingClientRect(), cr = card.getBoundingClientRect();
  return { gradeW: Math.round(gr.width), cardW: Math.round(cr.width), fits: gr.width <= cr.width - 8, cardH: Math.round(cr.height) };
});
console.log(JSON.stringify(result));
await page.screenshot({ path: 'scratch/report_unassessed.png', clip: { x: 260, y: 180, width: 700, height: 300 } });
await browser.close();
