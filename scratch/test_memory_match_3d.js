import { chromium } from 'playwright';

(async () => {
  console.log('Launching browser...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Listen to console events
  page.on('console', msg => {
    console.log(`[BROWSER CONSOLE] ${msg.type()}: ${msg.text()}`);
  });

  page.on('pageerror', err => {
    console.log(`[BROWSER ERROR] ${err.toString()}`);
  });

  console.log('Navigating to http://localhost:5173/ ...');
  await page.goto('http://localhost:5173/');

  // Generate random username
  const username = `user_${Math.floor(Math.random() * 100000)}`;
  const password = 'mypassword';

  console.log('Switching to Register tab...');
  await page.locator('button:has-text("Register")').first().click();

  console.log('Filling registration details...');
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);

  console.log('Selecting Sandbox Mode...');
  const sandboxBtn = await page.getByRole('button', { name: /3D Sandbox Mode|Simulator/i });
  if (await sandboxBtn.count() > 0) {
    await sandboxBtn.click();
  }

  console.log('Clicking Create Access (Register)...');
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(2000);

  console.log('Filling login details...');
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);

  console.log('Clicking Access Mainframe (Login)...');
  await page.locator('button[type="submit"]').click();

  console.log('Waiting for game to load Phase 4...');
  await page.waitForSelector('text=Phase 4: Quantum Memory Match');

  console.log('Phase 4 loaded! We are in briefing mode.');
  await page.waitForTimeout(2000);

  console.log('Clicking INITIALIZE QUANTUM MATRIX button to start...');
  const initMatrixBtn = await page.getByRole('button', { name: /INITIALIZE QUANTUM MATRIX/i });
  await initMatrixBtn.click();
  await page.waitForTimeout(2000);

  // Let's get the cards from window.puzzleState
  const cards = await page.evaluate(() => window.puzzleState.p4Cards);
  console.log(`Extracted ${cards.length} cards.`);

  console.log('Waiting for memorization countdown to finish (10 seconds)...');
  await page.waitForTimeout(10000);

  // Helper function to dispatch click in A-Frame
  const clickCardInAFrame = async (id, isFaceUp) => {
    const selector = isFaceUp ? `#card-front-${id}` : `#card-back-${id}`;
    console.log(`Dispatching click on A-Frame element: ${selector}`);
    const clicked = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) {
        console.error(`A-Frame element not found: ${sel}`);
        return false;
      }
      const event = new MouseEvent('click', { bubbles: true });
      el.dispatchEvent(event);
      return true;
    }, selector);
    return clicked;
  };

  // Group cards by pairId
  const pairs = {};
  cards.forEach(card => {
    if (!pairs[card.pairId]) {
      pairs[card.pairId] = [];
    }
    pairs[card.pairId].push(card);
  });

  const pairKeys = Object.keys(pairs);
  console.log(`Found ${pairKeys.length} distinct pairs.`);

  // Let's match 3 pairs sequentially
  for (let step = 0; step < 3; step++) {
    const pairId = pairKeys[step];
    const [c1, c2] = pairs[pairId];
    console.log(`--- MATCHING STEP ${step + 1}: pairId=${pairId} ---`);
    
    // Click first card in pair
    await clickCardInAFrame(c1.id, false);
    await page.waitForTimeout(1000);

    // Click second card in pair
    await clickCardInAFrame(c2.id, false);
    await page.waitForTimeout(2000);

    // Get current state
    const matchesCount = await page.evaluate(() => window.puzzleState.p4PairsMatched);
    console.log(`Matched count after step ${step + 1}: ${matchesCount}`);
  }

  // Click a remaining card to verify it still works
  const remainingPairId = pairKeys[3];
  const c3 = pairs[remainingPairId][0];
  console.log(`Clicking card id=${c3.id} from 4th pair...`);
  await clickCardInAFrame(c3.id, false);
  await page.waitForTimeout(1000);

  const finalFlipped = await page.evaluate((id) => {
    const c = window.puzzleState.p4Cards.find(c => c.id === id);
    return {
      id: c.id,
      isFlipped: c.isFlipped,
      isMatched: c.isMatched,
      p4SelectedCards: window.puzzleState.p4SelectedCards
    };
  }, c3.id);
  console.log(`4th pair card state:`, finalFlipped);

  await browser.close();
})();
