// The analysis pipeline (ARCHITECTURE §1 and §4). Returns exactly the 200 response of §3.
// Never logs the request text (CLAUDE.md rule 6).

import { checkInput } from './input.js';
import { looksLikeClientRequest, NOT_A_REQUEST_ERROR } from './clientRequest.js';
import { getChecklist } from './checklists.js';
import { detectType } from './projectType.js';
import { parseModelOutput, parseProjectType, SchemaError } from './schema.js';
import { verifyItems } from './verifier.js';
import { findVagueTerms, ladderFor } from './vagueTerms.js';
import { buildQuestions } from './questions.js';
import { readiness } from './readiness.js';
import { looksLikeInjection } from './injection.js';
import { getExtractor } from './extract/index.js';

export const UNVERIFIED_WARNING = 'The model suggested a quote that is not in the request.';
export const FALLBACK_WARNING = 'No API key found, using offline rule-based mode.';
export const INJECTION_WARNING =
  'Part of the request looks like instructions to the tool. It was treated as client text only.';

export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputError';
  }
}

const QUOTED = new Set(['confirmed', 'unclear']);
const isFailure = (it) => QUOTED.has(it.status) && !it.verified;
const isPass = (it) => QUOTED.has(it.status) && it.verified;

/** One retry for the failing ids only; a retried item replaces the original only if it now verifies. */
async function retryFailures(extractor, text, checklist, verified) {
  const failures = verified.filter(isFailure);
  if (!failures.length) return { items: verified, firstPassFailures: 0, retryFixed: 0 };
  let retried = [];
  try {
    const raw = await extractor.retry({ text, checklist, failures: failures.map((f) => ({ id: f.id, quote: f.quote ?? null })) });
    retried = verifyItems(text, parseModelOutput(raw, checklist));
  } catch (err) {
    if (!(err instanceof SchemaError)) throw err; // provider errors surface as 502; bad retry output just fixes nothing
  }
  const failIds = new Set(failures.map((f) => f.id));
  let retryFixed = 0;
  const items = verified.map((it) => {
    if (!failIds.has(it.id)) return it;
    const r = retried.find((x) => x.id === it.id);
    if (r && isPass(r)) { retryFixed += 1; return r; }
    return it;
  });
  return { items, firstPassFailures: failures.length, retryFixed };
}

/** Vague terms inside the span ∪ model-listed terms that really occur (as whole words) in the request. */
function itemVagueTerms(it, textVague, text) {
  const inSpan = it.span ? textVague.filter((v) => v.start >= it.span.start && v.end <= it.span.end).map((v) => v.term) : [];
  const listed = (it.vague_terms ?? [])
    .map((t) => String(t).toLowerCase().trim())
    .filter((t) => t && new RegExp(`(?<![\\p{L}\\p{N}_-])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'iu').test(text));
  return [...new Set([...inSpan, ...listed])];
}

function finalItem(it, entry, textVague, text) {
  const unverified = isFailure(it);
  const status = unverified ? 'unverified' : it.status;
  const quoted = QUOTED.has(status);
  const vagueTerms = itemVagueTerms(quoted ? it : { ...it, span: null }, textVague, text);
  return {
    id: it.id,
    label: entry.label,
    status,
    quote: quoted ? it.quote : null,
    span: quoted ? it.span : null,
    reason: it.reason,
    vagueTerms,
    ladder: [...new Set(vagueTerms.flatMap((t) => ladderFor(t)))],
    warning: unverified ? UNVERIFIED_WARNING : null,
  };
}

/**
 * @param {string} text  the pasted request
 * @param {{extractor?: ReturnType<typeof getExtractor>, maxWords?: number, projectType?: string|null}} [opts]
 *        projectType: the user's choice of checklist; it wins over detection. null or absent = detect.
 * @throws {InputError} empty / too long input, text that is not a client request, or a projectType that is not a known type (API → 400)
 * @throws {SchemaError} unusable first-pass model output
 */
export async function analyze(text, { extractor, maxWords, projectType: chosen } = {}) {
  const t0 = Date.now();
  const input = checkInput(text, maxWords ? { maxWords } : undefined);
  if (!input.ok) throw new InputError(input.error);
  if (!looksLikeClientRequest(text)) throw new InputError(NOT_A_REQUEST_ERROR);
  const override = parseProjectType(chosen);
  if (!override.ok) throw new InputError(override.error);
  const ex = extractor ?? getExtractor();

  const detected = detectType(text);
  const projectType = override.value ?? detected.type;
  const checklist = getChecklist(projectType);
  const first = verifyItems(text, parseModelOutput(await ex.extract({ text, checklist }), checklist));
  const { items: checked, firstPassFailures, retryFixed } = await retryFailures(ex, text, checklist, first);

  const textVague = findVagueTerms(text);
  const entries = new Map(checklist.map((c) => [c.id, c]));
  const items = checked.map((it) => finalItem(it, entries.get(it.id), textVague, text));

  const warnings = [...input.warnings];
  if (ex.fallbackNote) warnings.push(ex.fallbackNote);
  else if (ex.usedFallback) warnings.push(FALLBACK_WARNING);
  if (looksLikeInjection(text)) warnings.push(INJECTION_WARNING);

  return {
    requestText: text,
    projectType,
    // The reasons are slices of the request that passed verifyQuote (lib/projectType.js).
    detection: { detected: detected.type, overridden: projectType !== detected.type, reasons: detected.reasons },
    items,
    vagueTerms: textVague,
    questions: buildQuestions(items, checklist),
    readiness: readiness(items),
    warnings,
    meta: {
      provider: ex.name,
      model: ex.model,
      firstPassFailures,
      retryFixed,
      unverified: items.filter((i) => i.status === 'unverified').length,
      latencyMs: Date.now() - t0,
    },
  };
}
