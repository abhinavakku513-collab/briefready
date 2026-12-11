// Chooses the extractor from the environment (server only; never import this from web/).
// An extractor is {name, model, usedFallback, fallbackNote?, extract({text, checklist}),
// retry({text, checklist, failures})}; both functions resolve to raw ModelOutput-shaped data.

import { extractFake } from './fake.js';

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
    if (!String(env.ANTHROPIC_API_KEY ?? '').trim()) return offline({ usedFallback: true });
    throw new Error('The anthropic extractor is not implemented yet (added in P3).');
  }
  return offline({ usedFallback: true, fallbackNote: 'Unknown LLM_PROVIDER setting, using offline rule-based mode.' });
}
