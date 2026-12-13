import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadRows, pickExtractor, renderConsole, renderMarkdown, runRows, saveLatest } from '../run_eval.js';
import { summarize } from '../metrics.js';
import { ProviderError } from '../../lib/extract/errors.js';

const rows = loadRows();
const report = (runs, provider = 'fake') =>
  ({ startedAt: '2026-01-01T00:00:00.000Z', provider, model: 'test-model', summary: summarize(runs), runs });

describe('pickExtractor', () => {
  it('refuses anthropic without a key instead of running offline under the model name', () => {
    expect(() => pickExtractor('anthropic', {})).toThrow(/ANTHROPIC_API_KEY is not set/);
  });
  it('refuses an unknown provider', () => {
    expect(() => pickExtractor('other', {})).toThrow(/Unknown provider/);
  });
  it('lets the flag win over LLM_PROVIDER', () => {
    expect(pickExtractor('fake', { LLM_PROVIDER: 'anthropic' }).name).toBe('fake');
  });
});

describe('offline run over the test set', () => {
  it('has every quote grounded, none invented, and no request text in the printed output', async () => {
    const r = report(await runRows(rows, () => pickExtractor('fake', {})));
    expect(r.summary).toMatchObject({ requests: rows.length, scored: rows.length, ungrounded: [], invented: [] });
    const out = renderConsole(r) + renderMarkdown(r);
    for (const row of rows) expect(out).not.toContain(row.text.slice(0, 25));
  });
});

describe('project type in the report', () => {
  const t22 = rows.filter((r) => r.id === 'T22');
  const LINE = 'Project type detected correctly: 0 of 1';
  const WRONG_JOB = /right status, wrong job/;

  it('has its own line, lists the mismatch and keeps the absent items as disagreements', async () => {
    const r = report(await runRows(t22, () => pickExtractor('fake', {})));
    for (const out of [renderConsole(r), renderMarkdown(r)]) {
      expect(out).toContain(LINE);
      expect(out).toMatch(WRONG_JOB);
    }
    expect(r.summary.projectType.mismatches).toEqual([{ id: 'T22', expected: 'generic', got: 'website' }]);
    expect(r.summary.disagreements.filter((d) => d.got === 'absent').map((d) => d.item)).toEqual(['scope', 'inputs']);
  });
  it('drops the wrong-job note when the deliverable no longer rests on that quote', async () => {
    const runs = await runRows(t22, () => pickExtractor('fake', {}));
    runs[0].result.items.find((it) => it.id === 'deliverable').quote = 'online CRM';
    expect(renderConsole(report(runs)) + renderMarkdown(report(runs))).not.toMatch(WRONG_JOB);
  });
});

describe('a request that fails', () => {
  it('is recorded, the run goes on, and the report says so', async () => {
    let calls = 0;
    const flaky = () => {
      const ok = pickExtractor('fake', {});
      calls += 1;
      return calls === 1 ? { ...ok, extract: async () => { throw new ProviderError('The model service timed out.'); } } : ok;
    };
    const runs = await runRows(rows.slice(0, 2), flaky);
    const md = renderMarkdown(report(runs));
    expect(runs.map((r) => Boolean(r.error))).toEqual([true, false]);
    expect(md).toContain(`1/2 (failed: ${rows[0].id})`);
    expect(md).toContain('timed out');
  });
});

describe('saveLatest', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefready-eval-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
  const fullRun = () => runRows(rows, () => pickExtractor('fake', {}));

  it('writes one file per provider, so a full run never overwrites the other provider', async () => {
    const runs = await fullRun();
    expect(saveLatest(report(runs, 'anthropic'), rows.length, dir)).toEqual({ file: path.join(dir, 'LATEST_RESULTS_anthropic.md') });
    const before = read('LATEST_RESULTS_anthropic.md');
    saveLatest(report(runs, 'fake'), rows.length, dir);
    expect(fs.readdirSync(dir).sort()).toEqual(['LATEST_RESULTS_anthropic.md', 'LATEST_RESULTS_fake.md']);
    expect(read('LATEST_RESULTS_anthropic.md')).toBe(before);
    expect(before).toContain('**Provider:** anthropic');
    expect(read('LATEST_RESULTS_fake.md')).toContain('**Provider:** fake');
  });
  it('writes nothing for a run over part of the test set', async () => {
    const { file, skipped } = saveLatest(report((await fullRun()).slice(0, 2)), rows.length, dir);
    expect(file).toBe(path.join(dir, 'LATEST_RESULTS_fake.md'));
    expect(skipped).toMatch(/only part of the test set/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it('writes nothing when every request failed', () => {
    const failed = rows.map((row) => ({ row, error: 'ProviderError: timeout', ms: 1 }));
    expect(saveLatest(report(failed, 'anthropic'), rows.length, dir).skipped).toMatch(/every request failed/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
