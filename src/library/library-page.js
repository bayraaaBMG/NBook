// NBook library page script (moved out of library.html unchanged).
// ══ MODAL HELPERS ══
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

function toast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3000);
}
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ══ NAV: AUTH STATE ══
function updateAuthUI(user){
  const out=document.getElementById('navLoggedOut'), inn=document.getElementById('navLoggedIn');
  const mOut=document.getElementById('navMobileLoggedOut'), mIn=document.getElementById('navMobileLoggedIn');
  if(!out||!inn) return;
  const name = user ? (user.displayName||user.email||'') : '';
  if(user){
    out.style.display='none'; inn.style.display='flex';
    if(mOut) mOut.style.display='none'; if(mIn) mIn.style.display='block';
    const e1=document.getElementById('navProfileEmail'); if(e1) e1.textContent=name;
    const e2=document.getElementById('navMobileProfileEmail'); if(e2) e2.textContent=name;
  } else {
    out.style.display='flex'; inn.style.display='none';
    if(mOut) mOut.style.display='block'; if(mIn) mIn.style.display='none';
  }
}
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
document.addEventListener('click',(e)=>{
  if(!e.target.closest('#profileMenu') && !e.target.closest('[aria-controls="profileMenu"]')) closeProfileMenu();
});
function toggleMobileNav(){
  const panel=document.getElementById('navMobilePanel');
  const btn=document.getElementById('navHamburger');
  if(!panel||!btn) return;
  const open=panel.classList.toggle('open');
  btn.setAttribute('aria-expanded', open?'true':'false');
  btn.classList.toggle('is-open', open);
}
function goWrite(){
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(!user){ toast('Эхлээд нэвтэрнэ үү'); openM('m-login'); return; }
  window.location.href='books.html#new';
}
function goMyBooks(){
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(!user){ toast('Эхлээд нэвтэрнэ үү'); openM('m-login'); return; }
  window.location.href='books.html';
}
async function doLogout(){
  try{ await window.NBookAuth.logOut(); toast('Гарлаа'); }
  catch(err){ toast('⚠ Гарахад алдаа гарлаа'); }
}
function clearAuthErrors(){
  ['login-error','signup-error'].forEach(id=>{ const el=document.getElementById(id); if(el){ el.style.display='none'; el.textContent=''; } });
}
async function doLogin(){
  const email=document.getElementById('login-email').value.trim();
  const password=document.getElementById('login-password').value;
  const errEl=document.getElementById('login-error');
  const btn=document.getElementById('login-submit-btn');
  if(!email||!password){ errEl.textContent='Имэйл болон нууц үгээ оруулна уу.'; errEl.style.display='block'; return; }
  errEl.style.display='none'; btn.disabled=true; btn.textContent='Нэвтэрж байна...';
  try{ await window.NBookAuth.logIn(email,password); closeM('m-login'); toast('Амжилттай нэвтэрлээ!'); }
  catch(err){ errEl.textContent=window.NBookAuth.mapError(err.code, err); errEl.style.display='block'; }
  finally{ btn.disabled=false; btn.textContent='Нэвтрэх'; }
}
async function doSignup(){
  const name=document.getElementById('signup-name').value.trim();
  const email=document.getElementById('signup-email').value.trim();
  const password=document.getElementById('signup-password').value;
  const errEl=document.getElementById('signup-error');
  const btn=document.getElementById('signup-submit-btn');
  if(!email||!password){ errEl.textContent='Имэйл болон нууц үгээ оруулна уу.'; errEl.style.display='block'; return; }
  if(password.length<6){ errEl.textContent='Нууц үг хамгийн багадаа 6 тэмдэгт байх ёстой.'; errEl.style.display='block'; return; }
  errEl.style.display='none'; btn.disabled=true; btn.textContent='Бүртгэж байна...';
  try{ await window.NBookAuth.signUp(name,email,password); closeM('m-signup'); toast('Тавтай морилно уу!'); }
  catch(err){ errEl.textContent=window.NBookAuth.mapError(err.code, err); errEl.style.display='block'; }
  finally{ btn.disabled=false; btn.textContent='Бүртгэл үүсгэх — Үнэгүй'; }
}
async function doGoogleAuth(modalId){
  const errEl=document.getElementById(modalId==='m-signup'?'signup-error':'login-error');
  if(!window.NBookAuth || typeof window.NBookAuth.signInWithGoogle!=='function'){
    if(errEl){ errEl.textContent='Google нэвтрэлтийн модуль ачаалагдсангүй. Хуудсаа дахин ачаалаад дахин оролдоно уу.'; errEl.style.display='block'; }
    return;
  }
  if(window.NBookAuth.isInAppBrowser && window.NBookAuth.isInAppBrowser()){
    if(errEl){ errEl.textContent='Энэ апп доторх хөтчид Google нэвтрэлт ажиллахгүй. Цэснээс «Хөтчид нээх»-ийг сонгох, эсвэл имэйлээр нэвтэрнэ үү.'; errEl.style.display='block'; }
    return;
  }
  try{ await window.NBookAuth.signInWithGoogle(); closeM(modalId); toast('Амжилттай нэвтэрлээ!'); }
  catch(err){
    if(err && err.code==='auth/popup-closed-by-user') return;
    if(errEl){ errEl.textContent=window.NBookAuth.mapError(err && err.code, err); errEl.style.display='block'; }
  }
}
document.addEventListener('DOMContentLoaded', ()=>{
  if(window.NBookAuth) window.NBookAuth.onAuthChange(user=>updateAuthUI(user));
});

// ══════════════════════════════════════════════════════════
// LIBRARY — Open Library (search/trending/authors + real-time availability)
// + Gutendex (Project Gutenberg catalog) for in-app public-domain full text.
// No API key required for any of these; all are free public REST APIs.
// No HTML scraping anywhere — every fact below comes from a documented
// Open Library / Internet Archive JSON endpoint:
//   search.json / trending/daily.json with fields=...,availability
//     → per-edition real-time status: "open" | "borrow_available" |
//       "borrow_unavailable" | (absent → restricted/no ebook)
//       (verified live against openlibrary.org; this mirrors the same
//       "full access / lendable / checked out / restricted" states OL's
//       own /api/volumes/brief Read API uses)
//   works/{id}.json            → description
//   works/{id}/editions.json   → edition list
// ══════════════════════════════════════════════════════════
const OL_SEARCH = 'https://openlibrary.org/search.json';
const OL_AUTHOR_SEARCH = 'https://openlibrary.org/search/authors.json';
const OL_TRENDING = 'https://openlibrary.org/trending/daily.json';
const GUTENDEX = 'https://gutendex.com/books/';
const SEARCH_FIELDS = 'key,title,author_name,first_publish_year,cover_i,subject,ia,ebook_access,edition_key,availability';

// Covers come through /api/cover so Vercel's CDN caches them (Open Library redirects every
// cover to a slow archive.org host). coverFallback() retries Open Library directly if it fails.
function coverUrl(coverI, size){ return coverI ? `/api/cover?id=${encodeURIComponent(coverI)}&s=${size||'M'}` : null; }
function coverFallback(img){ const m=/[?&]id=(\d+)&s=([SML])/.exec(img.getAttribute('src')||''); if(m && !img.dataset.fb){ img.dataset.fb='1'; img.src=`https://covers.openlibrary.org/b/id/${m[1]}-${m[2]}.jpg`; } else img.classList.add('img-broken'); }
function authorPhotoUrl(key, size){ return key ? `https://covers.openlibrary.org/a/olid/${key}-${size||'M'}.jpg` : null; }
function olWorkUrl(key){ return 'https://openlibrary.org'+key+'.json'; }
function olEditionsUrl(key){ return 'https://openlibrary.org'+key+'/editions.json?limit=6'; }

// ── AVAILABILITY: real Open Library data → one of 4 states, per the request ──
function deriveAccess(doc){
  const av = doc && doc.availability;
  if(av && av.status==='open') return 'full';
  if(av && av.status==='borrow_available') return 'lendable';
  if(av && av.status==='borrow_unavailable') return 'checkedout';
  if(av){
    // Any other status (Open Library's own "error" fallback, or values
    // outside its documented set — e.g. "private" shows up in live data)
    // is not one of the three we treat as actionable. Trust the API's own
    // boolean flags when they positively confirm no access is possible;
    // otherwise this is genuinely undetermined, not confirmed-restricted —
    // never invent a Read/Borrow button either way.
    if(av.is_restricted || (av.is_readable===false && av.is_lendable===false && av.available_to_browse===false)) return 'restricted';
    return 'unknown';
  }
  // No availability object at all. Only call this "restricted" when the
  // search result itself positively confirms there's no general-public
  // ebook edition (no_ebook) or it's gated to print-disabled patrons
  // (printdisabled) — both are real signals Open Library sends us. Any
  // other case (field simply missing, ebook_access says borrowable/public
  // but availability wasn't computed) is genuinely undetermined, not
  // confirmed-restricted — never invent a Read/Borrow button for it.
  if(doc && (doc.ebook_access==='no_ebook' || doc.ebook_access==='printdisabled')) return 'restricted';
  return 'unknown';
}
const ACCESS_BADGE = {
  full: { label:'Шууд унших боломжтой', cls:'ol-avail-full' },
  lendable: { label:'Үнэгүй зээлж болно', cls:'ol-avail-lendable' },
  checkedout: { label:'Одоогоор зээлэгдсэн', cls:'ol-avail-checkedout' },
  restricted: { label:'Хязгаарлагдмал хандалт', cls:'ol-avail-restricted' },
  unknown: { label:'Хандалт тодорхойгүй', cls:'ol-avail-unknown' },
};
function renderAccessBadge(doc){
  const b = ACCESS_BADGE[deriveAccess(doc)];
  return `<span class="ol-avail-badge ${b.cls}">${b.label}</span>`;
}
// Only ever emits a clickable Унших/Зээлэх button for the two states Open
// Library's API has positively confirmed (status "open" / "borrow_available").
// Every other state — checked out, confirmed-restricted, or genuinely
// undetermined — renders as plain, non-actionable text.
function renderAccessCTA(doc, idx, preClick){
  const cat = deriveAccess(doc);
  const pre = preClick || '';
  if(cat==='full') return `<button class="ol-cta-btn ol-cta-full" onclick="event.stopPropagation();${pre}handleRead(${idx})">Унших</button>`;
  if(cat==='lendable') return `<button class="ol-cta-btn ol-cta-lendable" onclick="event.stopPropagation();${pre}handleBorrow(${idx})">Үнэгүй зээлж унших</button>`;
  if(cat==='checkedout') return `<button class="ol-cta-btn ol-cta-checkedout" disabled>Одоогоор зээлэгдсэн</button>`;
  if(cat==='restricted') return `<span class="ol-cta-restricted">Зөвхөн ном мэдээлэл</span>`;
  return `<span class="ol-cta-restricted">Хандалт тодорхойгүй</span>`;
}

// Resolves what "Унших" should actually do for a "full access" book: prefer
// NBook's own in-app reader when Project Gutenberg has real plain text for
// it (existing Gutendex flow, unchanged); otherwise fall back to the
// official Internet Archive / Open Library read page — we never scrape or
// OCR IA's page-image scans ourselves.
const readDestCache = new Map();
function resolveReadDestination(doc){
  if(readDestCache.has(doc.key)) return readDestCache.get(doc.key);
  const promise = (async()=>{
    try{
      const author = (doc.author_name||[])[0];
      const q = encodeURIComponent(doc.title + (author?(' '+author):''));
      const data = await cachedFetchJson(GUTENDEX+'?search='+q);
      const match = (data.results||[]).find(r=>r.copyright===false);
      if(match){
        const textUrl = match.formats['text/html'] || match.formats['text/plain; charset=utf-8'] || match.formats['text/plain'];
        if(textUrl) return { type:'inapp', gutenbergId:match.id, title:match.title, textUrl };
      }
    }catch(err){ console.warn('NBook: Gutendex lookup failed —', err); }
    return { type:'external' };
  })();
  readDestCache.set(doc.key, promise);
  return promise;
}

// "Унших" — full-access books. Opens a blank tab synchronously (inside the
// click gesture) so the async Gutendex lookup below can't get popup-blocked;
// closed again if we end up rendering NBook's own in-app reader instead.
async function handleRead(idx){
  const d = window.__libBooksCache[idx];
  if(!d) return;
  const placeholder = window.open('', '_blank');
  const dest = await resolveReadDestination(d);
  if(dest.type==='inapp'){
    if(placeholder) placeholder.close();
    openReading(dest.gutenbergId, dest.title, encodeURIComponent(dest.textUrl));
    return;
  }
  const av = d.availability;
  const url = (av && av.identifier) ? 'https://archive.org/details/'+encodeURIComponent(av.identifier)
    : (av && av.openlibrary_edition) ? 'https://openlibrary.org/books/'+av.openlibrary_edition
    : 'https://openlibrary.org'+d.key;
  if(placeholder) placeholder.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

// "Үнэгүй зээлж унших" — lendable books. Sends the reader straight to Open
// Library's own official borrow page; we never try to complete the borrow
// or work around its login requirement ourselves.
function handleBorrow(idx){
  const d = window.__libBooksCache[idx];
  if(!d) return;
  const av = d.availability;
  const url = (av && av.openlibrary_edition) ? 'https://openlibrary.org/books/'+av.openlibrary_edition : 'https://openlibrary.org'+d.key;
  window.open(url, '_blank', 'noopener');
}

// ── FILTERS: Бүгд | Шууд унших | Үнэгүй зээлэх | Public domain ──
let activeAccessFilter = 'all';
let lastBooksDocs = [];
const ACCESS_FILTER_PREDICATE = {
  all: ()=>true,
  full: (d)=>deriveAccess(d)==='full',
  lendable: (d)=>deriveAccess(d)==='lendable',
  // Open Library's "open" access tier *is* its public-domain tier — same
  // underlying data, framed for readers who think in copyright terms.
  public: (d)=>deriveAccess(d)==='full',
};
function setAccessFilter(filter){
  activeAccessFilter = filter;
  document.querySelectorAll('.lib-filter-chip').forEach(c=>c.classList.toggle('active', c.dataset.filter===filter));
  applyAccessFilterAndRender();
}
function applyAccessFilterAndRender(){
  const pred = ACCESS_FILTER_PREDICATE[activeAccessFilter] || ACCESS_FILTER_PREDICATE.all;
  const filtered = lastBooksDocs.filter(pred);
  if(!filtered.length){ showBooksEmpty(); return; }
  renderBooksGrid(filtered);
}

// Tiny session-only cache — avoids re-hitting the API for a query already fetched this visit.
const apiCache = new Map();
async function cachedFetchJson(url, timeoutMs){
  if(apiCache.has(url)) return apiCache.get(url);
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeoutMs||12000);
  try{
    const res = await fetch(url, { signal: controller.signal });
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data = await res.json();
    apiCache.set(url, data);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

let activeTab = 'books';
let searchDebounceTimer = null;

// Books published on NBook (public + admin-approved) via NBookCatalog (src/services/catalog.js).
// Loaded after the page is idle so the Open Library shelf keeps priority; hidden when empty.
function loadNBookShelf(){
  if(!window.NBookCatalog) return;
  window.NBookCatalog.listPublicBooks(24).then(list=>{
    if(!list.length) return;
    const e=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const col=(c,d)=>/^#[0-9a-f]{3,8}$/i.test(c||'')?c:d;
    document.getElementById('nbookShelfList').innerHTML=list.map(b=>'<li class="pub-card"><a href="book?id='+encodeURIComponent(b.id)+'"><div class="pub-cover" style="background:linear-gradient(135deg,'+col(b.coverBg,'#234d3f')+','+col(b.coverBg2,'#1a3a2f')+')"><div class="pub-cover-title">'+e(b.title)+'</div><div class="pub-cover-author">'+e(b.author)+'</div></div><span class="pub-card-title">'+e(b.title)+'</span></a></li>').join('');
    document.getElementById('nbookShelf').hidden=false;
  });
}
window.addEventListener('load',()=>setTimeout(()=>{ if(window.requestIdleCallback) window.requestIdleCallback(loadNBookShelf,{timeout:3000}); else loadNBookShelf(); }, 1200));

function switchTab(tab){
  activeTab = tab;
  document.getElementById('tabBtnBooks').classList.toggle('active', tab==='books');
  document.getElementById('tabBtnAuthors').classList.toggle('active', tab==='authors');
  document.getElementById('booksPane').style.display = tab==='books' ? 'block' : 'none';
  document.getElementById('authorsPane').style.display = tab==='authors' ? 'block' : 'none';
  document.getElementById('libSearchInput').placeholder = tab==='books' ? 'Ном, зохиолчийн нэрээр хайх...' : 'Зохиолчийн нэрээр хайх...';
  history.replaceState(null,'', tab==='authors' ? 'library.html#authors' : 'library.html');
}

function onSearchInput(){
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(doSearch, 500);
}

async function doSearch(){
  const q = document.getElementById('libSearchInput').value.trim();
  if(activeTab==='books'){
    if(!q){ loadTrendingBooks(); return; }
    await searchBooks(q);
  } else {
    if(!q){ return; }
    await searchAuthors(q);
  }
}

// ── BOOKS ──
function showBooksLoading(){
  document.getElementById('booksGrid').innerHTML = '<div class="lib-skel"></div>'.repeat(6);
}
function showBooksError(){
  document.getElementById('booksGrid').innerHTML = '<div class="lib-state"><h3>Татахад алдаа гарлаа</h3><p>Open Library-тэй холбогдож чадсангүй. Дахин оролдоно уу.</p></div>';
}
function showBooksEmpty(){
  document.getElementById('booksGrid').innerHTML = '<div class="lib-state"><h3>Илэрц олдсонгүй</h3><p>Өөр үг хайж үзнэ үү.</p></div>';
}

// Guards against out-of-order responses: trending loads on page load and a
// search can complete before it — without this, a slow trending response
// landing later would silently clobber the search results on screen.
let booksRequestId = 0;

async function loadTrendingBooks(){
  const reqId = ++booksRequestId;
  document.getElementById('booksResultLabel').textContent = 'Өнөөдрийн алдартай номууд';
  showBooksLoading();
  try{
    const url = OL_TRENDING+'?limit=18&fields='+encodeURIComponent(SEARCH_FIELDS);
    const early = window.__olTrending; window.__olTrending = null;
    const data = early ? await early.catch(()=>cachedFetchJson(url)) : await cachedFetchJson(url);
    if(reqId!==booksRequestId) return;
    const works = (data.works||[]).filter(w=>w.title);
    if(!works.length){ showBooksEmpty(); return; }
    lastBooksDocs = works.map(w=>({
      key:w.key, title:w.title, author_name:w.author_name, first_publish_year:w.first_publish_year,
      cover_i:w.cover_i, subject:w.subject, ia:w.ia, ebook_access:w.ebook_access,
      edition_key: w.cover_edition_key ? [w.cover_edition_key] : (w.edition_key||[]),
      availability: w.availability
    }));
    applyAccessFilterAndRender();
  }catch(err){ if(reqId===booksRequestId){ console.error('NBook: trending fetch failed —', err); showBooksError(); } }
}

async function searchBooks(q){
  const reqId = ++booksRequestId;
  document.getElementById('booksResultLabel').textContent = '"'+q+'" — хайлтын үр дүн';
  showBooksLoading();
  try{
    const url = OL_SEARCH+'?q='+encodeURIComponent(q)+'&limit=18&fields='+encodeURIComponent(SEARCH_FIELDS);
    const data = await cachedFetchJson(url);
    if(reqId!==booksRequestId) return;
    const docs = data.docs||[];
    if(!docs.length){ showBooksEmpty(); return; }
    lastBooksDocs = docs;
    applyAccessFilterAndRender();
  }catch(err){ if(reqId===booksRequestId){ console.error('NBook: book search failed —', err); showBooksError(); } }
}

function renderBooksGrid(docs){
  const grid = document.getElementById('booksGrid');
  window.__libBooksCache = docs;
  grid.innerHTML = docs.map((d,i)=>{
    const cover = coverUrl(d.cover_i);
    const authors = (d.author_name||[]).slice(0,2).join(', ') || 'Тодорхойгүй зохиогч';
    const year = d.first_publish_year || '—';
    return `<div class="ol-book-card" onclick="openBookDetail(${i})">
      <div class="ol-book-cover">${cover?`<img src="${cover}" alt="" width="180" height="270" ${i<4?'fetchpriority="high"':'loading="lazy"'} decoding="async" onerror="coverFallback(this)">`:'<div class="ol-book-cover-ph">📖</div>'}</div>
      <div class="ol-book-body">
        ${renderAccessBadge(d)}
        <button type="button" class="ol-book-title ol-title-btn" onclick="event.stopPropagation();this.closest('.ol-book-card').click()">${escapeHtml(d.title)}</button>
        <div class="ol-book-author">${escapeHtml(authors)}</div>
        <div class="ol-book-year">${escapeHtml(String(year))}</div>
      </div>
      <div class="ol-cta-row">${renderAccessCTA(d, i)}</div>
    </div>`;
  }).join('');
}

async function openBookDetail(idx){
  const d = window.__libBooksCache[idx];
  if(!d) return;
  const cover = coverUrl(d.cover_i, 'L');
  const authors = (d.author_name||[]).join(', ') || 'Тодорхойгүй зохиогч';
  const subjects = (d.subject||[]).slice(0,8);
  document.getElementById('bookDetailBody').innerHTML = `
    <div class="ol-detail-layout">
      <div class="ol-detail-cover">${cover?`<img src="${cover}" alt="" onerror="coverFallback(this)">`:'<div class="ol-book-cover-ph" style="height:100%">📖</div>'}</div>
      <div class="ol-detail-info">
        <h3 class="modal-title" style="margin-bottom:4px">${escapeHtml(d.title)}</h3>
        <p class="modal-sub" style="margin-bottom:10px">${escapeHtml(authors)} · ${escapeHtml(String(d.first_publish_year||'—'))}</p>
        <div class="ol-detail-avail">
          ${renderAccessBadge(d)}
          <div class="ol-detail-cta-wrap">${renderAccessCTA(d, idx)}</div>
        </div>
        ${subjects.length?`<div class="ol-subject-chips">${subjects.map(s=>`<span class="ol-chip">${escapeHtml(s)}</span>`).join('')}</div>`:''}
        <div id="detailDescArea"></div>
        <div id="detailEditionsArea"></div>
      </div>
    </div>`;
  openM('m-book-detail');
  loadWorkDescription(d.key);
  loadEditionsList(d.key);
}

async function loadWorkDescription(workKey){
  const area = document.getElementById('detailDescArea');
  if(!area || !workKey) return;
  area.innerHTML = '<div class="lib-spinner"></div>';
  try{
    const data = await cachedFetchJson(olWorkUrl(workKey));
    const desc = typeof data.description === 'string' ? data.description : (data.description && data.description.value) || '';
    area.innerHTML = desc ? `<div class="ol-detail-section-label">Тайлбар</div><div class="ol-detail-desc">${escapeHtml(desc)}</div>` : '';
  }catch(err){ console.error('NBook: work description fetch failed —', err); area.innerHTML=''; }
}

async function loadEditionsList(workKey){
  const area = document.getElementById('detailEditionsArea');
  if(!area || !workKey) return;
  area.innerHTML = '<div class="ol-detail-section-label">Хэвлэлүүд</div><div class="lib-spinner"></div>';
  try{
    const data = await cachedFetchJson(olEditionsUrl(workKey));
    const entries = (data.entries||[]).filter(e=>e.title);
    if(!entries.length){ area.innerHTML=''; return; }
    area.innerHTML = `<div class="ol-detail-section-label">Хэвлэлүүд</div><div class="ol-edition-list">` +
      entries.map(e=>{
        const parts=[];
        if(e.publish_date) parts.push(escapeHtml(e.publish_date));
        if(e.publishers && e.publishers.length) parts.push(escapeHtml(e.publishers.slice(0,2).join(', ')));
        if(e.languages && e.languages.length) parts.push(e.languages.length+' хэл');
        if(e.number_of_pages) parts.push(e.number_of_pages+' хуудас');
        return `<div class="ol-edition-item"><b>${escapeHtml(e.title)}</b>${parts.length?' — '+parts.join(' · '):''}</div>`;
      }).join('') + `</div>`;
  }catch(err){ console.error('NBook: editions fetch failed —', err); area.innerHTML=''; }
}

// ── READING (Project Gutenberg via our CORS proxy) ──
async function openReading(gutenbergId, title, encodedTextUrl){
  document.getElementById('readingBody').innerHTML = `<h3 class="modal-title">${escapeHtml(title)}</h3>
    <div class="reading-scroll" id="readingScroll"><div class="lib-spinner"></div> Уншиж байна...</div>`;
  openM('m-reading-book');
  const scroll = document.getElementById('readingScroll');
  if(!encodedTextUrl){
    scroll.innerHTML = `<p>Бүтэн эх татах линк олдсонгүй. <a href="https://www.gutenberg.org/ebooks/${gutenbergId}" target="_blank" rel="noopener">Gutenberg дээр нээх →</a></p>`;
    return;
  }
  const textUrl = decodeURIComponent(encodedTextUrl);
  try{
    const res = await fetch('/api/gutenberg-text?url='+encodeURIComponent(textUrl));
    if(!res.ok) throw new Error('proxy HTTP '+res.status);
    const data = await res.json();
    if(data.error) throw new Error(data.error);
    if((data.contentType||'').includes('html')){
      scroll.innerHTML = sanitizeGutenbergHtml(data.text);
    } else {
      scroll.innerHTML = '<pre class="ol-plain-text">'+escapeHtml(data.text)+'</pre>';
    }
    if(data.truncated){
      scroll.innerHTML += `<p style="margin-top:20px;color:var(--ink-40);font-size:12px">— Энэ хэсэг урт тул тайрагдсан. <a href="https://www.gutenberg.org/ebooks/${gutenbergId}" target="_blank" rel="noopener">Бүтэн эхийг Gutenberg дээр үзэх →</a></p>`;
    }
  }catch(err){
    console.error('NBook: reading proxy failed —', err);
    scroll.innerHTML = `<p>⚠ Уншихад алдаа гарлаа. <a href="https://www.gutenberg.org/ebooks/${gutenbergId}" target="_blank" rel="noopener">Gutenberg дээр шууд нээх →</a></p>`;
  }
}

// Strips scripts/styles/event handlers from Gutenberg's own HTML before rendering it inside
// our page — the text itself is legitimate public-domain content, but we don't trust its
// markup enough to inject it verbatim.
// Allowlist sanitizer (src/shared/sanitize.js) parsing in an inert document — the old version parsed
// into a live element first, where <img onerror> could run before it was stripped.
function sanitizeGutenbergHtml(html){
  return window.NBookSanitize.html(html);
}

// ── AUTHORS ──
function showAuthorsLoading(){
  document.getElementById('authorsGrid').innerHTML = '<div class="lib-skel"></div>'.repeat(4);
}
function showAuthorsError(){
  document.getElementById('authorsGrid').innerHTML = '<div class="lib-state"><h3>Татахад алдаа гарлаа</h3><p>Дахин оролдоно уу.</p></div>';
}
function showAuthorsEmpty(){
  document.getElementById('authorsGrid').innerHTML = '<div class="lib-state"><h3>Илэрц олдсонгүй</h3></div>';
}
function quickAuthorSearch(name){
  document.getElementById('libSearchInput').value = name;
  searchAuthors(name);
}
async function searchAuthors(q){
  showAuthorsLoading();
  try{
    const data = await cachedFetchJson(OL_AUTHOR_SEARCH+'?q='+encodeURIComponent(q)+'&limit=12');
    const docs = data.docs||[];
    if(!docs.length){ showAuthorsEmpty(); return; }
    renderAuthorsGrid(docs);
  }catch(err){ console.error('NBook: author search failed —', err); showAuthorsError(); }
}
function renderAuthorsGrid(docs){
  const grid = document.getElementById('authorsGrid');
  grid.innerHTML = docs.map((a,i)=>{
    const photo = authorPhotoUrl(a.key);
    return `<div class="ol-author-card" role="button" tabindex="0" onclick="openAuthorDetail(${i})">
      <div class="ol-author-photo">${photo?`<img src="${photo}" alt="" loading="lazy" onerror="this.parentElement.innerHTML='&#128100;'">`:'👤'}</div>
      <div class="ol-author-name">${escapeHtml(a.name)}</div>
      <div class="ol-author-meta">${a.work_count?a.work_count.toLocaleString()+' бүтээл':''}</div>
    </div>`;
  }).join('');
  window.__libAuthorsCache = docs;
}
async function openAuthorDetail(idx){
  const a = window.__libAuthorsCache[idx];
  if(!a) return;
  const photo = authorPhotoUrl(a.key, 'L');
  document.getElementById('authorDetailBody').innerHTML = `
    <div class="ol-author-detail-hdr">
      <div class="ol-author-photo ol-author-photo-lg">${photo?`<img src="${photo}" alt="" onerror="this.parentElement.innerHTML='&#128100;'">`:'👤'}</div>
      <div>
        <h3 class="modal-title" style="margin-bottom:2px">${escapeHtml(a.name)}</h3>
        <p class="modal-sub" style="margin:0">${escapeHtml(a.birth_date||'')}${a.death_date?' – '+escapeHtml(a.death_date):''}</p>
        ${a.work_count?`<p style="font-size:12px;color:var(--ink-40);margin-top:4px">${a.work_count.toLocaleString()} бүтээл үүсгэсэн</p>`:''}
      </div>
    </div>
    <div id="authorWorksArea" style="margin-top:20px"><div class="lib-spinner"></div> Бүтээлүүдийг ачаалж байна...</div>`;
  openM('m-author-detail');
  loadAuthorWorks(a.name);
}
async function loadAuthorWorks(authorName){
  const area = document.getElementById('authorWorksArea');
  try{
    const url = OL_SEARCH+'?author='+encodeURIComponent(authorName)+'&limit=9&fields='+encodeURIComponent(SEARCH_FIELDS);
    const data = await cachedFetchJson(url);
    const docs = (data.docs||[]).filter(d=>d.title);
    if(!docs.length){ area.innerHTML = '<p style="color:var(--ink-40);font-size:13px">Бүтээл олдсонгүй.</p>'; return; }
    window.__libBooksCache = docs;
    area.innerHTML = `<div class="lib-grid">` + docs.map((d,i)=>{
      const cover = coverUrl(d.cover_i);
      return `<div class="ol-book-card" onclick="closeM('m-author-detail');openBookDetail(${i})">
        <div class="ol-book-cover">${cover?`<img src="${cover}" alt="" loading="lazy" onerror="coverFallback(this)">`:'<div class="ol-book-cover-ph">📖</div>'}</div>
        <div class="ol-book-body">
          ${renderAccessBadge(d)}
          <button type="button" class="ol-book-title ol-title-btn" onclick="event.stopPropagation();this.closest('.ol-book-card').click()">${escapeHtml(d.title)}</button>
          <div class="ol-book-year">${escapeHtml(String(d.first_publish_year||'—'))}</div>
        </div>
        <div class="ol-cta-row">${renderAccessCTA(d, i, "closeM('m-author-detail');")}</div>
      </div>`;
    }).join('') + `</div>`;
  }catch(err){
    console.error('NBook: author works fetch failed —', err);
    area.innerHTML = '<p style="color:var(--ink-40);font-size:13px">⚠ Ачаалахад алдаа гарлаа.</p>';
  }
}

// ══ INIT ══
document.addEventListener('DOMContentLoaded', ()=>{
  if(location.hash==='#authors') switchTab('authors');
  loadTrendingBooks();
});
