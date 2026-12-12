// NBook production smoke test — read-only, no sign-in, nothing billable.
//   node tests/smoke.js [baseUrl]      (default https://nbook-topaz.vercel.app)
// Checks: pages respond, security headers, the deployed JS is the current one, and the paid
// API endpoints refuse unauthenticated calls without reaching any paid provider.
const BASE = (process.argv[2] || 'https://nbook-topaz.vercel.app').replace(/\/$/, '');
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failed++; };

(async () => {
  for (const p of ['/', '/editor', '/books', '/library', '/visual-studio', '/privacy', '/terms', '/book', '/read', '/author', '/admin', '/print']) {
    const r = await fetch(BASE + p, { redirect: 'manual' });
    ok(r.status === 200, `GET ${p} → ${r.status}`);
  }
  const cov = await fetch(BASE + '/api/cover?id=1&s=Q');
  ok(cov.status === 400, `/api/cover rejects bad input → ${cov.status}`);
  const js = await (await fetch(BASE + '/src/services/firebase/publish.js')).text();
  ok(!/private_key|service_account|BEGIN PRIVATE/.test(js), 'publishing module ships no secrets');
  const r = await fetch(BASE + '/editor.html', { redirect: 'manual' });
  ok(r.status === 308 && r.headers.get('location') === '/editor', `/editor.html → ${r.status} ${r.headers.get('location')}`);

  const h = (await fetch(BASE + '/')).headers;
  ok(h.get('x-frame-options') === 'DENY', 'X-Frame-Options: DENY');
  ok(h.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff');
  ok(h.get('referrer-policy') === 'strict-origin-when-cross-origin', 'Referrer-Policy');
  ok(/frame-ancestors 'none'/.test(h.get('content-security-policy') || ''), 'CSP enforced');
  ok(/max-age=0/.test(h.get('cache-control') || ''), 'HTML revalidated on every load: ' + h.get('cache-control'));

  const san = await fetch(BASE + '/src/shared/sanitize.js');
  ok(san.status === 200 && /NBookSanitize/.test(await san.text()), 'src/shared/sanitize.js deployed');
  const ed = await (await fetch(BASE + '/editor')).text();
  const sync = await (await fetch(BASE + '/src/editor/sync.js')).text();
  ok(/SYNC ENGINE/.test(sync) && /src\/shared\/sanitize\.js/.test(ed) && /src\/editor\/main\.js/.test(ed), 'editor is the current build');
  ok(/src\/services\/demo\/demo-store\.js/.test(ed) && /NBOOK_DEMO/.test(ed), 'editor has demo mode');
  const demo = await fetch(BASE + '/src/services/demo/demo-store.js');
  ok(demo.status === 200 && /NBookDemoStore/.test(await demo.text()), 'src/services/demo/demo-store.js deployed');
  for (const p of ['/src/styles/base.css', '/src/services/auth.js', '/src/services/catalog.js', '/favicon.svg']) {
    const res = await fetch(BASE + p); ok(res.status === 200, `GET ${p} → ${res.status}`);
  }
  for (const p of ['/package.json', '/tests/smoke.js', '/firebase/firestore.rules', '/api/_lib/auth.js', '/README.md']) {
    const res = await fetch(BASE + p, { redirect: 'manual' }); ok(res.status === 404, `source file not published: ${p} → ${res.status}`);
  }
  const home = await (await fetch(BASE + '/')).text();
  ok(/editor\?demo=1/.test(home) && !/3 сар үнэгүй|AI санал/.test(home), 'landing links the demo and has no fake promises');

  for (const [method, p, body] of [['POST', '/api/ai/complete', { action: 'chat', input: { prompt: 'x' } }], ['POST', '/api/tripo/generate', { mode: 'text', prompt: 'x' }], ['GET', '/api/tripo/status?taskId=abc']]) {
    const res = await fetch(BASE + p, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    ok([401, 503].includes(res.status) && !/key|sk-|Anthropic|Tripo API/i.test(JSON.stringify(j)), `${method} ${p} without token → ${res.status} ${j.error || ''}`);
  }
  const opt = await fetch(BASE + '/api/ai/complete', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  ok(!opt.headers.get('access-control-allow-origin'), 'no CORS allow-origin for foreign origins');

  // Storage: anonymous listing must never succeed. 404 = the bucket does not exist (Firebase
  // Storage not enabled — image uploads cannot work); 403 = rules deny as intended.
  const st = await fetch('https://firebasestorage.googleapis.com/v0/b/nbook-topaz.firebasestorage.app/o?prefix=users/smoke-probe/');
  ok(st.status !== 200, `anonymous Storage listing denied (${st.status})`);
  if (st.status === 404) console.log('INFO Storage bucket not found — image uploads are unavailable until Storage is enabled');

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
