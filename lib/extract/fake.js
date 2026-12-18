// Offline rule-based extractor: no key, no network, deterministic. Also the demo fallback.
// Returns the same raw shape as the model tool (ModelOutput), so it goes through the same
// schema check and verifier. Every quote is a verbatim slice of the request.

import { findVagueTerms } from '../vagueTerms.js';
import { looksLikeInjection } from '../injection.js';
import { MISSING_REASON } from '../schema.js';
import { maskListMarkers } from '../listMarkers.js';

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
  // Round 3 items
  style_references: ['modern', 'clean', 'minimal', 'sleek', 'professional', 'nice', 'beautiful', 'premium', 'elegant', 'cute', 'calm', 'fancy', 'cosy'],
  core_features: SCOPE_TERMS,
  concepts_revisions: ['unlimited'],
};
RELEVANT.budget.push('tight');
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
  if (id === 'deadline' && END_POINT_RE.test(clause.text)) return 'an end point';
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

// ---------------------------------------------------------------------------------------------------------------
// Deadline and budget rules for every checklist (evals/notes/LABELLING_NOTES.md).
// - An end point ("by end of next month", "by end of the month") is a concrete deadline.
// - Two values joined by "or" ("Friday or next week", "5k or 10k") are two options: Unclear.
// - An amount with a condition ("50k but can stretch to 1.5 lakh", "10k-40k depending") is Unclear.
// Checked on the whole sentence, because the condition often sits after a comma.
// ---------------------------------------------------------------------------------------------------------------
const END_POINT_RE = /\bend of (?:the|this|next) (?:month|week|year|quarter)\b/i;
const OPTION_VALUE = {
  deadline: /\d|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|weekend|next week|next month|end of)\b/i,
  budget: /\d|[$₹€£]|\blakhs?\b/i,
};
const BUDGET_CONDITION_RE = /\b(?:depending|depends|stretch|negotiable|flexible)\b|\bbut (?:if|can|could|we can|maybe)\b|\bif (?:needed|required|it'?s|its)\b|\bcan go (?:up|higher)\b/i;

/** @returns {string|null} why a deadline or budget is Unclear despite naming a value */
function openValue(id, sentence) {
  const value = OPTION_VALUE[id];
  if (!value) return null;
  const parts = sentence.split(/\s+or\s+/i);
  if (parts.length >= 2 && parts.filter((p) => value.test(p)).length >= 2) return 'gives two options';
  if (id === 'budget' && value.test(sentence) && BUDGET_CONDITION_RE.test(sentence)) return 'gives an amount with a condition';
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// General checklist: a verb asking for work names the deliverable ("fix the barcode scanner", "set up a VPN").
// Base forms only, so "we moved offices" or "fixed it ourselves" are not requests.
// ---------------------------------------------------------------------------------------------------------------
const ACTION_RE = /(?<![\p{L}])(?:fix|set up|install|migrate|configure|move|recover)(?![\p{L}])/iu;
// The job phrase ends where the when, why or for-whom starts.
const ACTION_END_RE = /\s+(?:for|by|before|after|so|because|within|until|asap|today|tomorrow|this week|next week|please)(?![\p{L}])/iu;
const NOT_A_THING = new Set(['the', 'a', 'an', 'our', 'my', 'your', 'their', 'its', 'this', 'that', 'these', 'those', 'it',
  'them', 'all', 'some', 'up', 'again', 'now', 'and', 'or', 'things', 'stuff', 'something', 'everything', 'anything',
  'whatever', 'issues', 'issue', 'problems', 'problem', 'errors', 'bits']);

function labelAction(entry, clauses) {
  for (const clause of clauses) {
    const m = ACTION_RE.exec(clause.text);
    if (!m) continue;
    const rest = clause.text.slice(m.index + m[0].length);
    const end = ACTION_END_RE.exec(rest);
    const phrase = clause.text.slice(m.index, m.index + m[0].length + (end ? end.index : rest.length)).replace(/[\s.!?;:,]+$/, '');
    const object = phrase.slice(m[0].length).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
    const quote = trimQuote(phrase, 0);
    if (object.some((w) => !NOT_A_THING.has(w))) return item(entry.id, 'confirmed', quote, `Names the job: '${m[0].toLowerCase()}' with what it applies to.`);
    return item(entry.id, 'unclear', quote, `Mentions '${m[0].toLowerCase()}' but not what exactly.`, []);
  }
  return null;
}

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

// Round 3 items (entries with `round3: true`, see lib/checklists.js).
// Uncertain words in the clause, or a change of mind anywhere in the sentence, make an item Unclear.
const HEDGE_RE = /(?<![\p{L}])(?:maybe|not sure|idk|mostly|if possible|depending|whenever|probably|perhaps|though|if you can|i think|or even|not decided|undecided)(?![\p{L}])/iu;
const CHANGE_OF_MIND_RE = /(?<![\p{L}])(?:actually|no wait)(?![\p{L}])/iu;

const sentenceOf = (sentences, clause) => sentences.find((s) => s.start <= clause.start && clause.end <= s.end) ?? clause;
const testConcrete = (concrete, s) => (typeof concrete === 'function' ? concrete(s) : concrete.test(s));

/** A `find` pattern hit, as a clause-shaped hit whose quote is the matched value. */
function findPattern(entry, clauses) {
  if (!entry.find) return null;
  for (const clause of clauses) {
    const m = entry.find.exec(clause.text);
    if (m) return { kw: m[0], clause, index: m.index, matched: m[0], found: true };
  }
  return null;
}

function relevantVague(entry, text) {
  const relevant = new Set(RELEVANT[entry.id] ?? []);
  return [...new Set(findVagueTerms(text).filter((v) => relevant.has(v.term)).map((v) => v.term))];
}

/** The combined-item rule (docs/product/CHECKLISTS_ROUND3.md): Confirmed only when the main part is concrete. */
function labelRound3(entry, clauses, sentences, correction) {
  const hit = findPattern(entry, clauses) ?? findHit(entry, clauses);
  if (!hit) return item(entry.id, 'missing', null, MISSING_REASON);
  const { kw, clause, index } = hit;
  const sentence = sentenceOf(sentences, clause);
  const quote = trimQuote(clause.text, index);
  const vague = relevantVague(entry, clause.text);
  const hedge = HEDGE_RE.exec(clause.text) ?? (correction ? null : CHANGE_OF_MIND_RE.exec(sentence.text));
  if (hedge) {
    return item(entry.id, 'unclear', quote, `Mentions '${kw}', but '${hedge[0].toLowerCase()}' leaves it open.`, vague);
  }
  const open = openValue(entry.id, sentence.text);
  if (open) return item(entry.id, 'unclear', quote, `Mentions '${kw}' but ${open}.`, vague);
  let concrete;
  if (hit.found) concrete = true;
  else if (entry.concrete) concrete = testConcrete(entry.concrete, sentence.text);
  else concrete = Boolean(findMarker(entry.id, clause, sentences)) && !vague.length;
  if (concrete) {
    return item(entry.id, 'confirmed', entry.quoteWord ? hit.matched : quote, `Mentions '${kw}' with a concrete value.`);
  }
  return item(entry.id, 'unclear', quote,
    vague.length ? `Mentions '${vague[0]}', which two people could read differently.` : `Mentions '${kw}' but gives no concrete value.`, vague);
}

function labelItem(entry, clauses, sentences, list, correction) {
  if (entry.round3) return labelRound3(entry, clauses, sentences, correction);
  const action = entry.actionVerbs ? labelAction(entry, clauses) : null;
  if (action) return action;
  const hit = findHit(entry, clauses);
  const listItem = LIST_ITEMS.has(entry.id) && list;
  if (!hit && listItem) return labelFromList(entry, list);
  if (!hit) return item(entry.id, 'missing', null, MISSING_REASON);
  const { kw, clause, index } = hit;
  if (entry.id === 'deliverable' && !DELIVERABLE_VERBS.has(kw)) {
    return item(entry.id, 'confirmed', hit.matched, `Names the deliverable: '${kw}'.`);
  }
  const open = openValue(entry.id, sentenceOf(sentences, clause).text);
  if (open) return item(entry.id, 'unclear', trimQuote(clause.text, index), `Mentions '${kw}' but ${open}.`);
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
 * @param {{text: string, checklist: {id: string, keywords: string[]}[], correction?: boolean}} args
 *        correction: the text is one sentence that corrects an earlier answer (lib/merge.js), so "actually" introduces
 *        the new value instead of making it doubtful.
 * @returns {Promise<{items: {id: string, status: string, quote: string|null, reason: string, vague_terms: string[]}[]}>}
 */
export async function extractFake({ text, checklist, correction = false }) {
  const src = maskListMarkers(text); // same length; quotes start after the marker, so they are still exact slices
  const clauses = split(src, CLAUSE_RE).filter((c) => !looksLikeInjection(c.text));
  const sentences = split(src, SENTENCE_RE);
  const list = findFeatureList(src);
  return { items: checklist.map((entry) => labelItem(entry, clauses, sentences, list, correction)) };
}
