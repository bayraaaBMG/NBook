// Editor as a daily writer uses it: empty-page prompt, zoom (incl. fit modes), collapsible
// side rails, toolbar formatting, undo/redo, chapters, notes, autosave, export, images,
// light/dark themes and 1–300 page chapters. Runs in demo mode unless a test signs in.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const H = require('./helpers');

const isDesktop = (ti) => ti.project.name === 'desktop-chrome';
const narrow = (page) => page.evaluate(() => window.matchMedia('(max-width: 900px)').matches);
async function withChapterList(page, fn) {
  const n = await narrow(page);
  if (n) await page.click('#mobileSidebarBtn');
  await fn();
  if (n) await page.evaluate(() => closeDrawers());
}
async function openDemo(page, { theme } = {}) {
  await page.addInitScript((t) => {
    if (window !== window.top) return; // auth helper iframes have no storage access
    localStorage.setItem('nbook_onboarded', '1');
    if (t) localStorage.setItem('nbook_theme', t);
  }, theme || '');
  await page.goto('/editor?demo=1');
  await H.waitForEditor(page);
}
// Secondary tools live in the grouped sheet when the toolbar is folded; open it if needed.
async function tool(page, title) {
  const b = page.locator(`#edToolbar button[title^="${title}"]`);
  if (!(await b.isVisible())) await page.click('#tbMoreBtn');
  await b.click();
}
async function selectFirstParagraph(page) {
  await page.evaluate(() => {
    const p = document.querySelector('#editor .ed-content p');
    const r = document.createRange(); r.selectNodeContents(p);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.getElementById('editor').focus();
    s.removeAllRanges(); s.addRange(r);
  });
}

// Desktop: the "Гаргах" button in the top bar. Mobile: the same dialog from the tools menu.
async function openExport(page) {
  if (await narrow(page)) {
    await page.getByRole('button', { name: 'Хэрэгсэл' }).click();
    await page.locator('#toolsMenu button', { hasText: 'Гаргах: PDF' }).click();
  } else {
    await page.getByRole('button', { name: 'Гаргах', exact: true }).click();
  }
  await expect(page.locator('#m-export')).toBeVisible();
}

test.beforeEach(async ({ context }) => { await H.useEmulator(context); });

test('empty chapter shows a readable writing prompt and 0-minute reading time', async ({ page }) => {
  const errors = H.watchErrors(page);
  await openDemo(page);
  await withChapterList(page, () => page.locator('#chapterList .ed-chapter-item').nth(1).click());
  const first = page.locator('#editor .ed-content').first();
  await expect(first).toHaveClass(/ed-is-empty/);
  const ph = await first.evaluate((el) => {
    const st = getComputedStyle(el, '::before');
    return { content: st.content, color: st.color };
  });
  expect(ph.content).toContain('бичиж эхэлнэ');
  await expect(page.locator('#chapterWordCount')).toHaveText('0 үг');
  await expect(page.locator('#chapterReadTime')).toHaveText('0 мин уншлага');
  await first.click();
  await page.keyboard.type('Эхний өгүүлбэр');
  await expect(first).not.toHaveClass(/ed-is-empty/);
  await expect(page.locator('#chapterReadTime')).toHaveText('1 мин уншлага');
  expect(errors).toEqual([]);
});

test('zoom: fit width, fit page, 150% and +/- steps never produce NaN', async ({ page }, ti) => {
  test.skip(!isDesktop(ti), 'zoom controls are desktop-only; mobile shows a fluid page');
  const errors = H.watchErrors(page);
  await openDemo(page);
  const geo = () => page.evaluate(() => {
    const w = document.getElementById('edWriting');
    const pg = document.querySelector('#editor .ed-page');
    return { zoom: getComputedStyle(w).getPropertyValue('--pg-zoom').trim(), sel: document.getElementById('zoomSelect').value,
      pageW: pg.getBoundingClientRect().width, pageH: pg.getBoundingClientRect().height, availW: w.clientWidth, availH: w.clientHeight };
  });
  const base = await geo();
  await page.selectOption('#zoomSelect', 'fitw');
  let g = await geo();
  expect(Number.isFinite(parseFloat(g.zoom))).toBe(true);
  expect(g.sel).toBe('fitw');
  expect(Math.abs(g.pageW - (g.availW - 48))).toBeLessThan(g.availW * 0.03);
  await page.selectOption('#zoomSelect', 'fitp');
  g = await geo();
  expect(Number.isFinite(parseFloat(g.zoom))).toBe(true);
  expect(g.sel).toBe('fitp');
  expect(g.pageH).toBeLessThanOrEqual(g.availH);
  await page.selectOption('#zoomSelect', '1.5');
  g = await geo();
  expect(g.sel).toBe('1.5');
  expect(g.pageW / base.pageW).toBeCloseTo(1.5, 1);
  await page.getByRole('button', { name: 'Томруулах' }).click();
  expect((await geo()).sel).toBe('2');
  await page.getByRole('button', { name: 'Томруулах' }).click();
  expect((await geo()).sel).toBe('2');
  await page.getByRole('button', { name: 'Жижигрүүлэх' }).click();
  expect((await geo()).sel).toBe('1.5');
  const over = await page.evaluate(() => [...document.querySelectorAll('#editor .ed-content')].filter((c) => c.scrollHeight > c.clientHeight + 2 && c.children.length > 1).length);
  expect(over).toBe(0);
  expect(errors).toEqual([]);
});

test('both side rails collapse, the writing area grows, and the choice persists', async ({ page }, ti) => {
  test.skip(!isDesktop(ti), 'on mobile both rails are drawers already');
  await openDemo(page);
  const width = () => page.locator('#edWriting').evaluate((el) => el.getBoundingClientRect().width);
  const w0 = await width();
  await page.click('#toggleSidebarBtn');
  await expect(page.locator('.ed-sidebar')).toBeHidden();
  await expect(page.locator('#toggleSidebarBtn')).toHaveAttribute('aria-pressed', 'false');
  await page.click('#togglePanelBtn');
  await expect(page.locator('.ed-ai-panel')).toBeHidden();
  expect(await width()).toBeGreaterThan(w0 + 400);
  await page.reload();
  await H.waitForEditor(page);
  await expect(page.locator('.ed-sidebar')).toBeHidden();
  await expect(page.locator('.ed-ai-panel')).toBeHidden();
  await page.locator('#editor .ed-content').first().click();
  await page.keyboard.press('Control+Backslash');
  await expect(page.locator('.ed-sidebar')).toBeVisible();
  await expect(page.locator('.ed-ai-panel')).toBeVisible();
});

test('toolbar formatting, undo/redo, chapters, notes and autosave all work', async ({ page }) => {
  const errors = H.watchErrors(page);
  await openDemo(page);
  const html = () => page.locator('#editor').evaluate((el) => el.innerHTML);
  await selectFirstParagraph(page);
  await tool(page, 'Тод (Ctrl+B)');
  expect(await html()).toMatch(/<(b|strong)>/);
  await selectFirstParagraph(page);
  await tool(page, 'Налуу (Ctrl+I)');
  expect(await html()).toMatch(/<(i|em)>/);
  await selectFirstParagraph(page);
  await tool(page, 'Доогуур зур (Ctrl+U)');
  expect(await html()).toMatch(/<u>/);
  await selectFirstParagraph(page);
  await tool(page, 'Төв');
  expect(await html()).toMatch(/text-align:\s*center/);
  await selectFirstParagraph(page);
  await tool(page, 'Жагсаалт');
  expect(await html()).toMatch(/<ul>/);
  await tool(page, 'Буцаах');
  expect(await html()).not.toMatch(/<ul>/);
  await tool(page, 'Давтах');
  expect(await html()).toMatch(/<ul>/);
  await tool(page, 'Буцаах');

  await withChapterList(page, () => page.locator('button.ed-add-chapter').click());
  await expect(page.locator('#sb-chapters')).toHaveText('3');
  await expect(page.locator('#sb-chapter')).toHaveText('3');
  await H.typeInEditor(page, 'Гурав дахь бүлгийн мөр');

  if (await narrow(page)) await page.click('#mobileAiBtn');
  await page.click('#noteAddBtn');
  await page.fill('#noteName', 'Тэмүжин');
  await page.fill('#noteDetail', 'Гол дүр');
  await page.locator('#noteForm button[type=submit]').click();
  await expect(page.locator('#panelNotesList')).toContainText('Тэмүжин');
  await expect(page.locator('#noteForm')).toBeHidden();
  if (await narrow(page)) await page.evaluate(() => closeDrawers());

  await H.waitSaved(page);
  await page.reload();
  await H.waitForEditor(page);
  await expect(page.locator('#chapterList .ed-chapter-item')).toHaveCount(3);
  await withChapterList(page, () => page.locator('#chapterList .ed-chapter-item').first().click());
  expect(await html()).toMatch(/<(b|strong)>/);
  await page.evaluate(() => openSidePanel('notes'));
  await expect(page.locator('#panelNotesList')).toContainText('Тэмүжин');
  expect(errors).toEqual([]);
});

test('export: PDF print view, TXT and backup files from the export dialog', async ({ page }, ti) => {
  await openDemo(page);
  await openExport(page);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('#m-export button.export-opt').nth(0).click()]);
  await popup.waitForLoadState();
  await expect(popup.locator('body')).toContainText('Энэ бол туршилтын хуудас');
  await popup.close();
  await openExport(page);
  const [txt] = await Promise.all([page.waitForEvent('download'), page.locator('#m-export button.export-opt', { hasText: 'Текст' }).click()]);
  expect(txt.suggestedFilename()).toMatch(/\.txt$/);
  await openExport(page);
  const [bak] = await Promise.all([page.waitForEvent('download'), page.locator('#m-export button.export-opt', { hasText: 'Нөөц файл' }).click()]);
  expect(bak.suggestedFilename()).toMatch(/\.json$/);
});

test('image: demo explains it needs an account; signed-in insert uploads and saves', async ({ page }, ti) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await openDemo(page);
  await page.locator('#editor .ed-content').first().click();
  await page.setInputFiles('#imgFileInput', { name: 'a.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#toast')).toContainText('Туршилтын горимд зураг оруулах боломжгүй');

  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.locator('#editor .ed-content').first().click();
  await page.setInputFiles('#imgFileInput', { name: 'a.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#editor figure img')).toHaveCount(1, { timeout: 20_000 });
  await H.waitSaved(page);

  // Storage rules (storage.rules, enforced by the emulator): the owner can list their book's
  // images, another signed-in user and anonymous requests cannot; deleting the book's images works.
  const bookId = await page.evaluate(() => window.NBookCurrentBookId);
  const bucket = 'http://127.0.0.1:9199/v0/b/demo-nbook.appspot.com/o';
  const prefix = encodeURIComponent(`users/${user.uid}/books/${bookId}/images/`);
  const list = (token) => fetch(`${bucket}?prefix=${prefix}`, { headers: token ? { Authorization: 'Firebase ' + token } : {} });
  const mine = await list(user.token);
  expect(mine.status).toBe(200);
  expect(((await mine.json()).items || []).length).toBe(1);
  const other = await H.createUser();
  expect((await list(other.token)).status).toBe(403);
  expect((await list(null)).status).toBe(403);
  expect(await page.evaluate(([u, b]) => window.NBookStorage.deleteBookImages(u, b), [user.uid, bookId])).toBe(1);
  expect(((await (await list(user.token)).json()).items || []).length).toBe(0);
});

for (const theme of ['light', 'dark']) {
  test(`${theme} theme: no serious accessibility issues, visible prompt, matching scrollbars`, async ({ page }) => {
    await openDemo(page, { theme });
    await withChapterList(page, () => page.locator('#chapterList .ed-chapter-item').nth(1).click());
    const r = await new AxeBuilder({ page }).include('#editor-app').analyze();
    const bad = r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    expect(bad).toEqual([]);
    const c = await page.evaluate(() => {
      const lum = (s) => { const [r, g, b] = s.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const mix = (fg, bg) => { const f = fg.match(/[\d.]+/g).map(Number), b = bg.match(/[\d.]+/g).map(Number); const a = f[3] ?? 1; return `rgb(${f[0] * a + b[0] * (1 - a)},${f[1] * a + b[1] * (1 - a)},${f[2] * a + b[2] * (1 - a)})`; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const content = document.querySelector('#editor .ed-content');
      const sheet = getComputedStyle(document.querySelector('#editor .ed-page')).backgroundColor;
      const ph = getComputedStyle(content, '::before').color;
      return { placeholder: ratio(mix(ph, sheet), sheet), text: ratio(mix(getComputedStyle(content).color, sheet), sheet),
        scheme: getComputedStyle(document.documentElement).colorScheme, caret: getComputedStyle(content).caretColor };
    });
    expect(c.placeholder).toBeGreaterThanOrEqual(3);
    expect(c.text).toBeGreaterThanOrEqual(7);
    expect(c.scheme).toBe(theme === 'dark' ? 'dark' : 'normal');
    expect(c.caret).not.toBe('auto');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
  });
}

test('300-page chapter paginates completely, stays editable, and 1-page books stay one page', async ({ page }, ti) => {
  test.setTimeout(120_000);
  const errors = H.watchErrors(page);
  await page.addInitScript(() => {
    if (window !== window.top || sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const s = 'Тал нутгийн салхи өвс ногоог илбэн, алсын уулс цэнхэр манан дунд нуугдана. ';
    const big = ('<p>' + s.repeat(6) + '</p>').repeat(1200);
    const one = '<p>' + s + '</p>';
    const now = Date.now();
    localStorage.setItem('nbook_onboarded', '1');
    localStorage.setItem('nbook_demo_v1', JSON.stringify({ books: { big: {
      meta: { title: 'Урт ном', author: 'Тест', genre: 'Роман', goal: 500, description: '', totalWords: 79200, chapterCount: 2, createdAt: now, updatedAt: now },
      chapters: { a: { title: 'Урт бүлэг', order: 0, rev: 1, words: 79200, updatedAt: now, content: big },
        b: { title: 'Богино бүлэг', order: 1, rev: 1, words: 11, updatedAt: now, content: one } },
      vsAssets: {}, vsStoryboard: {} } } }));
  });
  const t0 = Date.now();
  await page.goto('/editor?demo=1');
  await H.waitForEditor(page);
  const pages = () => page.locator('#editor > .ed-page').count();
  if (isDesktop(ti)) {
    await expect.poll(pages, { timeout: 30_000 }).toBeGreaterThanOrEqual(280);
    expect(Date.now() - t0, 'ms until 300 pages are laid out').toBeLessThan(20_000);
    const over = await page.evaluate(() => [...document.querySelectorAll('#editor .ed-content')].filter((c) => c.scrollHeight > c.clientHeight + 2 && c.children.length > 1).length);
    expect(over).toBe(0);
    await expect(page.locator('#pageCountLbl')).toHaveText(`${await pages()} хуудас`);
    const first = page.locator('#editor .ed-content').first();
    await first.click({ position: { x: 20, y: 10 } });
    const t1 = Date.now();
    await page.keyboard.type('Шинэ эхлэл. ');
    expect(Date.now() - t1, 'ms to type 12 characters on page 1 of 300').toBeLessThan(4_000);
    await expect(first).toContainText('Шинэ эхлэл.');
  } else {
    // Mobile shows one fluid sheet: the whole chapter must load and stay inside the screen.
    await expect(page.locator('#editor')).toContainText('Тал нутгийн салхи');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ov).toBe(0);
  }
  await withChapterList(page, () => page.locator('#chapterList .ed-chapter-item').nth(1).click());
  await expect.poll(pages).toBe(1);
  await expect(page.locator('#pageCountLbl')).toHaveText('1 хуудас');
  expect(errors).toEqual([]);
});

test('toolbar never scrolls sideways; narrow screens get a grouped format sheet', async ({ page }) => {
  await openDemo(page);
  const tb = page.locator('#edToolbar');
  const sideways = () => tb.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await sideways()).toBe(0);
  if (!(await narrow(page))) {
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect.poll(sideways).toBe(0);
    await expect(page.locator('#tbMoreBtn')).toBeVisible();
    return;
  }
  await page.click('#tbMoreBtn');
  await expect(page.locator('#tbMoreBtn')).toHaveAttribute('aria-expanded', 'true');
  for (const label of ['Хэв маяг', 'Үсэг', 'Догол мөр', 'Жагсаалт, оруулах']) {
    await expect(page.locator(`.tb-group[data-label="${label}"]`)).toBeVisible();
  }
  await expect(page.locator('button[title="Төв"]')).toBeVisible();
  await page.evaluate(() => {
    const p = document.querySelector('#editor .ed-content p');
    const r = document.createRange(); r.setStart(p.firstChild, 0); r.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  await page.locator('.tb-group[data-label="Хэв маяг"] select').first().selectOption('h2');
  await expect(page.locator('#editor .ed-content h2')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tbMoreBtn')).toHaveAttribute('aria-expanded', 'false');
  expect(await sideways()).toBe(0);
});

for (const theme of ['light', 'dark']) {
  test(`Visual Studio (${theme}): themed, no serious accessibility issues, fits the screen`, async ({ page }) => {
    const user = await H.createUser();
    await H.signInViaUI(page, user);
    await H.waitForEditor(page);
    await page.evaluate((t) => localStorage.setItem('nbook_theme', t), theme);
    await page.goto('/visual-studio');
    await expect(page.locator('#authGate')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('#vsBody')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme') || 'light')).toBe(theme);
    const r = await new AxeBuilder({ page }).analyze();
    const bad = r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}
