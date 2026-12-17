// Browser client for the BriefReady API (docs/ARCHITECTURE.md §3). Same origin: in dev Vite proxies /api.

export const NETWORK_ERROR = 'Could not reach BriefReady. Check your connection and try again.';
const FALLBACK_ERROR = 'Could not analyse the request. Please try again.';

function fallbackFor(status) {
  if (status === 429) return 'Too many requests in a short time. Wait a few minutes and try again.';
  if (status === 413) return 'The request is too large. Paste the client request only, without quoted replies.';
  return FALLBACK_ERROR;
}

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * @param {string} text
 * @param {{signal?: AbortSignal, projectType?: string|null}} [opts]  projectType: the checklist the user chose
 *        in the dropdown; left out of the body when null, so the server detects the type.
 * @returns {Promise<object>} the 200 response body
 */
export async function analyzeRequest(text, { signal, projectType = null } = {}) {
  let res;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(projectType ? { text, projectType } : { text }),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error(NETWORK_ERROR);
  }
  const body = await readJson(res);
  if (!res.ok) {
    const msg = typeof body?.error === 'string' && body.error.trim() ? body.error : fallbackFor(res.status);
    throw new Error(msg);
  }
  if (!body || typeof body !== 'object' || !Array.isArray(body.items)) throw new Error(FALLBACK_ERROR);
  return body;
}

const MERGE_FALLBACK_ERROR = 'Could not merge the reply. Please try again.';

/**
 * POST /api/merge: fold the client's reply into the brief (task P3).
 * @param {{requestText: string, projectType: string, items: object[], reply: string, earlierReplies: string[]}} body
 * @param {{signal?: AbortSignal}} [opts]
 * @returns {Promise<object>} the 200 response body
 */
export async function mergeReplyRequest(body, { signal } = {}) {
  let res;
  try {
    res = await fetch('/api/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error(NETWORK_ERROR);
  }
  const out = await readJson(res);
  if (!res.ok) {
    const msg = typeof out?.error === 'string' && out.error.trim() ? out.error : res.status === 429 ? fallbackFor(429) : MERGE_FALLBACK_ERROR;
    throw new Error(msg);
  }
  if (!out || typeof out !== 'object' || !Array.isArray(out.items)) throw new Error(MERGE_FALLBACK_ERROR);
  return out;
}

/** @returns {Promise<{ok: boolean, provider: string, model: string, offline: boolean} | null>} */
export async function fetchHealth({ signal } = {}) {
  try {
    const res = await fetch('/api/health', { signal });
    if (!res.ok) return null;
    return await readJson(res);
  } catch {
    return null;
  }
}
