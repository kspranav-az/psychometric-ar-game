// Client view of the server session (GET /auth/me) and server status.
//
// /auth/me returns { user: { username, role, origin, eventId?, returnUrl? } }:
//   origin 'zeckathon' → contest run launched from Zeckathon (Back to Zeckathon)
//   origin 'zetheta'   → ZeTheta sign-in, practice play (Back to ZeTheta)
//   origin 'other'     → guest / local / legacy — no back button
// The server decides this from the session (RETURN_FLOW… A7); the client never
// builds a return URL itself.

let sessionPromise = null;

export function loadSession({ refresh = false } = {}) {
  if (!sessionPromise || refresh) {
    sessionPromise = fetch('/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data?.user ?? null)
      .catch(() => null);
  }
  return sessionPromise;
}

// A return link taken from the page URL (launch-error pages) is used only if
// it is https on the origin the server allows — never an open redirect.
export function isAllowedReturnUrl(url, allowedOrigin) {
  if (typeof url !== 'string' || !allowedOrigin) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && u.origin === allowedOrigin;
  } catch {
    return false;
  }
}

export function formatDuration(totalSeconds) {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds)) return '—';
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
