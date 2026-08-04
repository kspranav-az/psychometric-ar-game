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

  // Find a MISMATCHING pair
  let card1 = cards[0];
  let card2 = cards.find(c => c.pairId !== card1.pairId);

  console.log(`Mismatching pair selected: id=${card1.id} (pairId=${card1.pairId}) and id=${card2.id} (pairId=${card2.pairId})`);

  console.log('Waiting for memorization countdown to finish...');
  await page.waitForTimeout(10000);

  // Find indices in sorted grid
  const sortedCards = [...cards].sort((a, b) => a.gridIndex - b.gridIndex);
  const clickIndex1 = sortedCards.findIndex(c => c.id === card1.id);
  const clickIndex2 = sortedCards.findIndex(c => c.id === card2.id);

  // Get the card elements
  const getCardSelectors = async () => {
    const gridDiv = await page.locator('div[style*="grid-template-columns"]');
    return gridDiv.locator('> div');
  };

  const cardLocators = await getCardSelectors();
  
  console.log(`Clicking first card in pair (index ${clickIndex1}, id ${card1.id})...`);
  await cardLocators.nth(clickIndex1).click();
  await page.waitForTimeout(500);

  console.log(`Clicking second card in pair (index ${clickIndex2}, id ${card2.id})...`);
  await cardLocators.nth(clickIndex2).click();
  
  console.log('Waiting 2 seconds for mismatch timeout to flip cards back...');
  await page.waitForTimeout(2000);

  // Now let's try to click a third card
  let thirdCard = cards.find(c => c.id !== card1.id && c.id !== card2.id);
  const clickIndex3 = sortedCards.findIndex(c => c.id === thirdCard.id);
  console.log(`Clicking third card (index ${clickIndex3}, id ${thirdCard.id})...`);
  await cardLocators.nth(clickIndex3).click();
  await page.waitForTimeout(1000);

  // Check if third card is flipped
  const finalState = await page.evaluate((id) => {
    const c = window.puzzleState.p4Cards.find(c => c.id === id);
    return {
      id: c.id,
      isFlipped: c.isFlipped,
      isMatched: c.isMatched,
      p4SelectedCards: window.puzzleState.p4SelectedCards
    };
  }, thirdCard.id);
  console.log(`Third card state after mismatch:`, finalState);

  await browser.close();
})();
