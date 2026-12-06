// =============================================================================
// Event Mode — Zeckathon return URL (RETURN_FLOW_AND_ACCOUNT_LINKING_REQUIREMENTS.md A1/A5)
// =============================================================================
// The launch token's optional `return_url` claim is where the "Back to
// Zeckathon" button goes. Defence in depth even though the token is signed:
//   ✓ absolute https URL, no userinfo, origin exactly ZECKATHON_RETURN_ORIGIN
//   ✓ kept byte-for-byte as given (never rebuilt) when valid
//   ✓ anything else → null (caller logs + uses the fallback = the origin itself)
// =============================================================================

export const DEFAULT_RETURN_ORIGIN = 'https://www.zeckathon.com';
const MAX_LENGTH = 2048;

// Normalise the configured origin; a malformed value falls back to the default.
export function normaliseReturnOrigin(configured, logger = console) {
  if (!configured) return DEFAULT_RETURN_ORIGIN;
  try {
    const u = new URL(configured);
    if (u.protocol !== 'https:') throw new Error('not https');
    return u.origin;
  } catch {
    logger.warn && logger.warn(`ZECKATHON_RETURN_ORIGIN "${configured}" is invalid — using ${DEFAULT_RETURN_ORIGIN}.`);
    return DEFAULT_RETURN_ORIGIN;
  }
}

export function validateReturnUrl(raw, allowedOrigin) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_LENGTH) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  if (u.origin !== allowedOrigin) return null;
  return raw;
}
