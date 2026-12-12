// NBook editor — toolbar fitting, zoom, Word-like formatting.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function toggleToolbarMore(force){
  const tb=document.getElementById('edToolbar'), b=document.getElementById('tbMoreBtn');
  const open = typeof force==='boolean' ? force : !tb.classList.contains('tb-open');
  tb.classList.toggle('tb-open', open);
  b.setAttribute('aria-expanded', open?'true':'false');
  b.setAttribute('aria-label', open?'Форматын цэсийг хаах':'Бүх формат');
}
// Pick the fullest toolbar that fits: everything → without secondary tools → essentials + sheet.
function fitToolbar(){
  const tb=document.getElementById('edToolbar');
  if(!tb) return;
  const open=tb.classList.contains('tb-open');
  tb.classList.remove('tb-open','tb-fold','tb-fold2');
  let level='';
  if(tb.scrollWidth>tb.clientWidth+1){ tb.classList.add('tb-fold'); level='tb-fold'; }
  if(level && tb.scrollWidth>tb.clientWidth+1){ tb.classList.remove('tb-fold'); tb.classList.add('tb-fold2'); level='tb-fold2'; }
  if(open && level) tb.classList.add('tb-open');
  else document.getElementById('tbMoreBtn')?.setAttribute('aria-expanded','false');
}
function syncZoomSelect(){
  const sel=document.getElementById('zoomSelect');
  if(!sel) return;
  if(zoomMode!=='fixed'){ sel.value=zoomMode; return; }
  const hit=ZOOM_STEPS.find(s=>Math.abs(s-currentZoom)<0.001);
  if(hit!==undefined){ sel.value=String(hit); return; }
  const c=sel.querySelector('option[value="custom"]');
  if(c){ c.textContent=Math.round(currentZoom*100)+'%'; sel.value='custom'; }
}
function applyZoom(z){
  if(!Number.isFinite(z)||z<=0) return;
  currentZoom=Math.max(0.25,Math.min(3,z));
  syncZoomSelect();
  applyPageGeometry();
  quickReflowFrom(0);
  scheduleFullReflow();
}
function setZoom(v){
  if(v==='fitw'||v==='fitp'){ fitZoom(v); return; }
  const z=typeof v==='number'?v:parseFloat(v);
  if(!Number.isFinite(z)){ syncZoomSelect(); return; }
  zoomMode='fixed';
  applyZoom(z);
}
function stepZoom(dir){
  const z=currentZoom;
  const next=dir>0 ? ZOOM_STEPS.find(s=>s>z+0.001) : [...ZOOM_STEPS].reverse().find(s=>s<z-0.001);
  if(next===undefined) return;
  setZoom(next);
}
function fitZoom(mode){
  const writing=document.getElementById('edWriting');
  if(!writing) return;
  const {w,h}=getPageDims();
  const mmToPx=96/25.4;
  const naturalWpx=w*mmToPx, naturalHpx=h*mmToPx;
  const availW=writing.clientWidth-48;
  if(!(availW>0) || !(naturalWpx>0)) return;
  let z;
  if(mode==='fitw'){ z=availW/naturalWpx; }
  else { const availH=writing.clientHeight-80; z=Math.min(availW/naturalWpx, availH/naturalHpx); }
  zoomMode=mode;
  applyZoom(Math.round(z*100)/100);
}
// Empty chapter: show a visible prompt where the first line goes.
function syncEmptyState(){
  const pages=getPageContents();
  const first=pages[0];
  if(!first) return;
  const empty=pages.length===1 && first.innerText.replace(/\u200b/g,'').trim()==='' && !first.querySelector('img,figure,hr,table');
  first.classList.toggle('ed-is-empty', empty);
}

// ── WORD-LIKE FORMATTING ──
function withFocusedSelection(fn){
  const ed=document.getElementById('editor');
  ed.focus();
  fn();
  markUnsaved(); scheduleSave();
  quickReflowFrom(getActivePageIndex());
  scheduleFullReflow();
}
function applyFontFamily(val){ withFocusedSelection(()=>{ document.execCommand('fontName', false, val); }); }
function applyFontSize(px){
  px=parseInt(px)||16;
  withFocusedSelection(()=>{
    document.execCommand('fontSize', false, '7');
    document.getElementById('editor').querySelectorAll('font[size="7"]').forEach(f=>{
      const span=document.createElement('span');
      span.style.fontSize=px+'px';
      while(f.firstChild) span.appendChild(f.firstChild);
      f.replaceWith(span);
    });
  });
}
function applyTextColor(hex){
  withFocusedSelection(()=>{
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, hex);
  });
}
function applyHighlight(hex){
  withFocusedSelection(()=>{
    document.execCommand('styleWithCSS', false, true);
    try{ document.execCommand('hiliteColor', false, hex); }
    catch(e){ document.execCommand('backColor', false, hex); }
  });
}
function getSelectedBlockElements(){
  const sel=window.getSelection();
  if(!sel || !sel.rangeCount) return [];
  const range=sel.getRangeAt(0);
  const blockTags=['P','H1','H2','H3','H4','LI','BLOCKQUOTE'];
  function closestBlock(node){
    while(node && !(node.nodeType===1 && blockTags.includes(node.tagName))) node=node.parentNode;
    return node;
  }
  if(range.collapsed){ const b=closestBlock(range.startContainer); return b?[b]:[]; }
  const blocks=[];
  getPageContents().forEach(content=>{
    Array.from(content.children).forEach(child=>{
      if(!blockTags.includes(child.tagName)) return;
      const br=document.createRange();
      br.selectNodeContents(child);
      const intersects=range.compareBoundaryPoints(Range.END_TO_START, br)<0 && range.compareBoundaryPoints(Range.START_TO_END, br)>0;
      if(intersects) blocks.push(child);
    });
  });
  return blocks;
}
function applyLineSpacing(val){
  if(!val) return;
  withFocusedSelection(()=>{ getSelectedBlockElements().forEach(b=>{ b.style.lineHeight=val; }); });
}
function applyParaSpacing(val){
  if(val===''||val===undefined||val===null) return;
  withFocusedSelection(()=>{ getSelectedBlockElements().forEach(b=>{ b.style.marginBottom=val; }); });
}
function indentSelection(dir){
  withFocusedSelection(()=>{
    const step=24;
    getSelectedBlockElements().forEach(b=>{
      const cur=parseInt(b.style.marginLeft)||0;
      b.style.marginLeft=Math.max(0,cur+dir*step)+'px';
    });
  });
}

