// The verifier: "no quote, no claim" (Round 1 plan, sections 6.1, 8.3, 8.4).
//
// A quote passes only if, after normalisation, it appears inside the normalised request.
// On a pass we return the ORIGINAL character span [start, end) so the UI can highlight it.
// This is deliberately a plain string check. A paraphrase can never pass.

import { normalizeWithMap, normalize } from './normalize.js';

/** Trim the outer quote marks and whitespace a model sometimes wraps around a quote. */
export function cleanQuote(quote) {
  if (typeof quote !== 'string') return '';
  return quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

/**
 * @param {string} request  the original pasted text
 * @param {string} quote    the quote the model proposed
 * @returns {{ok: true, start: number, end: number, text: string} | {ok: false, reason: string}}
 */
export function verifyQuote(request, quote) {
  const q = cleanQuote(quote);
  if (!q) return { ok: false, reason: 'empty quote' };
  const nq = normalize(q).trim();
  if (!nq) return { ok: false, reason: 'empty quote' };
  const { norm, map } = normalizeWithMap(request);
  const idx = norm.indexOf(nq);
  if (idx === -1) return { ok: false, reason: 'quote not found in request' };
  const start = map[idx];
  const end = map[idx + nq.length - 1] + 1;
  return { ok: true, start, end, text: String(request).slice(start, end) };
}

/**
 * Verify every item that carries a quote. Items with status "missing" never carry a quote.
 * Returns new item objects with `verified` and `span` set; does not change status.
 */
export function verifyItems(request, items) {
  return items.map((item) => {
    if (item.status === 'missing') return { ...item, quote: null, span: null, verified: true };
    const res = verifyQuote(request, item.quote);
    if (!res.ok) return { ...item, span: null, verified: false, verifyError: res.reason };
    return { ...item, quote: res.text, span: { start: res.start, end: res.end }, verified: true };
  });
}
