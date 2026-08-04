import { chromium } from 'playwright';

async function verify() {
  console.log('🚀 Starting end-to-end verification test...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => {
    console.log(`[BROWSER CONSOLE] ${msg.type().toUpperCase()}: ${msg.text()}`);
  });

  page.on('pageerror', err => {
    console.error(`[BROWSER ERROR]: ${err.stack || err.message}`);
  });

  console.log('🔗 Navigating to http://localhost:5173/...');
  await page.goto('http://localhost:5173/');

  // Generate unique username
  const username = `verify_user_${Date.now()}`;
  const password = 'password123';

  console.log('📝 Switching to Sign Up tab...');
  await page.locator('button:has-text("Sign Up")').click();
  await page.waitForTimeout(500);

  console.log(`📝 Registering user: ${username}...`);
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);
  
  await page.locator('button:has-text("Register Operator")').click();
  console.log('Waiting for registration redirect...');
  await page.waitForTimeout(1500);

  console.log('📝 Switching to Log In tab...');
  await page.locator('button:has-text("Log In")').click();
  await page.waitForTimeout(300);

  console.log('📝 Logging in...');
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);
  await page.locator('button:has-text("Access Assessment Suite")').click();

  console.log('⌛ Waiting for Game Screen and Phase 1 to load...');
  await page.waitForSelector('text=START SHAPE PATTERNS');
  console.log('✅ Welcome screen onboarding complete. Phase 1 loaded.');

  // Click start game
  await page.click('text=START SHAPE PATTERNS');
  await page.waitForTimeout(500);

  // 1. Verify colors are present in sequence items
  const colors = await page.evaluate(() => {
    if (window.puzzleState && window.puzzleState.p2CurrentTrialIndex !== undefined) {
      return {
        p2Status: window.puzzleState.p2Status,
        p2Trial: window.puzzleState.p2CurrentTrialIndex
      };
    }
    return null;
  });
  console.log('🧩 Active state after start:', colors);

  // Let's solve the 5 trials
  // Correct answers are: A, B, A, A, A
  const answers = ['A', 'B', 'A', 'A', 'A'];
  for (let i = 0; i < 5; i++) {
    console.log(`🎯 Answering Trial ${i + 1} with option ${answers[i]}...`);
    
    // Check current state before click
    const stateBefore = await page.evaluate(() => ({
      trial: window.puzzleState.p2CurrentTrialIndex,
      score: window.puzzleState.p2Score,
      streak: window.puzzleState.p2Streak
    }));
    console.log(`   Before click: Trial=${stateBefore.trial}, Score=${stateBefore.score}, Streak=${stateBefore.streak}`);

    // Click the button corresponding to the option letter
    await page.click(`button:has-text("${answers[i]}")`);
    await page.waitForTimeout(600); // wait for feedback transition
  }

  // Check success state
  const statusAfter = await page.evaluate(() => ({
    status: window.puzzleState.p2Status,
    score: window.puzzleState.p2Score,
    errors: window.puzzleState.p2IncorrectCount
  }));
  console.log('🏁 Shape patterns complete. Results:', statusAfter);

  if (statusAfter.status !== 'success') {
    throw new Error(`Pattern matching failed. Status is ${statusAfter.status}, expected success.`);
  }

  console.log('⏭️ Clicking COMPLETE STAGE to transition to Phase 2 (Match Cards)...');
  await page.click('text=COMPLETE STAGE');
  await page.waitForTimeout(1000);

  console.log('⌛ Waiting for Phase 2: Match Cards briefing screen...');
  await page.waitForSelector('text=START MEMORY MATCH');
  
  console.log('⏭️ Clicking START MEMORY MATCH...');
  await page.click('text=START MEMORY MATCH');
  await page.waitForTimeout(500);

  // 2. Verify Timer decreases
  console.log('⏰ Checking card memorization timer...');
  const t1 = await page.evaluate(() => window.puzzleState.p4MemorizeTimeRemaining);
  console.log(`   Timer value initially: ${t1}s (State: ${await page.evaluate(() => window.puzzleState.p4State)})`);
  
  await page.waitForTimeout(2000);
  const t2 = await page.evaluate(() => window.puzzleState.p4MemorizeTimeRemaining);
  console.log(`   Timer value after 2s: ${t2}s`);

  if (t2 >= t1 || t2 === 10) {
    throw new Error(`Timer did not decrement! Initial: ${t1}, Current: ${t2}`);
  }
  console.log('✅ Timer decrement verified successfully!');

  console.log('⏰ Waiting for 8.5s for memorization preview timer to expire...');
  await page.waitForTimeout(8500);

  const finalState = await page.evaluate(() => ({
    p4State: window.puzzleState.p4State,
    p4TimeRemaining: window.puzzleState.p4TimeRemaining
  }));
  console.log(`🏁 State after timer expiration:`, finalState);

  if (finalState.p4State !== 'playing') {
    throw new Error(`Expected p4State to transition to 'playing', but got '${finalState.p4State}'`);
  }
  console.log('✅ Game state transitioned to playing successfully!');

  await browser.close();
  console.log('🎉 Verification script completed successfully. All tests passed!');
}

verify().catch(err => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
