import playwright from 'playwright';

async function run() {
  const browser = await playwright.chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  page.on('console', msg => {
    console.log(`[BROWSER CONSOLE] ${msg.type().toUpperCase()}: ${msg.text()}`);
  });

  page.on('pageerror', err => {
    console.error(`[BROWSER EXCEPTION]: ${err.stack || err.message}`);
  });

  console.log("Navigating to local site...");
  await page.goto('http://localhost:5173/?autosolve=true');
  
  console.log("Waiting for Puzzle 3 Briefing Popup (approx. 9.5s)...");
  await page.waitForTimeout(9500);
  
  console.log("Dismissing briefing popup by clicking the start button...");
  await page.click('text="START THE RESCUE MISSION!"');
  
  console.log("Waiting 300ms for modal transition...");
  await page.waitForTimeout(300);

  console.log("Simulating click on Scientist 3D character in A-Frame...");
  await page.evaluate(() => {
    const el = document.querySelector('#npc-click-scientist');
    if (el) {
      el.click();
      console.log("Click event dispatched to #npc-click-scientist.");
    } else {
      console.error("#npc-click-scientist element not found!");
    }
  });

  console.log("Waiting 400ms for UI updates...");
  await page.waitForTimeout(400);
  
  console.log("Taking screenshot to verify character inspection...");
  await page.screenshot({ path: 'C:/Users/MRIGANK/.gemini/antigravity-ide/brain/9bff454a-418f-4e3f-97c9-600b803eca6f/puzzle3_inspected.png' });
  
  console.log("Screenshot saved.");
  await browser.close();
}

run().catch(err => {
  console.error("Playwright script failed:", err);
});
