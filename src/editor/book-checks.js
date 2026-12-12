// NBook editor — book structure, text checks, characters/places/timeline.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ BOOK STRUCTURE ══
function openStructure(){ saveCurrentChapter(); renderStructure(); openM('m-structure'); }
function renderStructure(){
  const IO=window.NBookIO;
  const rows=['<li class="struct-auto">Нүүр хуудас: '+esc(bookSettings.title||'Миний ном')+(bookSettings.author?', '+esc(bookSettings.author):'')+'</li>'];
  let tocShown=false;
  IO.numberedChapters(chapters).forEach((c,i)=>{
    if(!tocShown && c.kind!=='front'){ rows.push('<li class="struct-auto">Агуулга (автоматаар)</li>'); tocShown=true; }
    rows.push('<li class="struct-'+c.kind+'"><button type="button" class="struct-go" onclick="closeM(\'m-structure\');loadChapter('+i+')">'+esc(c.heading||'Нэргүй')+'</button><span>'+(c.words||0)+' үг</span></li>');
  });
  if(!tocShown) rows.push('<li class="struct-auto">Агуулга (автоматаар)</li>');
  document.getElementById('structList').innerHTML=rows.join('');
  const has=t=>chapters.some(c=>String(c.title||'').trim().startsWith(t));
  const btns=(arr,kind)=>arr.map(t=>'<button type="button" class="snap-btn" '+(has(t)?'disabled title="Аль хэдийн байна"':'')+' onclick="addStructureSection(\''+t+'\',\''+kind+'\')">+ '+t+'</button>').join('');
  document.getElementById('structFront').innerHTML=btns(['Зориулал','Өмнөх үг','Талархал'],'front');
  document.getElementById('structBack').innerHTML=btns(['Төгсгөлийн үг','Зохиогчийн тухай','Хавсралт','Ном зүй'],'back');
}
function addStructureSection(title, kind){
  saveCurrentChapter();
  const ch={ id:uid(), title, content:'', words:0 };
  let at=chapters.length;
  if(kind==='front'){ at=0; while(at<chapters.length && window.NBookIO.chapterKind(chapters[at].title)==='front') at++; }
  chapters.splice(at,0,ch);
  markChapterDirty(ch);
  renderChapters();
  loadChapter(at, true);
  Promise.resolve(saveToLibrary()).then(()=>cloudResyncOrder());
  renderStructure();
  toast('"'+title+'" нэмэгдлээ');
}

// ══ TEXT CHECKS (rule based, on device) ══
function chapterPlain(ch){ const t=document.createElement('div'); t.innerHTML=(ch.content||'').replace(/<\/(p|div|h\d|li|blockquote|figcaption)>/gi,'$&\n').replace(/<br\s*\/?>/gi,'\n'); return t.textContent||''; }
function openTextCheck(){ document.getElementById('checkResults').innerHTML=''; openM('m-check'); }
function runTextCheck(){
  saveCurrentChapter();
  const scope=document.getElementById('checkScope').value;
  const idxs= scope==='book' ? chapters.map((_,i)=>i) : [currentChapter];
  lastCheck=[];
  idxs.forEach(i=>{ window.NBookIO.checkText(chapterPlain(chapters[i]), {max:150}).forEach(r=>lastCheck.push(Object.assign({ch:i}, r))); });
  const coh= scope==='book' ? coherenceIssues() : [];
  const box=document.getElementById('checkResults');
  if(!lastCheck.length && !coh.length){ box.innerHTML='<div class="ed-empty"><strong>Асуудал олдсонгүй</strong><span>Энгийн дүрмээр шалгасан. Утга, найруулгыг өөрөө дахин уншаарай.</span></div>'; return; }
  const counts={}; lastCheck.forEach(r=>{ counts[r.label]=(counts[r.label]||0)+1; });
  const summary='<div class="check-summary">'+Object.keys(counts).map(k=>'<span>'+esc(k)+': '+counts[k]+'</span>').join('')+'</div>';
  const items=lastCheck.slice(0,300).map((r,n)=>'<button type="button" class="check-item" onclick="jumpToCheck('+n+')"><span class="check-lbl">'+esc(r.label)+(scope==='book'?' · '+esc(chapters[r.ch].title||''):'')+'</span><span class="check-ex">'+esc(r.excerpt)+'</span></button>').join('');
  const cohHtml=coh.length?'<div class="check-group">Зохиолын уялдаа</div>'+coh.map(c=>'<div class="check-item check-static"><span class="check-lbl">'+esc(c.label)+'</span><span class="check-ex">'+esc(c.detail)+'</span></div>').join(''):'';
  box.innerHTML=summary+cohHtml+(lastCheck.length?'<div class="check-group">Бичвэр</div>'+items:'');
}
function jumpToCheck(n){
  const r=lastCheck[n]; if(!r) return;
  closeM('m-check');
  if(r.ch!==currentChapter) loadChapter(r.ch);
  const needle=(r.match||'').trim(); if(!needle) return;
  const walker=document.createTreeWalker(document.getElementById('editor'), NodeFilter.SHOW_TEXT);
  let node, seen=0;
  const before=chapterPlain(chapters[r.ch]).slice(0, r.index).split(needle).length-1;
  while((node=walker.nextNode())){
    let at=node.nodeValue.indexOf(needle);
    while(at>=0){
      if(seen===before){
        const range=document.createRange(); range.setStart(node, at); range.setEnd(node, at+needle.length);
        const sel=getSelection(); sel.removeAllRanges(); sel.addRange(range);
        node.parentElement.scrollIntoView({block:'center'});
        return;
      }
      seen++; at=node.nodeValue.indexOf(needle, at+1);
    }
  }
}
// Characters/places never mentioned in the text, chapters with no known character, and timeline
// events whose chapter no longer exists.
function coherenceIssues(){
  const out=[]; const texts=chapters.map(c=>chapterPlain(c).toLowerCase());
  ['characters','places'].forEach(k=>(notes[k]||[]).forEach(n=>{
    if(n.name && !mentionChapters(n.name, texts).length) out.push({label:(k==='characters'?'Дүр':'Газар')+' бичвэрт алга', detail:n.name});
  }));
  const chars=(notes.characters||[]).filter(n=>n.name);
  if(chars.length) texts.forEach((t,i)=>{ if(t.trim().length>200 && !chars.some(n=>t.includes(n.name.toLowerCase()))) out.push({label:'Дүр дурдагдаагүй бүлэг', detail:chapters[i].title||('Бүлэг '+(i+1))}); });
  (notes.events||[]).forEach(e=>{ if(e.ch && !chapters.some(c=>c.id===e.ch)) out.push({label:'Үйл явдлын бүлэг устсан', detail:e.name}); });
  return out;
}

// ══ CHARACTERS, PLACES, TIMELINE ══
function mentionChapters(name, texts){
  const n=String(name||'').trim().toLowerCase(); if(n.length<2) return [];
  texts=texts||chapters.map((c,i)=>(i===currentChapter ? getPageContents().map(x=>x.textContent).join('\n') : chapterPlain(c)).toLowerCase());
  const out=[]; texts.forEach((t,i)=>{ if(t.includes(n)) out.push(i); });
  return out;
}
function mentionsHtml(name){
  const idx=mentionChapters(name);
  if(!idx.length) return '<div class="note-mentions note-mentions-none">Бичвэрт хараахан дурдагдаагүй</div>';
  return '<div class="note-mentions">Дурдсан: '+idx.slice(0,12).map(i=>'<button type="button" onclick="loadChapter('+i+')" title="'+esc(chapters[i].title||'')+'">'+(i+1)+'</button>').join('')+(idx.length>12?' …':'')+'</div>';
}
function fillChapterSelect(sel){
  if(!sel) return;
  sel.innerHTML='<option value="">Бүлэг сонгоогүй</option>'+window.NBookIO.numberedChapters(chapters).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.heading||'Нэргүй')+'</option>').join('');
  if(chapters[currentChapter]) sel.value=chapters[currentChapter].id;
}
function renderEventsInto(list){
  const items=(notes.events||[]).map((e,i)=>({e,i,pos:chapters.findIndex(c=>c.id===e.ch)}));
  if(!items.length){ list.innerHTML='<div class="ed-empty"><strong>Үйл явдал алга</strong><span>Гол үйл явдлуудаа бүлэгтэй нь холбож нэм. Дарааллаар нь харуулна.</span></div>'; return; }
  items.sort((a,b)=>(a.pos<0?1e9:a.pos)-(b.pos<0?1e9:b.pos) || a.i-b.i);
  list.innerHTML='<ol class="timeline">'+items.map(({e,i,pos})=>'<li class="note-card">'
    +'<div style="display:flex;justify-content:space-between;align-items:start;gap:8px">'
    +'<div><div class="tl-ch">'+(pos>=0?'<button type="button" onclick="loadChapter('+pos+')">'+esc(window.NBookIO.numberedChapters(chapters)[pos].heading)+'</button>':(e.ch?'Бүлэг устсан':'Бүлэггүй'))+'</div>'
    +'<div style="font-weight:600;font-size:14px;color:var(--ink)">'+esc(e.name||'')+'</div></div>'
    +'<button type="button" class="note-del" onclick="deleteNote('+i+')" aria-label="'+esc(e.name||'Үйл явдал')+' устгах">✕</button></div>'
    +(e.detail?'<div style="font-size:12px;color:var(--ink-60);line-height:1.5;white-space:pre-wrap;margin-top:4px">'+esc(e.detail)+'</div>':'')
    +'</li>').join('')+'</ol>';
}

