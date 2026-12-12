// NBook editor — cloud sync engine and conflict handling.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ CLOUD SYNC HELPERS (Firestore) ══
async function cloudDeleteChapter(chapterId){
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore) return;
  try{
    await window.NBookStore.deleteChapterDoc(window.NBookUser.uid, window.NBookCurrentBookId, chapterId);
    await window.NBookStore.reorderChapters(window.NBookUser.uid, window.NBookCurrentBookId, chapters.map(c=>c.id));
    await window.NBookStore.saveBookMeta(window.NBookUser.uid, window.NBookCurrentBookId, {
      totalWords: chapters.reduce((s,c)=>s+c.words,0), chapterCount: chapters.length
    });
  }catch(err){ markSaveError(err); }
}
async function cloudResyncOrder(){
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore) return;
  try{
    await window.NBookStore.reorderChapters(window.NBookUser.uid, window.NBookCurrentBookId, chapters.map(c=>c.id));
  }catch(err){ markSaveError(err); }
}

// Toolbar
function fmt(cmd){
  document.getElementById('editor').focus();
  document.execCommand(cmd,false,null);
  markUnsaved(); scheduleSave();
  quickReflowFrom(getActivePageIndex());
  scheduleFullReflow();
}
function formatBlock(tag){
  if(!tag) return;
  document.getElementById('editor').focus();
  document.execCommand('formatBlock',false,tag);
  markUnsaved(); scheduleSave();
  quickReflowFrom(getActivePageIndex());
  scheduleFullReflow();
}

function draftPrefix(bookId){ return 'nbook_draft_'+(window.NBookUser?window.NBookUser.uid:'anon')+'_'+(bookId||window.NBookCurrentBookId)+'_'; }
function writeDraft(ch){
  if(!window.NBookUser || !window.NBookCurrentBookId) return;
  try{ localStorage.setItem(draftPrefix()+ch.id, JSON.stringify({ title:ch.title, content:ch.content, words:ch.words||0, baseRev:ch.rev||0, ts:Date.now() })); }
  catch(e){ console.warn('NBook: local draft not written —', e); }
}
function readDraft(id){ try{ return JSON.parse(localStorage.getItem(draftPrefix()+id)||'null'); }catch(e){ return null; } }
function clearDraft(id){ try{ localStorage.removeItem(draftPrefix()+id); }catch(e){} }
function clearBookDrafts(bookId){
  try{ const pre=draftPrefix(bookId); Object.keys(localStorage).filter(k=>k.startsWith(pre)).forEach(k=>localStorage.removeItem(k)); }catch(e){}
}
function markChapterDirty(ch){ dirtyChapters.add(ch.id); writeDraft(ch); }
function isOfflineError(err){ return !navigator.onLine || (err && ['unavailable','deadline-exceeded'].includes(err.code)); }
function markOffline(){
  const dot=document.getElementById('savedDot'), txt=document.getElementById('savedTxt');
  if(dot) dot.style.background='#f59e0b';
  if(txt) txt.textContent='Офлайн — энэ төхөөрөмж дээр хадгалагдсан';
}

async function saveToLibrary(){
  saveCurrentChapter();
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore) return;
  if(syncInFlight){ syncAgain = true; return syncInFlight; }
  const uidv = window.NBookUser.uid, bookId = window.NBookCurrentBookId;
  syncInFlight = (async ()=>{
    do{
      syncAgain = false;
      if(!navigator.onLine){ markOffline(); return; }
      markSaving();
      try{
        for(const id of Array.from(dirtyChapters)){
          if(window.NBookCurrentBookId !== bookId) return; // book switched mid-save; drafts keep the rest
          const idx = chapters.findIndex(c=>c.id===id);
          if(idx<0){ dirtyChapters.delete(id); clearDraft(id); continue; }
          const ch = chapters[idx];
          const sentContent = ch.content, sentTitle = ch.title;
          ch.rev = await window.NBookStore.saveChapter(uidv, bookId, ch, idx);
          if(ch.content===sentContent && ch.title===sentTitle){ dirtyChapters.delete(id); clearDraft(id); }
          else writeDraft(ch); // typed during the save: keep the draft, now based on the new rev
        }
        await window.NBookStore.saveBookMeta(uidv, bookId, {
          title: bookSettings.title, author: bookSettings.author, genre: bookSettings.genre,
          goal: bookSettings.goal, description: bookSettings.description,
          totalWords: chapters.reduce((s,c)=>s+(c.words||0),0), chapterCount: chapters.length,
          pageSetup: Object.assign({}, pageSetup)
        });
        if(dirtyChapters.size===0) markSaved(); else syncAgain = true;
      }catch(err){
        if(err && err.code==='nbook/conflict'){ resolveConflict(err.server); syncAgain = true; continue; }
        if(isOfflineError(err)){ markOffline(); return; }
        markSaveError(err);
        return;
      }
    }while(syncAgain);
  })().finally(()=>{ syncInFlight = null; });
  return syncInFlight;
}

// Another device/tab saved this chapter after we loaded it. Ask; keep both versions reachable.
function resolveConflict(server){
  const idx = chapters.findIndex(c=>c.id===server.id);
  if(idx<0) return;
  const mine = chapters[idx];
  const useTheirs = confirm('"'+(mine.title||'Бүлэг')+'" бүлгийг өөр төхөөрөмж эсвэл цонхонд өөрчилсөн байна.\n\n'
    +'OK — Нөгөө (шинэ) хувилбарыг ачаалах. Таны энэ төхөөрөмж дээрх хувилбар "Хувилбарууд" хэсэгт хадгалагдана.\n'
    +'Cancel — Таны хувилбараар солих.');
  if(useTheirs){
    saveSnapshot({ silent:true, label:'Зөрчлийн үеийн таны хувилбар', kind:'conflict' });
    mine.title = server.title||''; mine.content = server.content||''; mine.words = server.words||0; mine.rev = server.rev||0;
    dirtyChapters.delete(mine.id); clearDraft(mine.id);
    if(idx===currentChapter) loadChapter(idx, true);
    renderChapters();
    toast('↻ Шинэ хувилбар ачаалагдлаа. Таны хувилбар "Хувилбарууд"-д байна.');
  } else {
    mine.rev = server.rev||0; // next save overwrites deliberately
    writeDraft(mine);
  }
}

// Pull other devices' saves when this tab comes back into view (only when nothing is unsaved here).
async function pullRemoteChanges(){
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore || !navigator.onLine || syncInFlight) return;
  saveCurrentChapter();
  if(dirtyChapters.size>0){ saveToLibrary(); return; }
  const bookId = window.NBookCurrentBookId;
  let remote;
  try{ remote = await window.NBookStore.listChapters(window.NBookUser.uid, bookId); }
  catch(err){ return; }
  if(bookId!==window.NBookCurrentBookId || dirtyChapters.size>0 || !remote.length) return;
  let changed = remote.length!==chapters.length;
  const next = remote.map((r,i)=>{
    const local = chapters.find(c=>c.id===r.id);
    if(!chapters[i] || chapters[i].id!==r.id) changed = true;
    if(local && (local.rev||0)===(r.rev||0) && local.title===r.title) return local;
    changed = true;
    return { id:r.id, title:r.title||'', content:r.content||'', words:r.words||0, rev:r.rev||0 };
  });
  if(!changed) return;
  const curId = chapters[currentChapter] && chapters[currentChapter].id;
  chapters = next;
  let idx = chapters.findIndex(c=>c.id===curId); if(idx<0) idx = 0;
  currentChapter = idx;
  renderChapters(); loadChapter(idx, true); markSaved();
  toast('↻ Өөр төхөөрөмж дээрх өөрчлөлт ачаалагдлаа');
}

// Unsynced local drafts left from an earlier session (offline, closed tab, crash) for this book.
function applyLocalDrafts(){
  let restored = 0, parked = 0;
  const known = new Set(chapters.map(c=>c.id));
  chapters.forEach(ch=>{
    const d = readDraft(ch.id);
    if(!d) return;
    if(d.content===ch.content && d.title===ch.title){ clearDraft(ch.id); return; }
    if((d.baseRev||0)===(ch.rev||0)){
      ch.title = d.title; ch.content = d.content; ch.words = d.words||0;
      dirtyChapters.add(ch.id); restored++;
    } else {
      // The server copy changed since the draft was made: keep the draft as a version instead.
      pushSnapshot({ timestamp:new Date(d.ts||Date.now()).toISOString(), title:bookSettings.title||'Ном', label:'Офлайн ноорог: '+(d.title||''),
        chapters:[{ id:ch.id, title:d.title, content:d.content, words:d.words||0 }], totalWords:d.words||0 });
      clearDraft(ch.id); parked++;
    }
  });
  try{
    const pre = draftPrefix();
    Object.keys(localStorage).filter(k=>k.startsWith(pre)).forEach(k=>{
      const id = k.slice(pre.length);
      if(known.has(id)) return;
      const d = readDraft(id);
      if(!d){ localStorage.removeItem(k); return; }
      chapters.push({ id, title:d.title||'Сэргээсэн бүлэг', content:d.content||'', words:d.words||0, rev:0 });
      dirtyChapters.add(id); restored++;
    });
  }catch(e){}
  if(restored) toast('↺ Хадгалагдаж амжаагүй '+restored+' бүлгийн ноорог сэргээгдлээ');
  if(parked) toast('⚠ '+parked+' бүлгийн офлайн ноорог шинэ хувилбартай зөрчилдсөн тул "Хувилбарууд"-д хадгалагдлаа');
  if(restored) {
    // Show the restored text BEFORE saving: saveToLibrary() reads the open chapter back from
    // the editor, which would otherwise still hold the pre-draft text and overwrite the draft.
    if(chapters[currentChapter]) loadChapter(currentChapter, true);
    markUnsaved(); saveToLibrary();
  }
}

// Called whenever a book has been (re)loaded into the editor.
function afterBookLoaded(){
  dirtyChapters.clear();
  applyLocalDrafts();
  renderChapters();
  if(window.NBookCurrentBookId){
    try{ history.replaceState(null, '', 'editor?'+(window.NBOOK_DEMO?'demo=1&':'')+'book='+encodeURIComponent(window.NBookCurrentBookId)); }catch(e){}
  }
}

// Writes the whole in-memory chapter list to the cloud (explicit restore of a version/backup):
// overwrites existing chapters, creates missing ones, removes chapters not in the list.
async function persistAllChapters(){
  const uidv = window.NBookUser.uid, bookId = window.NBookCurrentBookId;
  markSaving();
  if(syncInFlight) await syncInFlight;
  const existing = await window.NBookStore.listChapters(uidv, bookId);
  for(let i=0;i<chapters.length;i++){
    chapters[i].rev = await window.NBookStore.saveChapter(uidv, bookId, chapters[i], i, { force:true });
    dirtyChapters.delete(chapters[i].id); clearDraft(chapters[i].id);
  }
  const keep = new Set(chapters.map(c=>c.id));
  for(const e of existing){ if(!keep.has(e.id)) await window.NBookStore.deleteChapterDoc(uidv, bookId, e.id); }
  await window.NBookStore.saveBookMeta(uidv, bookId, {
    title: bookSettings.title, author: bookSettings.author, genre: bookSettings.genre,
    goal: bookSettings.goal, description: bookSettings.description,
    totalWords: chapters.reduce((s,c)=>s+(c.words||0),0), chapterCount: chapters.length
  });
  markSaved();
}

async function newBook(){
  if(!confirm('Шинэ ном эхлэх үү? Одоогийн ном хадгалагдана.')) return;
  if(!window.NBookUser || !window.NBookStore){ toast('Нэвтрээгүй байна'); return; }
  await saveToLibrary();
  const meta = {title:'Шинэ ном',author:'Зохиолч нэр',genre:'Роман',goal:500,description:''};
  markSaving();
  try{
    const newId = await window.NBookStore.createBook(window.NBookUser.uid, meta);
    const defaults = [
      {id:uid(), title:'Нэгдүгээр бүлэг', content:'', words:0},
      {id:uid(), title:'Хоёрдугаар бүлэг', content:'', words:0}
    ];
    for(let i=0;i<defaults.length;i++) defaults[i].rev = await window.NBookStore.saveChapter(window.NBookUser.uid, newId, defaults[i], i);
    await window.NBookStore.saveBookMeta(window.NBookUser.uid, newId, {totalWords:0, chapterCount:defaults.length});
    window.NBookCurrentBookId = newId;
    localStorage.setItem('nbook_current_book_'+window.NBookUser.uid, newId);
    chapters = defaults; currentChapter=0; todayWords=0;
    bookSettings = meta;
    coverState = { bg:'#234d3f', bg2:'#234d3f', icon:'📖', font:'serif' };
    pageSetup = Object.assign({}, DEFAULT_PAGE_SETUP);
    renderChapters(); loadChapter(0, true);
    markSaved(); afterBookLoaded();
    const t=document.querySelector('.ed-book-title');
    if(t) t.innerHTML='N<span style="color:#c4a574;font-style:italic">Book</span> — Шинэ ном';
    toast('✦ Шинэ ном эхэллээ!');
  }catch(err){
    markSaveError(err);
  }
}

