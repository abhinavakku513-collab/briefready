// A number that only numbers a list line ("8)", "8.", "8 -", "(8)") is never a value.
import { describe, it, expect } from 'vitest';
import { maskListMarkers } from '../listMarkers.js';
import { valuesOf } from '../merge.js';
import { extractFake } from '../extract/fake.js';
import { getChecklist } from '../checklists.js';
import { analyze } from '../pipeline.js';
import { getExtractor } from '../extract/index.js';
import { checkDrift } from '../drift.js';
import { verifyQuote } from '../verifier.js';

const label = async (text, id) => (await extractFake({ text, checklist: getChecklist('website') })).items.find((i) => i.id === id);

describe('maskListMarkers', () => {
  it.each(['8) Paint the fence', '8. Paint the fence', '8 - Paint the fence', '8 – Paint the fence', '(8) Paint the fence', '  12) Paint the fence'])(
    'blanks the marker in "%s" and keeps every offset', (line) => {
      const out = maskListMarkers(line);
      expect(out).toHaveLength(line.length);
      expect(out.trim()).toBe('Paint the fence');
      expect(out.indexOf('Paint')).toBe(line.indexOf('Paint'));
    });

  it('blanks markers after a line break, also with Windows line ends', () => {
    expect(maskListMarkers('Hello\r\n2) Oak table\n3. Lamp')).toBe('Hello\r\n   Oak table\n   Lamp');
  });

  it.each(['8 pages please', '8.5 hours', '8 - 10 pages', '5 - $9 each', '2000. Nothing more', '8.', '8)\nThanks', 'We want (8) chairs', 'Rooms: 8) is free', '8-page leaflet'])(
    'leaves "%s" alone', (text) => expect(maskListMarkers(text)).toBe(text));
});

describe('values ignore list markers', () => {
  it.each(['7) Paint the fence', '7. Paint the fence', '7 - Paint the fence', '(7) Paint the fence', 'Hi\n7) Paint the fence'])(
    'reads no value from "%s"', (text) => expect([...valuesOf(text)]).toEqual([]));

  it('still reads the real number on a numbered line', () => {
    expect([...valuesOf('1. 6 pages')]).toEqual(['6']);
    expect([...valuesOf('(2) Budget is 900')]).toEqual(['900']);
    expect([...valuesOf('4 - 6 pages')]).toEqual(['4', '6']);
  });
});

describe('the offline extractor ignores list markers', () => {
  it.each(['4) The pages feel crowded', '4. The pages feel crowded', '4 - The pages feel crowded', '(4) The pages feel crowded'])(
    'does not confirm a page count from "%s"', async (text) => {
      const it_ = await label(text, 'pages');
      expect(it_.status).toBe('unclear');
      expect(it_.quote).toBe('The pages feel crowded');
      expect(verifyQuote(text, it_.quote).ok).toBe(true);
    });

  it('does not confirm a budget from the marker, and does from a real amount', async () => {
    expect((await label('3) Budget to be discussed', 'budget')).status).toBe('unclear');
    expect((await label('3) Budget is $750', 'budget')).status).toBe('confirmed');
  });
});

describe('drift ignores list markers', () => {
  it('does not report a changed page count between two numbered lists', async () => {
    const requestText = 'We need a website for a pottery studio.\n9) Pages should have a cream background';
    const { items } = await analyze(requestText, { extractor: getExtractor({ LLM_PROVIDER: 'fake' }), projectType: 'website' });
    for (const laterMessage of ['(4) Add a kiln timetable to the gallery page', '4 - Add a kiln timetable to the gallery page', '4) Add 2 kiln photos to the gallery page']) {
      const out = await checkDrift({ requestText, projectType: 'website', items, laterMessage });
      expect(out.flags.map((f) => f.type)).toEqual(['new_request']);
    }
  });
});
