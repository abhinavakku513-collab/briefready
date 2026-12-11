// Input checks before analysis (PRD §3 step 2). Errors stop the request; warnings are shown but
// analysis still runs. No dependencies: the language check is a cheap heuristic, not a detector.

export const NOT_ENGLISH_WARNING =
  'This does not look like English. BriefReady v1 is tuned for English, so labels may be wrong.';
export const SHORT_WARNING = 'Very short request. Most items will be Missing.';
export const EMPTY_ERROR = 'Paste a client request first.';

// Very common English words (plus a few from the website domain). Two hits in a request of
// 8+ words is enough to count as English.
const COMMON_EN = new Set([
  'the', 'and', 'to', 'a', 'an', 'we', 'i', 'need', 'for', 'our', 'with', 'is', 'it', 'you', 'can',
  'please', 'website', 'site', 'of', 'in', 'on', 'my', 'be', 'have', 'want', 'would', 'like', 'this',
  'that', 'will', 'are', 'me', 'your', 'us', 'make', 'build', 'should', 'by', 'at', 'page', 'pages',
  'some', 'do', 'not', 'from',
]);

const MIN_ASCII_SHARE = 0.85;
const COMMON_CHECK_MIN_WORDS = 8;
const MIN_COMMON_HITS = 2;
const SHORT_WORDS = 4;

const fmt = (n) => n.toLocaleString('en-US');

export function countWords(text) {
  const t = String(text ?? '').trim();
  return t ? t.split(/\s+/).length : 0;
}

function looksEnglish(text, wordCount) {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length) {
    const ascii = letters.filter((ch) => /[A-Za-z]/.test(ch)).length;
    if (ascii / letters.length < MIN_ASCII_SHARE) return false;
  }
  if (wordCount >= COMMON_CHECK_MIN_WORDS) {
    const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? [];
    const hits = tokens.filter((w) => COMMON_EN.has(w)).length;
    if (hits < MIN_COMMON_HITS) return false;
  }
  return true;
}

/**
 * @param {unknown} text
 * @param {{maxWords?: number}} [opts]
 * @returns {{ok: boolean, error?: string, warnings: string[], wordCount: number}}
 */
export function checkInput(text, { maxWords = 3000 } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: EMPTY_ERROR, warnings: [], wordCount: 0 };
  }
  const wordCount = countWords(text);
  if (wordCount > maxWords) {
    return {
      ok: false,
      error: `The request is ${fmt(wordCount)} words. The limit is ${fmt(maxWords)}. Paste the request only, without quoted replies.`,
      warnings: [],
      wordCount,
    };
  }
  const warnings = [];
  if (!looksEnglish(text, wordCount)) warnings.push(NOT_ENGLISH_WARNING);
  if (wordCount < SHORT_WORDS) warnings.push(SHORT_WARNING);
  return { ok: true, warnings, wordCount };
}
