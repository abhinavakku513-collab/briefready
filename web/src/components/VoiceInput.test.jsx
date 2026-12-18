// Dictation in the paste step, with a mocked SpeechRecognition. No microphone, no network.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { act, useState } from 'react';
import { click, installMiniDom } from '../testing/miniDom.js';
import PasteStep, { MAX_WORDS } from './PasteStep.jsx';

const document = installMiniDom();
const { createRoot } = await import('react-dom/client');

const HINT = 'Check the text before analysing: speech recognition can mishear words.';
const UNSUPPORTED = "Voice input isn't supported in this browser. Try Chrome or Safari.";

let sessions;
class MockRecognition {
  constructor() {
    this.calls = [];
    this.results = [];
    sessions.push(this);
  }
  start() { this.calls.push('start'); }
  stop() { this.calls.push('stop'); }
  abort() { this.calls.push('abort'); }
  /** The browser sends all results so far; resultIndex is the first one that changed. */
  hear(transcript, isFinal) {
    if (this.results.length && !this.results.at(-1).isFinal) this.results.pop();
    this.results.push(Object.assign([{ transcript }], { isFinal }));
    act(() => this.onresult?.({ resultIndex: this.results.length - 1, results: this.results }));
  }
  fail(error) { act(() => { this.onerror?.({ error }); this.onend?.(); }); }
  end() { act(() => this.onend?.()); }
}

let page; // the rendered container
let root;
let setBoxText;
let submitted;

/** Like App: holds the text, and goes to "loading" on submit. */
function Harness({ initial }) {
  const [text, setText] = useState(initial);
  const [loading, setLoading] = useState(false);
  setBoxText = setText;
  return (
    <PasteStep text={text} onTextChange={setText} loading={loading} onSubmit={() => { submitted.push(text); setLoading(true); }} />
  );
}

function open(initial = '') {
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  act(() => root.render(<Harness initial={initial} />));
}
const press = (label) => act(() => click(page.button(label)));
const box = () => {
  const el = page.all('textarea')[0];
  return el.value ?? el.defaultValue; // a real textarea starts with its default value; the mini DOM does not
};
const liveText = () => page.all('p').filter((p) => p.getAttribute('aria-live')).map((p) => p.textContent).join(' ');

beforeEach(() => {
  sessions = [];
  submitted = [];
  window.SpeechRecognition = MockRecognition;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  delete window.SpeechRecognition;
});

describe('VoiceInput', () => {
  it('without SpeechRecognition shows a disabled Dictate button and the message, and the rest still works', () => {
    delete window.SpeechRecognition;
    open('Build a site');
    const button = page.button('Dictate');
    expect(button).toBeDefined();
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(page.all('select')).toHaveLength(0);
    expect(page.textContent).toContain(UNSUPPORTED);
    press('Dictate'); // does nothing: no session, box unchanged
    expect(sessions).toHaveLength(0);
    expect(box()).toBe('Build a site');
    press('Analyse request');
    expect(submitted).toEqual(['Build a site']);
  });

  it('offers Dictate, three languages with en-IN first, and the hint', () => {
    open();
    expect(page.button('Dictate').getAttribute('aria-pressed')).toBe('false');
    expect(page.all('option').map((o) => o.value ?? o.getAttribute('value'))).toEqual(['en-IN', 'en-US', 'en-GB']);
    expect(page.textContent).toContain(HINT);
    expect(page.textContent).not.toContain(UNSUPPORTED);
  });

  // min-h-11 is 44px. It must not depend on the screen size or pointer type.
  it('makes the example chips, Dictate and the language menu at least 44px tall', () => {
    const classes = (el) => el.getAttribute('class').split(/\s+/);
    open();
    for (const label of ['Vague website', 'Clinic website', 'Injection test', 'Dictate']) {
      expect(classes(page.button(label)), label).toContain('min-h-11');
    }
    expect(classes(page.all('select')[0])).toContain('min-h-11');
    act(() => root.unmount());
    delete window.SpeechRecognition;
    open();
    expect(classes(page.button('Dictate')), 'disabled Dictate').toContain('min-h-11');
  });

  it('starts a continuous session with interim results and shows that it is listening', () => {
    open();
    press('Dictate');
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ continuous: true, interimResults: true, lang: 'en-IN', calls: ['start'] });
    expect(page.button('Stop').getAttribute('aria-pressed')).toBe('true');
    expect(liveText()).toContain('Listening');
  });

  it('shows interim words outside the box and appends only the final ones to the typed text', () => {
    open('We need a site');
    press('Dictate');
    sessions[0].hear('with five', false);
    expect(box()).toBe('We need a site');
    expect(page.textContent).toContain('with five');
    sessions[0].hear('with five pages', true);
    expect(box()).toBe('We need a site with five pages');
    sessions[0].hear(' by March', true);
    expect(box()).toBe('We need a site with five pages by March');
  });

  it('keeps text typed while listening, and does not add a final result twice', () => {
    open('One');
    press('Dictate');
    sessions[0].hear('two', true);
    act(() => setBoxText('One two, typed'));
    sessions[0].hear('three', true);
    expect(box()).toBe('One two, typed three');
    act(() => sessions[0].onresult({ resultIndex: 0, results: sessions[0].results }));
    expect(box()).toBe('One two, typed three');
  });

  it('Stop ends the session but still takes the last final words', () => {
    open();
    press('Dictate');
    sessions[0].hear('last wor', false);
    press('Stop');
    expect(sessions[0].calls).toEqual(['start', 'stop']);
    expect(page.button('Dictate').getAttribute('aria-pressed')).toBe('false');
    sessions[0].hear('last words', true);
    sessions[0].end();
    expect(box()).toBe('last words');
  });

  it('clicking Analyse stops listening, and late words do not change the submitted text', () => {
    open('Build a site');
    press('Dictate');
    press('Analyse request');
    expect(submitted).toEqual(['Build a site']);
    expect(sessions[0].calls).toEqual(['start', 'abort']);
    expect(liveText()).not.toContain('Listening');
    sessions[0].hear('too late', true);
    expect(box()).toBe('Build a site');
  });

  it('Analyse right after Stop also drops words that arrive late', () => {
    open('Build a site');
    press('Dictate');
    press('Stop');
    press('Analyse request');
    sessions[0].hear('too late', true);
    expect(box()).toBe('Build a site');
  });

  it('stops when the word limit is passed and says so', () => {
    open(Array(MAX_WORDS).fill('word').join(' '));
    press('Dictate');
    expect(sessions[0].calls).toEqual(['start']);
    sessions[0].hear('extra', true);
    expect(sessions[0].calls).toEqual(['start', 'abort']);
    expect(liveText()).toContain('word limit');
    expect(page.button('Dictate').hasAttribute('disabled')).toBe(true);
  });

  it('stops when it leaves the page', () => {
    open();
    press('Dictate');
    act(() => root.unmount());
    root = null;
    expect(sessions[0].calls).toEqual(['start', 'abort']);
  });

  it('shows errors in the live region, and clears them on the next try', () => {
    open();
    press('Dictate');
    sessions[0].fail('not-allowed');
    expect(liveText()).toContain('Microphone is blocked.');
    press('Dictate');
    expect(sessions).toHaveLength(2);
    expect(liveText()).not.toContain('Microphone is blocked.');
  });

  it('shows a message when the browser refuses to start', () => {
    window.SpeechRecognition = class extends MockRecognition {
      start() { throw new Error('InvalidStateError'); }
    };
    open();
    press('Dictate');
    expect(page.button('Dictate')).toBeDefined();
    expect(liveText()).not.toBe('');
    expect(liveText()).not.toContain('InvalidStateError');
  });
});
