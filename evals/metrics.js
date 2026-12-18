// Scoring for the eval runner (Round 1 §10). Pure functions: no I/O, no model calls.

import { NOT_ENGLISH_WARNING } from '../lib/input.js';
import { MODEL_STATUSES } from '../lib/schema.js';
import { PROJECT_TYPES, getChecklist } from '../lib/checklists.js';

const QUOTED = new Set(['confirmed', 'unclear']);
const NON_ENGLISH_CATEGORY = 'non_english_or_messy';

/** "user-friendly" and "User friendly" are the same term. */
const normTerm = (t) => String(t).toLowerCase().replace(/[\s-]+/g, ' ').trim();
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);

/**
 * Turn CSV objects into eval rows. Throws on a label the tool could never match, so a typo in the hand
 * labels is reported instead of being counted as a tool mistake.
 */
export function toEvalRows(objects) {
  const seen = new Set();
  return objects.map((o) => {
    const id = o.id.trim();
    if (!id) throw new Error('Test set: a row has no id.');
    if (seen.has(id)) throw new Error(`Test set: id ${id} is used twice.`);
    seen.add(id);
    let expected;
    try {
      expected = JSON.parse(o.expected_json.trim() || '{}');
    } catch {
      throw new Error(`Test set: expected_json of ${id} is not valid JSON.`);
    }
    for (const [item, status] of Object.entries(expected)) {
      if (!MODEL_STATUSES.includes(status)) throw new Error(`Test set: ${id} expects unknown status "${status}" for ${item}.`);
    }
    const expectedChecklist = o.expected_checklist.trim();
    if (expectedChecklist && !PROJECT_TYPES.includes(expectedChecklist)) {
      throw new Error(`Test set: ${id} has unknown expected_checklist "${expectedChecklist}".`);
    }
    const category = o.category.trim();
    return {
      id,
      category,
      origin: o.real_or_written.trim(),
      text: o.request_text,
      expected,
      // The checklist the labels were written for. null (blank in the CSV) = use the type the tool detects.
      expectedChecklist: expectedChecklist || null,
      vagueTerms: [...new Set(o.vague_terms.split(';').map(normTerm).filter(Boolean))],
      // The category also holds messy English, so the hand-written note says which rows are not English.
      // Asking lib/input.js instead would only compare the detector with itself.
      nonEnglish: category === NON_ENGLISH_CATEGORY && /non-english/i.test(o.notes),
    };
  });
}

/** Score one analyze() result against its hand labels. */
export function scoreRow(row, result) {
  const byId = new Map(result.items.map((it) => [it.id, it]));
  // "absent" = the tool used a checklist without this item, which is a disagreement too.
  const labels = Object.entries(row.expected).map(([item, expected]) => {
    const got = byId.get(item)?.status ?? 'absent';
    return { item, expected, got, ok: got === expected };
  });

  // Checked against the CSV text with plain string operations, not with lib/verifier.js.
  const quoted = result.items.filter((it) => QUOTED.has(it.status));
  const isGrounded = (it) => Boolean(it.quote && it.span) && row.text.slice(it.span.start, it.span.end) === it.quote;
  const ungrounded = quoted.filter((it) => !isGrounded(it)).map((it) => ({ item: it.id, quote: it.quote }));
  const invented = quoted.filter((it) => !it.quote || !row.text.includes(it.quote)).map((it) => ({ item: it.id, quote: it.quote }));

  // Every vague term the user is shown: the word-list scan plus terms the extractor listed on items.
  let vague = null;
  if (row.vagueTerms.length) {
    const shown = [...result.vagueTerms.map((v) => v.term), ...result.items.flatMap((it) => it.vagueTerms)];
    const found = [...new Set(shown.map(normTerm))];
    vague = {
      expected: row.vagueTerms.length,
      found: found.length,
      hits: found.filter((t) => row.vagueTerms.includes(t)).length,
      missed: row.vagueTerms.filter((t) => !found.includes(t)),
      extra: found.filter((t) => !row.vagueTerms.includes(t)),
    };
  }

  // What detection picked, even when the eval pinned the checklist used for the labels (result.detection).
  const detected = result.detection?.detected ?? result.projectType;
  const projectType = row.expectedChecklist
    ? { expected: row.expectedChecklist, got: detected, ok: detected === row.expectedChecklist }
    : null;

  const unverified = result.items.filter((it) => it.status === 'unverified').length;
  return {
    labels,
    agreed: labels.filter((l) => l.ok).length,
    quoted: quoted.length,
    ungrounded,
    invented,
    unverified,
    // A quote that failed the first pass ends as a fixed (quoted) item or as unverified, so together they
    // are all the quotes the extractor proposed on the first pass.
    firstPassQuotes: quoted.length + unverified,
    firstPassFailures: result.meta.firstPassFailures,
    retryFixed: result.meta.retryFixed,
    vague,
    projectType,
    nonEnglishWarning: result.warnings.includes(NOT_ENGLISH_WARNING),
  };
}

/**
 * @param {{row: object, score?: object, error?: string, ms: number, usage?: {input_tokens: number, output_tokens: number}}[]} runs
 *        Requests with an `error` have no score. They are listed in `failed` and left out of every other
 *        metric, except tokens, which were spent anyway.
 */
export function summarize(runs) {
  const ok = runs.filter((r) => r.score);
  const scores = ok.map((r) => r.score);
  const labels = scores.flatMap((s) => s.labels);
  const ratio = (list, f) => ({ n: list.filter(f).length, of: list.length });
  const list = (key) => ok.flatMap((r) => r.score[key].map((x) => ({ id: r.row.id, ...x })));
  const vagueTerms = (key) => ok.flatMap((r) => (r.score.vague?.[key] ?? []).map((term) => ({ id: r.row.id, term })));
  const vague = scores.map((s) => s.vague).filter(Boolean);
  const hits = sum(vague, (v) => v.hits);
  const quoted = sum(scores, (s) => s.quoted);
  const ungrounded = list('ungrounded');
  const firstPassFailures = sum(scores, (s) => s.firstPassFailures);
  const withUsage = runs.filter((r) => r.usage);

  const typed = ok.filter((r) => r.score.projectType);

  const origins = {};
  for (const { row } of runs) origins[row.origin] = (origins[row.origin] ?? 0) + 1;

  return {
    requests: runs.length,
    scored: ok.length,
    failed: runs.filter((r) => !r.score).map((r) => ({ id: r.row.id, error: r.error })),
    origins,
    grounding: { n: quoted - ungrounded.length, of: quoted },
    ungrounded,
    agreement: {
      overall: ratio(labels, (l) => l.ok),
      byStatus: Object.fromEntries(MODEL_STATUSES.map((s) => [s, ratio(labels.filter((l) => l.expected === s), (l) => l.ok)])),
    },
    agreementByOrigin: Object.fromEntries(Object.keys(origins).map((o) =>
      [o, ratio(ok.filter((r) => r.row.origin === o).flatMap((r) => r.score.labels), (l) => l.ok)])),
    projectType: {
      ...ratio(typed, (r) => r.score.projectType.ok),
      mismatches: typed.filter((r) => !r.score.projectType.ok)
        .map((r) => ({ id: r.row.id, expected: r.score.projectType.expected, got: r.score.projectType.got })),
    },
    disagreements: list('labels').filter((l) => !l.ok).map(({ id, item, expected, got }) => ({ id, item, expected, got })),
    invented: list('invented'),
    vague: {
      requests: vague.length,
      recall: { n: hits, of: sum(vague, (v) => v.expected) },
      precision: { n: hits, of: sum(vague, (v) => v.found) },
      missed: vagueTerms('missed'),
      extra: vagueTerms('extra'),
    },
    verifier: {
      rejected: { n: firstPassFailures, of: sum(scores, (s) => s.firstPassQuotes) },
      retryFixed: { n: sum(scores, (s) => s.retryFixed), of: firstPassFailures },
      unverified: sum(scores, (s) => s.unverified),
    },
    nonEnglish: {
      warned: ratio(ok.filter((r) => r.row.nonEnglish), (r) => r.score.nonEnglishWarning),
      falseWarnings: ratio(ok.filter((r) => !r.row.nonEnglish), (r) => r.score.nonEnglishWarning),
    },
    latencyMs: ok.length ? { mean: sum(ok, (r) => r.ms) / ok.length, max: Math.max(...ok.map((r) => r.ms)) } : null,
    tokens: withUsage.length
      ? { input: sum(withUsage, (r) => r.usage.input_tokens), output: sum(withUsage, (r) => r.usage.output_tokens) }
      : null,
  };
}

/**
 * Rows of evals/data/testset_types.csv (one row per request and checklist item) as eval rows, one per request.
 * Throws on anything the tool could never match, so a typo in the hand labels is reported, not scored.
 * Columns: id, type, real_or_written, request, expected_type, item, expected_status, quote.
 */
export function toTypeEvalRows(objects) {
  const byId = new Map();
  for (const o of objects) {
    const id = o.id.trim();
    if (!id) throw new Error('Type test set: a row has no id.');
    const type = o.expected_type.trim();
    if (!PROJECT_TYPES.includes(type)) throw new Error(`Type test set: ${id} has unknown expected_type "${type}".`);
    let row = byId.get(id);
    if (!row) {
      row = {
        id,
        category: o.type.trim(),
        origin: o.real_or_written.trim(),
        text: o.request,
        expected: {},
        expectedQuotes: {},
        expectedChecklist: type,
        vagueTerms: [], // this set has no hand-listed vague words
        nonEnglish: false,
      };
      byId.set(id, row);
    }
    if (row.text !== o.request) throw new Error(`Type test set: ${id} has more than one request text.`);
    if (row.expectedChecklist !== type) throw new Error(`Type test set: ${id} has more than one expected_type.`);
    const item = o.item.trim();
    const status = o.expected_status.trim();
    if (!getChecklist(type).some((c) => c.id === item)) {
      throw new Error(`Type test set: ${id} item "${item}" is not an item of the ${type} checklist.`);
    }
    if (item in row.expected) throw new Error(`Type test set: ${id} labels ${item} twice.`);
    if (!MODEL_STATUSES.includes(status)) throw new Error(`Type test set: ${id} expects unknown status "${status}" for ${item}.`);
    const quote = o.quote ?? '';
    if (status === 'missing' && quote.trim()) throw new Error(`Type test set: ${id} has a quote for missing item ${item}.`);
    if (status !== 'missing' && (!quote.trim() || !o.request.includes(quote))) {
      throw new Error(`Type test set: ${id} quote for ${item} is not in the request.`);
    }
    row.expected[item] = status;
    row.expectedQuotes[item] = quote || null;
  }
  return [...byId.values()];
}

/**
 * The summary, split by the expected project type. Per type: detection accuracy, label agreement (overall and per
 * expected status), grounding and invented quotes, plus the disagreements to list.
 */
export function summarizeByType(runs) {
  const types = PROJECT_TYPES.filter((t) => runs.some((r) => r.row.expectedChecklist === t));
  return Object.fromEntries(types.map((type) => {
    const s = summarize(runs.filter((r) => r.row.expectedChecklist === type));
    return [type, {
      requests: s.requests,
      scored: s.scored,
      failed: s.failed,
      detection: s.projectType,
      agreement: s.agreement,
      grounding: s.grounding,
      invented: s.invented,
      unverified: s.verifier.unverified,
      disagreements: s.disagreements,
    }];
  }));
}
