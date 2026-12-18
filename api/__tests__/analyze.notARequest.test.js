// POST /api/analyze refuses a pitch with a clear message, before any model call or daily-cap slot is used.
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { describe, it, expect } from 'vitest';
import { createAnalyzeHandler } from '../analyze.js';
import { NOT_A_REQUEST_ERROR } from '../../lib/clientRequest.js';

describe('text that is not a client request', () => {
  it('gets 400 with the message, and no extractor is built', async () => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ text: 'I noticed your shop has no site. I can build a website for your shop. See my portfolio.' }))]), {
      method: 'POST', url: '/api/analyze', headers: { 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' },
    });
    let body = '';
    let built = 0;
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200, headersSent: false, setHeader() {}, writeHead(code) { this.statusCode = code; return this; }, end(chunk) { body += chunk ?? ''; },
    });
    await createAnalyzeHandler({ getExtractor: () => { built += 1; return {}; } })(req, res);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(body)).toEqual({ error: NOT_A_REQUEST_ERROR });
    expect(built).toBe(0);
  });
});
