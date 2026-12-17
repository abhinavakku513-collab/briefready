// POST /api/merge (ARCHITECTURE §3b, Round 3 improvement 1). Fold the client's reply into the brief the browser holds.
// Body: {requestText, projectType, items, reply, earlierReplies?}; see lib/schema.js MergeBody and lib/merge.js.
// Same rules as /api/analyze: 100 KB body limit, rate limit, word limits, injection flag, and no request or reply
// text in a response error or a log line (CLAUDE.md rule 6). Offline rule-based labelling only: no model call.

import { mergeReply, MergeError, BRIEF_MISMATCH_ERROR } from '../lib/merge.js';
import { checkInput, countWords, hasWords, EMPTY_ERROR } from '../lib/input.js';
import { SchemaError, parseMergeBody } from '../lib/schema.js';
import { createRateLimiter, clientKey } from '../lib/rateLimit.js';
import { send, readJsonBody, envInt } from '../lib/http.js';
import { RATE_LIMIT_ERROR, GENERIC_ERROR } from './analyze.js';

export { BRIEF_MISMATCH_ERROR };
export const REPLY_EMPTY_ERROR = "Paste the client's reply first.";
export const REPLY_NO_WORDS_ERROR = "The reply has no words in it. Paste the client's answer as text.";
export const REPLY_NOT_TEXT_ERROR = 'The reply must be plain text.';
export const MERGE_FAILED_ERROR = 'The reply could not be merged. Please try again.';
const BAD_JSON_ERROR = 'The request body must be JSON with the brief and the reply.';
const fmt = (n) => n.toLocaleString('en-US');

/** @returns {string|null} the first input problem, in plain words */
function checkTexts({ requestText, reply, earlierReplies }, maxWords) {
  const request = checkInput(requestText, { maxWords });
  if (!request.ok) return request.error;
  if (!reply.trim()) return REPLY_EMPTY_ERROR;
  if (!hasWords(reply)) return REPLY_NO_WORDS_ERROR;
  for (const [i, text] of [reply, ...earlierReplies].entries()) {
    const words = countWords(text);
    if (words > maxWords) {
      const which = i === 0 ? 'The reply' : `Earlier reply ${i}`;
      return `${which} is ${fmt(words)} words. The limit is ${fmt(maxWords)}. Paste the reply only, without the quoted thread.`;
    }
    if (i > 0 && !text.trim()) return EMPTY_ERROR;
  }
  return null;
}

/**
 * @param {{limiter?: {check(key: string): {ok: boolean, retryAfterSec: number}}, maxWords?: number,
 *          labeller?: Function}} [deps]  injectable for tests; labeller defaults to the offline rules
 */
export function createMergeHandler({
  limiter = createRateLimiter({ limit: envInt('RATE_LIMIT', 20, 1) }),
  maxWords = envInt('MAX_WORDS', 3000, 1),
  labeller,
} = {}) {
  return async function mergeHandler(req, res) {
    const t0 = Date.now();
    let status = 500;
    let words = 0;
    let replyWords = 0;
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
      const sentReply = raw?.reply;
      if (sentReply !== undefined && sentReply !== null && typeof sentReply !== 'string') {
        return reply(400, { error: REPLY_NOT_TEXT_ERROR });
      }
      const parsed = parseMergeBody(raw);
      if (!parsed.ok) return reply(400, { error: parsed.field === 'reply' ? REPLY_EMPTY_ERROR : parsed.error });
      const input = parsed.value;
      words = countWords(input.requestText);
      replyWords = countWords(input.reply);
      const problem = checkTexts(input, maxWords);
      if (problem) return reply(400, { error: problem });

      try {
        out = await mergeReply({ ...input, ...(labeller ? { labeller } : {}) });
      } catch (err) {
        if (err instanceof MergeError) return reply(400, { error: err.message });
        if (err instanceof SchemaError) return reply(502, { error: MERGE_FAILED_ERROR });
        throw err;
      }
      return reply(200, out);
    } catch {
      if (!res.headersSent) return reply(500, { error: GENERIC_ERROR });
      return undefined;
    } finally {
      const r = out?.readiness;
      const items = r ? `${r.confirmed}/${r.unclear}/${r.missing}/${r.unverified}` : '0/0/0/0';
      console.log(
        `merge status=${status} words=${words} replyWords=${replyWords} items=${items} changed=${out?.meta.changed ?? 0} `
          + `conflicts=${out?.meta.conflicts ?? 0} rejected=${out?.meta.replyQuotesRejected ?? 0} ms=${Date.now() - t0}`,
      );
    }
  };
}

let defaultHandler;
export default async function handler(req, res) {
  defaultHandler ??= createMergeHandler();
  return defaultHandler(req, res);
}
