import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import RequestView from './RequestView.jsx';
import ItemCard from './ItemCard.jsx';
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
    const html = renderToStaticMarkup(<ItemCard item={items[0]} canShow onShow={() => {}} />);
    expect(html).toContain('<blockquote');
    expect(html).toContain('“website”');
    expect(html).toContain('model reasoning, not verified');
    expect(html).toContain('Show in request');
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
