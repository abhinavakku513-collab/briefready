// Replies that correct a confirmed value must raise a conflict; replies with nothing concrete must change nothing.
import { describe, it, expect } from 'vitest';
import { analyze } from '../pipeline.js';
import { getExtractor } from '../extract/index.js';
import { mergeReply, NO_CHANGES_MESSAGE } from '../merge.js';

async function briefOf(requestText, projectType) {
  const r = await analyze(requestText, { extractor: getExtractor({ LLM_PROVIDER: 'fake' }), projectType });
  return { requestText, projectType, items: r.items };
}
const REQUEST = {
  website: 'Website for our pottery studio with 5 pages. Our budget is $1,800. It must be live by June 3.',
  mobile_app: 'Android app for our library members. The budget is 90k. The deadline is June 3.',
  restaurant: 'A 5-page website for our juice bar. Budget is 25k. The deadline is June 3.',
  branding: 'Logo for our pottery studio. Budget is 9k. The deadline is June 3.',
};
const get = (out, id) => out.items.find((it) => it.id === id);

describe.each(Object.keys(REQUEST))('corrections on the %s checklist', (type) => {
  it.each([
    ['budget', 'Actually, our budget is 65k.'],
    ['budget', 'The budget is actually 65k now.'],
    ['budget', 'Please change the budget to 65k.'],
    ['budget', 'Sorry, I meant 65k.'],
    ['budget', 'Looks good. Make it 65k instead.'],
    ['budget', 'The budget is 60k, no wait, 65k.'],
    ['deadline', 'Change the deadline to July 14.'],
    ['deadline', 'Actually the deadline is June 21st.'],
    ['deadline', 'Sorry, I meant July 14.'],
  ])('raises a conflict on %s and keeps the original: %s', async (id, reply) => {
    const brief = await briefOf(REQUEST[type], type);
    const before = brief.items.find((it) => it.id === id);
    expect(before.status).toBe('confirmed');
    const out = await mergeReply({ ...brief, reply });
    const after = get(out, id);
    expect(after).toMatchObject({ status: 'confirmed', quote: before.quote, source: 'request' });
    expect(after.conflict).toMatchObject({ replyIndex: 0 });
    expect(reply.slice(after.conflict.span.start, after.conflict.span.end)).toBe(after.conflict.quote);
    expect(out.conflicts.map((c) => c.id)).toEqual([id]);
    const again = await mergeReply({ ...brief, items: out.items, reply, earlierReplies: [reply] });
    expect(again.conflicts.filter((c) => c.new)).toEqual([]);
  });

  it.each([
    'Actually the budget is fine.',
    'Actually, maybe the budget could be 65k.',
    'Actually the budget is 65k or 80k.',
    'Sorry, I meant the blue one.',
    'Actually we have 650 members.',
    'Sorry for the late reply!',
  ])('raises no conflict without one concrete new value: %s', async (reply) => {
    const out = await mergeReply({ ...(await briefOf(REQUEST[type], type)), reply });
    expect(out.conflicts).toEqual([]);
  });

  it('raises a conflict when the agreed value is corrected inside one sentence', async () => {
    const value = REQUEST[type].match(/\$[\d,]+|\d+k/)[0];
    const out = await mergeReply({ ...(await briefOf(REQUEST[type], type)), reply: `The budget is ${value}, no wait, 65k.` });
    expect(get(out, 'budget').conflict.quote).toContain('65k');
  });

  it('raises no conflict when the correction repeats the agreed value', async () => {
    const reply = type === 'website' ? 'Actually the budget is $1,800.' : `Actually the budget is ${REQUEST[type].match(/\d+k/)[0]}.`;
    const out = await mergeReply({ ...(await briefOf(REQUEST[type], type)), reply });
    expect(out.conflicts).toEqual([]);
  });
});

describe('replies with nothing concrete', () => {
  it.each([
    'Thanks!',
    'Thank you so much, this looks great.',
    'Ok noted, talk soon.',
    "I'll get back to you by Friday.",
    'Let me check with my business partner and tell you soon.',
    'We will discuss the budget tomorrow and let you know.',
    'Got it. Will confirm the deadline next week.',
    'Give me a few days, need to think about the design.',
    'Will revert asap.',
  ])('change no item on any checklist: %s', async (reply) => {
    for (const type of Object.keys(REQUEST)) {
      const brief = await briefOf('Please make something for our pottery studio.', type);
      const out = await mergeReply({ ...brief, reply });
      expect(out.changes).toEqual([]);
      expect(out.conflicts).toEqual([]);
      expect(out.message).toBe(NO_CHANGES_MESSAGE);
    }
  });

  it.each([
    ['Thanks! The budget is 65k and I will get back to you on the rest.', 'budget', 'confirmed'],
    ['Let me check the colours, but the deadline is July 14.', 'deadline', 'confirmed'],
    ['I can tell you the deadline is July 14.', 'deadline', 'confirmed'],
    ['Budget is maybe 65k, will confirm soon.', 'budget', 'unclear'],
  ])('a real answer next to one still counts: %s', async (reply, id, status) => {
    const out = await mergeReply({ ...(await briefOf('Please make something for our pottery studio.', 'website')), reply });
    expect(get(out, id).status).toBe(status);
    expect(out.changes.map((c) => c.id)).toEqual([id]);
    expect(reply).toContain(get(out, id).quote);
  });
});
