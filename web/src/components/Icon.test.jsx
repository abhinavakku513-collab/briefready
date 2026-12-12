import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import BriefEditor from './BriefEditor.jsx';
import Icon, { ICONS } from './Icon.jsx';
import ItemList from './ItemList.jsx';
import StatusBadge from './StatusBadge.jsx';
import { STATUS, STATUS_ORDER } from '../lib/status.js';

const textOf = (html) => html.replace(/<[^>]+>/g, '');

describe('Icon', () => {
  it.each(Object.keys(ICONS))('%s is a decorative inline SVG without text', (name) => {
    const html = renderToStaticMarkup(<Icon name={name} />);
    expect(html).toMatch(/^<svg [^>]*aria-hidden="true"/);
    expect(html).toMatch(/<path d="M[^"]+"/);
    expect(textOf(html)).toBe('');
  });
});

describe('status is an icon plus a word', () => {
  it('has a different icon for every status', () => {
    const names = STATUS_ORDER.map((s) => STATUS[s].icon);
    for (const name of names) expect(ICONS).toHaveProperty(name);
    expect(new Set(names).size).toBe(STATUS_ORDER.length);
  });

  it.each(STATUS_ORDER)('%s badge', (status) => {
    const html = renderToStaticMarkup(<StatusBadge status={status} />);
    expect(html).toContain('<svg');
    expect(textOf(html)).toBe(STATUS[status].word);
  });

  it('filter buttons keep the word and the count next to the icon', () => {
    const html = renderToStaticMarkup(<ItemList items={[]} locatableIds={new Set()} onShow={() => {}} />);
    const buttons = html.match(/<button.*?<\/button>/g);
    expect(buttons.map(textOf)).toEqual(['All (0)', 'Confirmed (0)', 'Unclear (0)', 'Missing (0)', 'Unverified (0)']);
    for (const b of buttons.slice(1)) expect(b).toContain('<svg');
  });
});

describe('icon-only button', () => {
  it('the remove button has an accessible name', () => {
    const rows = [{ key: 'deliverable', label: 'Deliverable', original: 'website', text: 'website' }];
    const html = renderToStaticMarkup(<BriefEditor requestText="" items={[]} rows={rows} onEdit={() => {}} getMarkdown={() => ''} />);
    expect(html).toMatch(/<button type="button" aria-label="Remove Deliverable: website"[^>]*><svg /);
  });
});
