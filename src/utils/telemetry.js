/**
 * Behavioral Tracking Engine
 * Records player interactions, decision speeds, hint usage, error rates, and retries.
 */

const detectDevice = () => {
  const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  const w = window.innerWidth;
  const viewport = w < 768 ? 'small' : w < 1200 ? 'medium' : 'large';
  return { input: touch ? 'touch' : 'mouse', viewport };
};

export const initTelemetry = (username) => {
  return {
    username,
    startTime: Date.now(),
    endTime: null,
    totalTime: 0,
    device: detectDevice(),
    synthetic: false,
    puzzles: {
      puzzle1: { // Hidden Clue Hunt (Observation)
        startTime: null,
        endTime: null,
        clicks: 0,
        hintsUsed: 0,
        errors: 0,
        foundClues: [], // tracked by ID
        completed: false,
      },
      puzzle2: { // Memory Sequence (Working Memory)
        startTime: null,
        endTime: null,
        attempts: 0, // how many times they tried the sequence
        successAtAttempt: 0,
        hintsUsed: 0,
        errors: 0, // incorrect presses
        completed: false,
      },
      puzzle3: { // Pattern Lock (Logical Reasoning)
        startTime: null,
        endTime: null,
        resets: 0,
        errors: 0, // failed patterns drawn
        hintsUsed: 0,
        completed: false,
      },
      puzzle4: { // Timed Escape (Stress Management)
        startTime: null,
        endTime: null,
        timeLeftOnComplete: 0,
        errors: 0, // wrong keypad codes
        hintsUsed: 0,
        completed: false,
      },
      puzzle5: { // Emotional Diagnostic Sync (EQ / Empathy)
        startTime: null,
        endTime: null,
        selectedSolutions: [], // tracks ['empathic', 'analytical', 'apathetic'] chosen across stages
        hintsUsed: 0,
        completed: false,
      }
    },
    actionsLog: [] // chronological micro-interaction logs
  };
};

export const logMicroAction = (telemetry, puzzleId, actionType, details = {}) => {
  if (!telemetry) return;
  
  const timestamp = Date.now();
  const puzzle = telemetry.puzzles[puzzleId];
  
  if (puzzle) {
    if (actionType === 'start') {
      puzzle.startTime = timestamp;
    } else if (actionType === 'complete') {
      puzzle.endTime = timestamp;
      puzzle.completed = true;
      Object.assign(puzzle, details);
    } else if (actionType === 'click') {
      puzzle.clicks = (puzzle.clicks || 0) + 1;
    } else if (actionType === 'hint') {
      puzzle.hintsUsed = (puzzle.hintsUsed || 0) + 1;
    } else if (actionType === 'error') {
      puzzle.errors = (puzzle.errors || 0) + 1;
    } else if (actionType === 'attempt') {
      puzzle.attempts = (puzzle.attempts || 0) + 1;
    } else if (actionType === 'reset') {
      puzzle.resets = (puzzle.resets || 0) + 1;
    }
  }

  telemetry.actionsLog.push({
    timestamp,
    puzzleId,
    actionType,
    ...details
  });
};

export const finalizeTelemetry = (telemetry) => {
  telemetry.endTime = Date.now();
  telemetry.totalTime = Math.round((telemetry.endTime - telemetry.startTime) / 1000); // in seconds
  return telemetry;
};
