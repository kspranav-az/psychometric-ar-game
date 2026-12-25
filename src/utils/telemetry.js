/**
 * Records what the player does: the raw actions and their times, nothing else.
 * Results are worked out on the server from this log (server/scoring/score.js
 * lists the actions it knows).
 */

const detectDevice = () => {
  const touch = window.matchMedia('(pointer: coarse)').matches; // main pointer; many laptops also have a touch screen
  const w = window.innerWidth;
  const viewport = w < 768 ? 'small' : w < 1200 ? 'medium' : 'large';
  return { input: touch ? 'touch' : 'mouse', viewport };
};

export const initTelemetry = (username, runId) => ({
  username,
  runId,
  device: detectDevice(),
  zero: performance.now(), // a clock that never runs backwards
  log: [], // { t, puzzle, action, ... } in time order
});

export const logAction = (telemetry, puzzle, action, details = {}) => {
  telemetry.log.push({ t: Math.round(performance.now() - telemetry.zero), puzzle, action, ...details });
};
