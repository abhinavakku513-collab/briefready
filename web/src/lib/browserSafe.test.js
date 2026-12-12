// The web app shares lib/ with the server (CLAUDE.md conventions). Everything it pulls in from lib/, directly or
// through another lib file, must run in a browser: no node: imports, no process.*, no npm packages.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_SRC = fileURLToPath(new URL('..', import.meta.url));
const LIB = resolve(WEB_SRC, '../../lib');
const SHARED = ['brief.js', 'questions.js', 'vagueTerms.js', 'checklists.js', 'readiness.js'];

// Static imports and re-exports at the start of a line, plus import('...').
const IMPORT_RE = /^(?:import\s+(?:[^'"]*?\sfrom\s+)?|export\s[^'"=]*?\sfrom\s+)['"]([^'"\n]+)['"]|\bimport\(\s*['"]([^'"\n]+)['"]/gm;
const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2]);

const nameOf = (file) => relative(LIB, file).replaceAll('\\', '/');

const webFiles = readdirSync(WEB_SRC, { recursive: true })
  .filter((f) => /\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f))
  .map((f) => join(WEB_SRC, f));

/** lib files reached from the given files, following relative imports. */
function reachableLib(entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    for (const spec of importsOf(file).filter((s) => s.startsWith('.'))) {
      const target = resolve(dirname(file), spec);
      if (nameOf(target).startsWith('..') || seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }
  return [...seen];
}

const checked = [...new Set([...SHARED.map((f) => join(LIB, f)), ...reachableLib(SHARED.map((f) => join(LIB, f))), ...reachableLib(webFiles)])];

describe('lib files used by the web app are browser-safe', () => {
  it('finds the lib files the web app really uses', () => {
    const used = reachableLib(webFiles).map(nameOf);
    expect(used).toEqual(expect.arrayContaining([...SHARED, 'verifier.js', 'normalize.js', 'input.js']));
  });

  it.each(SHARED)('%s imports and exports something', async (file) => {
    const mod = await import(new URL(`../../../lib/${file}`, import.meta.url).href);
    expect(Object.keys(mod).length).toBeGreaterThan(0);
  });

  it.each(checked.map((f) => [nameOf(f), f]))('%s has no Node-only code', (_name, file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).not.toMatch(/node:/);
    expect(src).not.toMatch(/\bprocess\./);
    expect(importsOf(file).filter((s) => !s.startsWith('.'))).toEqual([]);
  });
});
