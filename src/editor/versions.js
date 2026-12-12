// NBook editor — version history, backup/restore.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ── 4. VERSION HISTORY / SNAPSHOTS ──
function readSnapshots(key){ try{ return JSON.parse(localStorage.getItem(key)||'[]'); }catch(e){ return []; } }
// Adds a version; if the device storage is full, drops the oldest versions until it fits.
function pushSnapshot(entry){
  const list = readSnapshots(snapKey());
  list.unshift(entry);
  while(list.length > 20) list.pop();
  while(list.length){
    try{ localStorage.setItem(snapKey(), JSON.stringify(list)); return true; }
    catch(e){ if(list.length===1) break; list.pop(); }
  }
  return false;
}
function snapshotSignature(){ return chapters.map(c=>c.id+':'+(c.title||'')+':'+(c.content||'').length+':'+(c.words||0)).join('|'); }
function saveSnapshot(opts){
  opts = opts || {};
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  const ok = pushSnapshot({
    timestamp: new Date().toISOString(),
    title: bookSettings?.title || 'Ном',
    label: opts.label || (opts.auto ? 'Автомат хувилбар' : ''),
    chapters: chapters.map(c=>({ id:c.id, title:c.title||'', content:c.content||'', words:c.words||0 })),
    totalWords: chapters.reduce((s,c)=>s+(c.words||0), 0)
  });
  lastSnapSignature = snapshotSignature();
  // Manual, pre-restore and conflict versions also go to the cloud so they survive a device
  // change. Automatic 5-minute snapshots stay on this device only.
  const cloud = !opts.auto && canUseCloudVersions();
  if(cloud){
    const p = saveCloudVersion(opts.label || 'Гараар хадгалсан', opts.kind || 'manual');
    if(!opts.silent) p.then(()=>toast('Хувилбар хадгалагдлаа (бүртгэлд болон энэ төхөөрөмжид)'))
                      .catch(()=>toast(ok ? 'Хувилбар энэ төхөөрөмжид хадгалагдлаа. Бүртгэлд хадгалж чадсангүй.' : 'Хувилбар хадгалж чадсангүй'));
  } else if(!opts.silent && !opts.auto){
    toast(ok ? 'Хувилбар энэ төхөөрөмжид хадгалагдлаа' : 'Төхөөрөмжийн санах ой дүүрсэн. Нөөц файл татаж авна уу.');
  }
  renderSnapshots();
  return ok;
}

function canUseCloudVersions(){
  return !window.NBOOK_DEMO && !!(window.NBookUser && window.NBookCurrentBookId && window.NBookStore && window.NBookStore.saveVersion) && navigator.onLine;
}
function saveCloudVersion(label, kind){
  return window.NBookStore.saveVersion(window.NBookUser.uid, window.NBookCurrentBookId, {
    label, kind,
    title: bookSettings?.title || 'Ном',
    chapters: chapters.map(c=>({ id:c.id, title:c.title||'', content:c.content||'', words:c.words||0 })),
    bookSettings: bookSettings,
    totalWords: chapters.reduce((s,c)=>s+(c.words||0), 0)
  }).then(id=>{ cloudVersionsCache = null; if(document.getElementById('m-history')?.classList.contains('open')) renderCloudVersions(); return id; });
}
async function loadCloudVersions(force){
  if(!canUseCloudVersions()) return null;
  if(cloudVersionsCache && !force) return cloudVersionsCache;
  cloudVersionsCache = await window.NBookStore.listVersions(window.NBookUser.uid, window.NBookCurrentBookId, 50);
  return cloudVersionsCache;
}
function fmtVersionDate(ts){
  const d = new Date(ts);
  return d.toLocaleDateString('mn-MN') + ' ' + d.toLocaleTimeString('mn-MN', {hour:'2-digit',minute:'2-digit'});
}
async function renderCloudVersions(){
  const box = document.getElementById('cloud-snap-list');
  if(!box) return;
  if(window.NBOOK_DEMO){ box.innerHTML = '<div class="ed-empty"><span>Туршилтын горимд хувилбар зөвхөн энэ хөтчид хадгалагдана.</span></div>'; return; }
  if(!navigator.onLine){ box.innerHTML = '<div class="ed-empty"><strong>Офлайн байна</strong><span>Бүртгэлийн хувилбаруудыг харахад интернэт хэрэгтэй.</span></div>'; return; }
  box.innerHTML = '<div class="ed-empty" role="status"><span>Ачааллаж байна…</span></div>';
  try{
    const list = await loadCloudVersions(true);
    if(!list || !list.length){ box.innerHTML = '<div class="ed-empty"><strong>Бүртгэлд хувилбар алга</strong><span>«Одоо хувилбар хадгалах» дарвал энд гарч ирнэ.</span></div>'; return; }
    box.innerHTML = list.map(v=>'<div class="snap-item">'
      +'<div style="flex:1;min-width:0">'
      +'<div style="font-weight:600;font-size:13px;color:var(--ink)">'+esc(v.title||'Ном')+(v.label?' <span style="font-weight:400;color:var(--ink-60)">— '+esc(v.label)+'</span>':'')+'</div>'
      +'<div style="font-size:12px;color:var(--ink-60);margin-top:2px">'+fmtVersionDate(v.clientTs)+', '+(v.totalWords||0)+' үг, '+(v.chapterCount||0)+' бүлэг</div>'
      +'</div>'
      +'<div style="display:flex;gap:6px">'
      +'<button type="button" class="snap-btn snap-btn-primary" onclick="restoreCloudVersion(\''+esc(v.id)+'\')">Сэргээх</button>'
      +'<button type="button" class="snap-btn" onclick="deleteCloudVersion(\''+esc(v.id)+'\')" aria-label="Хувилбар устгах">✕</button>'
      +'</div></div>').join('');
  }catch(err){
    console.error('NBook: listing versions failed —', err);
    box.innerHTML = '<div class="ed-empty"><strong>Ачаалж чадсангүй</strong><span>Дахин оролдохын тулд цонхоо хаагаад нээнэ үү.</span></div>';
  }
}
async function restoreCloudVersion(vid){
  if(!canUseCloudVersions()){ toast('Хувилбар сэргээхэд интернэт холболт хэрэгтэй'); return; }
  let v;
  try{ v = await window.NBookStore.getVersion(window.NBookUser.uid, window.NBookCurrentBookId, vid); }
  catch(err){ console.error(err); toast('Хувилбарыг уншиж чадсангүй'); return; }
  if(!v || !Array.isArray(v.chapters) || !v.chapters.length){ toast('Энэ хувилбар хоосон байна'); return; }
  if(!confirm('"'+(v.title||'Ном')+'" ('+fmtVersionDate(v.clientTs)+') хувилбарыг сэргээх үү?\nОдоогийн байдал эхлээд шинэ хувилбар болж хадгалагдана.')) return;
  saveSnapshot({ silent:true, label:'Сэргээхийн өмнөх байдал', kind:'pre-restore' });
  chapters = v.chapters.map(c=>({ id: (typeof c.id==='string' && /^[\w-]{1,128}$/.test(c.id)) ? c.id : uid(), title:String(c.title||''), content:String(c.content||''), words:Number(c.words)||0 }));
  currentChapter = 0;
  renderChapters();
  loadChapter(0, true);
  closeM('m-history');
  try{ await persistAllChapters(); toast('Хувилбар сэргээгдэж, хадгалагдлаа'); }
  catch(err){ markSaveError(err); }
}
async function deleteCloudVersion(vid){
  if(!confirm('Энэ хувилбарыг бүртгэлээс устгах уу? Номын одоогийн текст өөрчлөгдөхгүй.')) return;
  try{ await window.NBookStore.deleteVersion(window.NBookUser.uid, window.NBookCurrentBookId, vid); toast('Хувилбар устлаа'); renderCloudVersions(); }
  catch(err){ console.error(err); toast('Устгаж чадсангүй'); }
}

function openHistory(){
  renderSnapshots();
  renderCloudVersions();
  openM('m-history');
}

function renderSnapshots(){
  const list = document.getElementById('snap-list');
  if(!list) return;
  const mine = readSnapshots(snapKey());
  const legacy = readSnapshots(legacySnapKey());
  if(mine.length === 0 && legacy.length === 0){
    list.innerHTML = '<div class="ed-empty"><strong>Энэ төхөөрөмжид хувилбар алга</strong><span>Автомат хувилбар 5 минут тутамд энд үүснэ.</span></div>';
    return;
  }
  const row = (s, i, kind)=>{
    const d = new Date(s.timestamp);
    const dateStr = d.toLocaleDateString('mn-MN') + ' ' + d.toLocaleTimeString('mn-MN', {hour:'2-digit',minute:'2-digit'});
    return '<div class="snap-item">'
      +'<div style="flex:1">'
      +'<div style="font-weight:600;font-size:13px;color:var(--ink)">'+esc(s.title)+(s.label?' <span style="font-weight:400;color:var(--ink-40)">· '+esc(s.label)+'</span>':'')+'</div>'
      +'<div style="font-size:11px;color:var(--ink-40);margin-top:2px">'+dateStr+' · '+(s.totalWords||0)+' үг · '+((s.chapters||[]).length)+' бүлэг</div>'
      +'</div>'
      +'<div style="display:flex;gap:6px">'
      +'<button type="button" class="snap-btn snap-btn-primary" onclick="restoreSnapshot('+i+',\''+kind+'\')">Сэргээх</button>'
      +'<button type="button" class="snap-btn" onclick="deleteSnapshot('+i+',\''+kind+'\')" aria-label="Хувилбар устгах">✕</button>'
      +'</div>'
      +'</div>';
  };
  list.innerHTML = mine.map((s,i)=>row(s,i,'book')).join('')
    + (legacy.length ? '<div style="padding:12px 4px 6px;font-size:11px;color:var(--ink-40)">Хуучин хувилбарууд (аль номынх болох нь тэмдэглэгдээгүй — сэргээхдээ анхаарна уу)</div>' + legacy.map((s,i)=>row(s,i,'legacy')).join('') : '');
}

async function restoreSnapshot(i, kind){
  const key = kind==='legacy' ? legacySnapKey() : snapKey();
  const s = readSnapshots(key)[i];
  if(!s || !Array.isArray(s.chapters) || !s.chapters.length) return;
  if(!navigator.onLine){ toast('Хувилбар сэргээхэд интернет холболт хэрэгтэй'); return; }
  const warn = kind==='legacy' ? '\n\nАнхаар: энэ хуучин хувилбар өөр номынх байж магадгүй.' : '';
  if(!confirm('"'+(s.title||'Ном')+'" ('+new Date(s.timestamp).toLocaleString('mn-MN')+') хувилбарыг сэргээх үү?\nОдоогийн байдал эхлээд шинэ хувилбар болж хадгалагдана.'+warn)) return;
  saveSnapshot({ silent:true, label:'Сэргээхийн өмнөх байдал', kind:'pre-restore' });
  chapters = s.chapters.map(c=>({ id: (typeof c.id==='string' && /^[\w-]{1,128}$/.test(c.id)) ? c.id : uid(), title:String(c.title||''), content:String(c.content||''), words:Number(c.words)||0 }));
  currentChapter = 0;
  renderChapters();
  loadChapter(0, true);
  closeM('m-history');
  try{ await persistAllChapters(); toast('✓ Хувилбар сэргээгдэж, хадгалагдлаа'); }
  catch(err){ markSaveError(err); }
}

function deleteSnapshot(i, kind){
  if(!confirm('Энэ хувилбарыг устгах уу?')) return;
  const key = kind==='legacy' ? legacySnapKey() : snapKey();
  const snapshots = readSnapshots(key);
  snapshots.splice(i,1);
  localStorage.setItem(key, JSON.stringify(snapshots));
  renderSnapshots();
}

// ── 5. BACKUP / EXPORT JSON ──
async function backupBook(){
  if(typeof saveCurrentChapter==='function') saveCurrentChapter();
  // Pictures stored in Firestore are referenced by id only; copy their data into the backup.
  const images = {};
  for(const c of chapters) for(const id of imgIdsIn(c.content)){ const d=await imageDataFor(id); if(d) images[id]=d; }
  const data = {
    images: images,
    version: '1.0',
    exportedAt: new Date().toISOString(),
    bookSettings: bookSettings,
    chapters: chapters,
    notes: notes
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (bookSettings?.title || 'NBook') + '-nooc-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  toast('Нөөц файл татагдлаа');
}

function restoreBackup(){
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e)=>{
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = (ev)=>{
      try{
        const data = JSON.parse(ev.target.result);
        if(!data || !Array.isArray(data.chapters) || !data.chapters.length){ toast('Энэ файл NBook-ийн нөөц файл биш байна'); return; }
        if(!navigator.onLine){ toast('Нөөцөөс сэргээхэд интернэт холболт хэрэгтэй'); return; }
        if(!confirm('"'+String(data.bookSettings?.title||'Ном')+'" нөөцөөр одоогийн номыг солих уу?\nОдоогийн байдал эхлээд хувилбар болж хадгалагдана.')) return;
        saveSnapshot({ silent:true, label:'Нөөцөөс сэргээхийн өмнөх байдал', kind:'pre-restore' });
        chapters = data.chapters.filter(c=>c && typeof c==='object').map(c=>({
          id: (typeof c.id==='string' && /^[\w-]{1,128}$/.test(c.id)) ? c.id : uid(),
          title: String(c.title||'Бүлэг').slice(0,300), content: String(c.content||''), words: Number(c.words)||0 }));
        const bs = data.bookSettings || {};
        bookSettings = { title:String(bs.title||bookSettings.title||'Миний ном').slice(0,300), author:String(bs.author||bookSettings.author||''),
          genre:String(bs.genre||bookSettings.genre||''), goal:Number(bs.goal)||bookSettings.goal||500, description:String(bs.description||'') };
        if(data.notes && typeof data.notes==='object') { notes = data.notes; saveNotes(); }
        if(data.images && typeof data.images==='object' && window.NBookStore.saveImage){
          for(const [id,d] of Object.entries(data.images)){
            if(!/^[\w-]{1,64}$/.test(id) || typeof d!=='string' || !/^data:image\/(webp|jpeg|png);base64,/.test(d) || d.length>600000) continue;
            imgDataCache.set(id, d);
            window.NBookStore.saveImage(window.NBookUser.uid, window.NBookCurrentBookId, id, d).catch(()=>{});
          }
        }
        currentChapter = 0;
        renderChapters();
        loadChapter(0, true);
        persistAllChapters().then(()=>toast('Нөөцөөс сэргээж, хадгаллаа')).catch(markSaveError);
      }catch(err){
        toast('Файлыг уншихад алдаа гарлаа');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

