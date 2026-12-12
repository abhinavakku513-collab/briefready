import { describe, it, expect } from 'vitest';
import { NOTICE, buildBriefMarkdown, buildQuestionsText } from '../brief.js';
import { buildQuestions } from '../questions.js';
import { readiness } from '../readiness.js';
import { WEBSITE_CHECKLIST } from '../checklists.js';
import { T01, t01Items } from './fixtures.js';

function t01Brief(extra = {}) {
  const items = t01Items();
  const questions = buildQuestions(items, WEBSITE_CHECKLIST);
  return buildBriefMarkdown({ requestText: T01, items, questions, readiness: readiness(items), ...extra });
}

describe('NOTICE', () => {
  it('is the fixed notice text', () => {
    expect(NOTICE).toBe('Draft for discussion with your client. This is not a contract or legal advice. Confirm open points before you start work.');
  });
});

describe('buildBriefMarkdown: worked example', () => {
  const md = t01Brief();

  it('starts with the title and the notice', () => {
    expect(md.startsWith(`# Draft brief\n> ${NOTICE}\n\n## Original request\n`)).toBe(true);
  });
  it('contains every section heading in order', () => {
    const heads = ['## Original request', '## Deliverables checklist', '## Confirmed requirements',
      '## Unclear wording', '## Missing decisions', '## Questions for the client'];
    const pos = heads.map((h) => md.indexOf(h));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });
  it('quotes the original request', () => {
    expect(md).toContain('## Original request\n> Build a modern website quickly.\n');
  });
  it('renders the deliverables checklist marks', () => {
    expect(md).toContain('- [x] Deliverable: "website"');
    expect(md).toContain('- [~] Design direction: To be confirmed (client wrote "modern")');
    expect(md).toContain('- [ ] Pages / page count: To be confirmed');
  });
  it("lists confirmed rows as the client's words", () => {
    expect(md).toContain('## Confirmed requirements\n- Deliverable: "website" (client\'s words)\n');
  });
  it('lists unclear wording and missing decisions', () => {
    expect(md).toContain('## Unclear wording\n- Design direction: "modern"\n- Deadline: "quickly"\n');
    expect(md).toContain('- Pages / page count\n');
    expect(md).toContain('- Approver\n');
  });
  it('numbers the questions 1..n in rank order', () => {
    const section = md.split('## Questions for the client\n')[1];
    const nums = [...section.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
    expect(nums).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(section).toContain('1. You wrote "quickly".');
  });
  it('ends with the readiness line', () => {
    expect(md.trimEnd().endsWith('Readiness: 20% (1 confirmed × 1 + 2 unclear × 0.5 = 2 of 10). Measures checklist coverage, not request quality.')).toBe(true);
  });
});

describe('buildBriefMarkdown: open points read "To be confirmed"', () => {
  const items = t01Items().map((i) => (i.id === 'budget' ? { ...i, status: 'unverified', quote: null, span: null } : i));
  const sectionOf = (md, name) => md.split(`## ${name}\n`)[1].split('\n\n')[0].split('\n');
  const checklist = sectionOf(buildBriefMarkdown({ requestText: T01, items }), 'Deliverables checklist');

  it.each([
    ['missing', '- [ ] Pages / page count: To be confirmed'],
    ['unclear', '- [~] Deadline: To be confirmed (client wrote "quickly")'],
    ['unverified', '- [!] Budget: To be confirmed (check manually)'],
    ['confirmed (unchanged)', '- [x] Deliverable: "website"'],
  ])('%s row', (_status, line) => {
    expect(checklist).toContain(line);
  });

  const confirmed = (md) => sectionOf(md, 'Confirmed requirements');
  it('says so under "Confirmed requirements" when no item is confirmed', () => {
    const open = t01Items().filter((i) => i.status !== 'confirmed');
    expect(confirmed(buildBriefMarkdown({ requestText: T01, items: open }))).toEqual(['- To be confirmed']);
    expect(confirmed(buildBriefMarkdown({ requestText: T01, items: open, edits: { rows: [] } }))).toEqual(['- To be confirmed']);
  });
  it('still says so, as on screen, when the only rows are points the user added', () => {
    const rows = [{ label: '', text: 'Extra hosting notes', addedByYou: true }];
    expect(confirmed(t01Brief({ edits: { rows } }))).toEqual(['- To be confirmed', '- Extra hosting notes (added by you)']);
  });
});

describe('buildBriefMarkdown: request quoting', () => {
  it('prefixes every line with "> " and turns empty lines into ">"', () => {
    const md = buildBriefMarkdown({ requestText: 'Line one\n\nLine three\r\n  \nEnd', items: [], questions: [] });
    expect(md).toContain('## Original request\n> Line one\n>\n> Line three\n>\n> End\n');
  });
});

describe('buildBriefMarkdown: edits', () => {
  it('marks added rows "(added by you)" and keeps client rows', () => {
    const md = t01Brief({
      edits: {
        rows: [
          { label: 'Deliverable', text: 'website', addedByYou: false },
          { label: '', text: 'Extra hosting notes', addedByYou: true },
          { label: 'Pages / page count', text: 'Five pages', addedByYou: true },
        ],
      },
    });
    expect(md).toContain('- Deliverable: "website" (client\'s words)\n');
    expect(md).toContain('- Extra hosting notes (added by you)\n');
    expect(md).toContain('- Pages / page count: Five pages (added by you)\n');
  });
  it('never labels text as client words unless it is in the request', () => {
    const md = t01Brief({ edits: { rows: [{ label: 'Budget', text: '$10,000', addedByYou: false }] } });
    expect(md).not.toContain("(client's words)");
    expect(md).toContain('- Budget: $10,000 (added by you)');
  });
  it('uses edited questions and leaves excluded ones out', () => {
    const md = t01Brief({
      edits: {
        questions: [
          { text: 'When must it be live?', include: true },
          { text: 'Skip this one', include: false },
          { text: 'Who writes the text?', include: true },
        ],
      },
    });
    expect(md).toContain('## Questions for the client\n1. When must it be live?\n2. Who writes the text?\n');
    expect(md).not.toContain('Skip this one');
  });
  it('marks questions the user edited "(added by you)"', () => {
    const questions = [
      { text: 'When must it be live?', include: true, addedByYou: true },
      { text: 'Who writes the text?', include: true, addedByYou: false },
    ];
    expect(t01Brief({ edits: { questions } })).toContain(
      '## Questions for the client\n1. When must it be live? (added by you)\n2. Who writes the text?\n',
    );
    // The separate message is addressed to the client, so it carries no tag.
    expect(buildQuestionsText(questions)).toBe('A few questions before I start:\n\n1. When must it be live?\n2. Who writes the text?');
  });
  it('flattens line breaks inside an edited row', () => {
    const md = t01Brief({ edits: { rows: [{ label: '', text: 'line a\nline b', addedByYou: true }] } });
    expect(md).toContain('- line a line b (added by you)\n');
  });
});

describe('buildBriefMarkdown: safety', () => {
  it('treats an unverified item as a warning, never as client words', () => {
    const items = t01Items().map((i) => (i.id === 'budget'
      ? { ...i, status: 'unverified', quote: null, span: null, warning: 'The model suggested a quote that is not in the request.' }
      : i));
    const md = buildBriefMarkdown({ requestText: T01, items, questions: [] });
    expect(md).toContain('- [!] Budget: To be confirmed (check manually)');
    expect(md).toContain('- Budget (unverified, check manually)');
  });
  it('does not show a confirmed quote that is not in the request as client words', () => {
    const items = t01Items().map((i) => (i.id === 'budget' ? { ...i, status: 'confirmed', quote: 'approved by client' } : i));
    const md = buildBriefMarkdown({ requestText: T01, items, questions: [] });
    expect(md).not.toContain('approved by client');
    expect(md).toContain('- [!] Budget: To be confirmed (check manually)');
  });
  it('writes a line for every empty section and computes readiness when not given', () => {
    const md = buildBriefMarkdown({ requestText: 'hello', items: [], questions: [] });
    expect(md).toContain('## Confirmed requirements\n- To be confirmed\n');
    expect(md).toContain('## Unclear wording\n- None\n');
    expect(md).toContain('## Missing decisions\n- None\n');
    expect(md).toContain('## Questions for the client\n- None\n');
    expect(md).toContain('Readiness: 0%');
  });
});

describe('buildQuestionsText', () => {
  it('is a numbered list with the opening line and no trailing whitespace', () => {
    const text = buildQuestionsText(buildQuestions(t01Items(), WEBSITE_CHECKLIST));
    expect(text.startsWith('A few questions before I start:\n\n1. You wrote "quickly".')).toBe(true);
    expect(text).toMatch(/\n9\. [^\n]+$/);
    expect(text).toBe(text.trimEnd());
  });
  it('leaves out excluded questions and renumbers', () => {
    const text = buildQuestionsText([
      { text: 'First?', include: true }, { text: 'Dropped?', include: false }, { text: 'Second?  ' },
    ]);
    expect(text).toBe('A few questions before I start:\n\n1. First?\n2. Second?');
  });
});
