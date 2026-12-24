// =============================================================================
// Who a run belongs to, and the name other people see
// =============================================================================
// player_id:
//   u:<username>  an account (usernames are unique and never change)
//   g:<uuid>      a guest. The typed name is NOT an identity: two guests can
//                 type the same name, or the name of a real account.
//
// A guest gets the same id again on the same device under the same name,
// through a signed HTTP-only cookie. A different name on the same device is a
// different guest, so nobody inherits someone else's consent or age answer.
// =============================================================================

import { createHmac, randomUUID, createHash } from 'crypto';
import { signCookieValue, verifySignedCookieValue } from '../auth/session.js';

export const GUEST_COOKIE = 'escape.guest';
const MAX_GUESTS_PER_DEVICE = 8;

export function playerIdOf(user) {
  if (!user) return null;
  if (user.role === 'guest') return user.guestId ? `g:${user.guestId}` : null;
  return `u:${user.username}`;
}

const HANDLE_WORDS = [
  'Orion', 'Comet', 'Nova', 'Lyra', 'Vega', 'Atlas', 'Pulsar', 'Quasar', 'Rigel', 'Altair', 'Zenith', 'Apollo',
  'Cosmo', 'Draco', 'Phoenix', 'Hydra', 'Cygnus', 'Mira', 'Titan', 'Europa', 'Callisto', 'Juno', 'Ceres', 'Pallas',
  'Kepler', 'Halley', 'Meteor', 'Nebula', 'Solstice', 'Aurora', 'Equinox', 'Polaris',
];

// Display handle for public pages (contest standings). Derived, so nothing
// extra is stored; it says nothing about the name or email behind it.
export function handleFor(playerId, secret) {
  const h = createHmac('sha256', `handle:${secret}`).update(String(playerId)).digest();
  return `${HANDLE_WORDS[h[0] % HANDLE_WORDS.length]}-${String(h.readUInt32BE(1) % 100000).padStart(5, '0')}`;
}

// The name printed on the player's own record: never an email address.
export function displayNameFor(username, playerId, secret) {
  const name = String(username || '').trim();
  return !name || name.includes('@') ? handleFor(playerId, secret) : name;
}

const nameKey = (name) => createHash('sha256').update(String(name).trim().toLowerCase()).digest('hex').slice(0, 16);

function readGuests(req, secret) {
  const raw = (req.headers.cookie || '').split(';').map((c) => c.trim())
    .find((c) => c.startsWith(`${GUEST_COOKIE}=`));
  if (!raw) return [];
  try {
    const payload = verifySignedCookieValue(decodeURIComponent(raw.slice(GUEST_COOKIE.length + 1)), secret);
    if (!payload) return [];
    const list = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Array.isArray(list) ? list.filter((g) => typeof g?.id === 'string' && typeof g?.n === 'string') : [];
  } catch {
    return [];
  }
}

function writeGuests(res, guests, { secret, secure, maxAgeSeconds }) {
  const payload = Buffer.from(JSON.stringify(guests)).toString('base64url');
  const parts = [
    `${GUEST_COOKIE}=${encodeURIComponent(signCookieValue(payload, secret))}`,
    'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${guests.length ? maxAgeSeconds : 0}`,
  ];
  if (secure) parts.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', existing ? [].concat(existing, parts.join('; ')) : [parts.join('; ')]);
}

export function createGuestIdentity(config) {
  return {
    // The guest id for this name on this device (new or remembered).
    resolve(req, res, name) {
      const guests = readGuests(req, config.secret);
      const n = nameKey(name);
      const known = guests.find((g) => g.n === n);
      const id = known?.id ?? randomUUID();
      const next = [{ id, n }, ...guests.filter((g) => g.id !== id)].slice(0, MAX_GUESTS_PER_DEVICE);
      writeGuests(res, next, config);
      return id;
    },
    forget(req, res, guestId) {
      writeGuests(res, readGuests(req, config.secret).filter((g) => g.id !== guestId), config);
    },
  };
}
