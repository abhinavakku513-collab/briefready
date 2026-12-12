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
 * Where each host puts the visitor's address. Each host sets its own marker variable.
 * - Render (RENDER): Cloudflare sets cf-connecting-ip and rejects requests that bring their own. It only appends
 *   to x-forwarded-for, so the first entry there can be forged to get a fresh limit.
 * - Railway (RAILWAY_ENVIRONMENT_NAME): x-real-ip is the header Railway documents for the client's address.
 * - Vercel and everything else: null = first x-forwarded-for entry. Vercel overwrites that header.
 * These headers are read only on the host that sets them; anywhere else a visitor could send them.
 */
function hostIpHeader(env) {
  if (env.RENDER) return 'cf-connecting-ip';
  if (env.RAILWAY_ENVIRONMENT_NAME) return 'x-real-ip';
  return null;
}

/**
 * The visitor's address, used as the rate-limit key; the socket address if the header is missing.
 * Run locally without a proxy, x-forwarded-for can be spoofed by the client; that is acceptable for a
 * best-effort limit.
 */
export function clientKey(req, env = process.env) {
  const value = req?.headers?.[hostIpHeader(env) ?? 'x-forwarded-for'];
  const first = String(Array.isArray(value) ? value[0] : value ?? '').split(',')[0].trim();
  return first || req?.socket?.remoteAddress || 'unknown';
}
