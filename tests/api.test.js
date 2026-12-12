// NBook — API security tests: Firebase ID token auth, per-user quotas/rate limits, Tripo
// ownership, method/CORS handling, Firestore rules for the server-only collections.
//
// Runs against the Firebase Emulator Suite (no real project, no real keys, no billing):
//   npm run test:api
// which is `firebase emulators:exec --only auth,firestore --project demo-nbook "node --test tests/api.test.js"`.
// The Anthropic and Tripo upstreams are stubbed via globalThis.fetch; dummy API keys exist only
// inside this test process so the handlers get past their "not_configured" check.
const test = require('node:test');
const assert = require('node:assert/strict');

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-nbook';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!AUTH_HOST || !FS_HOST) {
  console.error('These tests need the Firebase emulators — run: npm run test:api');
  process.exit(1);
}
delete process.env.VERCEL_ENV;
delete process.env.NBOOK_API_ALLOWED_UIDS;
delete process.env.NBOOK_API_REQUIRE_VERIFIED_EMAIL;

const { getAdmin } = require('../api/_lib/admin');
const aiHandler = require('../api/ai/complete');
const uploadHandler = require('../api/tripo/upload');
const generateHandler = require('../api/tripo/generate');
const statusHandler = require('../api/tripo/status');

// ── upstream stubs ──────────────────────────────────────────────────────────────────────────
const realFetch = globalThis.fetch;
const calls = { anthropic: 0, tripoUpload: 0, tripoGenerate: 0, tripoStatus: 0 };
let anthropicMode = 'ok'; // 'ok' | 'fail500'
let taskSeq = 0, fileSeq = 0;

function sse(events) {
  return events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join('');
}
function anthropicStream(text) {
  return sse([
    ['message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }],
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 3 } }],
    ['message_stop', {}],
  ]);
}
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('https://api.anthropic.com/')) {
    calls.anthropic++;
    if (anthropicMode === 'fail500') return json({ type: 'error', error: { type: 'api_error', message: 'secret upstream detail sk-ant-XXXX' } }, 500);
    return new Response(anthropicStream('Сайн уу'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }
  if (url === 'https://openapi.tripo3d.ai/v3/files') { calls.tripoUpload++; return json({ code: 0, data: { file_token: 'ft-' + (++fileSeq) } }); }
  if (url.startsWith('https://openapi.tripo3d.ai/v3/generation/')) { calls.tripoGenerate++; return json({ code: 0, data: { task_id: 'task-' + (++taskSeq) } }); }
  if (url.startsWith('https://openapi.tripo3d.ai/v3/tasks/')) {
    calls.tripoStatus++;
    return json({ code: 0, data: { task_id: url.split('/').pop(), status: 'running', progress: 10 } });
  }
  if (url.startsWith('https://covers.openlibrary.org/b/id/')) {
    calls.cover = (calls.cover || 0) + 1;
    if (url.includes('/404-')) return new Response('', { status: 404 });
    if (url.includes('/500-')) return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response(Buffer.from('JPEGDATA'), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  }
  if (url.includes('anthropic') || url.includes('tripo3d')) throw new Error('unexpected upstream URL in test: ' + url);
  return realFetch(input, init);
};

// ── helpers ─────────────────────────────────────────────────────────────────────────────────
function mockRes() {
  return {
    statusCode: 200, headers: {}, body: undefined, ended: false,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; this.ended = true; return this; },
    end() { this.ended = true; return this; },
  };
}
async function call(handler, { method = 'POST', token, body, query, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  const res = mockRes();
  await handler({ method, headers: h, body, query: query || {} }, res);
  return res;
}

let userN = 0;
async function makeUser({ verified = true } = {}) {
  const { auth } = getAdmin();
  const email = `u${Date.now()}_${++userN}@example.test`;
  const rec = await auth.createUser({ email, password: 'test-pass-123', emailVerified: verified });
  const r = await realFetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'test-pass-123', returnSecureToken: true }),
  });
  const j = await r.json();
  assert.ok(j.idToken, 'emulator sign-in failed: ' + JSON.stringify(j));
  return { uid: rec.uid, token: j.idToken };
}
function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function setLimits(o) { process.env.NBOOK_LIMITS_JSON = JSON.stringify(o); }

process.env.ANTHROPIC_API_KEY = 'test-dummy-not-a-real-key';
process.env.TRIPO_API_KEY = 'test-dummy-not-a-real-key';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]).toString('base64');

test.beforeEach(() => { delete process.env.NBOOK_LIMITS_JSON; });

// ── method / CORS ───────────────────────────────────────────────────────────────────────────
test('OPTIONS → 204 with no CORS allow headers; wrong method → 405', async () => {
  for (const [h, m] of [[aiHandler, 'POST'], [uploadHandler, 'POST'], [generateHandler, 'POST'], [statusHandler, 'GET']]) {
    const o = await call(h, { method: 'OPTIONS' });
    assert.equal(o.statusCode, 204);
    assert.equal(o.headers['access-control-allow-origin'], undefined);
    assert.equal(o.headers['cache-control'], 'no-store');
    const bad = await call(h, { method: m === 'POST' ? 'GET' : 'POST' });
    assert.equal(bad.statusCode, 405);
  }
});

// ── authentication ──────────────────────────────────────────────────────────────────────────
test('missing token → 401 on all four endpoints, no upstream call', async () => {
  const before = { ...calls };
  for (const [h, m] of [[aiHandler, 'POST'], [uploadHandler, 'POST'], [generateHandler, 'POST'], [statusHandler, 'GET']]) {
    const r = await call(h, { method: m, body: { action: 'chat', input: { prompt: 'x' } }, query: { taskId: 'task-1' } });
    assert.equal(r.statusCode, 401);
    assert.equal(r.body.error, 'unauthenticated');
    assert.match(r.headers['www-authenticate'], /^Bearer/);
  }
  assert.deepEqual(calls, before);
});

test('malformed / garbage / non-Bearer token → 401', async () => {
  for (const headers of [{ authorization: 'Bearer not-a-jwt' }, { authorization: 'Basic abc' }, { authorization: 'Bearer a.b.c' }]) {
    const r = await call(aiHandler, { headers, body: { action: 'chat', input: { prompt: 'x' } } });
    assert.equal(r.statusCode, 401, JSON.stringify(headers));
  }
});

test('expired token → 401 token_expired', async () => {
  const now = Math.floor(Date.now() / 1000);
  const { uid } = await makeUser();
  const payload = { iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, sub: uid, user_id: uid, auth_time: now - 7200, iat: now - 7200, exp: now - 3600, email_verified: true, firebase: { sign_in_provider: 'password' } };
  const expired = b64url({ alg: 'none', typ: 'JWT' }) + '.' + b64url(payload) + '.';
  const r = await call(aiHandler, { token: expired, body: { action: 'chat', input: { prompt: 'x' } } });
  assert.equal(r.statusCode, 401);
  assert.equal(r.body.error, 'token_expired');
});

test('token for another project (wrong audience) → 401', async () => {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: 'https://securetoken.google.com/other-project', aud: 'other-project', sub: 'x', auth_time: now, iat: now, exp: now + 3600, email_verified: true };
  const forged = b64url({ alg: 'none', typ: 'JWT' }) + '.' + b64url(payload) + '.';
  const r = await call(aiHandler, { token: forged, body: { action: 'chat', input: { prompt: 'x' } } });
  assert.equal(r.statusCode, 401);
  assert.equal(r.body.error, 'invalid_token');
});

test('revoked session and disabled account → 401', async () => {
  const { auth } = getAdmin();
  const a = await makeUser();
  await new Promise((r) => setTimeout(r, 1100)); // revocation compares whole seconds
  await auth.revokeRefreshTokens(a.uid);
  assert.equal((await call(aiHandler, { token: a.token, body: { action: 'chat', input: { prompt: 'x' } } })).statusCode, 401);
  const b = await makeUser();
  await auth.updateUser(b.uid, { disabled: true });
  assert.equal((await call(aiHandler, { token: b.token, body: { action: 'chat', input: { prompt: 'x' } } })).statusCode, 401);
});

test('unverified email → 403; allowlist excludes user → 403; uid in body is ignored', async () => {
  const u = await makeUser({ verified: false });
  const r = await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'x' }, uid: 'someone-else' } });
  assert.equal(r.statusCode, 403);
  assert.equal(r.body.error, 'email_not_verified');

  const v = await makeUser();
  process.env.NBOOK_API_ALLOWED_UIDS = 'some-other-uid';
  try {
    const r2 = await call(aiHandler, { token: v.token, body: { action: 'chat', input: { prompt: 'x' } } });
    assert.equal(r2.statusCode, 403);
    assert.equal(r2.body.error, 'forbidden');
  } finally { delete process.env.NBOOK_API_ALLOWED_UIDS; }
});

test('valid token → 200 and usage recorded under the token uid', async () => {
  const u = await makeUser();
  const r = await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'Сайн уу?' } } });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(r.body.text, 'Сайн уу');
  const snap = await getAdmin().db.collection('apiUsage').doc(u.uid).get();
  assert.equal(snap.get('daily').ai, 1);
});

// ── configuration / validation ──────────────────────────────────────────────────────────────
test('key not set → 503 not_configured AFTER auth, nothing consumed, no key name leaked', async () => {
  const u = await makeUser();
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    assert.equal((await call(aiHandler, { body: { action: 'chat', input: { prompt: 'x' } } })).statusCode, 401);
    const r = await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'x' } } });
    assert.equal(r.statusCode, 503);
    assert.equal(r.body.error, 'not_configured');
    assert.doesNotMatch(JSON.stringify(r.body), /ANTHROPIC|API_KEY/);
  } finally { process.env.ANTHROPIC_API_KEY = saved; }
  assert.equal((await getAdmin().db.collection('apiUsage').doc(u.uid).get()).exists, false);
});

test('invalid bodies → 400 without consuming quota', async () => {
  const u = await makeUser();
  for (const body of [undefined, 'str', [], { action: 'nope' }, { action: '__proto__' }, { action: 'chat', input: { prompt: '   ' } }, { action: 'chat', input: 'x' }, { action: 'chat', input: { prompt: 'x'.repeat(20001) } }]) {
    const r = await call(aiHandler, { token: u.token, body });
    assert.equal(r.statusCode, 400, JSON.stringify(body)?.slice(0, 60));
  }
  assert.equal((await getAdmin().db.collection('apiUsage').doc(u.uid).get()).exists, false);
});

test('upstream failure → generic 502 (no upstream text leaked) and quota refunded', async () => {
  const u = await makeUser();
  anthropicMode = 'fail500';
  try {
    const r = await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'x' } } });
    assert.equal(r.statusCode, 502);
    assert.doesNotMatch(JSON.stringify(r.body), /secret|sk-ant|upstream detail/);
  } finally { anthropicMode = 'ok'; }
  const snap = await getAdmin().db.collection('apiUsage').doc(u.uid).get();
  assert.equal(snap.get('daily').ai, 0);
});

// ── quotas / rate limits ────────────────────────────────────────────────────────────────────
test('AI per-minute rate limit → 429 rate_limited with Retry-After; upstream not called', async () => {
  setLimits({ ai: { perDay: 100, perMinute: 3 } });
  const u = await makeUser();
  const body = { action: 'chat', input: { prompt: 'x' } };
  for (let i = 0; i < 3; i++) assert.equal((await call(aiHandler, { token: u.token, body })).statusCode, 200);
  const before = calls.anthropic;
  const r = await call(aiHandler, { token: u.token, body });
  assert.equal(r.statusCode, 429);
  assert.equal(r.body.error, 'rate_limited');
  assert.ok(Number(r.headers['retry-after']) >= 1);
  assert.equal(calls.anthropic, before);
});

test('AI daily quota → 429 daily_quota_exceeded; weighted actions count more', async () => {
  setLimits({ ai: { perDay: 4, perMinute: 100 } });
  const u = await makeUser();
  // chapter_draft costs 3 units, chat 1 → 4 of 4 used, the next chat is refused.
  assert.equal((await call(aiHandler, { token: u.token, body: { action: 'chapter_draft', input: { chapterTitle: 'Нэг' } } })).statusCode, 200);
  assert.equal((await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'x' } } })).statusCode, 200);
  const r = await call(aiHandler, { token: u.token, body: { action: 'chat', input: { prompt: 'x' } } });
  assert.equal(r.statusCode, 429);
  assert.equal(r.body.error, 'daily_quota_exceeded');
  // Quotas are per user: a different user is unaffected.
  const other = await makeUser();
  assert.equal((await call(aiHandler, { token: other.token, body: { action: 'chat', input: { prompt: 'x' } } })).statusCode, 200);
});

// The per-minute window is keyed by wall-clock minute; a burst that straddles a minute boundary
// legitimately gets a fresh allowance, so start bursts well inside a minute.
async function awayFromMinuteEdge() {
  const s = new Date().getUTCSeconds();
  if (s >= 50) await new Promise((r) => setTimeout(r, (61 - s) * 1000));
}

test('concurrent requests cannot exceed the limit (transactional counting)', async () => {
  setLimits({ ai: { perDay: 100, perMinute: 3 } });
  const u = await makeUser();
  const body = { action: 'chat', input: { prompt: 'x' } };
  await awayFromMinuteEdge();
  const results = await Promise.all(Array.from({ length: 10 }, () => call(aiHandler, { token: u.token, body })));
  const statuses = 'statuses: ' + results.map((r) => r.statusCode + ':' + (r.body && r.body.error)).join(',');
  const ok = results.filter((r) => r.statusCode === 200).length;
  const limited = results.filter((r) => r.statusCode === 429).length;
  assert.equal(ok, 3, statuses);
  assert.equal(limited, 7, statuses);
});

test('a heavy burst never exceeds the limit and never reports a fake upstream failure', async () => {
  setLimits({ ai: { perDay: 100, perMinute: 3 } });
  const u = await makeUser();
  const before = calls.anthropic;
  const body = { action: 'chat', input: { prompt: 'x' } };
  await awayFromMinuteEdge();
  const results = await Promise.all(Array.from({ length: 40 }, () => call(aiHandler, { token: u.token, body })));
  const statuses = 'statuses: ' + results.map((r) => r.statusCode + ':' + (r.body && r.body.error)).join(',');
  const ok = results.filter((r) => r.statusCode === 200).length;
  assert.ok(ok <= 3, statuses);
  assert.ok(ok >= 1, statuses);
  for (const r of results) {
    assert.ok([200, 429, 503].includes(r.statusCode), statuses);
    if (r.statusCode === 503) { assert.equal(r.body.error, 'busy'); assert.equal(r.headers['retry-after'] || r.headers['Retry-After'], '2'); }
  }
  assert.equal(calls.anthropic - before, ok, 'upstream is called once per admitted request');
  const used = (await getAdmin().db.collection('apiUsage').doc(u.uid).get()).get('perMinute').ai;
  assert.equal(used, ok, 'counter matches admitted requests');
});

// ── Tripo: separate quotas, ownership, polling ──────────────────────────────────────────────
test('Tripo flow: upload → image generate → status; polling does not use generate quota', async () => {
  setLimits({ tripo_generate: { perDay: 1, perMinute: 1 }, tripo_status: { perDay: 1000, perMinute: 100 } });
  const u = await makeUser();
  const up = await call(uploadHandler, { token: u.token, body: { fileBase64: PNG, filename: 'a.png', mimeType: 'image/png' } });
  assert.equal(up.statusCode, 200, JSON.stringify(up.body));
  const fileToken = up.body.data.file_token;

  const gen = await call(generateHandler, { token: u.token, body: { mode: 'image', fileToken } });
  assert.equal(gen.statusCode, 200, JSON.stringify(gen.body));
  const taskId = gen.body.data.task_id;

  for (let i = 0; i < 20; i++) {
    const s = await call(statusHandler, { method: 'GET', token: u.token, query: { taskId } });
    assert.equal(s.statusCode, 200);
    assert.equal(s.body.data.status, 'running');
  }
  const usage = (await getAdmin().db.collection('apiUsage').doc(u.uid).get()).get('daily');
  assert.equal(usage.tripo_generate, 1);
  assert.equal(usage.tripo_status, 20);

  // Generation quota (1/day here) is now spent → 429, and Tripo is not called.
  const before = calls.tripoGenerate;
  const g2 = await call(generateHandler, { token: u.token, body: { mode: 'text', prompt: 'a cat' } });
  assert.equal(g2.statusCode, 429);
  assert.equal(calls.tripoGenerate, before);
});

test('status polling has its own rate limit', async () => {
  setLimits({ tripo_generate: { perDay: 10, perMinute: 10 }, tripo_status: { perDay: 1000, perMinute: 2 } });
  const u = await makeUser();
  const gen = await call(generateHandler, { token: u.token, body: { mode: 'text', prompt: 'a cat' } });
  const taskId = gen.body.data.task_id;
  assert.equal((await call(statusHandler, { method: 'GET', token: u.token, query: { taskId } })).statusCode, 200);
  assert.equal((await call(statusHandler, { method: 'GET', token: u.token, query: { taskId } })).statusCode, 200);
  assert.equal((await call(statusHandler, { method: 'GET', token: u.token, query: { taskId } })).statusCode, 429);
});

test("another user's task → 403; unknown task → 404; bad id → 400; another user's file token → 403", async () => {
  const owner = await makeUser();
  const intruder = await makeUser();
  const up = await call(uploadHandler, { token: owner.token, body: { fileBase64: PNG } });
  const gen = await call(generateHandler, { token: owner.token, body: { mode: 'text', prompt: 'a dog' } });
  const taskId = gen.body.data.task_id;
  const before = calls.tripoStatus;
  const s = await call(statusHandler, { method: 'GET', token: intruder.token, query: { taskId } });
  assert.equal(s.statusCode, 403);
  assert.equal(calls.tripoStatus, before, 'Tripo must not be queried for a foreign task');
  assert.equal((await call(statusHandler, { method: 'GET', token: intruder.token, query: { taskId: 'never-created' } })).statusCode, 404);
  assert.equal((await call(statusHandler, { method: 'GET', token: intruder.token, query: { taskId: '../etc' } })).statusCode, 400);
  const g = await call(generateHandler, { token: intruder.token, body: { mode: 'image', fileToken: up.body.data.file_token } });
  assert.equal(g.statusCode, 403);
});

test('upload validation: non-image bytes → 415, oversize → 413, bad base64 → 400', async () => {
  const u = await makeUser();
  assert.equal((await call(uploadHandler, { token: u.token, body: { fileBase64: Buffer.from('<html>hi</html>').toString('base64'), mimeType: 'image/png' } })).statusCode, 415);
  assert.equal((await call(uploadHandler, { token: u.token, body: { fileBase64: 'A'.repeat(4.2 * 1024 * 1024) } })).statusCode, 413);
  assert.equal((await call(uploadHandler, { token: u.token, body: { fileBase64: 'not base64!!' } })).statusCode, 400);
  assert.equal((await call(generateHandler, { token: u.token, body: { mode: 'image', fileToken: 'x', faceLimit: 1e9 } })).statusCode, 400);
  assert.equal((await call(generateHandler, { token: u.token, body: { mode: 'weird', prompt: 'x' } })).statusCode, 400);
});

// ── Firestore rules: quota/ownership docs are server-only ───────────────────────────────────
test('rules: clients cannot write apiUsage / tripoTasks / tripoFiles; own users/* still works', async () => {
  const u = await makeUser();
  const other = await makeUser();
  const base = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const asUser = (method, path, body) => realFetch(base + path, {
    method, headers: { authorization: 'Bearer ' + u.token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const fields = { fields: { daily: { mapValue: { fields: { ai: { integerValue: '0' } } } } } };
  assert.equal((await asUser('PATCH', `/apiUsage/${u.uid}`, fields)).status, 403, 'reset own counters');
  assert.equal((await asUser('DELETE', `/apiUsage/${u.uid}`)).status, 403);
  assert.equal((await asUser('PATCH', `/tripoTasks/t1`, { fields: { uid: { stringValue: u.uid } } })).status, 403);
  assert.equal((await asUser('PATCH', `/tripoFiles/f1`, { fields: { uid: { stringValue: u.uid } } })).status, 403);
  assert.equal((await asUser('GET', `/apiUsage/${other.uid}`)).status, 403);
  assert.equal((await asUser('GET', `/tripoTasks/task-1`)).status, 403);
  const ownRead = (await asUser('GET', `/apiUsage/${u.uid}`)).status;
  assert.ok(ownRead === 200 || ownRead === 404, 'own usage readable, got ' + ownRead);
  assert.equal((await asUser('PATCH', `/users/${u.uid}/books/b1`, { fields: { title: { stringValue: 't' } } })).status, 200, 'existing user data path unaffected');
});

test('global daily budget across all users → 429 service_budget_exceeded', async () => {
  const g = await getAdmin().db.collection('apiBudget').doc('global').get();
  const used = (g.exists && g.get('daily') && g.get('daily').ai) || 0;
  setLimits({ ai: { perDay: 100, perMinute: 100, globalPerDay: used + 2 } });
  const a = await makeUser();
  const b = await makeUser();
  const body = { action: 'chat', input: { prompt: 'x' } };
  assert.equal((await call(aiHandler, { token: a.token, body })).statusCode, 200);
  assert.equal((await call(aiHandler, { token: b.token, body })).statusCode, 200);
  const r = await call(aiHandler, { token: a.token, body });
  assert.equal(r.statusCode, 429);
  assert.equal(r.body.error, 'service_budget_exceeded');
});

test('rules: users cannot read or write another user\'s books', async () => {
  const a = await makeUser();
  const b = await makeUser();
  const base = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const as = (u, method, path, body) => realFetch(base + path, {
    method, headers: { authorization: 'Bearer ' + u.token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal((await as(a, 'PATCH', `/users/${a.uid}/books/bk/chapters/c1`, { fields: { content: { stringValue: 'x' } } })).status, 200);
  assert.equal((await as(b, 'GET', `/users/${a.uid}/books/bk/chapters/c1`)).status, 403);
  assert.equal((await as(b, 'PATCH', `/users/${a.uid}/books/bk2`, { fields: { title: { stringValue: 'x' } } })).status, 403);
  assert.equal((await as(b, 'DELETE', `/users/${a.uid}/books/bk/chapters/c1`)).status, 403);
  const anon = await realFetch(base + `/users/${a.uid}/books/bk/chapters/c1`);
  assert.equal(anon.status, 403);
  assert.equal((await as(a, 'GET', `/apiBudget/global`)).status, 403);
});

test('cover proxy: numeric id and S/M/L only, image types only, long CDN cache on success', async () => {
  const cover = require('../api/cover.js');
  const before = calls.cover || 0;
  for (const query of [{ id: '../x', s: 'M' }, { id: '12', s: 'XL' }, { id: 'https://evil.test/a', s: 'M' }, {}]) {
    assert.equal((await call(cover, { method: 'GET', query })).statusCode, 400);
  }
  assert.equal(calls.cover || 0, before, 'invalid input never reaches the upstream');
  assert.equal((await call(cover, { method: 'POST', query: { id: '1', s: 'M' } })).statusCode, 405);
  const ok = await call(cover, { method: 'GET', query: { id: '123', s: 'L' } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.headers['content-type'], 'image/jpeg');
  assert.match(ok.headers['cache-control'], /s-maxage=31536000/);
  assert.equal((await call(cover, { method: 'GET', query: { id: '404', s: 'M' } })).statusCode, 404);
  const html = await call(cover, { method: 'GET', query: { id: '500', s: 'M' } });
  assert.equal(html.statusCode, 502);
  assert.equal(html.headers['cache-control'], 'no-store');
});

test('rules: publishing, moderation, profiles, reports and print orders cannot be forged', async () => {
  const a = await makeUser(); const b = await makeUser();
  const base = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const as = (u, method, path, fields, mask) => realFetch(base + path + (mask ? '?' + mask.map((m) => 'updateMask.fieldPaths=' + m).join('&') : ''), {
    method, headers: Object.assign({ 'content-type': 'application/json' }, u ? { authorization: 'Bearer ' + u.token } : {}),
    body: fields ? JSON.stringify({ fields }) : undefined,
  }).then((r) => r.status);
  const S = (v) => ({ stringValue: v }); const B = (v) => ({ booleanValue: v });
  const pub = (owner, extra) => Object.assign({ ownerUid: S(owner), sourceBookId: S('bk'), title: S('T'), author: S('A'), description: S(''), genre: S(''),
    visibility: S('unlisted'), status: S('published'), rightsConfirmed: B(true), toc: { arrayValue: { values: [] } } }, extra || {});
  // Create: only as yourself, rights confirmed, and a public book must start in review.
  assert.equal(await as(b, 'PATCH', '/publicBooks/p1', pub(a.uid)), 403, 'cannot publish as someone else');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1', pub(a.uid, { rightsConfirmed: B(false) })), 403, 'rights must be confirmed');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1', pub(a.uid, { visibility: S('public') })), 403, 'public cannot skip review');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1', pub(a.uid, { moderationNote: S('ok') })), 403, 'no self-written moderation note');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1', pub(a.uid, { secret: S('x') })), 403, 'unknown fields refused');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1', pub(a.uid)), 200);
  assert.equal(await as(null, 'GET', '/publicBooks/p1'), 200, 'unlisted readable by link');
  assert.equal(await as(b, 'PATCH', '/publicBooks/p1/chapters/c0000', { title: S('x'), content: S('<p>x</p>'), order: { integerValue: 0 } }), 403, 'only the owner writes chapters');
  assert.equal(await as(a, 'PATCH', '/publicBooks/p1/chapters/c0000', { title: S('x'), content: S('<p>x</p>'), order: { integerValue: 0 } }), 200);
  assert.equal(await as(null, 'GET', '/publicBooks/p1/chapters/c0000'), 200);
  // Pending public book: invisible to others; the owner can't approve it; others can't take it over.
  assert.equal(await as(a, 'PATCH', '/publicBooks/p2', pub(a.uid, { visibility: S('public'), status: S('pending') })), 200);
  assert.equal(await as(null, 'GET', '/publicBooks/p2'), 403);
  assert.equal(await as(b, 'GET', '/publicBooks/p2'), 403);
  assert.equal(await as(a, 'PATCH', '/publicBooks/p2', { status: S('published') }, ['status']), 403, 'owner cannot self-approve');
  assert.equal(await as(b, 'PATCH', '/publicBooks/p2', { status: S('removed') }, ['status']), 403, 'non-admin cannot moderate');
  assert.equal(await as(b, 'DELETE', '/publicBooks/p2'), 403);
  // Listing everything is refused; the public filter is allowed.
  const list = (u, body) => realFetch(base + ':runQuery', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, u ? { authorization: 'Bearer ' + u.token } : {}), body: JSON.stringify(body) }).then((r) => r.status);
  const eq = (f, v) => ({ fieldFilter: { field: { fieldPath: f }, op: 'EQUAL', value: S(v) } });
  assert.equal(await list(null, { structuredQuery: { from: [{ collectionId: 'publicBooks' }] } }), 403);
  assert.equal(await list(null, { structuredQuery: { from: [{ collectionId: 'publicBooks' }], where: { compositeFilter: { op: 'AND', filters: [eq('status', 'published'), eq('visibility', 'public')] } } } }), 200);
  // Admin list, reports and print orders.
  assert.equal(await as(a, 'PATCH', `/admins/${a.uid}`, { role: S('admin') }), 403, 'nobody can make themselves admin');
  assert.equal(await as(a, 'POST', '/reports', { pubId: S('p1'), reason: S('x'), by: S(a.uid) }), 200);
  assert.equal(await as(a, 'POST', '/reports', { pubId: S('p1'), reason: S('x'), by: S(b.uid) }), 403, 'reports carry the real reporter');
  assert.equal(await list(a, { structuredQuery: { from: [{ collectionId: 'reports' }] } }), 403, 'reports are admin-only');
  const order = { ownerUid: S(a.uid), bookId: S('bk'), bookTitle: S('T'), spec: { mapValue: { fields: {} } }, contact: { mapValue: { fields: {} } }, status: S('requested') };
  assert.equal(await as(a, 'PATCH', '/printOrders/o1', Object.assign({}, order, { status: S('confirmed') })), 403, 'orders start as requests');
  assert.equal(await as(a, 'PATCH', '/printOrders/o1', order), 200);
  assert.equal(await as(b, 'GET', '/printOrders/o1'), 403, 'orders are private');
  assert.equal(await as(a, 'PATCH', '/printOrders/o1', { quote: S('1₮') }, ['quote']), 403, 'only admins quote');
  assert.equal(await as(a, 'PATCH', '/printOrders/o1', { status: S('printing') }, ['status']), 403);
  assert.equal(await as(a, 'PATCH', '/printOrders/o1', { status: S('cancelled') }, ['status']), 200);
  // Profiles: own only, https links only.
  assert.equal(await as(b, 'PATCH', `/authors/${a.uid}`, { displayName: S('x') }), 403);
  assert.equal(await as(a, 'PATCH', `/authors/${a.uid}`, { displayName: S('A'), website: S('javascript:alert(1)') }), 403);
  assert.equal(await as(a, 'PATCH', `/authors/${a.uid}`, { displayName: S('A'), website: S('https://a.test') }), 200);
  assert.equal(await as(null, 'GET', `/authors/${a.uid}`), 200);
});
