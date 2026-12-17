// Answer merge (Round 3 improvement 1, task P3): fold the client's reply into an existing brief.
//
// Stateless: the browser sends the request, the brief it holds, earlier replies and the new reply. Nothing it sends
// is trusted. Every rule below keeps CLAUDE.md rule 1: nothing is confirmed or unclear without a quote that
// verifyQuote finds in that item's own source text (the request, or the reply it names).
//
//   a. Only unclear and missing items change. Confirmed and unverified items keep their status.
//   b. An item upgrades only when the reply labeller gives a quote that verifyQuote finds in the reply.
//   c. A hedged answer ("maybe 20k", "sometime next month") is capped at unclear.
//   d. A confirmed item whose value the reply contradicts keeps its status and gets a pending conflict.
//   e. Every quoted item records its source: "request" or "reply" (+ replyIndex).
//   f. Incoming quotes are re-verified first, and every quote is checked again at the end.
//   g. Reply text that reads like instructions to the tool is never used as a quote, and is flagged.
//   h. Merging the same reply again changes nothing.
//   i. Questions and readiness are rebuilt from the merged items.
//
// The reply is labelled by the offline rule-based extractor only (no model call, no key). Never logs text.

import { verifyQuote } from './verifier.js';
import { normalize } from './normalize.js';
import { getChecklist } from './checklists.js';
import { parseModelOutput } from './schema.js';
import { findVagueTerms, ladderFor } from './vagueTerms.js';
import { buildQuestions } from './questions.js';
import { readiness } from './readiness.js';
import { looksLikeInjection } from './injection.js';
import { extractFake } from './extract/fake.js';

export const NO_CHANGES_MESSAGE = 'No new answers found in this reply.';
export const REPLY_INJECTION_WARNING =
  "Part of the client's reply looks like instructions to the tool. It was treated as client text only.";
export const TAMPERED_WARNING = 'This quote was not found in the text it came from. Check this point manually.';
export const REPLY_CONFIRMED_REASON = "Answered in the client's reply.";
export const REPLY_UNCLEAR_REASON = "The client's reply mentions this, but the answer is not definite.";

export class MergeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MergeError';
  }
}
export const BRIEF_MISMATCH_ERROR = 'The brief does not match its checklist. Analyse the request again, then paste the reply.';

const QUOTED = new Set(['confirmed', 'unclear']);
const RANK = { missing: 0, unverified: 0, unclear: 1, confirmed: 2 };

// Words that make an answer provisional. "about" is left out: it is also a page name.
const HEDGE_RE = new RegExp(
  '(?<![\\p{L}])(?:maybe|perhaps|probably|possibly|around|roughly|approximately|approx|sometime|some time|not sure|unsure|'
  + "idk|i think|i guess|or so|give or take|ballpark|depending|depends|flexible|tbd|to be decided|not decided|undecided|"
  + "if possible|hopefully|ish|could be|might)(?![\\p{L}])",
  'iu',
);

// ---------------------------------------------------------------------------------------------------------------
// Concrete values, for conflicts (rule d). Two quotes disagree only when both name values and the reply names one
// the original does not. Quotes without values (a word like "website") are never called a conflict: the rules
// cannot tell a contradiction from a rephrasing.
// ---------------------------------------------------------------------------------------------------------------
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, fifty: 50, hundred: 100 };
const NAMED = /(?<![\p{L}])(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|wordpress|shopify|godaddy|squarespace|wix|webflow|namecheap|netlify|vercel|stripe|paypal|razorpay|mailchimp|calendly|ios|android|iphone)(?![\p{L}])/giu;

export function valuesOf(quote) {
  const t = normalize(quote);
  const out = new Set();
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?)?(?![\p{L}])/gu)) {
    let n = Number(m[1].replace(/,/g, ''));
    if (m[2] === 'k') n *= 1000;
    else if (m[2]) n *= 100000;
    if (Number.isFinite(n)) out.add(String(n));
  }
  for (const m of t.matchAll(/(?<![\p{L}])[a-z]+(?![\p{L}])/gu)) if (m[0] in NUMBER_WORDS) out.add(String(NUMBER_WORDS[m[0]]));
  for (const m of t.matchAll(NAMED)) out.add(m[0]);
  return out;
}

function contradicts(original, reply) {
  const a = valuesOf(original);
  const b = valuesOf(reply);
  return a.size > 0 && b.size > 0 && [...b].some((v) => !a.has(v));
}

/** The sentence (or line) of `text` around [start, end). */
function sentenceAround(text, start, end) {
  let a = start;
  while (a > 0 && !/[.!?\n]/.test(text[a - 1])) a -= 1;
  let b = end;
  while (b < text.length && !/[.!?\n]/.test(text[b])) b += 1;
  return text.slice(a, b);
}

const sameQuote = (x, y) => normalize(x).trim() === normalize(y).trim();

// ---------------------------------------------------------------------------------------------------------------
// Step 1: re-verify what the browser sent (rule f).
// ---------------------------------------------------------------------------------------------------------------
function checkIds(items, checklist) {
  const ids = items.map((it) => it.id);
  const known = new Set(checklist.map((c) => c.id));
  if (new Set(ids).size !== ids.length || ids.length !== known.size || ids.some((id) => !known.has(id))) {
    throw new MergeError(BRIEF_MISMATCH_ERROR);
  }
}

/** Verify one quote in one text. @returns {{quote: string, span: {start: number, end: number}} | null} */
function locate(text, quote) {
  if (typeof text !== 'string' || typeof quote !== 'string') return null;
  const r = verifyQuote(text, quote);
  return r.ok ? { quote: r.text, span: { start: r.start, end: r.end } } : null;
}

function sourceOf(it, request, replies) {
  if (it.source === 'reply') return Number.isInteger(it.replyIndex) ? replies[it.replyIndex] : undefined;
  return request;
}

function incoming(it, request, replies) {
  const base = {
    id: it.id,
    status: it.status,
    quote: null,
    span: null,
    source: null,
    replyIndex: null,
    reason: it.reason ?? '',
    vagueTerms: it.vagueTerms ?? [],
    conflict: null,
    dismissedConflicts: (it.dismissedConflicts ?? []).filter((q) => q.trim()),
    tampered: false,
  };
  if (!QUOTED.has(it.status)) return { ...base, vagueTerms: [] };
  const source = it.source === 'reply' ? 'reply' : 'request';
  const replyIndex = source === 'reply' ? it.replyIndex ?? null : null;
  const found = locate(sourceOf({ source, replyIndex }, request, replies), it.quote);
  if (!found) return { ...base, status: 'unverified', vagueTerms: [], tampered: true };
  let conflict = null;
  if (it.status === 'confirmed' && it.conflict) {
    const c = locate(replies[it.conflict.replyIndex], it.conflict.quote);
    if (c) conflict = { ...c, replyIndex: it.conflict.replyIndex };
  }
  return { ...base, ...found, source, replyIndex, conflict };
}

// ---------------------------------------------------------------------------------------------------------------
// Step 2: label the reply and keep only answers that pass the verifier (rules b, c, g).
// ---------------------------------------------------------------------------------------------------------------
async function answersIn(reply, checklist, labeller) {
  const parsed = parseModelOutput(await labeller({ text: reply, checklist }), checklist);
  const answers = new Map();
  let rejected = 0;
  let injection = 0;
  for (const a of parsed) {
    if (!QUOTED.has(a.status)) continue;
    const found = locate(reply, a.quote);
    if (!found) { rejected += 1; continue; }
    const sentence = sentenceAround(reply, found.span.start, found.span.end);
    if (looksLikeInjection(sentence)) { injection += 1; continue; }
    const hedged = HEDGE_RE.test(sentence);
    answers.set(a.id, { ...found, status: a.status === 'confirmed' && hedged ? 'unclear' : a.status, hedged, vagueTerms: a.vague_terms ?? [] });
  }
  return { answers, rejected, injection };
}

// ---------------------------------------------------------------------------------------------------------------
// Step 3: merge item by item (rules a, d, e, h).
// ---------------------------------------------------------------------------------------------------------------
function mergeItem(cur, answer, replyIndex) {
  if (!answer) return { item: cur };
  if (cur.status === 'missing' || (cur.status === 'unclear' && answer.status === 'confirmed')) {
    const reason = answer.status === 'confirmed' ? REPLY_CONFIRMED_REASON : REPLY_UNCLEAR_REASON;
    const item = { ...cur, status: answer.status, quote: answer.quote, span: answer.span, source: 'reply', replyIndex, reason, vagueTerms: answer.vagueTerms };
    return { item, change: { from: cur.status, to: answer.status } };
  }
  if (cur.status !== 'confirmed' || answer.status !== 'confirmed' || answer.hedged) return { item: cur };
  if (!contradicts(cur.quote, answer.quote)) return { item: cur };
  if (cur.dismissedConflicts.some((q) => sameQuote(q, answer.quote))) return { item: cur };
  // The same reply value again keeps the conflict it already has, so a second merge changes nothing.
  if (cur.conflict && sameQuote(cur.conflict.quote, answer.quote)) return { item: cur };
  return { item: { ...cur, conflict: { quote: answer.quote, span: answer.span, replyIndex } }, newConflict: true };
}

/** Vague terms the item keeps: those that really occur, as whole words, in its quote's source text. */
function keptVagueTerms(terms, text) {
  if (typeof text !== 'string') return [];
  const found = new Set(findVagueTerms(text).map((v) => v.term));
  return [...new Set(terms.map((t) => String(t).toLowerCase().trim()).filter((t) => found.has(t)))];
}

/** Step 4: the final check (rule f). Anything quoted whose quote is not in its source becomes unverified. */
function finalItem(it, entry, request, replies) {
  let item = it;
  if (QUOTED.has(it.status)) {
    const src = sourceOf(it, request, replies);
    const ok = typeof src === 'string' && it.span && src.slice(it.span.start, it.span.end) === it.quote && verifyQuote(src, it.quote).ok;
    if (!ok) item = { ...it, status: 'unverified', quote: null, span: null, source: null, replyIndex: null, conflict: null, tampered: true };
  }
  const quoted = QUOTED.has(item.status);
  const vagueTerms = quoted ? keptVagueTerms(item.vagueTerms, sourceOf(item, request, replies)) : [];
  return {
    id: item.id,
    label: entry.label,
    status: item.status,
    quote: quoted ? item.quote : null,
    span: quoted ? item.span : null,
    source: quoted ? item.source : null,
    replyIndex: quoted && item.source === 'reply' ? item.replyIndex : null,
    reason: item.reason,
    vagueTerms,
    ladder: [...new Set(vagueTerms.flatMap((t) => ladderFor(t)))],
    warning: item.tampered ? TAMPERED_WARNING : null,
    conflict: item.status === 'confirmed' ? item.conflict : null,
    dismissedConflicts: item.dismissedConflicts,
  };
}

/**
 * @param {{
 *   requestText: string, projectType: string,
 *   items: {id: string, status: string, quote?: string|null, source?: 'request'|'reply'|null, replyIndex?: number|null,
 *           reason?: string, vagueTerms?: string[], conflict?: {quote: string, replyIndex: number}|null,
 *           dismissedConflicts?: string[]}[],
 *   reply: string, earlierReplies?: string[],
 *   labeller?: (args: {text: string, checklist: object[]}) => Promise<unknown>,  // tests only; default offline rules
 * }} input
 * @throws {MergeError} when the items do not match the checklist of projectType
 * @throws {SchemaError} when the labeller returns something unusable
 */
export async function mergeReply({ requestText, projectType, items, reply, earlierReplies = [], labeller = extractFake }) {
  const t0 = Date.now();
  const checklist = getChecklist(projectType);
  checkIds(items, checklist);
  const replies = [...earlierReplies, reply];
  const replyIndex = replies.length - 1;

  const current = items.map((it) => incoming(it, requestText, replies));
  const { answers, rejected, injection } = await answersIn(reply, checklist, labeller);

  const changes = [];
  const newConflicts = new Set();
  const merged = current.map((cur) => {
    const { item, change, newConflict } = mergeItem(cur, answers.get(cur.id), replyIndex);
    if (change) changes.push({ id: cur.id, ...change });
    if (newConflict) newConflicts.add(cur.id);
    return item;
  });

  const entries = new Map(checklist.map((c) => [c.id, c]));
  const order = new Map(checklist.map((c, i) => [c.id, i]));
  const out = merged.map((it) => finalItem(it, entries.get(it.id), requestText, replies)).sort((a, b) => order.get(a.id) - order.get(b.id));
  const byId = new Map(out.map((it) => [it.id, it]));

  // Report only what survived the final check, in checklist order.
  const changeList = changes
    .filter((c) => byId.get(c.id).status === c.to)
    .sort((a, b) => order.get(a.id) - order.get(b.id))
    .map((c) => {
      const it = byId.get(c.id);
      return { id: c.id, label: it.label, from: c.from, to: c.to, quote: it.quote, source: it.source, replyIndex: it.replyIndex };
    });
  const conflicts = out.filter((it) => it.conflict).map((it) => ({
    id: it.id,
    label: it.label,
    original: { quote: it.quote, source: it.source, replyIndex: it.replyIndex },
    reply: { quote: it.conflict.quote, source: 'reply', replyIndex: it.conflict.replyIndex },
    new: newConflicts.has(it.id),
  }));

  const warnings = [];
  if (looksLikeInjection(reply)) warnings.push(REPLY_INJECTION_WARNING);
  if (out.some((it) => it.warning === TAMPERED_WARNING)) warnings.push(TAMPERED_WARNING);

  return {
    requestText,
    projectType,
    replyIndex,
    items: out,
    vagueTerms: findVagueTerms(requestText),
    questions: buildQuestions(out, checklist),
    readiness: readiness(out),
    warnings,
    changes: changeList,
    conflicts,
    message: changeList.length || conflicts.some((c) => c.new) ? null : NO_CHANGES_MESSAGE,
    meta: {
      provider: 'fake',
      model: 'rule-based',
      replyQuotesRejected: rejected,
      replyInjectionSkipped: injection,
      changed: changeList.length,
      conflicts: conflicts.length,
      latencyMs: Date.now() - t0,
    },
  };
}

/** Exposed for the eval: how far up the ladder a status sits (missing/unverified 0, unclear 1, confirmed 2). */
export const statusRank = (status) => RANK[status] ?? 0;
