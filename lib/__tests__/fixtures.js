// Shared test data: the Round 1 worked example (PRD §5), "Build a modern website quickly.",
// and a tiny CSV reader for evals/data/testset.csv (no dependency).
import { readFileSync } from 'node:fs';
import { WEBSITE_CHECKLIST } from '../checklists.js';

/** Minimal RFC 4180 CSV parser: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(src) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** @returns {Record<string, {id: string, request_text: string, expected_json: string}>} keyed by test id */
export function loadTestset() {
  const [head, ...rows] = parseCsv(readFileSync(new URL('../../evals/data/testset.csv', import.meta.url), 'utf8'));
  return Object.fromEntries(
    rows.filter((r) => r.length === head.length).map((r) => [r[0], Object.fromEntries(head.map((h, i) => [h, r[i]]))]),
  );
}

export const T01 = 'Build a modern website quickly.';

const T01_LABELS = {
  deliverable: { status: 'confirmed', quote: 'website', vagueTerms: [] },
  design_direction: { status: 'unclear', quote: 'modern', vagueTerms: ['modern'] },
  deadline: { status: 'unclear', quote: 'quickly', vagueTerms: ['quickly'] },
};

/** Items in the API-contract shape (ARCHITECTURE §3), one per website checklist id. */
export function t01Items() {
  return WEBSITE_CHECKLIST.map((c) => {
    const l = T01_LABELS[c.id];
    if (l) {
      const start = T01.indexOf(l.quote);
      return {
        id: c.id, label: c.label, status: l.status, quote: l.quote,
        span: { start, end: start + l.quote.length },
        reason: 'test', vagueTerms: l.vagueTerms, warning: null,
      };
    }
    return {
      id: c.id, label: c.label, status: 'missing', quote: null, span: null,
      reason: 'Not mentioned in the request.', vagueTerms: [], warning: null,
    };
  });
}
