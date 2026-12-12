// NBook editor — auth-gated bootstrap helpers.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ AUTH-GATED CLOUD BOOTSTRAP ══
// Nothing in this file is shown (see #editor-app / #authGate in the markup) until a signed-in
// user's book has actually loaded from Firestore. No user → straight back to the landing page.
async function bootWithUser(user){
  window.NBookUser = user;
  const store = window.NBookStore;
  const emailEl = document.getElementById('toolsMenuUserEmail');
  if(emailEl) emailEl.textContent = (user.displayName || user.email || '');

  // Per-user local-only features (notes, snapshots) load now that we know who's signed in.
  notes = JSON.parse(localStorage.getItem('nbook_notes_'+user.uid) || '{"characters":[],"places":[],"notes":[]}');
  renderNotes();
  syncNotes();

  try{
    // Came here from "Энэ template-аар эхлэх" on the landing page — create that book now.
    const savedTpl = window.NBOOK_DEMO ? null : localStorage.getItem('nbook_selected_tpl');
    if(savedTpl !== null){
      localStorage.removeItem('nbook_selected_tpl');
      const idx = parseInt(savedTpl, 10);
      if(!isNaN(idx) && idx>=0 && idx<TEMPLATES.length){
        const t = TEMPLATES[idx];
        const tplChapters = [
          ...t.chapters.map((c,i)=>({id:uid(), title:c, content:i===0?t.content:'', words:i===0?countWords(t.content):0})),
          {id:uid(), title:'Шинэ бүлэг', content:'', words:0}
        ];
        const meta = { title:t.title, author:'Зохиолч нэр', genre:t.genre||'Роман', goal:500, description:t.desc||'' };
        const bookId = await store.createBook(user.uid, meta);
        for(let i=0;i<tplChapters.length;i++) tplChapters[i].rev = await store.saveChapter(user.uid, bookId, tplChapters[i], i);
        await store.saveBookMeta(user.uid, bookId, { totalWords: tplChapters.reduce((s,c)=>s+c.words,0), chapterCount: tplChapters.length });
        window.NBookCurrentBookId = bookId;
        localStorage.setItem('nbook_current_book_'+user.uid, bookId);
        chapters = tplChapters; currentChapter = 0; bookSettings = meta;
        coverState = { bg:'#234d3f', bg2:'#234d3f', icon:'📖', font:'serif' };
        pageSetup = Object.assign({}, DEFAULT_PAGE_SETUP);
        renderChapters(); loadChapter(0, true); markSaved(); afterBookLoaded();
        toast('✦ "' + t.title + '" загвараар ном үүслээ');
        openEditor();
        return;
      }
    }

    // Otherwise: reopen whichever book was open last, or the most recently updated one,
    // or — for a brand-new account — create a starter book so the editor isn't empty.
    const store2 = store;
    let books = await store2.listBooks(user.uid);
    // ?book=<id> (shareable/bookmarkable link from "Миний номнууд") wins over the remembered book.
    const urlBookId = new URLSearchParams(location.search).get('book');
    const rememberedId = localStorage.getItem('nbook_current_book_'+user.uid);
    let book = urlBookId ? books.find(b=>b.id===urlBookId) : null;
    if(urlBookId && !book) toast('⚠ Холбоосон дахь ном олдсонгүй — сүүлд нээсэн номыг нээлээ');
    if(!book && rememberedId) book = books.find(b=>b.id===rememberedId) || null;
    if(!book && books.length>0) book = books[0];
    if(!book){
      const meta = {title:'Миний ном', author:'Зохиолч нэр', genre:'Роман', goal:500, description:''};
      const defaults = defaultChapterSet();
      const newId = await store2.createBook(user.uid, meta);
      for(let i=0;i<defaults.length;i++) defaults[i].rev = await store2.saveChapter(user.uid, newId, defaults[i], i);
      await store2.saveBookMeta(user.uid, newId, { totalWords:0, chapterCount:defaults.length });
      book = { id:newId, ...meta, totalWords:0, chapterCount:defaults.length };
    }

    window.NBookCurrentBookId = book.id;
    localStorage.setItem('nbook_current_book_'+user.uid, book.id);
    bookSettings = { title:book.title, author:book.author, genre:book.genre, goal:book.goal||500, description:book.description||'' };
    coverState = { bg:book.coverBg||'#234d3f', bg2:book.coverBg2||'#234d3f', icon:book.coverIcon||'📖', font:'serif' };
    pageSetup = Object.assign({}, DEFAULT_PAGE_SETUP, book.pageSetup||{});
    let loadedChapters = await store2.listChapters(user.uid, book.id);
    if(loadedChapters.length===0){
      loadedChapters = defaultChapterSet();
      for(let i=0;i<loadedChapters.length;i++) loadedChapters[i].rev = await store2.saveChapter(user.uid, book.id, loadedChapters[i], i);
    }
    chapters = loadedChapters;
    currentChapter = 0;
    renderChapters(); loadChapter(0, true); markSaved(); afterBookLoaded();
    const ttl = document.querySelector('.ed-book-title');
    if(ttl) ttl.innerHTML = 'N<span style="color:#c4a574;font-style:italic">Book</span> — ' + esc(book.title||'Миний ном');
    openEditor();
  }catch(err){
    console.error('NBook: cloud boot failed —', err);
    // Never open an editor that looks saved but isn't connected to the book (that used to
    // happen here and silently lost everything typed). Explain and offer a retry instead.
    showBootError(isOfflineError(err)
      ? 'Интернет холболт алга байна. Холболт сэргэхэд автоматаар дахин ачаална.'
      : (window.NBookAuth ? window.NBookAuth.mapError(err.code, err) : 'Ном ачаалахад алдаа гарлаа.'));
  }
}

function showBootError(msg){
  const gate = document.getElementById('authGate');
  if(!gate) { toast('⚠ '+msg); return; }
  gate.innerHTML = '<div role="alert" style="max-width:420px;text-align:center;padding:24px">'
    +'<div style="font-size:18px;font-weight:600;margin-bottom:8px">Номыг ачаалж чадсангүй</div>'
    +'<div style="font-size:14px;color:var(--ink-60);margin-bottom:18px">'+esc(msg)+'</div>'
    +'<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">'
    +'<button type="button" onclick="location.reload()" style="padding:10px 18px;border-radius:8px;border:none;background:var(--blue);color:#fff;cursor:pointer;font-size:14px">Дахин оролдох</button>'
    +'<a href="books" style="padding:10px 18px;border-radius:8px;border:1px solid var(--border);color:var(--ink);text-decoration:none;font-size:14px">Миний номнууд</a>'
    +'</div></div>';
  window.addEventListener('online', ()=>location.reload(), { once:true });
}

function startDemo(){
  // Demo: no account, no Firebase reads/writes. The demo store keeps everything in this
  // browser, and AI, image upload and cloud versions are switched off.
  window.NBookStore = window.NBookDemoStore;
  window.NBookStorage = null;
  document.body.classList.add('is-demo');
  const bar = document.getElementById('demoBar');
  if(bar) bar.hidden = false;
  const out = document.getElementById('toolsMenuLogout');
  if(out){ out.textContent = 'Бүртгүүлж, номоо хадгалах'; out.onclick = ()=>{ location.href = 'index?auth=signup'; }; }
  bootWithUser({ uid:'demo', displayName:'Зочин', email:'', isDemo:true });
}
function resetDemo(){
  if(!confirm('Туршилтын номыг устгаад шинээр эхлэх үү?')) return;
  window.NBookDemoStore.reset();
  Object.keys(localStorage).filter(k=>/^nbook_(draft|snapshots|notes|current_book)_demo/.test(k)).forEach(k=>localStorage.removeItem(k));
  location.href = 'editor?demo=1';
}

