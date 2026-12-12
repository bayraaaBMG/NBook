// NBook editor — fixed-size page system and reflow.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function getPageDims(){
  let w, h;
  if(pageSetup.size==='custom'){ w=pageSetup.customW||210; h=pageSetup.customH||297; }
  else { const d=PAGE_SIZES_MM[pageSetup.size]||PAGE_SIZES_MM.A4; w=d.w; h=d.h; }
  if(pageSetup.orientation==='landscape'){ const t=w; w=h; h=t; }
  return {w,h};
}
function isSimplifiedMode(){ return window.innerWidth < 900; }
function getPageSheets(){ const el=document.getElementById('editor'); return el ? Array.from(el.children).filter(c=>c.classList.contains('ed-page')) : []; }
function getPageContents(){ const el=document.getElementById('editor'); return el ? Array.from(el.querySelectorAll(':scope > .ed-page .ed-content')) : []; }

function applyPageGeometry(){
  const root = document.getElementById('edWriting');
  if(!root) return;
  const {w,h} = getPageDims();
  const z = currentZoom;
  root.style.setProperty('--pg-w', (w*z)+'mm');
  root.style.setProperty('--pg-h', (h*z)+'mm');
  root.style.setProperty('--pg-mt', (pageSetup.marginTop*z)+'mm');
  root.style.setProperty('--pg-mb', (pageSetup.marginBottom*z)+'mm');
  root.style.setProperty('--pg-ml', (pageSetup.marginLeft*z)+'mm');
  root.style.setProperty('--pg-mr', (pageSetup.marginRight*z)+'mm');
  root.style.setProperty('--pg-zoom', z);
  const fs = (typeof editorPrefs!=='undefined' && editorPrefs.fontSize) ? editorPrefs.fontSize : 16;
  root.style.setProperty('--content-fs', (fs*z)+'px');
  root.style.setProperty('--content-lh', pageSetup.lineHeight);
  root.style.setProperty('--p-gap', pageSetup.paraGap);
  const fonts = {'Noto Serif':"'Noto Serif', Georgia, serif",'Noto Sans':"'Noto Sans', sans-serif",'Georgia':"Georgia, serif",'Courier':"'Courier New', monospace"};
  const fam = (typeof editorPrefs!=='undefined') ? (fonts[editorPrefs.fontFamily] || fonts['Noto Serif']) : fonts['Noto Serif'];
  root.style.setProperty('--content-font', fam);
}

function createPageSheet(){
  const sheet=document.createElement('div');
  sheet.className='ed-page';
  const frame=document.createElement('div');
  frame.className='ed-page-frame';
  if(pageSetup.showHeader){ const h=document.createElement('div'); h.className='ed-page-header'; frame.appendChild(h); }
  const content=document.createElement('div');
  content.className='ed-content';
  frame.appendChild(content);
  if(pageSetup.showFooter || pageSetup.numbering!=='none'){
    const f=document.createElement('div'); f.className='ed-page-footer';
    if(pageSetup.numbering!=='none'){ const num=document.createElement('span'); num.className='ed-page-num'; f.appendChild(num); }
    frame.appendChild(f);
  }
  sheet.appendChild(frame);
  return sheet;
}

function ensurePageAt(index){
  const flow=document.getElementById('editor');
  let sheets=getPageSheets();
  while(sheets.length<=index){ flow.appendChild(createPageSheet()); sheets=getPageSheets(); }
  return getPageContents()[index];
}

function isContentBlockEmpty(content){
  if(!content || content.children.length===0) return true;
  if(content.children.length===1){
    const c=content.children[0];
    if(c.tagName==='P' && c.textContent.trim()==='' && !c.querySelector('img,figure')) return true;
  }
  return false;
}

function removeEmptyTrailingPages(){
  const sheets=getPageSheets();
  for(let i=sheets.length-1;i>0;i--){
    const content=sheets[i].querySelector('.ed-content');
    if(isContentBlockEmpty(content)) sheets[i].remove();
    else break;
  }
}

// Chapter-opening typographic convention (no first-line indent) belongs only to the very
// first paragraph of the whole chapter — not to whatever paragraph happens to land first on
// pages 2/3/4 after reflow, which are just continuation flow.
function fixFirstParaIndent(){
  getPageContents().forEach((c,i)=>{
    const first=c.firstElementChild;
    if(!first || first.tagName!=='P') return;
    if(i===0) first.classList.add('ed-no-indent');
    else first.classList.remove('ed-no-indent');
  });
}

function updatePageNumbers(){
  const sheets=getPageSheets();
  sheets.forEach((sheet,i)=>{
    const num=sheet.querySelector('.ed-page-num');
    if(num) num.textContent='Хуудас '+(i+1);
  });
  const lbl=document.getElementById('pageCountLbl');
  if(lbl) lbl.textContent=sheets.length+' хуудас';
}

// Fast path: only pushes overflow forward starting at the page being actively edited — runs
// on every input event, so it must be cheap (usually 0 DOM moves per keystroke).
// Moves everything below the page's bottom edge to the next page in ONE operation (binary
// search over block rects), so a 300-page chapter paginates in O(pages) layouts instead of
// one forced layout per paragraph. The per-block loops after it only fix the last block or two.
function splitOverflow(content, i){
  if(!(content.scrollHeight>content.clientHeight+1) || content.children.length<2) return false;
  const kids=content.children;
  const limit=content.getBoundingClientRect().top+content.clientHeight+1;
  let lo=1, hi=kids.length-1, k=kids.length;
  while(lo<=hi){ const mid=(lo+hi)>>1; if(kids[mid].getBoundingClientRect().bottom>limit){ k=mid; hi=mid-1; } else lo=mid+1; }
  if(k>=kids.length) return false;
  const frag=document.createDocumentFragment();
  Array.from(kids).slice(k).forEach(n=>frag.appendChild(n));
  const next=ensurePageAt(i+1);
  next.insertBefore(frag, next.firstChild);
  return true;
}

// Greedy fill from scratch: used on load and whenever a page overflows by several pages
// (a big paste). Blocks are moved, never recreated, so the caret is restored exactly.
function repaginateAll(){
  const flow=document.getElementById('editor');
  if(!flow) return;
  const sel=window.getSelection();
  const saved=(sel && sel.rangeCount && flow.contains(sel.anchorNode)) ? [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset] : null;
  const contents=getPageContents();
  const blocks=[];
  contents.forEach(c=>{ blocks.push(...Array.from(c.children)); c.replaceChildren(); });
  let pi=0, cur=contents[0], idx=0, chunk=16;
  while(idx<blocks.length){
    const part=blocks.slice(idx, idx+chunk);
    cur.append(...part);
    if(cur.scrollHeight<=cur.clientHeight+1){ idx+=part.length; continue; }
    const kids=cur.children;
    const limit=cur.getBoundingClientRect().top+cur.clientHeight+1;
    let lo=1, hi=kids.length-1, k=kids.length;
    while(lo<=hi){ const mid=(lo+hi)>>1; if(kids[mid].getBoundingClientRect().bottom>limit){ k=mid; hi=mid-1; } else lo=mid+1; }
    const inPart=new Set(part);
    const keep=Math.max(1,k);
    while(kids.length>keep && inPart.has(cur.lastElementChild)) cur.lastElementChild.remove();
    while(cur.scrollHeight>cur.clientHeight+1 && kids.length>1 && inPart.has(cur.lastElementChild)) cur.lastElementChild.remove();
    idx += part.filter(n=>n.parentNode===cur).length;
    pi++;
    cur=ensurePageAt(pi);
  }
  const sheets=getPageSheets();
  for(let j=sheets.length-1;j>pi;j--) sheets[j].remove();
  if(!getPageContents()[0].children.length) getPageContents()[0].appendChild(document.createElement('p'));
  removeEmptyTrailingPages();
  fixFirstParaIndent();
  updatePageNumbers();
  if(saved && saved[0].isConnected && saved[2].isConnected){ try{ sel.setBaseAndExtent(saved[0],saved[1],saved[2],saved[3]); }catch(e){} }
}
function quickReflowFrom(startIndex){
  if(isSimplifiedMode()) return;
  if(hugeOverflow(getPageContents()[Math.max(0,startIndex)])){ repaginateAll(); return; }
  let i=Math.max(0,startIndex), guard=0;
  while(guard++<20000){
    const content=getPageContents()[i];
    if(!content) break;
    let moved=splitOverflow(content, i);
    while(content.scrollHeight>content.clientHeight+1 && content.children.length>1 && guard++<20000){
      const next=ensurePageAt(i+1);
      next.insertBefore(content.lastElementChild, next.firstChild);
      moved=true;
    }
    if(!moved) break;
    i++;
  }
  removeEmptyTrailingPages();
  fixFirstParaIndent();
  updatePageNumbers();
}

// Full pass: push-forward over the whole chapter + pull-forward normalization (a page that
// has room pulls the next page's first block back) — debounced, not correctness-critical on
// every keystroke, just keeps pages tidy after edits/deletes shrink earlier pages.
function fullReflow(){
  if(isSimplifiedMode()){ removeEmptyTrailingPages(); fixFirstParaIndent(); updatePageNumbers(); return; }
  if(getPageContents().some(hugeOverflow)){ repaginateAll(); return; } // greedy fill is already tight
  let i=0, guard=0;
  while(i<getPageContents().length && guard++<20000){
    const content=getPageContents()[i];
    splitOverflow(content, i);
    while(content.scrollHeight>content.clientHeight+1 && content.children.length>1 && guard++<20000){
      const next=ensurePageAt(i+1);
      next.insertBefore(content.lastElementChild, next.firstChild);
    }
    i++;
  }
  let changed=true, guard2=0;
  while(changed && guard2++<20000){
    changed=false;
    const list=getPageContents();
    for(let j=0;j<list.length-1;j++){
      const content=list[j], next=list[j+1];
      if(!next || !next.firstElementChild) continue;
      const candidate=next.firstElementChild;
      content.appendChild(candidate);
      if(content.scrollHeight>content.clientHeight+1){ next.insertBefore(candidate, next.firstChild); }
      else { changed=true; }
    }
  }
  removeEmptyTrailingPages();
  fixFirstParaIndent();
  updatePageNumbers();
}

function scheduleFullReflow(){
  clearTimeout(fullReflowTimer);
  fullReflowTimer=setTimeout(fullReflow, 600);
}

function getActivePageIndex(){
  const sel=window.getSelection();
  if(!sel || !sel.rangeCount) return 0;
  let node=sel.getRangeAt(0).startContainer;
  while(node && !(node.nodeType===1 && node.classList && node.classList.contains('ed-content'))) node=node.parentNode;
  if(!node) return 0;
  const idx=getPageContents().indexOf(node);
  return idx===-1?0:idx;
}

// Loads a chapter's flat saved HTML into the page-flow, splitting it into block-level nodes
// and letting fullReflow() distribute them across as many pages as needed.
function loadContentIntoPages(html){
  const flow=document.getElementById('editor');
  flow.innerHTML='';
  const sheet=createPageSheet();
  flow.appendChild(sheet);
  const content=sheet.querySelector('.ed-content');
  content.setAttribute('data-placeholder','Энд бүлгийн эхний догол мөрөө бичиж эхэлнэ үү...');
  // Parse sanitized HTML in an inert document (no handlers fire), then adopt the nodes.
  const tmp=new DOMParser().parseFromString('<!DOCTYPE html><body>'+safeHtml(html||''),'text/html').body;
  const frag=document.createDocumentFragment();
  let looseInline=null;
  const blockTagRe=/^(P|H1|H2|H3|H4|UL|OL|BLOCKQUOTE|FIGURE|DIV)$/;
  Array.from(tmp.childNodes).forEach(node=>{
    const isBlock=node.nodeType===1 && blockTagRe.test(node.tagName);
    if(isBlock){
      if(looseInline){ frag.appendChild(looseInline); looseInline=null; }
      frag.appendChild(node);
    } else {
      if(!looseInline) looseInline=document.createElement('p');
      looseInline.appendChild(node);
    }
  });
  if(looseInline) frag.appendChild(looseInline);
  if(!frag.childNodes.length) frag.appendChild(document.createElement('p'));
  content.appendChild(frag);
  applyPageGeometry();
  fullReflow();
  rehydrateImageChrome();
  // The very first reflow right after a fresh page load can measure against layout that
  // hasn't fully settled yet (webfonts/stylesheet application race) — a confirmation pass
  // once the browser has actually painted catches and corrects that silently, instead of
  // leaving stale pagination/word-count on screen until the next edit.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    fullReflow();
    updateStats();
  }));
}

// Content that gets SAVED (Firestore + export) must never include editor-only UI chrome that
// got embedded live inside .ed-img-block figures (toolbar buttons, resize handle) — this
// strips it from a detached copy, the live DOM (with chrome, for active editing) is untouched.
function stripEditorChrome(html){
  const tmp=document.createElement('div');
  tmp.innerHTML=html;
  tmp.querySelectorAll('mark[data-nb-find]').forEach(mk=>{
    const parent=mk.parentNode;
    while(mk.firstChild) parent.insertBefore(mk.firstChild, mk);
    parent.removeChild(mk);
  });
  tmp.querySelectorAll('.ed-img-toolbar,.ed-img-resize-handle').forEach(el=>el.remove());
  // Firestore-stored images: the bytes live in images/{id}; the chapter keeps only the id.
  tmp.querySelectorAll('figure[data-img-id] img').forEach(im=>im.setAttribute('src', IMG_PLACEHOLDER));
  // Pagination-only class (depends on screen size) — must not make two devices' text "differ".
  tmp.querySelectorAll('.ed-no-indent').forEach(el=>{ el.classList.remove('ed-no-indent'); if(!el.className) el.removeAttribute('class'); });
  return tmp.innerHTML;
}

