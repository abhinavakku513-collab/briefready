// One quote never carries both changed_value and new_request.
import { describe, it, expect } from 'vitest';
import { analyze } from '../pipeline.js';
import { getExtractor } from '../extract/index.js';
import { checkDrift } from '../drift.js';

const REQUEST = 'Website for our hiking club with 5 pages and a photo gallery. No forum please. Budget is $900.';
async function flagsFor(laterMessage) {
  const r = await analyze(REQUEST, { extractor: getExtractor({ LLM_PROVIDER: 'fake' }), projectType: 'website' });
  const out = await checkDrift({ requestText: REQUEST, projectType: 'website', items: r.items, replies: [], laterMessage });
  return out.flags.filter((f) => f.type !== 'already_covered').map((f) => [f.type, f.change, f.quote]);
}

describe('changed_value and new_request on one quote', () => {
  it.each([
    ['Could you include a members forum area?', 'was_excluded'],
    ['We want a forum because visitors keep asking.', 'was_excluded'],
  ])('keeps only changed_value when the two cannot be told apart: %s', async (msg, change) => {
    const flags = await flagsFor(msg);
    expect(flags.map(([t, c]) => [t, c])).toEqual([['changed_value', change]]);
  });

  it.each([
    ['Our budget is now $1,400 because we want a donation form as well.', '$1,400', 'donation form'],
    ['Please add a forum and a newsletter signup.', 'forum', 'newsletter signup'],
    ['Remove the photo gallery and add a route map.', 'photo gallery', 'route map'],
  ])('keeps both, each with its own quote, when the sentence has two parts: %s', async (msg, changedPart, newPart) => {
    const flags = await flagsFor(msg);
    const changed = flags.find(([t]) => t === 'changed_value')[2];
    const added = flags.find(([t]) => t === 'new_request')[2];
    expect(flags).toHaveLength(2);
    expect(changed).toContain(changedPart);
    expect(changed).not.toContain(newPart);
    expect(added).toContain(newPart);
    expect(added).not.toContain(changedPart);
  });
});
