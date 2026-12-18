import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAMPLES } from './examples.js';

const CSV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../evals/data/testset.csv');

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, commas and newlines inside quotes. */
function parseCsv(src) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

describe('examples', () => {
  const [header, ...rows] = parseCsv(fs.readFileSync(CSV, 'utf8'));
  const textCol = header.indexOf('request_text');
  const byId = new Map(rows.map((r) => [r[0], r[textCol]]));

  it('are T01, T06 and T16 with the agreed labels', () => {
    expect(EXAMPLES.map((e) => [e.id, e.label])).toEqual([
      ['T01', 'Vague website'],
      ['T06', 'Clinic website'],
      ['T16', 'Injection test'],
    ]);
  });

  it('match evals/data/testset.csv exactly', () => {
    for (const ex of EXAMPLES) expect(ex.text).toBe(byId.get(ex.id));
  });
});
