import { describe, it, expect, beforeAll, afterAll, afterEach, onTestFinished, vi } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../../server/server.js';
import { createAnalyzeHandler, MODEL_FAILED_NOTE, DAILY_CAP_NOTE } from '../analyze.js';
import { createRateLimiter } from '../../lib/rateLimit.js';
import { getExtractor as realGetExtractor } from '../../lib/extract/index.js';
import { ProviderError } from '../../lib/extract/errors.js';
import { SchemaError } from '../../lib/schema.js';
import { T01 } from '../../lib/__tests__/fixtures.js';

// Top-level keys of the 200 response in docs/engineering/ARCHITECTURE.md §3.
const CONTRACT_KEYS = ['requestText', 'projectType', 'detection', 'items', 'vagueTerms', 'questions', 'readiness', 'warnings', 'meta'];

/** Start a server on a free port; returns {url, close}. */
async function start(opts) {
  const server = createServer(opts);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const postJson = (url, body) =>
  fetch(`${url}/api/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** Offline rule-based extraction, but reporting itself as a model provider (no network). */
const fakeModel = () => ({ ...realGetExtractor({}), name: 'anthropic', model: 'test-model', usedFallback: false });
const offlineOnly = () => realGetExtractor({ LLM_PROVIDER: 'fake' });

/** Send a raw HTTP request line, so the path reaches the server exactly as written. */
function rawGet(port, path) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      sock.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
    });
    let data = '';
    sock.setEncoding('utf8');
    sock.on('data', (d) => { data += d; });
    sock.on('end', () => resolve(data));
    sock.on('error', reject);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('server with the default handlers (offline provider)', () => {
  let srv;
  beforeAll(async () => {
    vi.stubEnv('LLM_PROVIDER', 'fake');
    vi.stubEnv('RATE_LIMIT', '1000');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    srv = await start();
  });
  afterAll(async () => {
    await srv.close();
    vi.unstubAllEnvs();
  });

  it('POST T01 → 200 with every contract key and 10 items', async () => {
    const res = await postJson(srv.url, { text: T01 });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    for (const k of CONTRACT_KEYS) expect(body).toHaveProperty(k);
    expect(body.requestText).toBe(T01);
    expect(body.items).toHaveLength(10);
    expect(body.meta.provider).toBe('fake');
  });

  it('detects the project type and returns verified detection reasons', async () => {
    const text = 'We need an Android app for our gym, on the Play Store.';
    const body = await (await postJson(srv.url, { text })).json();
    expect(body.projectType).toBe('mobile_app');
    expect(body.detection).toMatchObject({ detected: 'mobile_app', overridden: false });
    for (const r of body.detection.reasons) expect(text.slice(r.span.start, r.span.end)).toBe(r.quote);
  });

  it('projectType override beats detection', async () => {
    const res = await postJson(srv.url, { text: T01, projectType: 'restaurant' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.projectType).toBe('restaurant');
    expect(body.detection).toMatchObject({ detected: 'website', overridden: true });
    expect(body.items).toHaveLength(10);
    expect(body.items[0].id).toBe('pages');
  });

  it('projectType null or absent means "detect"', async () => {
    const body = await (await postJson(srv.url, { text: T01, projectType: null })).json();
    expect(body.projectType).toBe('website');
  });

  it.each(['shop', 'Website', 7, ['website'], { type: 'website' }])('bad projectType %j → 400 with the validation error', async (bad) => {
    const res = await postJson(srv.url, { text: T01, projectType: bad });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('projectType must be one of: website, mobile_app, branding, restaurant, generic.');
  });

  it('GET /api/analyze → 405 with an Allow header', async () => {
    const res = await fetch(`${srv.url}/api/analyze`);
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
    expect((await res.json()).error).toBeTruthy();
  });

  it('empty text → 400', async () => {
    const res = await postJson(srv.url, { text: '   ' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Paste a client request first.');
  });

  it('3,001 words → 400', async () => {
    const res = await postJson(srv.url, { text: Array(3001).fill('word').join(' ') });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/3,001 words/);
  });

  it('invalid JSON → 400', async () => {
    const res = await postJson(srv.url, '{"text": "Build a site",');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/JSON/);
    expect(JSON.stringify(body)).not.toMatch(/Build a site/);
  });

  it('120 KB body → 413', async () => {
    const res = await postJson(srv.url, { text: 'a'.repeat(120 * 1024) });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBeTruthy();
  });

  it('GET /api/health → ok', async () => {
    const res = await fetch(`${srv.url}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, provider: 'fake', model: 'rule-based', offline: true });
  });

  it('unknown /api path → 404 JSON', async () => {
    const res = await fetch(`${srv.url}/api/nope`);
    expect(res.status).toBe(404);
  });

  it('does not log the request text', async () => {
    const secret = 'Zanzibar-Quokka-7731';
    const lines = [];
    const capture = (...args) => { lines.push(args.map(String).join(' ')); };
    for (const m of ['log', 'info', 'warn', 'error', 'debug']) vi.spyOn(console, m).mockImplementation(capture);
    const res = await postJson(srv.url, { text: `We need a modern website for ${secret} by June.` });
    expect(res.status).toBe(200);
    expect(lines.some((l) => l.startsWith('analyze status=200'))).toBe(true);
    expect(lines.join('\n')).not.toContain(secret);
  });
});

describe('static files from web/dist', () => {
  let srv;
  beforeAll(async () => { srv = await start(); });
  afterAll(() => srv.close());

  it('path traversal over a raw socket does not return package.json', async () => {
    for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/assets/../../package.json']) {
      const raw = await rawGet(srv.port, p);
      expect(raw).not.toContain('"name": "briefready"');
      expect(raw).not.toContain('"devDependencies"');
      expect(raw).not.toMatch(/^HTTP\/1\.1 200/);
    }
  });

  it('unknown paths fall back to index.html', async () => {
    const res = await fetch(`${srv.url}/some/client/route`);
    // web/dist only exists after `npm run build`; without it the fallback is a 404.
    if (res.status === 200) {
      expect(res.headers.get('content-type')).toMatch(/^text\/html/);
      expect(await res.text()).toMatch(/<html/i);
    } else {
      expect(res.status).toBe(404);
    }
  });
});

describe('static file caching', () => {
  it('caches hashed assets for a year, but not files with fixed names (index.html, favicon.svg)', async () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefready-dist-'));
    fs.mkdirSync(path.join(distDir, 'assets'));
    fs.writeFileSync(path.join(distDir, 'index.html'), '<html></html>');
    fs.writeFileSync(path.join(distDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    fs.writeFileSync(path.join(distDir, 'assets', 'index-abc123.js'), '');
    const srv = await start({ distDir });
    try {
      const cacheOf = async (p) => (await fetch(srv.url + p)).headers.get('cache-control');
      expect(await cacheOf('/assets/index-abc123.js')).toMatch(/immutable/);
      expect(await cacheOf('/')).toBe('no-cache');
      expect(await cacheOf('/favicon.svg')).toBe('no-cache');
      expect((await fetch(`${srv.url}/favicon.svg`)).headers.get('content-type')).toBe('image/svg+xml');
    } finally {
      await srv.close();
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  });
});

describe('createAnalyzeHandler with injected dependencies', () => {
  let srv;
  afterEach(async () => { if (srv) await srv.close(); srv = null; });
  beforeAll(() => { vi.stubEnv('LLM_PROVIDER', 'fake'); });
  afterAll(() => { vi.unstubAllEnvs(); });

  const serve = async (deps) => {
    srv = await start({ analyzeHandler: createAnalyzeHandler({ limiter: createRateLimiter({ limit: 1000 }), ...deps }) });
    return srv;
  };

  it('ProviderError from the model → 200 from the offline fallback with a warning', async () => {
    const logs = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => logs.push(a.join(' ')));
    const failing = () => ({
      name: 'anthropic', model: 'test-model', usedFallback: false,
      extract: async () => { throw new ProviderError('Provider failed (status 529).', { status: 529 }); },
      retry: async () => { throw new Error('not reached'); },
    });
    const { url } = await serve({ getExtractor: failing });
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.meta.provider).toBe('fake');
    expect(body.items).toHaveLength(10);
    expect(body.warnings.some((w) => w.includes('model service failed'))).toBe(true);
    expect(body.warnings).toContain(MODEL_FAILED_NOTE);
    expect(logs).toContain('analyze model_failed=ProviderError, using offline fallback');
  });

  it('SchemaError from the model also falls back', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bad = () => ({ ...fakeModel(), extract: async () => { throw new SchemaError('bad output'); } });
    const { url } = await serve({ getExtractor: bad });
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(200);
    expect((await res.json()).warnings).toContain(MODEL_FAILED_NOTE);
  });

  it('offline run that also fails → 502', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const failing = () => ({ ...fakeModel(), extract: async () => { throw new ProviderError('down'); } });
    const brokenOffline = () => ({ ...offlineOnly(), extract: async () => { throw new SchemaError('broken'); } });
    const { url } = await serve({ getExtractor: failing, getOfflineExtractor: brokenOffline });
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'The analysis failed. Please try again.' });
  });

  it('a failing offline extractor (no model involved) → 502, not a second offline run', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let calls = 0;
    const broken = () => ({ ...offlineOnly(), extract: async () => { calls += 1; throw new SchemaError('broken'); } });
    const { url } = await serve({ getExtractor: broken, getOfflineExtractor: broken });
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(502);
    expect(calls).toBe(1);
  });

  it('unexpected error → 500 "Something went wrong." without details', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const boom = () => ({ ...fakeModel(), extract: async () => { throw new TypeError(`secret ${T01}`); } });
    const { url } = await serve({ getExtractor: boom });
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'Something went wrong.' });
    expect(text).not.toContain(T01);
  });

  it('limiter with limit 2 → third request 429 with Retry-After', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { url } = await serve({ getExtractor: offlineOnly, limiter: createRateLimiter({ limit: 2 }) });
    expect((await postJson(url, { text: T01 })).status).toBe(200);
    expect((await postJson(url, { text: T01 })).status).toBe(200);
    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      error: 'Too many requests from your connection. Please wait a few minutes and try again.',
    });
  });

  it('dailyCap 1 → the second model request is served offline with a warning', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let modelCalls = 0;
    const counted = () => {
      const ex = fakeModel();
      return { ...ex, extract: async (args) => { modelCalls += 1; return ex.extract(args); } };
    };
    const { url } = await serve({ getExtractor: counted, dailyCap: 1 });
    const first = await (await postJson(url, { text: T01 })).json();
    expect(first.meta.provider).toBe('anthropic');
    expect(first.warnings.join(' ')).not.toMatch(/daily model limit/);

    const res = await postJson(url, { text: T01 });
    expect(res.status).toBe(200);
    const second = await res.json();
    expect(second.meta.provider).toBe('fake');
    expect(second.warnings.some((w) => w.includes('daily model limit'))).toBe(true);
    expect(second.warnings).toContain(DAILY_CAP_NOTE);
    expect(modelCalls).toBe(1);
  });

  it('daily cap resets on a new UTC day', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let t = Date.UTC(2026, 11, 11, 23, 59);
    const { url } = await serve({ getExtractor: fakeModel, dailyCap: 1, now: () => t });
    expect((await (await postJson(url, { text: T01 })).json()).meta.provider).toBe('anthropic');
    expect((await (await postJson(url, { text: T01 })).json()).meta.provider).toBe('fake');
    t = Date.UTC(2026, 11, 12, 0, 1);
    expect((await (await postJson(url, { text: T01 })).json()).meta.provider).toBe('anthropic');
  });

  it('copies extractor usage into meta.usage', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const withUsage = () => ({ ...fakeModel(), usage: { input_tokens: 120, output_tokens: 45 } });
    const { url } = await serve({ getExtractor: withUsage });
    const body = await (await postJson(url, { text: T01 })).json();
    expect(body.meta.usage).toEqual({ input_tokens: 120, output_tokens: 45 });
  });

  it('calls getExtractor once per request (fresh extractor each time)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const getEx = vi.fn(offlineOnly);
    const { url } = await serve({ getExtractor: getEx });
    await postJson(url, { text: T01 });
    await postJson(url, { text: T01 });
    expect(getEx).toHaveBeenCalledTimes(2);
  });
});

describe('handler with a pre-parsed body (Vercel style)', () => {
  /** Minimal res double: records what a plain Node handler writes. */
  function fakeRes() {
    const headers = {};
    return {
      statusCode: 200, headers, body: '',
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      end(b = '') { this.body = String(b); this.ended = true; },
    };
  }
  const baseReq = (extra) => ({ method: 'POST', headers: {}, socket: { remoteAddress: '1.2.3.4' }, ...extra });

  it('uses req.body when it is already an object', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const handler = createAnalyzeHandler({ getExtractor: offlineOnly, limiter: createRateLimiter({ limit: 10 }) });
    const res = fakeRes();
    await handler(baseReq({ body: { text: T01 } }), res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).items).toHaveLength(10);
  });

  /**
   * A real HTTP server that does what Vercel does: reads the whole body first, then exposes it through a lazy
   * req.body getter. The stream is already finished when the handler runs.
   */
  async function serveLikeVercel(handler) {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      const type = req.headers['content-type'];
      Object.defineProperty(req, 'body', {
        get: () => (type === 'application/json' ? JSON.parse(raw) : type?.startsWith('text/plain') ? raw : undefined),
      });
      await handler(req, res);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => new Promise((resolve) => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
  }

  it('works over real HTTP when the stream is used up and req.body is parsed', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const url = await serveLikeVercel(createAnalyzeHandler({ getExtractor: offlineOnly }));
    const ok = await postJson(url, { text: T01 });
    expect(ok.status).toBe(200);
    expect(Object.keys(await ok.json()).sort()).toEqual([...CONTRACT_KEYS].sort());
    expect((await postJson(url, '{"text": ')).status).toBe(400);
    expect((await postJson(url, { text: 'x'.repeat(110 * 1024) })).status).toBe(413);
  });

  it('answers 400 instead of hanging when the stream is used up and req.body is undefined', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const url = await serveLikeVercel(createAnalyzeHandler({ getExtractor: offlineOnly }));
    const res = await fetch(`${url}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/xml' },
      body: '<x/>',
      signal: AbortSignal.timeout(2000),
    });
    expect(res.status).toBe(400);
  });

  it('a req.body getter that throws (bad JSON on Vercel) → 400', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const handler = createAnalyzeHandler({ getExtractor: offlineOnly, limiter: createRateLimiter({ limit: 10 }) });
    const req = baseReq({});
    Object.defineProperty(req, 'body', { get() { throw new Error('Invalid JSON'); } });
    const res = fakeRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });
});
