// Drift eval (task P4 and follow-up): two files with the columns id, type, agreed_request, later_message,
// expected_flag_type, expected_quote. evals/data/drift_pairs_dev.csv is the development set (rules tuned on it),
// evals/data/drift_pairs.csv the held-out set (labels drafted by Claude before running the tool, reviewed by the team). One row per expected flag; a pair with no drift has one row
// with expected_flag_type "none". Uses temporary files here, so the test does not depend on the real files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterAll } from 'vitest';
import {
  loadDriftRows, runDriftPairs, summarizeDrift, renderDriftConsole, driftReport, driftReports, DRIFT_SETS,
} from '../run_eval.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-eval-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const HEADER = 'id,type,agreed_request,later_message,expected_flag_type,expected_quote';
const REQ = 'We need a 5 page website for our bakery with a contact form and online booking. Budget is $2,000. It must be live by March 3.';
const CSV = [
  HEADER,
  `D01,website,"${REQ}","Can we add 3 more pages?",changed_value,3 more pages`,
  `D02,website,"${REQ}","Looks great. Can you also add online payments?",new_request,online payments`,
  // Two expected flags in one pair.
  `D03,website,"${REQ}","Our budget is now $3,000. Also add a blog.",changed_value,"$3,000"`,
  `D03,website,"${REQ}","Our budget is now $3,000. Also add a blog.",new_request,add a blog`,
  `D04,website,"${REQ}","Thanks, when will it be ready?",none,`,
  `D05,website,"${REQ}","Just to confirm: 5 pages, a contact form and online booking.",already_covered,5 pages`,
  // Labelled as no drift on purpose, but the message asks for something new: one false flag.
  `D06,website,"${REQ}","Can you also add a newsletter signup?",none,`,
  // Labelled as a new request the rules do not see: one missed flag.
  `D07,website,"${REQ}","It would be lovely to have it in French too.",new_request,in French too`,
].join('\n');

const write = (name, text) => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, text);
  return f;
};

describe('drift eval', () => {
  it('names the two sets and their files', () => {
    expect(DRIFT_SETS.dev).toMatchObject({ file: expect.stringMatching(/drift_pairs_dev\.csv$/), label: 'development set (rules tuned on it)' });
    expect(DRIFT_SETS.heldout).toMatchObject({ file: expect.stringMatching(/[\\/]drift_pairs\.csv$/), label: 'held-out set, labels drafted by Claude before running the tool, reviewed by the team' });
  });

  it('skips a missing file with a clear message naming the set', async () => {
    expect(loadDriftRows(path.join(dir, 'nope.csv'))).toBeNull();
    const out = await driftReport({ file: path.join(dir, 'nope.csv'), label: 'held-out set, labels drafted by Claude before running the tool, reviewed by the team', name: 'drift_pairs.csv' });
    expect(out.skipped).toBe(true);
    expect(out.text).toMatch(/drift_pairs\.csv not found, so the held-out set, labels drafted by Claude before running the tool, reviewed by the team, was skipped/);
  });

  it('runs both sets when both files are present, each under its own heading', async () => {
    const sets = {
      dev: { file: write('dev.csv', CSV), label: 'development set (rules tuned on it)', name: 'drift_pairs_dev.csv' },
      heldout: { file: write('held.csv', `${HEADER}\n${CSV.split('\n')[1]}`), label: 'held-out set, labels drafted by Claude before running the tool, reviewed by the team', name: 'drift_pairs.csv' },
    };
    const out = await driftReports(sets);
    expect(out.map((r) => r.skipped)).toEqual([false, false]);
    expect(out[0].text).toContain('Scope drift, development set (rules tuned on it): evals/data/drift_pairs_dev.csv');
    expect(out[1].text).toContain('Scope drift, held-out set, labels drafted by Claude before running the tool, reviewed by the team: evals/data/drift_pairs.csv');
    expect(out[1].summary.pairs).toBe(1);
  });

  it('runs the dev set and skips the held-out set when only the dev file exists', async () => {
    const out = await driftReports({
      dev: { file: write('dev2.csv', CSV), label: 'development set (rules tuned on it)', name: 'drift_pairs_dev.csv' },
      heldout: { file: path.join(dir, 'missing.csv'), label: 'held-out set, labels drafted by Claude before running the tool, reviewed by the team', name: 'drift_pairs.csv' },
    });
    expect(out.map((r) => r.skipped)).toEqual([false, true]);
  });

  it('accepts "removed" as an expected flag type and matches it only to a removal', async () => {
    const csv = [
      HEADER,
      `R1,website,"${REQ}","We don't need online booking after all.",removed,don't need online booking`,
      `R2,website,"${REQ}","Can we add 3 more pages?",removed,3 more pages`,
    ].join('\n');
    const s = summarizeDrift(await runDriftPairs(loadDriftRows(write('removed.csv', csv))));
    expect(s.recall).toEqual({ n: 1, of: 2 });
    expect(s.missed.map((m) => m.id)).toEqual(['R2']);
  });

  it('rejects a file with the wrong columns', () => {
    expect(() => loadDriftRows(write('bad.csv', 'id,later_message\nD01,x'))).toThrow(/columns/);
  });

  it('rejects an unknown expected_flag_type', () => {
    expect(() => loadDriftRows(write('bad2.csv', `${HEADER}\nD01,website,"${REQ}","Hi",verdict,x`))).toThrow(/expected_flag_type/);
  });

  it('counts drift found (recall), false flags and quotes not in the later message', async () => {
    const pairs = loadDriftRows(write('pairs.csv', CSV));
    expect(pairs).toHaveLength(7);
    expect(pairs.find((p) => p.id === 'D03').expected).toHaveLength(2);
    const s = summarizeDrift(await runDriftPairs(pairs));
    expect(s.pairs).toBe(7);
    expect(s.recall).toEqual({ n: 4, of: 5 });
    expect(s.missed.map((m) => m.id)).toEqual(['D07']);
    expect(s.falseFlags.map((f) => f.id)).toEqual(['D06']);
    expect(s.falseAlarmPairs).toEqual({ n: 1, of: 3 }); // D04, D05 (already covered only) and D06
    expect(s.covered).toEqual({ n: 1, of: 1 });
    expect(s.quotesNotFound).toEqual([]);
    expect(s.failed).toEqual([]);
  });

  it('prints ids and counts, never request or message text', async () => {
    const out = await driftReport({ file: write('pairs2.csv', CSV), label: 'development set (rules tuned on it)', name: 'drift_pairs_dev.csv' });
    expect(out.skipped).toBe(false);
    expect(out.text).toContain('Drift found (recall)');
    expect(out.text).toContain('False flags');
    expect(out.text).toContain('Flag quotes not in the later message (must be 0)');
    expect(out.text).toContain('D06');
    expect(out.text).not.toContain('payments');
    expect(out.text).not.toContain('bakery');
  });

  it('records a pair with an unknown type as failed and keeps going', async () => {
    const pairs = loadDriftRows(write('pairs3.csv', `${HEADER}\nX1,rocket,"Build a website.","Add a blog.",new_request,a blog\n${CSV.split('\n')[1]}`));
    const s = summarizeDrift(await runDriftPairs(pairs));
    expect(s.failed.map((f) => f.id)).toEqual(['X1']);
    expect(s.pairs).toBe(2);
    expect(renderDriftConsole(s)).toContain('X1');
  });
});
