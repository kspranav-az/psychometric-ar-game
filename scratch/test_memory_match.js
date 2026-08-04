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

  console.log('Checking if we need to register first...');
  
  // Let's generate a random username to avoid collision
  const username = `user_${Math.floor(Math.random() * 100000)}`;
  const password = 'mypassword';

  // Click on the Register tab (the tab text is "Register" or similar)
  console.log('Switching to Register tab...');
  // We click the tab button that switches to registration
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

  console.log('Waiting for success or redirect to login...');
  await page.waitForTimeout(2000);

  console.log('Filling login details...');
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);

  console.log('Clicking Access Mainframe (Login)...');
  await page.locator('button[type="submit"]').click();

  console.log('Waiting for game to load Phase 4...');
  await page.waitForSelector('text=Phase 4: Quantum Memory Match');

  console.log('Phase 4 loaded! We are in memorizing mode.');
  await page.waitForTimeout(2000);

  // Let's get the cards from the window.puzzleState directly
  console.log('Extracting card data from window.puzzleState...');
  const cards = await page.evaluate(() => {
    if (!window.puzzleState || !window.puzzleState.p4Cards) {
      return [];
    }
    return window.puzzleState.p4Cards;
  });

  console.log(`Extracted ${cards.length} cards.`);
  if (cards.length === 0) {
    console.error('No cards found in window.puzzleState!');
    await browser.close();
    return;
  }

  // Find a matching pair based on pairId
  let card1 = null;
  let card2 = null;
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      if (cards[i].pairId === cards[j].pairId) {
        card1 = cards[i];
        card2 = cards[j];
        break;
      }
    }
    if (card1) break;
  }

  if (!card1 || !card2) {
    console.error('No matching pair found!');
    await browser.close();
    return;
  }

  console.log(`Matching pair found:`);
  console.log(`Card 1: id=${card1.id}, pairId=${card1.pairId}, gridIndex=${card1.gridIndex}, shape=${card1.shape}, color=${card1.color}`);
  console.log(`Card 2: id=${card2.id}, pairId=${card2.pairId}, gridIndex=${card2.gridIndex}, shape=${card2.shape}, color=${card2.color}`);

  console.log('Waiting for memorization countdown to finish (transition to playing)...');
  await page.waitForTimeout(10000);

  // Get current state
  let currentState = await page.evaluate(() => window.puzzleState.p4State);
  console.log(`Current puzzle state: ${currentState}`);

  // Find the index of these cards in the sorted grid
  const sortedCards = [...cards].sort((a, b) => a.gridIndex - b.gridIndex);
  const clickIndex1 = sortedCards.findIndex(c => c.id === card1.id);
  const clickIndex2 = sortedCards.findIndex(c => c.id === card2.id);

  console.log(`Click indices in sorted grid: ${clickIndex1} and ${clickIndex2}`);

  // Get the card elements
  const getCardSelectors = async () => {
    const gridDiv = await page.locator('div[style*="grid-template-columns"]');
    return gridDiv.locator('> div');
  };

  const cardLocators = await getCardSelectors();
  
  console.log(`Clicking first card in pair (index ${clickIndex1}, id ${card1.id})...`);
  await cardLocators.nth(clickIndex1).click();
  await page.waitForTimeout(1000);

  // Print state after 1st click
  let pSelected = await page.evaluate(() => window.puzzleState.p4SelectedCards);
  console.log(`Selected cards after 1st click:`, pSelected);

  console.log(`Clicking second card in pair (index ${clickIndex2}, id ${card2.id})...`);
  await cardLocators.nth(clickIndex2).click();
  await page.waitForTimeout(2000);

  // Check state after 2nd click
  const matchInfo = await page.evaluate(() => {
    return {
      p4SelectedCards: window.puzzleState.p4SelectedCards,
      p4PairsMatched: window.puzzleState.p4PairsMatched,
      cards: window.puzzleState.p4Cards.map(c => ({ id: c.id, isMatched: c.isMatched, isFlipped: c.isFlipped }))
    };
  });
  console.log(`State after matching attempt:`, JSON.stringify(matchInfo, null, 2));

  // Now let's try to click a third card (unmatched)
  let thirdCard = cards.find(c => c.id !== card1.id && c.id !== card2.id);
  const clickIndex3 = sortedCards.findIndex(c => c.id === thirdCard.id);
  console.log(`Clicking third card (index ${clickIndex3}, id ${thirdCard.id})...`);
  await cardLocators.nth(clickIndex3).click();
  await page.waitForTimeout(1000);

  // Check if third card flipped
  const finalFlipped = await page.evaluate((id) => {
    const c = window.puzzleState.p4Cards.find(c => c.id === id);
    return {
      id: c.id,
      isFlipped: c.isFlipped,
      isMatched: c.isMatched,
      p4SelectedCards: window.puzzleState.p4SelectedCards
    };
  }, thirdCard.id);
  console.log(`Third card state after click:`, finalFlipped);

  await browser.close();
})();
