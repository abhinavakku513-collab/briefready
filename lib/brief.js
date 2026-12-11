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
export const COVERAGE_NOTE = 'Measures checklist coverage, not request quality.';

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const labelOf = (item) => item.label || item.id;

/** The client's exact words for an item, or null if the quote is not in the request. */
function clientWords(requestText, quote) {
  if (typeof quote !== 'string' || !quote.trim()) return null;
  const r = verifyQuote(requestText, quote);
  return r.ok ? oneLine(r.text) : null;
}

/** Re-derive each item's display status: confirmed/unclear without a verified quote → unverified. */
function displayItems(requestText, items) {
  return items.map((it) => {
    if (it.status !== 'confirmed' && it.status !== 'unclear') return { ...it, words: null };
    const words = clientWords(requestText, it.quote);
    return words ? { ...it, words } : { ...it, status: 'unverified', words: null };
  });
}

function quoteBlock(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');
}

function checklistLine(it) {
  const label = labelOf(it);
  switch (it.status) {
    case 'confirmed': return `- [x] ${label}: "${it.words}"`;
    case 'unclear': return `- [~] ${label}: unclear ("${it.words}")`;
    case 'unverified': return `- [!] ${label}: unverified (check manually)`;
    default: return `- [ ] ${label}: missing`;
  }
}

function rowLine(requestText, row) {
  const label = oneLine(row.label);
  const text = oneLine(row.text);
  if (!row.addedByYou) {
    const words = clientWords(requestText, text);
    if (words) return `- ${label ? `${label}: ` : ''}"${words}" (client's words)`;
  }
  return `- ${label ? `${label}: ` : ''}${text} (added by you)`;
}

const list = (lines) => (lines.length ? lines : ['- None']);

function includedQuestions(questions) {
  return (questions ?? []).filter((q) => q && q.include !== false && oneLine(q.text)).map((q) => oneLine(q.text));
}

/**
 * @param {{
 *   requestText: string,
 *   items: {id: string, label?: string, status: string, quote?: string|null}[],
 *   questions?: {text: string}[],
 *   readiness?: {percent: number, arithmetic: string},
 *   edits?: {rows?: {label: string, text: string, addedByYou: boolean}[], questions?: {text: string, include: boolean}[]},
 * }} input
 * @returns {string} Markdown in the DESIGN §5 format
 */
export function buildBriefMarkdown({ requestText, items = [], questions = [], readiness, edits } = {}) {
  const shown = displayItems(requestText, items);

  const confirmedRows = edits?.rows
    ? edits.rows.filter((r) => oneLine(r.text)).map((r) => rowLine(requestText, r))
    : shown.filter((it) => it.status === 'confirmed').map((it) => `- ${labelOf(it)}: "${it.words}" (client's words)`);

  const unclear = shown.filter((it) => it.status === 'unclear').map((it) => `- ${labelOf(it)}: "${it.words}"`);
  const missing = shown
    .filter((it) => it.status === 'missing' || it.status === 'unverified')
    .map((it) => (it.status === 'unverified' ? `- ${labelOf(it)} (unverified, check manually)` : `- ${labelOf(it)}`));

  const qs = includedQuestions(edits?.questions ?? questions).map((t, i) => `${i + 1}. ${t}`);
  const r = readiness ?? computeReadiness(items);

  return [
    '# Draft brief',
    `> ${NOTICE}`,
    '',
    '## Original request',
    quoteBlock(requestText),
    '',
    '## Deliverables checklist',
    ...list(shown.map(checklistLine)),
    '',
    '## Confirmed requirements',
    ...list(confirmedRows),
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
 * Numbered plain-text list to paste into an email to the client.
 * @param {{text: string, include?: boolean}[]} questions
 */
export function buildQuestionsText(questions) {
  const lines = includedQuestions(questions).map((t, i) => `${i + 1}. ${t}`);
  return [QUESTIONS_INTRO, ...(lines.length ? ['', ...lines] : [])].join('\n').trimEnd();
}
