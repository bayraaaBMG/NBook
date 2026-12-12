// Phase 3: demo mode, responsive layouts, accessibility (critical + serious), keyboard access,
// the mobile drawers, cloud version history and deleting very long books.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { createUser, useEmulator, watchErrors, signInViaUI, waitForEditor, waitSaved, typeInEditor, fsGet } = require('./helpers');

const FS_ROOT = 'http://127.0.0.1:8080/v1/projects/demo-nbook/databases/(default)/documents';
const desktopOnly = (testInfo) => testInfo.project.name !== 'desktop-chrome';
const mobileOnly = (testInfo) => testInfo.project.name === 'desktop-chrome';

async function axeBlocking(page) {
  const r = await new AxeBuilder({ page }).analyze();
  return r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.help} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
}

test.beforeEach(async ({ context }) => { await useEmulator(context); });

test('demo works without an account and never touches Firebase data', async ({ page }) => {
  const errors = watchErrors(page);
  const firebaseData = [];
  // Data and sign-in traffic only. The Auth SDK may still fetch its static helper iframe
  // (/emulator/auth/iframe, /__/auth/iframe) on load; that carries no user data.
  page.on('request', (r) => { const u = r.url(); if (/127\.0\.0\.1:(8080|9199)|127\.0\.0\.1:9099\/(?!emulator\/auth\/iframe)|firestore\.googleapis|identitytoolkit|securetoken|firebasestorage/.test(u)) firebaseData.push(u); });
  await page.goto('/editor?demo=1');
  await waitForEditor(page);
  await expect(page.locator('#demoBar')).toBeVisible();
  await expect(page.locator('#demoBar')).toContainText('Туршилтын горим');
  await typeInEditor(page, ' Демо текст 123.');
  await waitSaved(page);
  await page.reload();
  await waitForEditor(page);
  await expect(page.locator('#editor')).toContainText('Демо текст 123.');
  expect(new URL(page.url()).searchParams.get('demo')).toBe('1');
  expect(firebaseData).toEqual([]);
  expect(errors).toEqual([]);
});

test('demo editor has no critical or serious accessibility violations', async ({ page }) => {
  await page.goto('/editor?demo=1');
  await waitForEditor(page);
  expect(await axeBlocking(page)).toEqual([]);
});

for (const path of ['/', '/library', '/privacy', '/terms']) {
  test(`${path} has no critical or serious accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(await axeBlocking(page)).toEqual([]);
  });
}

// Shared layout: every band (header, hero, sections, footer) puts its content on one centered
// column. Measured on the real pages at six widths.
const WIDTHS = [360, 390, 768, 1024, 1440, 1920];
async function measureLayout(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const left = (el) => (el ? Math.round(el.getBoundingClientRect().left) : null);
    const visible = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0);
    const header = document.querySelector('.site-nav, .books-nav, body > nav');
    const padR = parseFloat(getComputedStyle(header).paddingRight);
    const colRight = vw - padR;
    const headerRight = Math.max(...visible('.site-nav > *, .books-nav > *, body > nav > *').filter((e) => getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute').map((e) => e.getBoundingClientRect().right));
    const offenders = [...document.querySelectorAll('body *')].filter((e) => {
      if (e.closest('.modal, .nav-mobile-panel, .genre-row, .tools-menu, #editor-app')) return false;
      const st = getComputedStyle(e); if (st.position === 'fixed' || st.display === 'none') return false;
      const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1);
    }).slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
    return {
      overflow: document.documentElement.scrollWidth - vw,
      offenders,
      edges: {
        header: left(document.querySelector('.nav-logo')),
        heading: left(document.querySelector('h1')),
        section: left(document.querySelector('section .sec-h')),
        footer: left(document.querySelector('footer .foot-logo')),
      },
      headerRight: Math.round(headerRight), colRight: Math.round(colRight),
      navLinksShown: visible('.site-nav-links a').length, hamburgerShown: visible('.site-nav .nav-hamburger').length,
    };
  });
}

for (const path of ['/', '/library', '/privacy', '/terms']) {
  test(`${path}: no horizontal overflow and header/main/footer share one column at 360–1920px`, async ({ page }, testInfo) => {
    test.skip(desktopOnly(testInfo), 'width sweep runs once on desktop Chrome');
    const problems = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(300);
      const m = await measureLayout(page);
      if (m.overflow > 0) problems.push(`@${width}: overflow ${m.overflow}px (${m.offenders.join(', ')})`);
      if (m.offenders.length) problems.push(`@${width}: outside viewport: ${m.offenders.join(', ')}`);
      const edges = Object.entries(m.edges).filter(([, v]) => v !== null);
      const ref = m.edges.header;
      for (const [name, v] of edges) if (Math.abs(v - ref) > 1) problems.push(`@${width}: ${name} starts at ${v}px, header at ${ref}px`);
      if (m.headerRight > m.colRight + 1) problems.push(`@${width}: header content ends at ${m.headerRight}px, column ends at ${m.colRight}px`);
      if (['/', '/library'].includes(path)) {
        if (width <= 1024 && (m.navLinksShown > 0 || m.hamburgerShown !== 1)) problems.push(`@${width}: expected menu button instead of inline links`);
        if (width > 1024 && m.navLinksShown === 0) problems.push(`@${width}: expected inline nav links`);
      }
    }
    expect(problems).toEqual([]);
  });
}

test('mobile menu opens inside the screen and lists the navigation', async ({ page }, testInfo) => {
  test.skip(mobileOnly(testInfo), 'mobile header only');
  await page.goto('/');
  await page.click('#navHamburger');
  const panel = page.locator('#navMobilePanel');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Номууд' })).toBeVisible();
  const box = await panel.boundingBox();
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('editor demo fits 360–1920px without sideways scrolling', async ({ page }, testInfo) => {
  test.skip(desktopOnly(testInfo), 'width sweep runs once on desktop Chrome');
  const problems = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/editor?demo=1');
    await waitForEditor(page);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) problems.push(`@${width}px overflows by ${o}px`);
  }
  expect(problems).toEqual([]);
});

test('tools menu and side panel work from the keyboard', async ({ page }, testInfo) => {
  test.skip(desktopOnly(testInfo), 'keyboard flow is a desktop flow');
  await page.goto('/editor?demo=1');
  await waitForEditor(page);
  const toolsBtn = page.locator('[aria-controls="toolsMenu"]');
  await toolsBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toolsMenu')).toHaveClass(/open/);
  await expect(toolsBtn).toHaveAttribute('aria-expanded', 'true');
  const first = await page.evaluate(() => document.activeElement.textContent.trim());
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement.textContent.trim());
  expect(second).not.toBe(first);
  await page.keyboard.press('Escape');
  await expect(page.locator('#toolsMenu')).not.toHaveClass(/open/);
  await expect(toolsBtn).toBeFocused();

  // side panel: tabs switch with arrow keys, the panel can be hidden and shown again
  await page.locator('#ptab-notes').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#ptab-ai')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#aiStatus')).toHaveText('Демод идэвхгүй');
  await page.click('#togglePanelBtn');
  await expect(page.locator('.ed-ai-panel')).toBeHidden();
  await page.click('#togglePanelBtn');
  await expect(page.locator('.ed-ai-panel')).toBeVisible();

  // focus mode hides both side columns, Ctrl+Enter brings them back
  await page.locator('#editor .ed-content').first().click();
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('.ed-sidebar')).toBeHidden();
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('.ed-sidebar')).toBeVisible();
});

test('mobile drawers open, add a chapter and close with Escape / close button', async ({ page }, testInfo) => {
  test.skip(mobileOnly(testInfo), 'drawers exist only on narrow screens');
  await page.goto('/editor?demo=1');
  await waitForEditor(page);
  const before = await page.locator('.ed-chapter-item').count();
  await page.click('#mobileSidebarBtn');
  await expect(page.locator('.ed-sidebar')).toHaveClass(/mobile-open/);
  await expect(page.locator('#mobileSidebarBtn')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.ed-add-chapter').click();
  await expect(page.locator('.ed-chapter-item')).toHaveCount(before + 1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.ed-sidebar')).not.toHaveClass(/mobile-open/);
  await expect(page.locator('#mobileBackdrop')).not.toHaveClass(/show/);
  await page.click('#mobileAiBtn');
  await expect(page.locator('.ed-ai-panel')).toHaveClass(/mobile-open/);
  await page.click('.ed-panel-close');
  await expect(page.locator('.ed-ai-panel')).not.toHaveClass(/mobile-open/);
  // touch targets in the editor nav are at least 44px tall
  const small = await page.$$eval('.ed-nav button:not([hidden])', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.getAttribute('aria-label') || e.textContent).trim()));
  expect(small).toEqual([]);
});

test('signed-in books page and editor have no critical or serious accessibility violations', async ({ page }) => {
  const user = await createUser();
  await signInViaUI(page, user, 'editor');
  await waitForEditor(page);
  await waitSaved(page);
  expect(await axeBlocking(page), 'editor').toEqual([]);
  await page.goto('/books');
  await expect(page.locator('.lib-card').first()).toBeVisible({ timeout: 15_000 });
  expect(await axeBlocking(page), 'books').toEqual([]);
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(200);
    const m = await measureLayout(page);
    expect(m.overflow, `books @${width}`).toBe(0);
    expect(Math.abs(m.edges.heading - m.edges.header), `books heading vs header @${width}`).toBeLessThanOrEqual(1);
    expect(Math.abs(m.edges.footer - m.edges.header), `books footer vs header @${width}`).toBeLessThanOrEqual(1);
  }
});

test('cloud version history saves to Firestore and restores', async ({ page }, testInfo) => {
  test.skip(desktopOnly(testInfo), 'cloud flow runs once on desktop Chrome');
  const user = await createUser();
  await signInViaUI(page, user, 'editor');
  await waitForEditor(page);
  await typeInEditor(page, ' Эхний хувилбар.');
  await waitSaved(page);
  await page.evaluate(() => openHistory());
  await page.getByRole('button', { name: 'Одоо хувилбар хадгалах' }).click();
  await expect(page.locator('#cloud-snap-list .snap-item')).toHaveCount(1, { timeout: 15_000 });

  const bookId = await page.evaluate(() => window.NBookCurrentBookId);
  const vers = await fsGet(user, `/users/${user.uid}/books/${bookId}/versions`);
  expect(vers.body.documents.length).toBe(1);
  const vid = vers.body.documents[0].name.split('/').pop();
  const parts = await fsGet(user, `/users/${user.uid}/books/${bookId}/versions/${vid}/parts`);
  expect(parts.body.documents.length).toBeGreaterThanOrEqual(1);
  await page.evaluate(() => closeM('m-history'));

  await typeInEditor(page, ' Хоёр дахь өөрчлөлт.');
  await waitSaved(page);
  await page.evaluate(() => openHistory());
  page.once('dialog', (d) => d.accept());
  await page.locator('#cloud-snap-list .snap-btn-primary').first().click();
  await waitSaved(page);
  await expect(page.locator('#editor')).toContainText('Эхний хувилбар.');
  await expect(page.locator('#editor')).not.toContainText('Хоёр дахь өөрчлөлт.');
  // the state before the restore was itself kept as a cloud version
  await expect.poll(async () => (await fsGet(user, `/users/${user.uid}/books/${bookId}/versions`)).body.documents.length, { timeout: 15_000 }).toBe(2);
});

test('a book with 500+ documents deletes completely', async ({ page }, testInfo) => {
  test.skip(desktopOnly(testInfo), 'heavy data test runs once on desktop Chrome');
  test.setTimeout(120_000);
  const user = await createUser();
  const bookId = 'longbook';
  const name = (p) => `projects/demo-nbook/databases/(default)/documents/users/${user.uid}/books/${bookId}${p}`;
  const writes = [{ update: { name: name(''), fields: { title: { stringValue: 'Урт ном' }, updatedAt: { timestampValue: new Date().toISOString() } } } }];
  for (let i = 0; i < 520; i++) writes.push({ update: { name: name(`/chapters/c${i}`), fields: { title: { stringValue: 'Бүлэг ' + i }, content: { stringValue: '<p>x</p>' }, order: { integerValue: String(i) }, rev: { integerValue: '1' } } } });
  for (let i = 0; i < 3; i++) {
    writes.push({ update: { name: name(`/versions/v${i}`), fields: { parts: { integerValue: '1' }, clientTs: { integerValue: String(Date.now() + i) } } } });
    writes.push({ update: { name: name(`/versions/v${i}/parts/0000`), fields: { i: { integerValue: '0' }, data: { stringValue: '{}' } } } });
  }
  for (let i = 0; i < writes.length; i += 400) {
    const r = await fetch(`${FS_ROOT}:commit`, { method: 'POST', headers: { authorization: 'Bearer ' + user.token, 'content-type': 'application/json' }, body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
    expect(r.status, await r.text()).toBe(200);
  }
  expect(writes.length).toBeGreaterThan(500);

  await signInViaUI(page, user, 'books');
  await page.waitForURL(/\/books/);
  await page.waitForFunction(() => window.NBookStore && window.NBookUser);
  const deleted = await page.evaluate(({ uid, bookId }) => window.NBookStore.deleteBook(uid, bookId), { uid: user.uid, bookId });
  expect(deleted).toBe(writes.length);
  expect((await fsGet(user, `/users/${user.uid}/books/${bookId}`)).status).toBe(404);
  const left = await fsGet(user, `/users/${user.uid}/books/${bookId}/chapters`);
  expect((left.body && left.body.documents) || []).toEqual([]);
  const leftParts = await fsGet(user, `/users/${user.uid}/books/${bookId}/versions/v0/parts`);
  expect((leftParts.body && leftParts.body.documents) || []).toEqual([]);
});
