// Pure display helpers for the API response. No DOM, no Node-only imports.
//
// CLAUDE.md rule 1 at the last step before the screen: an item is shown with quote styling only when its
// quote is exactly the request text at its span (ARCHITECTURE §3: "quote is the slice of requestText at
// span"). The server already verified it; this guards against a mismatched or tampered response.

export const UI_UNVERIFIED_WARNING = 'The suggested quote does not match the request text. Check this point manually.';

const QUOTED = new Set(['confirmed', 'unclear']);

function quoteMatches(requestText, item) {
  const { quote, span } = item;
  if (typeof quote !== 'string' || !quote || !span) return false;
  const { start, end } = span;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > requestText.length || start >= end) {
    return false;
  }
  return requestText.slice(start, end) === quote;
}

/** Items as they should be displayed: only confirmed/unclear with a matching quote keep quote and span. */
export function displayItems(requestText, items) {
  const text = String(requestText ?? '');
  return (items ?? []).map((it) => {
    if (QUOTED.has(it.status)) {
      return quoteMatches(text, it)
        ? it
        : { ...it, status: 'unverified', quote: null, span: null, warning: UI_UNVERIFIED_WARNING };
    }
    return it.quote == null && it.span == null ? it : { ...it, quote: null, span: null };
  });
}

/** Marks for buildSegments: one per quoted item, one per vague term from the response. */
export function buildMarks(shownItems, vagueTerms) {
  const marks = [];
  for (const it of shownItems ?? []) {
    if (QUOTED.has(it.status) && it.span) {
      marks.push({ start: it.span.start, end: it.span.end, kind: it.status, itemId: it.id, label: it.label || it.id });
    }
  }
  for (const v of vagueTerms ?? []) {
    marks.push({ start: v.start, end: v.end, kind: 'vague', itemId: null, label: v.text || v.term });
  }
  return marks;
}

export function countByStatus(items) {
  const counts = { all: 0, confirmed: 0, unclear: 0, missing: 0, unverified: 0 };
  for (const it of items ?? []) {
    counts.all += 1;
    if (it.status in counts) counts[it.status] += 1;
  }
  return counts;
}
