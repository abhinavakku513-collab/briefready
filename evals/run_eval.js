// Evaluation runner: the hand-labelled test set vs the tool (docs/TESTING.md §1, Round 1 §10).
//   node evals/run_eval.js [--provider fake|anthropic] [--ids T01,T06]
// --provider defaults to LLM_PROVIDER from .env, then fake. anthropic makes real, billed API calls.
// Writes evals/runs/<timestamp>_<provider>.json (git-ignored, has request text) and, for a run over the whole
// test set, evals/LATEST_RESULTS_<provider>.md (committed). The console and that file show ids, counts and vague
// words, never request text or quotes (CLAUDE.md rule 6).

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { analyze } from '../lib/pipeline.js';
import { getExtractor } from '../lib/extract/index.js';
import { parseCsvObjects } from './csv.js';
import { scoreRow, summarize, toEvalRows } from './metrics.js';

const EVALS = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(EVALS, '..', '.env');
const TESTSET = path.join(EVALS, 'testset.csv');
const RUNS_DIR = path.join(EVALS, 'runs');
const PROVIDERS = ['fake', 'anthropic'];
const TARGET_REQUESTS = 20; // docs/TESTING.md §1

export function loadRows(file = TESTSET) {
  return toEvalRows(parseCsvObjects(fs.readFileSync(file, 'utf8')));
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

/** Run every row in order. One failed request is recorded and does not stop the others. */
export async function runRows(rows, makeExtractor, onDone = () => {}) {
  const runs = [];
  for (const row of rows) {
    const extractor = makeExtractor();
    const run = { row };
    const t0 = performance.now();
    try {
      run.result = await analyze(row.text, { extractor });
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

/** [metric, value] pairs, shared by the console and the committed summary. */
function summaryLines(s) {
  return [
    ['Requests scored', `${s.scored}/${s.requests}${s.failed.length ? ` (failed: ${s.failed.map((f) => f.id).join(', ')})` : ''}`],
    ['Grounding rate (must be 100%)', share(s.grounding)],
    ['Invented quotes (must be 0)', s.invented.length ? `${s.invented.length}: ${listOr(s.invented, (x) => `${x.id} ${x.item}`)}` : '0'],
    ['Label agreement, overall', share(s.agreement.overall)],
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
  const summary = summaryLines(report.summary);
  const w = Math.max(...summary.map(([k]) => k.length));
  const { disagreements, failed, projectType } = report.summary;
  return [
    ...lines,
    '',
    `Summary (provider: ${report.provider}, model: ${report.model})`,
    ...summary.map(([k, v]) => `  ${k.padEnd(w)}  ${v}`),
    '',
    projectTypeLine(projectType),
    ...projectType.mismatches.map((m) => `  ${m.id}  expected ${m.expected}, tool used ${m.got}`),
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
    mdTable(['Metric', 'Result'], summaryLines(s)),
    '## Per request',
    mdTable(HEAD, report.runs.map(tableRow)),
    '## Project type',
    `${projectTypeLine(s.projectType)} (requests with an \`expected_checklist\`).`,
    ...(s.projectType.mismatches.length
      ? [
        mdTable(['Request', 'Expected checklist', 'Tool used'], s.projectType.mismatches.map((m) => [m.id, m.expected, m.got])),
        'Items the tool\'s checklist lacks are marked "absent" below and count as disagreements.',
      ]
      : []),
    '## Disagreements with the expected labels',
    s.disagreements.length
      ? mdTable(['Request', 'Item', 'Expected', 'Tool'], s.disagreements.map((d) => [d.id, d.item, d.expected, d.got]))
      : 'None.',
    ...reviewNotes(report.runs).map((note) => `**Note:** ${note}`),
  ];
  if (s.failed.length) sections.push('## Failed requests', mdTable(['Request', 'Error'], s.failed.map((f) => [f.id, f.error])));
  return `${sections.join('\n\n')}\n`;
}

/**
 * Write the committed summary, one file per provider so a run never overwrites the other provider's results.
 * A partial or fully failed run leaves the file alone and says why in `skipped`.
 * @returns {{file: string, skipped?: string}}
 */
export function saveLatest(report, totalRows, dir = EVALS) {
  const file = path.join(dir, `LATEST_RESULTS_${report.provider}.md`);
  if (report.summary.requests < totalRows) return { file, skipped: 'this run covers only part of the test set' };
  if (!report.summary.scored) return { file, skipped: 'every request failed' };
  fs.writeFileSync(file, renderMarkdown(report));
  return { file };
}

async function main() {
  try {
    process.loadEnvFile(ENV_FILE);
  } catch {
    // No .env: use the process environment only.
  }
  const { values } = parseArgs({ options: { provider: { type: 'string' }, ids: { type: 'string' } } });
  const provider = (values.provider ?? process.env.LLM_PROVIDER ?? '').trim().toLowerCase() || 'fake';

  const all = loadRows();
  let rows = all;
  if (values.ids !== undefined) {
    const wanted = new Set(values.ids.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    rows = all.filter((r) => wanted.has(r.id.toUpperCase()));
    const unknown = [...wanted].filter((id) => !all.some((r) => r.id.toUpperCase() === id));
    if (unknown.length) throw new Error(`Not in the test set: ${unknown.join(', ')}.`);
  }
  if (!rows.length) throw new Error('No requests to run.');

  const { model } = pickExtractor(provider);
  console.log(`Running ${rows.length} of ${all.length} requests (provider: ${provider}, model: ${model})\n`);
  const startedAt = new Date().toISOString();
  const runs = await runRows(rows, () => pickExtractor(provider), (run) => {
    if (provider !== 'fake') console.log(`  ${run.row.id} ${run.error ? 'failed' : 'done'} in ${ms(run.ms)} ms`);
  });
  const report = { startedAt, provider, model, summary: summarize(runs), runs };
  console.log(`${provider === 'fake' ? '' : '\n'}${renderConsole(report)}\n`);

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runFile = path.join(RUNS_DIR, `${startedAt.replaceAll(':', '-')}_${provider}.json`); // ":" is not allowed in Windows names
  fs.writeFileSync(runFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${path.relative(process.cwd(), runFile)}`);

  const { file, skipped } = saveLatest(report, all.length);
  console.log(skipped ? `${path.basename(file)} not updated: ${skipped}.` : `Wrote ${path.relative(process.cwd(), file)}`);

  const { summary } = report;
  if (summary.failed.length || summary.ungrounded.length || summary.invented.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Eval stopped: ${err.message}`);
    process.exitCode = 1;
  });
}
