// Local static server for E2E tests that mirrors the Vercel behaviour the app relies on:
// the same layout as the build (scripts/build.js): public/ at the site root, src/ at /src,
// cleanUrls (/editor → editor.html, /editor.html → 308 /editor) and the headers from
// vercel.json (incl. the CSP), so browser tests see the same policy as production.
// /api/* is not served here (the API has its own emulator tests in tests/api.test.js).
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 5173);
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };

function headersFor(urlPath) {
  const out = {};
  for (const rule of vercel.headers || []) {
    const re = new RegExp('^' + rule.source.replace(/\(\.\*\)/g, '(.*)') + '$');
    if (re.test(urlPath)) rule.headers.forEach((h) => { out[h.key] = h.value; });
  }
  // Local runs talk to the Firebase emulators; allow exactly those hosts on top of the
  // production policy (production itself never gets them).
  const csp = out['Content-Security-Policy'];
  if (csp) out['Content-Security-Policy'] = csp.replace('connect-src ', 'connect-src http://127.0.0.1:9099 http://127.0.0.1:8080 http://127.0.0.1:9199 ws://127.0.0.1:8080 ');
  return out;
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(u.pathname);
  if (p.includes('..') || p.startsWith('/api')) { res.writeHead(404); return res.end(); }
  if (p.endsWith('.html')) { res.writeHead(308, { Location: p.slice(0, -5).replace(/\/index$/, '/') + u.search }); return res.end(); }
  let file = p.startsWith('/src/') ? path.join(ROOT, p) : path.join(PUBLIC, p === '/' ? 'index.html' : p);
  if (!path.extname(file)) file += '.html';
  fs.readFile(file, (err, buf) => {
    const hs = headersFor(p);
    if (err) { res.writeHead(404, hs); return res.end('not found'); }
    res.writeHead(200, { ...hs, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log('NBook test server on http://127.0.0.1:' + PORT));
