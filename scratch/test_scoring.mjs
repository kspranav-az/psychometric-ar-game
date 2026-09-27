// Fixture tests for the 3-construct scoring rebuild.
// Run: node scratch/test_scoring.mjs
import { calculatePsychometrics } from '../src/utils/scoring.js';

let failures = 0;
const check = (name, actual, expected) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}\n  expected: ${e}\n  actual:   ${a}`);
  }
};

// 1. Perfect run
check('perfect run', calculatePsychometrics({
  puzzles: {
    puzzle2: { completed: true, trialResults: Array(15).fill({ correct: true, responseTime: 2000 }) },
    puzzle4: { completed: true, totalMoves: 12 },
    puzzle5: { completed: true, trialResults: Array(10).fill({ success: true }) }
  }
}), { complete: true, fluidReasoning: 1, visualSpatialMemory: 1, sustainedAttention: 1 });

// 2. All-wrong run
check('all-wrong run', calculatePsychometrics({
  puzzles: {
    puzzle2: { completed: true, trialResults: Array(15).fill({ correct: false, responseTime: 2000 }) },
    puzzle4: { completed: true, totalMoves: 48 },
    puzzle5: { completed: true, trialResults: Array(10).fill({ success: false }) }
  }
}), { complete: true, fluidReasoning: 0, visualSpatialMemory: 0.25, sustainedAttention: 0 });

// 3. Mixed P2 (10/15 correct), P4 24 flips (0.5), P5 7/10
check('mixed run', calculatePsychometrics({
  puzzles: {
    puzzle2: { completed: true, trialResults: [
      ...Array(10).fill({ correct: true, responseTime: 1500 }),
      ...Array(5).fill({ correct: false, responseTime: 3000 })
    ] },
    puzzle4: { completed: true, totalMoves: 24 },
    puzzle5: { completed: true, trialResults: [
      ...Array(7).fill({ success: true }), ...Array(3).fill({ success: false })
    ] }
  }
}), { complete: true, fluidReasoning: 10 / 15, visualSpatialMemory: 0.5, sustainedAttention: 0.7 });

// 4. Missing module → incomplete
{
  const r = calculatePsychometrics({
    puzzles: {
      puzzle2: { completed: true, trialResults: Array(15).fill({ correct: true, responseTime: 2000 }) },
      puzzle4: { completed: true, totalMoves: 12 }
      // puzzle5 missing
    }
  });
  check('missing module → incomplete', { complete: r.complete, sa: r.sustainedAttention },
    { complete: false, sa: null });
}

// 5. All P2 latencies < 300 ms → fluidReasoning null → incomplete
{
  const r = calculatePsychometrics({
    puzzles: {
      puzzle2: { completed: true, trialResults: Array(15).fill({ correct: true, responseTime: 150 }) },
      puzzle4: { completed: true, totalMoves: 12 },
      puzzle5: { completed: true, trialResults: Array(10).fill({ success: true }) }
    }
  });
  check('anticipatory-only P2 → null Gf, incomplete', { complete: r.complete, gf: r.fluidReasoning },
    { complete: false, gf: null });
}

// 6. Partially anticipatory P2: 3 of 15 sub-300ms (all 3 were "correct") → 12 valid trials
check('partial anticipatory discard', calculatePsychometrics({
  puzzles: {
    puzzle2: { completed: true, trialResults: [
      ...Array(3).fill({ correct: true, responseTime: 100 }),
      ...Array(9).fill({ correct: true, responseTime: 1500 }),
      ...Array(3).fill({ correct: false, responseTime: 2500 })
    ] },
    puzzle4: { completed: true, totalMoves: 12 },
    puzzle5: { completed: true, trialResults: Array(10).fill({ success: true }) }
  }
}).fluidReasoning, 9 / 12);

// 7. P4 perfect (12 flips) → 1.0 (no division by zero)
check('P4 perfect flips', calculatePsychometrics({
  puzzles: {
    puzzle2: { completed: true, trialResults: Array(15).fill({ correct: true, responseTime: 2000 }) },
    puzzle4: { completed: true, totalMoves: 12 },
    puzzle5: { completed: true, trialResults: Array(10).fill({ success: true }) }
  }
}).visualSpatialMemory, 1);

// 8. Skipped/false completed flags → nulls
{
  const r = calculatePsychometrics({
    puzzles: {
      puzzle2: { completed: false, trialResults: Array(15).fill({ correct: true, responseTime: 2000 }) },
      puzzle4: { completed: true, totalMoves: 12 },
      puzzle5: { completed: true, trialResults: Array(10).fill({ success: true }) }
    }
  });
  check('uncompleted P2 ignored', { complete: r.complete, gf: r.fluidReasoning },
    { complete: false, gf: null });
}

// 9. Empty telemetry
check('empty telemetry', calculatePsychometrics({ puzzles: {} }),
  { complete: false, fluidReasoning: null, visualSpatialMemory: null, sustainedAttention: null });

if (failures > 0) {
  console.log(`\n${failures} test(s) FAILED`);
  process.exit(1);
}
console.log('\nAll scoring fixture tests passed.');
