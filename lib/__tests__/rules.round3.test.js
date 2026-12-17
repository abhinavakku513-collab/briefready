// Round 3 follow-up rules for the offline labeller. All requests are written for these tests.
import { describe, it, expect } from 'vitest';
import { extractFake } from '../extract/fake.js';
import { GENERIC_CHECKLIST, PROJECT_TYPES, getChecklist } from '../checklists.js';
import { verifyQuote } from '../verifier.js';

const label = async (text, checklist) => {
  const { items } = await extractFake({ text, checklist });
  for (const it of items) {
    if (it.status !== 'missing') expect([it.id, verifyQuote(text, it.quote).ok]).toEqual([it.id, true]);
  }
  return Object.fromEntries(items.map((it) => [it.id, it]));
};

describe('general checklist: an action verb asking for work fills the deliverable', () => {
  it.each([
    ['Please install antivirus on our 12 office laptops before Monday.', 'install antivirus on our 12 office laptops'],
    ['Can you migrate our shared mailboxes to the new mail provider?', 'migrate our shared mailboxes to the new mail provider'],
    ['We need someone to configure the router and the guest network.', 'configure the router and the guest network'],
    ['Recover the deleted invoices from our backup drive', 'Recover the deleted invoices from our backup drive'],
    ['Hi, could you move our accounting data to the cloud server by Friday?', 'move our accounting data to the cloud server'],
    ['Looking for help to set up a VPN for staff working from home.', 'set up a VPN'],
    ['Need someone to fix the barcode scanner at the front desk.', 'fix the barcode scanner at the front desk'],
  ])('%s', async (text, quote) => {
    const items = await label(text, GENERIC_CHECKLIST);
    expect(items.deliverable).toMatchObject({ status: 'confirmed', quote });
  });

  it.each([
    ['Can you fix some stuff for us?', 'fix some stuff'],
    ['Please set up everything.', 'set up everything'],
    ['We need you to fix it.', 'fix it'],
  ])('a vague object is Unclear, not Confirmed: %s', async (text, quote) => {
    const items = await label(text, GENERIC_CHECKLIST);
    expect(items.deliverable).toMatchObject({ status: 'unclear', quote });
  });

  it('a past-tense verb is not a request for work', async () => {
    const items = await label('We moved offices last year and fixed most things ourselves.', GENERIC_CHECKLIST);
    expect(items.deliverable.status).not.toBe('confirmed');
  });

  it('a named deliverable word still wins when there is no action verb', async () => {
    const items = await label('Design a logo for our cafe by 3 May.', GENERIC_CHECKLIST);
    expect(items.deliverable).toMatchObject({ status: 'confirmed', quote: 'logo' });
  });
});

describe('deadline and budget rules, on every checklist', () => {
  it.each(PROJECT_TYPES)('%s: a deadline with an end point is Confirmed', async (type) => {
    for (const text of ['We need it done by end of next month.', 'Please have it ready by end of the month.']) {
      const items = await label(text, getChecklist(type));
      expect([type, text, items.deadline.status]).toEqual([type, text, 'confirmed']);
    }
  });

  it.each(PROJECT_TYPES)('%s: two deadline options joined by "or" are Unclear', async (type) => {
    for (const text of ['We need it by Friday or next week.', 'Launch on 10 June or 20 June.']) {
      const items = await label(text, getChecklist(type));
      expect([type, text, items.deadline.status]).toEqual([type, text, 'unclear']);
    }
  });

  it.each(PROJECT_TYPES)('%s: two budget options, or a range with a condition, are Unclear', async (type) => {
    for (const text of [
      'Budget is 5k or 10k.',
      'Budget is 50k but can stretch to 1.5 lakh.',
      'Budget 10k-40k depending on the features.',
      'Our budget is Rs 20,000, negotiable if needed.',
    ]) {
      const items = await label(text, getChecklist(type));
      expect([type, text, items.budget.status]).toEqual([type, text, 'unclear']);
    }
  });

  it.each(PROJECT_TYPES)('%s: a single amount and a single date stay Confirmed', async (type) => {
    const items = await label('Budget is Rs 25,000. We need it live by 14 March, or earlier if you can manage.', getChecklist(type));
    expect([type, items.budget.status]).toEqual([type, 'confirmed']);
  });
});
