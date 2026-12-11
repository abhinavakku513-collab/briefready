import { describe, it, expect } from 'vitest';
import { buildQuestions } from '../questions.js';
import { WEBSITE_CHECKLIST, GENERIC_CHECKLIST } from '../checklists.js';
import { t01Items } from './fixtures.js';

const byId = (id) => WEBSITE_CHECKLIST.find((c) => c.id === id);

describe('buildQuestions: Round 1 worked example', () => {
  const qs = buildQuestions(t01Items(), WEBSITE_CHECKLIST);

  it('asks 9 questions (one per non-confirmed item)', () => {
    expect(qs).toHaveLength(9);
    expect(qs.some((q) => q.itemId === 'deliverable')).toBe(false);
  });
  it('ranks deadline, pages, content_owner, budget, reference_sites first', () => {
    expect(qs.slice(0, 5).map((q) => q.itemId)).toEqual(['deadline', 'pages', 'content_owner', 'budget', 'reference_sites']);
  });
  it('q1 is the deadline and quotes the client', () => {
    expect(qs[0].id).toBe('q1');
    expect(qs[0].itemId).toBe('deadline');
    expect(qs[0].text.startsWith('You wrote "quickly".')).toBe(true);
    expect(qs[0].text).toBe('You wrote "quickly". What date does it need to be live? Is that a hard deadline tied to an event? What could be dropped to meet it?');
  });
  it('exactly 5 are sendFirst, and they are the top 5', () => {
    expect(qs.filter((q) => q.sendFirst)).toHaveLength(5);
    expect(qs.map((q) => q.sendFirst)).toEqual([true, true, true, true, true, false, false, false, false]);
  });
  it('ids and ranks are sequential', () => {
    expect(qs.map((q) => q.id)).toEqual(qs.map((_, i) => `q${i + 1}`));
    expect(qs.map((q) => q.rank)).toEqual(qs.map((_, i) => i + 1));
  });
  it('missing items use the checklist question', () => {
    expect(qs[1].text).toBe(byId('pages').question);
  });
  it('the unclear design item uses its ladder', () => {
    const d = qs.find((q) => q.itemId === 'design_direction');
    expect(d.text).toBe('You wrote "modern". Which two or three sites do you like the look of? Light or dark? Animated or static?');
  });
  it('is deterministic', () => {
    expect(buildQuestions(t01Items(), WEBSITE_CHECKLIST)).toEqual(qs);
  });
});

describe('buildQuestions: other rules', () => {
  it('unclear without vague terms uses "You wrote" + the checklist question', () => {
    const items = [{ id: 'budget', status: 'unclear', quote: 'small budget', vagueTerms: [] }];
    expect(buildQuestions(items, WEBSITE_CHECKLIST)[0].text).toBe(`You wrote "small budget". ${byId('budget').question}`);
  });
  it('unclear with vague terms that have no ladder falls back to the checklist question', () => {
    const items = [{ id: 'budget', status: 'unclear', quote: 'small budget', vagueTerms: ['small'] }];
    expect(buildQuestions(items, WEBSITE_CHECKLIST)[0].text).toBe(`You wrote "small budget". ${byId('budget').question}`);
  });
  it('dedupes ladder lines shared by several vague terms', () => {
    const items = [{ id: 'deadline', status: 'unclear', quote: 'ASAP, quickly', vagueTerms: ['asap', 'quickly'] }];
    expect(buildQuestions(items, WEBSITE_CHECKLIST)[0].text).toBe(
      'You wrote "ASAP, quickly". What date does it need to be live? Is that a hard deadline tied to an event? What could be dropped to meet it?',
    );
  });
  it('accepts model-shaped items with vague_terms', () => {
    const items = [{ id: 'design_direction', status: 'unclear', quote: 'Modern', vague_terms: ['Modern'] }];
    expect(buildQuestions(items, WEBSITE_CHECKLIST)[0].text).toBe('You wrote "Modern". Which two or three sites do you like the look of? Light or dark? Animated or static?');
  });
  it('unverified items use the checklist question, never the model quote', () => {
    const items = [{ id: 'budget', status: 'unverified', quote: null, vagueTerms: [] }];
    expect(buildQuestions(items, WEBSITE_CHECKLIST)[0].text).toBe(byId('budget').question);
  });
  it('confirmed items produce nothing; fewer than 5 questions are all sendFirst', () => {
    const items = [
      { id: 'deliverable', status: 'confirmed', quote: 'website' },
      { id: 'budget', status: 'missing', quote: null },
      { id: 'approver', status: 'missing', quote: null },
    ];
    const qs = buildQuestions(items, WEBSITE_CHECKLIST);
    expect(qs.map((q) => q.itemId)).toEqual(['budget', 'approver']);
    expect(qs.every((q) => q.sendFirst)).toBe(true);
  });
  it('ignores ids not in the checklist', () => {
    expect(buildQuestions([{ id: 'nope', status: 'missing' }], WEBSITE_CHECKLIST)).toEqual([]);
  });
  it('works with the generic checklist (deadline first)', () => {
    const items = GENERIC_CHECKLIST.map((c) => ({ id: c.id, status: 'missing', quote: null }));
    expect(buildQuestions(items, GENERIC_CHECKLIST)[0].itemId).toBe('deadline');
  });
});
