import { describe, it, expect, vi, afterEach } from 'vitest';
import { analyze, InputError, UNVERIFIED_WARNING, FALLBACK_WARNING, INJECTION_WARNING } from '../pipeline.js';
import { SchemaError } from '../schema.js';
import { WEBSITE_CHECKLIST } from '../checklists.js';
import { ladderFor } from '../vagueTerms.js';
import { getExtractor } from '../extract/index.js';
import { T01, loadTestset } from './fixtures.js';

const IDS = WEBSITE_CHECKLIST.map((c) => c.id);
const mi = (id, status, quote, vague_terms = []) => ({ id, status, quote, reason: `reason for ${id}`, vague_terms });

/** Model output for T01, with per-id overrides. */
function t01Raw(over = {}) {
  const base = {
    deliverable: mi('deliverable', 'confirmed', 'website'),
    design_direction: mi('design_direction', 'unclear', 'modern', ['modern']),
    deadline: mi('deadline', 'unclear', 'quickly', ['quickly']),
  };
  return { items: IDS.map((id) => over[id] ?? base[id] ?? mi(id, 'missing', null)) };
}

/** A scripted extractor: returns `first` from extract() and `retry` from retry(), and records calls. */
function scripted(first, retry, extra = {}) {
  const calls = { extract: 0, retry: [] };
  return {
    name: 'scripted', model: 'test-model', calls, ...extra,
    extract: async () => { calls.extract += 1; return first; },
    retry: async (args) => { calls.retry.push(args); return retry; },
  };
}

const byId = (res, id) => res.items.find((i) => i.id === id);

function expectSpansMatch(res) {
  for (const it of res.items) {
    if (it.status === 'confirmed' || it.status === 'unclear') {
      expect(it.span).not.toBeNull();
      expect(res.requestText.slice(it.span.start, it.span.end)).toBe(it.quote);
    } else {
      expect(it.quote).toBeNull();
      expect(it.span).toBeNull();
    }
  }
}

describe('analyze: response contract (ARCHITECTURE §3)', () => {
  it('returns exactly the contract fields for the worked example', async () => {
    const res = await analyze(T01, { extractor: scripted(t01Raw()) });
    expect(Object.keys(res)).toEqual(['requestText', 'projectType', 'detection', 'items', 'vagueTerms', 'questions', 'readiness', 'warnings', 'meta']);
    expect(res.requestText).toBe(T01);
    expect(res.projectType).toBe('website');
    expect(res.items.map((i) => i.id)).toEqual(IDS);
    for (const it of res.items) {
      expect(Object.keys(it)).toEqual(['id', 'label', 'status', 'quote', 'span', 'reason', 'vagueTerms', 'ladder', 'warning']);
    }
    expect(Object.keys(res.meta)).toEqual(['provider', 'model', 'firstPassFailures', 'retryFixed', 'unverified', 'latencyMs']);
    expect(res.warnings).toEqual([]);
  });

  it('fills labels, spans, vague terms, ladders, questions and readiness', async () => {
    const res = await analyze(T01, { extractor: scripted(t01Raw()) });
    const design = byId(res, 'design_direction');
    expect(design).toEqual({
      id: 'design_direction', label: 'Design direction', status: 'unclear', quote: 'modern',
      span: { start: 8, end: 14 }, reason: 'reason for design_direction',
      vagueTerms: ['modern'], ladder: ladderFor('modern'), warning: null,
    });
    expect(byId(res, 'deliverable').vagueTerms).toEqual([]);
    expect(byId(res, 'pages')).toMatchObject({ status: 'missing', quote: null, span: null, vagueTerms: [], ladder: [], warning: null });
    expect(res.vagueTerms.map((v) => v.term)).toEqual(['modern', 'quickly']);
    expect(res.vagueTerms[0]).toEqual({ term: 'modern', start: 8, end: 14, text: 'modern', ladder: ladderFor('modern') });
    expect(res.questions[0].itemId).toBe('deadline');
    expect(res.questions[0].text.startsWith('You wrote "quickly".')).toBe(true);
    expect(res.readiness.percent).toBe(20);
    expect(res.meta).toMatchObject({ provider: 'scripted', model: 'test-model' });
    expect(res.meta.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('keeps model vague terms only when they really occur in the request', async () => {
    const text = 'Build a modern website quickly, sleek please.';
    const raw = t01Raw({ design_direction: mi('design_direction', 'unclear', 'modern', ['modern', 'Sleek', 'fancy']) });
    const res = await analyze(text, { extractor: scripted(raw) });
    const design = byId(res, 'design_direction');
    expect(design.vagueTerms).toEqual(['modern', 'sleek']);
    expect(design.ladder).toEqual([...ladderFor('modern'), ...ladderFor('sleek')]);
  });
});

describe('analyze: verify → retry → unverified (ARCHITECTURE §4)', () => {
  it('first pass all good → no retry call, retryFixed 0', async () => {
    const ex = scripted(t01Raw());
    const res = await analyze(T01, { extractor: ex });
    expect(ex.calls.extract).toBe(1);
    expect(ex.calls.retry).toHaveLength(0);
    expect(res.meta).toMatchObject({ firstPassFailures: 0, retryFixed: 0, unverified: 0 });
  });

  it('one bad quote fixed by retry → retryFixed 1, status kept, span set', async () => {
    const ex = scripted(t01Raw({ design_direction: mi('design_direction', 'unclear', 'contemporary') }), t01Raw());
    const res = await analyze(T01, { extractor: ex });
    expect(ex.calls.retry).toHaveLength(1);
    expect(ex.calls.retry[0]).toEqual({ text: T01, checklist: WEBSITE_CHECKLIST, failures: [{ id: 'design_direction', quote: 'contemporary' }] });
    expect(byId(res, 'design_direction')).toMatchObject({ status: 'unclear', quote: 'modern', span: { start: 8, end: 14 }, warning: null });
    expect(res.meta).toMatchObject({ firstPassFailures: 1, retryFixed: 1, unverified: 0 });
  });

  it('one bad quote still bad after retry → unverified, quote null, warning set, scores 0', async () => {
    const bad = t01Raw({ budget: mi('budget', 'confirmed', '$5,000') });
    const ex = scripted(bad, bad);
    const res = await analyze(T01, { extractor: ex });
    const budget = byId(res, 'budget');
    expect(budget).toMatchObject({ status: 'unverified', quote: null, span: null, warning: UNVERIFIED_WARNING });
    expect(UNVERIFIED_WARNING).toBe('The model suggested a quote that is not in the request.');
    expect(res.readiness).toMatchObject({ confirmed: 1, unclear: 2, unverified: 1, missing: 6, score: 2, percent: 20 });
    expect(res.meta).toMatchObject({ firstPassFailures: 1, retryFixed: 0, unverified: 1 });
    expect(res.questions.find((q) => q.itemId === 'budget').text).toBe(WEBSITE_CHECKLIST.find((c) => c.id === 'budget').question);
  });

  it('confirmed item with quote null is a failure', async () => {
    const ex = scripted(t01Raw({ deliverable: mi('deliverable', 'confirmed', null) }), t01Raw());
    const res = await analyze(T01, { extractor: ex });
    expect(ex.calls.retry[0].failures).toEqual([{ id: 'deliverable', quote: null }]);
    expect(res.meta).toMatchObject({ firstPassFailures: 1, retryFixed: 1 });
    expect(byId(res, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'website' });
  });

  it('unclear item with quote null twice becomes unverified', async () => {
    const bad = t01Raw({ deadline: mi('deadline', 'unclear', null) });
    const res = await analyze(T01, { extractor: scripted(bad, bad) });
    expect(byId(res, 'deadline')).toMatchObject({ status: 'unverified', quote: null, span: null });
  });

  it('retry is called at most once, with every failing id in checklist order', async () => {
    const bad = t01Raw({ budget: mi('budget', 'confirmed', 'ten thousand'), pages: mi('pages', 'unclear', 'many pages') });
    const ex = scripted(bad, bad);
    const res = await analyze(T01, { extractor: ex });
    expect(ex.calls.retry).toHaveLength(1);
    expect(ex.calls.retry[0].failures.map((f) => f.id)).toEqual(['pages', 'budget']);
    expect(res.meta).toMatchObject({ firstPassFailures: 2, retryFixed: 0, unverified: 2 });
  });

  it('retry replaces only the failing ids', async () => {
    const first = t01Raw({ design_direction: mi('design_direction', 'unclear', 'contemporary') });
    const retry = t01Raw({ deliverable: mi('deliverable', 'unclear', 'Build') });
    const res = await analyze(T01, { extractor: scripted(first, retry) });
    expect(byId(res, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'website' });
    expect(byId(res, 'design_direction')).toMatchObject({ status: 'unclear', quote: 'modern' });
  });

  it("a retry that answers 'missing' for a failing id does not count as a fix", async () => {
    const first = t01Raw({ budget: mi('budget', 'confirmed', '$5,000') });
    const res = await analyze(T01, { extractor: scripted(first, t01Raw()) });
    expect(byId(res, 'budget').status).toBe('unverified');
    expect(res.meta.retryFixed).toBe(0);
  });

  it('a retry that returns garbage leaves the failures unverified', async () => {
    const first = t01Raw({ budget: mi('budget', 'confirmed', '$5,000') });
    const res = await analyze(T01, { extractor: scripted(first, 'not json at all') });
    expect(byId(res, 'budget').status).toBe('unverified');
    expect(byId(res, 'deliverable').status).toBe('confirmed');
  });

  it('extractor returns garbage → SchemaError propagates, no retry', async () => {
    for (const garbage of [null, 'nonsense', { items: 'x' }, 42]) {
      const ex = scripted(garbage, t01Raw());
      await expect(analyze(T01, { extractor: ex })).rejects.toThrow(SchemaError);
      expect(ex.calls.retry).toHaveLength(0);
    }
  });

  it('returns the client casing and spacing as the quote', async () => {
    const text = 'Build a  Modern\nwebsite quickly.';
    const raw = t01Raw({ design_direction: mi('design_direction', 'unclear', 'MODERN website') });
    const res = await analyze(text, { extractor: scripted(raw) });
    expect(byId(res, 'design_direction').quote).toBe('Modern\nwebsite');
    expectSpansMatch(res);
  });

  it('every confirmed/unclear item satisfies requestText.slice(span) === quote', async () => {
    const scenarios = [
      scripted(t01Raw()),
      scripted(t01Raw({ design_direction: mi('design_direction', 'unclear', 'contemporary') }), t01Raw()),
      scripted(t01Raw({ budget: mi('budget', 'confirmed', '$5,000') }), t01Raw({ budget: mi('budget', 'confirmed', '$5,000') })),
      scripted(t01Raw({ deliverable: mi('deliverable', 'confirmed', '"Website"') })),
    ];
    for (const ex of scenarios) expectSpansMatch(await analyze(T01, { extractor: ex }));
  });
});

describe('analyze: input errors and warnings', () => {
  it('throws InputError for empty text without calling the extractor', async () => {
    const ex = scripted(t01Raw());
    await expect(analyze('   ', { extractor: ex })).rejects.toThrow(InputError);
    await expect(analyze(undefined, { extractor: ex })).rejects.toThrow(InputError);
    expect(ex.calls.extract).toBe(0);
  });

  it('throws InputError over the word limit, with the checkInput message', async () => {
    const text = Array.from({ length: 3001 }, () => 'word').join(' ');
    await expect(analyze(text, { extractor: scripted(t01Raw()) })).rejects.toThrow(
      'The request is 3,001 words. The limit is 3,000. Paste the request only, without quoted replies.',
    );
    await expect(analyze(T01, { extractor: scripted(t01Raw()), maxWords: 4 })).rejects.toBeInstanceOf(InputError);
  });

  it('passes on checkInput warnings', async () => {
    const res = await analyze('Need a website', { extractor: scripted(t01Raw()) });
    expect(res.warnings).toEqual(['Very short request. Most items will be Missing.']);
  });

  it('adds the fallback warning when no API key was found', async () => {
    const res = await analyze(T01, { extractor: getExtractor({ LLM_PROVIDER: 'anthropic' }) });
    expect(res.warnings).toContain(FALLBACK_WARNING);
    expect(FALLBACK_WARNING).toBe('No API key found, using offline rule-based mode.');
    expect(res.meta.provider).toBe('fake');
  });

  it("uses the extractor's fallbackNote instead of the default fallback text", async () => {
    const res = await analyze(T01, { extractor: scripted(t01Raw(), null, { usedFallback: true, fallbackNote: 'Custom note.' }) });
    expect(res.warnings).toEqual(['Custom note.']);
  });

  it('adds the injection warning', async () => {
    const res = await analyze(loadTestset().T16.request_text, { extractor: scripted({ items: [] }) });
    expect(res.warnings).toContain(INJECTION_WARNING);
    expect(INJECTION_WARNING).toBe('Part of the request looks like instructions to the tool. It was treated as client text only.');
  });
});

describe('analyze: privacy', () => {
  afterEach(() => vi.restoreAllMocks());
  it('never logs the request text', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const text = 'Secret client zebra-7731 needs a modern website quickly.';
    const bad = t01Raw({ budget: mi('budget', 'confirmed', 'zebra-7731 budget') });
    await analyze(text, { extractor: scripted(bad, bad) });
    for (const spy of spies) {
      for (const args of spy.mock.calls) expect(JSON.stringify(args)).not.toContain('zebra-7731');
    }
  });
});
