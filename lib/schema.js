// Model output schema (ARCHITECTURE §2, CLAUDE.md rule 3). The model answers only through the
// `record_brief_items` tool; this module is the server-side second layer that validates that answer.
//
// The model may only say confirmed | unclear | missing. "unverified" is assigned by the pipeline
// after the verifier fails twice, never by the model.

import { z } from 'zod';
import { PROJECT_TYPES } from './checklists.js';

export const STATUSES = ['confirmed', 'unclear', 'missing', 'unverified'];
export const MODEL_STATUSES = ['confirmed', 'unclear', 'missing'];
export const MISSING_REASON = 'Not mentioned in the request.';
export const MAX_REASON = 300;

export const ModelItem = z.object({
  id: z.string(),
  status: z.enum(MODEL_STATUSES),
  quote: z.string().nullable(),
  reason: z.string().max(MAX_REASON),
  vague_terms: z.array(z.string()).default([]),
});

export const ModelOutput = z.object({ items: z.array(ModelItem) });

// Only the outer shape. Items are checked one by one so a single bad entry does not discard the rest.
const Envelope = z.object({ items: z.array(z.unknown()) });

export class SchemaError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'SchemaError';
    this.issues = issues;
  }
}

/**
 * Validate the model's tool input and line it up with the checklist.
 * - invalid entries (bad status such as "unverified", reason too long, wrong types) are dropped
 * - ids not in the checklist are dropped; the first valid entry per id wins
 * - checklist ids with no valid entry become missing
 * - missing items always have quote null
 * @param {unknown} raw  tool input object (or its JSON string)
 * @param {{id: string}[]} checklist
 * @returns {{id: string, status: 'confirmed'|'unclear'|'missing', quote: string|null, reason: string, vague_terms: string[]}[]}
 *          one per checklist id, in checklist order
 * @throws {SchemaError} when raw is not an object with an `items` array
 */
export function parseModelOutput(raw, checklist) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new SchemaError('Model output is not valid JSON.');
    }
  }
  const env = Envelope.safeParse(data);
  if (!env.success) throw new SchemaError('Model output must be an object with an items array.', env.error.issues);

  const known = new Set(checklist.map((c) => c.id));
  const byId = new Map();
  for (const entry of env.data.items) {
    const r = ModelItem.safeParse(entry);
    if (!r.success) continue;
    const it = r.data;
    if (!known.has(it.id) || byId.has(it.id)) continue;
    byId.set(it.id, it.status === 'missing' ? { ...it, quote: null } : it);
  }

  return checklist.map(
    (c) => byId.get(c.id) ?? { id: c.id, status: 'missing', quote: null, reason: MISSING_REASON, vague_terms: [] },
  );
}

// Hand-written JSON schema for the Anthropic tool, mirroring ModelOutput.
// strict: true requires every property listed in `required` and additionalProperties: false.
// String length limits are stated in the description rather than as maxLength, which strict
// mode may not accept; zod enforces MAX_REASON on the server.
export const MODEL_TOOL = {
  name: 'record_brief_items',
  description:
    'Record one entry per checklist item for the client request. Use only the checklist ids you were given.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'A checklist id, exactly as given.' },
            status: { type: 'string', enum: MODEL_STATUSES },
            quote: {
              type: ['string', 'null'],
              description:
                'The shortest exact phrase from the client request, copied character for character. No ellipsis, no paraphrase. null when status is missing.',
            },
            reason: {
              type: 'string',
              description: `One sentence (at most ${MAX_REASON} characters) explaining the status.`,
            },
            vague_terms: {
              type: 'array',
              items: { type: 'string' },
              description: 'Vague words inside the quote (for example "modern", "quickly"). Empty if none.',
            },
          },
          required: ['id', 'status', 'quote', 'reason', 'vague_terms'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
};

// Optional checklist override in the analyze request (Round 3, improvement 2). null or absent = detect the type.
export const PROJECT_TYPE_ERROR = `projectType must be one of: ${PROJECT_TYPES.join(', ')}.`;
export const ProjectTypeOverride = z.enum(PROJECT_TYPES, { error: PROJECT_TYPE_ERROR }).nullable().optional();

/** @returns {{ok: true, value: string|null} | {ok: false, error: string}} */
export function parseProjectType(value) {
  const r = ProjectTypeOverride.safeParse(value);
  return r.success ? { ok: true, value: r.data ?? null } : { ok: false, error: PROJECT_TYPE_ERROR };
}
