import { describe, it, expect } from 'vitest';
import { createRateLimiter, clientKey } from '../rateLimit.js';

/** A controllable clock. */
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

describe('createRateLimiter', () => {
  it('allows up to the limit, then blocks with a positive Retry-After', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000, now: c.now });
    expect(rl.check('a').ok).toBe(true);
    c.advance(1_000);
    expect(rl.check('a').ok).toBe(true);
    expect(rl.check('a').ok).toBe(true);
    const blocked = rl.check('a');
    expect(blocked.ok).toBe(false);
    // Oldest hit was at t0, so the slot frees at t0 + 60 s; we are at t0 + 1 s.
    expect(blocked.retryAfterSec).toBe(59);
  });

  it('recovers after the window (sliding, not fixed)', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 2, windowMs: 10_000, now: c.now });
    rl.check('a');
    c.advance(5_000);
    rl.check('a');
    expect(rl.check('a').ok).toBe(false);
    c.advance(5_000); // first hit is now exactly windowMs old: it drops out
    expect(rl.check('a').ok).toBe(true);
    expect(rl.check('a').ok).toBe(false); // second + third hits fill the window again
    c.advance(10_000);
    expect(rl.check('a').ok).toBe(true);
  });

  it('blocked requests do not extend the block', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 1, windowMs: 10_000, now: c.now });
    rl.check('a');
    for (let i = 0; i < 5; i++) { c.advance(1_000); expect(rl.check('a').ok).toBe(false); }
    c.advance(5_000);
    expect(rl.check('a').ok).toBe(true);
  });

  it('keeps separate keys separate', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 1, windowMs: 10_000, now: c.now });
    expect(rl.check('a').ok).toBe(true);
    expect(rl.check('a').ok).toBe(false);
    expect(rl.check('b').ok).toBe(true);
    expect(rl.check('b').ok).toBe(false);
  });

  it('prunes keys whose hits have all expired', () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 5, windowMs: 10_000, now: c.now });
    for (let i = 0; i < 50; i++) rl.check(`k${i}`);
    expect(rl.size()).toBe(50);
    c.advance(20_000);
    rl.check('fresh');
    expect(rl.size()).toBe(1);
  });

  it('defaults to 20 per 10 minutes', () => {
    const c = clock();
    const rl = createRateLimiter({ now: c.now });
    for (let i = 0; i < 20; i++) expect(rl.check('a').ok).toBe(true);
    const blocked = rl.check('a');
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(600);
  });
});

describe('clientKey', () => {
  const req = (headers, remoteAddress = '10.0.0.9') => ({ headers, socket: { remoteAddress } });

  it('prefers the first x-forwarded-for entry', () => {
    expect(clientKey(req({ 'x-forwarded-for': ' 203.0.113.5 , 10.0.0.1, 10.0.0.2' }))).toBe('203.0.113.5');
  });

  it('falls back to the socket address', () => {
    expect(clientKey(req({}))).toBe('10.0.0.9');
    expect(clientKey(req({ 'x-forwarded-for': '' }))).toBe('10.0.0.9');
  });

  it('never returns an empty key', () => {
    expect(clientKey({ headers: {} })).toBe('unknown');
  });

  describe('behind a host proxy', () => {
    const forged = { 'x-forwarded-for': '6.6.6.6, 203.0.113.5, 10.0.0.1' };

    it('Render: uses cf-connecting-ip, because the first x-forwarded-for entry can be forged there', () => {
      const env = { RENDER: 'true' };
      expect(clientKey(req({ ...forged, 'cf-connecting-ip': '203.0.113.5' }), env)).toBe('203.0.113.5');
    });

    it('Railway: uses x-real-ip', () => {
      const env = { RAILWAY_ENVIRONMENT_NAME: 'production' };
      expect(clientKey(req({ ...forged, 'x-real-ip': '203.0.113.5' }), env)).toBe('203.0.113.5');
    });

    it('Vercel: uses x-forwarded-for, which Vercel overwrites', () => {
      expect(clientKey(req({ 'x-forwarded-for': '203.0.113.5' }), { VERCEL: '1' })).toBe('203.0.113.5');
    });

    it('ignores cf-connecting-ip and x-real-ip where the host does not set them', () => {
      const headers = { 'cf-connecting-ip': '6.6.6.6', 'x-real-ip': '7.7.7.7', 'x-forwarded-for': '203.0.113.5' };
      expect(clientKey(req(headers), { VERCEL: '1' })).toBe('203.0.113.5');
      expect(clientKey(req(headers), {})).toBe('203.0.113.5');
    });

    it('on Render or Railway without the host header, uses the socket address, never x-forwarded-for', () => {
      expect(clientKey(req(forged), { RENDER: 'true' })).toBe('10.0.0.9');
      expect(clientKey(req(forged), { RAILWAY_ENVIRONMENT_NAME: 'production' })).toBe('10.0.0.9');
    });
  });
});
