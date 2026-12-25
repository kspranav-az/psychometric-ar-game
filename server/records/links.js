// Record links: /r/<recordId>.<signature>. A link belongs to one record and
// works only while the page's consent check passes (pages.js).
import { createHmac, timingSafeEqual } from 'crypto';

const sign = (recordId, secret) => createHmac('sha256', `record-link:${secret}`).update(recordId).digest('base64url');

export const linkToken = (recordId, secret) => `${recordId}.${sign(recordId, secret)}`;

// The record id in a token this server signed, otherwise null.
export function readLinkToken(token, secret) {
  const dot = String(token).lastIndexOf('.');
  if (dot < 1) return null;
  const recordId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(recordId, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? recordId : null;
}
