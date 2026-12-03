// End-to-end verification: register -> play all 5 systems honestly -> verify report shows 3 scores.
// Run: E2E_BASE_URL=http://localhost:5176 node scratch/verify_puzzles.js
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173/';

async function verify() {
  console.log('🚀 Starting end-to-end verification test...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  page.on('pageerror', err => {
    console.error(`[BROWSER ERROR]: ${err.stack || err.message}`);
  });
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[BROWSER ${msg.type().toUpperCase()}]: ${msg.text()}`);
    }
  });

  console.log(`🔗 Navigating to ${BASE}...`);
  await page.goto(BASE);

  const ENTRY = process.env.E2E_ENTRY || 'local'; // 'local' | 'zetheta'

  if (ENTRY === 'zetheta') {
    // Production-style entry: the Zetheta platform redirects the browser to
    // /auth/login?token=..., which validates against the (stubbed) Zetheta API,
    // sets the session cookie, and redirects back to the app.
    console.log('🔐 Simulating Zetheta platform redirect: /auth/login?token=good-token');
    await page.goto(new URL('/auth/login?token=good-token', BASE).href);
    await page.waitForSelector('button:has-text("Continue as")', { timeout: 30000 });
    const banner = await page.evaluate(() => document.body.innerText.match(/Signed in as .+/)?.[0]);
    console.log(`✅ Session restored after platform login: "${banner}"`);
    await page.click('button:has-text("Continue as")');
  } else {
  const username = `verify_user_${Date.now()}`;
  const password = 'password123';

  console.log('📝 Registering user...');
  await page.locator('button:has-text("Sign Up")').click();
  await page.waitForTimeout(500);
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);
  await page.locator('button:has-text("Register Operator")').click();
  await page.waitForTimeout(1500);

  console.log('📝 Logging in...');
  await page.locator('button:has-text("Log In")').click();
  await page.waitForTimeout(300);
  await page.fill('input[id="username"]', username);
  await page.fill('input[id="password"]', password);
  await page.locator('button:has-text("Launch Escape Theta")').click();
  }

  // ================= PHASE 1 OF SEQUENCE: P2 — Pattern Core (15 trials) =================
  console.log('⌛ Waiting for P2 briefing...');
  await page.waitForSelector('text=START SHAPE PATTERNS');
  await page.click('text=START SHAPE PATTERNS');
  await page.waitForTimeout(500);

  const answers = ['A', 'B', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A'];
  for (let i = 0; i < answers.length; i++) {
    await page.click(`button:has-text("${answers[i]}")`);
    await page.waitForTimeout(1500);
  }

  const p2Status = await page.evaluate(() => ({
    status: window.puzzleState.p2Status,
    score: window.puzzleState.p2Score,
    trialResults: window.puzzleState.p2TrialResults?.length
  }));
  console.log('🏁 P2 results:', p2Status);
  if (p2Status.status !== 'success' || p2Status.trialResults !== 15) {
    throw new Error(`P2 failed: ${JSON.stringify(p2Status)}`);
  }

  console.log('⏭️ P2 complete -> transitioning to P4...');
  await page.click('text=COMPLETE STAGE');
  await page.waitForSelector('text=START MEMORY MATCH', { timeout: 15000 });
  console.log('⌛ P4 briefing reached.');

  // ================= P4 — Memory Vault (match all 6 pairs) =================
  await page.click('text=START MEMORY MATCH');
  await page.waitForTimeout(500);

  const t1 = await page.evaluate(() => window.puzzleState.p4MemorizeTimeRemaining);
  await page.waitForTimeout(2000);
  const t2 = await page.evaluate(() => window.puzzleState.p4MemorizeTimeRemaining);
  if (t2 >= t1) throw new Error(`P4 timer did not decrement: ${t1} -> ${t2}`);
  console.log('✅ P4 memorize timer decrements.');

  console.log('⏰ Waiting for memorize phase to end...');
  await page.waitForFunction(() => window.puzzleState.p4State === 'playing', null, { timeout: 20000 });
  console.log('✅ P4 in playing state. Matching 6 pairs...');

  for (let pair = 0; pair < 6; pair++) {
    const prevMatched = await page.evaluate(() => window.puzzleState.p4PairsMatched);
    const cards = await page.evaluate(() =>
      window.puzzleState.p4Cards.map(c => ({ id: c.id, symbol: c.symbol, gridIndex: c.gridIndex, isMatched: c.isMatched }))
    );
    const first = cards.find(c => !c.isMatched);
    const second = cards.find(c => !c.isMatched && c.id !== first.id && c.symbol === first.symbol);
    if (!second) throw new Error(`No pair found for symbol ${first.symbol}`);
    await page.locator('.p4-card-wrapper').nth(first.gridIndex).click();
    await page.waitForTimeout(300);
    await page.locator('.p4-card-wrapper').nth(second.gridIndex).click();
    await page.waitForFunction(pm => window.puzzleState.p4PairsMatched > pm, prevMatched, { timeout: 8000 });
    console.log(`   Pair ${pair + 1}/6 matched.`);
    await page.waitForTimeout(400);
  }

  const p4Status = await page.evaluate(() => ({
    state: window.puzzleState.p4State,
    pairsMatched: window.puzzleState.p4PairsMatched,
    totalMoves: window.puzzleState.p4TotalMoves,
    shuffleSeed: window.puzzleState.p4ShuffleSeed
  }));
  console.log('🏁 P4 results:', p4Status);
  if (p4Status.state !== 'success' || p4Status.pairsMatched !== 6) {
    throw new Error(`P4 failed: ${JSON.stringify(p4Status)}`);
  }

  console.log('⏭️ P4 complete -> transitioning to P3...');
  await page.click('text=COMPLETE STAGE');
  await page.waitForSelector('text=START SCANNING CREW', { timeout: 15000 });
  console.log('⌛ P3 briefing reached.');

  // ================= P3 — Crew Comms (talk to all 3 survivors, then decide) =================
  await page.click('text=START SCANNING CREW');
  await page.waitForTimeout(500);

  for (let i = 0; i < 3; i++) {
    await page.locator('button:has-text("TALK TO SURVIVOR")').first().click();
    await page.waitForTimeout(400);
    // Pick the first dialogue option (same handler path as a real click)
    await page.locator('button.outline-hover-cyan:has-text("> ")').first().click();
    await page.waitForTimeout(400);
    console.log(`   Survivor ${i + 1}/3 contacted.`);
  }

  const p3State = await page.evaluate(() => ({
    discovered: window.puzzleState.p3DiscoveredNPCs?.length,
    choices: window.puzzleState.p3DialogueChoices?.length
  }));
  console.log('🏁 P3 exploration:', p3State);
  if (p3State.discovered !== 3) throw new Error(`P3: expected 3 discovered NPCs, got ${p3State.discovered}`);

  await page.click('text=START RESCUE MISSION');
  await page.waitForTimeout(400);
  await page.click('button:has-text("Save Dr. Evelyn")');
  console.log('⏭️ P3 decision made -> transitioning to P1...');
  await page.waitForSelector('button:has-text("+ Portals")', { timeout: 15000 });
  console.log('⌛ P1 sandbox reached.');

  // ================= P1 — Path Constructor (portal trick: spawn portal + target portal) =================
  await page.click('button:has-text("+ Portals")');
  await page.waitForTimeout(300);

  const layout = await page.evaluate(() => ({
    spawn: window.puzzleState.p1SpawnPoint,
    target: window.puzzleState.p1Target,
    seed: window.puzzleState.p1LayoutSeed,
    itemCount: window.puzzleState.p1Items.length
  }));
  console.log('🧩 P1 layout:', JSON.stringify(layout));
  if (layout.itemCount !== 2) throw new Error('Portal pair was not added');

  // Drag orange portal to the ball spawn, blue portal to the target.
  // Identical code path to canvas drag: p1InputHandler('drag', {id, dx, dy}).
  await page.evaluate(() => {
    const st = window.puzzleState;
    const orange = st.p1Items.find(it => it.type === 'portal-orange');
    const blue = st.p1Items.find(it => it.type === 'portal-blue');
    st.p1InputHandler('drag', { id: orange.id, dx: st.p1SpawnPoint.x - orange.x, dy: st.p1SpawnPoint.y - orange.y });
    st.p1InputHandler('drag', { id: blue.id, dx: st.p1Target.x - blue.x, dy: st.p1Target.y - blue.y });
    st.p1InputHandler('end_drag', {});
  });
  await page.waitForTimeout(300);

  await page.click('button:has-text("LAUNCH BALL")');
  console.log('🚀 Ball launched. Waiting for it to reach the target...');
  await page.waitForFunction(() => ['success', 'failed'].includes(window.puzzleState.p1Ball?.status), null, { timeout: 25000 });
  const p1Status = await page.evaluate(() => ({
    status: window.puzzleState.p1Ball.status,
    attempts: window.puzzleState.p1Attempts,
    itemsCount: window.puzzleState.p1Items.length
  }));
  console.log('🏁 P1 results:', p1Status);
  if (p1Status.status !== 'success') throw new Error(`P1 ball did not reach target: ${JSON.stringify(p1Status)}`);

  console.log('⏭️ P1 complete -> transitioning to P5...');
  await page.waitForSelector('text=START SHUFFLE', { timeout: 15000 });
  console.log('⌛ P5 briefing reached.');

  // ================= P5 — Signal Tracker (10 trials, one guess each) =================
  for (let trial = 1; trial <= 10; trial++) {
    await page.waitForFunction(() => window.puzzleState.p5State === 'briefing', null, { timeout: 15000 });
    await page.locator('button:has-text("START SHUFFLE")').click();
    await page.waitForFunction(() => window.puzzleState.p5State === 'guess', null, { timeout: 40000 });
    // Diagnose stall: poll state transitions for up to 40s
    let lastState = null;
    const guessDeadline = Date.now() + 40000;
    while (Date.now() < guessDeadline) {
      const s = await page.evaluate(() => ({
        state: window.puzzleState.p5State,
        trialIndex: window.puzzleState.p5TrialIndex,
        config: window.puzzleState.p5TrialConfig
      }));
      if (s.state !== lastState) {
        console.log(`   Trial ${trial}: p5State=${s.state} idx=${s.trialIndex} config=${JSON.stringify(s.config)}`);
        lastState = s.state;
      }
      if (s.state === 'guess') break;
      await page.waitForTimeout(500);
    }
    if (lastState !== 'guess') {
      const dump = await page.evaluate(() => ({
        p5State: window.puzzleState.p5State,
        p5TrialIndex: window.puzzleState.p5TrialIndex,
        p5TrialConfig: window.puzzleState.p5TrialConfig
      }));
      throw new Error(`P5 trial ${trial} never reached 'guess'. Dump: ${JSON.stringify(dump)}`);
    }

    const ballCone = await page.evaluate(() => {
      const cone = window.puzzleState.p5Cones.find(c => c.hasBall);
      window.puzzleState.p5InputHandler('select_cone', cone.id); // same handler as DOM cup click
      return cone.id;
    });
    await page.waitForTimeout(200);
    await page.click('text=CONFIRM GUESS');
    await page.waitForFunction(() => ['success', 'failed'].includes(window.puzzleState.p5State), null, { timeout: 15000 });
    const after = await page.evaluate(() => ({
      state: window.puzzleState.p5State,
      trialIndex: window.puzzleState.p5TrialIndex,
      results: window.puzzleState.p5TrialResults.length
    }));
    console.log(`   Trial ${trial}/10 -> ${after.state} (results recorded: ${after.results})`);
    if (after.results !== trial) throw new Error(`P5: expected ${trial} trial results, got ${after.results}`);

    if (trial < 10) {
      await page.click(`text=NEXT TRIAL`);
    }
  }

  const p5Final = await page.evaluate(() => ({
    successes: window.puzzleState.p5Successes,
    trialResults: window.puzzleState.p5TrialResults.length,
    trialConfig: window.puzzleState.p5TrialConfig
  }));
  console.log('🏁 P5 results:', p5Final);
  if (p5Final.trialResults !== 10) throw new Error(`P5: expected 10 trial results, got ${p5Final.trialResults}`);

  console.log('⏭️ Finishing mission -> results screen...');
  await page.click('text=COMPLETE MISSION');

  // ================= REPORT =================
  await page.waitForSelector('h1:has-text("Cognitive Assessment Report")', { timeout: 15000 });
  console.log('📋 Report screen reached.');

  const report = await page.evaluate(() => {
    const text = document.body.innerText;
    const pctMatches = text.match(/\d+%/g) || [];
    return {
      hasCompleteTitle: text.includes('Assessment Complete'),
      hasIncomplete: text.includes('INCOMPLETE ASSESSMENT'),
      pctCount: pctMatches.length,
      pctValues: pctMatches.slice(0, 6),
      hasPatternReasoning: text.includes('Pattern Reasoning'),
      hasMemoryEfficiency: text.includes('Memory Efficiency'),
      hasAttention: text.includes('Attention'),
      hasEngagementNotScored: (text.match(/Engagement — not scored/g) || []).length,
      hasSyncBadge: text.includes('saved'),
      usernameShown: text.includes('Candidate Profile:')
    };
  });
  console.log('📋 Report content:', JSON.stringify(report, null, 2));

  if (!report.hasCompleteTitle) throw new Error('Report missing "Assessment Complete" title');
  if (report.hasIncomplete) throw new Error('Complete run should not show INCOMPLETE');
  if (!report.hasPatternReasoning || !report.hasMemoryEfficiency || !report.hasAttention) {
    throw new Error('Report missing one or more score card labels');
  }
  if (report.pctCount < 3) throw new Error(`Expected at least 3 score percentages, got ${report.pctCount}`);
  if (report.hasEngagementNotScored !== 2) throw new Error(`Expected 2 engagement "not scored" rows, got ${report.hasEngagementNotScored}`);
  if (!report.hasSyncBadge) throw new Error('Report missing save-status badge');

  console.log('🎉 FULL E2E PASSED: register -> 5 systems -> honest report with 3 scores.');

  await browser.close();
  console.log('🎉 Verification script completed successfully. All tests passed!');
}

verify().catch(err => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
