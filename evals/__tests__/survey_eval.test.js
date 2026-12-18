// Held-out survey files: evals/data/testset_survey.csv (labels) and evals/data/survey_requests.csv (type detection + E01), and the
// label values the real merge and drift files use. These tests check loading, counting and printing, never tool accuracy:
// a number asserted here would invite tuning the rules to a held-out set.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterAll } from 'vitest';
import {
  loadTypeRows, loadSurveyRequests, runSurveyRequests, summarizeSurveyRequests, renderSurveyRequestsConsole,
  renderTypesConsole, runRows, pickExtractor, needsEnvFile, loadMergeRows, runMergeRows, loadDriftRows, runDriftPairs,
  DRIFT_SETS, TESTSET_SURVEY, SURVEY_TITLE,
  renderSurveyMarkdown, saveLatest, mergeReport, driftReport,
} from '../run_eval.js';
import { summarize, summarizeByType } from '../metrics.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'survey-eval-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const HEADER = 'id,source,form_category,expected_type,full_label,request,note';
const write = (name, lines) => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, [HEADER, ...lines].join('\n'));
  return f;
};

describe('held-out survey labels (evals/data/testset_survey.csv)', () => {
  it('loads 15 requests, 3 per type, and prints them under the held-out label without request text', async () => {
    const rows = loadTypeRows(TESTSET_SURVEY);
    expect(rows).toHaveLength(15);
    const runs = await runRows(rows, () => pickExtractor('fake', {}));
    const byType = summarizeByType(runs);
    expect(Object.values(byType).map((t) => t.requests)).toEqual([3, 3, 3, 3, 3]);
    const text = renderTypesConsole({ provider: 'fake', model: 'm', runs, summary: summarize(runs), byType }, SURVEY_TITLE);
    expect(text).toContain('held-out survey set (rules not tuned on it)');
    for (const r of rows) expect(text).not.toContain(r.text.slice(0, 30));
  });
});

describe('survey requests (evals/data/survey_requests.csv)', () => {
  it('loads 37 requests, and E01 as the only edge case', () => {
    const { requests, edgeCases } = loadSurveyRequests();
    expect(requests).toHaveLength(37);
    expect(edgeCases.map((r) => r.id)).toEqual(['E01']);
  });

  it('scores detection without the edge case, and reports the edge case separately', async () => {
    const set = loadSurveyRequests(write('a.csv', [
      'X1,volunteer,logo,branding,no,I need a logo for my bakery.,',
      'X2,volunteer,logo,mobile_app,no,I need a logo for my bakery.,wrong label on purpose',
      'E1,volunteer,logo,not_a_request,no,I need a logo for my bakery.,would get a brief',
      'E2,volunteer,other,not_a_request,no,Hello there.,nothing to quote',
    ]));
    const s = summarizeSurveyRequests(await runSurveyRequests(set));
    expect(s.detection).toEqual({ n: 1, of: 2 });
    expect(s.byType).toEqual({ mobile_app: { n: 0, of: 1 }, branding: { n: 1, of: 1 } });
    expect(s.mismatches).toEqual([{ id: 'X2', expected: 'mobile_app', got: 'branding' }]);
    expect(s.edgeCases.map((e) => [e.id, e.inventedBrief])).toEqual([['E1', true], ['E2', false]]);
    const text = renderSurveyRequestsConsole(s);
    expect(text).toContain('held-out survey set (rules not tuned on it)');
    expect(text).toContain('X2  expected mobile_app, tool detected branding');
    expect(text).toMatch(/E1 .*brief invented/);
    expect(text).not.toContain('bakery');
  });

  it('rejects an unknown expected_type and a repeated id', () => {
    expect(() => loadSurveyRequests(write('b.csv', ['X1,v,logo,rocket,no,Hi,']))).toThrow(/expected_type/);
    expect(() => loadSurveyRequests(write('c.csv', ['X1,v,logo,branding,no,Hi,', 'X1,v,logo,branding,no,Yo,']))).toThrow(/twice/);
  });
});

describe('label values in the real merge and drift files', () => {
  it('keeps "conflict" as an expected status, and every row can be scored', async () => {
    const rows = loadMergeRows();
    expect(rows).toHaveLength(14);
    expect(rows.filter((r) => r.expected_status_after === 'conflict').map((r) => r.id)).toEqual(['M04']);
    expect((await runMergeRows(rows)).filter((r) => r.error)).toEqual([]);
  });

  it('keeps "removed" as an expected flag and reads "none" as no expected flag', async () => {
    const pairs = loadDriftRows(DRIFT_SETS.heldout.file);
    expect(pairs).toHaveLength(8);
    const types = Object.fromEntries(pairs.map((p) => [p.id, p.expected.map((e) => e.type)]));
    expect(types.D03).toEqual(['removed']);
    expect([types.D06, types.D07, types.D08]).toEqual([[], [], []]);
    expect((await runDriftPairs(pairs)).filter((r) => r.error)).toEqual([]);
  });
});

describe('needsEnvFile', () => {
  it('is false only when --provider fake is given, so an offline run never opens .env', () => {
    expect(needsEnvFile('fake')).toBe(false);
    expect(needsEnvFile(' FAKE ')).toBe(false);
    expect(needsEnvFile('anthropic')).toBe(true);
    expect(needsEnvFile(undefined)).toBe(true);
  });
});

describe('held-out results file (LATEST_RESULTS_SURVEY_<provider>.md)', () => {
  const build = async (extra = {}) => {
    const set = loadSurveyRequests();
    const runs = await runRows(loadTypeRows(TESTSET_SURVEY), () => pickExtractor('fake', {}));
    return {
      startedAt: '2027-01-05T10:00:00.000Z', provider: 'fake', model: 'rule-based', runs,
      summary: summarize(runs), byType: summarizeByType(runs),
      requests: summarizeSurveyRequests(await runSurveyRequests(set)),
      merge: await mergeReport(), drift: await driftReport(DRIFT_SETS.heldout), ...extra,
    };
  };

  it('lists every disagreement of every held-out set, and no request text', async () => {
    const report = await build();
    const md = renderSurveyMarkdown(report);
    for (const d of report.summary.disagreements) expect(md).toContain(`| ${d.id} | ${d.item} | ${d.expected} | ${d.got} |`);
    for (const m of report.requests.mismatches) expect(md).toContain(`| ${m.id} | ${m.expected} | ${m.got} |`);
    for (const d of report.merge.summary.disagreements) expect(md).toContain(`| ${d.id} | ${d.item} | ${d.before} | ${d.expected} |`);
    for (const d of report.drift.summary.falseFlags) expect(md).toContain(`| ${d.id} | no such flag | ${d.type} |`);
    expect(md).toContain('| E01 |');
    const { requests, edgeCases } = loadSurveyRequests();
    for (const r of [...requests, ...edgeCases]) expect(md).not.toContain(r.text.slice(0, 30));
  });

  it('uses the title it is given, and otherwise only the run date, never "before any fixes"', async () => {
    expect(renderSurveyMarkdown(await build({ title: 'My title' }))).toMatch(/^# My title\n/);
    expect(renderSurveyMarkdown(await build())).toMatch(/^# Held-out results, 5 Jan 2027\n/);
  });

  it('is written under its own name, says so when a file was skipped, and is not written for part of the set', async () => {
    const report = await build({ merge: { skipped: true, text: 'merge file not found' } });
    const opts = { name: 'LATEST_RESULTS_SURVEY', render: renderSurveyMarkdown };
    expect(saveLatest(report, 16, dir, opts).skipped).toMatch(/part of the test set/);
    const { file } = saveLatest(report, 15, dir, opts);
    expect(path.basename(file)).toBe('LATEST_RESULTS_SURVEY_fake.md');
    expect(fs.readFileSync(file, 'utf8')).toContain('merge file not found');
  });
});
