// Local server: /api/analyze, /api/merge, /api/drift and /api/health through the same handlers Vercel runs, and every other GET
// served from web/dist (the `npm run build` output), with index.html as the fallback for unknown paths.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import analyzeHandlerDefault from '../api/analyze.js';
import healthHandlerDefault from '../api/health.js';
import mergeHandlerDefault from '../api/merge.js';
import driftHandlerDefault from '../api/drift.js';
import { getExtractor } from '../lib/extract/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST_DIR = path.join(ROOT, 'web', 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendText(res, status, text) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text);
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * Map a URL path to a file inside distDir, or null when the path tries to leave it.
 * The raw path is decoded first, so encoded "..%2f" segments are caught too.
 */
export function resolveStatic(distDir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const target = path.resolve(distDir, '.' + path.posix.sep + decoded.replace(/\\/g, '/'));
  const rel = path.relative(distDir, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return target;
}

function serveFile(req, res, file) {
  const ext = path.extname(file).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Vite puts content hashes in the names under assets/, so those can be cached. index.html and the files
  // copied from web/public/ keep their names, so they must not be.
  const hashed = path.basename(path.dirname(file)) === 'assets';
  res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file)
    .on('error', () => {
      if (!res.headersSent) sendText(res, 500, 'Could not read file.');
      else res.destroy();
    })
    .pipe(res);
}

function serveStatic(req, res, urlPath, distDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendText(res, 405, 'Method not allowed.');
  }
  const target = resolveStatic(distDir, urlPath);
  if (!target) return sendText(res, 404, 'Not found.');
  if (isFile(target)) return serveFile(req, res, target);
  const index = path.join(distDir, 'index.html');
  if (isFile(index)) return serveFile(req, res, index);
  return sendText(res, 404, 'Not found. Run `npm run build` to create web/dist.');
}

/**
 * @param {{analyzeHandler?: Function, mergeHandler?: Function, driftHandler?: Function, healthHandler?: Function,
 *          distDir?: string}} [opts]
 *        Handlers are injectable for tests; the defaults are the api/ files.
 */
export function createServer({
  analyzeHandler = analyzeHandlerDefault,
  mergeHandler = mergeHandlerDefault,
  driftHandler = driftHandlerDefault,
  healthHandler = healthHandlerDefault,
  distDir = DIST_DIR,
} = {}) {
  return http.createServer(async (req, res) => {
    // Use the raw path (not new URL(), which would normalise "/../" away before the traversal check).
    const urlPath = String(req.url ?? '/').split('?')[0].split('#')[0] || '/';
    try {
      if (urlPath === '/api/analyze') return await analyzeHandler(req, res);
      if (urlPath === '/api/merge') return await mergeHandler(req, res);
      if (urlPath === '/api/drift') return await driftHandler(req, res);
      if (urlPath === '/api/health') return await healthHandler(req, res);
      if (urlPath === '/api' || urlPath.startsWith('/api/')) return sendJson(res, 404, { error: 'Not found.' });
      return serveStatic(req, res, urlPath, distDir);
    } catch {
      // Handlers catch their own errors; this is a last guard. No details, no request text.
      if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
      else res.destroy();
    }
  });
}

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    process.loadEnvFile(envPath); // Node 20.12+; no dotenv dependency
  } catch {
    console.log('Could not load .env; using the process environment only.');
  }
}

const runDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly) {
  loadEnv();
  const port = Number(process.env.PORT || 8787);
  createServer().listen(port, () => {
    console.log(`BriefReady API on http://localhost:${port} (provider: ${getExtractor().name})`);
  });
}
