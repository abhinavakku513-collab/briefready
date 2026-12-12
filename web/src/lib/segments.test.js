import { describe, it, expect } from 'vitest';
import { buildSegments } from './segments.js';

const item = (start, end, kind = 'confirmed', itemId = 'deliverable', label = 'Deliverable') => ({
  start, end, kind, itemId, label,
});
const vague = (start, end, label = 'modern') => ({ start, end, kind: 'vague', itemId: null, label });

/** Segments must cover the text exactly, in order, without gaps or overlaps. */
function expectCoverage(text, segs) {
  expect(segs.map((s) => s.text).join('')).toBe(text);
  let pos = 0;
  for (const s of segs) {
    expect(s.start).toBe(pos);
    expect(s.end).toBeGreaterThan(s.start);
    expect(text.slice(s.start, s.end)).toBe(s.text);
    pos = s.end;
  }
  expect(pos).toBe(text.length);
}

const shape = (segs) => segs.map((s) => [s.text, s.item?.itemId ?? null, s.vague ? s.vague.label : null]);

describe('buildSegments', () => {
  it('returns one plain segment when there are no marks', () => {
    const text = 'Build a modern website quickly.';
    const segs = buildSegments(text, []);
    expectCoverage(text, segs);
    expect(segs).toEqual([{ text, start: 0, end: text.length, marks: [], item: null, vague: null }]);
  });

  it('returns no segments for empty text', () => {
    expect(buildSegments('', [item(0, 3)])).toEqual([]);
  });

  it('treats missing marks as no marks', () => {
    expect(shape(buildSegments('abc', undefined))).toEqual([['abc', null, null]]);
  });

  it('keeps adjacent marks as separate segments with no gap', () => {
    const text = 'redblue rest';
    const segs = buildSegments(text, [item(0, 3, 'confirmed', 'a', 'A'), item(3, 7, 'unclear', 'b', 'B')]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['red', 'a', null],
      ['blue', 'b', null],
      [' rest', null, null],
    ]);
    expect(segs[1].item.kind).toBe('unclear');
  });

  it('clips overlapping item marks: earlier start wins, the later one keeps only its tail', () => {
    const text = 'abcdefghij';
    const segs = buildSegments(text, [item(4, 8, 'unclear', 'b', 'B'), item(1, 6, 'confirmed', 'a', 'A')]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['a', null, null],
      ['bcdef', 'a', null],
      ['gh', 'b', null],
      ['ij', null, null],
    ]);
  });

  it('on the same start the longer item mark wins and a fully covered mark is dropped', () => {
    const text = 'modern website';
    const segs = buildSegments(text, [item(0, 6, 'unclear', 'short', 'S'), item(0, 14, 'confirmed', 'long', 'L')]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([['modern website', 'long', null]]);
    expect(segs.some((s) => s.item?.itemId === 'short')).toBe(false);
  });

  it('keeps a vague mark inside a confirmed mark as an extra flag on the segment', () => {
    const text = 'We want a modern website.';
    //            0123456789012345678901234
    const segs = buildSegments(text, [item(3, 24, 'confirmed', 'deliverable', 'Deliverable'), vague(10, 16)]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['We ', null, null],
      ['want a ', 'deliverable', null],
      ['modern', 'deliverable', 'modern'],
      [' website', 'deliverable', null],
      ['.', null, null],
    ]);
    const mid = segs[2];
    expect(mid.marks.map((m) => m.kind)).toEqual(['confirmed', 'vague']);
  });

  it('keeps a vague mark that exactly matches an unclear item span', () => {
    const text = 'Build a modern website quickly.';
    const segs = buildSegments(text, [item(8, 14, 'unclear', 'design_direction', 'Design direction'), vague(8, 14)]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['Build a ', null, null],
      ['modern', 'design_direction', 'modern'],
      [' website quickly.', null, null],
    ]);
  });

  it('marks a vague word on its own when no item covers it', () => {
    const text = 'Build a modern website quickly.';
    const segs = buildSegments(text, [item(15, 22), vague(8, 14, 'modern'), vague(23, 30, 'quickly')]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['Build a ', null, null],
      ['modern', null, 'modern'],
      [' ', null, null],
      ['website', 'deliverable', null],
      [' ', null, null],
      ['quickly', null, 'quickly'],
      ['.', null, null],
    ]);
  });

  it('handles a mark that ends at the end of the text', () => {
    const text = 'Need it quickly';
    const segs = buildSegments(text, [vague(8, 15, 'quickly')]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['Need it ', null, null],
      ['quickly', null, 'quickly'],
    ]);
  });

  it('uses offsets as-is in text with \\r\\n line breaks', () => {
    const text = 'Hello,\r\nWe need a website.\r\nThanks';
    const start = text.indexOf('website');
    const segs = buildSegments(text, [item(start, start + 7)]);
    expectCoverage(text, segs);
    expect(segs[1].text).toBe('website');
    expect(segs[0].text).toBe('Hello,\r\nWe need a ');
    expect(segs[2].text).toBe('.\r\nThanks');
  });

  it('uses UTF-16 offsets when emoji (surrogate pairs) come before a mark', () => {
    const text = '\u{1F680}\u{1F382} Need a modern website';
    const start = text.indexOf('modern'); // 2 emoji = 4 code units, so 'modern' starts at 12, not 10
    expect(start).toBe(12);
    const segs = buildSegments(text, [vague(start, start + 6), item(text.indexOf('website'), text.length)]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['\u{1F680}\u{1F382} Need a ', null, null],
      ['modern', null, 'modern'],
      [' ', null, null],
      ['website', 'deliverable', null],
    ]);
  });

  it('clips overlapping vague marks against each other but never against item marks', () => {
    const text = 'abcdefgh';
    const segs = buildSegments(text, [vague(0, 4, 'x'), vague(2, 6, 'y'), item(3, 8)]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['abc', null, 'x'],
      ['d', 'deliverable', 'x'],
      ['ef', 'deliverable', 'y'],
      ['gh', 'deliverable', null],
    ]);
  });

  it('ignores invalid marks and clamps marks to the text', () => {
    const text = 'abcdef';
    const segs = buildSegments(text, [
      item(4, 2), // empty / reversed
      item(Number.NaN, 3),
      { start: 1, end: 3, kind: 'missing', itemId: 'x', label: 'X' }, // unknown kind
      null,
      item(-5, 2, 'confirmed', 'a', 'A'),
      vague(5, 99, 'z'),
    ]);
    expectCoverage(text, segs);
    expect(shape(segs)).toEqual([
      ['ab', 'a', null],
      ['cde', null, null],
      ['f', null, 'z'],
    ]);
  });

  it('does not mutate the marks it is given', () => {
    const marks = [item(4, 8, 'unclear', 'b', 'B'), item(1, 6, 'confirmed', 'a', 'A')];
    const copy = JSON.parse(JSON.stringify(marks));
    buildSegments('abcdefghij', marks);
    expect(marks).toEqual(copy);
  });
});
