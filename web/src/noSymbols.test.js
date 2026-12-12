// No emoji or decorative symbol characters in the web source: icons are SVG (components/Icon.jsx). Emoji look
// different on every system and screen readers read them out. Arrows in text and the dot separator are fine.
// This file names the symbols by code point, because it is scanned too. Tests that need an emoji use \u{...}.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_SRC = fileURLToPath(new URL('.', import.meta.url));

const SYMBOLS = {
  'warning sign': 0x26a0,
  pencil: 0x270e,
  'heavy quote mark': 0x275d,
  'dotted circle': 0x25cc,
  'check mark': 0x2713,
  'multiplication x': 0x2715,
  'black circle': 0x25cf,
  'command key': 0x2318,
  lock: 0x1f512,
};
const FORBIDDEN = new RegExp(`\\p{Extended_Pictographic}|[${Object.values(SYMBOLS).map((c) => `\\u{${c.toString(16)}}`).join('')}]`, 'u');

const findSymbols = (src) =>
  src.split('\n').flatMap((line, i) => (FORBIDDEN.test(line) ? [`line ${i + 1}: ${line.trim()}`] : []));

const files = readdirSync(WEB_SRC, { recursive: true }).filter((f) => /\.(jsx?|css|html|svg|json|md)$/.test(f));

describe('no emoji or decorative symbols in web/src', () => {
  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(30);
    expect(files.map((f) => f.replaceAll('\\', '/'))).toEqual(expect.arrayContaining(['App.jsx', 'index.css', 'components/Icon.jsx']));
  });

  it.each(Object.entries(SYMBOLS))('the scan catches: %s', (_name, code) => {
    expect(findSymbols(`a\nb ${String.fromCodePoint(code)}`)).toHaveLength(1);
  });

  it('the scan allows arrows in text, the dot separator, dashes and curly quotes', () => {
    expect(findSymbols('1 Paste → 2 Review · “quote” – …')).toEqual([]);
  });

  it.each(files)('%s', (file) => {
    expect(findSymbols(readFileSync(join(WEB_SRC, file), 'utf8'))).toEqual([]);
  });
});
