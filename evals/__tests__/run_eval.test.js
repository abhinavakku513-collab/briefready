import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadRows, loadTypeRows, pickExtractor, renderConsole, renderMarkdown, renderTypesConsole, renderTypesMarkdown, runRows, saveLatest } from '../run_eval.js';
import { summarize, summarizeByType, toTypeEvalRows } from '../metrics.js';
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
  const WRONG_JOB = /right status, wrong job/;

  it('T22 (CRM hosting) is detected as generic: no mismatch, no absent items, no wrong-job note', async () => {
    const r = report(await runRows(t22, () => pickExtractor('fake', {})));
    for (const out of [renderConsole(r), renderMarkdown(r)]) {
      expect(out).toContain('Project type detected correctly: 1 of 1');
      expect(out).not.toMatch(WRONG_JOB);
    }
    expect(r.summary.projectType.mismatches).toEqual([]);
    expect(r.summary.disagreements.filter((d) => d.got === 'absent')).toEqual([]);
  });
  it('lists a mismatch on its own line when the tool picks the wrong checklist', async () => {
    const runs = await runRows(t22, () => pickExtractor('fake', {}));
    runs[0].score.projectType = { expected: 'generic', got: 'website', ok: false };
    const r = report(runs);
    expect(renderConsole(r)).toContain('Project type detected correctly: 0 of 1');
    expect(renderConsole(r)).toContain('T22  expected generic, tool detected website');
  });
  it('drops the wrong-job note when the deliverable no longer rests on that quote', async () => {
    const runs = await runRows(t22, () => pickExtractor('fake', {}));
    const d = runs[0].result.items.find((it) => it.id === 'deliverable');
    if (d.quote !== null) d.quote = 'online CRM';
    expect(renderConsole(report(runs)) + renderMarkdown(report(runs))).not.toMatch(WRONG_JOB);
  });
});

describe('main test set: labels scored on expected_checklist, detection reported separately', () => {
  it('every row names its checklist: website, except T12 and T22 (generic labels)', () => {
    for (const row of rows) expect([row.id, row.expectedChecklist]).toEqual([row.id, ['T12', 'T22'].includes(row.id) ? 'generic' : 'website']);
  });

  it('pins the checklist for scoring, so no expected item is "absent", but keeps the detected type', async () => {
    const runs = await runRows(rows, () => pickExtractor('fake', {}), undefined, { pin: true });
    const byId = Object.fromEntries(runs.map((r) => [r.row.id, r]));
    for (const id of ['T02', 'T06', 'T16']) {
      expect(byId[id].result.projectType).toBe('website');
      expect(byId[id].result.detection.detected).toBe('restaurant');
      expect(byId[id].score.projectType).toEqual({ expected: 'website', got: 'restaurant', ok: false });
    }
    const r = report(runs);
    expect(r.summary.disagreements.filter((d) => d.got === 'absent')).toEqual([]);
    expect(r.summary.projectType.mismatches.map((m) => m.id)).toEqual(expect.arrayContaining(['T02', 'T06', 'T16']));
    for (const out of [renderConsole(r), renderMarkdown(r)]) {
      expect(out).toMatch(/T02, T06 and T16 are detected as restaurant on purpose/);
      expect(out).toContain('Round 2 baseline: 71/79');
    }
  });

  it('without pinning, the tool uses the detected checklist', async () => {
    const t02 = rows.filter((r) => r.id === 'T02');
    const [run] = await runRows(t02, () => pickExtractor('fake', {}));
    expect(run.result.projectType).toBe('restaurant');
  });
});

describe('project type test set (evals/data/testset_types.csv)', () => {
  const typeRows = loadTypeRows();
  const typeReport = async () => {
    const runs = await runRows(typeRows, () => pickExtractor('fake', {}));
    return { startedAt: '2026-01-01T00:00:00.000Z', provider: 'fake', model: 'test-model', byType: summarizeByType(runs), summary: summarize(runs), runs };
  };

  it('loads 17 requests and 172 labels, with every item id from the expected checklist', () => {
    expect(typeRows).toHaveLength(17);
    expect(typeRows.reduce((n, r) => n + Object.keys(r.expected).length, 0)).toBe(172);
    const counts = {};
    for (const r of typeRows) counts[r.expectedChecklist] = (counts[r.expectedChecklist] ?? 0) + 1;
    expect(counts).toEqual({ mobile_app: 5, branding: 5, restaurant: 5, generic: 2 });
    const statuses = typeRows.flatMap((r) => Object.values(r.expected));
    expect(['confirmed', 'unclear', 'missing'].map((s) => statuses.filter((x) => x === s).length)).toEqual([70, 44, 58]);
  });

  it('reports detection accuracy, label agreement, grounding and invented quotes per type', async () => {
    const r = await typeReport();
    expect(Object.keys(r.byType)).toEqual(['mobile_app', 'branding', 'restaurant', 'generic']);
    for (const [type, s] of Object.entries(r.byType)) {
      expect([type, s.requests]).toEqual([type, type === 'generic' ? 2 : 5]);
      expect(s.detection.of).toBe(s.requests);
      expect(s.agreement.overall.of).toBe(typeRows.filter((x) => x.expectedChecklist === type).reduce((n, x) => n + Object.keys(x.expected).length, 0));
      expect(Object.keys(s.agreement.byStatus)).toEqual(['confirmed', 'unclear', 'missing']);
      expect(s.grounding.n).toBe(s.grounding.of);
      expect(s.invented).toEqual([]);
    }
  });

  it('prints one block per type and never prints request text or quotes', async () => {
    const r = await typeReport();
    const out = renderTypesConsole(r) + renderTypesMarkdown(r);
    for (const label of ['Mobile app', 'Logo and branding', 'Restaurant or small business', 'General']) expect(out).toContain(label);
    expect(out).toMatch(/Type detection accuracy/);
    expect(out).toMatch(/Label agreement, expected unclear/);
    for (const row of typeRows) expect(out).not.toContain(row.text.slice(0, 25));
  });

  it.each([
    ['an unknown type', { expected_type: 'shop' }, /unknown expected_type "shop"/],
    ['an item id from another checklist', { item: 'features' }, /"features" is not an item of the mobile_app checklist/],
    ['a status typo', { expected_status: 'confirm' }, /unknown status "confirm"/],
    ['a quote that is not in the request', { quote: 'not in there' }, /quote for platforms is not in the request/],
  ])('rejects %s in the CSV', (_name, over, message) => {
    const base = { id: 'Z1', type: 'app', real_or_written: 'written', request: 'An app for Android.', expected_type: 'mobile_app',
      item: 'platforms', expected_status: 'confirmed', quote: 'Android' };
    expect(() => toTypeEvalRows([{ ...base, ...over }])).toThrow(message);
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
