// Round 3 P5, check 1: bad input on /api/analyze and /api/merge. Every case answers with a short plain-English error
// in a JSON body that has only an `error` key: no crash, no stack trace, no echo of the input, and the server keeps
// working afterwards. Offline extractor only, no network beyond 127.0.0.1.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createServer } from '../../server/server.js';
import { createAnalyzeHandler } from '../analyze.js';
import { createMergeHandler, REPLY_EMPTY_ERROR, REPLY_NO_WORDS_ERROR, REPLY_NOT_TEXT_ERROR } from '../merge.js';
import { createRateLimiter } from '../../lib/rateLimit.js';
import { getExtractor } from '../../lib/extract/index.js';
import { analyze } from '../../lib/pipeline.js';
import { EMPTY_ERROR, NO_WORDS_ERROR, NOT_TEXT_ERROR } from '../../lib/input.js';
import { TOO_LARGE_ERROR } from '../../lib/http.js';
import { MERGE_INVALID_ERROR, PROJECT_TYPE_ERROR } from '../../lib/schema.js';

const REQUEST = 'Build a modern website quickly. Our budget is $2,000.';
const REPLY = 'We need 5 pages: Home, About, Services, Gallery and Contact.';
const offline = () => getExtractor({ LLM_PROVIDER: 'fake' });

let srv;
let brief;
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const limiter = createRateLimiter({ limit: 10_000 });
  const server = createServer({
    analyzeHandler: createAnalyzeHandler({ getExtractor: offline, getOfflineExtractor: offline, limiter }),
    mergeHandler: createMergeHandler({ limiter }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  srv = { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
  const r = await analyze(REQUEST, { extractor: offline(), projectType: 'website' });
  brief = { requestText: REQUEST, projectType: 'website', items: r.items };
});
afterAll(async () => {
  await srv.close();
  vi.restoreAllMocks();
});

const post = (path, body) => fetch(`${srv.url}${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

/** The shape every error must have, whatever the cause. */
async function expectPlainError(res, status, message) {
  expect(res.status).toBe(status);
  expect(res.headers.get('content-type')).toMatch(/^application\/json/);
  const body = await res.json();
  expect(Object.keys(body)).toEqual(['error']);
  const { error } = body;
  expect(typeof error).toBe('string');
  expect(error.length).toBeLessThanOrEqual(160);
  expect(error).toMatch(/^[A-Za-z].*\.$/s);
  expect(error).not.toMatch(/\n|\bat \S+ \(|TypeError|SyntaxError|ZodError|undefined|\[object/);
  if (message instanceof RegExp) expect(error).toMatch(message);
  else expect(error).toBe(message);
  return error;
}

const words = (n) => Array(n).fill('word').join(' ');
const BAD_JSON = /must be JSON/;

describe('POST /api/analyze with bad input', () => {
  it.each([
    ['an empty text', { text: '' }, 400, EMPTY_ERROR],
    ['only spaces and line breaks', { text: '   \n\t  ' }, 400, EMPTY_ERROR],
    ['only emojis', { text: '🙂🙂 🔥🚀' }, 400, NO_WORDS_ERROR],
    ['only symbols', { text: '!!! ??? *** ---' }, 400, NO_WORDS_ERROR],
    ['zero-width spaces and emoji', { text: '​​ 🎉 ✨' }, 400, NO_WORDS_ERROR],
    ['no text field', {}, 400, EMPTY_ERROR],
    ['JSON null', 'null', 400, EMPTY_ERROR],
    ['text as a number', { text: 42 }, 400, NOT_TEXT_ERROR],
    ['text as a list', { text: ['Build a site'] }, 400, NOT_TEXT_ERROR],
    ['text as an object', { text: { body: 'Build a site' } }, 400, NOT_TEXT_ERROR],
    ['text as true', { text: true }, 400, NOT_TEXT_ERROR],
    ['projectType as a number', { text: REQUEST, projectType: 7 }, 400, PROJECT_TYPE_ERROR],
    ['a body that is a list', '[{"text": "Build a site"}]', 400, BAD_JSON],
    ['a body that is a string', '"Build a site"', 400, BAD_JSON],
    ['broken JSON', '{"text": "Build a site",', 400, BAD_JSON],
    ['plain text, not JSON', 'Build a site please', 400, BAD_JSON],
    ['3,001 words', { text: words(3001) }, 400, /^The request is 3,001 words\. The limit is 3,000\./],
    ['a body over 100 KB', { text: 'a'.repeat(120 * 1024) }, 413, TOO_LARGE_ERROR],
  ])('%s with a plain message', async (_name, body, status, message) => {
    const error = await expectPlainError(await post('/api/analyze', body), status, message);
    expect(error).not.toContain('Build a site');
  });

  it('still answers a good request after all of that', async () => {
    expect((await post('/api/analyze', { text: REQUEST })).status).toBe(200);
  });
});

describe('POST /api/merge with bad input', () => {
  it.each([
    ['an empty reply', () => ({ ...brief, reply: '' }), 400, REPLY_EMPTY_ERROR],
    ['a reply of spaces', () => ({ ...brief, reply: '  \n ' }), 400, REPLY_EMPTY_ERROR],
    ['no reply field', () => ({ ...brief }), 400, REPLY_EMPTY_ERROR],
    ['a reply of emojis', () => ({ ...brief, reply: '👍👍 🎉' }), 400, REPLY_NO_WORDS_ERROR],
    ['a reply of symbols', () => ({ ...brief, reply: '??? !!! ...' }), 400, REPLY_NO_WORDS_ERROR],
    ['a reply as a number', () => ({ ...brief, reply: 5 }), 400, REPLY_NOT_TEXT_ERROR],
    ['a reply as a list', () => ({ ...brief, reply: ['Gallery'] }), 400, REPLY_NOT_TEXT_ERROR],
    ['a request of emojis', () => ({ ...brief, requestText: '🙂🙂', reply: REPLY }), 400, NO_WORDS_ERROR],
    ['items as a string', () => ({ ...brief, items: 'all of them', reply: REPLY }), 400, MERGE_INVALID_ERROR],
    ['requestText as a number', () => ({ ...brief, requestText: 12, reply: REPLY }), 400, MERGE_INVALID_ERROR],
    ['earlierReplies as a string', () => ({ ...brief, reply: REPLY, earlierReplies: 'hi' }), 400, MERGE_INVALID_ERROR],
    ['projectType as a number', () => ({ ...brief, projectType: 3, reply: REPLY }), 400, PROJECT_TYPE_ERROR],
    ['a body that is a list', () => '[]', 400, BAD_JSON],
    ['broken JSON', () => '{"reply": "Gallery"', 400, BAD_JSON],
    ['a reply of 3,001 words', () => ({ ...brief, reply: words(3001) }), 400, /^The reply is 3,001 words\. The limit is 3,000\./],
    ['a body over 100 KB', () => ({ ...brief, reply: 'a'.repeat(101 * 1024) }), 413, TOO_LARGE_ERROR],
  ])('%s with a plain message', async (_name, make, status, message) => {
    const error = await expectPlainError(await post('/api/merge', make()), status, message);
    expect(error).not.toContain('Gallery');
  });

  it('still answers a good merge after all of that', async () => {
    expect((await post('/api/merge', { ...brief, reply: REPLY })).status).toBe(200);
  });
});
