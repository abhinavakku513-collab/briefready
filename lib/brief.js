// Draft brief and question text for copy / download (DESIGN §5, PRD §3 steps 6–8).
// No Node-only imports, so the web app can use this too.
//
// Safety (CLAUDE.md rule 1): text is shown as the client's words only if verifyQuote finds it in
// the request. A confirmed/unclear item whose quote does not verify is shown as unverified, and a
// "client's words" row that does not verify is shown as "added by you".

import { verifyQuote } from './verifier.js';
import { readiness as computeReadiness } from './readiness.js';

export const NOTICE =
  'Draft for discussion with your client. This is not a contract or legal advice. Confirm open points before you start work.';
export const QUESTIONS_INTRO = 'A few questions before I start:';
export const TO_BE_CONFIRMED = 'To be confirmed';
export const COVERAGE_NOTE = 'Measures checklist coverage, not request quality.';

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const labelOf = (item) => item.label || item.id;

/** The client's exact words for an item, or null if the quote is not in the text. */
function clientWords(text, quote) {
  if (typeof text !== 'string' || typeof quote !== 'string' || !quote.trim()) return null;
  const r = verifyQuote(text, quote);
  return r.ok ? oneLine(r.text) : null;
}

/** The text an item's quote must come from: the request, or the client reply it names (answer merge). */
function sourceText(requestText, replies, it) {
  if (it.source !== 'reply') return requestText;
  return Number.isInteger(it.replyIndex) ? replies[it.replyIndex] : undefined;
}

/**
 * Re-derive each item's display status: confirmed/unclear without a quote verified in its own source text →
 * unverified. A conflict is kept only if its quote is in the reply it names.
 */
function displayItems(requestText, items, replies) {
  return items.map((it) => {
    if (it.status !== 'confirmed' && it.status !== 'unclear') return { ...it, words: null, conflictWords: null };
    const words = clientWords(sourceText(requestText, replies, it), it.quote);
    if (!words) return { ...it, status: 'unverified', words: null, conflictWords: null };
    const c = it.status === 'confirmed' ? it.conflict : null;
    const conflictWords = c && Number.isInteger(c.replyIndex) ? clientWords(replies[c.replyIndex], c.quote) : null;
    return { ...it, words, conflictWords };
  });
}

const replyNo = (it) => (it.source === 'reply' ? it.replyIndex + 1 : null);

function quoteBlock(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');
}

function checklistLine(it) {
  const label = labelOf(it);
  const n = replyNo(it);
  switch (it.status) {
    case 'confirmed': {
      const from = n ? ` (client's reply ${n})` : '';
      const conflict = it.conflictWords ? ` (conflict: reply ${it.conflict.replyIndex + 1} says "${it.conflictWords}")` : '';
      return `- [x] ${label}: "${it.words}"${from}${conflict}`;
    }
    case 'unclear': return `- [~] ${label}: ${TO_BE_CONFIRMED} (client wrote "${it.words}"${n ? ` in reply ${n}` : ''})`;
    case 'unverified': return `- [!] ${label}: ${TO_BE_CONFIRMED} (check manually)`;
    default: return `- [ ] ${label}: ${TO_BE_CONFIRMED}`;
  }
}

function rowLine(texts, row) {
  const label = oneLine(row.label);
  const text = oneLine(row.text);
  if (!row.addedByYou) {
    // A confirmed row may quote the request or any client reply; either way it must be found there.
    const words = texts.map((t) => clientWords(t, text)).find(Boolean);
    if (words) return `- ${label ? `${label}: ` : ''}"${words}" (client's words)`;
  }
  return `- ${label ? `${label}: ` : ''}${text} (added by you)`;
}

const list = (lines) => (lines.length ? lines : ['- None']);

function includedQuestions(questions) {
  return (questions ?? []).filter((q) => q && q.include !== false && oneLine(q.text));
}

/**
 * @param {{
 *   requestText: string,
 *   replies?: string[],   // client replies merged into the brief (answer merge), in order
 *   items: {id: string, label?: string, status: string, quote?: string|null}[],
 *   questions?: {text: string}[],
 *   readiness?: {percent: number, arithmetic: string},
 *   edits?: {rows?: {label: string, text: string, addedByYou: boolean}[], questions?: {text: string, include: boolean, addedByYou?: boolean}[]},
 * }} input
 * @returns {string} Markdown in the DESIGN §5 format
 */
export function buildBriefMarkdown({ requestText, replies = [], items = [], questions = [], readiness, edits } = {}) {
  const shown = displayItems(requestText, items, replies);

  const rows = edits?.rows
    ? edits.rows.filter((r) => oneLine(r.text))
    : shown.filter((it) => it.status === 'confirmed').map((it) => ({ label: labelOf(it), text: it.words, addedByYou: false }));
  // A row with a label comes from a confirmed item; a point the user added has none and confirms nothing.
  const confirmedRows = [
    ...(rows.some((r) => oneLine(r.label)) ? [] : [`- ${TO_BE_CONFIRMED}`]),
    ...rows.map((r) => rowLine([requestText, ...replies], r)),
  ];

  const unclear = shown.filter((it) => it.status === 'unclear')
    .map((it) => `- ${labelOf(it)}: "${it.words}"${replyNo(it) ? ` (reply ${replyNo(it)})` : ''}`);
  const missing = shown
    .filter((it) => it.status === 'missing' || it.status === 'unverified')
    .map((it) => (it.status === 'unverified' ? `- ${labelOf(it)} (unverified, check manually)` : `- ${labelOf(it)}`));

  const qs = includedQuestions(edits?.questions ?? questions)
    .map((q, i) => `${i + 1}. ${oneLine(q.text)}${q.addedByYou ? ' (added by you)' : ''}`);
  const r = readiness ?? computeReadiness(items);

  return [
    '# Draft brief',
    `> ${NOTICE}`,
    '',
    '## Original request',
    quoteBlock(requestText),
    '',
    ...replies.flatMap((reply, i) => [`## Client reply ${i + 1}`, quoteBlock(reply), '']),
    '## Deliverables checklist',
    ...list(shown.map(checklistLine)),
    '',
    '## Confirmed requirements',
    ...confirmedRows,
    '',
    '## Unclear wording',
    ...list(unclear),
    '',
    '## Missing decisions',
    ...list(missing),
    '',
    '## Questions for the client',
    ...list(qs),
    '',
    `Readiness: ${r.percent}% (${r.arithmetic}). ${COVERAGE_NOTE}`,
    '',
  ].join('\n');
}

/**
 * Numbered plain-text list to paste into an email to the client. No notice and no "added by you" tags,
 * because the reader is the client.
 * @param {{text: string, include?: boolean}[]} questions
 */
export function buildQuestionsText(questions) {
  const lines = includedQuestions(questions).map((q, i) => `${i + 1}. ${oneLine(q.text)}`);
  return [QUESTIONS_INTRO, ...(lines.length ? ['', ...lines] : [])].join('\n').trimEnd();
}
