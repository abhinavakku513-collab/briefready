// Browser client for the BriefReady API (docs/engineering/ARCHITECTURE.md §3). Same origin: in dev Vite proxies /api.
// Every failure becomes an ApiError with a fixed, plain message (Round 3 P5): raw server text, stack traces or HTML
// error pages never reach the page.

export const NETWORK_ERROR = 'Could not reach BriefReady. Check your connection and try again.';
export const TIMEOUT_ERROR = 'This is taking too long. Try again.';
export const RATE_LIMIT_ERROR = 'Too many requests. Wait about 10 minutes and try again.';
export const TIMEOUT_MS = 15_000;
const FALLBACK_ERROR = 'Could not analyse the request. Please try again.';
const MERGE_FALLBACK_ERROR = 'Could not merge the reply. Please try again.';
export const DRIFT_FALLBACK_ERROR = 'Could not check the message. Please try again.';
const TOO_LARGE_ERROR = 'The request is too large. Paste the client request only, without quoted replies.';
const MAX_SERVER_MESSAGE = 300;

/**
 * kind: 'timeout' | 'network' (no answer, or a 5xx) | 'rate' (429) | 'input' (a 4xx the user must fix) | 'response'
 * (a 200 that could not be read). retryable: sending the same request again may work.
 */
export class ApiError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.retryable = kind === 'timeout' || kind === 'network' || kind === 'response';
  }
}

/** A server message we are willing to show: one short line of text. Anything else may be raw error output. */
function plainServerMessage(body) {
  const msg = body?.error;
  if (typeof msg !== 'string') return null;
  const t = msg.trim();
  if (!t || t.length > MAX_SERVER_MESSAGE || /[\r\n<>]/.test(t) || /\b(Error|Exception):/.test(t)) return null;
  return t;
}

function errorFor(status, body, fallback) {
  if (status === 429) return new ApiError(RATE_LIMIT_ERROR, 'rate');
  if (status >= 500) return new ApiError(NETWORK_ERROR, 'network');
  const shown = plainServerMessage(body) ?? (status === 413 ? TOO_LARGE_ERROR : fallback);
  return new ApiError(shown, 'input');
}

const abortError = () => new DOMException('The request was stopped.', 'AbortError');

/**
 * POST JSON and read the JSON answer, giving up after timeoutMs (covering the body as well as the headers).
 * @returns {Promise<{status: number, ok: boolean, body: any}>}
 */
async function postJson(url, payload, { signal, timeoutMs = TIMEOUT_MS } = {}) {
  if (signal?.aborted) throw abortError();
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ac.abort();
  }, timeoutMs);
  const onAbort = () => ac.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ac.signal,
      });
    } catch (err) {
      if (timedOut) throw new ApiError(TIMEOUT_ERROR, 'timeout');
      if (signal?.aborted) throw err?.name === 'AbortError' ? err : abortError();
      if (err?.name === 'AbortError') throw err;
      throw new ApiError(NETWORK_ERROR, 'network');
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (timedOut) throw new ApiError(TIMEOUT_ERROR, 'timeout');
    if (signal?.aborted) throw abortError();
    return { status: res.status, ok: res.ok, body };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * @param {string} text
 * @param {{signal?: AbortSignal, projectType?: string|null, timeoutMs?: number}} [opts]  projectType: the checklist
 *        the user chose in the dropdown; left out of the body when null, so the server detects the type.
 * @returns {Promise<object>} the 200 response body
 * @throws {ApiError|DOMException} DOMException 'AbortError' only when the caller's signal aborted
 */
export async function analyzeRequest(text, { signal, projectType = null, timeoutMs } = {}) {
  const { ok, status, body } = await postJson('/api/analyze', projectType ? { text, projectType } : { text }, { signal, timeoutMs });
  if (!ok) throw errorFor(status, body, FALLBACK_ERROR);
  if (!body || typeof body !== 'object' || !Array.isArray(body.items)) throw new ApiError(FALLBACK_ERROR, 'response');
  return body;
}

/**
 * POST /api/merge: fold the client's reply into the brief (task P3).
 * @param {{requestText: string, projectType: string, items: object[], reply: string, earlierReplies: string[]}} payload
 * @param {{signal?: AbortSignal, timeoutMs?: number}} [opts]
 * @returns {Promise<object>} the 200 response body
 */
export async function mergeReplyRequest(payload, { signal, timeoutMs } = {}) {
  const { ok, status, body } = await postJson('/api/merge', payload, { signal, timeoutMs });
  if (!ok) throw errorFor(status, body, MERGE_FALLBACK_ERROR);
  if (!body || typeof body !== 'object' || !Array.isArray(body.items)) throw new ApiError(MERGE_FALLBACK_ERROR, 'response');
  return body;
}

/**
 * POST /api/drift: compare a later client message with the agreed brief (task P4). Read-only on the server.
 * @param {{requestText: string, projectType: string, items: object[], replies: string[], laterMessage: string}} payload
 * @param {{signal?: AbortSignal, timeoutMs?: number}} [opts]
 * @returns {Promise<{flags: object[], warnings: string[], message: string|null}>} the 200 response body
 */
export async function driftCheckRequest(payload, { signal, timeoutMs } = {}) {
  const { ok, status, body } = await postJson('/api/drift', payload, { signal, timeoutMs });
  if (!ok) throw errorFor(status, body, DRIFT_FALLBACK_ERROR);
  if (!body || typeof body !== 'object' || !Array.isArray(body.flags)) throw new ApiError(DRIFT_FALLBACK_ERROR, 'response');
  return body;
}

/** @returns {Promise<{ok: boolean, provider: string, model: string, offline: boolean} | null>} */
export async function fetchHealth({ signal } = {}) {
  try {
    const res = await fetch('/api/health', { signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
