import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import DriftStep, { DriftResults, CHECKING_TEXT } from './DriftStep.jsx';

const noop = () => {};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const button = (html, label) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`))?.[0] ?? '';

const FLAGS = [
  { type: 'changed_value', id: 'pages', label: 'Pages / page count', quote: 'Can we add 3 more pages', span: { start: 0, end: 24 },
    agreed: { quote: 'We need a 5 page website', source: 'request', replyIndex: null } },
  { type: 'new_request', id: 'features', label: 'Features', quote: 'Also add online payments', span: { start: 26, end: 50 }, agreed: null },
  { type: 'already_covered', id: 'features', label: 'Features', quote: 'online booking', span: { start: 52, end: 66 },
    agreed: { quote: 'online booking', source: 'reply', replyIndex: 1 } },
];

describe('DriftStep', () => {
  const render = (props) => renderToStaticMarkup(
    <DriftStep message="" onMessageChange={noop} onCheck={noop} loading={false} {...props} />,
  );

  it('is Step 5 with a labelled box and a Check for scope drift button', () => {
    const html = render({ message: 'Add a blog' });
    const t = textOf(html);
    expect(t).toContain('Step 5');
    expect(t).toContain('Later message from the client? Check for new requests');
    expect(html).toMatch(/<label[^>]*for="later-text"/);
    expect(button(html, 'Check for scope drift')).not.toContain('disabled=""');
  });

  it('disables the button when the box is empty or only spaces', () => {
    expect(button(render({ message: '' }), 'Check for scope drift')).toContain('disabled=""');
    expect(button(render({ message: '  \n ' }), 'Check for scope drift')).toContain('disabled=""');
  });

  it('disables the button while a check is running', () => {
    const html = render({ message: 'Add a blog', loading: true });
    expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>.*${CHECKING_TEXT.slice(0, 20)}`));
  });

  it('shows an error with Retry when it can be retried', () => {
    const html = render({ error: 'Could not reach BriefReady.', onRetry: noop });
    expect(textOf(html)).toContain('Could not reach BriefReady.');
    expect(button(html, 'Retry')).toBeTruthy();
  });
});

describe('DriftResults', () => {
  it('groups flags under the three headings, with quotes', () => {
    const html = renderToStaticMarkup(<DriftResults flags={FLAGS} message={null} warnings={[]} />);
    const t = textOf(html);
    expect(t).toContain('New requests not agreed');
    expect(t).toContain('“Also add online payments”');
    expect(t).toContain('Changed from what was agreed');
    expect(t).toContain('Pages / page count');
    expect(t).toMatch(/Agreed: “We need a 5 page website” \(from the request\)/);
    expect(t).toMatch(/Now: “Can we add 3 more pages”/);
    expect(t).toContain('Already in the brief');
    expect(t).toContain('“online booking”');
    expect(t.indexOf('New requests not agreed')).toBeLessThan(t.indexOf('Changed from what was agreed'));
    expect(t.indexOf('Changed from what was agreed')).toBeLessThan(t.indexOf('Already in the brief'));
    expect(button(html, 'Copy drift summary')).toBeTruthy();
  });

  it('shows a removal and a previously excluded item under Changed, with both quotes', () => {
    const flags = [
      { type: 'changed_value', change: 'removed', id: null, label: null, quote: "We don't need online booking", span: { start: 0, end: 28 },
        agreed: { quote: 'with online booking', source: 'request', replyIndex: null } },
      { type: 'changed_value', change: 'was_excluded', id: null, label: null, quote: 'Can you add a blog', span: { start: 30, end: 48 },
        agreed: { quote: 'No blog please', source: 'reply', replyIndex: 0 } },
    ];
    const t = textOf(renderToStaticMarkup(<DriftResults flags={flags} message={null} warnings={[]} />));
    expect(t).toContain('Changed from what was agreed');
    expect(t).toContain('Removed');
    expect(t).toMatch(/Agreed: “with online booking” \(from the request\)/);
    expect(t).toMatch(/Now: “We don't need online booking”/);
    expect(t).toContain('Previously excluded');
    expect(t).toMatch(/Excluded: “No blog please” \(from reply 1\)/);
    expect(t).not.toContain('New requests not agreed');
  });

  it('says plainly when nothing is new, and still lists what is already in the brief', () => {
    const t = textOf(renderToStaticMarkup(
      <DriftResults flags={[FLAGS[2]]} message="Nothing new found. This message stays within the agreed brief." warnings={[]} />,
    ));
    expect(t).toContain('Nothing new found. This message stays within the agreed brief.');
    expect(t).not.toContain('New requests not agreed');
    expect(t).toContain('Already in the brief');
  });

  it('shows warnings', () => {
    const t = textOf(renderToStaticMarkup(<DriftResults flags={[]} message="x" warnings={['Looks like instructions.']} />));
    expect(t).toContain('Looks like instructions.');
  });

  it('renders client text as text, not HTML', () => {
    const html = renderToStaticMarkup(
      <DriftResults flags={[{ ...FLAGS[1], quote: '<b>add</b> payments' }]} message={null} warnings={[]} />,
    );
    expect(html).toContain('&lt;b&gt;add&lt;/b&gt; payments');
  });
});
