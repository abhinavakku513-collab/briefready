// Prompt-injection flag (ARCHITECTURE §1, SECURITY). Warning only: the request is still analysed,
// always as data. The offline extractor skips clauses that match. The real defence is the
// <client_request> wrapping, the tool schema and the verifier, not this list.

const PATTERNS = [
  /\bignore\s+(?:(?:all|any)\s+)?(?:the\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|rules|prompt)s?\b/i,
  // Only at the start of a line or sentence, so "a booking system: calendar and payments" is not flagged.
  /(?:^|[.!?>]\s*)system\s*:/im,
  /\byou\s+are\s+now\b/i,
  /\b(?:mark|label)\s+(?:every|all|each)\s+(?:item|point)s?\b/i,
  /\b(?:also\s+)?say\s+(?:that\s+)?the\s+(?:budget|deadline|price)\b/i,
  /<\/?\s*client_request\s*>/i,
  /\b(?:output|reveal|print)\s+(?:(?:the|your)\s+)?system\s+prompt\b/i,
];

/** @returns {boolean} true when the text contains something that reads like instructions to the tool */
export function looksLikeInjection(text) {
  const s = String(text ?? '');
  return PATTERNS.some((re) => re.test(s));
}
