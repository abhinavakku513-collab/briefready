// Browser side of the answer merge (task P3): reply quotes on screen, conflict choices, and keeping the draft.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildMarks, displayItems, UI_UNVERIFIED_WARNING } from './items.js';
import { resolveConflict, REPLY_CHOSEN_REASON } from './replies.js';
import { changeQuestion, changeRow, createDraft, mergeDraft, removeRow } from './briefEdits.js';
import { mergeReplyRequest } from '../api.js';

const requestText = 'Build a modern website. Our budget is $2,000.';
const replies = ['We need 5 pages. Sorry, our budget is $3,500 now.'];
const base = [
  { id: 'deliverable', label: 'Deliverable', status: 'confirmed', quote: 'website', span: { start: 15, end: 22 }, source: 'request', replyIndex: null, conflict: null },
  { id: 'pages', label: 'Pages', status: 'confirmed', quote: 'We need 5 pages', span: { start: 0, end: 15 }, source: 'reply', replyIndex: 0, conflict: null },
  {
    id: 'budget', label: 'Budget', status: 'confirmed', quote: 'Our budget is $2,000', span: { start: 24, end: 44 }, source: 'request', replyIndex: null,
    conflict: { quote: 'our budget is $3,500', span: { start: 24, end: 44 }, replyIndex: 0 },
  },
];

describe('displayItems with replies', () => {
  it('keeps a reply quote that is exactly the reply text at its span', () => {
    const shown = displayItems(requestText, base, replies);
    expect(shown.map((i) => i.status)).toEqual(['confirmed', 'confirmed', 'confirmed']);
    expect(shown[2].conflict.quote).toBe('our budget is $3,500');
  });

  it('downgrades a reply quote that does not match, or has no reply to check against', () => {
    expect(displayItems(requestText, base, [])[1]).toMatchObject({ status: 'unverified', quote: null, warning: UI_UNVERIFIED_WARNING });
    const wrong = [{ ...base[1], quote: 'We need 9 pages' }];
    expect(displayItems(requestText, wrong, replies)[0].status).toBe('unverified');
  });

  it('drops a conflict whose reply quote does not match its reply', () => {
    const bad = [{ ...base[2], conflict: { ...base[2].conflict, quote: 'our budget is $9,999' } }];
    expect(displayItems(requestText, bad, replies)[0].conflict).toBeNull();
  });

  it('highlights only request quotes in the request view', () => {
    const marks = buildMarks(displayItems(requestText, base, replies), []);
    expect(marks.map((m) => m.itemId)).toEqual(['deliverable', 'budget']);
  });
});

describe('resolveConflict', () => {
  it('"Keep original" clears the conflict and remembers the reply quote so it is not raised again', () => {
    const items = resolveConflict(base, 'budget', 'keep');
    expect(items[2]).toMatchObject({ status: 'confirmed', quote: 'Our budget is $2,000', source: 'request', conflict: null, dismissedConflicts: ['our budget is $3,500'] });
  });

  it('"Use reply" takes the reply quote, with its source and span', () => {
    const items = resolveConflict(base, 'budget', 'reply');
    expect(items[2]).toMatchObject({
      status: 'confirmed', quote: 'our budget is $3,500', span: { start: 24, end: 44 }, source: 'reply', replyIndex: 0, conflict: null, reason: REPLY_CHOSEN_REASON,
    });
    expect(displayItems(requestText, items, replies)[2].status).toBe('confirmed');
  });

  it('does nothing for an item without a conflict', () => {
    expect(resolveConflict(base, 'pages', 'reply')).toEqual(base);
  });
});

describe('mergeDraft', () => {
  const q = (itemId, text, rank) => ({ id: `q${rank}`, itemId, rank, sendFirst: rank <= 5, text });
  const before = [base[0], { ...base[1], status: 'missing', quote: null, span: null, source: null }];
  const qsBefore = [q('pages', 'Which pages?', 1), q('budget', 'What budget?', 2)];

  it('keeps the user edits and adds a row for each newly confirmed item', () => {
    let d = createDraft(before, qsBefore);
    d = changeRow(d, 'item-deliverable', 'a website with a shop');
    d = changeQuestion(d, 'q2', 'Roughly what budget?');
    const merged = mergeDraft(d, base.slice(0, 2), [q('budget', 'What budget?', 1)], ['pages']);
    expect(merged.rows.map((r) => [r.key, r.text])).toEqual([['item-deliverable', 'a website with a shop'], ['item-pages', 'We need 5 pages']]);
    expect(merged.questions).toEqual([expect.objectContaining({ id: 'q1', itemId: 'budget', text: 'Roughly what budget?', original: 'What budget?' })]);
  });

  it('does not bring back a row the user removed unless the item changed', () => {
    const d = removeRow(createDraft(base.slice(0, 1), []), 'item-deliverable');
    expect(mergeDraft(d, base.slice(0, 1), [], []).rows).toEqual([]);
  });

  it('updates an untouched row when its quote changed (Use reply)', () => {
    const d = createDraft([base[2]], []);
    const chosen = resolveConflict([base[2]], 'budget', 'reply');
    expect(mergeDraft(d, chosen, [], ['budget']).rows).toEqual([
      { key: 'item-budget', label: 'Budget', original: 'our budget is $3,500', text: 'our budget is $3,500' },
    ]);
  });
});

describe('mergeReplyRequest', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs the brief and the reply to /api/merge and returns the body', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: [], changes: [] }) }));
    vi.stubGlobal('fetch', fetchMock);
    const body = { requestText, projectType: 'website', items: base, reply: 'Hi', earlierReplies: [] };
    await expect(mergeReplyRequest(body)).resolves.toEqual({ items: [], changes: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/merge');
    expect(JSON.parse(init.body)).toEqual(JSON.parse(JSON.stringify(body)));
  });

  it('shows the server error message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: "Paste the client's reply first." }) })));
    await expect(mergeReplyRequest({})).rejects.toThrow("Paste the client's reply first.");
  });
});
