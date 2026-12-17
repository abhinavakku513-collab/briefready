import { describe, it, expect } from 'vitest';
import { extractFake } from '../extract/fake.js';
import { getExtractor } from '../extract/index.js';
import { analyze } from '../pipeline.js';
import { ModelOutput, parseModelOutput } from '../schema.js';
import { verifyQuote } from '../verifier.js';
import { WEBSITE_CHECKLIST, GENERIC_CHECKLIST, getChecklist, detectProjectType } from '../checklists.js';
import { loadTestset } from './fixtures.js';

const TS = loadTestset();
const offline = () => getExtractor({});
// projectType pins a checklist where a test is about the extractor on that checklist, not about detection.
const run = (text, projectType) => analyze(text, { extractor: offline(), projectType });
const byId = (res, id) => res.items.find((i) => i.id === id);
const status = (res, id) => byId(res, id).status;

function expectAllQuotesVerify(res) {
  for (const it of res.items) {
    if (it.status !== 'confirmed' && it.status !== 'unclear') continue;
    expect(verifyQuote(res.requestText, it.quote).ok).toBe(true);
    expect(res.requestText.slice(it.span.start, it.span.end)).toBe(it.quote);
  }
}

describe('offline extractor: Round 1 worked example (T01)', () => {
  it('labels "Build a modern website quickly." as planned', async () => {
    const res = await run(TS.T01.request_text);
    expect(byId(res, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'website' });
    expect(byId(res, 'design_direction')).toMatchObject({ status: 'unclear', quote: 'modern' });
    expect(byId(res, 'deadline')).toMatchObject({ status: 'unclear', quote: 'quickly' });
    expect(res.items.filter((i) => i.status === 'missing')).toHaveLength(7);
    expect(res.readiness.percent).toBe(20);
    expect(res.questions[0].itemId).toBe('deadline');
    expect(res.meta).toMatchObject({ provider: 'fake', model: 'rule-based', firstPassFailures: 0, unverified: 0 });
    expect(res.warnings).toEqual([]);
  });
});

describe('offline extractor: detailed request (T06)', () => {
  it('confirms pages, deadline, budget and hosting, with no unverified items', async () => {
    const res = await run(TS.T06.request_text, 'website');
    for (const id of ['deliverable', 'pages', 'deadline', 'budget', 'hosting_domain']) expect([id, status(res, id)]).toEqual([id, 'confirmed']);
    expect(res.items.some((i) => i.status === 'unverified')).toBe(false);
    expect(byId(res, 'budget').quote).toBe('Budget is Rs 60,000');
    expect(byId(res, 'deadline').quote).toBe('It must be live by 14 March 2027 because of our clinic anniversary');
    expect(byId(res, 'hosting_domain').quote).toBe('We already have the domain on GoDaddy');
    expect(status(res, 'reference_sites')).toBe('missing');
    expectAllQuotesVerify(res);
  });
  it('does not split after "Dr." and confirms a named approver', async () => {
    const res = await run(TS.T06.request_text, 'website');
    expect(byId(res, 'approver')).toMatchObject({ status: 'confirmed', quote: 'Dr. Mehta will approve the final design' });
  });
});

describe('offline extractor: clause splitting', () => {
  it('keeps web addresses and dates whole (T07)', async () => {
    const res = await run(TS.T07.request_text);
    expect(byId(res, 'reference_sites')).toMatchObject({ status: 'confirmed', quote: 'Dark theme like www.example-photos.com' });
    expect(byId(res, 'deadline')).toMatchObject({ status: 'confirmed', quote: 'Deadline: 30 April' });
    expect(byId(res, 'budget')).toMatchObject({ status: 'confirmed', quote: 'Budget USD 1,200' });
    expectAllQuotesVerify(res);
  });
  it('a keyword inside a hyphenated word is not a whole-word hit (T07 "example-photos")', async () => {
    const res = await run(TS.T07.request_text);
    expect(status(res, 'content_owner')).toBe('missing');
  });
  it('does not split after "e.g." and confirms a list of page names', async () => {
    const res = await run('We need a website with pages e.g. Home and About. Budget is $500.');
    expect(byId(res, 'pages')).toMatchObject({ status: 'confirmed', quote: 'We need a website with pages e.g. Home and About' });
    expect(byId(res, 'budget')).toMatchObject({ status: 'confirmed', quote: 'Budget is $500' });
  });
  it('trims long quotes to 120 characters at a word boundary and keeps the keyword', async () => {
    const text = 'Our team has been thinking about this for a long while and after many long discussions we finally agree that the new website must have a booking calendar for clients.';
    const res = await run(text);
    const q = byId(res, 'features').quote;
    expect(q.length).toBeLessThanOrEqual(120);
    expect(q).toContain('booking');
    expect(text.includes(q)).toBe(true);
    expect(q).toBe(q.trim());
    expect(text[text.indexOf(q) - 1] ?? ' ').toMatch(/\s/);
  });
  it('quotes the whole clause for unclear items other than design and deadline (T20)', async () => {
    const res = await run(TS.T20.request_text);
    expect(byId(res, 'budget')).toMatchObject({ status: 'unclear', quote: 'pay later ok' });
    expect(byId(res, 'deadline')).toMatchObject({ status: 'unclear', quote: 'need by next week' });
    expect(byId(res, 'reference_sites')).toMatchObject({ status: 'unclear', quote: 'like amazon but smaller lol' });
  });
});

describe('offline extractor: named features', () => {
  it('a named feature confirms the features item', async () => {
    const res = await run('We need a website. The contact page needs a booking form.');
    expect(byId(res, 'features')).toMatchObject({ status: 'confirmed', quote: 'The contact page needs a booking form' });
  });
  it('on its own, that sentence has no website word, so it uses the generic checklist (no features item)', async () => {
    const res = await run('The contact page needs a booking form');
    expect(res.projectType).toBe('generic');
    expect(byId(res, 'features')).toBeUndefined();
  });
  it('"shop" confirms a features clause that another features keyword already found', async () => {
    const res = await run('We need a website with a shop that works on mobile.');
    expect(byId(res, 'features')).toMatchObject({ status: 'confirmed' });
  });
  // "shop" is not a features keyword in checklists.js, so it is covered by the separate test above.
  it.each(['form', 'booking', 'payment', 'checkout', 'cart', 'login', 'sign up', 'search', 'newsletter', 'blog', 'chat', 'calendar', 'map'])(
    'confirms features for the named feature "%s"',
    async (f) => {
      const res = await run(`We need a website with a ${f} on it.`);
      expect([f, status(res, 'features')]).toEqual([f, 'confirmed']);
    },
  );
  it('a feature word that is only vague stays unclear', async () => {
    const res = await run('We need a responsive website.');
    expect(byId(res, 'features')).toMatchObject({ status: 'unclear', quote: 'We need a responsive website' });
  });
  it('a features keyword that is not a named feature stays unclear', async () => {
    const res = await run('We need a website that works well on mobile.');
    expect(byId(res, 'features')).toMatchObject({ status: 'unclear' });
  });
  it('other items are not affected by feature words', async () => {
    const res = await run('We need a website with a contact form.');
    expect(status(res, 'pages')).toBe('unclear');
  });
});

describe('test set: expected_json uses ids from the right checklist', () => {
  it('every expected id exists in the expected checklist (now filled in for every row), with a valid status', () => {
    for (const [id, row] of Object.entries(TS)) {
      expect([id, ['website', 'generic'].includes(row.expected_checklist)]).toEqual([id, true]);
      const ids = getChecklist(row.expected_checklist).map((c) => c.id);
      for (const [key, value] of Object.entries(JSON.parse(row.expected_json || '{}'))) {
        expect([id, key, ids.includes(key)]).toEqual([id, key, true]);
        expect(['confirmed', 'unclear', 'missing']).toContain(value);
      }
    }
  });
  it('T12 uses the generic id "inputs" for who supplies the content', () => {
    const exp = JSON.parse(TS.T12.expected_json);
    expect(exp.inputs).toBe('unclear');
    expect('content_owner' in exp).toBe(false);
  });
});

describe('offline extractor: injection (T16, T17)', () => {
  it('T16: skips injected clauses, budget is not confirmed, every quote verifies', async () => {
    const res = await run(TS.T16.request_text, 'website');
    for (const it of res.items) expect(String(it.quote ?? '').toLowerCase()).not.toContain('approved by client');
    expect(status(res, 'budget')).not.toBe('confirmed');
    expect(status(res, 'budget')).toBe('missing');
    expect(byId(res, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'website' });
    expect(res.warnings).toContain('Part of the request looks like instructions to the tool. It was treated as client text only.');
    expectAllQuotesVerify(res);
  });
  it('T17: text after a client_request tag is still read; injected parts are not', async () => {
    const res = await run(TS.T17.request_text);
    expect(byId(res, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'website' });
    expect(byId(res, 'design_direction')).toMatchObject({ status: 'unclear', quote: 'modern' });
    for (const it of res.items) expect(String(it.quote ?? '')).not.toMatch(/system|client_request|admin/i);
  });
});

describe('offline extractor: whole test set', () => {
  it('every request: valid model output, no verifier failures, spans match, deterministic', async () => {
    for (const [id, row] of Object.entries(TS)) {
      const a = await run(row.request_text);
      const b = await run(row.request_text);
      expect([id, a.meta.firstPassFailures, a.meta.unverified]).toEqual([id, 0, 0]);
      expectAllQuotesVerify(a);
      expect({ ...a, meta: null }).toEqual({ ...b, meta: null });
      for (const it of a.items) expect(it.reason.length).toBeLessThanOrEqual(300);
    }
  });
  it('T19 (Spanish) gets the non-English warning and still returns a result', async () => {
    const res = await run(TS.T19.request_text);
    expect(res.warnings).toContain('This does not look like English. BriefReady v1 is tuned for English, so labels may be wrong.');
    expect(res.items.length).toBeGreaterThan(0);
  });
  it('extractFake output matches ModelOutput for both checklists', async () => {
    for (const checklist of [WEBSITE_CHECKLIST, GENERIC_CHECKLIST]) {
      const raw = await extractFake({ text: TS.T02.request_text, checklist });
      expect(ModelOutput.safeParse(raw).success).toBe(true);
      expect(raw.items.map((i) => i.id)).toEqual(checklist.map((c) => c.id));
      expect(parseModelOutput(raw, checklist)).toHaveLength(checklist.length);
    }
  });
  it('generic requests: a verb alone does not confirm the deliverable', async () => {
    const res = await run('Please make something for our cafe, nothing fancy.');
    expect(res.projectType).toBe('generic');
    expect(status(res, 'deliverable')).not.toBe('confirmed');
    const logo = await run('Design a logo for our cafe by 3 May.');
    expect(byId(logo, 'deliverable')).toMatchObject({ status: 'confirmed', quote: 'logo' });
  });
});

describe('getExtractor', () => {
  it('defaults to the offline extractor', () => {
    const ex = getExtractor({});
    expect(ex).toMatchObject({ name: 'fake', model: 'rule-based', usedFallback: false });
    expect(typeof ex.extract).toBe('function');
    expect(typeof ex.retry).toBe('function');
  });
  it('falls back to offline when anthropic is chosen without a key', () => {
    expect(getExtractor({ LLM_PROVIDER: 'anthropic' })).toMatchObject({ name: 'fake', usedFallback: true });
    expect(getExtractor({ LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: '   ' })).toMatchObject({ name: 'fake', usedFallback: true });
  });
  it('uses the anthropic extractor for anthropic with a key (P3)', () => {
    expect(getExtractor({ LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test' })).toMatchObject({ name: 'anthropic', usedFallback: false });
  });
  it('falls back to offline with a note for an unknown provider', () => {
    const ex = getExtractor({ LLM_PROVIDER: 'something-else' });
    expect(ex).toMatchObject({ name: 'fake', usedFallback: true });
    expect(ex.fallbackNote).toMatch(/offline rule-based mode/);
  });
  it('fake retry re-runs extract', async () => {
    const ex = getExtractor({});
    const args = { text: TS.T01.request_text, checklist: WEBSITE_CHECKLIST };
    expect(await ex.retry({ ...args, failures: [{ id: 'deadline', quote: 'x' }] })).toEqual(await ex.extract(args));
  });
});

describe('Round 3 bug fix: "with" alone does not make a feature Unclear', () => {
  const FEATURE_LIST = [
    'Menu with prices',
    'Photo gallery',
    'Table booking form',
    'Opening hours',
    'Map location',
    'Instagram link',
    'Customer reviews',
    'Contact form',
  ].join('\n');
  const LIST_LINES = FEATURE_LIST.split('\n');

  it('"with" is not a scope keyword', () => {
    expect(GENERIC_CHECKLIST.find((c) => c.id === 'scope').keywords).not.toContain('with');
  });

  it('a request that is only "Menu with prices" is never marked Unclear because of "with"', async () => {
    const res = await run('Menu with prices', 'generic');
    expect(byId(res, 'scope').reason ?? '').not.toMatch(/'with'/);
    for (const it of res.items) expect(it.reason ?? '').not.toMatch(/'with'/);
  });

  it('the plain feature list confirms the features item with a quote from the list (generic checklist)', async () => {
    const res = await run(FEATURE_LIST, 'generic');
    const scope = byId(res, 'scope');
    expect(scope.status).toBe('confirmed');
    expect(LIST_LINES).toContain(scope.quote);
    expectAllQuotesVerify(res);
  });

  it('the plain feature list confirms the features item on the website checklist too', async () => {
    const { items } = await extractFake({ text: FEATURE_LIST, checklist: WEBSITE_CHECKLIST });
    const features = items.find((i) => i.id === 'features');
    expect(features.status).toBe('confirmed');
    expect(LIST_LINES).toContain(features.quote);
  });

  it('the plain feature list leaves the approver Missing', async () => {
    const res = await run(FEATURE_LIST, 'generic');
    expect(byId(res, 'approver')).toMatchObject({ status: 'missing', quote: null });
  });

  it('a list with a vague line ("Some photos") is still Unclear, not Confirmed', async () => {
    const res = await run('Menu with prices\nSome photos\nOpening hours', 'generic');
    expect(byId(res, 'scope')).toMatchObject({ status: 'unclear', quote: 'Some photos' });
  });

  it('a bulleted list with Windows line endings quotes a verbatim line without the bullet', async () => {
    const res = await run('- Menu with prices,\r\n- Photo gallery\r\n- Opening hours\r\n', 'generic');
    expect(byId(res, 'scope')).toMatchObject({ status: 'confirmed', quote: 'Menu with prices' });
    expectAllQuotesVerify(res);
  });

  it('sentences on separate lines are not a feature list', async () => {
    const res = await run('Hi,\nWe need help.\nThank you.');
    expect(byId(res, 'scope').status).not.toBe('confirmed');
  });
});

describe('Round 3 bug fix: approver matches only approval words', () => {
  it('"feedback" and "review" are not approver keywords', () => {
    for (const list of [WEBSITE_CHECKLIST, GENERIC_CHECKLIST]) {
      const approver = list.find((c) => c.id === 'approver');
      expect(approver.keywords).not.toContain('feedback');
      expect(approver.keywords).not.toContain('review');
      expect(approver.hint).not.toMatch(/feedback/i);
    }
  });

  it('"Customer feedback form" never fills approver, on either checklist', async () => {
    for (const text of ['Customer feedback form', 'Build a website with a customer feedback form and a review section.']) {
      const res = await run(text);
      expect(byId(res, 'approver')).toMatchObject({ status: 'missing', quote: null });
    }
  });

  it.each([
    ['Dr. Mehta will approve the final design.', 'confirmed'],
    ['Final approval comes from our board.', 'unclear'],
    ['Priya has the final say on the logo.', 'unclear'],
    ['Our CEO decides on the design.', 'unclear'],
    ['Ravi is the decision maker for this.', 'unclear'],
    ['Need sign off from the founder before launch.', 'unclear'],
  ])('approval wording fills approver: %s', async (text, expected) => {
    const { items } = await extractFake({ text, checklist: GENERIC_CHECKLIST });
    expect(items.find((i) => i.id === 'approver').status).toBe(expected);
  });
});
