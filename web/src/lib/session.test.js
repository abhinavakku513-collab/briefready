// Round 3 P5, check 4: the current session survives a page refresh (sessionStorage), and storage that fails or holds
// junk never breaks the app.
import { describe, it, expect } from 'vitest';
import { SESSION_KEY, clearSession, loadSession, saveSession } from './session.js';

/** In-memory stand-in for window.sessionStorage. */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    data,
  };
}

/** Storage that throws on every call, like Safari private mode with a full quota or a blocked-storage policy. */
const brokenStorage = {
  getItem() { throw new DOMException('denied', 'SecurityError'); },
  setItem() { throw new DOMException('full', 'QuotaExceededError'); },
  removeItem() { throw new DOMException('denied', 'SecurityError'); },
};

const RESULT = {
  requestText: 'Build a site with 5 pages.',
  projectType: 'website',
  detection: { detected: 'website', overridden: false, reasons: [] },
  items: [{ id: 'pages', status: 'confirmed', quote: '5 pages' }],
  vagueTerms: [],
  warnings: [],
  meta: { provider: 'fake' },
};
const DRAFT = { rows: [{ key: 'item-pages', label: 'Pages', original: '5 pages', text: 'Five pages' }], questions: [], added: 0 };
const DRIFT = {
  laterMessage: 'Can we add 3 more pages?',
  result: {
    flags: [{ type: 'changed_value', id: 'pages', label: 'Pages', quote: 'Can we add 3 more pages', span: { start: 0, end: 23 },
      agreed: { quote: '5 pages', source: 'request', replyIndex: null } }],
    warnings: [],
    message: null,
  },
};
const STATE = {
  text: 'Build a site with 5 pages.',
  replyText: 'half typed',
  laterText: 'Can we add',
  analysis: { result: RESULT, draft: DRAFT, replies: ['Live by May.'], drift: DRIFT },
};

describe('saveSession / loadSession', () => {
  it('round-trips the request text, brief, edits, merged replies, project type and drift check', () => {
    const s = memoryStorage();
    expect(saveSession(STATE, s)).toBe(true);
    expect(loadSession(s)).toEqual(STATE);
  });

  it('keeps the chosen project type (an override) with the result', () => {
    const s = memoryStorage();
    const chosen = { ...RESULT, projectType: 'restaurant', detection: { detected: 'website', overridden: true, reasons: [] } };
    saveSession({ ...STATE, analysis: { ...STATE.analysis, result: chosen } }, s);
    expect(loadSession(s).analysis.result.projectType).toBe('restaurant');
  });

  it('saves text only, before any analysis', () => {
    const s = memoryStorage();
    saveSession({ text: 'Draft', replyText: '', laterText: '', analysis: null }, s);
    expect(loadSession(s)).toEqual({ text: 'Draft', replyText: '', laterText: '', analysis: null });
  });

  it('returns null when nothing is stored', () => {
    expect(loadSession(memoryStorage())).toBeNull();
  });

  it('clearSession removes it', () => {
    const s = memoryStorage();
    saveSession(STATE, s);
    expect(clearSession(s)).toBe(true);
    expect(loadSession(s)).toBeNull();
    expect(s.data.size).toBe(0);
  });
});

describe('storage that fails', () => {
  it('never throws: save and clear report false, load returns null', () => {
    expect(saveSession(STATE, brokenStorage)).toBe(false);
    expect(loadSession(brokenStorage)).toBeNull();
    expect(clearSession(brokenStorage)).toBe(false);
  });

  it('copes with no storage at all', () => {
    expect(saveSession(STATE, null)).toBe(false);
    expect(loadSession(null)).toBeNull();
    expect(clearSession(null)).toBe(false);
  });

  it('copes when reading window.sessionStorage itself throws (the default storage)', () => {
    const had = 'window' in globalThis;
    const old = globalThis.window;
    globalThis.window = Object.defineProperty({}, 'sessionStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
    try {
      expect(saveSession(STATE)).toBe(false);
      expect(loadSession()).toBeNull();
      expect(clearSession()).toBe(false);
    } finally {
      if (had) globalThis.window = old;
      else delete globalThis.window;
    }
  });
});

describe('stored data that is not usable', () => {
  const stored = (value) => memoryStorage({ [SESSION_KEY]: typeof value === 'string' ? value : JSON.stringify(value) });

  it.each([
    ['broken JSON', '{"v":1,'],
    ['a list', [1, 2]],
    ['another version', { v: 99, text: 'x' }],
    ['a number', 5],
  ])('ignores %s', (_n, value) => {
    expect(loadSession(stored(value))).toBeNull();
  });

  it('keeps the text but drops a result that is not the right shape', () => {
    for (const result of [null, 'x', { ...RESULT, items: 'all' }, { ...RESULT, requestText: 3 }, { ...RESULT, projectType: 'rocket' }]) {
      const out = loadSession(stored({ v: 1, text: 'Keep me', replyText: '', analysis: { result, draft: DRAFT, replies: [] } }));
      expect(out).toEqual({ text: 'Keep me', replyText: '', laterText: '', analysis: null });
    }
  });

  it('drops the analysis when the draft or the replies are not the right shape', () => {
    for (const analysis of [
      { result: RESULT, draft: { rows: 'x', questions: [], added: 0 }, replies: [] },
      { result: RESULT, draft: DRAFT, replies: [1, 2] },
      { result: RESULT, draft: DRAFT, replies: 'Live by May.' },
    ]) {
      expect(loadSession(stored({ v: 1, text: '', replyText: '', analysis })).analysis).toBeNull();
    }
  });

  it('treats a missing or wrong text as empty', () => {
    expect(loadSession(stored({ v: 1, text: 42, replyText: null, analysis: null }))).toEqual({ text: '', replyText: '', laterText: '', analysis: null });
  });

  it('reads a session saved before the drift check existed', () => {
    const old = { v: 1, text: 'x', replyText: '', analysis: { result: RESULT, draft: DRAFT, replies: [] } };
    expect(loadSession(stored(old))).toEqual({ text: 'x', replyText: '', laterText: '', analysis: { result: RESULT, draft: DRAFT, replies: [], drift: null } });
  });

  it('keeps the brief but drops a drift result that is not the right shape', () => {
    for (const drift of [
      'x',
      { laterMessage: 3, result: DRIFT.result },
      { laterMessage: 'x', result: { flags: 'all', warnings: [], message: null } },
      { laterMessage: 'x', result: { flags: [{ type: 'verdict', quote: 'x' }], warnings: [], message: null } },
      { laterMessage: 'x', result: { flags: [], warnings: [1], message: null } },
    ]) {
      const out = loadSession(stored({ v: 1, text: '', replyText: '', analysis: { result: RESULT, draft: DRAFT, replies: [], drift } }));
      expect(out.analysis.result).toEqual(RESULT);
      expect(out.analysis.drift).toBeNull();
    }
  });
});
