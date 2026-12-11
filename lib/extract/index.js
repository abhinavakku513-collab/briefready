// Chooses the extractor from the environment (server only; never import this from web/).
// An extractor is {name, model, usedFallback, fallbackNote?, extract({text, checklist}),
// retry({text, checklist, failures})}; both functions resolve to raw ModelOutput-shaped data.

import { extractFake } from './fake.js';
import { createAnthropicExtractor } from './anthropic.js';

// Same value as ANTHROPIC_MODEL in .env.example; used only when the variable is unset.
export const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-5-5';

function offline({ usedFallback = false, fallbackNote } = {}) {
  return {
    name: 'fake',
    model: 'rule-based',
    usedFallback,
    ...(fallbackNote ? { fallbackNote } : {}),
    extract: extractFake,
    // The rule-based extractor only quotes verbatim slices, so a retry is just a re-run.
    retry: ({ text, checklist }) => extractFake({ text, checklist }),
  };
}

export function getExtractor(env = process.env) {
  const provider = String(env.LLM_PROVIDER ?? 'fake').trim().toLowerCase() || 'fake';
  if (provider === 'fake') return offline();
  if (provider === 'anthropic') {
    const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim();
    if (!apiKey) return offline({ usedFallback: true });
    const model = String(env.ANTHROPIC_MODEL ?? '').trim() || DEFAULT_ANTHROPIC_MODEL;
    return createAnthropicExtractor({ apiKey, model });
  }
  return offline({ usedFallback: true, fallbackNote: 'Unknown LLM_PROVIDER setting, using offline rule-based mode.' });
}
