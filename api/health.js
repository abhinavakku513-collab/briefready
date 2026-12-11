// GET /api/health → {ok, provider, model, offline}. Plain Node (req, res), like api/analyze.js.
// Builds an extractor only to read its name and model; that makes no network call.

import { getExtractor } from '../lib/extract/index.js';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end(JSON.stringify({ error: 'Use GET.' }));
  }
  const ex = getExtractor();
  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, provider: ex.name, model: ex.model, offline: ex.name === 'fake' }));
}
