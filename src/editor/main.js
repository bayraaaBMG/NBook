// NBook editor — page state and every top-level statement, in the original order.
// Loaded after the function modules listed in editor.html.

let chapters = defaultChapterSet();
let currentChapter = 0;
let todayWords = 0;
let saveTimer = null;
let selectedTpl = null;
let lastSavedTime = null;

// ══ MODAL HELPERS ══
let lastFocusedEl=null;
document.querySelectorAll('.modal').forEach(m=>{
  m.addEventListener('click',e=>{ if(e.target===m) closeM(m.id); });
});
document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('.modal.open').forEach(m=>closeM(m.id)); });

// ══ IMAGES: free Firestore fallback ══
// Firebase Storage needs the paid Blaze plan, so when its bucket is missing (404) an image is
// compressed on the device (WebP/JPEG, ≤1600px, <900 KB) and saved as its own Firestore doc
// users/{uid}/books/{bookId}/images/{id} — already covered by the owner-only users/** rule.
// The chapter HTML keeps only data-img-id and a 1px placeholder, so autosave stays small.
const IMG_PLACEHOLDER='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const IMG_MAX_CHARS=550000;   // Firestore rule caps an image doc at 600 000 chars
const IMG_MAX_PER_BOOK=80;     // keeps one book well inside the free 1 GiB Firestore quota
const imgDataCache=new Map();
let exportBusy=false;
let lastCheck=[];
// ══ VOICE TYPING (Web Speech API, mn-MN) ══
// Chrome/Edge send the audio to their own speech service; Safari uses Apple's. Hidden where the
// API is missing (Firefox). Nothing is sent to NBook servers.
const SpeechRec=window.SpeechRecognition||window.webkitSpeechRecognition;
let voiceRec=null, voiceOn=false;
initVoice();

// ══ PUBLISHING ══
let pubMeta=null;
let notesSyncT=null;
window.addEventListener('online', ()=>syncNotes());

// ══════════════════════════════════════════════════════════════════
// PAGE SYSTEM — real, fixed-size pages inside one shared contenteditable
// (#editor). chapter.content stays a single flat HTML string in Firestore
// (no schema change, fully backward-compatible) — pagination is a pure
// view-layer concern computed from it on load, and flattened back to one
// string on save. Reflow physically MOVES existing block nodes between
// page-content divs (never destroys/recreates them), so the browser's own
// Selection/Range stays valid across a reflow with no manual cursor hack.
// ══════════════════════════════════════════════════════════════════
const PAGE_SIZES_MM = { A4:{w:210,h:297}, A5:{w:148,h:210}, B5:{w:176,h:250}, Letter:{w:215.9,h:279.4} };
const DEFAULT_PAGE_SETUP = {
  size:'A4', customW:210, customH:297, orientation:'portrait',
  marginTop:25, marginBottom:25, marginLeft:25, marginRight:25,
  lineHeight:1.95, paraGap:'1em', showHeader:false, showFooter:false, numbering:'none'
};
let pageSetup = Object.assign({}, DEFAULT_PAGE_SETUP);
let currentZoom = 1;

const hugeOverflow = c => c && c.scrollHeight > c.clientHeight*3;

let fullReflowTimer=null;
// ── TOOLBAR: keep the text selection when a button is pressed (mobile taps blur the page),
// and on narrow screens fold secondary tools into a grouped sheet instead of a scrolling row.
document.getElementById('edToolbar')?.addEventListener('mousedown', e=>{
  const b=e.target.closest('button.tb-btn');
  if(b) e.preventDefault();
});
if(window.ResizeObserver){
  let raf=0;
  const ro=new ResizeObserver(()=>{ cancelAnimationFrame(raf); raf=requestAnimationFrame(()=>{ if(!document.getElementById('edToolbar').classList.contains('tb-open')) fitToolbar(); }); });
  ro.observe(document.getElementById('edToolbar'));
}
window.addEventListener('resize', fitToolbar);
document.fonts?.ready?.then(fitToolbar);
fitToolbar();
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && document.getElementById('edToolbar')?.classList.contains('tb-open')){ toggleToolbarMore(false); document.getElementById('tbMoreBtn').focus(); } });

// ── ZOOM ──
const ZOOM_STEPS=[0.5,0.75,1,1.25,1.5,2];
let zoomMode='fixed'; // 'fixed' | 'fitw' | 'fitp'
window.addEventListener('resize',()=>{
  if(zoomMode==='fixed') return;
  clearTimeout(window._fitT);
  window._fitT=setTimeout(()=>fitZoom(zoomMode),150);
});

// ── IMAGES ──
const MAX_IMAGE_MB=8;
let pendingReplaceFig=null;
document.addEventListener('click',(e)=>{
  const fig=e.target.closest('.ed-img-block');
  document.querySelectorAll('.ed-img-block.selected').forEach(f=>{ if(f!==fig) f.classList.remove('selected'); });
  if(fig && !e.target.closest('figcaption')) fig.classList.add('selected');
});
document.addEventListener('mousedown',(e)=>{
  if(!e.target.classList || !e.target.classList.contains('ed-img-resize-handle')) return;
  e.preventDefault();
  const fig=e.target.closest('.ed-img-block');
  const startX=e.clientX;
  const startWidth=fig.getBoundingClientRect().width;
  const parentWidth=fig.parentElement.getBoundingClientRect().width || startWidth;
  function onMove(ev){
    const delta=ev.clientX-startX;
    const newW=Math.max(60, startWidth+delta);
    const pct=Math.min(100, Math.max(10, (newW/parentWidth)*100));
    fig.style.width=pct+'%';
  }
  function onUp(){
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    markUnsaved(); scheduleSave(); scheduleFullReflow();
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
});
(function setupImageDragDrop(){
  const writing=document.getElementById('edWriting');
  if(!writing) return;
  const hint=document.createElement('div');
  hint.className='ed-drop-hint';
  hint.textContent='Зургаа энд буулгана уу';
  writing.appendChild(hint);
  let dragCounter=0;
  writing.addEventListener('dragenter',(e)=>{
    if(!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); dragCounter++;
    writing.classList.add('dragging');
  });
  writing.addEventListener('dragover',(e)=>{ if(e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  writing.addEventListener('dragleave',()=>{ dragCounter=Math.max(0,dragCounter-1); if(dragCounter===0) writing.classList.remove('dragging'); });
  writing.addEventListener('drop',(e)=>{
    if(!e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault();
    dragCounter=0;
    writing.classList.remove('dragging');
    Array.from(e.dataTransfer.files).forEach(f=>{ if(f.type && f.type.startsWith('image/')) insertImageFile(f); });
  });
})();

window.addEventListener('resize', ()=>{
  clearTimeout(window._nbResizeT);
  window._nbResizeT=setTimeout(()=>{ quickReflowFrom(0); scheduleFullReflow(); }, 300);
});

// Editor events
document.getElementById('editor').addEventListener('input',()=>{
  updateStats(); markUnsaved(); scheduleSave();
  quickReflowFrom(getActivePageIndex());
  scheduleFullReflow();
});

// Keyboard shortcuts
document.addEventListener('keydown',(e)=>{
  if(e.ctrlKey||e.metaKey){
    if(e.key==='s'){ e.preventDefault(); saveNow(); return; }
    if(e.key==='Enter'){ e.preventDefault(); toggleFocus(); return; }
    if(e.key==='b'){ e.preventDefault(); fmt('bold'); return; }
    if(e.key==='i'){ e.preventDefault(); fmt('italic'); return; }
  }
  if(e.key==='Escape'){
    // Close tools menu if open
    const m=document.getElementById('toolsMenu');
    if(m&&m.classList.contains('open')){ closeToolsMenu(); document.querySelector('[aria-controls="toolsMenu"]')?.focus(); return; }
    if(document.querySelector('.ed-sidebar.mobile-open,.ed-ai-panel.mobile-open')) closeDrawers();
  }
});

let aiTyping = false;
document.getElementById('aiInput').addEventListener('keydown',e=>{
  if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); sendAI(); }
});


// ── DARK MODE ──
let darkMode=false;
// ── FOCUS MODE ──
let focusMode=false;
// ── BOOK SETTINGS ──
let bookSettings={title:'Миний ном',author:'Зохиолч нэр',genre:'Роман',goal:500,description:''};
// ── PATCH updateStats: live-update the sidebar goal bar while typing ──
let _goalCelebrated=false;
const _uStats=updateStats;
updateStats=function(){
  _uStats();
  const goal=(typeof bookSettings!=='undefined')?bookSettings.goal:500;
  const pct=Math.min(100,Math.round(todayWords/goal*100));
  const fill=document.getElementById('goalBarFill');
  const pctLbl=document.getElementById('goalBarPct');
  if(fill) fill.style.width=pct+'%';
  if(pctLbl) pctLbl.textContent=pct+'%';
  if(pct>=100){
    if(!_goalCelebrated){ toast('🎉 Өнөөдрийн зорилгоо биелүүллээ!'); _goalCelebrated=true; }
  } else {
    _goalCelebrated=false;
  }
};


// ── KEYBOARD SHORTCUTS: Ctrl+F opens Find & Replace ──
// (Ctrl+S and Ctrl+Enter are already handled by the single listener above —
// a second handler here used to fire them a second time / cancel itself out.)
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey) && e.key==='f'){
    e.preventDefault();
    const app=document.getElementById('editor-app');
    if(app&&app.style.display!=='none') openM('m-find');
  }
});


// ── TEMPLATE GRID RENDER ──
let activeGenre = 'Бүгд';
// Init on page load
document.addEventListener('DOMContentLoaded', ()=>{ setTimeout(renderTplGrid, 100); });
setTimeout(renderTplGrid, 300);


// ══ SYNC ENGINE ══
// • Every chapter whose text/title changed is "dirty" and is also written immediately to a
//   local draft (localStorage), so closing the tab, losing the connection or a crash never
//   loses more than the last ~0.4 s of typing.
// • saveToLibrary() saves ALL dirty chapters (not just the open one) and clears each draft
//   only after the server confirmed that exact text.
// • Saves carry the chapter's revision; if another device/tab saved in between, the user
//   chooses which version to keep — nothing is overwritten silently.
// • Offline: status says so honestly, drafts keep the work, saving resumes when back online.
const dirtyChapters = new Set();
let syncInFlight = null, syncAgain = false, draftTimer = null;
window.addEventListener('online', ()=>{ saveToLibrary(); });
window.addEventListener('offline', ()=>{ markOffline(); });
document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState==='hidden') saveCurrentChapter(); // flush to local draft
  else pullRemoteChanges();
});
window.addEventListener('pagehide', ()=>{ try{ saveCurrentChapter(); }catch(e){} });

// Patch openEditor to inject mobile toggles
const _origOEMobile = openEditor;
openEditor = function(){
  _origOEMobile();
  setTimeout(injectMobileToggles, 50);
};

// Patch renderChapters to enable drag
const _origRenderChapters = renderChapters;
renderChapters = function(){
  _origRenderChapters();
  setTimeout(enableChapterDragDrop, 30);
};

// ── DOUBLE-CLICK CHAPTER TO RENAME ──
document.addEventListener('dblclick', (e)=>{
  const item = e.target.closest('.ed-chapter-item');
  if(!item) return;
  const idx = Array.from(item.parentElement.children).indexOf(item);
  const cur = chapters[idx]?.title || '';
  const newName = prompt('Бүлгийн шинэ нэр:', cur);
  if(newName !== null && newName.trim()){
    chapters[idx].title = newName.trim();
    renderChapters();
    if(idx === currentChapter){
      document.getElementById('chapterTitleInput').value = newName.trim();
    }
    toast('Бүлгийн нэр өөрчлөгдлөө ✓');
  }
});

// ── FIX: ensure editor tools work even when nav is empty ──
window.addEventListener('error', (e)=>{
  // Silent — prevent any uncaught errors from breaking UX
  console.warn('UI error caught:', e.message);
});


// ══════════════════════════════════════════
// ║  PRO WRITER FEATURES                   ║
// ══════════════════════════════════════════

// ── 1. RESEARCH NOTES (Characters, Places, Notes) ──
// Loaded per-user once auth resolves (see bootWithUser) so notes never leak across accounts
// that share a browser.
let notes = {characters:[],places:[],notes:[]};

let activeNoteTab = 'characters';
// ── 3. POMODORO / FOCUS SESSION TIMER ──
let pomoTimer = null;
let pomoSecondsLeft = 25 * 60;
let pomoRunning = false;

let lastSnapSignature = '';
let cloudVersionsCache = null;
// ── 8. KEYBOARD SHORTCUTS additions ──
document.addEventListener('keydown', (e)=>{
  if(e.ctrlKey || e.metaKey){
    if(e.key === 'k'){ e.preventDefault(); if(document.getElementById('editor-app')?.style.display !== 'none') openGlobalSearch(); }
    if(e.key === 'h'){ e.preventDefault(); if(document.getElementById('editor-app')?.style.display !== 'none') openHistory(); }
    if(e.shiftKey && e.key === 'S'){ e.preventDefault(); saveSnapshot(); }
  }
});


// ══ EDITOR APPEARANCE SETTINGS ══
let editorPrefs = JSON.parse(localStorage.getItem('nbook_prefs') || '{"fontSize":16,"fontFamily":"Noto Serif"}');
// Old saved choices (fonts without Cyrillic) map to their Noto equivalents.
if(editorPrefs.fontFamily==='Lora') editorPrefs.fontFamily='Noto Serif';
if(editorPrefs.fontFamily==='DM Sans') editorPrefs.fontFamily='Noto Sans';

// ══ AUTO-CAPITALIZE & SMART QUOTES ══
let autoCapEnabled = true;
// ══ SIDE PANEL (notes + AI): third column on desktop, drawer on mobile ══
const isNarrow = ()=> window.matchMedia('(max-width: 900px)').matches;
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey) && e.key==='\\' && !isNarrow()){ e.preventDefault(); toggleWideWriting(); }
});
let aiStatusChecked = false;
document.querySelector('.ed-panel-tablist')?.addEventListener('keydown', e=>{
  if(e.key!=='ArrowRight' && e.key!=='ArrowLeft') return;
  const next = document.getElementById('ptab-ai').classList.contains('active') ? 'notes' : 'ai';
  setPanelTab(next); document.getElementById('ptab-'+next).focus(); e.preventDefault();
});
(function initSidePanel(){
  let hidden = false;
  try{ hidden = localStorage.getItem('nbook_panel_hidden')==='1'; }catch(e){}
  if(hidden) document.body.classList.add('ed-panel-hidden');
  try{ if(localStorage.getItem('nbook_sidebar_hidden')==='1') document.body.classList.add('ed-sidebar-hidden'); }catch(e){}
  syncPanelBtn();
  renderNotes();
})();

document.getElementById('toolsMenu')?.addEventListener('keydown', e=>{
  if(e.key!=='ArrowDown' && e.key!=='ArrowUp') return;
  const items=[...e.currentTarget.querySelectorAll('button.tools-menu-item')];
  const i=items.indexOf(document.activeElement);
  const n=items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length];
  n?.focus(); e.preventDefault();
});
document.addEventListener('click', (e)=>{
  if(!e.target.closest('#toolsMenu') && !e.target.closest('[onclick*="toggleToolsMenu"]')){
    closeToolsMenu();
  }
});

// ══ DARK MODE PERSIST ══
(function initTheme(){
  const saved = localStorage.getItem('nbook_theme');
  if(saved === 'dark'){
    darkMode = true;
    document.documentElement.setAttribute('data-theme','dark');
    setTimeout(()=>{ const b=document.getElementById('darkBtn'); if(b) b.textContent='Цайвар горимд шилжих'; }, 100);
  }
})();
// Patch toggleDark to persist
const _origToggleDark = toggleDark;
toggleDark = function(){
  _origToggleDark();
  localStorage.setItem('nbook_theme', darkMode ? 'dark' : 'light');
  const b = document.getElementById('darkBtn');
  if(b) b.textContent = darkMode ? 'Цайвар горимд шилжих' : 'Харанхуй горимд шилжих';
};

// ══ BEFORE UNLOAD WARNING ══
let hasUnsavedChanges = false;
const _origMarkUnsaved = markUnsaved;
markUnsaved = function(){
  _origMarkUnsaved();
  hasUnsavedChanges = true;
};
const _origMarkSaved = markSaved;
markSaved = function(){
  _origMarkSaved();
  hasUnsavedChanges = false;
};
window.addEventListener('beforeunload', (e)=>{
  // Only warn if in editor with unsaved changes
  const app = document.getElementById('editor-app');
  if(app && app.style.display !== 'none' && hasUnsavedChanges){
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
});

// ══ SPELLCHECK on editor ══
(function enableSpellcheck(){
  const ed = document.getElementById('editor');
  if(ed) ed.setAttribute('spellcheck','true');
})();

// ══ AI PANEL COLLAPSE (desktop) ══
let aiCollapsed = false;
// ══ NEW openEditor — single clean version ══
const _baseOpenEditor = openEditor;
openEditor = function(){
  _baseOpenEditor();
  setTimeout(()=>{
    applyEditorPrefs();
    recordDailyProgress();
    injectAiCollapse();
    // Show onboarding for first-time users
    if(!localStorage.getItem('nbook_onboarded')){
      setTimeout(showOnboarding, 400);
    }
    // Auto-snapshot every 5 min
    if(!window._autoSnapInterval){
      window._autoSnapInterval = setInterval(()=>{
        if(typeof saveCurrentChapter==='function') saveCurrentChapter();
        const total = chapters.reduce((s,c)=>s+(c.words||0), 0);
        if(total > 0 && snapshotSignature() !== lastSnapSignature) saveSnapshot({ auto:true });
      }, 5*60*1000);
    }
  }, 100);
};

// ══ COVER DESIGNER ══
let coverState = { bg:'#234d3f', bg2:'#234d3f', icon:'📖', font:'serif' };
// Demo needs no Firebase: start now (this script is the last thing in <body>, so the DOM is
// ready) instead of waiting for DOMContentLoaded, which waits for the Firebase SDK modules.
if(window.NBOOK_DEMO && window.NBookDemoStore) startDemo();
// Webfonts change line metrics; re-check pagination once they are in.
document.fonts?.ready?.then(()=>{ if(document.querySelector('#editor .ed-content')){ fullReflow(); updateStats(); } });
document.addEventListener('DOMContentLoaded', ()=>{
  if(window.NBOOK_DEMO && window.NBookDemoStore) return;
  if(!window.NBookAuth){
    // Firebase failed to load at all (e.g. blocked script) — don't strand the user on a spinner.
    window.location.href = 'index.html';
    return;
  }
  window.NBookAuth.onAuthChange(user=>{
    if(!user){
      const next = 'editor' + location.search;
      window.location.href = 'index?auth=required&next=' + encodeURIComponent(next);
      return;
    }
    bootWithUser(user);
  });
});

