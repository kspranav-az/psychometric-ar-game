// =============================================================================
// Consent records (RESULT_RECORD_STANDARD.md sections 4 and 5)
// =============================================================================
//   ✓ append-only: every answer or change is a new row, the latest one counts
//   ✓ sharing with employers is stored as true only for an adult
//   ✓ a platform signal can only make things stricter; "minor" from a platform
//     always wins over the player's own answer
// To add a parental-consent step later, put it in front of saveAnswer() for
// age_band 'minor' (section 5).
// =============================================================================

export const NOTICE_VERSION = '2026-12-draft';
export const LOCALES = ['en', 'hi', 'es', 'gu'];

export const CONSENT_DDL = `
  CREATE TABLE IF NOT EXISTS player_consents (
    id SERIAL PRIMARY KEY,
    player_id TEXT NOT NULL,
    notice_version TEXT NOT NULL,
    recording BOOLEAN NOT NULL,
    share_employers BOOLEAN NOT NULL DEFAULT false,
    age_band TEXT NOT NULL CHECK (age_band IN ('adult', 'minor', 'unknown')),
    locale TEXT NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    source TEXT NOT NULL CHECK (source IN ('game', 'platform')),
    CHECK (share_employers = false OR age_band = 'adult' OR source = 'platform')
  );
  CREATE INDEX IF NOT EXISTS player_consents_player_idx ON player_consents (player_id, id);
`;

const COLUMNS = 'notice_version, recording, share_employers, age_band, locale, recorded_at, source';

// rows: oldest first.
export function consentState(rows, noticeVersion = NOTICE_VERSION) {
  const game = rows.filter((r) => r.source === 'game').at(-1) || null;
  const platform = rows.filter((r) => r.source === 'platform').at(-1) || null;
  const platformMinor = platform?.age_band === 'minor';
  const ageBand = platformMinor ? 'minor' : (game?.age_band ?? 'unknown');
  const given = Boolean(game && game.recording === true && game.notice_version === noticeVersion);
  const shareEmployers = Boolean(given && game.share_employers && ageBand === 'adult'
    && (!platform || platform.share_employers));
  return {
    needed: !given,
    recording: given,
    ageBand,
    shareEmployers,
    // Whether the sharing choice may be offered at all.
    shareAvailable: given && ageBand === 'adult' && (!platform || platform.share_employers),
    noticeVersion: game?.notice_version ?? null,
    recordedAt: game?.recorded_at ?? null,
  };
}

// Reads an age or sharing signal out of a platform's verified claims. The
// platforms do not send one today; these are the names we accept.
export function platformSignal(claims = {}) {
  const minor = claims.age_band === 'minor' || claims.is_minor === true;
  const noSharing = claims.share_employers === false;
  if (!minor && !noSharing && claims.age_band !== 'adult' && claims.share_employers !== true) return null;
  return { ageBand: minor ? 'minor' : claims.age_band === 'adult' ? 'adult' : 'unknown', shareEmployers: !minor && !noSharing };
}

export function createConsentRepository({ getPool, allowMemory = false }) {
  const memory = new Map(); // MOCK_MODE without a database (development only)

  async function history(playerId) {
    const pool = getPool();
    if (!pool) {
      if (allowMemory) return memory.get(playerId) || [];
      throw new Error('Storage unavailable.');
    }
    const q = await pool.query(`SELECT ${COLUMNS} FROM player_consents WHERE player_id = $1 ORDER BY id`, [playerId]);
    return q.rows;
  }

  async function append(playerId, row) {
    const pool = getPool();
    if (!pool) {
      if (!allowMemory) throw new Error('Storage unavailable.');
      memory.set(playerId, [...(memory.get(playerId) || []), { ...row, recorded_at: new Date() }]);
      return;
    }
    await pool.query(
      `INSERT INTO player_consents (player_id, notice_version, recording, share_employers, age_band, locale, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [playerId, row.notice_version, row.recording, row.share_employers, row.age_band, row.locale, row.source]
    );
  }

  const state = async (playerId) => consentState(await history(playerId));

  return {
    history,
    state,
    // The notice screen's answers. adult: true | false | null (not answered).
    async saveAnswer(playerId, { adult, shareEmployers, locale }) {
      const ageBand = adult === true ? 'adult' : adult === false ? 'minor' : 'unknown';
      await append(playerId, {
        notice_version: NOTICE_VERSION,
        recording: true,
        share_employers: ageBand === 'adult' && shareEmployers === true,
        age_band: ageBand,
        locale: LOCALES.includes(locale) ? locale : 'en',
        source: 'game',
      });
      return state(playerId);
    },
    // My data: the sharing switch. Returns null when it cannot be offered.
    async setSharing(playerId, share, locale) {
      const now = await state(playerId);
      if (now.needed || (share && !now.shareAvailable)) return null;
      const last = (await history(playerId)).filter((r) => r.source === 'game').at(-1);
      await append(playerId, {
        notice_version: NOTICE_VERSION,
        recording: true,
        share_employers: share === true,
        age_band: last.age_band,
        locale: LOCALES.includes(locale) ? locale : last.locale,
        source: 'game',
      });
      return state(playerId);
    },
    async applyPlatformSignal(playerId, signal) {
      if (!signal) return;
      const last = (await history(playerId)).filter((r) => r.source === 'platform').at(-1);
      if (last && last.age_band === signal.ageBand && last.share_employers === signal.shareEmployers) return;
      await append(playerId, {
        notice_version: NOTICE_VERSION,
        recording: false,
        share_employers: signal.shareEmployers,
        age_band: signal.ageBand,
        locale: 'en',
        source: 'platform',
      });
    },
    forget: (playerId) => { memory.delete(playerId); },
  };
}
