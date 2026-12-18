// Scope drift check (Round 3 improvement 3, task P4): after a brief is agreed, compare a later client message with it.
//
// Stateless and read-only: the browser sends the request, the merged replies, the brief it holds and the later
// message; nothing it sends is trusted, and nothing is changed or returned except flags (rule g).
//
//   a. Every flag quotes the later message exactly and passes verifyQuote (checkFlags in lib/driftReport.js).
//      A flag that does not verify is dropped, never shown.
//   b. changed_value carries the agreed quote too, with its source (request, or reply N), verified in that source.
//   c. Each line is matched against the brief first: a line whose words are all in the agreed texts is
//      already_covered, so a list of agreed features is not a list of new requests. A list line that names nothing
//      on the checklist, or a list introduced as search keywords or tags, is not a request at all.
//   d. A line is read only if it asks for something (add, also, need, instead, use ..., ... is mandatory), names a value for a brief point,
//      restates the brief ("just to confirm"), or is a list entry. Questions and thanks alone are not drift.
//   e. Text that reads like instructions to the tool is flagged in warnings and skipped clause by clause, so it
//      never creates or removes a flag by itself.
//   f. Pure rules over the inputs: the same check twice gives the same flags.
//
// Follow-up rules:
//   - A line that drops an agreed item ("we don't need X after all", "remove X", "skip X") is a changed_value with
//     change "removed", quoting the agreed sentence that named X. Dropping something never agreed is not a flag.
//   - Something the request or a reply excluded ("no blog please") is not agreed: asking for it later is a
//     changed_value with change "was_excluded", quoting the exclusion. It is never "already covered".
//   - The client offering information ("I'll send the photos", "attaching the logo") is not drift.
//
//   - One quote never carries both a changed_value and a new_request. When a sentence holds both, each flag quotes its own
//     part ("Our budget is now $3,000" / "we want a blog"); when they cannot be told apart, only changed_value is kept.
//
// Offline rules only (no model call, no key): the same keyword rules as the offline extractor, and the value rules
// of the answer merge (lib/merge.js valuesOf). Never logs text.

import { verifyQuote } from './verifier.js';
import { normalize } from './normalize.js';
import { maskListMarkers } from './listMarkers.js';
import { getChecklist } from './checklists.js';
import { looksLikeInjection } from './injection.js';
import { extractFake } from './extract/fake.js';
import { parseModelOutput } from './schema.js';
import { valuesOf } from './merge.js';
import { checkFlags, NO_DRIFT_MESSAGE } from './driftReport.js';

export { NO_DRIFT_MESSAGE };
export const DRIFT_INJECTION_WARNING =
  'Part of the later message looks like instructions to the tool. It was treated as client text only and created no flags.';
export const DRIFT_TAMPERED_WARNING =
  'Some quotes in the brief were not found in the text they came from. Those points were not counted as agreed.';
export const DRIFT_BRIEF_MISMATCH_ERROR =
  'The brief does not match its checklist. Analyse the request again, then check the message.';

export class DriftError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DriftError';
  }
}

const QUOTED = new Set(['confirmed', 'unclear']);

// ---------------------------------------------------------------------------------------------------------------
// Words. A line asks for something when it has a request word (rule d). "Can you let me know when it is ready?" has
// one, but every other word in it is a stopword, so it names nothing and gives no flag.
// ---------------------------------------------------------------------------------------------------------------
const REQUEST_RE = /(?<![\p{L}])(?:(?:can|could|may) (?:we|i) (?:have|get|do)|(?:can|could|would|will) you|add|adding|also|include|including|one more|another|extra|instead|as well|need|needs|want|wants|would like|['’]d like|change|switch|replace|increase|extend|move|push|bump|upgrade|make it|make the|make them|go to|go up)(?![\p{L}])/iu;
// Instructions without a request word. Read clause by clause and never in a question ("What is mandatory?").
//   - "use", "give", "follow", "check" only as an instruction: first in the clause, after "please", "and" and similar,
//     or after a place ("for the opening times use ..."). With a person or "to" before it, it is information ("we use
//     Dropbox", "I'll check", "happy to use"). Talk about the work is left out ("check your inbox", "give me a call").
//   - "... is mandatory", "make ... mandatory", "... should be ...", "... should not ...", except reassurance and plans
//     ("should be fine", "I should be back").
const VERB_RE = /(?<![\p{L}\p{N}'’-])(?:use|give|follow|check)(?=\s+[\p{L}\p{N}"'“‘])(?!\s+(?:only|case|cases|of|and|or|up|with|in|back|out|if|whether|it|that|your|my)(?![\p{L}]))(?!\s+(?:me|us|it|them)\s+(?:a |an |some |few |the |until |till |more |quick |couple |of )*(?:call|ring|shout|time|moment|minutes?|hours?|days?|weeks?|week|day|bit|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?![\p{L}]))/giu;
const LEAD_OK_RE = /^(?:$|(?:for|in|on|at|from|under)\s)|(?:^|\s)(?:please|also|and|then|just|but|so)$/iu;
const LEAD_PERSON_RE = /(?<![\p{L}])(?:i|we|you|he|she|it|they|who|which|that|to|let|will|can|could|would|may|might)(?![\p{L}])/iu;
const MANDATORY_RE = /(?<![\p{L}])(?:(?:is|are) mandatory|make (?:[^\s,.;:!?]+\s+){1,8}mandatory)(?![\p{L}])/iu;
const SHOULD_RE = /(?<![\p{L}])(?:should be|should not|shouldn['’]t)(?![\p{L}])(?!\s+(?:be\s+)?(?:all\s+)?(?:a\s+|an\s+|any\s+|too\s+|very\s+)?(?:fine|ok|okay|good|great|ready|enough|easy|hard|done|finished|able|there|here|back|home|free|available|happy|sent|attached|long|problem|problems|issue|issues|trouble|matter|worry|take long|everything|all|it)(?![\p{L}]))/iu;
const SHOULD_PERSON_RE = /(?<![\p{L}])(?:i|we|you|he|she|they)\s+(?:should|shouldn['’]t)(?![\p{L}])/iu;

/** True when a clause gives an instruction ("use a serif typeface", "the phone number is mandatory"). */
function instructs(text) {
  return splitBy(maskListMarkers(text), 0, text.length, /[,;:.!]\s+/g).some(({ text: t }) => {
    if (MANDATORY_RE.test(t) || (SHOULD_RE.test(t) && !SHOULD_PERSON_RE.test(t))) return true;
    return [...t.matchAll(VERB_RE)].some((m) => {
      const lead = t.slice(0, m.index).trim();
      return LEAD_OK_RE.test(lead) && !LEAD_PERSON_RE.test(lead);
    });
  });
}

const RESTATE_RE = /(?<![\p{L}])(?:confirm|confirming|as agreed|as discussed|to recap|recap)(?![\p{L}])/iu;

// Words that never make a line new on their own: grammar, politeness, request words, and talk about the work.
const STOPWORDS = new Set(`
a about above after again all also am an and another any are aren around as at be because been before being below
between both but by can cannot could couldn did didn do does doesn doing don down during each either else even ever
every few for from further had has have having he her here hers him his how however i if in into is isn it its itself
just let lets me more most much must my myself no nor not now of off on once one only or other our ours out over own
per please same she should so some such than that the their them then there these they this those through to too
under until up upon us very was we were what when where which while who whom why will with within without would you
your yours yes ok okay hi hello hey dear regards cheers best thanks thank thx great good nice lovely perfect awesome
amazing love like looks look looking happy glad sure really quite still already actually just maybe perhaps think
add adding added also include including included need needs needed want wants wanted change changes changed switch
replace increase extend move push bump upgrade moved pushed switched replaced increased extended make made making go going get getting got put use using used instead
extra well more less new another one two three four five six seven eight nine ten
confirm confirming confirmed recap agreed discussed mentioned said told list again note noted
know tell let send sent share check checking see seen show call talk chat meet meeting email message reply update
ready done finish finished start started begin work working job project thing things stuff bit bits something
anything everything everyone someone lot lots way ways time times today tomorrow soon later earlier first last next
able possible kind sort part longer stay stays stayed remain remains unchanged
invoice invoices receipt receipts resend`.trim().split(/\s+/));

const WORD_RE = /\p{L}[\p{L}'’-]*/gu;

/** Rough singular, so "pages" matches "page" and "galleries" matches "gallery". */
function stem(word) {
  const w = word.toLowerCase().replace(/['’]s$/, '');
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

const stemsOf = (text) => new Set((normalize(text).match(WORD_RE) ?? []).map(stem));

/** The words of a line that could name something: not grammar, not request words, at least 3 letters. */
function termsOf(text) {
  // "I'll" -> "i", "don't" -> "don": a contraction is never a new thing.
  const words = (normalize(text).match(WORD_RE) ?? []).map((w) => w.toLowerCase().replace(/['’](?:ll|re|ve|d|m|t)$/, ''));
  return [...new Set(words.filter((w) => !STOPWORDS.has(w)).map(stem))].filter((s) => s.length >= 3 && !STOPWORDS.has(s));
}

// ---------------------------------------------------------------------------------------------------------------
// Splitting the later message into units: list lines, and sentences of the other lines. Offsets are kept, so each
// unit is an exact slice of the message.
// ---------------------------------------------------------------------------------------------------------------
const BULLET = /^(?:[-*•]|\d+[.)])\s+/;
const MAX_LIST_WORDS = 8;
const MIN_LIST_LINES = 3;
const SENTENCE_END = /(?<!\b(?:Dr|Mr|Mrs|Ms|St|e\.g|i\.e))(?<=[.!?])\s+/g;
const CLAUSE_END = /[,;]\s+/g;
// Dropping or excluding something. Longer phrases first, so "no longer need X" is read as a whole. "no" must be
// followed by a word ("No, the budget is fine" is not a negation). Used on the agreed texts and on the later message.
const NEG_RE = /(?<![\p{L}'’])(?:(?:do not|don['’]t|does not|doesn['’]t|won['’]t|will not|no longer|not) (?:want|need|require)|not interested in|no need for|get rid of|leave out|take out|forget about|exclude|excluding|remove|drop|cancel|skip|without|no)(?![\p{L}'’])[ \t]+/giu;
// The object of a negation ends at punctuation or a joining word, and is at most 4 words long.
// "and" ends it only when a new request follows ("remove the blog and add a shop").
const OBJECT_END_RE = /[.,;:!?\n]|(?<![\p{L}])(?:but|because|since|so|as|and then|instead|for now|and (?=(?:add|also|include|can|could|please|make|put|use|we|i|you)(?![\p{L}])))(?![\p{L}])/iu;
const MAX_OBJECT_WORDS = 4;
// Words too general to be the thing that was dropped ("we don't need a new website" is not a removal of the website).
const GENERIC = new Set(['website', 'site', 'web', 'page', 'app', 'thing', 'version']);

// The client giving information, not asking for work: "I'll send the photos", "we will share the menu",
// "attaching the logo", "here are the photos", "I have uploaded the logo", "please find the menu attached".
const INFO_RE = /(?<![\p{L}])(?:(?:i|we)(?:['’]ll| will| can| are going to| shall| have| ['’]ve|['’]ve| already)?(?: also)? (?:send|share|provide|supply|upload|email|forward|attach|sent|shared|provided|uploaded|emailed|forwarded|attached)|attaching|attached|enclosed|here (?:is|are)|please find)(?![\p{L}])/iu;

// A list introduced as search keywords, hashtags or tags is not a list of requests (Round 3 spec, rule c).
const KEYWORD_INTRO_RE = /(?<![\p{L}])(?:key ?words?|key ?phrases?|search terms?|search phrases?|hashtags?|tags|seo terms?)(?![\p{L}])/iu;

/** Trim spaces, a leading bullet and trailing punctuation; null when nothing is left. */
function piece(text, start, end) {
  let a = start;
  let b = end;
  while (a < b && /\s/.test(text[a])) a += 1;
  const bullet = BULLET.exec(text.slice(a, b));
  if (bullet) a += bullet[0].length;
  while (b > a && /[\s.!?;:,]/.test(text[b - 1])) b -= 1;
  return b > a ? { start: a, end: b, text: text.slice(a, b), question: /\?\s*$/.test(text.slice(start, end)) } : null;
}

function splitBy(text, start, end, re) {
  const out = [];
  let last = start;
  const part = text.slice(start, end);
  for (const m of part.matchAll(re)) {
    const p = piece(text, last, start + m.index);
    if (p) out.push(p);
    last = start + m.index + m[0].length;
  }
  const p = piece(text, last, end);
  if (p) out.push(p);
  return out;
}

const shortLine = (t) => {
  const words = t.replace(BULLET, '').split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= MAX_LIST_WORDS && /\p{L}/u.test(t) && !/[.?!:]$/.test(t);
};

/** @returns {{start: number, end: number, text: string, question: boolean, list: boolean}[]} */
export function splitMessage(text) {
  const lines = [];
  let pos = 0;
  for (const raw of text.split('\n')) {
    lines.push({ start: pos, end: pos + raw.length, t: raw.trim() });
    pos += raw.length + 1;
  }
  // A list line: a bulleted line, or a short line in a run of at least 3 short lines.
  const isList = lines.map((l) => Boolean(l.t) && shortLine(l.t) && BULLET.test(l.t));
  for (let i = 0; i < lines.length;) {
    let j = i;
    while (j < lines.length && lines[j].t && shortLine(lines[j].t)) j += 1;
    if (j - i >= MIN_LIST_LINES) for (let k = i; k < j; k += 1) isList[k] = true;
    i = j > i ? j : i + 1;
  }
  const units = [];
  let keywordList = false; // the line before this list run introduces search keywords
  lines.forEach((l, i) => {
    if (!l.t) return;
    if (isList[i]) {
      if (keywordList) return;
      const p = piece(text, l.start, l.end);
      if (p) units.push({ ...p, list: true });
      return;
    }
    keywordList = KEYWORD_INTRO_RE.test(l.t);
    for (const s of splitBy(text, l.start, l.end, SENTENCE_END)) units.push({ ...s, list: false });
  });
  return units;
}

/** Rule e: a unit with instructions to the tool keeps only its clauses that have none. */
function withoutInjection(text, unit) {
  if (!looksLikeInjection(unit.text)) return { units: [unit], injected: false };
  const clauses = splitBy(text, unit.start, unit.end, CLAUSE_END).filter((c) => !looksLikeInjection(c.text));
  return { units: clauses.map((c) => ({ ...c, list: false })), injected: true };
}

/**
 * Negated objects in a text: "no blog please" → {terms: ["blog"], start, end} where [start, end) covers the
 * negation and its object. Objects without a content word ("no later than March 3", "no worries" keeps "worries")
 * are dropped; values (numbers, months) never count as the object.
 */
function negationsIn(text) {
  const out = [];
  for (const m of text.matchAll(NEG_RE)) {
    const from = m.index + m[0].length;
    const rest = text.slice(from);
    const stop = OBJECT_END_RE.exec(rest);
    const words = rest.slice(0, stop ? stop.index : rest.length).split(/\s+/).filter(Boolean).slice(0, MAX_OBJECT_WORDS);
    const object = words.join(' ');
    const values = new Set([...valuesOf(object)].map(stem));
    const terms = termsOf(object).filter((w) => !GENERIC.has(w) && !values.has(w));
    if (terms.length) out.push({ terms, start: m.index, end: from + rest.indexOf(words.at(-1)) + words.at(-1).length });
  }
  return out;
}

/**
 * What the request and the merged replies agree to, as words, and what they exclude.
 * positive: stems used outside any negation. excluded: stem → the sentence that excluded it (a verbatim slice of its
 * source, so it passes the final check). sentences: every sentence with its source, to quote what a removal drops.
 */
function readAgreedTexts(requestText, replies) {
  const sources = [{ text: requestText, source: 'request', replyIndex: null },
    ...replies.map((text, i) => ({ text, source: 'reply', replyIndex: i }))];
  const positive = new Set();
  const excluded = new Map();
  const sentences = [];
  for (const src of sources) {
    const units = splitMessage(src.text);
    let blanked = src.text;
    for (const n of negationsIn(src.text)) {
      blanked = blanked.slice(0, n.start) + ' '.repeat(n.end - n.start) + blanked.slice(n.end);
      const unit = units.find((u) => u.start <= n.start && n.start < u.end) ?? { text: src.text.slice(n.start, n.end) };
      for (const t of n.terms) if (!excluded.has(t)) excluded.set(t, { quote: unit.text, source: src.source, replyIndex: src.replyIndex });
    }
    for (const w of stemsOf(blanked)) positive.add(w);
    for (const u of units) sentences.push({ ...u, source: src.source, replyIndex: src.replyIndex, stems: stemsOf(u.text) });
  }
  return { positive, excluded, sentences };
}

/** The agreed sentence that names the most of `terms`, outside a negation, as an agreed quote. */
function agreedSentenceFor(terms, sentences) {
  let best = null;
  let bestHits = 0;
  for (const s of sentences) {
    if (negationsIn(s.text).some((n) => n.terms.some((t) => terms.includes(t)))) continue;
    const hits = terms.filter((t) => s.stems.has(t)).length;
    if (hits > bestHits) { best = s; bestHits = hits; }
  }
  return best && { quote: best.text, source: best.source, replyIndex: best.replyIndex };
}

// ---------------------------------------------------------------------------------------------------------------
// Step 1: re-verify the brief the browser sent. Only quoted items whose quote is found in their source are agreed.
// ---------------------------------------------------------------------------------------------------------------
function agreedItems(items, checklist, requestText, replies) {
  const ids = items.map((it) => it.id);
  const known = new Set(checklist.map((c) => c.id));
  if (new Set(ids).size !== ids.length || ids.length !== known.size || ids.some((id) => !known.has(id))) {
    throw new DriftError(DRIFT_BRIEF_MISMATCH_ERROR);
  }
  const agreed = new Map();
  let tampered = 0;
  for (const it of items) {
    if (!QUOTED.has(it.status)) continue;
    const source = it.source === 'reply' ? 'reply' : 'request';
    const replyIndex = source === 'reply' && Number.isInteger(it.replyIndex) ? it.replyIndex : null;
    const text = source === 'reply' ? replies[replyIndex] : requestText;
    const r = typeof text === 'string' && typeof it.quote === 'string' ? verifyQuote(text, it.quote) : { ok: false };
    if (!r.ok) { tampered += 1; continue; }
    agreed.set(it.id, { quote: r.text, source, replyIndex });
  }
  return { agreed, tampered };
}

// ---------------------------------------------------------------------------------------------------------------
// Step 2: the offline proposer. One unit at a time: match it to checklist items with the extractor's keyword
// rules, then compare values and words with the brief.
// ---------------------------------------------------------------------------------------------------------------
async function matchItems(text, checklist) {
  const parsed = parseModelOutput(await extractFake({ text, checklist }), checklist);
  return parsed.filter((p) => QUOTED.has(p.status) && typeof p.quote === 'string');
}

// Which values count for which point, so "two weeks earlier" is never read as a budget of 2, and "quick one" is
// never a page count. Names (months, weekdays, tools) count for every point; numbers only in their own range.
const NUMBER_RANGE = { budget: (n) => n >= 100, pages: (n) => n >= 1 && n < 100, deadline: (n) => n < 100 };
const ONE_AS_COUNT_RE = /(?<![\p{L}])one (?:more|extra|additional|new|page)(?![\p{L}])/iu;

function valuesFor(id, rawQuote) {
  const quote = maskListMarkers(rawQuote);
  const inRange = NUMBER_RANGE[id] ?? (() => true);
  const out = new Set();
  for (const v of valuesOf(quote)) {
    const n = Number(v);
    if (Number.isNaN(n)) out.add(v);
    else if (inRange(n) && !(n === 1 && !/1/.test(quote) && !ONE_AS_COUNT_RE.test(quote))) out.add(v);
  }
  return out;
}

function differentValue(id, lineQuote, agreedQuote) {
  const now = valuesFor(id, lineQuote);
  const before = valuesFor(id, agreedQuote);
  return now.size > 0 && before.size > 0 && [...now].some((v) => !before.has(v));
}

// Points that hold one value, which a later message can replace (5 pages -> 8 pages, $2,000 -> $3,000). Points that
// hold a list (features, pages by name, menu) gain things instead: a new named feature is a new request, not a change.
// Platforms are a list too: "also Android" adds a platform, it does not replace iOS.
const VALUE_ITEMS = new Set(['budget', 'deadline', 'pages', 'hosting_domain', 'domain_hosting', 'concepts_revisions']);
// A date after deadline wording ("by next Friday", "ready before June 2") is about the deadline even without a
// deadline keyword. A date alone is not: "I'll send the photos on Friday" is not a new deadline.
const DATE_RE = /(?<![\p{L}])(?:by|before|until|due|deadline|live|launch|ready|finished|done)(?:\s+[\p{L}\d,]+){0,3}?\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)(?![\p{L}])/iu;

/** Checklist items the unit mentions (keyword rules), plus the deadline when it names a date. */
async function itemsIn(text, checklist, agreed) {
  const matched = await matchItems(text, checklist);
  if (agreed.has('deadline') && !matched.some((m) => m.id === 'deadline') && DATE_RE.test(text)) {
    matched.push({ id: 'deadline', quote: text });
  }
  return matched;
}

/** A removal, or a repeat of an exclusion, for a unit that drops something. null when it names nothing agreed. */
function removalFlag(unit, text, { positive, excluded, sentences }) {
  for (const n of negationsIn(text)) {
    const dropped = n.terms.filter((t) => positive.has(t));
    if (dropped.length) {
      const agreedQuote = agreedSentenceFor(dropped, sentences);
      if (agreedQuote) return { quote: unit.text, type: 'changed_value', change: 'removed', id: null, agreed: agreedQuote, words: dropped };
    }
    const again = n.terms.find((t) => excluded.has(t));
    if (again) return { quote: unit.text, type: 'already_covered', id: null, agreed: excluded.get(again) };
  }
  return null;
}

// Where a sentence with a change and an addition can be cut. After "because", "so" or "with", or before a new subject, the
// next part counts as an addition only when it asks for something itself or names a checklist point.
const PART_END = /[,;]\s+|\s+(?:and|plus|because|since|so|but|with)\s+/giu;
const OWN_ASK_RE = /^(?:i|we|it|they|this|that|there|our|my|the)(?![\p{L}])/iu;

/** One quote, one kind of flag (see the follow-up rules at the top). `words` on a flag says what it is about. */
async function separateQuotes(unit, flags, ctx) {
  const added = flags.find((f) => f.type === 'new_request');
  const changed = flags.filter((f) => f.type === 'changed_value');
  if (!added || !changed.length) return flags;
  const parts = [];
  let last = 0;
  let joiner = '';
  for (const m of [...unit.text.matchAll(PART_END), { index: unit.text.length, 0: '' }]) {
    parts.push({ text: unit.text.slice(last, m.index), joiner });
    joiner = m[0].trim().toLowerCase();
    last = m.index + m[0].length;
  }
  const holds = (part, words) => {
    const stems = new Set([...stemsOf(part.text), ...valuesOf(part.text)]);
    return [...words].some((w) => stems.has(w));
  };
  const asksItself = async (p) => {
    if (['', ',', ';', 'and', 'plus'].includes(p.joiner) && !OWN_ASK_RE.test(p.text)) return true;
    return REQUEST_RE.test(p.text) || (!unit.question && instructs(p.text)) || (await matchItems(p.text, ctx.checklist)).length > 0;
  };
  const changedPart = (f) => parts.find((p) => holds(p, f.words));
  const taken = new Set(changed.map(changedPart));
  let addedPart = null;
  for (const p of parts) if (!addedPart && !taken.has(p) && holds(p, added.words) && await asksItself(p)) addedPart = p;
  if (!addedPart || taken.has(undefined)) return flags.filter((f) => f !== added);
  return flags.map((f) => {
    if (f === added) return { ...f, quote: addedPart.text };
    return f.type === 'changed_value' ? { ...f, quote: changedPart(f).text } : f;
  });
}

const proposeUnit = async (unit, ctx) => separateQuotes(unit, await readUnit(unit, ctx), ctx);

async function readUnit(unit, ctx) {
  // The client giving information is not drift: drop those clauses, read the rest.
  const clauses = (unit.list ? [unit] : splitBy(unit.text, 0, unit.text.length, CLAUSE_END)).filter((c) => unit.list || !INFO_RE.test(c.text));
  if (!clauses.length) return [];
  const text = clauses.map((c) => c.text).join(', ');

  // Dropping something: a removal (or a repeat of an exclusion). The dropped words are then cut out and the rest of
  // the unit is read as usual, so "remove the blog and add a shop" still flags the shop.
  let removal = null;
  if (negationsIn(text).length) {
    removal = removalFlag(unit, text, ctx);
    const rest = clauses.map((c) => ({ ...c, text: withoutNegations(c.text) })).filter((c) => termsOf(c.text).length);
    if (!rest.length) return removal ? [removal] : [];
    const more = await proposeRest(unit, rest, ctx);
    // A removal already says what the unit is about; "already covered" next to it adds nothing.
    return removal ? [removal, ...more.filter((f) => f.type !== 'already_covered')] : more;
  }
  return proposeRest(unit, clauses, ctx);
}

/** Cut the negations ("we don't need X") out of a clause; the words around them stay. */
function withoutNegations(text) {
  let out = text;
  for (const n of negationsIn(text).reverse()) out = `${out.slice(0, n.start)} ${out.slice(n.end)}`;
  return out.replace(/\s+/g, ' ').trim();
}

async function proposeRest(unit, clauses, ctx) {
  const { checklist, entries, agreed, agreedStems, excluded } = ctx;
  const text = clauses.map((c) => c.text).join(', ');

  const matched = await itemsIn(text, checklist, agreed);
  const values = valuesOf(text);
  const instruction = !unit.question && clauses.some((c) => instructs(c.text));
  const asks = REQUEST_RE.test(text) || instruction;
  const restates = RESTATE_RE.test(text);
  // A statement with no request word counts only when it names a value for an agreed one-value point
  // ("Our budget is now $3,000"), not when it mentions any value at all ("I'll send the photos on Friday").
  const namesValue = !unit.question && values.size > 0 && matched.some((m) => VALUE_ITEMS.has(m.id) && agreed.has(m.id));
  if (!unit.list && !asks && !restates && !namesValue) return []; // rule d

  const flags = [];
  const base = { quote: unit.text };

  // Changed values (rule b): the clause that mentions an agreed one-value point names a value its quote does not.
  const changed = matched.filter((m) => VALUE_ITEMS.has(m.id) && agreed.has(m.id) && differentValue(m.id, m.quote, agreed.get(m.id).quote));
  for (const m of changed) {
    const before = valuesFor(m.id, agreed.get(m.id).quote);
    const words = [...valuesFor(m.id, m.quote)].filter((v) => !before.has(v));
    flags.push({ ...base, type: 'changed_value', change: 'value', id: m.id, agreed: agreed.get(m.id), words });
  }

  // New words: what the line names that is nowhere in the request or the merged replies. Words that only carry the
  // changed value ("pages", "launch", "April") are not new on top of the changed value. Only clauses that ask for
  // something or name a checklist point count, so "thanks for the draft, ..." or "..., our event moved" add nothing.
  const valueWords = new Set([...values].map(stem));
  const changedWords = new Set(changed.flatMap((m) => (entries.get(m.id).keywords ?? []).map(stem)));
  const keep = (w) => !valueWords.has(w) && !changedWords.has(w);
  const terms = termsOf(text).filter(keep);
  const fresh = new Set();
  for (const clause of clauses) {
    const counts = unit.list || REQUEST_RE.test(clause.text) || (instruction && instructs(clause.text)) || (await matchItems(clause.text, checklist)).length > 0;
    if (counts) for (const w of termsOf(clause.text).filter(keep)) if (!agreedStems.has(w)) fresh.add(w);
  }
  const open = matched.find((m) => !agreed.has(m.id));
  const known = matched.find((m) => agreed.has(m.id));

  // Asked for again after the request or a reply excluded it: a change, never "already covered" (follow-up 3).
  const reversed = [...fresh].find((w) => excluded.has(w));
  if (reversed) {
    flags.push({ ...base, type: 'changed_value', change: 'was_excluded', id: null, agreed: excluded.get(reversed), words: [reversed] });
    for (const w of fresh) if (excluded.has(w)) fresh.delete(w);
  }

  // Rule c: a list line that names nothing on the checklist (a search keyword) is not a request, unless it is an instruction.
  if (unit.list && !matched.length && !reversed && !instruction) return flags;
  if (reversed && !fresh.size) return flags;
  if (fresh.size || (open && !known && !changed.length && asks)) {
    // Named only when it is a point the brief left open; otherwise the item label would mislead.
    flags.push({ ...base, type: 'new_request', id: open?.id ?? null, agreed: null, words: fresh.size ? [...fresh] : terms });
  } else if (!changed.length && (known || terms.length)) {
    flags.push({ ...base, type: 'already_covered', id: known?.id ?? null, agreed: known ? agreed.get(known.id) : null });
  }
  return flags;
}

async function proposeFlags({ laterMessage, checklist, agreed, requestText, replies }) {
  const entries = new Map(checklist.map((c) => [c.id, c]));
  // Words used only inside an exclusion ("no blog please") are not agreed.
  const { positive, excluded, sentences } = readAgreedTexts(requestText, replies);
  const ctx = { checklist, entries, agreed, agreedStems: positive, positive, excluded, sentences };
  const flags = [];
  let injection = 0;
  let units = 0;
  for (const raw of splitMessage(laterMessage)) {
    const clean = withoutInjection(laterMessage, raw);
    if (clean.injected) injection += 1;
    for (const unit of clean.units) {
      units += 1;
      flags.push(...await proposeUnit(unit, ctx));
    }
  }
  return { flags, injection, units };
}

/**
 * @param {{
 *   requestText: string, projectType: string,
 *   items: {id: string, status: string, quote?: string|null, source?: 'request'|'reply'|null, replyIndex?: number|null}[],
 *   replies?: string[], laterMessage: string,
 *   proposer?: (ctx: object) => Promise<object[]>,  // tests only: raw flags that still go through the final check
 * }} input
 * @throws {DriftError} when the items do not match the checklist of projectType
 */
export async function checkDrift({ requestText, projectType, items, replies = [], laterMessage, proposer }) {
  const t0 = Date.now();
  const checklist = getChecklist(projectType);
  const { agreed, tampered } = agreedItems(items, checklist, requestText, replies);

  let proposed;
  let injectionSkipped = 0;
  let units = 0;
  if (proposer) {
    proposed = await proposer({ laterMessage, checklist, agreed, requestText, replies });
  } else {
    ({ flags: proposed, injection: injectionSkipped, units } = await proposeFlags({ laterMessage, checklist, agreed, requestText, replies }));
  }
  const raw = Array.isArray(proposed) ? proposed : [];

  // Rule a: the final check. Anything whose quote is not found exactly is dropped.
  const labels = new Map(checklist.map((c) => [c.id, c.label]));
  const flags = checkFlags(raw, { laterMessage, requestText, replies })
    .map((f) => ({ ...f, id: labels.has(f.id) ? f.id : null, label: labels.get(f.id) ?? null }));

  const warnings = [];
  if (looksLikeInjection(laterMessage)) warnings.push(DRIFT_INJECTION_WARNING);
  if (tampered) warnings.push(DRIFT_TAMPERED_WARNING);

  const count = (type) => flags.filter((f) => f.type === type).length;
  const drift = count('new_request') + count('changed_value');
  return {
    flags,
    warnings,
    message: drift ? null : NO_DRIFT_MESSAGE,
    meta: {
      provider: 'fake',
      model: 'rule-based',
      units,
      proposed: raw.length,
      dropped: raw.length - flags.length,
      injectionSkipped,
      newRequests: count('new_request'),
      changedValues: count('changed_value'),
      alreadyCovered: count('already_covered'),
      latencyMs: Date.now() - t0,
    },
  };
}
