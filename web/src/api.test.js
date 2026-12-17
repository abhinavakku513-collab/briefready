import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  analyzeRequest, driftCheckRequest, fetchHealth, mergeReplyRequest, ApiError, NETWORK_ERROR, RATE_LIMIT_ERROR, TIMEOUT_ERROR, TIMEOUT_MS,
} from './api.js';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('no json');
      return body;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('analyzeRequest', () => {
  it('POSTs the text as JSON and returns the body', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(analyzeRequest('Build a site')).resolves.toEqual({ items: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/analyze');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ text: 'Build a site' });
  });

  it('sends projectType only when the user chose one', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await analyzeRequest('Build a site', { projectType: 'restaurant' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ text: 'Build a site', projectType: 'restaurant' });
    await analyzeRequest('Build a site', { projectType: null });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ text: 'Build a site' });
  });

  it('throws the server error message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(400, { error: 'Paste a client request first.' })));
    await expect(analyzeRequest('')).rejects.toThrow('Paste a client request first.');
  });

  it('throws a friendly fallback when a 4xx body has no error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(400, undefined)));
    await expect(analyzeRequest('x')).rejects.toThrow(/could not analyse/i);
  });

  it('uses a specific fallback for 413', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(413, {})));
    await expect(analyzeRequest('x')).rejects.toThrow(/too large/i);
  });

  it('throws a friendly message when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(analyzeRequest('x')).rejects.toThrow(NETWORK_ERROR);
  });

  it('lets an abort through unchanged', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn(async () => { throw abort; }));
    await expect(analyzeRequest('x')).rejects.toBe(abort);
  });

  it('rejects a 200 response that is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, undefined)));
    await expect(analyzeRequest('x')).rejects.toThrow(/could not analyse/i);
  });
});

describe('fetchHealth', () => {
  it('returns the health body', async () => {
    const body = { ok: true, provider: 'fake', model: 'rule-based', offline: true };
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, body)));
    await expect(fetchHealth()).resolves.toEqual(body);
  });

  it('returns null when health cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchHealth()).resolves.toBeNull();
  });
});

// Round 3 P5: timeouts, server errors and rate limits give fixed plain messages; raw text never reaches the page.
/** A fetch that never answers on its own, but rejects like a browser when its signal aborts. */
const hangingFetch = () => vi.fn((_url, init) => new Promise((_resolve, reject) => {
  init.signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
}));

describe.each([
  ['analyzeRequest', () => analyzeRequest('Build a site')],
  ['mergeReplyRequest', () => mergeReplyRequest({ requestText: 'Build a site', projectType: 'website', items: [], reply: 'Yes' })],
  ['driftCheckRequest', () => driftCheckRequest({ requestText: 'Build a site', projectType: 'website', items: [], replies: [], laterMessage: 'Add a blog' })],
])('%s: reliability', (_name, call) => {
  it(`stops waiting after ${TIMEOUT_MS / 1000} seconds with the timeout message`, async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hangingFetch());
    const p = call();
    const settled = vi.fn();
    p.then(settled, settled);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const err = await p.catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(TIMEOUT_ERROR);
    expect(err.kind).toBe('timeout');
    expect(err.retryable).toBe(true);
  });

  it('also times out when the headers arrive but the body never does', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => ({
      ok: true,
      status: 200,
      json: () => new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
    })));
    const p = call().catch((e) => e);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expect((await p).message).toBe(TIMEOUT_ERROR);
  });

  it('clears its timer when the answer comes back', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { items: [], flags: [] })));
    await call();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets the caller abort before the timeout, as an AbortError', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const ac = new AbortController();
    const p = ({
      analyzeRequest: () => analyzeRequest('x', { signal: ac.signal }),
      mergeReplyRequest: () => mergeReplyRequest({}, { signal: ac.signal }),
      driftCheckRequest: () => driftCheckRequest({}, { signal: ac.signal }),
    })[_name]().catch((e) => e);
    ac.abort();
    expect((await p).name).toBe('AbortError');
  });

  it.each([500, 502, 503, 504])('a %i answer shows the connection message, not the server text', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(status, { error: 'TypeError: x is undefined\n    at analyze (lib/pipeline.js:10:3)' })));
    const err = await call().catch((e) => e);
    expect(err.message).toBe(NETWORK_ERROR);
    expect(err.retryable).toBe(true);
  });

  it('a network failure shows the connection message and can be retried', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('NetworkError when attempting to fetch resource.'); }));
    const err = await call().catch((e) => e);
    expect(err.message).toBe(NETWORK_ERROR);
    expect(err.kind).toBe('network');
    expect(err.retryable).toBe(true);
  });

  it('a 429 always shows the rate-limit message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(429, { error: 'Too many requests from your connection. Please wait a few minutes and try again.' })));
    const err = await call().catch((e) => e);
    expect(err.message).toBe(RATE_LIMIT_ERROR);
    expect(RATE_LIMIT_ERROR).toBe('Too many requests. Wait about 10 minutes and try again.');
    expect(err.kind).toBe('rate');
  });

  it.each([
    ['a stack trace', 'Error: boom\n    at x (y.js:1:1)'],
    ['an HTML page', '<html><body>Bad Gateway</body></html>'],
    ['a very long text', 'x'.repeat(400)],
    ['not a string', { code: 1 }],
  ])('a 400 carrying %s falls back to the plain message', async (_n, error) => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(400, { error })));
    const err = await call().catch((e) => e);
    expect(err.message).toMatch(/^Could not (analyse the request|merge the reply|check the message)\. Please try again\.$/);
    expect(err.retryable).toBe(false);
  });

  it('a plain 400 message from the server is shown as is, and is not retryable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(400, { error: 'Paste a client request first.' })));
    const err = await call().catch((e) => e);
    expect(err.message).toBe('Paste a client request first.');
    expect(err.retryable).toBe(false);
  });
});

describe('driftCheckRequest', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts to /api/drift and returns the body', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { flags: [], warnings: [], message: 'Nothing new found.' }));
    vi.stubGlobal('fetch', fetchMock);
    const payload = { requestText: 'Build a site', projectType: 'website', items: [], replies: [], laterMessage: 'Thanks' };
    const out = await driftCheckRequest(payload);
    expect(out.message).toBe('Nothing new found.');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/drift');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(payload);
  });

  it('an answer without a flags list is a plain, retryable error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { items: [] })));
    const err = await driftCheckRequest({}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe('Could not check the message. Please try again.');
    expect(err.retryable).toBe(true);
  });
});
