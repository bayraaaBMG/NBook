// NBook — demo-mode store (editor?demo=1). Same API as src/services/store.js (window.NBookStore), but
// everything lives in this browser's localStorage under one key. Nothing is sent to Firebase,
// so a visitor can try the editor without an account and demo data can never mix with real
// cloud data. Chapter `rev` semantics match the cloud store, so the editor's conflict and
// offline-draft logic behaves the same way.
(function () {
  const KEY = 'nbook_demo_v1';
  const now = () => Date.now();
  const rid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 20) : now().toString(36) + Math.random().toString(36).slice(2, 10));

  function read() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.books) return d; } catch (e) {}
    return { books: {} };
  }
  function write(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); }
    catch (e) { const err = new Error('Хөтчийн санах ой дүүрсэн байна.'); err.code = 'nbook/demo-quota'; throw err; }
  }
  function book(d, bookId) {
    const b = d.books[bookId];
    if (!b) { const err = new Error('demo book not found'); err.code = 'not-found'; throw err; }
    return b;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function seed(d) {
    const id = rid();
    const p = (t) => '<p>' + t + '</p>';
    const wc = (h) => h.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const c1 = p('Энэ бол туршилтын хуудас. Энд хүссэнээ бичиж, засаж, хэлбэржүүлж болно.') +
      p('Зүүн талын жагсаалтаас бүлэг нэмж, нэрийг нь өөрчилж, чирж дарааллыг нь солиорой. Бичсэн зүйл тань автоматаар энэ хөтчид хадгалагдана.');
    d.books[id] = {
      meta: { title: 'Туршилтын ном', author: 'Зочин', genre: 'Роман', goal: 500, description: '', totalWords: wc(c1), chapterCount: 2, createdAt: now(), updatedAt: now() },
      chapters: {
        [rid()]: { title: 'Нэгдүгээр бүлэг', order: 0, rev: 1, words: wc(c1), updatedAt: now(), content: c1 },
        [rid()]: { title: 'Хоёрдугаар бүлэг', order: 1, rev: 1, words: 0, updatedAt: now(), content: '' }
      },
      vsAssets: {}, vsStoryboard: {}
    };
    return d;
  }

  async function listBooks() {
    let d = read();
    if (!Object.keys(d.books).length) { d = seed(d); write(d); }
    return Object.entries(d.books).map(([id, b]) => ({ id, ...clone(b.meta) })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  async function createBook(uid, meta) {
    const d = read(); const id = rid();
    d.books[id] = { meta: { title: meta.title || 'Шинэ ном', author: meta.author || '', genre: meta.genre || 'Роман', goal: meta.goal || 500, description: meta.description || '', totalWords: 0, chapterCount: 0, createdAt: now(), updatedAt: now() }, chapters: {}, vsAssets: {}, vsStoryboard: {} };
    write(d); return id;
  }
  async function saveBookMeta(uid, bookId, meta) {
    const d = read(); const b = book(d, bookId);
    Object.assign(b.meta, clone(meta), { updatedAt: now() }); write(d);
  }
  async function deleteBook(uid, bookId) {
    const d = read(); delete d.books[bookId]; write(d); return 1;
  }
  async function getBook(uid, bookId) {
    const d = read(); const b = d.books[bookId];
    return b ? { id: bookId, ...clone(b.meta) } : null;
  }
  async function listChapters(uid, bookId) {
    const b = book(read(), bookId);
    return Object.entries(b.chapters).map(([id, c]) => ({ id, ...clone(c) })).sort((a, b2) => (a.order || 0) - (b2.order || 0));
  }
  async function getChapter(uid, bookId, chapterId) {
    const b = read().books[bookId]; const c = b && b.chapters[chapterId];
    return c ? { id: chapterId, ...clone(c) } : null;
  }
  async function saveChapter(uid, bookId, chapter, order, opts) {
    const d = read(); const b = book(d, bookId);
    const cur = b.chapters[chapter.id];
    const serverRev = cur ? (cur.rev || 0) : 0;
    if (!(opts && opts.force) && cur && serverRev !== (chapter.rev || 0)) {
      const err = new Error('chapter changed in another tab'); err.code = 'nbook/conflict'; err.server = { id: chapter.id, ...clone(cur) }; throw err;
    }
    const rev = serverRev + 1;
    b.chapters[chapter.id] = Object.assign(cur || {}, { title: chapter.title || '', content: chapter.content || '', words: chapter.words || 0, order: order !== undefined ? order : 0, rev, updatedAt: now() });
    b.meta.updatedAt = now();
    write(d); return rev;
  }
  async function deleteChapterDoc(uid, bookId, chapterId) {
    const d = read(); delete book(d, bookId).chapters[chapterId]; write(d);
  }
  async function reorderChapters(uid, bookId, orderedIds) {
    const d = read(); const b = book(d, bookId);
    orderedIds.forEach((id, i) => { b.chapters[id] = Object.assign(b.chapters[id] || {}, { order: i, updatedAt: now() }); });
    write(d);
  }
  // Generic ordered sub-collections (Visual Studio assets / storyboard)
  const listOf = (field) => async (uid, bookId) => Object.entries(book(read(), bookId)[field] || {}).map(([id, x]) => ({ id, ...clone(x) })).sort((a, b) => (a.order || 0) - (b.order || 0));
  const saveOf = (field) => async (uid, bookId, item, order) => {
    const d = read(); const b = book(d, bookId); b[field] = b[field] || {};
    const id = item.id || rid(); const rest = clone(item); delete rest.id;
    b[field][id] = Object.assign(b[field][id] || {}, rest, order !== undefined ? { order } : {}, { updatedAt: now() });
    write(d); return id;
  };
  const delOf = (field) => async (uid, bookId, id) => { const d = read(); delete (book(d, bookId)[field] || {})[id]; write(d); };
  const reorderOf = (field) => async (uid, bookId, ids) => { const d = read(); const b = book(d, bookId); ids.forEach((id, i) => { if (b[field][id]) b[field][id].order = i; }); write(d); };

  // Versions are kept by the editor's local snapshots in demo mode; the cloud API is a no-op stub.
  const noVersions = async () => { const err = new Error('demo'); err.code = 'nbook/demo'; throw err; };

  window.NBookDemoStore = {
    isDemo: true,
    listBooks, createBook, saveBookMeta, deleteBook,
    listChapters, saveChapter, getChapter, getBook, deleteChapterDoc, reorderChapters,
    saveVersion: noVersions, listVersions: async () => [], getVersion: noVersions, deleteVersion: noVersions,
    listVsAssets: listOf('vsAssets'), saveVsAsset: saveOf('vsAssets'), deleteVsAsset: delOf('vsAssets'),
    listStoryboard: listOf('vsStoryboard'), saveStoryboardCard: saveOf('vsStoryboard'), deleteStoryboardCard: delOf('vsStoryboard'), reorderStoryboard: reorderOf('vsStoryboard'),
    reset() { localStorage.removeItem(KEY); }
  };
})();
