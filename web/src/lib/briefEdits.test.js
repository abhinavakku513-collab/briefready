import { describe, it, expect } from 'vitest';
import {
  ADDED_POINT_LABEL, addPoint, changeQuestion, changeRow, createDraft, includedQuestions, isAddedByYou,
  removeRow, resetRow, toEdits, toggleQuestion,
} from './briefEdits.js';
import { buildBriefMarkdown, buildQuestionsText } from '../../../lib/brief.js';
import { buildQuestions } from '../../../lib/questions.js';
import { WEBSITE_CHECKLIST } from '../../../lib/checklists.js';
import { T01, t01Items } from '../../../lib/__tests__/fixtures.js';

const items = t01Items();
const draft = () => createDraft(items, buildQuestions(items, WEBSITE_CHECKLIST));
const brief = (d) => buildBriefMarkdown({ requestText: T01, items, edits: toEdits(d) });
const section = (md, name) => md.split(`## ${name}\n`)[1].split('\n\n')[0];

describe('createDraft', () => {
  it("makes one row per confirmed item only, prefilled with the client's quote", () => {
    expect(draft().rows).toEqual([
      { key: 'item-deliverable', label: 'Deliverable', original: 'website', text: 'website' },
    ]);
  });
  it('never makes a row from an unclear, missing or unverified item, or a confirmed item without a quote', () => {
    const odd = [
      { id: 'a', label: 'A', status: 'unclear', quote: 'modern' },
      { id: 'b', label: 'B', status: 'missing', quote: 'x' },
      { id: 'c', label: 'C', status: 'unverified', quote: 'approved by client' },
      { id: 'd', label: 'D', status: 'confirmed', quote: null },
    ];
    expect(createDraft(odd, []).rows).toEqual([]);
  });
  it('includes the send-first questions and leaves the rest unticked', () => {
    expect(draft().questions.map((q) => q.include)).toEqual([true, true, true, true, true, false, false, false, false]);
  });
});

describe('rows', () => {
  it("untouched row is the client's words", () => {
    const d = draft();
    expect(isAddedByYou(d.rows[0])).toBe(false);
    expect(toEdits(d).rows).toEqual([{ label: 'Deliverable', text: 'website', addedByYou: false }]);
    expect(section(brief(d), 'Confirmed requirements')).toBe('- Deliverable: "website" (client\'s words)');
  });
  it('edited row is added by you, in the edits and in the brief', () => {
    const d = changeRow(draft(), 'item-deliverable', 'website with a shop');
    expect(toEdits(d).rows).toEqual([{ label: 'Deliverable', text: 'website with a shop', addedByYou: true }]);
    expect(section(brief(d), 'Confirmed requirements')).toBe('- Deliverable: website with a shop (added by you)');
  });
  it('stays added by you when the new text also appears in the request', () => {
    const d = changeRow(draft(), 'item-deliverable', 'modern website');
    expect(section(brief(d), 'Confirmed requirements')).toBe('- Deliverable: modern website (added by you)');
  });
  it("reset, or typing the quote back, makes it the client's words again", () => {
    const edited = changeRow(draft(), 'item-deliverable', 'shop');
    expect(resetRow(edited, 'item-deliverable')).toEqual(draft());
    expect(isAddedByYou(changeRow(edited, 'item-deliverable', 'website').rows[0])).toBe(false);
  });
  it('an added point is always added by you, even with client words in it', () => {
    let d = addPoint(draft());
    const added = d.rows.at(-1);
    expect(added).toMatchObject({ label: ADDED_POINT_LABEL, original: null, text: '' });
    expect(isAddedByYou(added)).toBe(true);
    d = changeRow(d, added.key, 'website');
    expect(section(brief(d), 'Confirmed requirements')).toBe('- Deliverable: "website" (client\'s words)\n- website (added by you)');
  });
  it('leaves blank rows out of the brief', () => {
    const d = changeRow(addPoint(draft()), 'item-deliverable', '  ');
    expect(section(brief(d), 'Confirmed requirements')).toBe('- To be confirmed');
  });
  it('gives every added point its own key, also after a removal', () => {
    let d = addPoint(addPoint(draft()));
    d = addPoint(removeRow(d, d.rows[1].key));
    const keys = d.rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(3);
  });
  it('removed rows are dropped', () => {
    expect(toEdits(removeRow(draft(), 'item-deliverable')).rows).toEqual([]);
  });
  it('does not mutate the previous draft', () => {
    const d = draft();
    changeRow(d, 'item-deliverable', 'x');
    toggleQuestion(d, 'q1');
    addPoint(d);
    expect(d).toEqual(draft());
  });
});

describe('questions', () => {
  it('excluded questions are dropped from the edits, the brief and the message', () => {
    const d = toggleQuestion(draft(), 'q2');
    const pages = WEBSITE_CHECKLIST.find((c) => c.id === 'pages').question;
    expect(includedQuestions(d).map((q) => q.id)).toEqual(['q1', 'q3', 'q4', 'q5']);
    expect(toEdits(d).questions).toHaveLength(4);
    expect(brief(d)).not.toContain(pages);
    expect(buildQuestionsText(toEdits(d).questions)).not.toContain(pages);
  });
  it('a ticked "also ask" question is added in rank order', () => {
    expect(includedQuestions(toggleQuestion(draft(), 'q7')).map((q) => q.id)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q7']);
  });
  it('blank questions are dropped', () => {
    expect(includedQuestions(changeQuestion(draft(), 'q1', ' ')).map((q) => q.id)).toEqual(['q2', 'q3', 'q4', 'q5']);
  });
  it('an edited question is tagged in the brief but not in the message to the client', () => {
    const d = changeQuestion(draft(), 'q2', 'Which pages?');
    expect(toEdits(d).questions[1]).toEqual({ text: 'Which pages?', include: true, addedByYou: true });
    expect(toEdits(d).questions[0].addedByYou).toBe(false);
    expect(brief(d)).toContain('\n2. Which pages? (added by you)\n');
    expect(buildQuestionsText(toEdits(d).questions)).toContain('\n2. Which pages?\n');
  });
});
