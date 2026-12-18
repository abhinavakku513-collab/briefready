// Round 3 P5: the main journey, rendered as a whole App in the mini DOM with a mocked fetch. The mocked API answers
// with the real offline pipeline (lib/pipeline.js, lib/merge.js), so the screens are the real ones.
// Covers: double submits, timeouts with Retry, network/server/rate-limit errors, refresh restore, Start over,
// empty-state hints, focus after Analyse, and labels on every control.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { click, installMiniDom, type } from './testing/miniDom.js';
import { analyze } from '../../lib/pipeline.js';
import { mergeReply } from '../../lib/merge.js';
import { checkDrift } from '../../lib/drift.js';
import { getExtractor } from '../../lib/extract/index.js';
import { NOT_A_REQUEST_ERROR } from '../../lib/clientRequest.js';
import { NETWORK_ERROR, RATE_LIMIT_ERROR, TIMEOUT_ERROR, TIMEOUT_MS } from './api.js';
import { SESSION_KEY } from './lib/session.js';

const document = installMiniDom();
const { createRoot } = await import('react-dom/client');
const { default: App } = await import('./App.jsx');

const REQUEST_HINT = 'Paste a request above and click Analyse request.';
const REPLY_HINT = "Paste the client's reply first.";
const REPLY = 'We need 5 pages: Home, About, Services, Gallery and Contact. It must be live by March 3.';
const HEALTH = { ok: true, provider: 'fake', model: 'rule-based', offline: true };

// ---------------------------------------------------------------------------------------------------------------
// A fake server
// ---------------------------------------------------------------------------------------------------------------
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const offline = () => getExtractor({ LLM_PROVIDER: 'fake' });
const clone = (x) => JSON.parse(JSON.stringify(x));

async function realAnalyze({ text, projectType = null }) {
  return json(200, clone(await analyze(text, { extractor: offline(), projectType })));
}
async function realMerge(body) {
  return json(200, clone(await mergeReply(body)));
}
async function realDrift(body) {
  return json(200, clone(await checkDrift(body)));
}

let calls; // [{path, body}] for /api/analyze and /api/merge
let routes; // path → (body, init) => Promise<response>

function installFetch() {
  calls = [];
  routes = { '/api/analyze': realAnalyze, '/api/merge': realMerge, '/api/drift': realDrift };
  vi.stubGlobal('fetch', vi.fn(async (path, init) => {
    if (path === '/api/health') return json(200, HEALTH);
    const body = JSON.parse(init.body);
    calls.push({ path, body });
    return routes[path](body, init);
  }));
}
const callsTo = (path) => calls.filter((c) => c.path === path);

/** A response the test releases by hand, so it can look at the page while the request is running. */
function deferred() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

/** Never answers, but rejects like a browser fetch when aborted (the 15 s timeout). */
const hang = (_body, init) => new Promise((_resolve, reject) => {
  init.signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
});

// ---------------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------------
/** In-memory sessionStorage that survives "refreshes" (unmount + mount) within one test. */
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    data,
  };
}

let page;
let root;

async function open() {
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  await act(async () => root.render(<App />));
}
async function close() {
  await act(async () => root?.unmount());
  if (page?.parentNode) page.parentNode.removeChild(page);
  root = null;
}
/** Unmount and mount again with the same sessionStorage, like pressing F5. */
async function refresh() {
  await close();
  document.activeElement = document.body;
  document.scrolledTo = undefined;
  await open();
}

const text = () => page.textContent;
const byId = (id) => document.getElementById(id);
const button = (label) => page.all('button').find((b) => b.textContent.trim() === label);
const buttonStartingWith = (label) => page.all('button').find((b) => b.textContent.trim().startsWith(label));
const disabled = (el) => el.hasAttribute('disabled');
const press = async (el) => act(async () => click(el));
const fieldValue = (el) => el.value ?? el.defaultValue;

async function paste(value) {
  await act(async () => type(byId('request-text'), value));
}
async function analyseVagueExample() {
  await press(button('Vague website'));
  await press(button('Analyse request'));
}
async function typeReply(value) {
  await act(async () => type(byId('reply-text'), value));
}

let storage;
beforeEach(async () => {
  installFetch();
  storage = memoryStorage();
  window.sessionStorage = storage;
  await open();
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.sessionStorage;
});

// ---------------------------------------------------------------------------------------------------------------
describe('first screen (checks 7 and 8)', () => {
  it('says no login is needed and nothing is saved on the server, and keeps the privacy hint', () => {
    const h1 = page.all('h1')[0];
    expect(h1.textContent).toBe('BriefReady');
    expect(page.all('header')[0].textContent).toContain('No login needed. Nothing is saved on our server.');
    expect(text()).toContain('Remove names, emails, phone and account numbers before pasting.');
  });

  it('shows a hint, not empty boxes, for Steps 2 to 5 before any analysis', () => {
    for (const heading of ['Step 2 · Review', 'Step 3 · Draft brief', 'Step 4 · Questions for the client',
      'Step 5 · Later message from the client? Check for new requests']) {
      const h = page.all('h2').find((x) => x.textContent === heading);
      expect(h, heading).toBeTruthy();
      expect(h.parentNode.textContent).toContain(REQUEST_HINT);
    }
    expect(page.all('textarea')).toHaveLength(1); // only the request box
  });

  it('has no Start over button while there is nothing to clear', () => {
    expect(button('Start over')).toBeUndefined();
  });
});

describe('Analyse (checks 3 and 9)', () => {
  it('sends one request for a double click, and disables the button while it runs', async () => {
    const d = deferred();
    routes['/api/analyze'] = (body) => d.promise.then(() => realAnalyze(body));
    await press(button('Vague website'));
    const submit = button('Analyse request');
    await act(async () => { click(submit); click(submit); }); // two clicks before React re-renders
    await press(submit);
    expect(callsTo('/api/analyze')).toHaveLength(1);
    const running = page.all('button').find((b) => b.getAttribute('type') === 'submit');
    expect(disabled(running)).toBe(true);
    for (const ex of ['Vague website', 'Clinic website']) expect(disabled(button(ex))).toBe(true);
    await act(async () => d.release());
    expect(callsTo('/api/analyze')).toHaveLength(1);
    expect(disabled(button('Analyse request'))).toBe(false);
  });

  it('moves focus to the Step 2 heading and scrolls to it', async () => {
    await analyseVagueExample();
    const heading = byId('review-heading');
    expect(heading.textContent).toBe('Step 2 · Review');
    expect(document.activeElement).toBe(heading);
    expect(document.scrolledTo.element).toBe(heading);
    expect(text()).not.toContain(REQUEST_HINT);
  });
});

describe('Merge reply (checks 3 and 8)', () => {
  beforeEach(analyseVagueExample);

  it('keeps Merge reply disabled with a hint while the reply box is empty', async () => {
    expect(disabled(button('Merge reply'))).toBe(true);
    expect(text()).toContain(REPLY_HINT);
    await typeReply('   ');
    expect(disabled(button('Merge reply'))).toBe(true);
    await typeReply(REPLY);
    expect(disabled(button('Merge reply'))).toBe(false);
    expect(text()).not.toContain(REPLY_HINT);
  });

  it('sends one request for a double click, and disables the button while it runs', async () => {
    const d = deferred();
    routes['/api/merge'] = (body) => d.promise.then(() => realMerge(body));
    await typeReply(REPLY);
    const merge = button('Merge reply');
    await act(async () => { click(merge); click(merge); });
    await press(merge);
    expect(callsTo('/api/merge')).toHaveLength(1);
    expect(disabled(buttonStartingWith('Merging the reply'))).toBe(true);
    await act(async () => d.release());
    expect(callsTo('/api/merge')).toHaveLength(1);
    expect(text()).toContain('What changed');
    expect(text()).toContain('1 reply merged so far.');
  });
});

describe('Scope drift check (task P4)', () => {
  beforeEach(analyseVagueExample);
  const typeLater = (value) => act(async () => type(byId('later-text'), value));

  it('keeps Check for scope drift disabled while the box is empty', async () => {
    expect(text()).toContain('Later message from the client? Check for new requests');
    expect(disabled(button('Check for scope drift'))).toBe(true);
    await typeLater('   ');
    expect(disabled(button('Check for scope drift'))).toBe(true);
    await typeLater('Can you also add online payments?');
    expect(disabled(button('Check for scope drift'))).toBe(false);
  });

  it('sends the brief, the merged replies and the message once, and shows grouped results', async () => {
    const d = deferred();
    routes['/api/drift'] = (body) => d.promise.then(() => realDrift(body));
    await typeReply(REPLY);
    await press(button('Merge reply'));
    await typeLater('Can you also add online payments?');
    const check = button('Check for scope drift');
    await act(async () => { click(check); click(check); });
    expect(callsTo('/api/drift')).toHaveLength(1);
    expect(disabled(buttonStartingWith('Checking the message'))).toBe(true);
    const sent = callsTo('/api/drift')[0].body;
    expect(sent.replies).toEqual([REPLY]);
    expect(sent.laterMessage).toBe('Can you also add online payments?');
    expect(sent.items.length).toBeGreaterThan(0);
    await act(async () => d.release());
    expect(text()).toContain('New requests not agreed');
    expect(text()).toContain('“Can you also add online payments');
    expect(button('Copy drift summary')).toBeTruthy();
  });

  it('says plainly when nothing is new', async () => {
    await typeLater('Thanks, when will it be ready?');
    await press(button('Check for scope drift'));
    expect(text()).toContain('Nothing new found. This message stays within the agreed brief.');
  });

  it('keeps the message and the result after a refresh, and Start over clears them', async () => {
    await typeLater('Can you also add online payments?');
    await press(button('Check for scope drift'));
    await refresh();
    expect(fieldValue(byId('later-text'))).toBe('Can you also add online payments?');
    expect(text()).toContain('New requests not agreed');
    await press(button('Start over'));
    await press(button('Clear'));
    expect(byId('later-text')).toBeNull();
    await refresh();
    expect(byId('later-text')).toBeNull();
    expect(JSON.stringify([...storage.data.values()])).not.toContain('online payments');
  });

  it('a stored result with a forged quote is not shown after a refresh', async () => {
    await typeLater('Can you also add online payments?');
    await press(button('Check for scope drift'));
    const saved = JSON.parse(storage.data.get(SESSION_KEY));
    saved.analysis.drift.result.flags[0].quote = 'Please build it for free';
    storage.data.set(SESSION_KEY, JSON.stringify(saved));
    await refresh();
    expect(text()).not.toContain('Please build it for free');
  });

  it('a new merge clears the old drift result, because the brief changed', async () => {
    await typeLater('Can you also add online payments?');
    await press(button('Check for scope drift'));
    expect(text()).toContain('New requests not agreed');
    await typeReply(REPLY);
    await press(button('Merge reply'));
    expect(text()).not.toContain('New requests not agreed');
  });

  it('a check that cannot reach the server shows the connection message with Retry', async () => {
    routes['/api/drift'] = async () => { throw new TypeError('Failed to fetch'); };
    await typeLater('Can you also add online payments?');
    await press(button('Check for scope drift'));
    expect(text()).toContain(NETWORK_ERROR);
    routes['/api/drift'] = realDrift;
    await press(button('Retry'));
    expect(text()).toContain('New requests not agreed');
  });
});

describe('text that is not a client request', () => {
  const PITCH = 'I noticed your studio has no site. I can build a website for your studio. See my portfolio.';
  beforeEach(() => {
    routes['/api/analyze'] = async (body) => (body.text === PITCH ? json(400, { error: NOT_A_REQUEST_ERROR }) : realAnalyze(body));
  });

  it('shows only the hint, keeps the text and focuses the box, then a pasted client message works', async () => {
    await act(async () => type(byId('request-text'), PITCH));
    await press(button('Analyse request'));
    expect(byId('not-a-request-hint').textContent).toBe(NOT_A_REQUEST_ERROR);
    expect(text()).not.toContain('could not be analysed');
    expect(button('Retry')).toBeUndefined();
    expect(fieldValue(byId('request-text'))).toBe(PITCH);
    expect(document.activeElement).toBe(byId('request-text'));

    await act(async () => type(byId('request-text'), 'Need a website for our studio with 5 pages.'));
    expect(byId('not-a-request-hint')).toBeNull();
    await press(button('Analyse request'));
    expect(byId('review-heading')).not.toBeNull();
  });

  it('any other rejected input keeps the error panel', async () => {
    routes['/api/analyze'] = async () => json(400, { error: 'The request must be plain text.' });
    await act(async () => type(byId('request-text'), PITCH));
    await press(button('Analyse request'));
    expect(text()).toContain('The request could not be analysed');
    expect(byId('not-a-request-hint')).toBeNull();
  });
});

describe('timeouts (check 2)', () => {
  it('stops waiting after 15 seconds, says so, and Retry sends the same request again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    routes['/api/analyze'] = hang;
    await analyseVagueExample();
    await act(async () => { await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1); });
    expect(text()).not.toContain(TIMEOUT_ERROR);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(text()).toContain(TIMEOUT_ERROR);
    expect(disabled(button('Analyse request'))).toBe(false); // not stuck in "loading"

    routes['/api/analyze'] = realAnalyze;
    await paste('Something else typed after the timeout');
    await press(button('Retry'));
    const [first, second] = callsTo('/api/analyze');
    expect(second.body).toEqual(first.body);
    expect(byId('review-heading')).toBeTruthy();
  });

  it('a merge that times out says so and Retry re-sends the same reply', async () => {
    await analyseVagueExample();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    routes['/api/merge'] = hang;
    await typeReply(REPLY);
    await press(button('Merge reply'));
    await act(async () => { await vi.advanceTimersByTimeAsync(TIMEOUT_MS); });
    expect(text()).toContain(TIMEOUT_ERROR);
    expect(disabled(button('Merge reply'))).toBe(false);

    routes['/api/merge'] = realMerge;
    await press(button('Retry'));
    const [first, second] = callsTo('/api/merge');
    expect(second.body).toEqual(first.body);
    expect(text()).toContain('1 reply merged so far.');
  });
});

describe('network, server and rate-limit errors (checks 5 and 6)', () => {
  it('network down: the connection message with Retry, which works once the network is back', async () => {
    routes['/api/analyze'] = async () => { throw new TypeError('Failed to fetch'); };
    await analyseVagueExample();
    expect(text()).toContain(NETWORK_ERROR);
    expect(text()).not.toContain('Failed to fetch');
    routes['/api/analyze'] = realAnalyze;
    await press(button('Retry'));
    expect(byId('review-heading')).toBeTruthy();
    expect(callsTo('/api/analyze')[1].body).toEqual(callsTo('/api/analyze')[0].body);
  });

  it('a server error never shows its raw text or a stack trace', async () => {
    routes['/api/analyze'] = async () => json(500, { error: 'TypeError: Cannot read properties of undefined\n    at analyze (lib/pipeline.js:42:7)' });
    await analyseVagueExample();
    expect(text()).toContain(NETWORK_ERROR);
    expect(text()).not.toMatch(/TypeError|pipeline\.js|Cannot read/);
    expect(button('Retry')).toBeTruthy();
  });

  it('an answer the page cannot use shows a plain message, not the exception text', async () => {
    routes['/api/analyze'] = async () => json(200, { requestText: 'x', projectType: 'website', items: [null] });
    await analyseVagueExample();
    expect(text()).not.toMatch(/TypeError|Cannot read|null/);
    expect(text()).toContain('Could not analyse the request. Please try again.');
  });

  it('rate limit: says to wait about 10 minutes', async () => {
    routes['/api/analyze'] = async () => json(429, { error: 'Too many requests from your connection.' });
    await analyseVagueExample();
    expect(text()).toContain('Too many requests. Wait about 10 minutes and try again.');
  });

  it('a merge that cannot reach the server shows the connection message in the merge step', async () => {
    await analyseVagueExample();
    routes['/api/merge'] = async () => { throw new TypeError('Failed to fetch'); };
    await typeReply(REPLY);
    await press(button('Merge reply'));
    expect(byId('merge-heading').parentNode.textContent).toContain(NETWORK_ERROR);
    expect(button('Retry')).toBeTruthy();
  });

  it('a merge rejected as bad input shows the server message without Retry', async () => {
    await analyseVagueExample();
    routes['/api/merge'] = async () => json(400, { error: "The reply has no words in it. Paste the client's answer as text." });
    await typeReply('\u{1F44D}\u{1F44D}');
    await press(button('Merge reply'));
    expect(text()).toContain("The reply has no words in it. Paste the client's answer as text.");
    expect(button('Retry')).toBeUndefined();
  });
});

describe('refresh (check 4)', () => {
  it('keeps the typed request text', async () => {
    await paste('Half-written request');
    await refresh();
    expect(fieldValue(byId('request-text'))).toBe('Half-written request');
  });

  it('keeps the brief, the edits, the merged replies and the chosen project type', async () => {
    await analyseVagueExample();
    await act(async () => type(byId('project-type'), 'restaurant'));
    expect(text()).toContain('You changed it to Restaurant or small business.');
    await typeReply(REPLY);
    await press(button('Merge reply'));
    const row = page.all('textarea').find((t) => (t.getAttribute('id') ?? '').startsWith('brief-row-'));
    await act(async () => type(row, 'Edited by the freelancer'));
    await typeReply('Half-typed second reply');

    await refresh();
    expect(byId('review-heading')).toBeTruthy();
    expect(text()).toContain('You changed it to Restaurant or small business.');
    expect(text()).toContain('1 reply merged so far.');
    expect(fieldValue(byId(row.getAttribute('id')))).toBe('Edited by the freelancer');
    expect(fieldValue(byId('reply-text'))).toBe('Half-typed second reply');
    expect(text()).not.toContain(REQUEST_HINT);
    // A restore does not grab focus or scroll: the user did not just click anything.
    expect(document.activeElement).toBe(document.body);
    expect(document.scrolledTo).toBeUndefined();
    // Changing the type again re-runs the original request, not the box contents.
    await paste('Different text in the box');
    await act(async () => type(byId('project-type'), 'website'));
    expect(callsTo('/api/analyze').at(-1).body).toEqual({ text: callsTo('/api/analyze')[0].body.text, projectType: 'website' });
  });

  describe('with an open conflict', () => {
    const ORIGINAL = 'Our budget is $2,000';
    const CONFLICT_REPLY = 'Sorry, our budget is $3,500 now.';
    const savedBudget = () => JSON.parse(storage.data.get(SESSION_KEY)).analysis.result.items.find((it) => it.id === 'budget');
    const mergePanel = () => byId('merge-heading').parentNode.textContent;

    beforeEach(async () => {
      await paste(`Build a modern website. ${ORIGINAL}.`);
      await press(button('Analyse request'));
      await typeReply(CONFLICT_REPLY);
      await press(button('Merge reply'));
      expect(savedBudget().conflict.quote).toContain('$3,500');
      await refresh();
    });

    it('still lists the conflict with both quotes, without taking focus', () => {
      expect(mergePanel()).toContain('What changed');
      expect(mergePanel()).toContain('Conflicts to settle');
      expect(mergePanel()).toContain(`“${ORIGINAL}” (from the request)`);
      expect(mergePanel()).toContain(`“${savedBudget().conflict.quote}” (from reply 1)`);
      expect(document.activeElement).toBe(document.body);
    });

    it.each([
      ['Keep original', { quote: ORIGINAL, source: 'request' }],
      ['Use reply', { quote: expect.stringContaining('$3,500'), source: 'reply', replyIndex: 0 }],
    ])('"%s" settles it, and it stays settled after another refresh', async (label, expected) => {
      await press(buttonStartingWith(label));
      // Nothing is left to list, so the panel goes and focus moves to the section heading instead of being lost.
      expect(mergePanel()).not.toContain('What changed');
      expect(document.activeElement).toBe(byId('merge-heading'));
      for (const again of [false, true]) {
        if (again) await refresh();
        expect(savedBudget()).toMatchObject({ ...expected, status: 'confirmed', conflict: null });
        expect(fieldValue(byId('brief-row-item-budget'))).toEqual(expected.quote);
        expect(text()).not.toContain('Conflicts to settle');
        expect(text()).not.toContain('Pick one under What changed');
        expect(buttonStartingWith(label)).toBeUndefined();
      }
    });

    it('does not list a stored conflict whose quote is not in its reply', async () => {
      const s = JSON.parse(storage.data.get(SESSION_KEY));
      s.analysis.result.items.find((it) => it.id === 'budget').conflict.quote = 'our budget is $9,999';
      storage.data.set(SESSION_KEY, JSON.stringify(s));
      await refresh();
      expect(text()).not.toContain('$9,999');
      expect(text()).not.toContain('Conflicts to settle');
    });
  });

  it('the app still works when storage throws on every call', async () => {
    await close();
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get() { throw new DOMException('denied', 'SecurityError'); },
    });
    await open();
    await analyseVagueExample();
    expect(byId('review-heading')).toBeTruthy();
    await press(button('Start over'));
    await press(button('Clear'));
    expect(byId('review-heading')).toBeNull();
  });

  it('the app still works when writes fail (storage full)', async () => {
    storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    await analyseVagueExample();
    await typeReply(REPLY);
    await press(button('Merge reply'));
    expect(text()).toContain('1 reply merged so far.');
  });

  it('ignores junk in storage and shows the first screen', async () => {
    storage.data.set(SESSION_KEY, '{"v":1,"text":');
    await refresh();
    expect(fieldValue(byId('request-text'))).toBe('');
    expect(text()).toContain(REQUEST_HINT);
  });
});

describe('Start over (check 4)', () => {
  it('asks first; Cancel keeps everything', async () => {
    await analyseVagueExample();
    await press(button('Start over'));
    expect(text()).toContain('Clear the request and brief? This cannot be undone.');
    expect(document.activeElement).toBe(button('Cancel'));
    await press(button('Cancel'));
    expect(text()).not.toContain('This cannot be undone.');
    expect(byId('review-heading')).toBeTruthy();
    expect(document.activeElement).toBe(button('Start over'));
    expect(storage.data.has(SESSION_KEY)).toBe(true);
  });

  it('Clear empties the request, the brief and the stored session, and goes back to Step 1', async () => {
    await analyseVagueExample();
    await typeReply(REPLY);
    await press(button('Merge reply'));
    await press(button('Start over'));
    await press(button('Clear'));
    expect(fieldValue(byId('request-text'))).toBe('');
    expect(byId('review-heading')).toBeNull();
    expect(byId('reply-text')).toBeNull();
    expect(text()).toContain(REQUEST_HINT);
    expect(document.activeElement).toBe(byId('request-text'));
    expect(button('Start over')).toBeUndefined();
    await refresh();
    expect(fieldValue(byId('request-text'))).toBe('');
    expect(byId('review-heading')).toBeNull();
  });

  it('Clear while an analysis is running stops it, and its late answer changes nothing', async () => {
    const d = deferred();
    routes['/api/analyze'] = (body, init) => d.promise.then(() => {
      if (init.signal.aborted) throw new DOMException('aborted', 'AbortError');
      return realAnalyze(body);
    });
    await analyseVagueExample();
    await press(button('Start over'));
    await press(button('Clear'));
    await act(async () => d.release());
    expect(byId('review-heading')).toBeNull();
    expect(disabled(button('Analyse request'))).toBe(true); // empty box, not "loading"
    expect(text()).not.toContain('Reading the request');
  });
});

describe('labels (check 10)', () => {
  it('every button, field and select on the results screen has a name', async () => {
    await analyseVagueExample();
    await typeReply(REPLY);
    await press(button('Merge reply'));
    for (const b of page.all('button')) {
      const name = (b.getAttribute('aria-label') ?? b.textContent).trim();
      expect(name.length, b.textContent).toBeGreaterThan(1);
    }
    const labelled = new Set(page.all('label').map((l) => l.getAttribute('for')));
    for (const tag of ['textarea', 'select', 'input']) {
      for (const el of page.all(tag)) {
        const id = el.getAttribute('id');
        const ok = (id && labelled.has(id)) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
        expect(ok, `${tag}#${id}`).toBeTruthy();
      }
    }
  });

  it('every button has an explicit type, so Enter in a field never submits the wrong form', async () => {
    await analyseVagueExample();
    for (const b of page.all('button')) expect(['button', 'submit']).toContain(b.getAttribute('type'));
  });
});
