// NBook editor — publish modal (NBookPub).
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function imgIdsIn(text){ const out=new Set(); String(text||'').replace(/data-img-id=\\?["']([\w-]{1,64})/g,(m,id)=>{ out.add(id); return m; }); return out; }
async function openPublish(){
  if(window.NBOOK_DEMO){ toast('Туршилтын горимд нийтлэх боломжгүй. Бүртгүүлсний дараа ажиллана.'); return; }
  if(!window.NBookPub || !window.NBookUser || !window.NBookCurrentBookId){ toast('Нийтлэхийн өмнө номоо нэг удаа хадгална уу'); return; }
  saveCurrentChapter();
  const sel=document.getElementById('pubSample');
  const body=window.NBookIO.numberedChapters(chapters);
  sel.innerHTML=body.map((c,i)=>'<option value="'+i+'">'+esc(c.heading||'Нэргүй')+'</option>').join('');
  // Default sample: the first regular chapter with text, else any chapter with text.
  let firstBody=body.findIndex(c=>c.kind==='body' && c.words>0); if(firstBody<0) firstBody=body.findIndex(c=>c.words>0);
  sel.value=String(firstBody<0?0:firstBody);
  document.getElementById('pubDesc').value=bookSettings.description||'';
  document.getElementById('pubGenre').value=bookSettings.genre||'';
  document.getElementById('pubRights').checked=false;
  openM('m-publish');
  document.getElementById('pubStatus').textContent='Төлөв шалгаж байна…';
  try{
    const meta=await window.NBookStore.getBook(window.NBookUser.uid, window.NBookCurrentBookId);
    pubMeta = meta && meta.pubId ? await window.NBookPub.getPublic(meta.pubId) : null;
    if(meta && meta.pubId && !pubMeta) pubMeta={id:meta.pubId, gone:true};
  }catch(e){ pubMeta=null; }
  renderPubStatus();
}
function renderPubStatus(){
  const st=document.getElementById('pubStatus');
  const live=pubMeta && !pubMeta.gone;
  if(live){
    const vs=document.querySelector('input[name=pubVis][value="'+pubMeta.visibility+'"]'); if(vs) vs.checked=true;
    if(pubMeta.sampleChapter!=null) document.getElementById('pubSample').value=String(pubMeta.sampleChapter);
  }
  const labels={published:'Нийтлэгдсэн',pending:'Админ хянаж байна',withdrawn:'Буцаан татсан',removed:'Админ хассан'};
  const url=live ? location.origin+'/book?id='+encodeURIComponent(pubMeta.id) : '';
  st.innerHTML = !live ? 'Одоогийн төлөв: <strong>Хувийн</strong>. Зөвхөн та харна.'
    : 'Одоогийн төлөв: <strong>'+esc(labels[pubMeta.status]||pubMeta.status)+'</strong>, '+(pubMeta.visibility==='public'?'бүх хүнд':'холбоостой хүнд')
      +(pubMeta.moderationNote?'<br>Админы тэмдэглэл: '+esc(pubMeta.moderationNote):'')
      +'<br><a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(url)+'</a>';
  document.getElementById('pubWithdrawBtn').hidden=!(live && (pubMeta.status==='published'||pubMeta.status==='pending'));
  document.getElementById('pubSubmitBtn').textContent= live ? 'Нийтлэлийг шинэчлэх' : 'Нийтлэх';
  document.getElementById('pubSubmitBtn').disabled = !!(live && pubMeta.status==='removed');
}
async function buildPublishSource(){
  saveCurrentChapter();
  const list=[], images={};
  for(const ch of chapters){
    const html=safeHtml(ch.content)||'';
    for(const id of imgIdsIn(html)){ const d=await imageDataFor(id); if(d && d.length<=600000) images[id]=d; }
    list.push({ title:ch.title||'Бүлэг', content:html, kind:window.NBookIO.chapterKind(ch.title), words:ch.words||0 });
  }
  let cover={};
  try{ cover={bg:coverState.bg,bg2:coverState.bg2,icon:coverState.icon}; }catch(e){}
  return { bookId:window.NBookCurrentBookId, title:bookSettings.title, author:bookSettings.author,
    description:document.getElementById('pubDesc').value.trim(), genre:document.getElementById('pubGenre').value.trim(),
    visibility:(document.querySelector('input[name=pubVis]:checked')||{}).value||'unlisted',
    sampleChapter:+document.getElementById('pubSample').value||0, rightsConfirmed:document.getElementById('pubRights').checked,
    cover, chapters:list, images };
}
async function previewPublish(){
  const w=window.open('', '_blank');
  const src=await buildPublishSource();
  const sample=src.chapters[src.sampleChapter]||{content:''};
  const imgs={}; imgIdsIn(sample.content).forEach(id=>{ if(src.images[id]) imgs[id]=src.images[id]; });
  const book={ id:'preview', title:src.title, author:src.author, description:src.description, genre:src.genre, ownerUid:window.NBookUser.uid,
    toc:src.chapters.map(c=>({title:c.title,kind:c.kind,words:c.words})), sampleChapter:src.sampleChapter, chapterCount:src.chapters.length,
    words:src.chapters.reduce((s,c)=>s+c.words,0), coverBg:src.cover.bg, coverBg2:src.cover.bg2, status:'preview' };
  try{ localStorage.setItem('nbook_preview', JSON.stringify({book, sampleHtml:sample.content.slice(0,400000), images:imgs})); }
  catch(e){ try{ localStorage.setItem('nbook_preview', JSON.stringify({book, sampleHtml:sample.content.slice(0,100000), images:{}})); }catch(e2){} }
  if(w) w.location.href='book?preview=1'; else toast('Шинэ цонх нээгдсэнгүй. Popup хоригийг зөвшөөрнө үү.');
}
async function doPublish(){
  if(!document.getElementById('pubRights').checked){ toast('Нийтлэх эрхтэй гэдгээ баталгаажуулна уу'); document.getElementById('pubRights').focus(); return; }
  if(!navigator.onLine){ toast('Нийтлэхэд интернэт холболт хэрэгтэй'); return; }
  const btn=document.getElementById('pubSubmitBtn'); btn.disabled=true;
  try{
    await saveToLibrary();
    const src=await buildPublishSource();
    src.pubId = pubMeta && pubMeta.id ? pubMeta.id : undefined;
    let res;
    try{ res=await window.NBookPub.publishBook(window.NBookUser.uid, src); }
    catch(err){ if(err && err.code==='nbook/not-owner'){ src.pubId=undefined; res=await window.NBookPub.publishBook(window.NBookUser.uid, src); } else throw err; }
    await window.NBookStore.saveBookMeta(window.NBookUser.uid, window.NBookCurrentBookId, { pubId:res.pubId });
    bookSettings.description=src.description; bookSettings.genre=src.genre||bookSettings.genre;
    pubMeta=await window.NBookPub.getPublic(res.pubId);
    renderPubStatus();
    toast(res.status==='pending' ? 'Илгээгдлээ. Админ шалгасны дараа номын санд гарна.' : 'Нийтлэгдлээ. Холбоостой хүн уншиж болно.');
  }catch(err){
    console.error('NBook publish failed', err);
    toast(err && err.code==='nbook/removed' ? 'Энэ нийтлэлийг админ хассан тул шинэчлэх боломжгүй.' : err && err.code==='permission-denied' ? 'Нийтлэх систем одоогоор идэвхжээгүй байна (сервер талын тохиргоо хүлээгдэж байна).' : 'Нийтлэхэд алдаа гарлаа. Дахин оролдоно уу.');
  }finally{ btn.disabled = !!(pubMeta && pubMeta.status==='removed'); }
}
async function withdrawPublish(){
  if(!pubMeta || !confirm('Нийтлэлийг буцаан татах уу? Уншигчид дахин нээж чадахгүй. Таны ном хэвээр үлдэнэ.')) return;
  try{ await window.NBookPub.withdraw(pubMeta.id); pubMeta=await window.NBookPub.getPublic(pubMeta.id); renderPubStatus(); toast('Буцаан татлаа'); }
  catch(err){ toast('Буцаан татахад алдаа гарлаа'); }
}

