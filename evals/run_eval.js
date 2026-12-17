// Evaluation runner: the hand-labelled test sets vs the tool (docs/TESTING.md §1, Round 1 §10, Round 3 spec).
//   node evals/run_eval.js [--provider fake|anthropic] [--set all|main|types|merge] [--ids T01,A03]
// --set main = evals/testset.csv, types = evals/testset_types.csv (project types, reported per type),
// merge = evals/merge_cases.csv (answer merge, always offline; skipped with a message if the file is missing), all = all three.
// --provider defaults to LLM_PROVIDER from .env, then fake. anthropic makes real, billed API calls.
// Writes evals/runs/<timestamp>_<provider>.json (git-ignored, has request text) and, for a run over the whole
// test set, evals/LATEST_RESULTS_<provider>.md or evals/LATEST_RESULTS_TYPES_<provider>.md (committed). The console and that file show ids, counts and vague
// words, never request text or quotes (CLAUDE.md rule 6).

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { analyze } from '../lib/pipeline.js';
import { getExtractor } from '../lib/extract/index.js';
import { parseCsvObjects } from './csv.js';
import { scoreRow, summarize, summarizeByType, toEvalRows, toTypeEvalRows } from './metrics.js';
import { PROJECT_TYPE_LABELS } from '../lib/checklists.js';
import { mergeReply, statusRank } from '../lib/merge.js';
import { verifyQuote } from '../lib/verifier.js';

const EVALS = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(EVALS, '..', '.env');
const TESTSET = path.join(EVALS, 'testset.csv');
const TESTSET_TYPES = path.join(EVALS, 'testset_types.csv');
const MERGE_CASES = path.join(EVALS, 'merge_cases.csv');
const SETS = ['all', 'main', 'types', 'merge'];
const RUNS_DIR = path.join(EVALS, 'runs');
const PROVIDERS = ['fake', 'anthropic'];
const TARGET_REQUESTS = 20; // docs/TESTING.md §1

export function loadRows(file = TESTSET) {
  return toEvalRows(parseCsvObjects(fs.readFileSync(file, 'utf8')));
}

export function loadTypeRows(file = TESTSET_TYPES) {
  return toTypeEvalRows(parseCsvObjects(fs.readFileSync(file, 'utf8')));
}

/**
 * A fresh extractor, as the API builds one per request. getExtractor() falls back to offline mode when the key
 * is missing; here that must be an error, or rule-based numbers would be reported as model numbers.
 */
export function pickExtractor(provider, env = process.env) {
  if (!PROVIDERS.includes(provider)) throw new Error(`Unknown provider "${provider}". Use ${PROVIDERS.join(' or ')}.`);
  const extractor = getExtractor({ ...env, LLM_PROVIDER: provider });
  if (extractor.name !== provider) throw new Error('ANTHROPIC_API_KEY is not set in .env, so there is no model to evaluate.');
  return extractor;
}

/**
 * Run every row in order. One failed request is recorded and does not stop the others.
 * pin: analyse each row with its expected_checklist as the projectType, so labels are scored on the checklist they
 * were written for. Detection still runs and is reported from result.detection.
 */
export async function runRows(rows, makeExtractor, onDone = () => {}, { pin = false } = {}) {
  const runs = [];
  for (const row of rows) {
    const extractor = makeExtractor();
    const run = { row };
    const t0 = performance.now();
    try {
      run.result = await analyze(row.text, { extractor, ...(pin && row.expectedChecklist ? { projectType: row.expectedChecklist } : {}) });
    } catch (err) {
      run.error = `${err.name}: ${err.message}`;
    }
    run.ms = performance.now() - t0;
    if (extractor.usage) run.usage = extractor.usage;
    if (run.result) {
      if (run.usage) run.result.meta.usage = run.usage;
      run.score = scoreRow(row, run.result);
    }
    runs.push(run);
    onDone(run);
  }
  return runs;
}

const share = ({ n, of }) => (of ? `${n}/${of} (${((100 * n) / of).toFixed(1)}%)` : 'n/a (0 cases)');
const ms = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const listOr = (items, f) => (items.length ? items.map(f).join(', ') : 'none');

/**
 * Findings from reading the results by hand, which the metrics cannot see. A note is printed only while the run
 * still gives that item that status and quote, so it disappears once the problem is fixed.
 */
const REVIEW_NOTES = [
  {
    id: 'T22', item: 'deliverable', status: 'confirmed', quote: 'website',
    note: 'T22 deliverable was marked confirmed from the quote "website", but the job is CRM hosting: right status, wrong job. '
      + 'It still counts as an agreement, because agreement compares statuses only.',
  },
];
const reviewNotes = (runs) => REVIEW_NOTES.filter((n) => runs.some((r) => r.row.id === n.id
  && r.result?.items.some((it) => it.id === n.item && it.status === n.status && it.quote.toLowerCase() === n.quote)))
  .map((n) => n.note);

const projectTypeLine = ({ n, of }) => `Project type detected correctly: ${n} of ${of}`;

// Main test set: rows that Round 3 detects as another type on purpose. Their labels are still scored on the
// checklist they were written for (expected_checklist), so the mismatch costs no label agreement.
const ON_PURPOSE = { ids: ['T02', 'T06', 'T16'], type: 'restaurant' };
const ON_PURPOSE_NOTE = 'T02, T06 and T16 are detected as restaurant on purpose: a site for a salon, a clinic or a bakery '
  + 'gets the restaurant or small business checklist (Round 3). Their labels were written for the website checklist, '
  + 'so the eval scores them on it.';
const onPurposeNotes = (mismatches) =>
  (mismatches.some((m) => ON_PURPOSE.ids.includes(m.id) && m.got === ON_PURPOSE.type) ? [ON_PURPOSE_NOTE] : []);

// Offline label agreement on the main set before Round 3 (docs/CHANGES_FROM_PLAN.md, 13 December 2026).
const ROUND2_BASELINE = { fake: '71/79' };
const withBaseline = (provider, value) => (ROUND2_BASELINE[provider] ? `${value} (Round 2 baseline: ${ROUND2_BASELINE[provider]})` : value);

/** [metric, value] pairs, shared by the console and the committed summary. */
function summaryLines(s, provider) {
  return [
    ['Requests scored', `${s.scored}/${s.requests}${s.failed.length ? ` (failed: ${s.failed.map((f) => f.id).join(', ')})` : ''}`],
    ['Grounding rate (must be 100%)', share(s.grounding)],
    ['Invented quotes (must be 0)', s.invented.length ? `${s.invented.length}: ${listOr(s.invented, (x) => `${x.id} ${x.item}`)}` : '0'],
    ['Label agreement, overall', withBaseline(provider, share(s.agreement.overall))],
    ...Object.entries(s.agreement.byStatus).map(([status, r]) => [`Label agreement, expected ${status}`, share(r)]),
    ...Object.entries(s.agreementByOrigin).map(([origin, r]) => [`Label agreement, ${origin} requests`, share(r)]),
    ['Vague-term recall', `${share(s.vague.recall)}, over ${s.vague.requests} requests`],
    ['Vague-term precision', `${share(s.vague.precision)}, over ${s.vague.requests} requests`],
    ['Vague terms missed', listOr(s.vague.missed, (x) => `${x.id} "${x.term}"`)],
    ['Vague terms not in the labels', listOr(s.vague.extra, (x) => `${x.id} "${x.term}"`)],
    ['Verifier first-pass rejections', share(s.verifier.rejected)],
    ['Rejections fixed by the retry', share(s.verifier.retryFixed)],
    ['Items left unverified', String(s.verifier.unverified)],
    ['Non-English warning raised when it should be', share(s.nonEnglish.warned)],
    ['Non-English warning raised by mistake', share(s.nonEnglish.falseWarnings)],
    ['Latency per request', s.latencyMs ? `mean ${ms(s.latencyMs.mean)} ms, max ${ms(s.latencyMs.max)} ms` : 'n/a'],
    ['Tokens', s.tokens ? `${s.tokens.input} input, ${s.tokens.output} output` : 'n/a (no model calls)'],
  ];
}

const HEAD = ['id', 'category', 'agreement', 'unverified', 'ms'];
const tableRow = ({ row, score, ms: t }) => [
  row.id, row.category, score ? `${score.agreed}/${score.labels.length}` : 'failed', score ? String(score.unverified) : '-', ms(t),
];

export function renderConsole(report) {
  const table = [HEAD, ...report.runs.map(tableRow)];
  const widths = HEAD.map((_, i) => Math.max(...table.map((r) => r[i].length)));
  const lines = table.map((r) => r.map((c, i) => (i > 1 ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join('  '));
  lines.splice(1, 0, widths.map((w) => '-'.repeat(w)).join('  '));
  const summary = summaryLines(report.summary, report.provider);
  const w = Math.max(...summary.map(([k]) => k.length));
  const { disagreements, failed, projectType } = report.summary;
  return [
    ...lines,
    '',
    `Summary (provider: ${report.provider}, model: ${report.model})`,
    ...summary.map(([k, v]) => `  ${k.padEnd(w)}  ${v}`),
    '',
    `${projectTypeLine(projectType)} (detection only; labels are scored on expected_checklist)`,
    ...projectType.mismatches.map((m) => `  ${m.id}  expected ${m.expected}, tool detected ${m.got}`),
    ...onPurposeNotes(projectType.mismatches).map((n) => `  Note: ${n}`),
    '',
    `Disagreements with the expected labels: ${disagreements.length}`,
    ...disagreements.map((d) => `  ${d.id}  ${d.item}: expected ${d.expected}, tool said ${d.got}`),
    ...failed.map((f) => `  ${f.id}  FAILED: ${f.error}`),
    ...reviewNotes(report.runs).map((note) => `Note: ${note}`),
  ].join('\n');
}

const mdTable = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map((c) => String(c).replaceAll('|', '\\|')).join(' | ')} |`).join('\n');

const PROVIDER_CAVEAT = {
  fake:
    'This run used the **offline rule-based extractor, not a language model**. It says nothing about how well the model labels '
    + 'requests. The rules were tuned on the written starter requests but not on the real ones, so agreement on the written '
    + 'rows is likely higher than it would be on new requests.',
  anthropic:
    'This is a single run. Model output varies between runs, so small differences are not meaningful. The system prompt contains '
    + 'the "modern website" example, which is close to T01.',
};

export function renderMarkdown(report) {
  const { summary: s } = report;
  const n = s.requests;
  const origins = Object.entries(s.origins).map(([o, count]) => `${count} ${o}`).join(', ');
  const real = s.origins.real ?? 0;
  const labels = s.agreement.overall.of;
  const bullets = [
    n < TARGET_REQUESTS || real === 0
      ? `The test set is **still being filled with real anonymised requests** (target: ${TARGET_REQUESTS} requests in total). `
        + `It has ${real} real request${real === 1 ? '' : 's'} so far, too few to show how the tool does on real client messages.`
      : null,
    PROVIDER_CAVEAT[report.provider],
    labels ? `The test set is small: one changed label moves overall agreement by ${(100 / labels).toFixed(1)} points.` : null,
    'Grounding and invented quotes check the pipeline, not the extractor: a quote that fails the verifier is shown as "unverified" '
      + 'instead. The first-pass rejection rate shows how often the extractor proposed a bad quote.',
    'Grounding means a quote is in the request. It does not mean the label is right; label agreement measures that.',
    'Agreement counts only the items that have an expected label. The expected labels for the two real requests were set by '
      + 'one person (KA Abhinav), starting from a draft suggested with AI help. The labels for the 13 starter requests came with '
      + 'the starter kit and have not been independently reviewed. No second-labeller check is recorded.',
    'Vague-term figures skip requests with no hand-listed terms, so false alarms on those requests are not counted.',
    s.failed.length ? 'Failed requests are left out of every metric except "Requests scored" and tokens.' : null,
  ].filter(Boolean);

  const sections = [
    `# Latest evaluation results: ${report.provider}`,
    `Generated by \`node evals/run_eval.js --provider ${report.provider}\`. Do not edit by hand: each full ${report.provider} run overwrites this file.`,
    [
      `- **Date:** ${report.startedAt}`,
      `- **Provider:** ${report.provider}`,
      `- **Model:** ${report.model}`,
      `- **N:** ${n} requests (${origins})`,
    ].join('\n'),
    '## Read this first',
    bullets.map((b) => `- ${b}`).join('\n'),
    '## Summary',
    mdTable(['Metric', 'Result'], summaryLines(s, report.provider)),
    '## Per request',
    mdTable(HEAD, report.runs.map(tableRow)),
    '## Project type',
    `${projectTypeLine(s.projectType)} (requests with an \`expected_checklist\`). This is detection only: the labels are `
      + 'scored on the checklist named in `expected_checklist`, so a detection mismatch does not cost label agreement.',
    ...(s.projectType.mismatches.length
      ? [mdTable(['Request', 'Expected checklist', 'Tool detected'], s.projectType.mismatches.map((m) => [m.id, m.expected, m.got]))]
      : []),
    ...onPurposeNotes(s.projectType.mismatches),
    '## Disagreements with the expected labels',
    s.disagreements.length
      ? mdTable(['Request', 'Item', 'Expected', 'Tool'], s.disagreements.map((d) => [d.id, d.item, d.expected, d.got]))
      : 'None.',
    ...reviewNotes(report.runs).map((note) => `**Note:** ${note}`),
  ];
  if (s.failed.length) sections.push('## Failed requests', mdTable(['Request', 'Error'], s.failed.map((f) => [f.id, f.error])));
  return `${sections.join('\n\n')}\n`;
}

// ---------------------------------------------------------------------------------------------------------------
// Project type test set (evals/testset_types.csv): everything per type, not only a total.
// ---------------------------------------------------------------------------------------------------------------

const typeName = (type) => `${PROJECT_TYPE_LABELS[type] ?? type} (${type})`;

/** [metric, value] pairs for one type. */
function typeLines(t) {
  return [
    ['Requests scored', `${t.scored}/${t.requests}${t.failed.length ? ` (failed: ${t.failed.map((f) => f.id).join(', ')})` : ''}`],
    ['Type detection accuracy', share(t.detection)],
    ['Label agreement, overall', share(t.agreement.overall)],
    ...Object.entries(t.agreement.byStatus).map(([status, r]) => [`Label agreement, expected ${status}`, share(r)]),
    ['Grounding rate (must be 100%)', share(t.grounding)],
    ['Invented quotes (must be 0)', t.invented.length ? `${t.invented.length}: ${listOr(t.invented, (x) => `${x.id} ${x.item}`)}` : '0'],
    ['Items left unverified', String(t.unverified)],
  ];
}

export function renderTypesConsole(report) {
  const blocks = Object.entries(report.byType).map(([type, t]) => {
    const lines = typeLines(t);
    const w = Math.max(...lines.map(([k]) => k.length));
    return [
      typeName(type),
      ...lines.map(([k, v]) => `  ${k.padEnd(w)}  ${v}`),
      ...t.detection.mismatches.map((m) => `  Type mismatch: ${m.id} expected ${m.expected}, tool used ${m.got}`),
      `  Disagreements: ${t.disagreements.length}`,
      ...t.disagreements.map((d) => `    ${d.id}  ${d.item}: expected ${d.expected}, tool said ${d.got}`),
    ].join('\n');
  });
  const s = report.summary;
  return [
    `Project type test set (provider: ${report.provider}, model: ${report.model}), per type`,
    '',
    ...blocks.flatMap((b) => [b, '']),
    `All types: detection ${share(s.projectType)}, label agreement ${share(s.agreement.overall)}, `
      + `grounding ${share(s.grounding)}, invented quotes ${s.invented.length}`,
    ...s.failed.map((f) => `  ${f.id}  FAILED: ${f.error}`),
  ].join('\n');
}

export function renderTypesMarkdown(report) {
  const types = Object.keys(report.byType);
  const metricNames = typeLines(report.byType[types[0]]).map(([k]) => k);
  const values = Object.fromEntries(types.map((t) => [t, Object.fromEntries(typeLines(report.byType[t]))]));
  const s = report.summary;
  const disagreements = types.flatMap((t) => report.byType[t].disagreements.map((d) => [PROJECT_TYPE_LABELS[t], d.id, d.item, d.expected, d.got]));
  const mismatches = types.flatMap((t) => report.byType[t].detection.mismatches.map((m) => [m.id, m.expected, m.got]));
  return `${[
    `# Latest evaluation results, project types: ${report.provider}`,
    `Generated by \`node evals/run_eval.js --provider ${report.provider} --set types\` (or the default \`--set all\`). Do not edit by hand.`,
    [
      `- **Date:** ${report.startedAt}`,
      `- **Provider:** ${report.provider}`,
      `- **Model:** ${report.model}`,
      `- **N:** ${s.requests} requests, ${s.agreement.overall.of} labels (evals/testset_types.csv)`,
    ].join('\n'),
    '## Read this first',
    [
      PROVIDER_CAVEAT[report.provider],
      'All requests in this set were written by the team, not real client messages (evals/LABELLING_NOTES.md).',
      'The detection keywords and the offline Round 3 rules were written while these requests were known, so these '
        + 'numbers are likely higher than on new requests. The labels were not changed to match the tool.',
      'Labels are scored against the checklist the tool picked; when detection is wrong, the expected items are "absent".',
      'Grounding and invented quotes count Confirmed and Unclear items only, as in the main test set.',
    ].map((b) => `- ${b}`).join('\n'),
    '## Per type',
    mdTable(['Metric', ...types.map((t) => PROJECT_TYPE_LABELS[t])], metricNames.map((k) => [k, ...types.map((t) => values[t][k])])),
    '## All types together',
    mdTable(['Metric', 'Result'], [
      ['Type detection accuracy', share(s.projectType)],
      ['Label agreement, overall', share(s.agreement.overall)],
      ['Grounding rate', share(s.grounding)],
      ['Invented quotes', String(s.invented.length)],
    ]),
    '## Per request',
    mdTable(HEAD, report.runs.map(tableRow)),
    '## Type detection mismatches',
    mismatches.length ? mdTable(['Request', 'Expected type', 'Tool used'], mismatches) : 'None.',
    '## Disagreements with the expected labels',
    disagreements.length ? mdTable(['Type', 'Request', 'Item', 'Expected', 'Tool'], disagreements) : 'None.',
  ].join('\n\n')}\n`;
}

/**
 * Write the committed summary, one file per provider so a run never overwrites the other provider's results.
 * A partial or fully failed run leaves the file alone and says why in `skipped`.
 * @returns {{file: string, skipped?: string}}
 */
export function saveLatest(report, totalRows, dir = EVALS, { name = 'LATEST_RESULTS', render = renderMarkdown } = {}) {
  const file = path.join(dir, `${name}_${report.provider}.md`);
  if (report.summary.requests < totalRows) return { file, skipped: 'this run covers only part of the test set' };
  if (!report.summary.scored) return { file, skipped: 'every request failed' };
  fs.writeFileSync(file, render(report));
  return { file };
}

/** Pick the rows to run from one test set; unknown ids are checked by the caller over all sets. */
const pick = (all, wanted) => (wanted ? all.filter((r) => wanted.has(r.id.toUpperCase())) : all);

async function runSet({ label, all, wanted, provider, model, pin = false }) {
  const rows = pick(all, wanted);
  if (!rows.length) return null;
  console.log(`Running ${rows.length} of ${all.length} requests from ${label} (provider: ${provider}, model: ${model})\n`);
  const startedAt = new Date().toISOString();
  const runs = await runRows(rows, () => pickExtractor(provider), (run) => {
    if (provider !== 'fake') console.log(`  ${run.row.id} ${run.error ? 'failed' : 'done'} in ${ms(run.ms)} ms`);
  }, { pin });
  return { startedAt, provider, model, summary: summarize(runs), runs };
}

function writeRun(report, suffix) {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runFile = path.join(RUNS_DIR, `${report.startedAt.replaceAll(':', '-')}_${report.provider}${suffix}.json`); // ":" is not allowed in Windows names
  fs.writeFileSync(runFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${path.relative(process.cwd(), runFile)}`);
}

const failedRun = (s) => s.failed.length || s.ungrounded.length || s.invented.length;

// ---------------------------------------------------------------------------------------------------------------
// Answer merge cases (evals/merge_cases.csv, task P3). One row = one item after one reply:
//   id, type, request, reply, item, expected_status_after, expected_source
// type: the checklist to use (website, mobile_app, ...); blank = detect from the request.
// expected_status_after: confirmed | unclear | missing | unverified, or "conflict" (the item keeps its confirmed
// status and holds an open conflict). expected_source: request | reply, or blank when the item has no quote.
// Always offline (rule-based analyse + rule-based reply labeller): the merge never calls a model.
// ---------------------------------------------------------------------------------------------------------------
export const MERGE_COLUMNS = ['id', 'type', 'request', 'reply', 'item', 'expected_status_after', 'expected_source'];
export const MERGE_MISSING_NOTE = 'evals/merge_cases.csv not found, so the merge eval was skipped. '
  + `Add it with the columns ${MERGE_COLUMNS.join(', ')} to run it.`;

/** @returns {object[] | null} null when the file does not exist */
export function loadMergeRows(file = MERGE_CASES) {
  if (!fs.existsSync(file)) return null;
  const records = parseCsvObjects(fs.readFileSync(file, 'utf8'));
  const header = records.length ? Object.keys(records[0]) : MERGE_COLUMNS;
  const missing = MERGE_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`merge_cases.csv is missing the columns: ${missing.join(', ')}.`);
  return records.map((r) => Object.fromEntries(MERGE_COLUMNS.map((c) => [c, String(r[c] ?? '').trim()])));
}

const gotStatus = (it) => (it.conflict ? 'conflict' : it.status);

/** Analyse the request, merge the reply, and record the item before and after. One failure does not stop the rest. */
export async function runMergeRows(rows) {
  const runs = [];
  for (const row of rows) {
    const run = { row };
    try {
      const brief = await analyze(row.request, { extractor: pickExtractor('fake', {}), ...(row.type ? { projectType: row.type } : {}) });
      const before = brief.items.find((it) => it.id === row.item);
      if (!before) throw new Error(`item "${row.item}" is not on the ${brief.projectType} checklist`);
      const out = await mergeReply({ requestText: row.request, projectType: brief.projectType, items: brief.items, reply: row.reply });
      const after = out.items.find((it) => it.id === row.item);
      const invented = out.items.filter((it) => (it.status === 'confirmed' || it.status === 'unclear')
        && !verifyQuote(it.source === 'reply' ? row.reply : row.request, it.quote).ok).map((it) => it.id);
      Object.assign(run, { before: before.status, after: gotStatus(after), source: after.source ?? '', invented });
    } catch (err) {
      run.error = `${err.name}: ${err.message}`;
    }
    runs.push(run);
  }
  return runs;
}

export function summarizeMerge(runs) {
  const scored = runs.filter((r) => !r.error);
  const upgraded = (r) => r.after !== 'conflict' && statusRank(r.after) > statusRank(r.before);
  const right = (r) => r.after === r.row.expected_status_after && (!r.row.expected_source || r.source === r.row.expected_source);
  const expectsUpgrade = (r) => ['confirmed', 'unclear'].includes(r.row.expected_status_after)
    && statusRank(r.row.expected_status_after) > statusRank(r.before);
  const upgrades = scored.filter(expectsUpgrade);
  const conflicts = scored.filter((r) => r.row.expected_status_after === 'conflict');
  // How far the label allows the item to go: a conflict keeps the status it had.
  const allowed = (r) => (r.row.expected_status_after === 'conflict' ? statusRank(r.before) : statusRank(r.row.expected_status_after));
  const brief = (r) => ({ id: r.row.id, item: r.row.item, before: r.before, expected: r.row.expected_status_after, got: r.after, source: r.source });
  return {
    cases: runs.length,
    scored: scored.length,
    agreement: { n: scored.filter(right).length, of: scored.length },
    correctUpgrades: { n: upgrades.filter((r) => upgraded(r) && right(r)).length, of: upgrades.length },
    // Safety number: the tool moved an item higher than its label allows (should be 0).
    wrongUpgrades: scored.filter((r) => upgraded(r) && statusRank(r.after) > allowed(r)).map(brief),
    // The label expected an upgrade the tool did not make, or made only part of (missing to unclear, not confirmed).
    missedUpgrades: upgrades.filter((r) => r.after === 'conflict' || statusRank(r.after) < statusRank(r.row.expected_status_after)).map(brief),
    conflicts: { n: conflicts.filter((r) => r.after === 'conflict').length, of: conflicts.length },
    falseConflicts: scored.filter((r) => r.after === 'conflict' && r.row.expected_status_after !== 'conflict').map(brief),
    disagreements: scored.filter((r) => !right(r)).map(brief),
    invented: scored.flatMap((r) => r.invented.map((item) => ({ id: r.row.id, item }))),
    failed: runs.filter((r) => r.error).map((r) => ({ id: r.row.id, error: r.error })),
  };
}

/** Ids, statuses and counts only: never request or reply text (CLAUDE.md rule 6). */
export function renderMergeConsole(s) {
  const lines = [
    ['Cases', `${s.scored}/${s.cases} scored${s.failed.length ? ` (failed: ${s.failed.map((f) => f.id).join(', ')})` : ''}`],
    ['Agreement with expected status and source', share(s.agreement)],
    ['Correct upgrades', share(s.correctUpgrades)],
    ['Wrong upgrades (must be 0)', String(s.wrongUpgrades.length)],
    ['Missed or partial upgrades', String(s.missedUpgrades.length)],
    ['Conflicts caught', share(s.conflicts)],
    ['Conflicts raised by mistake', String(s.falseConflicts.length)],
    ['Quotes not found in their source (must be 0)', String(s.invented.length)],
  ];
  const w = Math.max(...lines.map(([k]) => k.length));
  const row = (d) => `  ${d.id}  ${d.item}: before ${d.before}, expected ${d.expected}, tool ${d.got}${d.source ? ` (source ${d.source})` : ''}`;
  return [
    'Answer merge cases (evals/merge_cases.csv, offline rules only)',
    ...lines.map(([k, v]) => `  ${k.padEnd(w)}  ${v}`),
    ...(s.wrongUpgrades.length ? ['Wrong upgrades:', ...s.wrongUpgrades.map(row)] : []),
    ...(s.disagreements.length ? ['Disagreements:', ...s.disagreements.map(row)] : []),
    ...s.invented.map((x) => `  ${x.id}  ${x.item}: quote not found in its source`),
    ...s.failed.map((f) => `  ${f.id}  FAILED: ${f.error}`),
  ].join('\n');
}

/** @returns {Promise<{skipped: true, text: string} | {skipped: false, text: string, summary: object}>} */
export async function mergeReport(file = MERGE_CASES) {
  const rows = loadMergeRows(file);
  if (!rows) return { skipped: true, text: MERGE_MISSING_NOTE };
  const summary = summarizeMerge(await runMergeRows(rows));
  return { skipped: false, text: renderMergeConsole(summary), summary };
}

async function main() {
  try {
    process.loadEnvFile(ENV_FILE);
  } catch {
    // No .env: use the process environment only.
  }
  const { values } = parseArgs({ options: { provider: { type: 'string' }, ids: { type: 'string' }, set: { type: 'string' } } });
  const provider = (values.provider ?? process.env.LLM_PROVIDER ?? '').trim().toLowerCase() || 'fake';
  const set = (values.set ?? 'all').trim().toLowerCase();
  if (!SETS.includes(set)) throw new Error(`Unknown set "${set}". Use ${SETS.join(', ')}.`);

  const main = set === 'types' || set === 'merge' ? [] : loadRows();
  const types = set === 'main' || set === 'merge' ? [] : loadTypeRows();
  let wanted = null;
  if (values.ids !== undefined) {
    wanted = new Set(values.ids.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean));
    const unknown = [...wanted].filter((id) => ![...main, ...types].some((r) => r.id.toUpperCase() === id));
    if (unknown.length) throw new Error(`Not in the test set: ${unknown.join(', ')}.`);
  }
  if (set !== 'merge' && !pick(main, wanted).length && !pick(types, wanted).length) throw new Error('No requests to run.');
  const { model } = pickExtractor(provider);

  const report = await runSet({ label: 'evals/testset.csv', all: main, wanted, provider, model, pin: true });
  if (report) {
    console.log(`${provider === 'fake' ? '' : '\n'}${renderConsole(report)}\n`);
    writeRun(report, '');
    const { file, skipped } = saveLatest(report, main.length);
    console.log(skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`);
    if (failedRun(report.summary)) process.exitCode = 1;
    console.log('');
  }

  const typeReport = await runSet({ label: 'evals/testset_types.csv', all: types, wanted, provider, model });
  if (typeReport) {
    typeReport.byType = summarizeByType(typeReport.runs);
    console.log(`${provider === 'fake' ? '' : '\n'}${renderTypesConsole(typeReport)}\n`);
    writeRun(typeReport, '_types');
    const { file, skipped } = saveLatest(typeReport, types.length, EVALS, { name: 'LATEST_RESULTS_TYPES', render: renderTypesMarkdown });
    console.log(skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`);
    if (failedRun(typeReport.summary)) process.exitCode = 1;
  }

  if (set === 'all' || set === 'merge') {
    const merge = await mergeReport();
    console.log(`\n${merge.text}`);
    if (!merge.skipped && (merge.summary.wrongUpgrades.length || merge.summary.invented.length || merge.summary.failed.length)) process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Eval stopped: ${err.message}`);
    process.exitCode = 1;
  });
}
