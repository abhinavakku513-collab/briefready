// Instructions without "add" or "need" ("use ...", "... is mandatory", "... should be ...") ask for something.
// Information, small talk and thanks with the same words still give no flag.
import { describe, it, expect } from 'vitest';
import { analyze } from '../pipeline.js';
import { getExtractor } from '../extract/index.js';
import { checkDrift } from '../drift.js';

const requestText = 'We need a website for our pottery studio with a contact form and a gallery. Budget is $1,800.';
async function flagsFor(laterMessage) {
  const { items } = await analyze(requestText, { extractor: getExtractor({ LLM_PROVIDER: 'fake' }), projectType: 'website' });
  return (await checkDrift({ requestText, projectType: 'website', items, laterMessage })).flags;
}

describe('drift: instructions that ask for something', () => {
  it.each([
    'Use a serif typeface across every heading of the studio.',
    'For the opening times use a weekly timetable with colour blocks.',
    'Please give visitors a discount coupon after their second visit.',
    'On the checkout screen give a choice between courier and pickup.',
    'Follow the same layout as the printed brochure for workshops.',
    'Check stock levels before someone orders a vase.',
    'Include a glaze colour picker beside every bowl.',
    'Make the phone number mandatory before anyone submits.',
    'In the workshop signup the birth date is mandatory.',
    'Allergy details are mandatory for the clay workshop.',
    'The footer should be dark green with white lettering.',
    'The slideshow should not play sound automatically.',
    "The slideshow shouldn't play sound automatically.",
    'Thanks for the draft, use a darker shade of terracotta.',
  ])('flags "%s" as a new request', async (text) => {
    const flags = await flagsFor(text);
    expect(flags.map((f) => f.type)).toEqual(['new_request']);
    expect(text).toContain(flags[0].quote);
  });

  it('flags a short numbered instruction, but not a short line that asks for nothing', async () => {
    expect((await flagsFor('1) Use terracotta borders')).map((f) => f.quote)).toEqual(['Use terracotta borders']);
    expect(await flagsFor('1) Terracotta borders')).toEqual([]);
  });

  it.each(['(1) Use terracotta borders around every vase photo.', '1 - Use terracotta borders around every vase photo.'])(
    'reads the instruction after the list marker in "%s"', async (text) => {
      expect((await flagsFor(text)).map((f) => f.type)).toEqual(['new_request']);
    });

  it('an instruction that only names agreed things is already covered', async () => {
    expect((await flagsFor('Use the contact form.')).map((f) => f.type)).toEqual(['already_covered']);
  });
});

describe('drift: the same words as information or thanks', () => {
  it.each([
    'We use Dropbox for storing invoices.',
    "I'll check the colours with my sister tonight.",
    'Let me check the kiln schedule.',
    'Check your inbox for the kiln pictures.',
    'Check with Priya about the kiln.',
    'I will give feedback on Sunday evening.',
    'Give me a few days to look through the draft.',
    'Give me a call tomorrow afternoon.',
    "I'll follow up after the pottery fair.",
    'Follow up with Priya after the fair.',
    'We always follow the festival calendar here.',
    'Everything should be fine on our side.',
    'I should be back from the fair on Sunday.',
    'That should be enough for the weekend.',
    'The photographer should be done by the weekend.',
    'It should not be a problem for my sister.',
    'Happy to use whichever courier is cheapest.',
    'The glaze is for outdoor use only.',
    'We read the draft together and check colours every evening.',
    'What is mandatory for the launch party?',
    'Thanks, the draft was a pleasure to use and check!',
    'Thank you so much, lovely work on the sketches.',
  ])('gives no flag for "%s"', async (text) => expect(await flagsFor(text)).toEqual([]));
});
