// Phase 5: publishing (unlisted/public + admin review), book page, reader, author profile,
// print calculator and order requests, notes cloud sync, backups with Firestore images.
const { test, expect } = require('@playwright/test');
const H = require('./helpers');

const FS = 'http://127.0.0.1:8080/v1/projects/demo-nbook/databases/(default)/documents';
// Emulator-only admin bypass ("Bearer owner") — the app itself can never create admins.
const makeAdmin = (uid) => fetch(`${FS}/admins/${uid}`, { method: 'PATCH', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: { role: { stringValue: 'admin' } } }) });
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const isDesktop = (ti) => ti.project.name === 'desktop-chrome';

async function menu(page, text) {
  await page.getByRole('button', { name: 'Хэрэгсэл' }).click();
  await page.locator('#toolsMenu .tools-menu-item', { hasText: text }).click();
}
async function writerWithBook(page) {
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.evaluate(() => { bookSettings.title = 'Нийтлэх ном'; bookSettings.author = 'Туршилт Зохиолч'; });
  await H.typeInEditor(page, 'Эхний бүлгийн нууц биш бичвэр.');
  await H.waitSaved(page);
  return user;
}
async function publish(page, vis) {
  await menu(page, 'Ном нийтлэх');
  await expect(page.locator('#pubStatus')).toContainText('Одоогийн төлөв');
  await page.fill('#pubDesc', 'Сонирхолтой тайлбар.');
  await page.locator(`input[name=pubVis][value=${vis}]`).check();
  await page.locator('#pubSubmitBtn').click();
  await expect(page.locator('#toast')).toContainText('Нийтлэх эрхтэй гэдгээ');
  await page.locator('#pubRights').check();
  await page.locator('#pubSubmitBtn').click();
  await expect(page.locator('#pubStatus')).toContainText(vis === 'public' ? 'Админ хянаж байна' : 'Нийтлэгдсэн', { timeout: 20_000 });
  return page.locator('#pubStatus a').getAttribute('href');
}

test.beforeEach(async ({ context }) => { await H.useEmulator(context); });
test.describe.configure({ timeout: 120_000 });

test('unlisted book: link-only reading, reader settings, bookmarks, withdraw', async ({ page, browser }, ti) => {
  test.skip(!isDesktop(ti) && ti.project.name !== 'android-chrome', 'publishing flow covered on Chromium projects');
  page.on('dialog', (d) => d.accept());
  await writerWithBook(page);
  const url = await publish(page, 'unlisted');
  expect(url).toMatch(/\/book\?id=/);
  const pubId = new URL(url).searchParams.get('id');

  // An anonymous reader with the link sees the detail page, TOC and sample chapter.
  const anon = await browser.newContext();
  await H.useEmulator(anon);
  const r = await anon.newPage();
  const errors = H.watchErrors(r);
  await r.goto('/book?id=' + pubId);
  await expect(r.locator('h1')).toHaveText('Нийтлэх ном');
  await expect(r.locator('.pub-by')).toContainText('Туршилт Зохиолч');
  await expect(r.locator('.pub-toc')).toContainText('1.');
  await expect(r.locator('.pub-sample')).toContainText('Эхний бүлгийн нууц биш бичвэр');
  // Unlisted books never appear in the public listing.
  expect(await r.evaluate(async (id) => (await NBookPub.listPublic(200)).some((b) => b.id === id), pubId)).toBe(false);

  await r.getByRole('link', { name: 'Унших' }).click();
  await expect(r.locator('#rdText')).toContainText('Эхний бүлгийн');
  await r.getByRole('button', { name: 'Aa' }).click();
  await r.getByRole('button', { name: 'Харанхуй' }).click();
  await r.getByRole('button', { name: 'Томруулах' }).click();
  expect(await r.evaluate(() => [document.body.dataset.rdTheme, document.getElementById('sizeOut').textContent])).toEqual(['dark', '110%']);
  await r.getByRole('button', { name: 'Тэмдэглэгээ' }).click();
  await r.getByRole('button', { name: 'Энэ байрлалыг тэмдэглэх' }).click();
  await expect(r.locator('#markList .rd-mark')).toHaveCount(1);
  await r.reload();
  await expect(r.locator('#markList .rd-mark')).toHaveCount(1); // restored from local reading state
  expect(await r.evaluate(() => document.body.dataset.rdTheme)).toBe('dark');
  expect(errors).toEqual([]);

  // Withdraw: the link stops working.
  await page.locator('#pubWithdrawBtn').click();
  await expect(page.locator('#pubStatus')).toContainText('Буцаан татсан');
  await r.goto('/book?id=' + pubId);
  await expect(r.locator('h1')).toHaveText('Ном олдсонгүй');
  await anon.close();
});

test('public book waits for admin review; admin approves, then removes with a note', async ({ page, browser }, ti) => {
  test.skip(!isDesktop(ti), 'moderation flow runs once');
  page.on('dialog', (d) => d.accept());
  const writer = await writerWithBook(page);
  const url = await publish(page, 'public');
  const pubId = new URL(url).searchParams.get('id');
  // Preview opens the detail layout from local data.
  const [pv] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Урьдчилан харах' }).click()]);
  await expect(pv.locator('.pub-banner')).toContainText('Урьдчилан харах');
  await expect(pv.locator('h1')).toHaveText('Нийтлэх ном');
  await pv.close();

  const ctx = await browser.newContext(); await H.useEmulator(ctx);
  const anon = await ctx.newPage();
  await anon.goto('/book?id=' + pubId);
  await expect(anon.locator('h1')).toHaveText('Ном олдсонгүй'); // pending is private

  const admin = await H.createUser();
  expect((await makeAdmin(admin.uid)).status).toBe(200);
  const ap = await ctx.newPage();
  await H.signInViaUI(ap, admin, 'admin');
  await expect(ap.locator('h1')).toHaveText('Админы хяналт', { timeout: 20_000 });
  const row = ap.locator('.adm-row', { has: ap.locator(`a[href="book?id=${pubId}"]`) });
  await row.getByRole('button', { name: 'Зөвшөөрөх' }).click();
  await expect(row).toHaveCount(0); // left the review queue

  await anon.goto('/library');
  await expect(anon.locator('#nbookShelf')).toBeVisible({ timeout: 20_000 });
  await expect(anon.locator('#nbookShelfList')).toContainText('Нийтлэх ном');
  await anon.goto('/author?uid=' + writer.uid);
  await expect(anon.locator('.pub-grid')).toContainText('Нийтлэх ном');

  ap.on('dialog', (d) => d.accept('Зохиогчийн эрхийн гомдол'));
  await ap.getByRole('tab', { name: 'Нийтлэгдсэн' }).click();
  await row.getByRole('button', { name: 'Хасах' }).click();
  await expect(row).toHaveCount(0);
  const fresh = await browser.newContext(); await H.useEmulator(fresh); // not signed in (ctx now has the admin session)
  const p3 = await fresh.newPage();
  await p3.goto('/book?id=' + pubId);
  await expect(p3.locator('h1')).toHaveText('Ном олдсонгүй');
  await fresh.close();

  // The author sees the takedown note and can't push the book back.
  await page.evaluate(() => closeM('m-publish'));
  await menu(page, 'Ном нийтлэх');
  await expect(page.locator('#pubStatus')).toContainText('Админ хассан');
  await expect(page.locator('#pubStatus')).toContainText('Зохиогчийн эрхийн гомдол');
  await expect(page.locator('#pubSubmitBtn')).toBeDisabled();
  await ctx.close();
});

test('author profile: edit and show own publications', async ({ page }, ti) => {
  test.skip(!isDesktop(ti), 'runs once');
  const user = await H.createUser();
  await H.signInViaUI(page, user, 'author');
  await expect(page.locator('#pfName')).toBeVisible({ timeout: 20_000 });
  await page.fill('#pfName', 'Сарнай');
  await page.fill('#pfBio', 'Богино өгүүллэг бичдэг.');
  await page.fill('#pfWeb', 'https://example.test/sarnai');
  await page.getByRole('button', { name: 'Хадгалах' }).click();
  await expect(page.locator('.pub-profile h1')).toHaveText('Сарнай');
  await expect(page.locator('.pub-profile')).toContainText('Богино өгүүллэг');
  await expect(page.locator('.pub-section')).toContainText('Нийтэлсэн ном алга');
});

test('print calculator and order request: quote from admin, author confirms', async ({ page, browser }, ti) => {
  test.skip(!isDesktop(ti) && ti.project.name !== 'ios-webkit', 'desktop + iOS');
  page.on('dialog', (d) => d.accept());
  const errors = H.watchErrors(page);
  await page.goto('/print');
  await page.selectOption('#pcSize', 'A5');
  await page.fill('#pcWords', '25000');
  await page.selectOption('#pcBind', 'saddle');
  const out = page.locator('#pcOut');
  await expect(out).toContainText('108 (54 хуудас цаас)'); // 25000/250 + 6 = 106 → 108 (multiple of 4)
  await expect(out).toContainText('Нуруугүй');
  await expect(page.locator('#pcWarn')).toContainText('64-өөс дээш');
  await page.selectOption('#pcBind', 'perfect');
  await expect(out).toContainText('5.9 мм'); // 54 leaves × 0.1 mm + 0.5 mm
  await expect(out).toContainText('Хэвлэх газрын үнийн санал ирсний дараа');
  expect(await out.textContent()).not.toMatch(/₮|төгрөг/);
  await expect(page.locator('#orderGate')).toContainText('нэвтэрнэ үү');

  const user = await H.createUser();
  await H.signInViaUI(page, user, 'print');
  await expect(page.locator('#orderForm')).toBeVisible({ timeout: 20_000 });
  await page.fill('#oName', 'Бат'); const phone = '99' + String(Date.now()).slice(-6); await page.fill('#oPhone', phone); await page.fill('#oCity', 'Улаанбаатар');
  await page.getByRole('button', { name: 'Хүсэлт илгээх' }).click();
  await expect(page.locator('#myOrders')).toContainText('Хүсэлт илгээсэн');

  const admin = await H.createUser(); await makeAdmin(admin.uid);
  const ctx = await browser.newContext(); await H.useEmulator(ctx);
  const ap = await ctx.newPage();
  await H.signInViaUI(ap, admin, 'admin');
  await ap.getByRole('tab', { name: 'Хэвлэлийн захиалга' }).click();
  await expect(ap.locator('.adm-list')).toContainText(phone);
  const f = ap.locator('.adm-row', { hasText: phone }).first().locator('.adm-order');
  await f.locator('[name=quote]').fill('1,250,000₮ (100 ширхэг)');
  await f.locator('[name=status]').selectOption('quoted');
  await f.getByRole('button', { name: 'Хадгалах' }).click();
  await expect(ap.locator('#toast')).toContainText('Захиалга шинэчлэгдлээ');
  await ctx.close();

  await page.reload();
  await expect(page.locator('#myOrders')).toContainText('Хэвлэх газрын үнийн санал: 1,250,000₮', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Санал зөвшөөрөх' }).click();
  await expect(page.locator('#myOrders')).toContainText('Баталгаажсан');
  expect(errors).toEqual([]);
});

test('story notes sync to the cloud and appear on another device', async ({ page, browser }, ti) => {
  test.skip(!isDesktop(ti), 'runs once');
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.evaluate(() => { setPanelTab('notes'); setNoteTab('characters'); });
  await page.click('#noteAddBtn');
  await page.fill('#noteName', 'Тэмүүлэн');
  await page.locator('#noteForm button[type=submit]').click();
  await expect.poll(async () => { const r = await H.fsGet(user, `/users/${user.uid}/private/notes`); return r.status === 200 ? r.body.fields.json.stringValue : ''; }, { timeout: 15_000 }).toContain('Тэмүүлэн');

  const other = await browser.newContext(); await H.useEmulator(other);
  const p2 = await other.newPage();
  await H.signInViaUI(p2, user);
  await H.waitForEditor(p2);
  await p2.evaluate(() => { setPanelTab('notes'); setNoteTab('characters'); });
  await expect(p2.locator('#panelNotesList')).toContainText('Тэмүүлэн', { timeout: 15_000 });
  await other.close();
});

test('backup carries Firestore-stored pictures; oversized or foreign image writes are refused', async ({ page }, ti) => {
  test.skip(!isDesktop(ti), 'runs once');
  await page.addInitScript(() => { if (window === window.top) sessionStorage.setItem('nbook_img_backend', 'firestore'); });
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.locator('#editor .ed-content').first().click();
  await page.setInputFiles('#imgFileInput', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('#editor figure[data-img-id]')).toHaveCount(1, { timeout: 20_000 });
  await H.waitSaved(page);
  const imgId = await page.locator('#editor figure[data-img-id]').getAttribute('data-img-id');
  await page.getByRole('button', { name: 'Гаргах', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#m-export button.export-opt', { hasText: 'Нөөц файл' }).click()]);
  const data = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  expect(data.images[imgId]).toMatch(/^data:image\/(webp|jpeg);base64,/);

  const bookId = await page.evaluate(() => window.NBookCurrentBookId);
  const put = (u, id, v) => H.fsPatch(u, `/users/${user.uid}/books/${bookId}/images/${id}`, { data: { stringValue: v } });
  expect((await put(user, 'big', 'data:image/webp;base64,' + 'A'.repeat(650000))).status).toBe(403);
  expect((await put(user, 'svg', 'data:image/svg+xml;base64,AAAA')).status).toBe(403);
  expect((await put(await H.createUser(), 'x', 'data:image/webp;base64,AAAA')).status).toBe(403);
  expect((await put(user, 'ok', 'data:image/webp;base64,AAAA')).status).toBe(200);
});

test('new pages: no serious accessibility issues and no sideways scrolling', async ({ page }) => {
  const AxeBuilder = require('@axe-core/playwright').default;
  for (const url of ['/print', '/book?id=missing', '/read?id=missing', '/author?uid=nobody']) {
    await page.goto(url);
    await expect(page.locator('body')).not.toContainText('Ачааллаж байна…', { timeout: 15_000 });
    const r = await new AxeBuilder({ page }).analyze();
    const bad = r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious').map((v) => url + ' ' + v.id + ': ' + v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | '));
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
});
