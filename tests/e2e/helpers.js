// Shared E2E helpers: emulator users, sign-in through the real UI, Firestore REST access,
// console/CSP error collection.
const { expect } = require('@playwright/test');

const AUTH = 'http://127.0.0.1:9099';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-nbook/databases/(default)/documents';
let seq = 0;

async function createUser({ verified = false } = {}) {
  const email = `e2e${Date.now()}_${++seq}@example.test`;
  const password = 'test-pass-123';
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const j = await r.json();
  if (!j.localId) throw new Error('emulator signUp failed: ' + JSON.stringify(j));
  return { email, password, uid: j.localId, token: j.idToken };
}

// Every page in a test talks to the emulators (see src/services/firebase/app.js), never to the real project.
async function useEmulator(context) {
  await context.addInitScript(() => { try { localStorage.setItem('nbook_emulator', '1'); localStorage.setItem('nbook_onboarded', '1'); } catch (e) {} });
}

// Collects JS errors, console errors and CSP (report-only) violations. Emulator hosts and
// known benign noise are ignored.
function watchErrors(page) {
  const errors = [];
  const ignore = /127\.0\.0\.1:(9099|8080|9199)|favicon|ERR_INTERNET_DISCONNECTED|net::ERR_|Failed to load resource|openlibrary|archive\.org|gutendex|WebChannelConnection|Could not reach Cloud Firestore|FirebaseError: \[code=unavailable\]/i;
  page.on('pageerror', (e) => { if (!ignore.test(e.message)) errors.push('pageerror: ' + e.message); });
  page.on('console', (m) => {
    const t = m.text();
    if ((m.type() === 'error' || /Content Security Policy|\[Report Only\]|report-only/i.test(t)) && !ignore.test(t)) errors.push(m.type() + ': ' + t);
  });
  return errors;
}

async function signInViaUI(page, user, next) {
  await page.goto('/?auth=required' + (next ? '&next=' + encodeURIComponent(next) : ''));
  await expect(page.locator('#m-login')).toBeVisible();
  await page.fill('#login-email', user.email);
  await page.fill('#login-password', user.password);
  await page.click('#login-submit-btn');
}

async function waitForEditor(page) {
  await expect(page.locator('#authGate')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('#editor .ed-content').first()).toBeVisible();
}

async function waitSaved(page) {
  await expect(page.locator('#savedTxt')).toHaveText(/Хадгалагдлаа/, { timeout: 15_000 });
}

async function typeInEditor(page, text) {
  const content = page.locator('#editor .ed-content').last();
  await content.click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}

async function fsGet(user, path) {
  const r = await fetch(FS + path, { headers: { authorization: 'Bearer ' + user.token } });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function fsPatch(user, path, fields) {
  const r = await fetch(FS + path, {
    method: 'PATCH', headers: { authorization: 'Bearer ' + user.token, 'content-type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function listBooks(user) {
  const r = await fsGet(user, `/users/${user.uid}/books`);
  return (r.body && r.body.documents) || [];
}
async function listChapters(user, bookId) {
  const r = await fsGet(user, `/users/${user.uid}/books/${bookId}/chapters`);
  return ((r.body && r.body.documents) || []).map((d) => ({
    id: d.name.split('/').pop(),
    title: d.fields.title && d.fields.title.stringValue,
    content: d.fields.content && d.fields.content.stringValue,
    rev: d.fields.rev ? Number(d.fields.rev.integerValue) : 0,
    order: d.fields.order ? Number(d.fields.order.integerValue) : 0,
  })).sort((a, b) => a.order - b.order);
}

module.exports = { createUser, useEmulator, watchErrors, signInViaUI, waitForEditor, waitSaved, typeInEditor, fsGet, fsPatch, listBooks, listChapters };
