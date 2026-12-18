// Page shell: landmarks, headings, trust copy, warnings and the error state (docs/engineering/SECURITY.md, P7 checks).
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../App.jsx';
import ErrorPanel from './ErrorPanel.jsx';
import Footer from './Footer.jsx';
import Header from './Header.jsx';
import PasteStep, { LOADING_TEXT } from './PasteStep.jsx';
import RequestView from './RequestView.jsx';
import Warnings from './Warnings.jsx';

const textOf = (html) =>
  html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');

const OFFLINE = { ok: true, provider: 'fake', model: 'rule-based', offline: true };
const MODEL = { ok: true, provider: 'anthropic', model: 'test-model', offline: false };
const OFFLINE_BANNER = 'Offline mode: rule-based labelling, no AI model.';

describe('App before any analysis', () => {
  const html = renderToStaticMarkup(<App />);

  it('has one header, main, footer and h1', () => {
    for (const tag of ['header', 'main', 'footer', 'h1']) {
      expect(html.match(new RegExp(`<${tag}[ >]`, 'g')), tag).toHaveLength(1);
    }
  });

  it('gives every button a type, and only one of them is the submit button', () => {
    const buttons = html.match(/<button[^>]*>/g);
    for (const b of buttons) expect(b).toMatch(/type="(button|submit)"/);
    expect(buttons.filter((b) => b.includes('type="submit"'))).toHaveLength(1);
  });

  it('explains the four steps and offers the examples before the textarea', () => {
    const beforeTextarea = textOf(html.split('<textarea')[0]);
    expect(beforeTextarea).toMatch(/How it works: 1 Paste.*→ 2 Review.*→ 3 Edit.*→ 4 Copy/);
    for (const label of ['Vague website', 'Clinic website', 'Injection test']) expect(beforeTextarea).toContain(label);
  });
});

describe('Footer', () => {
  it('has the privacy and over-trust copy and links to the Commercial Terms', () => {
    const html = renderToStaticMarkup(<Footer />);
    expect(textOf(html)).toContain(
      "No account. BriefReady stores nothing after you close the page. In model mode the text is sent to Anthropic's API to be labelled; " +
        'Anthropic handles it under its Commercial Terms (opens in a new tab), not its consumer privacy policy.',
    );
    expect(textOf(html)).toContain('Labels can be wrong. Check Unclear and Unverified points before relying on them.');
    // A new tab, because leaving the page would lose the brief: nothing is stored.
    expect(html).toMatch(/<a [^>]*href="https:\/\/www\.anthropic\.com\/legal\/commercial-terms"[^>]*target="_blank"/);
    expect(html).not.toContain('legal/privacy');
  });

  it('says that voice input uses the browser speech service', () => {
    expect(textOf(renderToStaticMarkup(<Footer />))).toContain(
      "Voice input uses your browser's speech service, which may send audio to its provider. " +
        'BriefReady itself never receives or stores audio.',
    );
  });
});

describe('Header', () => {
  it('shows the offline banner only when the provider is offline', () => {
    expect(textOf(renderToStaticMarkup(<Header health={OFFLINE} />))).toContain(OFFLINE_BANNER);
    expect(textOf(renderToStaticMarkup(<Header health={MODEL} />))).not.toContain('Offline');
    expect(textOf(renderToStaticMarkup(<Header health={null} />))).not.toContain('Offline');
  });
});

describe('PasteStep', () => {
  it('disables the submit button and shows the loading text while loading', () => {
    const html = renderToStaticMarkup(<PasteStep text="Build a site" onTextChange={() => {}} onSubmit={() => {}} loading />);
    expect(LOADING_TEXT).toBe('Reading the request and checking every quote…');
    expect(html).toContain(LOADING_TEXT);
    expect(html).toMatch(/<button type="submit" disabled=""/);
  });
});

describe('ErrorPanel', () => {
  const render = (health) => textOf(renderToStaticMarkup(<ErrorPanel message="It broke." health={health} onRetry={() => {}} />));

  it('offers "Retry" when there is something to retry, and not otherwise (Round 3 P5)', () => {
    expect(render(null)).toContain('It broke.');
    expect(render(null)).toContain('Retry');
    expect(textOf(renderToStaticMarkup(<ErrorPanel message="Paste a client request first." health={null} />))).not.toContain('Retry');
  });

  it('mentions offline mode only when the server is in model mode', () => {
    expect(render(MODEL)).toContain('offline mode');
    expect(render(OFFLINE)).not.toMatch(/offline mode/i);
    expect(render(null)).not.toMatch(/offline mode/i);
  });
});

describe('Warnings', () => {
  it('marks each warning with a word as well as an icon, and renders nothing without warnings', () => {
    const html = renderToStaticMarkup(<Warnings warnings={['Not English.']} />);
    expect(textOf(html)).toContain('Warning: Not English.');
    expect(renderToStaticMarkup(<Warnings warnings={[]} />)).toBe('');
  });
});

describe('RequestView focus', () => {
  it('does not remove the focus outline from highlights', () => {
    const item = { start: 0, end: 3, kind: 'confirmed', itemId: 'a', label: 'A' };
    const seg = { text: 'abc', start: 0, end: 3, marks: [item], item, vague: null };
    expect(renderToStaticMarkup(<RequestView segments={[seg]} flashItemId={null} />)).not.toContain('outline-none');
  });
});
