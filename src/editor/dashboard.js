// NBook editor — books dashboard and logout.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ── LIBRARY DASHBOARD (Firestore-backed) ──
async function openLibrary(){
  const grid = document.getElementById('lib-grid');
  if(!grid) return;
  if(!window.NBookUser || !window.NBookStore){
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">Нэвтрээгүй байна</div>';
    return;
  }
  grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">Ачааллаж байна...</div>';
  let books;
  try{
    books = await window.NBookStore.listBooks(window.NBookUser.uid);
  }catch(err){
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">'+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Алдаа гарлаа')+'</div>';
    return;
  }
  if(books.length===0){
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">'
      +'<div style="font-size:32px;margin-bottom:12px">📚</div>'
      +'<div style="font-size:15px;font-weight:500;margin-bottom:6px">Номын сан хоосон байна</div>'
      +'<div style="font-size:13px">Ном бичиж эхэлбэл энд харагдана</div>'
      +'</div>';
    return;
  }
  grid.innerHTML = books.map((b)=>'<div class="lib-card">'
    +'<div class="lib-card-header" style="background:linear-gradient(135deg,#234d3f,#234d3f)">'
    +'<span style="font-size:28px">📖</span>'
    +'<div class="lib-card-pct">'+Math.round((b.totalWords||0)/(50000/100))+'%</div>'
    +'</div>'
    +'<div class="lib-card-body">'
    +'<div class="lib-card-genre">'+esc(b.genre||'')+'</div>'
    +'<div class="lib-card-title">'+esc(b.title||'Нэргүй ном')+'</div>'
    +'<div class="lib-card-meta">'+(b.chapterCount||0)+' бүлэг · '+(b.totalWords||0).toLocaleString()+' үг</div>'
    +'<div class="lib-prog-bar"><div class="lib-prog-fill" style="width:'+Math.min(100,Math.round((b.totalWords||0)/500*100))+'%"></div></div>'
    +'<div style="display:flex;gap:6px;margin-top:10px">'
    +'<button onclick="loadLibraryBook(\''+esc(b.id)+'\')" style="flex:1;padding:7px;background:var(--blue);border:none;color:#fff;border-radius:6px;font-size:12px;cursor:pointer;font-family:var(--sans)">Нээх →</button>'
    +'<button onclick="deleteLibraryBook(\''+esc(b.id)+'\')" style="width:32px;padding:7px;background:var(--surface);border:1px solid var(--border);border-radius:6px;font-size:11px;cursor:pointer;color:var(--ink-40)" title="Устгах">✕</button>'
    +'</div>'
    +'</div>'
    +'</div>').join('');
}

async function loadLibraryBook(bookId){
  if(!window.NBookUser || !window.NBookStore) return;
  if(bookId === window.NBookCurrentBookId){ closeM('m-library'); return; }
  await saveToLibrary(); // persist whatever is currently open before switching away from it
  try{
    const books = await window.NBookStore.listBooks(window.NBookUser.uid);
    const b = books.find(x=>x.id===bookId);
    if(!b){ toast('Ном олдсонгүй'); return; }
    let loaded = await window.NBookStore.listChapters(window.NBookUser.uid, bookId);
    if(loaded.length===0) loaded=[{id:uid(),title:'Нэгдүгээр бүлэг',content:'',words:0}];
    chapters = loaded;
    currentChapter = 0;
    bookSettings = { title:b.title, author:b.author, genre:b.genre, goal:b.goal||500, description:b.description||'' };
    coverState = { bg:b.coverBg||'#234d3f', bg2:b.coverBg2||'#234d3f', icon:b.coverIcon||'📖', font:'serif' };
    pageSetup = Object.assign({}, DEFAULT_PAGE_SETUP, b.pageSetup||{});
    window.NBookCurrentBookId = bookId;
    localStorage.setItem('nbook_current_book_'+window.NBookUser.uid, bookId);
    closeM('m-library');
    renderChapters();
    loadChapter(0, true); // don't let the previous book's on-screen content bleed into this one
    afterBookLoaded();
    openEditor();
    toast('📖 "'+b.title+'" нээгдлээ');
  }catch(err){
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Ном ачаалахад алдаа гарлаа'));
  }
}

async function deleteLibraryBook(bookId){
  if(!confirm('Энэ номыг бүрмөсөн устгах уу? Энэ үйлдлийг буцаах боломжгүй.')) return;
  if(!window.NBookUser || !window.NBookStore) return;
  try{
    await window.NBookStore.deleteBook(window.NBookUser.uid, bookId);
    if(window.NBookStorage && window.NBookStorage.deleteBookImages) await window.NBookStorage.deleteBookImages(window.NBookUser.uid, bookId);
    clearBookDrafts(bookId);
    const wasCurrent = window.NBookCurrentBookId === bookId;
    if(wasCurrent){
      localStorage.removeItem('nbook_current_book_'+window.NBookUser.uid);
      window.NBookCurrentBookId = null;
    }
    toast('Ном устгагдлаа');
    openLibrary();
    if(wasCurrent){
      // The book that was just open in the editor no longer exists — reboot into
      // whatever book is now current, instead of leaving the editor writing into a
      // deleted book id (a save would silently resurrect it under Firestore's merge).
      closeM('m-library');
      await bootWithUser(window.NBookUser);
    }
  }catch(err){
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Устгахад алдаа гарлаа'));
  }
}

// ══ AUTH: LOGOUT ══
async function doLogout(){
  try{
    await window.NBookAuth.logOut();
    window.location.href = 'index.html';
  }catch(err){
    toast('⚠ Гарахад алдаа гарлаа');
  }
}




