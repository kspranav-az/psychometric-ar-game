// =============================================================================
// Event Mode — In-memory sliding-window rate limiter (single-container deploy;
// decision 2026-12-03: in-memory is enough, no IP allowlist).
// =============================================================================

export function createRateLimiter({ windowMs, max }) {
  const hits = new Map(); // key → number[] of timestamps

  // Periodic cleanup so the map can't grow unbounded.
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, arr] of hits) {
      const kept = arr.filter((t) => t > cutoff);
      if (kept.length === 0) hits.delete(key);
      else hits.set(key, kept);
    }
  }, windowMs);
  timer.unref && timer.unref();

  return function limit(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const arr = (hits.get(key) || []).filter((t) => t > cutoff);
    if (arr.length >= max) {
      hits.set(key, arr);
      return false;
    }
    arr.push(now);
    hits.set(key, arr);
    return true;
  };
}

// Express middleware factory: 429 with Retry-After when the window is full.
export function rateLimitMiddleware(limiter, keyFn) {
  return (req, res, next) => {
    const key = keyFn(req);
    if (limiter(key)) return next();
    res.status(429).json({ success: false, error: 'Too many requests.' });
  };
}
