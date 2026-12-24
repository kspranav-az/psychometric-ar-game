/**
 * Records what the player does in each puzzle: every action and its time.
 */

const detectDevice = () => {
  const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  const w = window.innerWidth;
  const viewport = w < 768 ? 'small' : w < 1200 ? 'medium' : 'large';
  return { input: touch ? 'touch' : 'mouse', viewport };
};

const PUZZLE_IDS = ['puzzle1', 'puzzle2', 'puzzle3', 'puzzle4', 'puzzle5'];

export const initTelemetry = (username) => ({
  username,
  startTime: Date.now(),
  endTime: null,
  totalTime: 0,
  device: detectDevice(),
  puzzles: Object.fromEntries(PUZZLE_IDS.map((id) => [id, {
    startTime: null,
    endTime: null,
    hintsUsed: 0,
    completed: false,
  }])),
  actionsLog: [] // every action in time order
});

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
