// POST /api/analyze (ARCHITECTURE §3). Body: {"text": string, "projectType"?: one of PROJECT_TYPES or null}. Plain Node (req, res) only, so the same handler runs under
// server/server.js and as a Vercel Node function. Never puts request text or stack traces in a
// response or a log line (CLAUDE.md rule 6).

import { analyze, InputError } from '../lib/pipeline.js';
import { checkInput, countWords } from '../lib/input.js';
import { SchemaError, parseProjectType } from '../lib/schema.js';
import { ProviderError } from '../lib/extract/errors.js';
import { getExtractor as defaultGetExtractor } from '../lib/extract/index.js';
import { createRateLimiter, clientKey } from '../lib/rateLimit.js';

export const MAX_BODY_BYTES = 100 * 1024;
// A body this far over the limit is not drained any more: the connection is dropped.
const HARD_BODY_BYTES = 1024 * 1024;

export const RATE_LIMIT_ERROR = 'Too many requests from your connection. Please wait a few minutes and try again.';
export const MODEL_FAILED_NOTE = 'The model service failed, so this result uses offline rule-based mode.';
export const DAILY_CAP_NOTE = 'The daily model limit has been reached, so this result uses offline rule-based mode.';
export const ANALYSIS_FAILED_ERROR = 'The analysis failed. Please try again.';
export const GENERIC_ERROR = 'Something went wrong.';
const BAD_JSON_ERROR = 'The request body must be JSON like {"text": "..."}.';
const TOO_LARGE_ERROR = 'The request body is too large. The limit is 100 KB.';

const isOffline = (ex) => ex?.name === 'fake';

/** Non-negative integer from the environment, else the default. */
function envInt(name, def, min = 0) {
  const n = Number.parseInt(String(process.env[name] ?? '').trim(), 10);
  return Number.isFinite(n) && n >= min ? n : def;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Read the raw body from the stream. Over the limit it keeps draining (so the client gets the 413). */
function readStream(req) {
  // Already read by the host (Vercel, when req.body has no parsed value): 'end' would never fire again.
  if (req.readableEnded) return Promise.resolve({ raw: '' });
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > HARD_BODY_BYTES) {
        req.destroy();
        resolve({ tooLarge: true, aborted: true });
      } else if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on('end', () => resolve(size > MAX_BODY_BYTES ? { tooLarge: true } : { raw: Buffer.concat(chunks).toString('utf8') }));
    req.on('error', reject);
  });
}

/** @returns {Promise<{value: unknown} | {status: number, error: string, aborted?: boolean}>} */
async function readJsonBody(req) {
  let body;
  try {
    body = req.body; // Vercel's lazy parser throws here on invalid JSON
  } catch {
    return { status: 400, error: BAD_JSON_ERROR };
  }
  if (body === undefined) {
    if (Number(req.headers?.['content-length']) > HARD_BODY_BYTES) return { status: 413, error: TOO_LARGE_ERROR };
    const r = await readStream(req);
    if (r.tooLarge) return { status: 413, error: TOO_LARGE_ERROR, aborted: r.aborted };
    body = r.raw;
  }
  if (body === null) return { value: {} };
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return { status: 413, error: TOO_LARGE_ERROR };
    try {
      return { value: JSON.parse(body) };
    } catch {
      return { status: 400, error: BAD_JSON_ERROR };
    }
  }
  if (typeof body === 'object') {
    if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY_BYTES) return { status: 413, error: TOO_LARGE_ERROR };
    return { value: body };
  }
  return { status: 400, error: BAD_JSON_ERROR };
}

/**
 * Build a handler. All dependencies are injectable for tests; defaults read the environment once, when the
 * handler is created (RATE_LIMIT, MODEL_DAILY_CAP, MAX_WORDS).
 * @param {{
 *   getExtractor?: () => any,          // called once per request (fresh extractor per request)
 *   getOfflineExtractor?: () => any,   // the rule-based extractor used as fallback
 *   limiter?: {check(key: string): {ok: boolean, retryAfterSec: number}},
 *   dailyCap?: number,                 // model-provider requests per UTC day
 *   maxWords?: number,
 *   now?: () => number,
 * }} [deps]
 */
export function createAnalyzeHandler({
  getExtractor = () => defaultGetExtractor(),
  getOfflineExtractor = () => defaultGetExtractor({}),
  limiter = createRateLimiter({ limit: envInt('RATE_LIMIT', 20, 1) }),
  dailyCap = envInt('MODEL_DAILY_CAP', 300),
  maxWords = envInt('MAX_WORDS', 3000, 1),
  now = Date.now,
} = {}) {
  // Model-provider requests per UTC day. Per instance, like the rate limiter (see lib/rateLimit.js).
  let capDay = null;
  let capCount = 0;
  function takeModelSlot() {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== capDay) { capDay = day; capCount = 0; }
    if (capCount >= dailyCap) return false;
    capCount += 1;
    return true;
  }
  const offlineWith = (fallbackNote) => ({ ...getOfflineExtractor(), usedFallback: true, fallbackNote });

  return async function analyzeHandler(req, res) {
    const t0 = Date.now();
    let status = 500;
    let provider = '-';
    let words = 0;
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
      const body = await readJsonBody(req);
      if ('error' in body) {
        if (body.aborted) { status = body.status; return undefined; } // connection already dropped
        return reply(body.status, { error: body.error });
      }
      const text = body.value && typeof body.value === 'object' ? body.value.text : undefined;
      words = countWords(typeof text === 'string' ? text : '');
      // Check input before taking a daily-cap slot, so a rejected request never uses one.
      const input = checkInput(text, { maxWords });
      if (!input.ok) return reply(400, { error: input.error });
      // Optional checklist override (zod, lib/schema.js). It wins over detection.
      const chosen = parseProjectType(body.value && typeof body.value === 'object' ? body.value.projectType : undefined);
      if (!chosen.ok) return reply(400, { error: chosen.error });
      const projectType = chosen.value;

      let extractor = getExtractor();
      let modelEx = null;
      if (!isOffline(extractor)) {
        if (takeModelSlot()) modelEx = extractor;
        else extractor = offlineWith(DAILY_CAP_NOTE);
      }
      provider = extractor.name;

      try {
        out = await analyze(text, { extractor, maxWords, projectType });
      } catch (err) {
        const modelTrouble = err instanceof SchemaError || err instanceof ProviderError;
        if (!modelTrouble) throw err;
        if (isOffline(extractor)) return reply(502, { error: ANALYSIS_FAILED_ERROR });
        console.log(`analyze model_failed=${err.name}, using offline fallback`);
        extractor = offlineWith(MODEL_FAILED_NOTE);
        provider = extractor.name;
        try {
          out = await analyze(text, { extractor, maxWords, projectType });
        } catch {
          return reply(502, { error: ANALYSIS_FAILED_ERROR });
        }
      }

      const usageFrom = modelEx ?? extractor;
      if (usageFrom.usage) out.meta.usage = { ...usageFrom.usage };
      return reply(200, out);
    } catch (err) {
      if (err instanceof InputError) return reply(400, { error: err.message });
      if (!res.headersSent) return reply(500, { error: GENERIC_ERROR });
      return undefined;
    } finally {
      const r = out?.readiness;
      const items = r ? `${r.confirmed}/${r.unclear}/${r.missing}/${r.unverified}` : '0/0/0/0';
      console.log(
        `analyze status=${status} provider=${provider} words=${words} items=${items} ` +
          `firstPassFailures=${out?.meta.firstPassFailures ?? 0} retryFixed=${out?.meta.retryFixed ?? 0} ms=${Date.now() - t0}`,
      );
    }
  };
}

// The default handler is built on first use, not at import, so server/server.js can load .env first.
let defaultHandler;
export default async function handler(req, res) {
  defaultHandler ??= createAnalyzeHandler();
  return defaultHandler(req, res);
}
