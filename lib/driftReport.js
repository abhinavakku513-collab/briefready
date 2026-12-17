// Scope drift results (Round 3 improvement 3, task P4): the parts the browser needs too. No Node-only imports.
//
// - checkFlags: the final quote check. The server runs it on every flag before answering (rule a), and the page
//   runs it again on a result restored from sessionStorage, so edited storage cannot show words as the client's.
// - groupFlags: the three sections of the result.
// - driftSummary: the short plain text the user can send to the client. Like the client-questions message, it is
//   addressed to the client, so it does not carry the fixed "draft for discussion" notice (CLAUDE.md rule 9).

import { verifyQuote } from './verifier.js';
import { looksLikeInjection } from './injection.js';

export const FLAG_TYPES = ['new_request', 'changed_value', 'already_covered'];
// Kinds of changed_value: a different value, an agreed item dropped, or an excluded item asked for again.
export const CHANGE_KINDS = ['value', 'removed', 'was_excluded'];
export const NO_DRIFT_MESSAGE = 'Nothing new found. This message stays within the agreed brief.';
const TYPE_ORDER = Object.fromEntries(FLAG_TYPES.map((t, i) => [t, i]));

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The text an agreed quote came from: the request, or the merged reply it names. */
function sourceText(agreed, requestText, replies) {
  if (agreed.source === 'reply') return Number.isInteger(agreed.replyIndex) ? replies[agreed.replyIndex] : undefined;
  return agreed.source === 'request' ? requestText : undefined;
}

/** @returns {{quote: string, source: 'request'|'reply', replyIndex: number|null} | null | false} false = does not verify */
function checkAgreed(agreed, requestText, replies) {
  if (agreed === null || agreed === undefined) return null;
  if (!isObject(agreed) || typeof agreed.quote !== 'string') return false;
  const text = sourceText(agreed, requestText, replies);
  if (typeof text !== 'string') return false;
  const r = verifyQuote(text, agreed.quote);
  if (!r.ok) return false;
  return { quote: r.text, source: agreed.source, replyIndex: agreed.source === 'reply' ? agreed.replyIndex : null };
}

/**
 * Keep only flags whose quote is found in the later message (and whose agreed quote, if any, is found in its own
 * source). Quotes and spans are taken from the verifier, so they are always exact slices of the text.
 * A changed value must carry its agreed quote. Text that reads like instructions to the tool is never a flag.
 * @param {unknown} flags
 * @param {{laterMessage: string, requestText: string, replies?: string[]}} texts
 * @returns {object[]} verified flags in message order (duplicates removed)
 */
export function checkFlags(flags, { laterMessage, requestText, replies = [] }) {
  if (!Array.isArray(flags) || typeof laterMessage !== 'string') return [];
  const seen = new Set();
  const out = [];
  for (const f of flags) {
    if (!isObject(f) || !FLAG_TYPES.includes(f.type) || typeof f.quote !== 'string') continue;
    if (looksLikeInjection(f.quote)) continue;
    const r = verifyQuote(laterMessage, f.quote);
    if (!r.ok) continue;
    const agreed = checkAgreed(f.agreed, requestText, Array.isArray(replies) ? replies : []);
    if (agreed === false || (f.type === 'changed_value' && !agreed)) continue;
    const id = typeof f.id === 'string' ? f.id : null;
    const key = `${f.type}|${id}|${r.start}|${r.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type: f.type,
      id,
      label: typeof f.label === 'string' ? f.label : null,
      quote: r.text,
      span: { start: r.start, end: r.end },
      agreed,
      change: f.type === 'changed_value' ? (CHANGE_KINDS.includes(f.change) ? f.change : 'value') : null,
    });
  }
  return out.sort((a, b) => a.span.start - b.span.start || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);
}

/** @returns {{newRequests: object[], changedValues: object[], alreadyCovered: object[]}} */
export function groupFlags(flags) {
  const list = Array.isArray(flags) ? flags : [];
  return {
    newRequests: list.filter((f) => f.type === 'new_request'),
    changedValues: list.filter((f) => f.type === 'changed_value'),
    alreadyCovered: list.filter((f) => f.type === 'already_covered'),
  };
}

/** Where an agreed quote came from, in words for the user ("from the request", "from reply 2"). */
export const whereAgreed = (agreed) => (agreed?.source === 'reply' ? `from reply ${agreed.replyIndex + 1}` : 'from the request');
const whereForClient = (agreed) => (agreed?.source === 'reply' ? `your reply ${agreed.replyIndex + 1}` : 'your original request');
const q = (text) => `“${text}”`;

/** A short plain-text list the user can send to the client. */
export function driftSummary(flags) {
  const { newRequests, changedValues, alreadyCovered } = groupFlags(flags);
  const lines = ['Thanks for your message. I compared it with the brief we agreed.'];
  if (!newRequests.length && !changedValues.length) {
    lines.push('', NO_DRIFT_MESSAGE);
    return lines.join('\n');
  }
  if (newRequests.length) {
    lines.push('', 'New requests not in the agreed brief:', ...newRequests.map((f) => `- ${q(f.quote)}`));
  }
  if (changedValues.length) {
    lines.push('', 'Changes to what we agreed:', ...changedValues.map((f) => {
      const now = `your message says ${q(f.quote)}.`;
      if (f.change === 'was_excluded') return `- Previously excluded: you said ${q(f.agreed.quote)} (${whereForClient(f.agreed)}), ${now}`;
      const what = f.change === 'removed' ? 'Removed' : f.label ?? 'Agreed point';
      return `- ${what}: we agreed ${q(f.agreed.quote)} (${whereForClient(f.agreed)}), ${now}`;
    }));
  }
  if (alreadyCovered.length) {
    lines.push('', 'Already in the brief, no change needed:', ...alreadyCovered.map((f) => `- ${q(f.quote)}`));
  }
  lines.push('', 'Happy to talk these through. New or changed points may change the timeline or the price.');
  return lines.join('\n');
}
