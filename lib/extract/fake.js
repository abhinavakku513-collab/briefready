// Offline rule-based extractor: no key, no network, deterministic. Also the demo fallback.
// Returns the same raw shape as the model tool (ModelOutput), so it goes through the same
// schema check and verifier. Every quote is a verbatim slice of the request.

import { findVagueTerms } from '../vagueTerms.js';
import { looksLikeInjection } from '../injection.js';
import { MISSING_REASON } from '../schema.js';

const MAX_QUOTE = 120;
// Clause ends: sentence punctuation + whitespace (not after Dr. Mr. e.g. ...), newlines, ", ",
// and <client_request> tags (so real text after an injected tag is still read).
const CLAUSE_RE = /(?<!\b(?:Dr|Mr|Mrs|Ms|St|e\.g|i\.e)\.)(?<=[.!?;])\s+|\n+|,\s+|<\/?\s*client_request\s*>/gi;
const SENTENCE_RE = /(?<!\b(?:Dr|Mr|Mrs|Ms|St|e\.g|i\.e)\.)(?<=[.!?;])\s+|\n+|<\/?\s*client_request\s*>/gi;

const SCOPE_TERMS = ['some', 'a few', 'several', 'simple', 'basic', 'etc', 'user-friendly', 'user friendly',
  'intuitive', 'responsive', 'scalable', 'and so on', 'stuff', 'things'];
const RELEVANT = {
  design_direction: ['modern', 'clean', 'minimal', 'sleek', 'professional', 'nice', 'beautiful', 'premium', 'elegant', 'engaging'],
  deadline: ['quickly', 'asap', 'as soon as possible', 'soon', 'urgent', 'fast'],
  budget: ['cheap', 'affordable', 'reasonable', 'flexible'],
  pages: ['some', 'a few', 'several', 'simple', 'basic', 'etc'],
  features: ['user-friendly', 'user friendly', 'intuitive', 'responsive', 'scalable', 'etc', 'and so on', 'stuff', 'things'],
  reference_sites: ['like other sites'],
  scope: SCOPE_TERMS,
};
// For these items an unclear label quotes only the vague word ("modern", "quickly").
const QUOTE_VAGUE_WORD = new Set(['design_direction', 'deadline']);
// Generic deliverable verbs: tried last, and never enough to confirm a deliverable on their own.
const DELIVERABLE_VERBS = new Set(['build', 'create', 'make', 'design', 'develop', 'write']);

const MARKERS = [
  ['a web address', /https?:\/\/|\bwww\.|\b[\w-]+\.(?:com|org|net|io|co|in|dev|app)\b/i],
  ['an amount of money', /[$₹€£]|\b(?:rs|inr|usd|eur|gbp)\b/i],
  ['a date', /\b(?:january|february|march|april|june|july|august|september|october|november|december)\b/i],
  ['a date', /\bMay\b/],
  ['a named tool', /\b(?:wordpress|shopify|godaddy|squarespace|wix|webflow|namecheap|netlify|vercel|stripe|paypal|razorpay|mailchimp|calendly)\b/i],
  ['a number', /\d/],
];
// A named feature is a concrete value for the 'features' item.
const NAMED_FEATURE = /(?<![\p{L}\p{N}_-])(?:form|booking|payment|checkout|cart|login|sign up|search|newsletter|blog|shop|chat|calendar|map)(?![\p{L}\p{N}_-])/iu;
const PAGE_NAMES =/\b(?:home|homepage|about|services|contact|gallery|faq|menu|blog|shop|team|portfolio|pricing|testimonials|careers)\b/gi;
const NAMED_PERSON = /\b(?:Dr|Mr|Mrs|Ms|Prof)\.?\s+[A-Z][a-z]+/;
// A plain feature list ("Menu with prices\nOpening hours\nMap location") names concrete features even without a keyword.
const LIST_ITEMS = new Set(['features', 'scope']);
const MIN_LIST_LINES = 3;
const MAX_LIST_WORDS = 8;
const BULLET = /^(?:[-*•]|\d+[.)])\s+/;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word match for letter/digit/space keywords; plain substring for the rest ("$", "www.").
 *  A hyphen counts as part of a word (as in lib/vagueTerms.js), so "photos" does not hit "example-photos". */
function keywordRe(kw) {
  const body = escapeRe(kw).replace(/ /g, '\\s+');
  return /^[\p{L}\p{N} ]+$/u.test(kw) ? new RegExp(`(?<![\\p{L}\\p{N}_-])${body}(?![\\p{L}\\p{N}_-])`, 'iu') : new RegExp(body, 'iu');
}

/** Split into pieces with original offsets; trim whitespace and trailing punctuation. */
function split(text, re) {
  const out = [];
  const push = (a, b) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /[\s.!?;:,]/.test(text[b - 1])) b--;
    if (b > a) out.push({ start: a, end: b, text: text.slice(a, b) });
  };
  let last = 0;
  for (const m of text.matchAll(re)) { push(last, m.index); last = m.index + m[0].length; }
  push(last, text.length);
  return out;
}

/** At most MAX_QUOTE characters of the clause, cut at word boundaries, keeping the keyword at `at`. */
function trimQuote(s, at) {
  if (s.length <= MAX_QUOTE) return s;
  let start = at > 40 ? s.lastIndexOf(' ', at - 40) + 1 : 0;
  let end = Math.min(s.length, start + MAX_QUOTE);
  if (end < s.length) {
    const sp = s.lastIndexOf(' ', end);
    if (sp > at) end = sp;
  }
  return s.slice(start, end).replace(/[\s.!?;:,]+$/, '');
}

function findHit(entry, clauses) {
  const kws = entry.id === 'deliverable'
    ? [...entry.keywords.filter((k) => !DELIVERABLE_VERBS.has(k)), ...entry.keywords.filter((k) => DELIVERABLE_VERBS.has(k))]
    : entry.keywords;
  for (const kw of kws) {
    const re = keywordRe(kw);
    for (const clause of clauses) {
      const m = re.exec(clause.text);
      if (m) return { kw, clause, index: m.index, matched: m[0] };
    }
  }
  return null;
}

function findMarker(id, clause, sentences) {
  for (const [name, re] of MARKERS) if (re.test(clause.text)) return name;
  if (id === 'pages') {
    const sentence = sentences.find((s) => s.start <= clause.start && clause.end <= s.end)?.text ?? clause.text;
    const names = new Set((sentence.match(PAGE_NAMES) ?? []).map((n) => n.toLowerCase()));
    if (names.size >= 2) return 'a list of pages';
  }
  if (id === 'approver' && NAMED_PERSON.test(clause.text)) return 'a named person';
  if (id === 'features' && NAMED_FEATURE.test(clause.text)) return 'a named feature';
  return null;
}

const item = (id, status, quote, reason, vague_terms = []) => ({ id, status, quote, reason, vague_terms });

/** A short line that is a list entry, not a sentence: 1-8 words, no sentence or colon ending, no injection. */
function isListLine(t) {
  const words = t.replace(BULLET, '').split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= MAX_LIST_WORDS && /\p{L}/u.test(t) && !/[.?!:]$/.test(t) && !looksLikeInjection(t);
}

/**
 * The first run of at least 3 consecutive list lines (no blank line between), each with original offsets.
 * Quotes are the line without its bullet and trailing comma/semicolon, so they stay verbatim slices.
 * @returns {{start: number, end: number, text: string}[] | null}
 */
function findFeatureList(src) {
  let run = [];
  let pos = 0;
  for (const raw of src.split('\n')) {
    const lineStart = pos;
    pos += raw.length + 1;
    const t = raw.trim();
    if (t && isListLine(t)) {
      const body = t.replace(BULLET, '').replace(/[,;]+$/, '').trimEnd();
      const start = lineStart + raw.indexOf(t) + (t.length - t.replace(BULLET, '').length);
      run.push({ start, end: start + body.length, text: body });
      continue;
    }
    if (run.length >= MIN_LIST_LINES) return run;
    run = [];
  }
  return run.length >= MIN_LIST_LINES ? run : null;
}

/** Features/scope from a plain list: Unclear on the first vague entry, else Confirmed on the most descriptive one. */
function labelFromList(entry, list) {
  const relevant = new Set(RELEVANT[entry.id] ?? []);
  for (const line of list) {
    const vague = findVagueTerms(line.text).filter((v) => relevant.has(v.term));
    if (vague.length) {
      return item(entry.id, 'unclear', trimQuote(line.text, vague[0].start),
        `Mentions '${vague[0].term}', which two people could build differently.`, [...new Set(vague.map((v) => v.term))]);
    }
  }
  const pick = list.find((l) => l.text.includes(' ')) ?? list[0];
  return item(entry.id, 'confirmed', trimQuote(pick.text, 0), `Part of a list of ${list.length} named features.`);
}

const inList = (list, clause) => list?.some((l) => l.start <= clause.start && clause.end <= l.end);

function labelItem(entry, clauses, sentences, list) {
  const hit = findHit(entry, clauses);
  const listItem = LIST_ITEMS.has(entry.id) && list;
  if (!hit && listItem) return labelFromList(entry, list);
  if (!hit) return item(entry.id, 'missing', null, MISSING_REASON);
  const { kw, clause, index } = hit;
  if (entry.id === 'deliverable' && !DELIVERABLE_VERBS.has(kw)) {
    return item(entry.id, 'confirmed', hit.matched, `Names the deliverable: '${kw}'.`);
  }
  const relevant = new Set(RELEVANT[entry.id] ?? []);
  const vague = findVagueTerms(clause.text).filter((v) => relevant.has(v.term));
  if (vague.length) {
    const quote = QUOTE_VAGUE_WORD.has(entry.id) ? vague[0].text : trimQuote(clause.text, index);
    return item(entry.id, 'unclear', quote, `Mentions '${vague[0].term}', which two people could build differently.`,
      [...new Set(vague.map((v) => v.term))]);
  }
  const marker = findMarker(entry.id, clause, sentences);
  if (marker) return item(entry.id, 'confirmed', trimQuote(clause.text, index), `Mentions '${kw}' with ${marker}.`);
  if (listItem && inList(list, clause)) return labelFromList(entry, list);
  return item(entry.id, 'unclear', trimQuote(clause.text, index), `Mentions '${kw}' but gives no concrete value.`);
}

/**
 * @param {{text: string, checklist: {id: string, keywords: string[]}[]}} args
 * @returns {Promise<{items: {id: string, status: string, quote: string|null, reason: string, vague_terms: string[]}[]}>}
 */
export async function extractFake({ text, checklist }) {
  const src = String(text ?? '');
  const clauses = split(src, CLAUSE_RE).filter((c) => !looksLikeInjection(c.text));
  const sentences = split(src, SENTENCE_RE);
  const list = findFeatureList(src);
  return { items: checklist.map((entry) => labelItem(entry, clauses, sentences, list)) };
}
