// =============================================================================
// Identity repository — external identities → internal `users` rows
// =============================================================================
// Two external identity providers feed this game:
//   • ZeTheta OIDC sign-in   (oauth.js callback)        → mapZethetaClaims
//   • Zeckathon launch token  (GET /auth/zeckathon)      → mapZeckathonClaims
//
// Rules (RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md §3, Phase 1):
//   ✓ lookup is always by (iss, sub) first
//   ✓ never throws on an identity conflict — a conflicting sign-in gets a new
//     account instead of an error page (the old link-on-email path threw, which
//     locked cross-platform players out)
//   ✓ never links onto password/local, legacy-handoff or non-student rows
//
// Phase 1 keeps the single `oidc_issuer/oidc_sub` slot, which can hold only one
// platform per row, so no email linking happens yet (two accounts per person
// until Phase 3 adds the second slot).
// =============================================================================

const UNIQUE_VIOLATION = '23505';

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

  async function findByIdentity(issuer, sub) {
    const result = await db().query(
      'SELECT username, role FROM users WHERE oidc_issuer = $1 AND oidc_sub = $2',
      [issuer, sub]
    );
    return result.rows[0] || null;
  }

  async function touch(username) {
    await db().query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE username = $1', [username]);
  }

  async function insertRow({ username, issuer, sub, email }) {
    return db().query(
      `INSERT INTO users (username, password, oidc_issuer, oidc_sub, email, role, last_login_at)
       VALUES ($1, NULL, $2, $3, $4, 'student', CURRENT_TIMESTAMP)
       ON CONFLICT (username) DO NOTHING
       RETURNING username, role`,
      [username, issuer, sub, email]
    );
  }

  // New account for this identity. Username collisions fall back to a
  // sub-suffixed name; a concurrent insert of the same identity resolves to it.
  async function createAccount(identity) {
    try {
      let result = await insertRow(identity);
      if (result.rows.length > 0) return result.rows[0];
      result = await insertRow({ ...identity, username: `${identity.username} (${identity.sub})`.slice(0, 255) });
      if (result.rows.length > 0) return result.rows[0];
      throw new Error(`Could not allocate username for ${identity.issuer}#${identity.sub}`);
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) {
        const again = await findByIdentity(identity.issuer, identity.sub);
        if (again) return again;
      }
      throw err;
    }
  }

  async function mapClaims(platform, claims) {
    const identity = normaliseClaims(claims);
    const existing = await findByIdentity(identity.issuer, identity.sub);
    if (existing) {
      await touch(existing.username);
      return existing;
    }
    const created = await createAccount(identity);
    logger.log && logger.log(`identity: new ${platform} account "${created.username}" (no link)`);
    return created;
  }

  return {
    mapZethetaClaims: (claims) => mapClaims('zetheta', claims),
    mapZeckathonClaims: (claims) => mapClaims('zeckathon', claims),
  };
}
