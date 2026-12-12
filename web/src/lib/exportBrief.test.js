import { describe, it, expect, vi, afterEach } from 'vitest';
import { briefFilename, copyText } from './exportBrief.js';

afterEach(() => vi.unstubAllGlobals());

/** Just enough DOM for the execCommand fallback. */
function stubDocument(execCommand) {
  const area = { style: {}, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn(), value: '' };
  const previous = { focus: vi.fn() };
  const doc = { activeElement: previous, body: { appendChild: vi.fn() }, createElement: vi.fn(() => area), execCommand };
  vi.stubGlobal('document', doc);
  return { area, previous, doc };
}

describe('briefFilename', () => {
  it('uses the local date, zero padded', () => {
    expect(briefFilename(new Date(2027, 2, 4, 0, 30))).toBe('brief-2027-03-04.md');
    expect(briefFilename(new Date(2026, 11, 12, 23, 59))).toBe('brief-2026-12-12.md');
  });
});

describe('copyText', () => {
  it('uses the clipboard API when it is available', async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { doc } = stubDocument(vi.fn());
    expect(await copyText('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(doc.execCommand).not.toHaveBeenCalled();
  });
  it('falls back to a hidden textarea in a non-secure context, cleans up and restores focus', async () => {
    vi.stubGlobal('navigator', {});
    const { area, previous, doc } = stubDocument(vi.fn(() => true));
    expect(await copyText('a\nb')).toBe(true);
    expect(area.value).toBe('a\nb');
    expect(area.select).toHaveBeenCalled();
    expect(doc.execCommand).toHaveBeenCalledWith('copy');
    expect(area.remove).toHaveBeenCalled();
    expect(previous.focus).toHaveBeenCalled();
  });
  it('falls back when the clipboard API refuses', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    const { doc } = stubDocument(vi.fn(() => true));
    expect(await copyText('x')).toBe(true);
    expect(doc.execCommand).toHaveBeenCalled();
  });
  it('reports failure when both ways fail', async () => {
    vi.stubGlobal('navigator', {});
    const { area } = stubDocument(vi.fn(() => { throw new Error('no'); }));
    expect(await copyText('x')).toBe(false);
    expect(area.remove).toHaveBeenCalled();
  });
});
