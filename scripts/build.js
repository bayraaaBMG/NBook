// NBook static build (no dependencies): dist/ = public/ (pages, favicon) + src/ served at /src.
// Vercel runs this (vercel.json buildCommand) and serves dist/; /api functions are deployed from
// api/ separately. Nothing is transformed, so dist/ is byte-identical to the sources.
// Usage: node scripts/build.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });
fs.cpSync(path.join(ROOT, 'src'), path.join(DIST, 'src'), { recursive: true });

let files = 0;
(function count(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? count(path.join(d, e.name)) : files++; })(DIST);
console.log(`dist/ ready: ${files} files`);
