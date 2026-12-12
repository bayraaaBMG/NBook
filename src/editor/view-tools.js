// NBook editor — dark/focus mode, find & replace, book settings, templates.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function toggleDark(){
  darkMode=!darkMode;
  document.documentElement.setAttribute('data-theme',darkMode?'dark':'');
  const b=document.getElementById('darkBtn');
  if(b) b.textContent=darkMode?'Цайвар горимд шилжих':'Харанхуй горимд шилжих';
  toast(darkMode?'Харанхуй горим':'Цайвар горим');
}

function toggleFocus(){
  focusMode=!focusMode;
  const sb=document.querySelector('.ed-sidebar');
  const ai=document.querySelector('.ed-ai-panel');
  const tb=document.querySelector('.ed-toolbar');
  const nv=document.querySelector('.ed-nav');
  const fb=document.getElementById('focusBtn');
  if(focusMode){
    sb.style.display='none'; ai.style.display='none';
    tb.style.opacity='0.12'; nv.style.opacity='0.18';
    tb.onmouseenter=()=>tb.style.opacity='1'; tb.onmouseleave=()=>tb.style.opacity='0.12';
    nv.onmouseenter=()=>nv.style.opacity='1'; nv.onmouseleave=()=>nv.style.opacity='0.18';
    if(fb) fb.textContent='Төвлөрөх горимоос гарах';
    toast('Төвлөрөх горим. Гарахдаа Ctrl+Enter эсвэл Esc');
  } else {
    sb.style.display=''; ai.style.display='';
    tb.style.opacity='1'; nv.style.opacity='1';
    tb.onmouseenter=null; tb.onmouseleave=null;
    nv.onmouseenter=null; nv.onmouseleave=null;
    if(fb) fb.textContent='Анхаарал төвлөрүүлэх горим';
    toast('Төвлөрөх горим унтарлаа');
  }
}

// ── FIND & REPLACE ──
// Find/Replace work on text nodes only — never on raw innerHTML — so a search
// term can't split a tag apart and a replacement string can never be parsed as HTML.
function clearFindMarks(){
  getPageContents().forEach(ed=>{
    ed.querySelectorAll('mark[data-nb-find]').forEach(mk=>{
      const parent=mk.parentNode;
      while(mk.firstChild) parent.insertBefore(mk.firstChild, mk);
      parent.removeChild(mk);
    });
    ed.normalize();
  });
}
function doFind(){
  const q=document.getElementById('findInput').value.trim();
  if(!q){toast('Хайх үг оруул');return;}
  clearFindMarks();
  const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
  let cnt=0;
  getPageContents().forEach(ed=>{
    const walker=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    const nodes=[]; let n; while(n=walker.nextNode()) nodes.push(n);
    nodes.forEach(node=>{
      const text=node.nodeValue;
      re.lastIndex=0;
      if(!re.test(text)) return;
      re.lastIndex=0;
      const frag=document.createDocumentFragment();
      let last=0, m;
      while((m=re.exec(text))){
        if(m.index>last) frag.appendChild(document.createTextNode(text.slice(last,m.index)));
        const mark=document.createElement('mark');
        mark.setAttribute('data-nb-find','1');
        mark.style.cssText='background:#fef08a;border-radius:2px';
        mark.textContent=m[0];
        frag.appendChild(mark);
        cnt++;
        last=m.index+m[0].length;
      }
      if(last<text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag,node);
    });
  });
  document.getElementById('findCount').textContent=cnt?cnt+' илэрц олдлоо':'Илэрц олдсонгүй';
}
function doReplace(){
  const q=document.getElementById('findInput').value.trim();
  const r=document.getElementById('replaceInput').value;
  if(!q){toast('Хайх үг оруул');return;}
  clearFindMarks();
  const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
  let cnt=0;
  getPageContents().forEach(ed=>{
    const walker=document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    const nodes=[]; let n; while(n=walker.nextNode()) nodes.push(n);
    nodes.forEach(node=>{
      const text=node.nodeValue;
      re.lastIndex=0;
      if(!re.test(text)) return;
      re.lastIndex=0;
      node.nodeValue=text.replace(re, ()=>{ cnt++; return r; });
    });
    ed.normalize();
  });
  document.getElementById('findCount').textContent=cnt?cnt+' үг солигдлоо ✓':'Илэрц олдсонгүй';
  updateStats(); scheduleSave();
  scheduleFullReflow();
}
function clearFind(){
  clearFindMarks();
  ['findInput','replaceInput'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  const fc=document.getElementById('findCount');if(fc)fc.textContent='';
}

function saveBookSettings(){
  bookSettings.title=document.getElementById('bs-title').value||'Миний ном';
  bookSettings.author=document.getElementById('bs-author').value||'Зохиолч нэр';
  bookSettings.genre=document.getElementById('bs-genre').value;
  bookSettings.goal=parseInt(document.getElementById('bs-goal').value)||500;
  bookSettings.description=document.getElementById('bs-desc').value;
  const t=document.querySelector('.ed-book-title');
  if(t) t.innerHTML='N<span style="color:#c4a574;font-style:italic">Book</span> — '+esc(bookSettings.title);
  closeM('m-book-settings');
  toast('Тохиргоо хадгалагдлаа ✓');
  renderChapters();
  saveToLibrary();
}

function setGenre(g, btn){
  activeGenre = g;
  document.querySelectorAll('.genre-btn').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  renderTplGrid();
}
function renderTplGrid(){
  const q = (document.getElementById('tplSearch')?.value||'').toLowerCase();
  const grid = document.getElementById('tplGrid');
  if(!grid) return;
  const filtered = TEMPLATES.filter((t,i)=>{
    const matchGenre = activeGenre==='Бүгд' || t.genre===activeGenre;
    const matchSearch = !q || t.title.toLowerCase().includes(q) || t.genre.toLowerCase().includes(q);
    return matchGenre && matchSearch;
  });
  document.getElementById('tplCount').textContent = filtered.length;
  grid.innerHTML = filtered.map((t,i)=>{
    const realIdx = TEMPLATES.indexOf(t);
    return '<div class="tpl-card" onclick="openTplModal('+realIdx+')">'
      +'<div class="tpl-cover '+t.color+'">'+t.icon+'</div>'
      +'<div class="tpl-body">'
      +'<div class="tpl-type">'+t.genre+'</div>'
      +'<h4>'+t.title+'</h4>'
      +'<p>'+t.desc+'</p>'
      +'<div class="tpl-foot"><span class="tpl-pages">'+t.pages+'</span>'
      +'<button class="tpl-btn" onclick="event.stopPropagation();openTplModal('+realIdx+')">Харах</button>'
      +'</div></div></div>';
  }).join('');
}
