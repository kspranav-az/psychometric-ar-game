/**
 * Psychometric Analysis & Career Recommendation Engine
 * Converts 5-puzzle sequence telemetry logs into core psychometric indices.
 */

export const calculatePsychometrics = (telemetry) => {
  const p = telemetry.puzzles || {};
  const p1 = p.puzzle1 || {};
  const p2 = p.puzzle2 || {};
  const p3 = p.puzzle3 || {};
  const p4 = p.puzzle4 || {};
  const p5 = p.puzzle5 || {};

  // Trait Accumulators starting at 0 points
  let analytical = 0;
  let conscientiousness = 0;
  let stressManagement = 0;
  let eq = 0;
  let creativity = 0;

  let logicalMapping = 0;
  let attentionConsistency = 0;
  let composureUnderPressure = 0;
  let empathyRigor = 0;
  let spatialInnovation = 0;

  // Track how many puzzles were actually played & completed (not skipped)
  let completedCount = 0;

  // ========================================================
  // PUZZLE 1: Physics Sandbox (Contributes up to +20 per dimension)
  // ========================================================
  if (p1.completed && !p1.skipped) {
    completedCount++;
    let p1Analytical = 12;
    let p1Conscientiousness = 12;
    let p1Stress = 12;
    let p1Creativity = 12;

    if (p1.planningTime !== undefined && p1.planningTime > 6000) {
      p1Analytical += 5;
      logicalMapping += 15;
    }
    if (p1.adjustments !== undefined && p1.adjustments >= 3) {
      p1Conscientiousness += 4;
      p1Analytical += 3;
    }
    if (p1.attempts !== undefined) {
      if (p1.attempts <= 4) p1Stress += 8;
      else if (p1.attempts <= 8) p1Stress += 4;
    }
    if (p1.itemTypesUsedCount !== undefined && p1.itemTypesUsedCount >= 2) {
      p1Creativity += 8;
      spatialInnovation += 18;
    }

    analytical += p1Analytical;
    conscientiousness += p1Conscientiousness;
    stressManagement += p1Stress;
    creativity += p1Creativity;
  }

  // ========================================================
  // PUZZLE 2: Pattern Prediction (Contributes up to +25 per dimension)
  // ========================================================
  if (p2.completed && !p2.skipped && (p2.totalTrials || 0) > 0) {
    completedCount++;
    const accuracy = (p2.correctAnswers || 0) / p2.totalTrials;
    let p2Analytical = Math.round(accuracy * 20);
    let p2Conscientiousness = Math.round(accuracy * 18);
    let p2Stress = 12;

    if (accuracy >= 0.8) logicalMapping += 25;
    else if (accuracy >= 0.6) logicalMapping += 15;

    if (p2.maxStreak !== undefined && p2.maxStreak >= 3) {
      p2Conscientiousness += 5;
      attentionConsistency += 20;
    }
    if (p2.averageResponseTime !== undefined && p2.averageResponseTime < 4000 && accuracy >= 0.6) {
      p2Stress += 8;
      composureUnderPressure += 20;
    }

    analytical += p2Analytical;
    conscientiousness += p2Conscientiousness;
    stressManagement += p2Stress;
  }

  // ========================================================
  // PUZZLE 3: Survivor Rescue & Comms (Contributes up to +25 EQ & +20 Analytical)
  // ========================================================
  if (p3.completed && !p3.skipped) {
    completedCount++;
    let p3Eq = 12;
    let p3Analytical = 8;
    let p3Creativity = 8;

    if (p3.prioritization === 'child') { p3Eq += 8; empathyRigor += 25; }
    else if (p3.prioritization === 'scientist') { p3Eq += 6; p3Analytical += 6; empathyRigor += 18; }
    else if (p3.prioritization === 'engineer') { p3Eq += 4; p3Analytical += 8; empathyRigor += 15; }

    if (Array.isArray(p3.dialogueChoices)) {
      p3.dialogueChoices.forEach(choice => {
        if (choice === 'empathic') p3Eq += 3;
        else if (choice === 'analytical') p3Analytical += 2;
        else if (choice === 'strategic') p3Creativity += 3;
        else if (choice === 'direct') p3Eq += 2;
      });
    }

    if ((p3.p3DiscoveredNPCs || p3.discoveredNPCs || []).length >= 3) {
      p3Eq += 5;
      empathyRigor += 10;
    }

    eq += p3Eq;
    analytical += p3Analytical;
    creativity += p3Creativity;
  }

  // ========================================================
  // PUZZLE 4: Memory Card Match (Contributes up to +25 per dimension)
  // ========================================================
  if (p4.completed && !p4.skipped && (p4.pairsMatched || 0) > 0) {
    completedCount++;
    let p4Analytical = 10;
    let p4Conscientiousness = 10;
    let p4Stress = 10;

    if ((p4.maxDigitSpan || 0) >= 5) {
      p4Analytical += 10;
      logicalMapping += 20;
    }
    if ((p4.incorrectAttempts || 0) <= 2) {
      p4Conscientiousness += 10;
      attentionConsistency += 20;
    } else {
      p4Conscientiousness += 4;
    }

    analytical += p4Analytical;
    conscientiousness += p4Conscientiousness;
    stressManagement += p4Stress;
  }

  // ========================================================
  // PUZZLE 5: Attention Cup Tracker (Contributes up to +25 per dimension)
  // ========================================================
  if (p5.completed && !p5.skipped) {
    completedCount++;
    const accuracy = p5.accuracy || (p5.successes ? 1.0 : 0.0);
    let p5Conscientiousness = Math.round(accuracy * 20);
    let p5Analytical = Math.round(accuracy * 15);
    let p5Stress = (p5.incorrectAttempts || 0) === 0 ? 20 : 10;

    if (accuracy >= 0.8) attentionConsistency += 25;
    if (p5Stress >= 15) composureUnderPressure += 25;

    conscientiousness += p5Conscientiousness;
    analytical += p5Analytical;
    stressManagement += p5Stress;
  }

  // Helper: if completedCount is 0 (all skipped), score is 0. Otherwise scale to 100 max based on completed modules.
  const clamp = (val) => {
    if (completedCount === 0) return 0;
    return Math.max(15, Math.min(99, Math.round(val)));
  };

  return {
    analytical: clamp(analytical),
    conscientiousness: clamp(conscientiousness),
    stressManagement: clamp(stressManagement),
    eq: clamp(eq),
    creativity: clamp(creativity),
    subMetrics: {
      logicalMapping: clamp(logicalMapping),
      attentionConsistency: clamp(attentionConsistency),
      composureUnderPressure: clamp(composureUnderPressure),
      empathyRigor: clamp(empathyRigor),
      spatialInnovation: clamp(spatialInnovation)
    }
  };
};
