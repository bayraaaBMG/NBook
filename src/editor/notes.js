// NBook editor — story notes with cloud + offline sync.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ STORY NOTES: cloud + offline sync ══
// localStorage is the working copy (works offline); the cloud doc users/{uid}/private/notes is
// synced 1.5 s after a change and when the connection returns. If both sides changed since the
// last sync, items are merged (union) so nothing typed on either device is lost.
function notesMetaKey(){ return 'nbook_notes_meta_'+window.NBookUser.uid; }
function readNotesMeta(){ try{ return JSON.parse(localStorage.getItem(notesMetaKey())||'{}'); }catch(e){ return {}; } }
function parseNotesJson(s){ try{ const o=JSON.parse(s); return o && typeof o==='object' ? o : null; }catch(e){ return null; } }
function mergeNotes(a, b){
  const out={};
  new Set([...Object.keys(a||{}), ...Object.keys(b||{})]).forEach(k=>{
    const seen=new Set(); out[k]=[];
    [...((a&&a[k])||[]), ...((b&&b[k])||[])].forEach(it=>{ const key=JSON.stringify(it); if(!seen.has(key)){ seen.add(key); out[k].push(it); } });
  });
  return out;
}
function scheduleNotesSync(){ clearTimeout(notesSyncT); notesSyncT=setTimeout(syncNotes, 1500); }
async function syncNotes(){
  if(window.NBOOK_DEMO || !window.NBookUser || !window.NBookStore || !window.NBookStore.getNotesDoc || !navigator.onLine) return;
  const uidv=window.NBookUser.uid, meta=readNotesMeta();
  try{
    const cloud=await window.NBookStore.getNotesDoc(uidv);
    const cloudChanged = cloud && cloud.updatedAt !== meta.syncedAt;
    if(cloudChanged){
      const remote=parseNotesJson(cloud.json)||{};
      notes = meta.dirty ? mergeNotes(remote, notes) : Object.assign({characters:[],places:[],notes:[]}, remote);
      localStorage.setItem('nbook_notes_'+uidv, JSON.stringify(notes));
      renderNotes();
      if(!meta.dirty){ localStorage.setItem(notesMetaKey(), JSON.stringify({syncedAt:cloud.updatedAt, dirty:false})); return; }
    }
    if(meta.dirty || !cloud){
      const ts=Date.now();
      await window.NBookStore.saveNotesDoc(uidv, JSON.stringify(notes), ts);
      localStorage.setItem(notesMetaKey(), JSON.stringify({syncedAt:ts, dirty:false}));
    }
  }catch(e){ /* stays dirty; retried on the next change or when back online */ }
}
function saveNotes(){
  if(!window.NBookUser) return;
  localStorage.setItem('nbook_notes_'+window.NBookUser.uid, JSON.stringify(notes));
  const m=readNotesMeta(); m.dirty=true; localStorage.setItem(notesMetaKey(), JSON.stringify(m));
  scheduleNotesSync();
}

function setNoteTab(tab){
  activeNoteTab = tab;
  document.querySelectorAll('.note-tab').forEach(t=>t.classList.remove('active'));
  document.querySelector('.note-tab[data-tab="'+tab+'"]')?.classList.add('active');
  renderNotes();
}

function renderNotes(){
  const lists = ['notes-list','panelNotesList'].map(id=>document.getElementById(id)).filter(Boolean);
  lists.forEach(renderNotesInto);
}
function renderNotesInto(list){
  if(activeNoteTab==='events') return renderEventsInto(list);
  const items = notes[activeNoteTab] || [];
  if(items.length === 0){
    const what = activeNoteTab==='characters' ? 'Дүр' : activeNoteTab==='places' ? 'Газар' : 'Тэмдэглэл';
    list.innerHTML = '<div class="ed-empty"><strong>'+what+' алга</strong><span>Доорх товчоор нэмээрэй. Бичих явцад хурдан харах боломжтой.</span></div>';
    return;
  }
  list.innerHTML = items.map((n,i)=>(
    '<div class="note-card">'
    +'<div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:6px">'
    +'<div style="font-weight:600;font-size:14px;color:var(--ink)">'+esc(n.name||'Нэргүй')+'</div>'
    +'<button type="button" class="note-del" onclick="deleteNote('+i+')" aria-label="'+esc(n.name||'Тэмдэглэл')+' устгах">✕</button>'
    +'</div>'
    +(n.detail ? '<div style="font-size:12px;color:var(--ink-60);line-height:1.5;white-space:pre-wrap">'+esc(n.detail)+'</div>' : '')
    +(activeNoteTab!=='notes' ? mentionsHtml(n.name) : '')
    +'</div>'
  )).join('');
}

function addNote(){
  if(isNarrow() || document.body.classList.contains('ed-panel-hidden')) openSidePanel('notes');
  else setPanelTab('notes');
  const f=document.getElementById('noteForm');
  const lbl=document.getElementById('noteNameLbl');
  if(lbl) lbl.textContent = activeNoteTab==='characters'?'Дүрийн нэр':activeNoteTab==='places'?'Газрын нэр':activeNoteTab==='events'?'Юу болох вэ':'Гарчиг';
  const cw=document.getElementById('noteChapterWrap');
  if(cw){ cw.hidden = activeNoteTab!=='events'; if(activeNoteTab==='events') fillChapterSelect(document.getElementById('noteChapter')); }
  f.hidden=false;
  document.getElementById('noteAddBtn').hidden=true;
  document.getElementById('noteName').focus();
}
function closeNoteForm(){
  const f=document.getElementById('noteForm');
  f.reset(); f.hidden=true;
  const b=document.getElementById('noteAddBtn'); b.hidden=false; b.focus();
}
function submitNoteForm(e){
  e.preventDefault();
  const name=document.getElementById('noteName').value.trim();
  if(!name){ document.getElementById('noteName').focus(); return; }
  const detail=document.getElementById('noteDetail').value.trim();
  const item={name, detail};
  if(activeNoteTab==='events') item.ch=document.getElementById('noteChapter').value||'';
  (notes[activeNoteTab] = notes[activeNoteTab] || []).push(item);
  saveNotes();
  renderNotes();
  closeNoteForm();
  toast('Тэмдэглэл нэмэгдлээ');
}

function deleteNote(i){
  if(!confirm('Устгах уу?')) return;
  notes[activeNoteTab].splice(i,1);
  saveNotes();
  renderNotes();
}

