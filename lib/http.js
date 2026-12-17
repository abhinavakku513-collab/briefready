// Shared HTTP helpers for the API handlers (server only; never import from web/). JSON replies, and a body reader
// with the 100 KB limit used by /api/analyze and /api/merge. Never echoes the body in an error.

export const MAX_BODY_BYTES = 100 * 1024;
// A body this far over the limit is not drained any more: the connection is dropped.
const HARD_BODY_BYTES = 1024 * 1024;

export const TOO_LARGE_ERROR = 'The request body is too large. The limit is 100 KB.';

export function send(res, status, body) {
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
export async function readJsonBody(req, badJsonError) {
  let body;
  try {
    body = req.body; // Vercel's lazy parser throws here on invalid JSON
  } catch {
    return { status: 400, error: badJsonError };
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
      return { status: 400, error: badJsonError };
    }
  }
  if (typeof body === 'object') {
    if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY_BYTES) return { status: 413, error: TOO_LARGE_ERROR };
    return { value: body };
  }
  return { status: 400, error: badJsonError };
}

/** Non-negative integer from the environment, else the default. */
export function envInt(name, def, min = 0) {
  const n = Number.parseInt(String(process.env[name] ?? '').trim(), 10);
  return Number.isFinite(n) && n >= min ? n : def;
}
