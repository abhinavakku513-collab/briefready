// Placeholder local server. Replaced in prompt P4 (see prompts/CLAUDE_CODE_PROMPTS.md).
import http from 'node:http';

const PORT = Number(process.env.PORT || 8787);
http
  .createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/health') return res.end(JSON.stringify({ ok: true }));
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not found' }));
  })
  .listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
