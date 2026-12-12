import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import RequestView from './RequestView.jsx';
import ItemCard from './ItemCard.jsx';
import ItemList from './ItemList.jsx';
import BriefEditor from './BriefEditor.jsx';
import QuestionsPanel from './QuestionsPanel.jsx';
import { addPoint, changeQuestion, changeRow, createDraft, removeRow } from '../lib/briefEdits.js';
import { buildQuestions } from '../../../lib/questions.js';
import { WEBSITE_CHECKLIST } from '../../../lib/checklists.js';
import { T01, t01Items } from '../../../lib/__tests__/fixtures.js';
import { buildSegments } from '../lib/segments.js';
import { buildMarks, displayItems } from '../lib/items.js';

const text = 'Build a modern website quickly. <b>hi</b>';
const items = displayItems(text, [
  { id: 'deliverable', label: 'Deliverable', status: 'confirmed', quote: 'website', span: { start: 15, end: 22 }, reason: 'r', ladder: [] },
  { id: 'design_direction', label: 'Design direction', status: 'unclear', quote: 'modern', span: { start: 8, end: 14 }, reason: 'r', ladder: ['Light or dark?'] },
]);
const vagueTerms = [{ term: 'modern', start: 8, end: 14, text: 'modern' }, { term: 'quickly', start: 23, end: 30, text: 'quickly' }];

describe('RequestView', () => {
  const html = renderToStaticMarkup(
    <RequestView segments={buildSegments(text, buildMarks(items, vagueTerms))} flashItemId={null} />,
  );

  it('renders marks with ids, tabIndex, title and aria-label', () => {
    expect(html).toContain('id="span-deliverable"');
    expect(html).toContain('id="span-design_direction"');
    expect(html).toMatch(/<mark id="span-deliverable" tabindex="-1" title="Confirmed: Deliverable" aria-label="&quot;website&quot;, Confirmed: Deliverable"/);
    expect(html).toContain('title="Unclear: Design direction; vague word &quot;modern&quot;"');
    expect(html).toContain('title="vague word &quot;quickly&quot;"');
  });

  it('escapes request text instead of rendering it as HTML', () => {
    expect(html).toContain('&lt;b&gt;hi&lt;/b&gt;');
    expect(html).not.toContain('<b>hi</b>');
  });

  it('preserves whitespace', () => {
    expect(html).toContain('whitespace-pre-wrap');
  });
});

describe('ItemCard', () => {
  it('shows a quote for a confirmed item, with the reasoning caption', () => {
    const html = renderToStaticMarkup(<ItemCard item={items[0]} provider="anthropic" canShow onShow={() => {}} />);
    expect(html).toContain('<blockquote');
    expect(html).toContain('“website”');
    expect(html).toContain('model reasoning, not verified');
    expect(html).toContain('Show in request');
  });

  it('the caption says who gave the reason: the offline rules or the model', () => {
    const captions = (provider) => {
      const html = renderToStaticMarkup(<ItemList items={items} provider={provider} locatableIds={new Set()} onShow={() => {}} />);
      return html.match(/\([^()]*not verified\)/g);
    };
    expect(captions('fake')).toEqual(items.map(() => '(rule-based reason, not verified)'));
    expect(captions('anthropic')).toEqual(items.map(() => '(model reasoning, not verified)'));
  });

  it('shows sharper questions when the item has a ladder', () => {
    const html = renderToStaticMarkup(<ItemCard item={items[1]} canShow onShow={() => {}} />);
    expect(html).toContain('Sharper questions');
    expect(html).toContain('Light or dark?');
  });

  it('never shows a quote for unverified or missing items, and shows the warning', () => {
    const unverified = { id: 'budget', label: 'Budget', status: 'unverified', quote: 'approved by client', span: null, reason: 'r', ladder: [], warning: 'The model suggested a quote that is not in the request.' };
    const html = renderToStaticMarkup(<ItemCard item={unverified} canShow={false} onShow={() => {}} />);
    expect(html).not.toContain('<blockquote');
    expect(html).not.toContain('approved by client');
    expect(html).toContain('not in the request');
    expect(html).not.toContain('Show in request');

    const missing = { id: 'pages', label: 'Pages', status: 'missing', quote: 'website', span: null, reason: 'r', ladder: [] };
    expect(renderToStaticMarkup(<ItemCard item={missing} canShow={false} onShow={() => {}} />)).not.toContain('<blockquote');
  });
});

const t01 = displayItems(T01, t01Items());
const t01Draft = () => createDraft(t01, buildQuestions(t01, WEBSITE_CHECKLIST));
/** Visible text only: tags out, entities back. */
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('BriefEditor', () => {
  const render = (draft, over = {}) =>
    renderToStaticMarkup(
      <BriefEditor requestText={T01} items={t01} rows={draft.rows} onEdit={() => {}} getMarkdown={() => ''} {...over} />,
    );

  it('shows the checklist: quote when confirmed, "To be confirmed" for everything else', () => {
    const items = t01.map((i) => (i.id === 'budget' ? { ...i, status: 'unverified', quote: null, span: null } : i));
    const out = textOf(render(t01Draft(), { items }));
    expect(out).toContain('Confirmed Deliverable "website"');
    expect(out).toContain('Unclear Design direction To be confirmed: client wrote "modern"');
    expect(out).toContain('Missing Pages / page count To be confirmed');
    expect(out).toContain('Unverified Budget To be confirmed: check manually');
    expect(out).toContain('Budget (check manually)');
  });

  it("tags an untouched row client's words, and an edited row added by you with a Reset link", () => {
    const untouched = render(t01Draft());
    expect(untouched).toContain('client&#x27;s words</span>');
    expect(untouched).not.toContain('Reset');
    const edited = render(changeRow(t01Draft(), 'item-deliverable', 'online shop'));
    expect(edited).toContain('added by you</span>');
    expect(edited).not.toContain('client&#x27;s words</span><span class="ml-auto');
    expect(edited).toContain('Reset');
  });

  it('labels an added point and its remove button', () => {
    const html = render(addPoint(t01Draft()));
    expect(html).toContain('Added point</label>');
    expect(html).toContain('aria-label="Remove Added point"');
    expect(html).toContain('aria-label="Remove Deliverable: website"');
  });

  it('says "To be confirmed" when there is no confirmed row', () => {
    const section = (html) => textOf(html.split('Confirmed requirements')[1].split('Unclear wording')[0]);
    expect(section(render(t01Draft()))).not.toContain('To be confirmed');
    expect(section(render(removeRow(t01Draft(), 'item-deliverable')))).toContain('To be confirmed');
  });

  it('keeps whitespace and escapes HTML in the original request', () => {
    const html = render(t01Draft(), { requestText: 'a\n  <script>x</script>' });
    expect(html).toMatch(/<blockquote class="[^"]*whitespace-pre-wrap[^"]*">a\n  &lt;script&gt;x/);
  });
});

describe('QuestionsPanel', () => {
  const render = (draft) => renderToStaticMarkup(<QuestionsPanel draft={draft} onEdit={() => {}} />);

  it('puts 5 ticked questions under "Send first" and the rest unticked under "Also ask"', () => {
    const [first, rest] = render(t01Draft()).split('Also ask');
    expect(first).toContain('Send first');
    expect(first.match(/type="checkbox"/g)).toHaveLength(5);
    expect(first.match(/checked=""/g)).toHaveLength(5);
    expect(rest.match(/type="checkbox"/g)).toHaveLength(4);
    expect(rest).not.toContain('checked=""');
  });

  it('tags only edited questions', () => {
    expect(render(t01Draft())).not.toContain('added by you');
    expect(render(changeQuestion(t01Draft(), 'q2', 'Which pages?'))).toContain('added by you');
  });

  it('says so when every item is confirmed', () => {
    expect(render(createDraft([], []))).toContain('No open questions');
  });
});
