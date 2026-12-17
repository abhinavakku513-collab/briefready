import { describe, it, expect, vi, afterEach } from 'vitest';
import { analyzeRequest, fetchHealth, NETWORK_ERROR } from './api.js';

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

afterEach(() => vi.unstubAllGlobals());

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

  it('throws a friendly fallback when the body has no error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(502, undefined)));
    await expect(analyzeRequest('x')).rejects.toThrow(/could not analyse/i);
  });

  it('uses a specific fallback for 429 and 413', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(429, {})));
    await expect(analyzeRequest('x')).rejects.toThrow(/too many/i);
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
