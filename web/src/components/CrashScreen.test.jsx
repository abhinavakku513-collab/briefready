// Round 3 P5: a render error never leaves a blank page, and never shows the error text. Start over clears the saved
// session first, so a refresh cannot bring the same broken state back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { click, installMiniDom } from '../testing/miniDom.js';
import { SESSION_KEY } from '../lib/session.js';

const document = installMiniDom();
const { createRoot } = await import('react-dom/client');
const { default: CrashScreen, CRASH_TEXT } = await import('./CrashScreen.jsx');

function Boom() {
  throw new TypeError("Cannot read properties of undefined (reading 'items')");
}

let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  delete window.sessionStorage;
  delete window.location;
  vi.restoreAllMocks();
});

function render(children) {
  const page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page, { onCaughtError() {}, onUncaughtError() {} });
  act(() => root.render(<CrashScreen>{children}</CrashScreen>));
  return page;
}

describe('CrashScreen', () => {
  it('shows its children when nothing goes wrong', () => {
    expect(render(<p>All good</p>).textContent).toBe('All good');
  });

  it('shows a plain message and Start over instead of a blank page, without the error text', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = render(<Boom />);
    expect(page.textContent).toContain(CRASH_TEXT);
    expect(page.textContent).not.toMatch(/TypeError|Cannot read|items/);
    expect(page.button('Start over')).toBeTruthy();
  });

  it('Start over clears the saved session and reloads', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const data = new Map([[SESSION_KEY, '{"v":1}']]);
    window.sessionStorage = { getItem: (k) => data.get(k) ?? null, setItem() {}, removeItem: (k) => data.delete(k) };
    window.location = { reload: vi.fn() };
    const page = render(<Boom />);
    act(() => click(page.button('Start over')));
    expect(data.has(SESSION_KEY)).toBe(false);
    expect(window.location.reload).toHaveBeenCalledOnce();
  });

  it('still reloads when storage cannot be cleared', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.sessionStorage = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    window.location = { reload: vi.fn() };
    const page = render(<Boom />);
    act(() => click(page.button('Start over')));
    expect(window.location.reload).toHaveBeenCalledOnce();
  });
});
