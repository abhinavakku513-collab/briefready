import { describe, it, expect } from 'vitest';
import { scoreRow, summarize, toEvalRows } from '../metrics.js';
import { NOT_ENGLISH_WARNING } from '../../lib/input.js';

const csvRow = (over = {}) => ({
  id: 'X1', category: 'very_vague', real_or_written: 'written', request_text: 'A modern site soon.',
  expected_json: '{"deliverable":"confirmed","deadline":"unclear","budget":"missing"}', expected_checklist: '', vague_terms: 'modern;soon', notes: '', ...over,
});
const row = (over) => toEvalRows([csvRow(over)])[0];
const item = (id, status, quote = null, start = 0, vagueTerms = []) =>
  ({ id, status, quote, span: quote === null ? null : { start, end: start + quote.length }, vagueTerms });
const result = (items, over = {}) =>
  ({ items, vagueTerms: [], warnings: [], meta: { firstPassFailures: 0, retryFixed: 0 }, ...over });

const GOOD = [item('deliverable', 'confirmed', 'site', 9), item('deadline', 'unclear', 'soon', 14), item('budget', 'missing')];

describe('toEvalRows', () => {
  it.each([
    ['bad JSON', { expected_json: '{oops' }, /X1 is not valid JSON/],
    ['a status typo', { expected_json: '{"budget":"mising"}' }, /unknown status "mising"/],
    ['a missing id', { id: ' ' }, /no id/],
    ['a checklist typo', { expected_checklist: 'web site' }, /X1 has unknown expected_checklist "web site"/],
  ])('rejects %s', (_name, over, message) => {
    expect(() => row(over)).toThrow(message);
  });
  it('rejects a repeated id', () => {
    expect(() => toEvalRows([csvRow(), csvRow()])).toThrow(/used twice/);
  });
  it('treats a row as non-English only when its note says so', () => {
    const category = 'non_english_or_messy';
    expect(row({ category, notes: 'must show non-English warning' }).nonEnglish).toBe(true);
    expect(row({ category, notes: 'messy' }).nonEnglish).toBe(false);
  });
});

describe('scoreRow', () => {
  it('scores a fully correct result', () => {
    expect(scoreRow(row(), result(GOOD))).toMatchObject({ agreed: 3, quoted: 2, ungrounded: [], invented: [], unverified: 0 });
  });
  it('counts a wrong status, an unverified item and an item the checklist lacks as disagreements', () => {
    const s = scoreRow(row(), result([item('deliverable', 'unverified'), item('deadline', 'confirmed', 'soon', 14)]));
    expect(s.agreed).toBe(0);
    expect(s.labels.map((l) => l.got)).toEqual(['unverified', 'confirmed', 'absent']);
  });
  it('catches a real quote with the wrong span (ungrounded, not invented)', () => {
    const s = scoreRow(row(), result([item('deliverable', 'confirmed', 'site', 0)]));
    expect(s.ungrounded).toEqual([{ item: 'deliverable', quote: 'site' }]);
    expect(s.invented).toEqual([]);
  });
  it.each([['not in the request', 'five pages'], ['empty', ''], ['null', null]])('catches a quote that is %s', (_name, quote) => {
    const s = scoreRow(row(), result([item('deliverable', 'confirmed', quote)]));
    expect(s.ungrounded).toHaveLength(1);
    expect(s.invented).toEqual([{ item: 'deliverable', quote }]);
  });
  it('compares the distinct vague terms shown to the user with the labels', () => {
    const r = result([item('deadline', 'unclear', 'soon', 14, ['soon', 'site'])], { vagueTerms: [{ term: 'soon' }] });
    expect(scoreRow(row(), r).vague).toEqual({ expected: 2, found: 2, hits: 1, missed: ['modern'], extra: ['site'] });
  });
  it('skips vague terms when the column is empty', () => {
    expect(scoreRow(row({ vague_terms: '' }), result(GOOD, { vagueTerms: [{ term: 'soon' }] })).vague).toBeNull();
  });
});

describe('project type', () => {
  it('compares the checklist the tool used with expected_checklist', () => {
    const r = result(GOOD, { projectType: 'website' });
    expect(scoreRow(row({ expected_checklist: 'website' }), r).projectType).toEqual({ expected: 'website', got: 'website', ok: true });
    expect(scoreRow(row({ expected_checklist: 'generic' }), r).projectType).toEqual({ expected: 'generic', got: 'website', ok: false });
  });
  it('is not scored when expected_checklist is blank', () => {
    expect(scoreRow(row(), result(GOOD, { projectType: 'website' })).projectType).toBeNull();
  });
  it('is counted over the rows that have an expected_checklist, and mismatches are listed', () => {
    const r = result(GOOD, { projectType: 'website' });
    const runs = [row(), row({ id: 'X2', expected_checklist: 'website' }), row({ id: 'X3', expected_checklist: 'generic' })]
      .map((x) => ({ row: x, score: scoreRow(x, r), ms: 1 }));
    expect(summarize(runs).projectType).toEqual({ n: 1, of: 2, mismatches: [{ id: 'X3', expected: 'generic', got: 'website' }] });
  });
});

describe('summarize', () => {
  const spanish = row({ id: 'ES', category: 'non_english_or_messy', notes: 'non-English', expected_json: '{}', vague_terms: '' });
  const partly = result([GOOD[0], GOOD[1], item('budget', 'unverified')], { meta: { firstPassFailures: 2, retryFixed: 1 } });
  const warned = result([], { warnings: [NOT_ENGLISH_WARNING] });
  const s = summarize([
    { row: row(), score: scoreRow(row(), partly), ms: 10, usage: { input_tokens: 100, output_tokens: 20 } },
    { row: spanish, score: scoreRow(spanish, warned), ms: 30 },
    { row: row({ id: 'ERR' }), error: 'ProviderError: timeout', ms: 9999, usage: { input_tokens: 5, output_tokens: 1 } },
  ]);

  it('reports failed requests and leaves them out of the other metrics', () => {
    expect(s).toMatchObject({ requests: 3, scored: 2, failed: [{ id: 'ERR', error: 'ProviderError: timeout' }] });
    expect(s.latencyMs).toEqual({ mean: 20, max: 30 });
  });
  it('still counts the tokens a failed request used', () => {
    expect(s.tokens).toEqual({ input: 105, output: 21 });
  });
  it('breaks agreement down by expected status', () => {
    expect(s.agreement).toEqual({
      overall: { n: 2, of: 3 },
      byStatus: { confirmed: { n: 1, of: 1 }, unclear: { n: 1, of: 1 }, missing: { n: 0, of: 1 } },
    });
    expect(s.disagreements).toEqual([{ id: 'X1', item: 'budget', expected: 'missing', got: 'unverified' }]);
  });
  it('breaks agreement down by real and written requests', () => {
    const real = row({ id: 'R1', real_or_written: 'real' });
    const runs = [row(), real].map((x) => ({ row: x, score: scoreRow(x, x === real ? partly : result(GOOD)), ms: 1 }));
    expect(summarize(runs).agreementByOrigin).toEqual({ written: { n: 3, of: 3 }, real: { n: 2, of: 3 } });
  });
  it('rates rejections against all quotes proposed on the first pass', () => {
    expect(s.verifier).toEqual({ rejected: { n: 2, of: 3 }, retryFixed: { n: 1, of: 2 }, unverified: 1 });
  });
  it('checks the non-English warning both ways', () => {
    expect(s.nonEnglish).toEqual({ warned: { n: 1, of: 1 }, falseWarnings: { n: 0, of: 1 } });
  });
});
