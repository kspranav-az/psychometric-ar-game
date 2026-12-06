// =============================================================================
// Identity repository — external identities → internal `users` rows
// =============================================================================
// Two external identity providers feed this game:
//   • ZeTheta OIDC sign-in   (oauth.js callback)        → mapZethetaClaims
//   • Zeckathon launch token  (GET /auth/zeckathon)      → mapZeckathonClaims
//
// Each lives in its OWN slot on the row (RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md §3):
//   ZeTheta   → oidc_issuer / oidc_sub          (unique index users_oidc_unique)
//   Zeckathon → zeckathon_issuer / zeckathon_sub (unique index users_zeckathon_unique)
// so one account can hold both and neither sign-in overwrites the other.
//
// Rules:
//   ✓ lookup is always by (iss, sub) in the platform's slot first
//   ✓ email linking (both orders): unknown identity + email → the ONE account
//     with that email whose slot for this platform is empty AND which already
//     holds the other platform's identity → fill the empty slot
//   ✓ never overwrites a filled slot; never throws on a conflict (ambiguous or
//     lost race → new account)
//   ✓ never links onto password/local, legacy-handoff (company_user_id) or
//     non-student rows (D2 default) — neither platform verifies email
//   ✓ Zeckathon identities created before the slot split may still sit in the
//     oidc slot until the boot migration moves them; lookup also checks there
// =============================================================================

const UNIQUE_VIOLATION = '23505';

const SLOTS = {
  zetheta: { iss: 'oidc_issuer', sub: 'oidc_sub', other: 'zeckathon' },
  zeckathon: { iss: 'zeckathon_issuer', sub: 'zeckathon_sub', other: 'zetheta' },
};

function displayName(claims, email, sub) {
  const raw = claims.name || claims.preferred_username
    || (email ? email.split('@')[0] : `user-${String(sub).slice(0, 24)}`);
  return String(raw).slice(0, 255);
}

function normaliseClaims(claims) {
  const issuer = typeof claims.iss === 'string' ? claims.iss : '';
  const sub = claims.sub === undefined || claims.sub === null ? '' : String(claims.sub);
  if (!issuer || !sub) throw new Error('identity claims missing iss/sub');
  const email = typeof claims.email === 'string' && claims.email.trim().length > 0
    ? claims.email.trim()
    : null;
  return { issuer, sub, email, username: displayName(claims, email, sub) };
}

export function createIdentityRepository({ getPool, logger = console }) {
  function db() {
    const pool = getPool();
    if (!pool) throw new Error('Database unavailable.');
    return pool;
  }

  async function findByIdentity(platform, issuer, sub) {
    const slot = SLOTS[platform];
    const legacy = platform === 'zeckathon'
      ? ' OR (oidc_issuer = $1 AND oidc_sub = $2 AND zeckathon_issuer IS NULL)'
      : '';
    const result = await db().query(
      `SELECT username, role FROM users
        WHERE (${slot.iss} = $1 AND ${slot.sub} = $2)${legacy}
        LIMIT 1`,
      [issuer, sub]
    );
    return result.rows[0] || null;
  }

  async function touch(username) {
    await db().query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE username = $1', [username]);
  }

  // B2: the single account this identity may be linked onto, or null.
  async function findLinkCandidate(platform, email) {
    const slot = SLOTS[platform];
    const other = SLOTS[slot.other];
    const result = await db().query(
      `SELECT username, role FROM users
        WHERE lower(email) = lower($1)
          AND ${slot.iss} IS NULL
          AND ${other.iss} IS NOT NULL
          AND password IS NULL
          AND company_user_id IS NULL
          AND role = 'student'
        ORDER BY created_at
        LIMIT 2`,
      [email]
    );
    if (result.rows.length > 1) {
      logger.warn && logger.warn(`identity: ${result.rows.length}+ ${slot.other} accounts share an email — not linking ${platform} (new account instead).`);
      return null;
    }
    return result.rows[0] || null;
  }

  // Fill the empty slot; null if it was filled meanwhile or the identity is
  // already on another row (concurrent sign-in) — the caller then re-resolves.
  async function fillSlot(platform, username, issuer, sub) {
    const slot = SLOTS[platform];
    try {
      const result = await db().query(
        `UPDATE users SET ${slot.iss} = $2, ${slot.sub} = $3, last_login_at = CURRENT_TIMESTAMP
          WHERE username = $1 AND ${slot.iss} IS NULL
          RETURNING username, role`,
        [username, issuer, sub]
      );
      return result.rows[0] || null;
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) return null;
      throw err;
    }
  }

  async function insertRow(platform, { username, issuer, sub, email }) {
    const slot = SLOTS[platform];
    return db().query(
      `INSERT INTO users (username, password, ${slot.iss}, ${slot.sub}, email, role, last_login_at)
       VALUES ($1, NULL, $2, $3, $4, 'student', CURRENT_TIMESTAMP)
       ON CONFLICT (username) DO NOTHING
       RETURNING username, role`,
      [username, issuer, sub, email]
    );
  }

  // New account for this identity. Username collisions fall back to a
  // sub-suffixed name; a concurrent insert of the same identity resolves to it.
  async function createAccount(platform, identity) {
    try {
      let result = await insertRow(platform, identity);
      if (result.rows.length > 0) return result.rows[0];
      result = await insertRow(platform, { ...identity, username: `${identity.username} (${identity.sub})`.slice(0, 255) });
      if (result.rows.length > 0) return result.rows[0];
      throw new Error(`Could not allocate username for ${identity.issuer}#${identity.sub}`);
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) {
        const again = await findByIdentity(platform, identity.issuer, identity.sub);
        if (again) return again;
      }
      throw err;
    }
  }

  async function mapClaims(platform, claims) {
    const identity = normaliseClaims(claims);
    const existing = await findByIdentity(platform, identity.issuer, identity.sub);
    if (existing) {
      await touch(existing.username);
      return existing;
    }
    if (identity.email) {
      const candidate = await findLinkCandidate(platform, identity.email);
      if (candidate) {
        const linked = await fillSlot(platform, candidate.username, identity.issuer, identity.sub);
        if (linked) {
          logger.log && logger.log(`identity: linked ${platform} identity to existing account "${linked.username}" by email`);
          return linked;
        }
        const raced = await findByIdentity(platform, identity.issuer, identity.sub);
        if (raced) return raced;
      }
    }
    const created = await createAccount(platform, identity);
    logger.log && logger.log(`identity: new ${platform} account "${created.username}"`);
    return created;
  }

  // B3: practice results go to ZeTheta only for accounts holding a ZeTheta
  // identity, and always with the ZeTheta sub (never the Zeckathon one).
  async function getZethetaIdentity(username, zethetaIssuer) {
    const result = await db().query(
      'SELECT oidc_issuer, oidc_sub FROM users WHERE username = $1',
      [username]
    );
    const row = result.rows[0];
    if (!row || !row.oidc_sub || row.oidc_issuer !== zethetaIssuer) return null;
    return { issuer: row.oidc_issuer, sub: row.oidc_sub };
  }

  return {
    mapZethetaClaims: (claims) => mapClaims('zetheta', claims),
    mapZeckathonClaims: (claims) => mapClaims('zeckathon', claims),
    getZethetaIdentity,
  };
}

// Boot migration (additive, idempotent): the Zeckathon slot, plus moving
// Zeckathon identities that the pre-split code stored in the oidc slot.
// Rows whose Zeckathon identity already exists in the new slot are left alone.
export async function migrateIdentitySlots(pool, { zeckathonIssuer, logger = console }) {
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS zeckathon_issuer TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS zeckathon_sub TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS users_zeckathon_unique ON users (zeckathon_issuer, zeckathon_sub);
  `);
  if (!zeckathonIssuer) return 0;
  const moved = await pool.query(
    `UPDATE users u
        SET zeckathon_issuer = u.oidc_issuer, zeckathon_sub = u.oidc_sub,
            oidc_issuer = NULL, oidc_sub = NULL
      WHERE u.oidc_issuer = $1
        AND u.zeckathon_issuer IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM users d WHERE d.zeckathon_issuer = u.oidc_issuer AND d.zeckathon_sub = u.oidc_sub
        )
      RETURNING u.username`,
    [zeckathonIssuer]
  );
  if (moved.rows.length > 0) {
    logger.log && logger.log(`✅ Identity slots: moved ${moved.rows.length} Zeckathon identit${moved.rows.length === 1 ? 'y' : 'ies'} out of the oidc slot.`);
  }
  return moved.rows.length;
}
