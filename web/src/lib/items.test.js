import { describe, it, expect } from 'vitest';
import { displayItems, buildMarks, countByStatus, UI_UNVERIFIED_WARNING } from './items.js';

const text = 'Build a modern website quickly.';
const base = { reason: 'r', vagueTerms: [], ladder: [], warning: null };

const items = [
  { ...base, id: 'deliverable', label: 'Deliverable', status: 'confirmed', quote: 'website', span: { start: 15, end: 22 } },
  { ...base, id: 'design_direction', label: 'Design direction', status: 'unclear', quote: 'modern', span: { start: 8, end: 14 } },
  { ...base, id: 'pages', label: 'Pages / page count', status: 'missing', quote: null, span: null },
  { ...base, id: 'budget', label: 'Budget', status: 'unverified', quote: null, span: null, warning: 'The model suggested a quote that is not in the request.' },
];

describe('displayItems', () => {
  it('passes through items whose quote is exactly the request text at the span', () => {
    const out = displayItems(text, items);
    expect(out.map((i) => i.status)).toEqual(['confirmed', 'unclear', 'missing', 'unverified']);
    expect(out[0].quote).toBe('website');
    expect(out[3].warning).toMatch(/not in the request/);
  });

  it('downgrades a confirmed/unclear item to unverified when quote and span do not match', () => {
    const bad = [
      { ...items[0], quote: 'approved by client' },
      { ...items[1], span: null },
      { ...items[1], id: 'x', span: { start: 0, end: 999 } },
    ];
    const out = displayItems(text, bad);
    for (const it of out) {
      expect(it.status).toBe('unverified');
      expect(it.quote).toBeNull();
      expect(it.span).toBeNull();
      expect(it.warning).toBe(UI_UNVERIFIED_WARNING);
    }
  });

  it('never shows a quote on a missing item', () => {
    const out = displayItems(text, [{ ...items[2], quote: 'website', span: { start: 15, end: 22 } }]);
    expect(out[0].quote).toBeNull();
    expect(out[0].span).toBeNull();
  });
});

describe('buildMarks', () => {
  it('makes item marks for confirmed/unclear items and vague marks from the response', () => {
    const vagueTerms = [{ term: 'modern', start: 8, end: 14, text: 'modern', ladder: [] }];
    const marks = buildMarks(displayItems(text, items), vagueTerms);
    expect(marks).toEqual([
      { start: 15, end: 22, kind: 'confirmed', itemId: 'deliverable', label: 'Deliverable' },
      { start: 8, end: 14, kind: 'unclear', itemId: 'design_direction', label: 'Design direction' },
      { start: 8, end: 14, kind: 'vague', itemId: null, label: 'modern' },
    ]);
  });

  it('handles a missing vagueTerms array', () => {
    expect(buildMarks([], undefined)).toEqual([]);
  });
});

describe('countByStatus', () => {
  it('counts each status', () => {
    expect(countByStatus(items)).toEqual({ all: 4, confirmed: 1, unclear: 1, missing: 1, unverified: 1 });
  });
});
