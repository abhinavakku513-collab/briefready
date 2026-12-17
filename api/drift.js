// POST /api/drift (ARCHITECTURE §3c, Round 3 improvement 3). Compare a later client message with the agreed brief.
// Body: {requestText, projectType, items, replies?, laterMessage}; see lib/schema.js DriftBody and lib/drift.js.
// Same rules as /api/analyze and /api/merge: 100 KB body limit, rate limit, word limits, injection flag, and no
// request, reply or message text in a response error or a log line (CLAUDE.md rule 6). Offline rules only: no model
// call. Read-only: the answer holds flags, never a changed brief.

import { checkDrift as defaultCheck, DriftError, DRIFT_BRIEF_MISMATCH_ERROR } from '../lib/drift.js';
import { checkInput, countWords, hasWords } from '../lib/input.js';
import { parseDriftBody } from '../lib/schema.js';
import { createRateLimiter, clientKey } from '../lib/rateLimit.js';
import { send, readJsonBody, envInt } from '../lib/http.js';
import { RATE_LIMIT_ERROR, GENERIC_ERROR } from './analyze.js';

export { DRIFT_BRIEF_MISMATCH_ERROR };
export const LATER_EMPTY_ERROR = "Paste the client's later message first.";
export const LATER_NO_WORDS_ERROR = "The later message has no words in it. Paste the client's message as text.";
export const LATER_NOT_TEXT_ERROR = 'The later message must be plain text.';
export const DRIFT_TIMEOUT_ERROR = 'The check took too long. Please try again.';
// The rules take milliseconds; this only stops a stuck check from holding the connection open.
export const DRIFT_TIMEOUT_MS = 10_000;
const BAD_JSON_ERROR = 'The request body must be JSON with the brief and the later message.';
const fmt = (n) => n.toLocaleString('en-US');

/** @returns {string|null} the first input problem, in plain words */
function checkTexts({ requestText, replies, laterMessage }, maxWords) {
  const request = checkInput(requestText, { maxWords });
  if (!request.ok) return request.error;
  if (!laterMessage.trim()) return LATER_EMPTY_ERROR;
  if (!hasWords(laterMessage)) return LATER_NO_WORDS_ERROR;
  const later = countWords(laterMessage);
  if (later > maxWords) {
    return `The later message is ${fmt(later)} words. The limit is ${fmt(maxWords)}. Paste the new message only, without the quoted thread.`;
  }
  for (const [i, text] of replies.entries()) {
    const words = countWords(text);
    if (words > maxWords) return `Reply ${i + 1} is ${fmt(words)} words. The limit is ${fmt(maxWords)}. Analyse the request again.`;
  }
  return null;
}

class TimeoutError extends Error {}

function withTimeout(promise, ms) {
  let timer;
  const stop = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new TimeoutError()), ms); });
  return Promise.race([promise, stop]).finally(() => clearTimeout(timer));
}

/**
 * @param {{limiter?: {check(key: string): {ok: boolean, retryAfterSec: number}}, maxWords?: number,
 *          timeoutMs?: number, check?: Function}} [deps]  injectable for tests; check defaults to lib/drift.js
 */
export function createDriftHandler({
  limiter = createRateLimiter({ limit: envInt('RATE_LIMIT', 20, 1) }),
  maxWords = envInt('MAX_WORDS', 3000, 1),
  timeoutMs = DRIFT_TIMEOUT_MS,
  check = defaultCheck,
} = {}) {
  return async function driftHandler(req, res) {
    const t0 = Date.now();
    let status = 500;
    let words = 0;
    let laterWords = 0;
    let replies = 0;
    let out = null;
    const reply = (code, body) => { status = code; send(res, code, body); };

    try {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return reply(405, { error: 'Use POST.' });
      }
      const rl = limiter.check(clientKey(req));
      if (!rl.ok) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        return reply(429, { error: RATE_LIMIT_ERROR });
      }
      const body = await readJsonBody(req, BAD_JSON_ERROR);
      if ('error' in body) {
        if (body.aborted) { status = body.status; return undefined; }
        return reply(body.status, { error: body.error });
      }
      const raw = body.value;
      if (raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) return reply(400, { error: BAD_JSON_ERROR });
      const sent = raw?.laterMessage;
      if (sent !== undefined && sent !== null && typeof sent !== 'string') return reply(400, { error: LATER_NOT_TEXT_ERROR });
      const parsed = parseDriftBody(raw);
      if (!parsed.ok) return reply(400, { error: parsed.field === 'laterMessage' ? LATER_EMPTY_ERROR : parsed.error });
      const input = parsed.value;
      words = countWords(input.requestText);
      laterWords = countWords(input.laterMessage);
      replies = input.replies.length;
      const problem = checkTexts(input, maxWords);
      if (problem) return reply(400, { error: problem });

      try {
        out = await withTimeout(check(input), timeoutMs);
      } catch (err) {
        if (err instanceof DriftError) return reply(400, { error: err.message });
        if (err instanceof TimeoutError) return reply(503, { error: DRIFT_TIMEOUT_ERROR });
        throw err;
      }
      return reply(200, out);
    } catch {
      if (!res.headersSent) return reply(500, { error: GENERIC_ERROR });
      return undefined;
    } finally {
      const m = out?.meta;
      console.log(
        `drift status=${status} words=${words} laterWords=${laterWords} replies=${replies} `
          + `new=${m?.newRequests ?? 0} changed=${m?.changedValues ?? 0} covered=${m?.alreadyCovered ?? 0} `
          + `dropped=${m?.dropped ?? 0} injection=${m?.injectionSkipped ?? 0} ms=${Date.now() - t0}`,
      );
    }
  };
}

let defaultHandler;
export default async function handler(req, res) {
  defaultHandler ??= createDriftHandler();
  return defaultHandler(req, res);
}
