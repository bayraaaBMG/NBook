// NBook editor — state helpers, ids, modals, toast.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// HTML-escape for text, allowlist-sanitize for rich text (src/shared/sanitize.js). Every user- or
// AI-provided string that ends up in innerHTML must go through one of these.
function esc(s){ return window.NBookSanitize.text(s); }
function safeHtml(s){ return window.NBookSanitize.html(s); }
// ══ STATE ══
// Chapter ids must be stable + globally unique — they double as Firestore document ids
// for that chapter (users/{uid}/books/{bookId}/chapters/{id}). crypto.randomUUID() needs
// a secure context (https/localhost); the fallback covers any other preview environment.
function uid(){
  if(typeof crypto!=='undefined' && typeof crypto.randomUUID==='function') return crypto.randomUUID();
  return 'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
}
// Per-user localStorage keys for the still-local-only features (version snapshots, daily
// word-count log) — keeps them from leaking between accounts that share a browser.
// Versions are kept per book (they used to be one list per user, so restoring could pour one
// book's chapters into another). The old per-user list is still shown, marked as legacy.
function snapKey(){ return 'nbook_snapshots_'+(window.NBookUser?window.NBookUser.uid:'anon')+'_'+(window.NBookCurrentBookId||'none'); }
function legacySnapKey(){ return 'nbook_snapshots_'+(window.NBookUser?window.NBookUser.uid:'anon'); }
function dailyKey(){ return 'nbook_daily_'+(window.NBookUser?window.NBookUser.uid:'anon'); }
function defaultChapterSet(){
  return [
    {id:uid(), title:'Танилцуулга', content:'', words:0},
    {id:uid(), title:'1-р бүлэг: Гол санаа', content:'', words:0},
    {id:uid(), title:'2-р бүлэг: Зөрчил', content:'', words:0},
    {id:uid(), title:'3-р бүлэг: Шийдэл', content:'', words:0},
    {id:uid(), title:'Дүгнэлт', content:'', words:0},
  ];
}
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
  if(id==='m-find' && typeof clearFindMarks==='function') clearFindMarks();
  if(lastFocusedEl && typeof lastFocusedEl.focus==='function') lastFocusedEl.focus();
  lastFocusedEl=null;
}
// ══ TOAST ══
function toast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3000);
}


