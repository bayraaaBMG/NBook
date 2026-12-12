// Phase 4 writing tools: Word/EPUB export and import, book structure, rule-based checks,
// timeline and mentions, voice typing, print preview and the free Firestore image store.
const { test, expect } = require('@playwright/test');
const H = require('./helpers');

const narrow = (page) => page.evaluate(() => window.matchMedia('(max-width: 900px)').matches);
async function openDemo(page) {
  await page.addInitScript(() => { if (window === window.top) localStorage.setItem('nbook_onboarded', '1'); });
  await page.goto('/editor?demo=1');
  await H.waitForEditor(page);
}
async function menu(page, text) {
  await page.getByRole('button', { name: 'Хэрэгсэл' }).click();
  await page.locator('#toolsMenu button', { hasText: text }).click();
}
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test.beforeEach(async ({ context }) => { await H.useEmulator(context); });

test('Word and EPUB: export keeps structure, formatting and images, and imports back', async ({ page }) => {
  const errors = H.watchErrors(page);
  await openDemo(page);
  const r = await page.evaluate(async (png) => {
    const IO = window.NBookIO;
    const book = { title: 'Өглөөний ном', author: 'Бат Үүрээ', setup: { w: 148, h: 210, marginTop: 20, marginBottom: 20, marginLeft: 18, marginRight: 18, showHeader: true, numbering: 'bottom-center' },
      chapters: [
        { title: 'Өмнөх үг', html: '<p>Уншигчдаа.</p>' },
        { title: 'Эхлэл', html: '<p>Энгийн <strong>тод</strong> ба <em>налуу</em> үг.</p><ul><li>нэг</li><li>хоёр</li></ul><figure><img src="data:image/png;base64,' + png + '" alt=""><figcaption>Зураг</figcaption></figure>' },
        { title: 'Хавсралт', html: '<p style="text-align:center">Төгсгөл</p>' },
      ] };
    // Real Word files are deflate-compressed: rebuild ours that way to exercise the inflate path.
    async function deflateZip(map) {
      const te = new TextEncoder(); const parts = []; const cd = []; let off = 0;
      for (const [name, data] of map) {
        const comp = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
        const n = te.encode(name); const crc = IO.crc32(data);
        const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(8, 8, true); lh.setUint32(14, crc, true); lh.setUint32(18, comp.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, n.length, true);
        const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, 8, true); ch.setUint32(16, crc, true); ch.setUint32(20, comp.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, n.length, true); ch.setUint32(42, off, true);
        parts.push(lh.buffer, n, comp); cd.push(ch.buffer, n); off += 30 + n.length + comp.length;
      }
      const size = cd.reduce((s, p) => s + (p.byteLength || p.length), 0);
      const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, map.size, true); end.setUint16(10, map.size, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
      return new Blob([...parts, ...cd, end.buffer]).arrayBuffer();
    }
    const docx = await IO.toDocx(book);
    const files = await IO.unzip(await docx.arrayBuffer());
    const xml = new TextDecoder().decode(files.get('word/document.xml'));
    const wellFormed = ['word/document.xml', 'word/styles.xml', 'word/numbering.xml', '[Content_Types].xml', 'word/footer1.xml', 'word/header1.xml']
      .every((n) => !new DOMParser().parseFromString(new TextDecoder().decode(files.get(n)), 'application/xml').getElementsByTagName('parsererror').length);
    const back = await IO.fromDocx(await docx.arrayBuffer(), 'x');
    const epub = await IO.toEpub(book);
    const eb = new Uint8Array(await epub.arrayBuffer());
    const efiles = await IO.unzip(eb.buffer);
    const xhtmlOk = Array.from(efiles.keys()).filter((n) => n.endsWith('.xhtml') || n.endsWith('.opf') || n.endsWith('.ncx'))
      .every((n) => !new DOMParser().parseFromString(new TextDecoder().decode(efiles.get(n)), 'application/xml').getElementsByTagName('parsererror').length);
    const eback = await IO.fromEpub(eb.buffer, 'x');
    return {
      wellFormed, toc: /TOC \\o/.test(xml), page: /PAGE/.test(new TextDecoder().decode(files.get('word/footer1.xml'))),
      a5: /w:w="8391"/.test(xml), media: Array.from(files.keys()).some((k) => k.startsWith('word/media/')),
      font: /Times New Roman/.test(new TextDecoder().decode(files.get('word/styles.xml'))),
      docxTitles: back.chapters.map((c) => c.title), docxBold: /<strong>тод<\/strong>/.test(back.chapters[1].html), docxList: /<ul><li>нэг<\/li>/.test(back.chapters[1].html),
      docxImg: /<img src="data:image\/png/.test(back.chapters[1].html), docxCenter: /text-align:center/.test(back.chapters[2].html), docxTitle: back.title, docxAuthor: back.author,
      deflated: (await IO.fromDocx(await deflateZip(files), 'x')).chapters.length === 3,
      mimetypeFirst: new TextDecoder().decode(eb.subarray(30, 38)) === 'mimetype' && new TextDecoder().decode(eb.subarray(38, 58)) === 'application/epub+zip',
      xhtmlOk, epubImg: Array.from(efiles.keys()).some((k) => k.startsWith('OEBPS/images/')),
      epubTitles: eback.chapters.map((c) => c.title), epubAuthor: eback.author, epubBold: /<strong>тод<\/strong>/.test(eback.chapters[1].html),
    };
  }, PNG);
  expect(r.wellFormed).toBe(true);
  expect(r).toMatchObject({ toc: true, page: true, a5: true, media: true, font: true, docxBold: true, docxList: true, docxImg: true, docxCenter: true, docxTitle: 'Өглөөний ном', docxAuthor: 'Бат Үүрээ', deflated: true, mimetypeFirst: true, xhtmlOk: true, epubImg: true, epubAuthor: 'Бат Үүрээ', epubBold: true });
  expect(r.docxTitles).toEqual(['Өмнөх үг', 'Эхлэл', 'Хавсралт']);
  expect(r.epubTitles).toEqual(['Өмнөх үг', 'Эхлэл', 'Хавсралт']);

  // Export buttons download real files.
  for (const [label, ext] of [['Word', 'docx'], ['EPUB', 'epub']]) {
    if (await narrow(page)) await menu(page, 'Гаргах: PDF'); else await page.getByRole('button', { name: 'Гаргах', exact: true }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#m-export button.export-opt', { hasText: label }).click()]);
    expect(dl.suggestedFilename()).toMatch(new RegExp('\\.' + ext + '$'));
  }

  // Import a .docx through the UI: chapters are appended, nothing existing is removed.
  const before = await page.evaluate(() => chapters.length);
  const bytes = await page.evaluate(async () => {
    const b = await window.NBookIO.toDocx({ title: 'Импорт', chapters: [{ title: 'Шинэ бүлэг А', html: '<p>Агуулга А</p>' }, { title: 'Шинэ бүлэг Б', html: '<p>Агуулга Б</p>' }] });
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  page.on('dialog', (d) => d.accept());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), menu(page, 'Оруулах: Word')]);
  await chooser.setFiles({ name: 'import.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(bytes) });
  await expect(page.locator('#toast')).toContainText('2 бүлэг нэмэгдлээ');
  const after = await page.evaluate(() => chapters.map((c) => c.title));
  expect(after.length).toBe(before + 2);
  expect(after.slice(-2)).toEqual(['Шинэ бүлэг А', 'Шинэ бүлэг Б']);
  await expect(page.locator('#editor')).toContainText('Агуулга А');
  expect(errors).toEqual([]);
});

test('book structure, writing checks, timeline and character mentions', async ({ page }) => {
  await openDemo(page);
  page.on('dialog', (d) => d.accept());
  await menu(page, 'Номын бүтэц');
  await expect(page.locator('#m-structure')).toBeVisible();
  await page.locator('#structFront button', { hasText: 'Өмнөх үг' }).click();
  expect(await page.evaluate(() => chapters[0].title)).toBe('Өмнөх үг');
  await expect(page.locator('#structFront button', { hasText: 'Өмнөх үг' })).toBeDisabled();
  await expect(page.locator('#structList')).toContainText('Агуулга (автоматаар)');
  await page.locator('#m-structure .modal-close').click();

  // Checks find doubled words, mixed Latin/Cyrillic letters, spacing and punctuation problems.
  await H.typeInEditor(page, ' Болд байна байна.  Тэр гэрт ирэв ,дараа нь Бoлд унтав. тэгээд');
  await menu(page, 'Бичвэр шалгах');
  await page.getByRole('button', { name: 'Шалгах', exact: true }).click();
  const res = page.locator('#checkResults');
  for (const label of ['Давхардсан үг', 'Латин, кирилл үсэг холилдсон үг', 'Илүү зай', 'Цэг таслалын өмнө зай', 'Өгүүлбэр жижиг үсгээр эхэлсэн']) await expect(res).toContainText(label);
  await res.locator('.check-item', { hasText: 'Давхардсан үг' }).first().click();
  expect(await page.evaluate(() => getSelection().toString().replace(/\u00a0/g, ' '))).toBe('байна байна');

  // Timeline: an event linked to the open chapter; a character shows where it is mentioned.
  await page.evaluate(() => { notes.characters = [{ name: 'Болд', detail: '' }, { name: 'Сүхээ', detail: '' }]; notes.events = []; });
  await page.evaluate(() => { if (isNarrow() || document.body.classList.contains('ed-panel-hidden')) openSidePanel('notes'); else setPanelTab('notes'); });
  await page.locator('#ppane-notes .note-tab[data-tab="characters"]').click();
  await expect(page.locator('#panelNotesList')).toContainText('Дурдсан:');
  await expect(page.locator('#panelNotesList')).toContainText('Бичвэрт хараахан дурдагдаагүй');
  await page.locator('#ppane-notes .note-tab[data-tab="events"]').click();
  await page.click('#noteAddBtn');
  await expect(page.locator('#noteChapterWrap')).toBeVisible();
  await page.fill('#noteName', 'Болд гэртээ ирэв');
  await page.locator('#noteForm button[type=submit]').click();
  await expect(page.locator('#panelNotesList .timeline li')).toHaveCount(1);
  await expect(page.locator('#panelNotesList .tl-ch')).not.toHaveText('Бүлэггүй');
  // Book-wide check reports the character that never appears.
  await page.evaluate(() => { openTextCheck(); document.getElementById('checkScope').value = 'book'; runTextCheck(); });
  await expect(res).toContainText('Дүр бичвэрт алга');
  await expect(res).toContainText('Сүхээ');
});

test('voice typing inserts recognised Mongolian text where supported', async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRec { start() { setTimeout(() => { const res = [{ 0: { transcript: 'сайн байна уу' }, isFinal: true, length: 1 }]; this.onresult({ resultIndex: 0, results: res }); this.onend(); }, 50); } stop() { this.onend(); } }
    window.SpeechRecognition = FakeRec;
    localStorage.setItem('nbook_voice_ok', '1');
  });
  await openDemo(page);
  const btn = page.locator('#voiceBtn');
  await expect(btn).toHaveCount(1);
  await page.locator('#editor .ed-content').last().click();
  await page.keyboard.press('End');
  if (!(await btn.isVisible())) await page.click('#tbMoreBtn');
  await btn.click();
  await expect(page.locator('#editor')).toContainText('сайн байна уу');
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
});

test('print preview: table of contents, page numbers and A4/A5/B5 switch', async ({ page }) => {
  await openDemo(page);
  await page.evaluate(() => { pageSetup.numbering = 'bottom-center'; pageSetup.showHeader = true; });
  if (await narrow(page)) await menu(page, 'Гаргах: PDF'); else await page.getByRole('button', { name: 'Гаргах', exact: true }).click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('#m-export button.export-opt', { hasText: 'PDF' }).click()]);
  await expect(popup.locator('.toc')).toContainText('Агуулга');
  const css = await popup.locator('#pg').textContent();
  expect(css).toContain('counter(page)');
  expect(css).toContain('@top-center');
  await popup.selectOption('#sz', 'A5');
  await expect.poll(() => popup.evaluate(() => document.getElementById('pg').textContent)).toContain('148mm 210mm');
  await popup.close();
});

test('images without Firebase Storage are saved free in Firestore, owner-only, and reload', async ({ page }) => {
  await page.addInitScript(() => { if (window === window.top) sessionStorage.setItem('nbook_img_backend', 'firestore'); });
  const user = await H.createUser();
  await H.signInViaUI(page, user);
  await H.waitForEditor(page);
  await page.locator('#editor .ed-content').first().click();
  await page.setInputFiles('#imgFileInput', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('#editor figure[data-img-id] img')).toHaveCount(1, { timeout: 20_000 });
  await H.waitSaved(page);
  const bookId = await page.evaluate(() => window.NBookCurrentBookId);
  const imgId = await page.locator('#editor figure[data-img-id]').getAttribute('data-img-id');
  const chs = await H.listChapters(user, bookId);
  const saved = chs.find((c) => (c.content || '').includes(imgId));
  expect(saved).toBeTruthy();
  expect(saved.content).toContain('data:image/gif;base64,R0lGOD'); // placeholder only, not the picture
  expect(saved.content.length).toBeLessThan(5000);
  const mine = await H.fsGet(user, `/users/${user.uid}/books/${bookId}/images/${imgId}`);
  expect(mine.status).toBe(200);
  expect(mine.body.fields.data.stringValue).toMatch(/^data:image\/(webp|jpeg);base64,/);
  const other = await H.createUser();
  expect((await H.fsGet(other, `/users/${user.uid}/books/${bookId}/images/${imgId}`)).status).toBe(403);

  await page.reload();
  await H.waitForEditor(page);
  await expect.poll(() => page.locator('#editor figure[data-img-id] img').getAttribute('src'), { timeout: 15_000 }).toMatch(/^data:image\/(webp|jpeg)/);
  // Word export embeds the stored picture.
  const hasMedia = await page.evaluate(async () => { const f = await window.NBookIO.unzip(await (await window.NBookIO.toDocx(await exportBookModel())).arrayBuffer()); return Array.from(f.keys()).some((k) => k.startsWith('word/media/')); });
  expect(hasMedia).toBe(true);
  // Deleting the book removes its images too.
  await page.evaluate(([u, b]) => window.NBookStore.deleteBook(u, b), [user.uid, bookId]);
  expect((await H.fsGet(user, `/users/${user.uid}/books/${bookId}/images/${imgId}`)).status).toBe(404);
});
