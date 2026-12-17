// The copied brief after an answer merge (task P3): quotes from a client reply are checked against that reply.
import { describe, it, expect } from 'vitest';
import { buildBriefMarkdown } from '../brief.js';
import { buildQuestions } from '../questions.js';
import { WEBSITE_CHECKLIST } from '../checklists.js';

const requestText = 'Build a modern website.';
const replies = ['We need 5 pages. Budget is maybe 20k.'];
const items = [
  { id: 'deliverable', label: 'Deliverable', status: 'confirmed', quote: 'website', source: 'request' },
  { id: 'pages', label: 'Pages', status: 'confirmed', quote: 'We need 5 pages', source: 'reply', replyIndex: 0 },
  { id: 'budget', label: 'Budget', status: 'unclear', quote: 'Budget is maybe 20k', source: 'reply', replyIndex: 0 },
];

describe('buildBriefMarkdown with client replies', () => {
  const md = buildBriefMarkdown({ requestText, replies, items });

  it('shows reply quotes as the client words, with where they came from', () => {
    expect(md).toContain('- [x] Pages: "We need 5 pages" (client\'s reply 1)');
    expect(md).toContain('- [~] Budget: To be confirmed (client wrote "Budget is maybe 20k" in reply 1)');
    expect(md).toContain('- Pages: "We need 5 pages" (client\'s words)');
  });

  it('quotes each reply under its own heading after the original request', () => {
    expect(md).toMatch(/## Original request\n> Build a modern website\.\n\n## Client reply 1\n> We need 5 pages\. Budget is maybe 20k\./);
  });

  it('a reply quote is not accepted against the request, and a request quote not against a reply', () => {
    const swapped = buildBriefMarkdown({
      requestText, replies,
      items: [
        { id: 'pages', label: 'Pages', status: 'confirmed', quote: 'We need 5 pages', source: 'request' },
        { id: 'deliverable', label: 'Deliverable', status: 'confirmed', quote: 'website', source: 'reply', replyIndex: 0 },
      ],
    });
    expect(swapped).toContain('- [!] Pages: To be confirmed (check manually)');
    expect(swapped).toContain('- [!] Deliverable: To be confirmed (check manually)');
  });

  it('without replies the brief is unchanged (no reply heading)', () => {
    expect(buildBriefMarkdown({ requestText, items: [items[0]] })).not.toContain('Client reply');
  });

  it('shows a pending conflict next to the confirmed value', () => {
    const conflicted = buildBriefMarkdown({
      requestText, replies: ['Actually it is a landing page, not a website.'],
      items: [{ ...items[0], conflict: { quote: 'landing page', replyIndex: 0 } }],
    });
    expect(conflicted).toContain('- [x] Deliverable: "website" (conflict: reply 1 says "landing page")');
  });
});

describe('buildQuestions with a conflict', () => {
  it('asks the conflict question first, and only while the conflict is open', () => {
    const base = WEBSITE_CHECKLIST.map((c) => ({ id: c.id, status: 'missing', quote: null }));
    const withBudget = base.map((it) => (it.id === 'budget'
      ? { ...it, status: 'confirmed', quote: '$2,000', conflict: { quote: '$3,500', replyIndex: 0 } } : it));
    const qs = buildQuestions(withBudget, WEBSITE_CHECKLIST);
    expect(qs[0]).toMatchObject({ itemId: 'budget', rank: 1, text: 'Earlier you said "$2,000", now "$3,500". Which is correct?' });
    const resolved = buildQuestions(withBudget.map((it) => ({ ...it, conflict: null })), WEBSITE_CHECKLIST);
    expect(resolved.map((q) => q.itemId)).not.toContain('budget');
  });
});
