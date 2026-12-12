// NBook editor — chapter list, navigation, drag & drop, rename, mobile toggles.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ EDITOR NAVIGATION ══
function openEditor(){
  // Reveal the editor UI. By the time anything calls this, the auth-gated cloud
  // bootstrap (bottom of this script) has already resolved the signed-in user's book.
  document.getElementById('editor-app').classList.add('open');
  document.getElementById('authGate')?.remove();
}
function closeEditor(){
  if(window.NBOOK_DEMO){ window.location.href = 'index'; return; }
  window.location.href = 'books.html';
}

function renderChapters(){
  const list=document.getElementById('chapterList');
  let chapterNum=0;
  list.innerHTML=chapters.map((ch,i)=>{
    const kind=window.NBookIO.chapterKind(ch.title);
    if(kind==='body') chapterNum++;
    const numLabel=kind==='front'?'Эхлэл':kind==='back'?'Төгсгөл':`${chapterNum}-р бүлэг`;
    const wLabel=ch.words?`${ch.words} үг`:'Хоосон';
    return `<div class="ed-chapter-item ${i===currentChapter?'active':''}" onclick="loadChapter(${i})">
      <div class="ed-chapter-num">${numLabel}</div>
      <div class="ed-chapter-name">${esc(ch.title||'Нэргүй бүлэг')}</div>
      <div class="ed-chapter-words">${wLabel}</div>
      ${chapters.length>1?`<button class="ed-chapter-del" onclick="event.stopPropagation();deleteChapter(${i})" title="Устгах">✕</button>`:''}
    </div>`;
  }).join('');
  document.getElementById('totalChapters').textContent=chapters.length;
  const tw=chapters.reduce((s,c)=>s+c.words,0);
  document.getElementById('totalWords').textContent=tw.toLocaleString();
  const goal=typeof bookSettings!=='undefined'?bookSettings.goal||500:500;
  document.getElementById('todayWords').textContent=`${todayWords} / ${goal}`;
  // Goal progress bar
  const pct=Math.min(100,Math.round(todayWords/goal*100));
  const fill=document.getElementById('goalBarFill');
  const pctLbl=document.getElementById('goalBarPct');
  if(fill) fill.style.width=pct+'%';
  if(pctLbl) pctLbl.textContent=pct+'%';
  // Sync book name in sidebar
  const bn=document.getElementById('sidebarBookName');
  if(bn && typeof bookSettings!=='undefined') bn.textContent=bookSettings.title||'Миний ном';
}

function loadChapter(idx, skipSave){
  if(!skipSave) saveCurrentChapter();
  currentChapter=idx;
  const ch=chapters[idx];
  document.getElementById('chapterTitleInput').value=ch.title;
  loadContentIntoPages(ch.content);
  // Loading normalizes markup (sanitizing, wrapping loose text in <p>); that is not an edit.
  ch.content=serializeEditorContent();
  hydrateStoredImages(document.getElementById('editor'));
  updateStats();
  renderChapters();
  document.getElementById('sb-chapter').textContent=idx+1;
  const sbn=document.getElementById('sb-chapters'); if(sbn) sbn.textContent=chapters.length;
  // Move cursor to end of the last page's content and focus
  const ed=document.getElementById('editor');
  ed.focus();
  const contentsForCursor=getPageContents();
  const lastContent=contentsForCursor[contentsForCursor.length-1];
  if(lastContent){
    const range=document.createRange();
    const sel=window.getSelection();
    range.selectNodeContents(lastContent);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  // Update nav title
  const ttl=document.querySelector('.ed-book-title');
  if(ttl && typeof bookSettings!=='undefined'){
    ttl.innerHTML=`N<span>Book</span> <span style="color:rgba(255,255,255,.35);font-size:12px;font-family:var(--sans);font-weight:400"> / ${esc(bookSettings.title||'Миний ном')} / ${esc(ch.title)}</span>`;
  }
}

function deleteChapter(idx){
  if(chapters.length<=1){toast('Хамгийн багадаа 1 бүлэг байх ёстой'); return;}
  if(!confirm(`"${chapters[idx].title}" бүлгийг устгах уу?`)) return;
  const removedId = chapters[idx].id;
  const deletingOpenChapter = idx===currentChapter;
  chapters.splice(idx,1);
  if(deletingOpenChapter){
    // The on-screen content belonged to the chapter we just deleted — discard it
    // instead of letting loadChapter() save it into whichever chapter now sits at this index.
    if(currentChapter>=chapters.length) currentChapter=chapters.length-1;
    renderChapters();
    loadChapter(currentChapter, true);
  } else {
    // An unrelated chapter was removed: keep pointing at the same open chapter object.
    if(idx<currentChapter) currentChapter--;
    renderChapters();
  }
  toast('Бүлэг устгагдлаа');
  dirtyChapters.delete(removedId); clearDraft(removedId);
  cloudDeleteChapter(removedId);
}

// The editor's current chapter HTML in its saved (normalized) form.
function serializeEditorContent(){
  return safeHtml(stripEditorChrome(getPageContents().map(c=>c.innerHTML).join('')));
}
function saveCurrentChapter(){
  if(!chapters[currentChapter]) return;
  const contents=getPageContents();
  const content=serializeEditorContent();
  const text=contents.map(c=>c.innerText).join('\n');
  const words=countWords(text);
  const ch=chapters[currentChapter];
  const prev=ch.words;
  const title=document.getElementById('chapterTitleInput').value||'Нэргүй бүлэг';
  todayWords+=Math.max(0,words-prev);
  const changed = ch.content!==content || ch.title!==title;
  ch.content=content;
  ch.words=words;
  ch.title=title;
  if(changed) markChapterDirty(ch);
}

function countWords(txt){ return txt.trim()===''?0:txt.trim().split(/\s+/).length; }

function updateStats(){
  const text=getPageContents().map(c=>c.innerText).join('\n');
  const w=countWords(text);
  const r=w===0?0:Math.max(1,Math.ceil(w/200));
  const chars=text.replace(/\s/g,'').length;
  document.getElementById('chapterWordCount').textContent=w+' үг';
  document.getElementById('chapterReadTime').textContent=r+' мин уншлага';
  syncEmptyState();
  const sbChars=document.getElementById('sb-chars');
  if(sbChars) sbChars.textContent=chars.toLocaleString();
}

// ── MOBILE: Add sidebar/AI toggle buttons ──
function injectMobileToggles(){
  const navLeft = document.querySelector('.ed-nav-left');
  const navRight = document.querySelector('.ed-nav-right');
  if(navLeft && !document.getElementById('mobileSidebarBtn')){
    const btn = document.createElement('button');
    btn.className = 'ed-mobile-toggle';
    btn.id = 'mobileSidebarBtn';
    btn.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-rail"/></svg>';
    btn.title = 'Бүлгийн жагсаалт';
    btn.setAttribute('aria-label','Бүлгийн жагсаалт нээх');
    btn.type = 'button';
    btn.setAttribute('aria-expanded','false');
    btn.onclick = ()=>{
      const sb = document.querySelector('.ed-sidebar');
      const bd = document.getElementById('mobileBackdrop');
      const open = sb.classList.toggle('mobile-open');
      bd.classList.toggle('show', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if(open) sb.querySelector('button,[tabindex="0"]')?.focus();
    };
    navLeft.insertBefore(btn, navLeft.firstChild);
  }
  if(navRight && !document.getElementById('mobileAiBtn')){
    const btn = document.createElement('button');
    btn.className = 'ed-mobile-toggle ed-mobile-essential';
    btn.id = 'mobileAiBtn';
    btn.type = 'button';
    btn.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-panel"/></svg>';
    btn.title = 'Тэмдэглэл, AI туслах';
    btn.setAttribute('aria-label','Тэмдэглэл, AI туслахын самбар нээх');
    btn.onclick = ()=> openSidePanel();
    navRight.appendChild(btn);
  }
  // Mark save button as essential too
  const saveBtn = navRight?.querySelector('.ed-btn-green');
  if(saveBtn) saveBtn.classList.add('ed-mobile-essential');
  // Backdrop
  if(!document.getElementById('mobileBackdrop')){
    const bd = document.createElement('div');
    bd.id = 'mobileBackdrop';
    bd.className = 'mobile-backdrop';
    bd.onclick = closeDrawers;
    document.body.appendChild(bd);
  }
}

// ── INSERT AI RESPONSE INTO EDITOR ──
function insertAiTextToEditor(text){
  const ed = document.getElementById('editor');
  if(!ed) return;
  ed.focus();
  // Strip the meta lines (✦, ──, etc.) and grab pure content
  const lines = text.split('\n');
  let clean = lines.filter(l => 
    !l.startsWith('✦') && 
    !l.startsWith('──') && 
    !l.startsWith('🖊️') && 
    !l.startsWith('💡') && 
    !l.startsWith('📝') && 
    !l.startsWith('📋') && 
    !l.startsWith('📊') &&
    !l.startsWith('🔍')
  ).join('\n').trim();
  // Convert newlines to <p> tags
  const html = clean.split(/\n\n+/).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('');
  // Insert at cursor or append
  document.execCommand('insertHTML', false, html);
  updateStats();
  markUnsaved(); scheduleSave();
  quickReflowFrom(getActivePageIndex());
  scheduleFullReflow();
  toast('AI текст editor-т нэмэгдлээ ✓');
}

// ── CHAPTER DRAG & DROP ──
function enableChapterDragDrop(){
  const list = document.getElementById('chapterList');
  if(!list) return;
  let dragIdx = null;
  list.querySelectorAll('.ed-chapter-item').forEach((item, idx)=>{
    item.draggable = true;
    item.addEventListener('dragstart', (e)=>{
      dragIdx = idx;
      e.dataTransfer.effectAllowed = 'move';
      item.style.opacity = '0.4';
    });
    item.addEventListener('dragend', ()=>{
      item.style.opacity = '1';
      list.querySelectorAll('.ed-chapter-item').forEach(i=>i.style.borderTop='');
    });
    item.addEventListener('dragover', (e)=>{
      e.preventDefault();
      item.style.borderTop = '2px solid var(--blue)';
    });
    item.addEventListener('dragleave', ()=>{
      item.style.borderTop = '';
    });
    item.addEventListener('drop', (e)=>{
      e.preventDefault();
      item.style.borderTop = '';
      if(dragIdx === null || dragIdx === idx) return;
      const moved = chapters.splice(dragIdx, 1)[0];
      chapters.splice(idx, 0, moved);
      // Adjust currentChapter index
      if(currentChapter === dragIdx) currentChapter = idx;
      else if(dragIdx < currentChapter && idx >= currentChapter) currentChapter--;
      else if(dragIdx > currentChapter && idx <= currentChapter) currentChapter++;
      renderChapters();
      toast('Бүлгийн дараалал өөрчлөгдлөө ✓');
      cloudResyncOrder();
      dragIdx = null;
    });
  });
}

