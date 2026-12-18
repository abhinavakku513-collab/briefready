// Evaluation runner: the labelled test sets vs the tool (docs/engineering/TESTING.md §1, Round 1 §10, Round 3 spec).
//   node evals/run_eval.js [--provider fake|anthropic] [--set all|main|types|survey|merge|drift] [--ids T01,A03] [--title "..."]
// --set main = evals/data/testset.csv, types = evals/data/testset_types.csv (project types, reported per type),
// survey = the held-out survey set, rules not tuned on it: evals/data/testset_survey.csv (labels, reported per type) and
// evals/data/survey_requests.csv (type detection over every request, always offline; --ids does not apply to it). On its
// own, --set survey also runs the other held-out files (merge_cases.csv, drift_pairs.csv) and writes all four to
// evals/results/LATEST_RESULTS_SURVEY_<provider>.md. --title sets that file's heading (default: "Held-out results, <run date>"),
// merge = evals/data/merge_cases.csv (answer merge, always offline; skipped with a message if the file is missing),
// drift = the scope drift check, always offline, on two files: evals/data/drift_pairs_dev.csv (development set, rules tuned
// on it) and evals/data/drift_pairs.csv (held-out set, labels drafted by Claude before running the tool, reviewed by the team); each is skipped with a message if missing.
// all = all of them.
// --provider defaults to LLM_PROVIDER from .env, then fake. anthropic makes real, billed API calls.
// With --provider fake on the command line, .env is never opened.
// Writes evals/runs/<timestamp>_<provider>.json (git-ignored, has request text) and, for a run over the whole
// test set, evals/results/LATEST_RESULTS_<provider>.md or evals/results/LATEST_RESULTS_TYPES_<provider>.md (committed). The console and that file show ids, counts and vague
// words, never request text or quotes (CLAUDE.md rule 6).

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { analyze } from '../lib/pipeline.js';
import { getExtractor } from '../lib/extract/index.js';
import { parseCsvObjects } from './csv.js';
import { scoreRow, summarize, summarizeByType, toEvalRows, toTypeEvalRows } from './metrics.js';
import { PROJECT_TYPE_LABELS, PROJECT_TYPES } from '../lib/checklists.js';
import { mergeReply, statusRank } from '../lib/merge.js';
import { verifyQuote } from '../lib/verifier.js';
import { normalize } from '../lib/normalize.js';
import { checkDrift } from '../lib/drift.js';
import { NOT_A_REQUEST_ERROR } from '../lib/clientRequest.js';

const EVALS = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(EVALS, 'data');
const RESULTS = path.join(EVALS, 'results');
const ENV_FILE = path.join(EVALS, '..', '.env');
const TESTSET = path.join(DATA, 'testset.csv');
const TESTSET_TYPES = path.join(DATA, 'testset_types.csv');
export const TESTSET_SURVEY = path.join(DATA, 'testset_survey.csv');
const SURVEY_REQUESTS = path.join(DATA, 'survey_requests.csv');
const HELD_OUT = 'held-out survey set (rules not tuned on it)';
export const SURVEY_TITLE = `Survey labels, ${HELD_OUT}: evals/data/testset_survey.csv`;
const MERGE_CASES = path.join(DATA, 'merge_cases.csv');
// The development set is what the rules were tuned on; the held-out set was labelled without
// looking at them (labels drafted by Claude before running the tool, reviewed by the team).
export const DRIFT_SETS = {
  dev: { file: path.join(DATA, 'drift_pairs_dev.csv'), name: 'drift_pairs_dev.csv', label: 'development set (rules tuned on it)' },
  heldout: { file: path.join(DATA, 'drift_pairs.csv'), name: 'drift_pairs.csv', label: 'held-out set, labels drafted by Claude before running the tool, reviewed by the team' },
};
const SETS = ['all', 'main', 'types', 'survey', 'merge', 'drift'];
const RUNS_DIR = path.join(EVALS, 'runs');
const PROVIDERS = ['fake', 'anthropic'];
const TARGET_REQUESTS = 20; // docs/engineering/TESTING.md §1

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

// Offline label agreement on the main set before Round 3 (docs/history/CHANGES_FROM_PLAN.md, 13 December 2026).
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
// Project type test set (evals/data/testset_types.csv): everything per type, not only a total.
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

export function renderTypesConsole(report, title = 'Project type test set') {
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
    `${title} (provider: ${report.provider}, model: ${report.model}), per type`,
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
      `- **N:** ${s.requests} requests, ${s.agreement.overall.of} labels (evals/data/testset_types.csv)`,
    ].join('\n'),
    '## Read this first',
    [
      PROVIDER_CAVEAT[report.provider],
      'All requests in this set were written by the team, not real client messages (evals/notes/LABELLING_NOTES.md).',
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
export function saveLatest(report, totalRows, dir = RESULTS, { name = 'LATEST_RESULTS', render = renderMarkdown } = {}) {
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
// Survey requests (evals/data/survey_requests.csv). One row = one request:
//   id, source, form_category, expected_type, full_label, request, note
// expected_type: a project type, or "not_a_request" for an edge case. Edge cases are left out of the accuracy and
// reported separately: the tool should not invent a brief from them, so any Confirmed or Unclear item counts as invented.
// Always offline: detection is rule-based for every provider, and an edge case is analysed with the offline extractor.
// ---------------------------------------------------------------------------------------------------------------
const NOT_A_REQUEST = 'not_a_request';

/** Throws on a label the tool could never match, so a typo is reported instead of being counted as a tool mistake. */
export function loadSurveyRequests(file = SURVEY_REQUESTS) {
  const seen = new Set();
  const rows = parseCsvObjects(fs.readFileSync(file, 'utf8')).map((o) => {
    const id = o.id.trim();
    const expectedType = o.expected_type.trim();
    if (!id) throw new Error('Survey requests: a row has no id.');
    if (seen.has(id)) throw new Error(`Survey requests: id ${id} is used twice.`);
    seen.add(id);
    if (expectedType !== NOT_A_REQUEST && !PROJECT_TYPES.includes(expectedType)) {
      throw new Error(`Survey requests: ${id} has unknown expected_type "${expectedType}".`);
    }
    return { id, expectedType, text: o.request };
  });
  return {
    requests: rows.filter((r) => r.expectedType !== NOT_A_REQUEST),
    edgeCases: rows.filter((r) => r.expectedType === NOT_A_REQUEST),
  };
}

export async function runSurveyRequests({ requests, edgeCases }) {
  const run = (rows) => runRows(rows, () => pickExtractor('fake', {}));
  // scoreRow reads the label fields, which these rows do not have.
  const asRow = (r) => ({ ...r, expected: {}, expectedChecklist: null, vagueTerms: [] });
  return { requests: await run(requests.map(asRow)), edgeCases: await run(edgeCases.map(asRow)) };
}

export function summarizeSurveyRequests({ requests, edgeCases }) {
  const scored = requests.filter((r) => !r.error);
  const detected = (r) => r.result.detection.detected;
  const right = (r) => detected(r) === r.row.expectedType;
  const ratio = (list) => ({ n: list.filter(right).length, of: list.length });
  const types = PROJECT_TYPES.filter((t) => scored.some((r) => r.row.expectedType === t));
  // Refusing an edge case is right. Refusing a real request is a mistake and stays in `failed`.
  const refused = (r) => Boolean(r.error?.includes(NOT_A_REQUEST_ERROR));
  return {
    requests: requests.length,
    scored: scored.length,
    detection: ratio(scored),
    byType: Object.fromEntries(types.map((t) => [t, ratio(scored.filter((r) => r.row.expectedType === t))])),
    mismatches: scored.filter((r) => !right(r)).map((r) => ({ id: r.row.id, expected: r.row.expectedType, got: detected(r) })),
    edgeCases: edgeCases.filter((r) => !r.error || refused(r)).map((r) => {
      if (refused(r)) return { id: r.row.id, detected: 'not a client request (refused)', confirmed: [], unclear: [], inventedBrief: false };
      const having = (status) => r.result.items.filter((it) => it.status === status).map((it) => it.id);
      const [confirmed, unclear] = [having('confirmed'), having('unclear')];
      return { id: r.row.id, detected: detected(r), confirmed, unclear, inventedBrief: confirmed.length + unclear.length > 0 };
    }),
    failed: [...requests, ...edgeCases.filter((r) => !refused(r))].filter((r) => r.error).map((r) => ({ id: r.row.id, error: r.error })),
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const runDate = (iso) => { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/**
 * All held-out sets in one committed file. Ids, types, item ids, statuses and counts only (CLAUDE.md rule 6).
 * @param {object} report  the survey label report plus byType, requests (summarizeSurveyRequests), merge (mergeReport),
 *        drift (driftReport of the held-out set) and an optional title. The default title claims nothing about fixes.
 */
export function renderSurveyMarkdown(report) {
  const { summary: s, requests: q, merge, drift, provider } = report;
  const types = Object.keys(report.byType);
  const values = Object.fromEntries(types.map((t) => [t, Object.fromEntries(typeLines(report.byType[t]))]));
  const metricNames = typeLines(report.byType[types[0]]).map(([k]) => k);
  const table = (head, rows) => (rows.length ? mdTable(head, rows) : 'None.');
  const failures = (list) => (list.length ? [`Failed: ${list.map((f) => `${f.id} (${f.error})`).join(', ')}`] : []);
  const m = merge.summary;
  const d = drift.summary;
  return `${[
    `# ${report.title ?? `Held-out results, ${runDate(report.startedAt)}`}`,
    `Generated by \`node evals/run_eval.js --provider ${provider} --set survey\`. Do not edit by hand: each full run overwrites this file.`,
    [`- **Date:** ${report.startedAt}`, `- **Provider:** ${provider}`, `- **Model:** ${report.model}`].join('\n'),
    '## Read this first',
    [
      'No rule was tuned on these sets when they were made. If a rule is later changed because of a result here, the set is no longer held out for that rule.',
      provider === 'fake'
        ? 'This run used the **offline rule-based extractor, not a language model**. It says nothing about how well the model labels requests.'
        : 'Only the survey labels used the model. Type detection, the edge case, the merge cases and the drift pairs always run on the offline rules.',
      'Labels were drafted by an AI assistant and reviewed by the team before the tool was run on these requests (evals/notes/LABELLING_NOTES_SURVEY.md). They are not independent human labels.',
      'The sets are small, so one changed label moves a per-type figure by several points.',
      'Labels are scored against the checklist the tool picked; when detection is wrong, items that checklist lacks are "absent".',
      'Grounding means a quote is in the request. It does not mean the label is right.',
    ].map((b) => `- ${b}`).join('\n'),
    '## Numbers per set',
    mdTable(['Set', 'Metric', 'Result'], [
      ['Survey labels (testset_survey.csv)', 'Requests scored', `${s.scored}/${s.requests}`],
      ['', 'Type detection accuracy', share(s.projectType)],
      ['', 'Label agreement, overall', share(s.agreement.overall)],
      ...Object.entries(s.agreement.byStatus).map(([status, x]) => ['', `Label agreement, expected ${status}`, share(x)]),
      ['', 'Grounding rate (must be 100%)', share(s.grounding)],
      ['', 'Invented quotes (must be 0)', String(s.invented.length)],
      ['Survey requests (survey_requests.csv)', 'Type detection accuracy, edge cases not counted', share(q.detection)],
      ['', 'Edge cases with an invented brief (should be 0)', `${q.edgeCases.filter((e) => e.inventedBrief).length}/${q.edgeCases.length}`],
      ...(m ? [
        ['Answer merge (merge_cases.csv)', 'Agreement with expected status and source', share(m.agreement)],
        ['', 'Correct upgrades', share(m.correctUpgrades)],
        ['', 'Wrong upgrades (must be 0)', String(m.wrongUpgrades.length)],
        ['', 'Missed or partial upgrades', String(m.missedUpgrades.length)],
        ['', 'Conflicts caught', share(m.conflicts)],
        ['', 'Conflicts raised by mistake', String(m.falseConflicts.length)],
        ['', 'Quotes not found in their source (must be 0)', String(m.invented.length)],
      ] : [['Answer merge (merge_cases.csv)', 'Skipped', merge.text]]),
      ...(d ? [
        ['Scope drift (drift_pairs.csv)', 'Drift found (recall)', share(d.recall)],
        ['', 'False flags', String(d.falseFlags.length)],
        ['', 'No-drift pairs with a false alarm', share(d.falseAlarmPairs)],
        ['', 'Flag quotes not in the later message (must be 0)', String(d.quotesNotFound.reduce((n, x) => n + x.count, 0))],
      ] : [['Scope drift (drift_pairs.csv)', 'Skipped', drift.text]]),
    ]),
    '## Survey labels per type',
    mdTable(['Metric', ...types.map((t) => PROJECT_TYPE_LABELS[t])], metricNames.map((k) => [k, ...types.map((t) => values[t][k])])),
    '## Type detection per type, all survey requests',
    mdTable(['Type', 'Detected correctly'], Object.entries(q.byType).map(([t, x]) => [PROJECT_TYPE_LABELS[t], share(x)])),
    `## Disagreements: survey labels (${s.disagreements.length})`,
    table(['Type', 'Request', 'Item', 'Expected', 'Tool'], types.flatMap((t) =>
      report.byType[t].disagreements.map((x) => [PROJECT_TYPE_LABELS[t], x.id, x.item, x.expected, x.got]))),
    ...s.invented.map((x) => `${x.id} ${x.item}: invented quote`),
    ...failures(s.failed),
    `## Disagreements: type detection (${q.mismatches.length})`,
    table(['Request', 'Expected type', 'Tool detected'], q.mismatches.map((x) => [x.id, x.expected, x.got])),
    ...failures(q.failed),
    '## Edge cases, not client requests',
    'The tool should not invent a brief. Any confirmed or unclear item counts as an invented brief.',
    table(['Request', 'Result', 'Tool detected', 'Confirmed', 'Unclear'], q.edgeCases.map((e) =>
      [e.id, e.inventedBrief ? 'brief invented' : 'no brief invented', e.detected, listOr(e.confirmed, (x) => x), listOr(e.unclear, (x) => x)])),
    ...(m ? [
      `## Disagreements: answer merge (${m.disagreements.length})`,
      table(['Case', 'Item', 'Before', 'Expected', 'Tool', 'Tool source'], m.disagreements.map((x) => [x.id, x.item, x.before, x.expected, x.got, x.source || 'none'])),
      ...failures(m.failed),
    ] : []),
    ...(d ? [
      `## Disagreements: scope drift (${d.missed.length + d.falseFlags.length})`,
      table(['Pair', 'Expected', 'Tool'], [...d.missed.map((x) => [x.id, x.type, x.got]), ...d.falseFlags.map((x) => [x.id, 'no such flag', x.type])]),
      ...failures(d.failed),
    ] : []),
  ].join('\n\n')}\n`;
}

/** Ids, types, item ids and counts only: never request text (CLAUDE.md rule 6). */
export function renderSurveyRequestsConsole(s) {
  return [
    `Survey type detection, ${HELD_OUT}: evals/data/survey_requests.csv (offline rules only)`,
    `  Type detection accuracy: ${share(s.detection)}, ${s.scored}/${s.requests} requests scored, edge cases not counted`,
    ...Object.entries(s.byType).map(([type, r]) => `    ${typeName(type)}: ${share(r)}`),
    `Type mismatches: ${s.mismatches.length}`,
    ...s.mismatches.map((m) => `  ${m.id}  expected ${m.expected}, tool detected ${m.got}`),
    'Edge cases, not client requests (the tool should not invent a brief):',
    ...s.edgeCases.map((e) => `  ${e.id}  ${e.inventedBrief ? 'brief invented' : 'no brief invented'}: detected ${e.detected}, `
      + `confirmed: ${listOr(e.confirmed, (x) => x)}; unclear: ${listOr(e.unclear, (x) => x)}`),
    ...s.failed.map((f) => `  ${f.id}  FAILED: ${f.error}`),
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Answer merge cases (evals/data/merge_cases.csv, task P3). One row = one item after one reply:
//   id, type, request, reply, item, expected_status_after, expected_source
// type: the checklist to use (website, mobile_app, ...); blank = detect from the request.
// expected_status_after: confirmed | unclear | missing | unverified, or "conflict" (the item keeps its confirmed
// status and holds an open conflict). expected_source: request | reply, or blank when the item has no quote.
// Always offline (rule-based analyse + rule-based reply labeller): the merge never calls a model.
// ---------------------------------------------------------------------------------------------------------------
export const MERGE_COLUMNS = ['id', 'type', 'request', 'reply', 'item', 'expected_status_after', 'expected_source'];
export const MERGE_MISSING_NOTE = 'evals/data/merge_cases.csv not found, so the merge eval was skipped. '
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
    'Answer merge cases (evals/data/merge_cases.csv, offline rules only)',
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

// ---------------------------------------------------------------------------------------------------------------
// Scope drift pairs (evals/data/drift_pairs_dev.csv and evals/data/drift_pairs.csv, task P4). One row = one expected flag:
//   id, type, agreed_request, later_message, expected_flag_type, expected_quote
// Rows with the same id are one pair (same request and message). expected_flag_type: new_request | changed_value |
// removed | already_covered, or "none" for a pair with no drift (one row, blank quote). "removed" matches only a
// changed_value of the kind removed; "changed_value" matches any changed_value (a new value, removed, was_excluded). expected_quote: a part of the later
// message the flag should quote; a tool flag matches when one quote contains the other (after normalising).
// type: the checklist (website, ...); blank = detect. The agreed brief is the offline analysis of agreed_request.
// Always offline: the drift check never calls a model.
// ---------------------------------------------------------------------------------------------------------------
export const DRIFT_COLUMNS = ['id', 'type', 'agreed_request', 'later_message', 'expected_flag_type', 'expected_quote'];
export const DRIFT_EXPECTED_TYPES = ['new_request', 'changed_value', 'removed', 'already_covered', 'none'];
const driftMissingNote = ({ name, label }) => `evals/data/${name} not found, so the ${label}, was skipped. `
  + `Add it with the columns ${DRIFT_COLUMNS.join(', ')} to run it.`;
const DRIFT_TYPES = new Set(['new_request', 'changed_value', 'removed']);
/** Does a tool flag satisfy an expected flag type? */
const flagIs = (f, type) => (type === 'removed' ? f.type === 'changed_value' && f.change === 'removed' : f.type === type);
const isDriftFlag = (f) => f.type === 'new_request' || f.type === 'changed_value';

/** @returns {{id: string, type: string, agreedRequest: string, laterMessage: string, expected: {type: string, quote: string}[]}[] | null} */
export function loadDriftRows(file = DRIFT_SETS.dev.file) {
  if (!fs.existsSync(file)) return null;
  const base = path.basename(file);
  const records = parseCsvObjects(fs.readFileSync(file, 'utf8'));
  const header = records.length ? Object.keys(records[0]) : DRIFT_COLUMNS;
  const missing = DRIFT_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`${base} is missing the columns: ${missing.join(', ')}.`);
  const pairs = new Map();
  for (const r of records) {
    const row = Object.fromEntries(DRIFT_COLUMNS.map((c) => [c, String(r[c] ?? '').trim()]));
    const expectedType = row.expected_flag_type.toLowerCase();
    if (!DRIFT_EXPECTED_TYPES.includes(expectedType)) {
      throw new Error(`${base} row ${row.id}: expected_flag_type must be one of ${DRIFT_EXPECTED_TYPES.join(', ')}.`);
    }
    if (!pairs.has(row.id)) {
      pairs.set(row.id, { id: row.id, type: row.type, agreedRequest: row.agreed_request, laterMessage: String(r.later_message ?? ''), expected: [] });
    }
    const pair = pairs.get(row.id);
    if (pair.agreedRequest !== row.agreed_request || pair.laterMessage.trim() !== row.later_message) {
      throw new Error(`${base} rows with id ${row.id} must share agreed_request and later_message.`);
    }
    if (expectedType !== 'none') pair.expected.push({ type: expectedType, quote: row.expected_quote });
  }
  return [...pairs.values()];
}

const sameQuote = (toolQuote, expected) => {
  if (!expected) return true;
  const a = normalize(toolQuote).trim();
  const b = normalize(expected).trim();
  return a.includes(b) || b.includes(a);
};

/** Analyse the agreed request, check the later message, and record the flags. One failure does not stop the rest. */
export async function runDriftPairs(pairs) {
  const runs = [];
  for (const pair of pairs) {
    const run = { pair };
    try {
      if (pair.type && !PROJECT_TYPES.includes(pair.type)) throw new Error(`unknown type "${pair.type}"`);
      const brief = await analyze(pair.agreedRequest, { extractor: pickExtractor('fake', {}), ...(pair.type ? { projectType: pair.type } : {}) });
      const out = await checkDrift({
        requestText: pair.agreedRequest, projectType: brief.projectType, items: brief.items, replies: [], laterMessage: pair.laterMessage,
      });
      run.flags = out.flags.map((f) => ({ type: f.type, change: f.change, quote: f.quote, span: f.span }));
      // Must stay empty: every flag quote is an exact slice of the later message and passes the verifier.
      run.quotesNotFound = out.flags.filter((f) => pair.laterMessage.slice(f.span.start, f.span.end) !== f.quote
        || !verifyQuote(pair.laterMessage, f.quote).ok).length;
    } catch (err) {
      run.error = `${err.name}: ${err.message}`;
    }
    runs.push(run);
  }
  return runs;
}

export function summarizeDrift(runs) {
  const scored = runs.filter((r) => !r.error);
  const found = (r, e) => r.flags.some((f) => flagIs(f, e.type) && sameQuote(f.quote, e.quote));
  const expectedDrift = scored.flatMap((r) => r.pair.expected.filter((e) => DRIFT_TYPES.has(e.type)).map((e) => ({ r, e })));
  const expectedCovered = scored.flatMap((r) => r.pair.expected.filter((e) => e.type === 'already_covered').map((e) => ({ r, e })));
  const falseFlags = scored.flatMap((r) => r.flags
    .filter((f) => isDriftFlag(f) && !r.pair.expected.some((e) => flagIs(f, e.type) && sameQuote(f.quote, e.quote)))
    .map((f) => ({ id: r.pair.id, type: f.change === 'removed' ? 'removed' : f.type })));
  const noDrift = scored.filter((r) => !r.pair.expected.some((e) => DRIFT_TYPES.has(e.type)));
  return {
    pairs: runs.length,
    scored: scored.length,
    recall: { n: expectedDrift.filter(({ r, e }) => found(r, e)).length, of: expectedDrift.length },
    missed: expectedDrift.filter(({ r, e }) => !found(r, e)).map(({ r, e }) => ({
      id: r.pair.id,
      type: e.type,
      got: (() => {
        const f = r.flags.find((x) => !flagIs(x, e.type) && sameQuote(x.quote, e.quote));
        if (!f) return 'nothing';
        return f.type === 'changed_value' && f.change !== 'value' ? `changed_value (${f.change})` : f.type;
      })(),
    })),
    falseFlags,
    falseAlarmPairs: { n: noDrift.filter((r) => r.flags.some(isDriftFlag)).length, of: noDrift.length },
    covered: { n: expectedCovered.filter(({ r, e }) => found(r, e)).length, of: expectedCovered.length },
    quotesNotFound: scored.filter((r) => r.quotesNotFound).map((r) => ({ id: r.pair.id, count: r.quotesNotFound })),
    failed: runs.filter((r) => r.error).map((r) => ({ id: r.pair.id, error: r.error })),
  };
}

/** Ids, flag types and counts only: never request or message text (CLAUDE.md rule 6). */
export function renderDriftConsole(s, title = 'Scope drift pairs (offline rules only)') {
  const lines = [
    ['Pairs', `${s.scored}/${s.pairs} scored${s.failed.length ? ` (failed: ${s.failed.map((f) => f.id).join(', ')})` : ''}`],
    ['Drift found (recall)', share(s.recall)],
    ['False flags', String(s.falseFlags.length)],
    ['No-drift pairs with a false alarm', share(s.falseAlarmPairs)],
    ['Already-in-brief points recognised', share(s.covered)],
    ['Flag quotes not in the later message (must be 0)', String(s.quotesNotFound.reduce((n, q) => n + q.count, 0))],
  ];
  const w = Math.max(...lines.map(([k]) => k.length));
  return [
    title,
    ...lines.map(([k, v]) => `  ${k.padEnd(w)}  ${v}`),
    ...(s.missed.length ? ['Missed:', ...s.missed.map((m) => `  ${m.id}  expected ${m.type}, tool gave ${m.got}`)] : []),
    ...(s.falseFlags.length ? ['False flags:', ...s.falseFlags.map((f) => `  ${f.id}  ${f.type}`)] : []),
    ...s.quotesNotFound.map((q) => `  ${q.id}  ${q.count} flag quote(s) not found in the later message`),
    ...s.failed.map((f) => `  ${f.id}  FAILED: ${f.error}`),
  ].join('\n');
}

/**
 * @param {{file: string, name: string, label: string}} set  one of DRIFT_SETS
 * @returns {Promise<{skipped: true, text: string} | {skipped: false, text: string, summary: object}>}
 */
export async function driftReport(set = DRIFT_SETS.dev) {
  const pairs = loadDriftRows(set.file);
  if (!pairs) return { skipped: true, text: driftMissingNote(set) };
  const summary = summarizeDrift(await runDriftPairs(pairs));
  return { skipped: false, text: renderDriftConsole(summary, `Scope drift, ${set.label}: evals/data/${set.name} (offline rules only)`), summary };
}

/** Both drift sets, development first; a missing file is skipped with a message. */
export async function driftReports(sets = DRIFT_SETS) {
  return [await driftReport(sets.dev), await driftReport(sets.heldout)];
}

/** An offline run asked for on the command line needs neither the key nor LLM_PROVIDER, so .env stays closed. */
export const needsEnvFile = (providerFlag) => (providerFlag ?? '').trim().toLowerCase() !== 'fake';

async function main() {
  const { values } = parseArgs({ options: { provider: { type: 'string' }, ids: { type: 'string' }, set: { type: 'string' }, title: { type: 'string' } } });
  if (needsEnvFile(values.provider)) {
    try {
      process.loadEnvFile(ENV_FILE);
    } catch {
      // No .env: use the process environment only.
    }
  }
  const provider = (values.provider ?? process.env.LLM_PROVIDER ?? '').trim().toLowerCase() || 'fake';
  const set = (values.set ?? 'all').trim().toLowerCase();
  if (!SETS.includes(set)) throw new Error(`Unknown set "${set}". Use ${SETS.join(', ')}.`);

  const main = set === 'all' || set === 'main' ? loadRows() : [];
  const types = set === 'all' || set === 'types' ? loadTypeRows() : [];
  const survey = set === 'all' || set === 'survey' ? loadTypeRows(TESTSET_SURVEY) : [];
  let wanted = null;
  if (values.ids !== undefined) {
    wanted = new Set(values.ids.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean));
    const unknown = [...wanted].filter((id) => ![...main, ...types, ...survey].some((r) => r.id.toUpperCase() === id));
    if (unknown.length) throw new Error(`Not in the test set: ${unknown.join(', ')}.`);
  }
  if (!['merge', 'drift'].includes(set) && ![main, types, survey].some((rows) => pick(rows, wanted).length)) throw new Error('No requests to run.');
  const { model } = pickExtractor(provider);

  const report = await runSet({ label: 'evals/data/testset.csv', all: main, wanted, provider, model, pin: true });
  if (report) {
    console.log(`${provider === 'fake' ? '' : '\n'}${renderConsole(report)}\n`);
    writeRun(report, '');
    const { file, skipped } = saveLatest(report, main.length);
    console.log(skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`);
    if (failedRun(report.summary)) process.exitCode = 1;
    console.log('');
  }

  const typeReport = await runSet({ label: 'evals/data/testset_types.csv', all: types, wanted, provider, model });
  if (typeReport) {
    typeReport.byType = summarizeByType(typeReport.runs);
    console.log(`${provider === 'fake' ? '' : '\n'}${renderTypesConsole(typeReport)}\n`);
    writeRun(typeReport, '_types');
    const { file, skipped } = saveLatest(typeReport, types.length, RESULTS, { name: 'LATEST_RESULTS_TYPES', render: renderTypesMarkdown });
    console.log(skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`);
    if (failedRun(typeReport.summary)) process.exitCode = 1;
  }

  const surveyReport = await runSet({ label: 'evals/data/testset_survey.csv', all: survey, wanted, provider, model });
  if (surveyReport) {
    surveyReport.byType = summarizeByType(surveyReport.runs);
    console.log(`${provider === 'fake' ? '' : '\n'}${renderTypesConsole(surveyReport, SURVEY_TITLE)}\n`);
    writeRun(surveyReport, '_survey');
    if (failedRun(surveyReport.summary)) process.exitCode = 1;
  }

  // Filled in below; --set survey writes the held-out sets to one file at the end.
  const heldOut = { title: values.title };
  if (set === 'all' || set === 'survey') {
    const requests = summarizeSurveyRequests(await runSurveyRequests(loadSurveyRequests()));
    console.log(`\n${renderSurveyRequestsConsole(requests)}`);
    if (requests.failed.length) process.exitCode = 1;
    heldOut.requests = requests;
  }

  if (['all', 'merge', 'survey'].includes(set)) {
    const merge = await mergeReport();
    heldOut.merge = merge;
    console.log(`\n${merge.text}`);
    if (!merge.skipped && (merge.summary.wrongUpgrades.length || merge.summary.invented.length || merge.summary.failed.length)) process.exitCode = 1;
  }

  if (['all', 'drift', 'survey'].includes(set)) {
    const drifts = set === 'survey' ? [await driftReport(DRIFT_SETS.heldout)] : await driftReports();
    heldOut.drift = drifts.at(-1);
    for (const drift of drifts) {
      console.log(`\n${drift.text}`);
      if (!drift.skipped && (drift.summary.quotesNotFound.length || drift.summary.failed.length)) process.exitCode = 1;
    }
  }

  if (set === 'survey' && surveyReport) {
    const { file, skipped } = saveLatest({ ...surveyReport, ...heldOut }, survey.length, RESULTS, { name: 'LATEST_RESULTS_SURVEY', render: renderSurveyMarkdown });
    console.log(`\n${skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Eval stopped: ${err.message}`);
    process.exitCode = 1;
  });
}
