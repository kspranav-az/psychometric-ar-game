// =============================================================================
// Builds a Result Record (RESULT_RECORD_STANDARD.md section 7) from a run the
// server has scored. Rule sheet: docs/RESULT_RECORD_RULES.md. Called once, when
// the run is saved; the stored record is never rebuilt.
// =============================================================================
import { randomBytes } from 'crypto';
import { textFor, fill, TEXT } from './text.js';

export const SCHEMA = 'result-record/1';
export const GAME_ID = 'escape-theta';
export const GAME_TITLE = 'Escape Theta';
export const RULES_VERSION = '1';
// Raised only by the owner (section 2 of the standard).
export const EVIDENCE_LEVEL = 1;
const MIN_STREAK = 5;

export const newRecordId = () => `rr_${randomBytes(18).toString('base64url')}`;

function buildFacts(c, completed, t) {
  const fact = (id, value, outOf, context) => ({
    id, label: t.facts[id], value, ...(outOf ? { outOf } : {}), ...(context ? { context: true } : {}),
  });
  return [
    fact('pattern_correct', c.patternCorrect, 15),
    fact('pairs_found', c.matchingPairs, 6),
    fact('matching_turns', c.matchingTurns),
    fact('tracking_correct', c.trackingCorrect, 10),
    fact('puzzles_completed', completed, 5),
    fact('hints_used', c.hints, null, true),
    // Only the card puzzle has a clock.
    fact('timeouts', c.matchingTimeouts > 0 ? 1 : 0, 5, true),
  ];
}

function buildStatements(c, t) {
  const out = [];
  const say = (id, n) => out.push({ id, text: fill(n === 1 && t.statements[`${id}_one`] ? t.statements[`${id}_one`] : t.statements[id], { n }) });
  if (c.matchingPairs === 6) say('matching_turns', c.matchingTurns);
  if (c.patternAnswered === 15 && c.patternLongestRun >= MIN_STREAK) say('pattern_streak', c.patternLongestRun);
  if (c.hints >= 1) say('hints', c.hints);
  if (c.matchingRetries >= 1) say('retries', 1);
  return out;
}

// result: from scoreRun(). completedRun: 1 = the player's first completed run.
// Returns null for a run that was not finished.
export function buildRecord({
  result, displayName, mode, language, device, completedRun, unfinishedRuns = 0, consent, occurredAt = new Date(), recordId = newRecordId(),
}) {
  if (result.verified && !result.completed) return null;
  const locale = TEXT[language] ? language : 'en';
  const t = textFor(locale);
  const c = result.counts;
  const notes = [];
  const note = (id, n = null) => notes.push(fill(t.notes[id], { n }));
  if (device?.input) note(device.input);
  if (c?.hints) note('hints', c.hints);
  if (c?.matchingTimeouts) note('timeouts', c.matchingTimeouts);
  if (c?.matchingRetries) note('retries', c.matchingRetries);
  if (unfinishedRuns > 0) note('unfinished', unfinishedRuns);
  if (result.interrupted) note('interrupted');

  return {
    schema: SCHEMA,
    recordId,
    game: GAME_ID,
    rulesVersion: RULES_VERSION,
    evidenceLevel: result.verified ? EVIDENCE_LEVEL : 0,
    player: { displayName },
    session: {
      mode,
      occurredAt: new Date(occurredAt).toISOString(),
      durationSeconds: result.durationSeconds,
      language: locale,
      device: device?.input === 'touch' && device?.viewport !== 'large' ? 'mobile' : 'desktop',
      attempt: completedRun,
      contentVersion: result.contentVersion,
    },
    task: result.verified ? t.task : t.participation,
    facts: result.verified ? buildFacts(c, result.puzzlesCompleted, t) : [],
    statements: result.verified ? buildStatements(c, t) : [],
    conditions: {
      interrupted: result.interrupted === true,
      skipped: 0, // the game has no way to skip a puzzle
      timedOut: (c?.matchingTimeouts ?? 0) > 0,
      assistanceUsed: (c?.hints ?? 0) > 0,
      notes,
    },
    howToRead: {
      shows: result.verified ? `${t.task} ${t.shows}` : t.showsNothing,
      doesNotShow: t.doesNotShow,
      caution: t.caution,
    },
    sharing: {
      employers: consent.shareEmployers === true,
      noticeVersion: consent.noticeVersion,
      recordedAt: consent.recordedAt ? new Date(consent.recordedAt).toISOString() : null,
    },
  };
}
