import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import MergeStep, { WhatChanged } from './MergeStep.jsx';

const noop = () => {};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const button = (html, label) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`))?.[0] ?? '';

describe('MergeStep', () => {
  const render = (props) => renderToStaticMarkup(
    <MergeStep reply="" onReplyChange={noop} onMerge={noop} loading={false} replyCount={0} {...props} />,
  );

  it('has a labelled reply box and a Merge reply button', () => {
    const html = render({ reply: 'Thanks' });
    expect(textOf(html)).toContain("Paste the client's reply");
    expect(html).toMatch(/<label[^>]*for="reply-text"/);
    expect(button(html, 'Merge reply')).not.toContain('disabled=""');
  });

  it('disables the button when the box is empty or only spaces', () => {
    expect(button(render({ reply: '' }), 'Merge reply')).toContain('disabled=""');
    expect(button(render({ reply: '   ' }), 'Merge reply')).toContain('disabled=""');
  });

  it('disables the button while a merge is running', () => {
    const html = render({ reply: 'Thanks', loading: true });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Merging the reply/);
  });

  it('shows an error from the server', () => {
    expect(textOf(render({ error: "Paste the client's reply first." }))).toContain("Paste the client's reply first.");
  });
});

describe('WhatChanged', () => {
  const changes = [
    { id: 'pages', label: 'Pages / page count', from: 'missing', to: 'confirmed', quote: 'We need 5 pages', source: 'reply', replyIndex: 0 },
    { id: 'budget', label: 'Budget', from: 'missing', to: 'unclear', quote: 'Budget is maybe 20k', source: 'reply', replyIndex: 0 },
  ];
  const conflicts = [{
    id: 'deadline', label: 'Deadline', new: true,
    original: { quote: 'by March 3', source: 'request', replyIndex: null },
    reply: { quote: 'by April 10', source: 'reply', replyIndex: 0 },
  }];

  it('lists each moved item from -> to with its quote, in plain words', () => {
    const t = textOf(renderToStaticMarkup(<WhatChanged changes={changes} conflicts={[]} message={null} onResolve={noop} />));
    expect(t).toContain('What changed');
    expect(t).toContain('Pages / page count: Missing → Confirmed');
    expect(t).toContain('“We need 5 pages”');
    expect(t).toContain('Budget: Missing → Unclear');
    expect(t).toContain('from reply 1');
  });

  it('shows each conflict with both quotes and the two choices', () => {
    const html = renderToStaticMarkup(<WhatChanged changes={[]} conflicts={conflicts} message={null} onResolve={noop} />);
    const t = textOf(html);
    expect(t).toContain('Deadline');
    expect(t).toContain('“by March 3”');
    expect(t).toContain('“by April 10”');
    expect(button(html, 'Keep original')).toBeTruthy();
    expect(button(html, 'Use reply')).toBeTruthy();
  });

  it('says so when nothing changed', () => {
    const t = textOf(renderToStaticMarkup(
      <WhatChanged changes={[]} conflicts={[]} message="No new answers found in this reply." onResolve={noop} />,
    ));
    expect(t).toContain('No new answers found in this reply.');
  });

  it('shows nothing, not even the heading, when there is nothing to list', () => {
    expect(renderToStaticMarkup(<WhatChanged changes={[]} conflicts={[]} message={null} onResolve={noop} />)).toBe('');
  });

  it('renders client text as text, not HTML', () => {
    const html = renderToStaticMarkup(
      <WhatChanged changes={[{ ...changes[0], quote: '<b>5</b> pages' }]} conflicts={[]} message={null} onResolve={noop} />,
    );
    expect(html).toContain('&lt;b&gt;5&lt;/b&gt; pages');
  });
});

describe('ItemCard after a merge', () => {
  it('says which reply a quote came from, and shows an open conflict', async () => {
    const { default: ItemCard } = await import('./ItemCard.jsx');
    const item = {
      id: 'budget', label: 'Budget', status: 'confirmed', quote: 'Our budget is $2,000', source: 'request', replyIndex: null,
      conflict: { quote: 'our budget is $3,500', replyIndex: 0 }, reason: 'r', ladder: [],
    };
    const t = textOf(renderToStaticMarkup(<ItemCard item={item} provider="fake" canShow={false} onShow={noop} />));
    expect(t).toContain("Client's words");
    expect(t).not.toContain('from reply');
    expect(t).toContain('Conflict: reply 1 says “our budget is $3,500”');
    const fromReply = { ...item, quote: 'We need 5 pages', source: 'reply', replyIndex: 1, conflict: null };
    const t2 = textOf(renderToStaticMarkup(<ItemCard item={fromReply} provider="fake" canShow={false} onShow={noop} />));
    expect(t2).toContain("Client's words, from reply 2");
    expect(t2).not.toContain('Conflict');
  });
});
