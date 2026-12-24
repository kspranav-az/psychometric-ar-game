// =============================================================================
// Auth Module — Session layer (ported from promptwars/src/auth, plain JS)
// =============================================================================
// Signed HTTP-only cookie sessions backed by Redis (or in-memory for local dev).
//
// Cookie value: {sessionId}.{hmacSha256(sessionId, SESSION_SECRET)} (base64url)
// Session ID: 32 random bytes, hex-encoded. Sliding expiry on every read.
//
// Exports:
//   signCookieValue / verifySignedCookieValue — cookie sign/verify helpers
//   InMemorySessionStore — local dev fallback (no Redis)
//   RedisSessionStore    — ioredis-backed (key prefix auth:session:, PX expiry)
//   SessionService       — read/create/destroy sessions, cookie read/write
// =============================================================================

import { randomBytes, createHmac } from 'crypto';

const COOKIE_SEPARATOR = '.';

// ── Cookie sign / verify helpers ─────────────────────────────────────────────

export function signCookieValue(sessionId, secret) {
  const sig = createHmac('sha256', secret).update(sessionId).digest('base64url');
  return `${sessionId}${COOKIE_SEPARATOR}${sig}`;
}

export function verifySignedCookieValue(value, secret) {
  if (typeof value !== 'string') return null;
  const separatorIndex = value.indexOf(COOKIE_SEPARATOR);
  if (separatorIndex <= 0) return null;

  const sessionId = value.substring(0, separatorIndex);
  const givenSig = value.substring(separatorIndex + 1);
  if (!sessionId || !givenSig) return null;

  const expectedSig = createHmac('sha256', secret).update(sessionId).digest('base64url');

  const given = Buffer.from(givenSig);
  const expected = Buffer.from(expectedSig);
  if (given.length !== expected.length || !timingSafeEqualBuffers(given, expected)) return null;

  return sessionId;
}

function timingSafeEqualBuffers(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a[i] ^ b[i];
  }
  return result === 0;
}

// ── In-Memory Session Store (local dev fallback, mirrors promptwars) ─────────

export class InMemorySessionStore {
  constructor(cleanupIntervalMs = 300_000) {
    this.store = new Map();
    this.cleanupTimer = setInterval(() => this.cleanup(), cleanupIntervalMs);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  async get(sessionId) {
    const entry = this.store.get(sessionId);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.store.delete(sessionId);
      return null;
    }
    return entry.data;
  }

  async set(sessionId, data, maxAgeMs) {
    this.store.set(sessionId, { data, expiresAt: Date.now() + maxAgeMs });
  }

  async delete(sessionId) {
    this.store.delete(sessionId);
  }

  async touch(sessionId, maxAgeMs) {
    const entry = this.store.get(sessionId);
    if (entry) {
      entry.expiresAt = Date.now() + maxAgeMs;
    }
  }

  async keyExists(sessionId) {
    return this.store.has(sessionId);
  }

  dispose() {
    clearInterval(this.cleanupTimer);
    this.store.clear();
  }

  cleanup() {
    const now = Date.now();
    for (const [id, entry] of this.store.entries()) {
      if (entry.expiresAt < now) this.store.delete(id);
    }
  }
}

// ── Redis Session Store ──────────────────────────────────────────────────────

export class RedisSessionStore {
  constructor(redis) {
    this.redis = redis;
    this.prefix = 'auth:session:';
  }

  async get(sessionId) {
    const raw = await this.redis.get(this.prefix + sessionId);
    return raw ? JSON.parse(raw) : null;
  }

  async set(sessionId, data, maxAgeMs) {
    await this.redis.set(this.prefix + sessionId, JSON.stringify(data), 'PX', maxAgeMs);
  }

  async delete(sessionId) {
    await this.redis.del(this.prefix + sessionId);
  }

  async touch(sessionId, maxAgeMs) {
    await this.redis.pexpire(this.prefix + sessionId, maxAgeMs);
  }

  async keyExists(sessionId) {
    const result = await this.redis.exists(this.prefix + sessionId);
    return result === 1;
  }

  // Test/ops helper: remaining TTL in ms (-2 = missing, -1 = no expiry)
  async pttl(sessionId) {
    return this.redis.pttl(this.prefix + sessionId);
  }
}

// ── Session Service ──────────────────────────────────────────────────────────

export class SessionService {
  /**
   * @param {object} store      SessionStore implementation
   * @param {object} config     { name, secret, maxAgeMs, secure, sameSite, domain, path }
   * @param {object} [logger]   console-compatible logger
   */
  constructor(store, config, logger = console) {
    this.store = store;
    this.config = config;
    this.logger = logger;
  }

  // Reads and validates the session cookie. Slides Redis TTL and re-writes the
  // browser cookie on every read. Returns session data or null.
  async readSession(req, res) {
    const cookieValue = readCookie(req, this.config.name);
    if (!cookieValue) return null;

    const sessionId = verifySignedCookieValue(cookieValue, this.config.secret);
    if (!sessionId) {
      this.logger.warn('Invalid session cookie signature detected.');
      return null;
    }

    const session = await this.store.get(sessionId);
    if (!session) return null;

    await this.store.touch(sessionId, this.config.maxAgeMs);

    if (res) {
      this.writeCookie(res, signCookieValue(sessionId, this.config.secret));
    }

    return session;
  }

  // Creates a new session (invalidating any existing one) and writes the cookie.
  async createSession(req, res, user) {
    // Session fixation prevention: invalidate any existing session first
    const existingCookie = readCookie(req, this.config.name);
    if (existingCookie) {
      const existingId = verifySignedCookieValue(existingCookie, this.config.secret);
      if (existingId) await this.store.delete(existingId);
    }

    const sessionId = randomBytes(32).toString('hex');
    const now = Date.now();

    const sessionData = {
      user,
      createdAt: now,
      lastAccessedAt: now,
    };

    await this.store.set(sessionId, sessionData, this.config.maxAgeMs);
    this.writeCookie(res, signCookieValue(sessionId, this.config.secret));
    this.logger.debug && this.logger.debug(`Session created for user: ${user.username}`);
  }

  // Destroys the current session and clears the cookie.
  async destroySession(req, res) {
    const cookieValue = readCookie(req, this.config.name);
    if (cookieValue) {
      const sessionId = verifySignedCookieValue(cookieValue, this.config.secret);
      if (sessionId) {
        await this.store.delete(sessionId);
      }
    }
    clearCookie(res, this.config);
  }

  // Returns the authenticated user from the current session, or null.
  async getUser(req, res) {
    const session = await this.readSession(req, res);
    const user = session?.user ?? null;
    // Guest sessions from before guest ids have no owner for consent or data:
    // the guest simply enters a name again.
    if (user?.role === 'guest' && !user.guestId) return null;
    return user;
  }

  writeCookie(res, value) {
    const { name, maxAgeMs, secure, sameSite, domain, path } = this.config;
    const parts = [
      `${name}=${encodeURIComponent(value)}`,
      'HttpOnly',
      `SameSite=${sameSite}`,
      `Path=${path}`,
      `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    ];
    if (secure) parts.push('Secure');
    if (domain) parts.push(`Domain=${domain}`);
    const existing = res.getHeader('Set-Cookie');
    if (!existing) {
      res.setHeader('Set-Cookie', parts.join('; '));
    } else if (Array.isArray(existing)) {
      res.setHeader('Set-Cookie', [...existing, parts.join('; ')]);
    } else {
      res.setHeader('Set-Cookie', [existing, parts.join('; ')]);
    }
  }
}

function clearCookie(res, config) {
  const parts = [
    `${config.name}=`,
    'HttpOnly',
    `SameSite=${config.sameSite}`,
    `Path=${config.path}`,
    'Max-Age=0',
  ];
  if (config.secure) parts.push('Secure');
  if (config.domain) parts.push(`Domain=${config.domain}`);
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', parts.join('; '));
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, parts.join('; ')]);
  } else {
    res.setHeader('Set-Cookie', [existing, parts.join('; ')]);
  }
}

function readCookie(req, name) {
  const cookieHeader = req.headers['cookie'];
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.substring(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(pair.substring(idx + 1).trim());
    }
  }
  return undefined;
}
