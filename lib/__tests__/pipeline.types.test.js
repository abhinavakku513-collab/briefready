// Round 3, improvement 2: project types in the pipeline (detection, override, the quote rule for new checklists).
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { analyze, InputError } from '../pipeline.js';
import { getChecklist, PROJECT_TYPES } from '../checklists.js';
import { getExtractor } from '../extract/index.js';
import { verifyQuote } from '../verifier.js';
import { parseCsvObjects } from '../../evals/csv.js';

const offline = () => getExtractor({});
const run = (text, opts = {}) => analyze(text, { extractor: offline(), ...opts });

/** One request per id from the hand-labelled type test set (the text is read from the CSV, not copied here). */
const TYPE_ROWS = (() => {
  const rows = parseCsvObjects(fs.readFileSync(new URL('../../evals/data/testset_types.csv', import.meta.url), 'utf8'));
  const byId = new Map();
  for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, { id: r.id, text: r.request, expectedType: r.expected_type });
  return [...byId.values()];
})();

function expectNoClaimWithoutQuote(res) {
  for (const it of res.items) {
    if (it.status === 'confirmed' || it.status === 'unclear') {
      expect([it.id, typeof it.quote]).toEqual([it.id, 'string']);
      expect(verifyQuote(res.requestText, it.quote).ok).toBe(true);
      expect(res.requestText.slice(it.span.start, it.span.end)).toBe(it.quote);
    } else {
      expect([it.id, it.quote, it.span]).toEqual([it.id, null, null]);
    }
  }
}

describe('detection in the response', () => {
  it('reports the detected type and verified reasons', async () => {
    const text = 'We need an Android app for our gym, on the Play Store by 1 March.';
    const res = await run(text);
    expect(res.projectType).toBe('mobile_app');
    expect(res.detection.detected).toBe('mobile_app');
    expect(res.detection.overridden).toBe(false);
    expect(res.detection.reasons.length).toBeGreaterThan(0);
    for (const r of res.detection.reasons) {
      expect(text.slice(r.span.start, r.span.end)).toBe(r.quote);
      expect(verifyQuote(text, r.quote).ok).toBe(true);
    }
    expect(res.items.map((i) => i.id)).toEqual(getChecklist('mobile_app').map((c) => c.id));
  });

  it('expected types for the labelled type test set (A, L, R, G rows)', async () => {
    expect(TYPE_ROWS).toHaveLength(17);
    for (const row of TYPE_ROWS) {
      const res = await run(row.text);
      expect([row.id, res.projectType]).toEqual([row.id, row.expectedType]);
    }
  });
});

describe('projectType override', () => {
  const APP = 'We need an Android app for our gym, on the Play Store by 1 March.';

  it('beats detection: the checklist, the questions and the readiness follow the chosen type', async () => {
    const detected = await run(APP);
    const forced = await run(APP, { projectType: 'branding' });
    expect(forced.projectType).toBe('branding');
    expect(forced.detection).toMatchObject({ detected: 'mobile_app', overridden: true });
    expect(forced.items.map((i) => i.id)).toEqual(getChecklist('branding').map((c) => c.id));
    expect(forced.readiness.total).toBe(11);
    for (const q of forced.questions) expect(getChecklist('branding').some((c) => c.id === q.itemId)).toBe(true);
    expect(forced.readiness).not.toEqual(detected.readiness);
  });

  it('choosing the detected type is not an override', async () => {
    const res = await run(APP, { projectType: 'mobile_app' });
    expect(res.detection).toMatchObject({ detected: 'mobile_app', overridden: false });
  });

  it.each(PROJECT_TYPES)('accepts %s', async (type) => {
    const res = await run(APP, { projectType: type });
    expect(res.projectType).toBe(type);
    expect(res.items).toHaveLength(getChecklist(type).length);
  });

  it.each(['shop', 'WEBSITE', 1, {}])('rejects a bad value (%s) with an input error', async (bad) => {
    await expect(run(APP, { projectType: bad })).rejects.toThrow(InputError);
  });
});

describe('no item is Confirmed without a verified quote (new types too)', () => {
  it('every labelled type request, under every checklist', async () => {
    for (const row of TYPE_ROWS) {
      for (const type of PROJECT_TYPES) {
        const res = await run(row.text, { projectType: type });
        expectNoClaimWithoutQuote(res);
        expect([row.id, type, res.meta.unverified]).toEqual([row.id, type, 0]);
      }
    }
  });

  it('a model quote that is not in the request never becomes Confirmed on a new checklist', async () => {
    const list = getChecklist('restaurant');
    const raw = { items: list.map((c) => ({ id: c.id, status: 'confirmed', quote: 'free delivery everywhere', reason: 'r', vague_terms: [] })) };
    const ex = { name: 'scripted', model: 'm', extract: async () => raw, retry: async () => raw };
    const res = await analyze('We run a cafe and need a website with our menu.', { extractor: ex });
    expect(res.projectType).toBe('restaurant');
    expect(res.items.every((i) => i.status === 'unverified' && i.quote === null)).toBe(true);
    expect(res.readiness.score).toBe(0);
  });
});

describe('restaurant feature list (ROUND3_SPEC acceptance test)', () => {
  it('is detected as restaurant, and menu, location, reviews and social links come from the client words', async () => {
    const text = 'Website for our dosa restaurant.\nMenu with prices\nAddress and Google map link\n'
      + 'Link to our Google reviews\nInstagram and Facebook links\nTable booking form';
    const res = await run(text);
    expect(res.projectType).toBe('restaurant');
    const status = (id) => res.items.find((i) => i.id === id).status;
    expect(status('menu_services')).not.toBe('missing');
    expect(status('business_info_socials')).not.toBe('missing');
    expect(status('booking_ordering_features')).toBe('confirmed');
    expectNoClaimWithoutQuote(res);
  });
});
