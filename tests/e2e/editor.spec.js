// Signed-in core flows against the emulators: sign up, first book, writing + autosave,
// chapters, deep links, offline drafts, two-device conflicts, version restore, backup restore,
// XSS hardening and PDF export.
const { test, expect } = require('@playwright/test');
const H = require('./helpers');

test.beforeEach(async ({ context }) => { await H.useEmulator(context); });
// Every flow runs on all three projects (desktop Chrome, Android Chrome, iPhone WebKit).
// On narrow screens the chapter list lives in a drawer; these helpers open/close it.
const desktopOnly = () => {};
const isNarrow = (page) => page.evaluate(() => window.matchMedia('(max-width: 900px)').matches);
async function withChapterList(page, fn) {
  const narrow = await isNarrow(page);
  if (narrow) await page.click('#mobileSidebarBtn');
  await fn();
  if (narrow) await page.evaluate(() => closeDrawers());
}

test('email sign-up → first book opens in the editor within 60 s, typing autosaves', async ({ page }) => {
  const errors = H.watchErrors(page);
  const started = Date.now();
  await page.goto('/');
  await page.evaluate(() => openM('m-signup'));
  const email = `signup${Date.now()}@example.test`;
  await page.fill('#signup-name', 'Тест Зохиолч');
  await page.fill('#signup-email', email);
  await page.fill('#signup-password', 'test-pass-123');
  await page.click('#signup-submit-btn');
  await page.waitForURL(/\/editor/);
  await H.waitForEditor(page);
  await H.typeInEditor(page, 'Өглөөний нар Үүрийн гэгээ');
  await H.waitSaved(page);
  expect(Date.now() - started, 'ms from landing page to first saved sentence').toBeLessThan(60_000);
  expect(page.url()).toMatch(/\/editor\?book=/);
  await page.reload();
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Өглөөний нар Үүрийн гэгээ');
  expect(errors).toEqual([]);
});

test('add chapter, switch chapters quickly — both chapters are saved', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await H.typeInEditor(page, 'Нэгдүгээр бүлгийн текст');
  await withChapterList(page, () => page.locator('button.ed-add-chapter').click());
  await H.typeInEditor(page, 'Шинэ бүлгийн текст');
  // switch back before the 2 s autosave fires (this used to drop the other chapter's edits)
  await withChapterList(page, () => page.locator('#chapterList .ed-chapter-item').first().click());
  await H.waitSaved(page);
  const books = await H.listBooks(user);
  const bookId = books[0].name.split('/').pop();
  const chs = await H.listChapters(user, bookId);
  const all = chs.map((c) => c.content).join(' ');
  expect(all).toContain('Нэгдүгээр бүлгийн текст');
  expect(all).toContain('Шинэ бүлгийн текст');
});

test('deep link /editor?book=<id> opens that exact book, also after sign-in', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  const mk = async (title) => {
    const id = 'b' + Math.random().toString(36).slice(2, 10);
    await H.fsPatch(user, `/users/${user.uid}/books/${id}`, { title: { stringValue: title }, updatedAt: { timestampValue: new Date().toISOString() } });
    await H.fsPatch(user, `/users/${user.uid}/books/${id}/chapters/c1`, { title: { stringValue: title + ' — 1' }, content: { stringValue: '<p>' + title + ' агуулга</p>' }, order: { integerValue: '0' } });
    return id;
  };
  const a = await mk('Ном А');
  await mk('Ном Б'); // newer → would be opened by default
  await H.signInViaUI(page, user, 'editor?book=' + a);
  await page.waitForURL(new RegExp('/editor\\?book=' + a));
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Ном А агуулга');
});

test('offline: typing is kept as a local draft and synced when back online', async ({ page, context }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await H.waitSaved(page);
  const bookUrl = page.url();
  await context.setOffline(true);
  await H.typeInEditor(page, 'Офлайн бичсэн өгүүлбэр');
  await expect(page.locator('#savedTxt')).toContainText('Офлайн', { timeout: 15_000 });
  // the local draft must exist on the device before the tab goes away
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('nbook_draft_')).map((k) => localStorage.getItem(k)).join(' ')), { timeout: 5_000 })
    .toContain('Офлайн бичсэн өгүүлбэр');
  await page.close(); // tab closed while offline
  await context.setOffline(false);
  const p2 = await context.newPage();
  await p2.goto(bookUrl);
  await H.waitForEditor(p2);
  await expect(p2.locator('#editor')).toContainText('Офлайн бичсэн өгүүлбэр');
  await H.waitSaved(p2);
  const bookId = new URL(bookUrl).searchParams.get('book');
  const chs = await H.listChapters(user, bookId);
  expect(chs.map((c) => c.content).join(' ')).toContain('Офлайн бичсэн өгүүлбэр');
});

test('two devices: a stale device cannot silently overwrite newer text', async ({ browser }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  const ctxA = await browser.newContext(); const ctxB = await browser.newContext();
  await H.useEmulator(ctxA); await H.useEmulator(ctxB);
  const A = await ctxA.newPage(); const B = await ctxB.newPage();
  await H.signInViaUI(A, user); await H.waitForEditor(A); await H.waitSaved(A);
  await H.signInViaUI(B, user); await H.waitForEditor(B); await H.waitSaved(B);
  await H.typeInEditor(A, 'Төхөөрөмж А-гийн шинэ мөр');
  await H.waitSaved(A);
  // B still has the old copy; when it saves, the user must be asked.
  let dialogText = '';
  B.once('dialog', async (d) => { dialogText = d.message(); await d.accept(); }); // OK = load the newer version
  await H.typeInEditor(B, 'Төхөөрөмж Б-гийн хуучин дээрх мөр');
  await expect.poll(() => dialogText, { timeout: 15_000 }).toContain('өөр төхөөрөмж');
  await expect(B.locator('#editor')).toContainText('Төхөөрөмж А-гийн шинэ мөр');
  // B's text is not lost: it is kept as a version.
  const versions = await B.evaluate(() => JSON.parse(localStorage.getItem(snapKey()) || '[]'));
  expect(JSON.stringify(versions)).toContain('Төхөөрөмж Б-гийн хуучин дээрх мөр');
  await ctxA.close(); await ctxB.close();
});

test('version restore is saved to the cloud (survives reload)', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  page.on('dialog', (d) => d.accept());
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await H.typeInEditor(page, 'Эхний хувилбар');
  await H.waitSaved(page);
  await page.evaluate(() => saveSnapshot());
  await H.typeInEditor(page, ' — дараа нь нэмсэн');
  await H.waitSaved(page);
  await page.evaluate(() => openHistory());
  await page.locator('#snap-list .snap-item').first().getByRole('button', { name: 'Сэргээх' }).click();
  await H.waitSaved(page);
  await page.reload();
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Эхний хувилбар');
  await expect(page.locator('#editor')).not.toContainText('дараа нь нэмсэн');
});

test('malicious chapter HTML (e.g. from a shared backup) never executes', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  const id = 'bx' + Date.now();
  await H.fsPatch(user, `/users/${user.uid}/books/${id}`, { title: { stringValue: '<img src=x onerror="window.__xss=1">Ном' }, updatedAt: { timestampValue: new Date().toISOString() } });
  await H.fsPatch(user, `/users/${user.uid}/books/${id}/chapters/c1`, {
    title: { stringValue: '<img src=x onerror="window.__xss=2">' },
    content: { stringValue: '<p>Аюулгүй текст</p><img src=x onerror="window.__xss=3"><script>window.__xss=4</script><a href="javascript:window.__xss=5">x</a><svg onload="window.__xss=6"></svg>' },
    order: { integerValue: '0' },
  });
  await H.signInViaUI(page, user, 'editor?book=' + id);
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Аюулгүй текст');
  await page.evaluate(() => openReadingMode());
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  const html = await page.locator('#editor').innerHTML();
  expect(html).not.toMatch(/onerror|<script|javascript:|onload/i);
});

test('PDF export opens a print window with Mongolian Cyrillic text and a Cyrillic font', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await H.typeInEditor(page, 'Өвөг дээдсийн үүх түүх');
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => doExport('PDF'))]);
  await popup.waitForLoadState();
  await expect(popup.locator('body')).toContainText('Өвөг дээдсийн үүх түүх');
  expect(await popup.evaluate(() => document.documentElement.lang)).toBe('mn');
  const loaded = await popup.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Noto Serif"', 'ӨҮөү'); });
  expect(loaded).toBe(true);
});

test('mobile: signed-in user can write and the text is saved', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'desktop-chrome', 'mobile-only check');
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await H.typeInEditor(page, 'Гар утаснаас бичлээ');
  await H.waitSaved(page);
  await page.reload();
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Гар утаснаас бичлээ');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('"Миний номнууд": lists own books, opens one by deep link, creates a blank book', async ({ page }) => {
  const errors = H.watchErrors(page);
  const user = await H.createUser();
  const id = 'bk' + Date.now();
  await H.fsPatch(user, `/users/${user.uid}/books/${id}`, { title: { stringValue: 'Миний анхны ном' }, chapterCount: { integerValue: '1' }, updatedAt: { timestampValue: new Date().toISOString() } });
  await H.fsPatch(user, `/users/${user.uid}/books/${id}/chapters/c1`, { title: { stringValue: 'Нэг' }, content: { stringValue: '<p>Номын эх</p>' }, order: { integerValue: '0' } });
  await H.signInViaUI(page, user, 'books');
  await page.waitForURL(/\/books/);
  await expect(page.locator('#booksGrid')).toContainText('Миний анхны ном');
  await page.locator('.book-continue-btn').first().click();
  await page.waitForURL(new RegExp('/editor\\?book=' + id));
  await H.waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Номын эх');
  await page.goto('/books');
  await expect(page.locator('#authGate')).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(() => createBlankBook());
  await page.waitForURL(/\/editor\?book=/);
  await H.waitForEditor(page);
  expect((await H.listBooks(user)).length).toBe(2);
  expect(errors).toEqual([]);
});

test('Visual Studio opens for a signed-in user without errors', async ({ page }) => {
  const errors = H.watchErrors(page);
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.goto('/visual-studio');
  await expect(page.getByText('Үйл явдлын самбар', { exact: false }).first()).toBeVisible({ timeout: 20_000 });
  expect(page.url()).toContain('/visual-studio');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
