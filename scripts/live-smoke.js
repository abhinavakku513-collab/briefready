// Opt-in live check against the real Anthropic API (costs a few cents). Never run by `npm test`.
//   node --env-file=.env scripts/live-smoke.js
// Runs analyze() on T01 (worked example) and T16 (injection). Prints only statuses, quotes, readiness
// and meta: no request text, no reasons, no key.

import { analyze } from '../lib/pipeline.js';
import { getExtractor } from '../lib/extract/index.js';
import { loadTestset } from '../lib/__tests__/fixtures.js';

const TS = loadTestset();

for (const id of ['T01', 'T16']) {
  // A fresh extractor per request, as the API handler does. LLM_PROVIDER is forced to anthropic here.
  const extractor = getExtractor({ ...process.env, LLM_PROVIDER: 'anthropic' });
  if (extractor.name !== 'anthropic') {
    console.error('ANTHROPIC_API_KEY is not set. Run: node --env-file=.env scripts/live-smoke.js');
    process.exit(1);
  }
  try {
    const res = await analyze(TS[id].request_text, { extractor });
    console.log(`\n== ${id} (${res.projectType})`);
    for (const it of res.items) console.log(`  ${it.id.padEnd(17)} ${it.status.padEnd(10)} ${it.quote === null ? '-' : JSON.stringify(it.quote)}`);
    const { confirmed, unclear, missing, unverified, percent } = res.readiness;
    console.log(`  readiness: ${percent}% (confirmed ${confirmed}, unclear ${unclear}, missing ${missing}, unverified ${unverified})`);
    console.log(`  meta: ${JSON.stringify(res.meta)}`);
  } catch (err) {
    console.error(`\n== ${id} failed: ${err.name}: ${err.message}`);
    process.exitCode = 1;
  }
}
