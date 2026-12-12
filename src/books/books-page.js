// NBook books page script (moved out of books.html unchanged).
// ══ MODAL HELPERS (focus in/out on open/close — matches index.html/editor.html) ══
let lastFocusedEl=null;
function openM(id){
  const el=document.getElementById(id);
  lastFocusedEl=document.activeElement;
  el.classList.add('open');
  document.body.style.overflow='hidden';
  const target=el.querySelector('input,textarea,select')||el.querySelector('button,[tabindex]');
  if(target) target.focus();
}
function closeM(id){
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow='';
  if(lastFocusedEl && typeof lastFocusedEl.focus==='function') lastFocusedEl.focus();
  lastFocusedEl=null;
}
document.querySelectorAll('.modal').forEach(m=>{
  m.addEventListener('click',e=>{ if(e.target===m) closeM(m.id); });
});
document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('.modal.open').forEach(m=>closeM(m.id)); });

// ══ TOAST ══
function toast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3000);
}

function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function uid(){
  if(typeof crypto!=='undefined' && typeof crypto.randomUUID==='function') return crypto.randomUUID();
  return 'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
}

// ══ PROFILE MENU ══
function toggleProfileMenu(e){
  e.stopPropagation();
  const m=document.getElementById('profileMenu');
  if(!m) return;
  const open=m.classList.toggle('open');
  e.currentTarget?.setAttribute('aria-expanded', open?'true':'false');
}
function closeProfileMenu(){
  document.getElementById('profileMenu')?.classList.remove('open');
  document.querySelector('[aria-controls="profileMenu"]')?.setAttribute('aria-expanded','false');
}
function toggleMobileNav(){
  const panel=document.getElementById('navMobilePanel');
  const btn=document.getElementById('navHamburger');
  if(!panel||!btn) return;
  const open=panel.classList.toggle('open');
  btn.setAttribute('aria-expanded', open?'true':'false');
  btn.classList.toggle('is-open', open);
}
async function doLogout(){
  try{
    await window.NBookAuth.logOut();
    window.location.href='index.html';
  }catch(err){
    toast('⚠ Гарахад алдаа гарлаа');
  }
}

// ══ CARD ⋯ MENU ══
let activeCardBook=null;
function openCardMenu(e, id){
  e.stopPropagation();
  const book=currentBooks.find(b=>b.id===id);
  if(!book) return;
  activeCardBook={id, title:book.title||'Нэргүй ном'};
  const menu=document.getElementById('cardMenu');
  const rect=e.currentTarget.getBoundingClientRect();
  menu.style.display='block';
  menu.style.top=(rect.bottom+6)+'px';
  const left=Math.max(8, rect.right-190);
  menu.style.left=left+'px';
}
function closeCardMenu(){
  const m=document.getElementById('cardMenu');
  if(m) m.style.display='none';
  activeCardBook=null;
}
document.addEventListener('click', (e)=>{
  if(!e.target.closest('#cardMenu')) closeCardMenu();
  if(!e.target.closest('#profileMenu') && !e.target.closest('[aria-controls="profileMenu"]')) closeProfileMenu();
});

// ══ BOOKS STATE ══
let currentBooks=[];

function fmtDate(ts){
  try{
    if(!ts) return 'Дөнгөж үүссэн';
    const d = typeof ts.toDate==='function' ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString('mn-MN', {year:'numeric', month:'short', day:'numeric'});
  }catch(e){ return ''; }
}

function showLoadingState(){
  document.getElementById('booksGrid').innerHTML =
    '<div class="books-skel"><div class="sk-head"></div><div class="sk-line"></div><div class="sk-line short"></div></div>'.repeat(3);
}

function showEmptyState(){
  document.getElementById('booksGrid').innerHTML =
    '<div class="books-state">'
    ''
    +'<h3>Анхны номоо эхлүүлээрэй</h3>'
    +'<p>Одоогоор бичиж эхлээгүй байна. Хоосноос эсвэл 50+ загварын аль нэгээр эхлээд шууд бичиж эхлэх боломжтой.</p>'
    +'<button class="btn-hero" onclick="openNewBookModal()">Номоо эхлүүлэх</button>'
    +'</div>';
}

function showErrorState(err){
  const msg = (window.NBookAuth && err) ? window.NBookAuth.mapError(err.code, err) : 'Ном ачаалахад алдаа гарлаа';
  document.getElementById('booksGrid').innerHTML =
    '<div class="books-state">'
    ''
    +'<h3>Ачаалахад алдаа гарлаа</h3>'
    +'<p>'+escapeHtml(msg)+'</p>'
    +'<button class="form-btn-outline" style="width:auto;padding:9px 18px" onclick="loadBooks()">Дахин оролдох</button>'
    +'</div>';
}

function renderBooksGrid(books){
  const grid=document.getElementById('booksGrid');
  grid.innerHTML = books.map((b)=>{
    const bg = b.coverBg || '#234d3f', bg2 = b.coverBg2 || '#234d3f', icon = b.coverIcon || '📖';
    const title = escapeHtml(b.title || 'Нэргүй ном');
    const genre = escapeHtml(b.genre || '');
    return '<div class="lib-card">'
      +'<div class="lib-card-header book-cover" style="background:'+escapeHtml(bg)+'" aria-hidden="true">'
      +'<span class="book-cover-t">'+title+'</span>'
      +'</div>'
      +'<div class="lib-card-body">'
      +'<div class="lib-card-genre">'+genre+'</div>'
      +'<div class="lib-card-title">'+title+'</div>'
      +'<div class="lib-card-meta">'+(b.chapterCount||0)+' бүлэг, '+(b.totalWords||0).toLocaleString()+' үг<br>Сүүлд зассан: '+fmtDate(b.updatedAt)+'</div>'
      +'<div class="book-card-actions">'
      +'<button class="book-continue-btn" onclick="openBook(\''+b.id+'\')">Үргэлжлүүлэн бичих</button>'
      +'<button class="book-menu-btn" onclick="openCardMenu(event,\''+b.id+'\')" aria-label="Нэмэлт үйлдэл">⋯</button>'
      +'</div>'
      +'</div>'
      +'</div>';
  }).join('');
}

async function loadBooks(){
  if(!window.NBookUser || !window.NBookStore) return;
  showLoadingState();
  try{
    const books = await window.NBookStore.listBooks(window.NBookUser.uid);
    currentBooks = books;
    if(books.length===0){ showEmptyState(); return; }
    renderBooksGrid(books);
  }catch(err){
    console.error('NBook: failed to load books —', err && err.code, err && err.message, err);
    showErrorState(err);
  }
}

async function openBook(bookId){
  localStorage.setItem('nbook_current_book_'+window.NBookUser.uid, bookId);
  window.location.href='editor?book='+encodeURIComponent(bookId);
}

async function renameActiveBook(){
  if(!activeCardBook) return;
  const {id, title} = activeCardBook;
  closeCardMenu();
  const newTitle = prompt('Номын шинэ нэр:', title);
  if(newTitle===null) return;
  const trimmed = newTitle.trim();
  if(!trimmed || trimmed===title) return;
  try{
    await window.NBookStore.saveBookMeta(window.NBookUser.uid, id, {title:trimmed});
    toast('Нэр өөрчлөгдлөө ✓');
    loadBooks();
  }catch(err){
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Алдаа гарлаа'));
  }
}

async function deleteActiveBook(){
  if(!activeCardBook) return;
  const {id, title} = activeCardBook;
  closeCardMenu();
  if(!confirm('"'+title+'" номыг бүрмөсөн устгах уу? Энэ үйлдлийг буцаах боломжгүй.')) return;
  try{
    await window.NBookStore.deleteBook(window.NBookUser.uid, id);
    if(window.NBookStorage && window.NBookStorage.deleteBookImages) await window.NBookStorage.deleteBookImages(window.NBookUser.uid, id);
    if(localStorage.getItem('nbook_current_book_'+window.NBookUser.uid)===id){
      localStorage.removeItem('nbook_current_book_'+window.NBookUser.uid);
    }
    toast('Ном устгагдлаа');
    loadBooks();
  }catch(err){
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Алдаа гарлаа'));
  }
}

// ══ NEW BOOK ══
function openNewBookModal(){
  openM('m-new-book');
  const btn = document.getElementById('nbAiOpt'), desc = document.getElementById('nbAiDesc');
  if(!btn || !window.NBookAI || !window.NBookAI.status){ if(desc) desc.textContent = 'Одоогоор идэвхгүй'; return; }
  window.NBookAI.status().then(st=>{
    btn.disabled = st !== 'ready';
    desc.textContent = st === 'ready' ? 'Санаагаа өгөөд бүлгийн төлөвлөгөө, эхний бүлгийн ноорог гарга' : 'Одоогоор идэвхгүй';
  });
}

async function createBlankBook(){
  closeM('m-new-book');
  if(!window.NBookUser || !window.NBookStore) return;
  const uidv = window.NBookUser.uid;
  try{
    const meta = {title:'Шинэ ном', author:'Зохиолч нэр', genre:'Роман', goal:500, description:''};
    const newId = await window.NBookStore.createBook(uidv, meta);
    const defaults = [
      {id:uid(), title:'Нэгдүгээр бүлэг', content:'', words:0},
      {id:uid(), title:'Хоёрдугаар бүлэг', content:'', words:0}
    ];
    for(let i=0;i<defaults.length;i++) await window.NBookStore.saveChapter(uidv, newId, defaults[i], i);
    await window.NBookStore.saveBookMeta(uidv, newId, {totalWords:0, chapterCount:defaults.length});
    localStorage.setItem('nbook_current_book_'+uidv, newId);
    window.location.href='editor?book='+encodeURIComponent(newId);
  }catch(err){
    console.error('NBook: failed to create blank book —', err && err.code, err && err.message, err);
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Ном үүсгэхэд алдаа гарлаа'));
  }
}

function goToTemplates(){
  closeM('m-new-book');
  window.location.href='index.html#templates';
}

// ══ AI BOOK WIZARD — Idea → Outline → Chapters → Draft → Edit ══
// Real Claude completions via api/ai/complete.js (src/services/api/ai-client.js) — no fake/canned output. If
// ANTHROPIC_API_KEY isn't configured on Vercel yet, this reports that clearly.
let wizOutline = null;
function openAiWizard(){
  document.getElementById('wizStep1').style.display='block';
  document.getElementById('wizStep2').style.display='none';
  document.getElementById('wiz-error').style.display='none';
  wizOutline = null;
  openM('m-ai-wizard');
}
function wizBackToStep1(){
  document.getElementById('wizStep1').style.display='block';
  document.getElementById('wizStep2').style.display='none';
}
function wizShowError(msg){
  const el = document.getElementById('wiz-error');
  el.textContent = msg; el.style.display='block';
}
async function wizGenerateOutline(){
  const idea = document.getElementById('wiz-idea').value.trim();
  const genre = document.getElementById('wiz-genre').value;
  const audience = document.getElementById('wiz-audience').value.trim();
  const tone = document.getElementById('wiz-tone').value.trim();
  const length = document.getElementById('wiz-length').value;
  document.getElementById('wiz-error').style.display='none';
  if(!idea){ wizShowError('Номынхоо санааг бичнэ үү.'); return; }
  if(!window.NBookAI){ wizShowError('AI модуль ачаалагдсангүй. Хуудсаа дахин ачаална уу.'); return; }
  const btn = document.getElementById('wiz-outline-btn');
  btn.disabled = true; btn.textContent = 'Outline үүсгэж байна...';
  try{
    const outline = await window.NBookAI.generateOutline(idea, genre, audience, tone, length);
    if(!Array.isArray(outline) || !outline.length) throw new Error('Хоосон outline буцлаа');
    wizOutline = { idea, genre, audience, tone, chapters: outline.map(c=>({title:String(c.title||'Бүлэг'), summary:String(c.summary||'')})) };
    renderWizOutline();
    document.getElementById('wizStep1').style.display='none';
    document.getElementById('wizStep2').style.display='block';
  }catch(err){
    console.error('NBook: outline generation failed —', err);
    wizShowError(err && err.notConfigured
      ? 'AI туслах одоогоор идэвхгүй байна. Загвараас эсвэл хоосноос ном эхлүүлнэ үү.'
      : '⚠ Алдаа гарлаа: ' + (err && err.message ? err.message : 'тодорхойгүй алдаа'));
  }finally{
    btn.disabled = false; btn.textContent = 'Outline үүсгэх ✦';
  }
}
function renderWizOutline(){
  const list = document.getElementById('wiz-outline-list');
  list.innerHTML = wizOutline.chapters.map((c,i)=>`
    <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <span style="font-size:11px;color:var(--ink-40);flex-shrink:0">${i+1}.</span>
        <input type="text" value="${escapeHtml(c.title)}" oninput="wizOutline.chapters[${i}].title=this.value" style="flex:1;border:none;background:transparent;font-size:13px;font-weight:600;color:var(--ink);outline:none">
        <button class="linklike" style="color:var(--ink-40);font-size:14px" onclick="wizRemoveChapter(${i})" title="Устгах">✕</button>
      </div>
      <textarea rows="2" oninput="wizOutline.chapters[${i}].summary=this.value" style="width:100%;border:1px solid var(--border);border-radius:6px;padding:6px 8px;font-size:12px;color:var(--ink-60);font-family:var(--sans);resize:vertical">${escapeHtml(c.summary)}</textarea>
    </div>`).join('');
}
function wizRemoveChapter(i){
  wizOutline.chapters.splice(i,1);
  renderWizOutline();
}
async function wizCreateBook(){
  if(!wizOutline || !wizOutline.chapters.length){ toast('⚠ Хамгийн багадаа 1 бүлэг байх ёстой'); return; }
  if(!window.NBookUser || !window.NBookStore){ toast('Нэвтрээгүй байна'); return; }
  const btn = document.getElementById('wiz-create-btn');
  btn.disabled = true; btn.textContent = 'Үүсгэж байна...';
  const uidv = window.NBookUser.uid;
  try{
    const meta = { title: wizOutline.idea.slice(0,60), author:'Зохиолч нэр', genre: wizOutline.genre, goal:500, description: wizOutline.idea };
    const newId = await window.NBookStore.createBook(uidv, meta);
    const chapters = wizOutline.chapters.map(c=>({ id: uid(), title: c.title, content: '', words: 0, _summary: c.summary }));

    // Draft chapter 1's content via AI so the wizard genuinely delivers Idea→Outline→Chapters→Draft.
    try{
      const draftHtml = await window.NBookAI.draftChapter({
        bookTitle: meta.title, genre: meta.genre, chapterTitle: chapters[0].title,
        chapterSummary: chapters[0]._summary, tone: wizOutline.tone,
      });
      chapters[0].content = window.NBookSanitize.html(draftHtml);
      chapters[0].words = (chapters[0].content.replace(/<[^>]+>/g,' ').trim().match(/\S+/g)||[]).length;
    }catch(draftErr){
      console.error('NBook: chapter draft failed, continuing with empty chapter 1 —', draftErr);
      // Non-fatal — the book/outline still gets created; user can draft manually in the editor.
    }

    for(let i=0;i<chapters.length;i++){
      await window.NBookStore.saveChapter(uidv, newId, {id:chapters[i].id, title:chapters[i].title, content:chapters[i].content, words:chapters[i].words}, i);
    }
    await window.NBookStore.saveBookMeta(uidv, newId, {
      totalWords: chapters.reduce((s,c)=>s+c.words,0), chapterCount: chapters.length
    });
    localStorage.setItem('nbook_current_book_'+uidv, newId);
    window.location.href='editor?book='+encodeURIComponent(newId);
  }catch(err){
    console.error('NBook: AI book creation failed —', err && err.code, err && err.message, err);
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Ном үүсгэхэд алдаа гарлаа'));
    btn.disabled = false; btn.textContent = 'Ном үүсгэх, эхний бүлгийг ноороглох';
  }
}

// ══ AUTH-GATED BOOTSTRAP ══
document.addEventListener('DOMContentLoaded', ()=>{
  if(!window.NBookAuth){
    window.location.href='index.html';
    return;
  }
  window.NBookAuth.onAuthChange(user=>{
    if(!user){
      window.location.href='index?auth=required&next=books';
      return;
    }
    window.NBookUser = user;
    document.getElementById('authGate')?.remove();
    const emailEl=document.getElementById('navProfileEmail');
    if(emailEl) emailEl.textContent = user.displayName || user.email || '';
    const mEmailEl=document.getElementById('navMobileProfileEmail');
    if(mEmailEl) mEmailEl.textContent = user.displayName || user.email || '';
    loadBooks();
    if(location.hash==='#new'){
      openNewBookModal();
      history.replaceState(null,'','books.html');
    }
  });
});
