// In-memory sliding-window rate limiter for the API (ARCHITECTURE §3: 429 + Retry-After).
//
// BEST-EFFORT ONLY. Serverless instances (Vercel functions) do not share memory: each warm instance keeps its
// own counts, and a cold start begins at zero. So a visitor can get more than `limit` requests through.
// This protects against casual abuse, not a determined attacker. A monthly spend limit must ALSO be set in
// the Anthropic console, which is the real cost ceiling.

/**
 * @param {{limit?: number, windowMs?: number, now?: () => number}} [opts]
 * @returns {{check(key: string): {ok: boolean, retryAfterSec: number}, size(): number}}
 */
export function createRateLimiter({ limit = 20, windowMs = 600_000, now = Date.now } = {}) {
  /** key → ascending timestamps of allowed requests inside the window */
  const hits = new Map();
  let lastSweep = now();

  function sweep(t) {
    for (const [key, times] of hits) {
      if (!times.length || times[times.length - 1] <= t - windowMs) hits.delete(key);
    }
    lastSweep = t;
  }

  return {
    check(key) {
      const t = now();
      if (t - lastSweep >= windowMs) sweep(t);
      const times = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
      if (times.length >= limit) {
        hits.set(key, times);
        // The oldest hit leaves the window at times[0] + windowMs. Blocked requests are not recorded.
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil((times[0] + windowMs - t) / 1000)) };
      }
      times.push(t);
      hits.set(key, times);
      return { ok: true, retryAfterSec: 0 };
    },
    /** Number of keys currently tracked (for tests). */
    size() {
      return hits.size;
    },
  };
}

/**
 * The visitor's address: first x-forwarded-for entry (set by Vercel and most proxies), else the socket address.
 * Run locally without a proxy, x-forwarded-for can be spoofed by the client; that is acceptable for a
 * best-effort limit.
 */
export function clientKey(req) {
  const xff = req?.headers?.['x-forwarded-for'];
  const first = String(Array.isArray(xff) ? xff[0] : xff ?? '').split(',')[0].trim();
  return first || req?.socket?.remoteAddress || 'unknown';
}
