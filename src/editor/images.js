// NBook editor — image insert, storage, Firestore fallback, cleanup.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

async function compressImageToDataUrl(file){
  const bmp=await createImageBitmap(file);
  let scale=Math.min(1, 1400/Math.max(bmp.width,bmp.height)), q=0.8;
  const c=document.createElement('canvas');
  for(let i=0;i<7;i++){
    c.width=Math.max(1,Math.round(bmp.width*scale)); c.height=Math.max(1,Math.round(bmp.height*scale));
    const ctx=c.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(bmp,0,0,c.width,c.height);
    let url=c.toDataURL('image/webp', q);
    if(!url.startsWith('data:image/webp')) url=c.toDataURL('image/jpeg', q);
    if(url.length<=IMG_MAX_CHARS) return url;
    scale*=0.8; q=Math.max(0.5,q-0.08);
  }
  throw new Error('nbook/image-too-big');
}
async function storeImageFile(file){
  const uidv=window.NBookUser.uid, bookId=window.NBookCurrentBookId;
  if(sessionStorage.getItem('nbook_img_backend')!=='firestore' && window.NBookStorage){
    try{ return await window.NBookStorage.uploadImage(uidv, bookId, file); }
    catch(err){ if(!storageMissing(err)) throw err; sessionStorage.setItem('nbook_img_backend','firestore'); }
  }
  if(window.NBookStore.countImages && await window.NBookStore.countImages(uidv, bookId) >= IMG_MAX_PER_BOOK) throw new Error('nbook/image-limit');
  const dataUrl=await compressImageToDataUrl(file);
  const imgId='i'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  await window.NBookStore.saveImage(uidv, bookId, imgId, dataUrl);
  imgDataCache.set(imgId, dataUrl);
  return {url:dataUrl, imgId};
}
async function imageDataFor(id){
  if(imgDataCache.has(id)) return imgDataCache.get(id);
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore || !window.NBookStore.getImage) return null;
  try{
    const d=await window.NBookStore.getImage(window.NBookUser.uid, window.NBookCurrentBookId, id);
    if(d) imgDataCache.set(id, d);
    return d;
  }catch(e){ return null; }
}
function hydrateStoredImages(root){
  if(!root) return;
  const figs=Array.from(root.querySelectorAll('figure[data-img-id]'));
  if(!figs.length) return;
  Promise.all(figs.map(async fig=>{
    const img=fig.querySelector('img'); if(!img) return;
    const d=await imageDataFor(fig.getAttribute('data-img-id'));
    if(d && img.getAttribute('src')!==d) img.setAttribute('src', d);
  })).then(()=>{ if(root.id==='editor'){ quickReflowFrom(0); scheduleFullReflow(); } });
}
async function resolveStoredImages(html){
  if(!/data-img-id/.test(html)) return html;
  const tmp=document.createElement('div'); tmp.innerHTML=html;
  for(const fig of Array.from(tmp.querySelectorAll('figure[data-img-id]'))){
    const img=fig.querySelector('img'); const d=await imageDataFor(fig.getAttribute('data-img-id'));
    if(img && d) img.setAttribute('src', d); else fig.remove();
  }
  return tmp.innerHTML;
}

// ══ IMAGES: unused-image cleanup ══
// An image is kept if any chapter, cloud version, local snapshot or unsynced draft refers to it,
// or if it is younger than 7 days (undo history / other open tabs). Manual action only.
async function cleanupImages(){
  if(window.NBOOK_DEMO || !window.NBookUser || !window.NBookCurrentBookId){ toast('Энэ үйлдэл нэвтэрсэн үед ажиллана'); return; }
  if(!navigator.onLine){ toast('Интернэт холболт хэрэгтэй'); return; }
  saveCurrentChapter();
  const uidv=window.NBookUser.uid, bookId=window.NBookCurrentBookId;
  toast('Ашиглагдаж буй зургуудыг шалгаж байна…');
  try{
    const used=new Set();
    chapters.forEach(c=>imgIdsIn(c.content).forEach(id=>used.add(id)));
    for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(/^nbook_(snapshots|draft)/.test(k)) imgIdsIn(localStorage.getItem(k)).forEach(id=>used.add(id)); }
    const versions=await window.NBookStore.listVersions(uidv, bookId, 200);
    for(const v of versions){ try{ const full=await window.NBookStore.getVersion(uidv, bookId, v.id); imgIdsIn(JSON.stringify(full.chapters||[])).forEach(id=>used.add(id)); }catch(e){ toast('Хувилбар уншиж чадсангүй. Цэвэрлэгээг зогсоолоо.'); return; } }
    const all=await window.NBookStore.listImages(uidv, bookId);
    const weekAgo=Date.now()-7*864e5;
    const orphans=all.filter(im=>!used.has(im.id) && im.createdAt && im.createdAt<weekAgo);
    if(!orphans.length){ toast('Ашиглагдаагүй зураг олдсонгүй ('+all.length+' зураг ашиглагдаж байна)'); return; }
    const kb=Math.round(orphans.reduce((s,im)=>s+(im.data||'').length,0)/1024);
    if(!confirm(orphans.length+' зураг ('+kb+' KB) аль ч бүлэг, хувилбарт ашиглагдаагүй байна. Устгах уу?')) return;
    for(const im of orphans){ await window.NBookStore.deleteImageDoc(uidv, bookId, im.id); imgDataCache.delete(im.id); }
    toast(orphans.length+' ашиглагдаагүй зураг устгагдлаа');
  }catch(err){ console.error('NBook image cleanup failed', err); toast('Цэвэрлэхэд алдаа гарлаа'); }
}

function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
}

async function handleImageFileSelect(files){
  if(!files || !files.length) return;
  if(pendingReplaceFig){
    const fig=pendingReplaceFig; pendingReplaceFig=null;
    await replaceImageInFigure(fig, files[0]);
    return;
  }
  for(const file of Array.from(files)) await insertImageFile(file);
}
function buildImageFigureHtml(url, path, imgId){
  const ref = imgId ? 'data-img-id="'+String(imgId).replace(/[^\w-]/g,'')+'"' : 'data-storage-path="'+String(path).replace(/"/g,'&quot;')+'"';
  return '<figure class="ed-img-block align-center" contenteditable="false" '+ref+'>'
    +imageToolbarHtml()
    +'<img src="'+url+'" alt="">'
    +'<div class="ed-img-resize-handle"></div>'
    +'<figcaption contenteditable="true"></figcaption>'
    +'</figure>';
}
function imageToolbarHtml(){
  return '<div class="ed-img-toolbar">'
    +'<button onclick="setImgAlign(this,\'left\')" title="Зүүн">⬅</button>'
    +'<button onclick="setImgAlign(this,\'center\')" title="Төв">↔</button>'
    +'<button onclick="setImgAlign(this,\'right\')" title="Баруун">➡</button>'
    +'<button onclick="replaceImgBlock(this)" title="Солих">⭯</button>'
    +'<button onclick="deleteImgBlock(this)" title="Устгах">🗑</button>'
    +'</div>';
}
function rehydrateImageChrome(){
  document.querySelectorAll('#editor .ed-img-block').forEach(fig=>{
    if(!fig.querySelector('.ed-img-toolbar')){
      const tmp=document.createElement('div'); tmp.innerHTML=imageToolbarHtml();
      fig.insertBefore(tmp.firstElementChild, fig.firstChild);
    }
    if(!fig.querySelector('.ed-img-resize-handle')){
      const handle=document.createElement('div'); handle.className='ed-img-resize-handle';
      fig.appendChild(handle);
    }
    if(!fig.querySelector('figcaption')){
      const cap=document.createElement('figcaption'); cap.setAttribute('contenteditable','true');
      fig.appendChild(cap);
    }
  });
}
// The Storage bucket answers 404 when it was never created for the project (Firebase Storage
// is not enabled) — say that plainly instead of a generic upload error.
function storageMissing(err){
  const t=String(err&&err.message)+' '+String(err&&err.customData&&err.customData.serverResponse);
  return (err&&err.status_===404) || /"code":\s*404|Not Found/i.test(t);
}
async function insertImageFile(file){
  if(!file.type || !file.type.startsWith('image/')){ toast('⚠ Зөвхөн зураг оруулна уу'); return; }
  if(file.size>MAX_IMAGE_MB*1024*1024){ toast('⚠ Зураг '+MAX_IMAGE_MB+'MB-ээс бага байх ёстой'); return; }
  if(window.NBOOK_DEMO){ toast('Туршилтын горимд зураг оруулах боломжгүй. Бүртгүүлсний дараа ажиллана.'); return; }
  if(!window.NBookStorage || !window.NBookUser || !window.NBookCurrentBookId){
    toast('⚠ Зураг оруулахын тулд эхлээд номоо нэг удаа хадгална уу');
    return;
  }
  const ed=document.getElementById('editor');
  ed.focus();
  const placeholderId='imgph-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
  document.execCommand('insertHTML', false, '<div class="ed-img-uploading" id="'+placeholderId+'" contenteditable="false">⏳ Зураг ачааллаж байна...</div>');
  try{
    const {url, path, imgId} = await storeImageFile(file);
    const ph=document.getElementById(placeholderId);
    if(ph){
      const tmp=document.createElement('div'); tmp.innerHTML=buildImageFigureHtml(url, path, imgId);
      ph.replaceWith(tmp.firstElementChild);
    }
    updateStats(); markUnsaved(); scheduleSave();
    quickReflowFrom(getActivePageIndex()); scheduleFullReflow();
    toast('Зураг нэмэгдлээ ✓');
  }catch(err){
    console.error('NBook: image upload failed —', err);
    const ph=document.getElementById(placeholderId);
    if(ph) ph.remove();
    toast(err && err.message==='nbook/image-too-big' ? 'Зураг хэт том байна. Жижиг зураг сонгоно уу.' : err && err.message==='nbook/image-limit' ? 'Нэг номд '+IMG_MAX_PER_BOOK+' хүртэл зураг хадгална. "Ашиглагдаагүй зураг цэвэрлэх"-ээр зай гаргана уу.' : '⚠ Зураг байршуулахад алдаа гарлаа. Дахин оролдоно уу.');
  }
}
async function replaceImageInFigure(fig, file){
  if(!file || !file.type || !file.type.startsWith('image/')){ toast('⚠ Зөвхөн зураг оруулна уу'); return; }
  if(!window.NBookStorage || !window.NBookUser || !window.NBookCurrentBookId) return;
  const oldPath=fig.getAttribute('data-storage-path');
  const img=fig.querySelector('img');
  img.style.opacity='.4';
  try{
    const {url, path, imgId} = await storeImageFile(file);
    img.src=url;
    img.style.opacity='';
    if(imgId){ fig.removeAttribute('data-storage-path'); fig.setAttribute('data-img-id', imgId); }
    else { fig.removeAttribute('data-img-id'); fig.setAttribute('data-storage-path', path); }
    if(oldPath) window.NBookStorage.deleteImage(oldPath);
    markUnsaved(); scheduleSave(); scheduleFullReflow();
    toast('Зураг солигдлоо ✓');
  }catch(err){
    img.style.opacity='';
    toast('⚠ Зураг солиход алдаа гарлаа');
  }
}
function setImgAlign(btn, align){
  const fig=btn.closest('.ed-img-block');
  fig.classList.remove('align-left','align-center','align-right');
  fig.classList.add('align-'+align);
  markUnsaved(); scheduleSave(); scheduleFullReflow();
}
function replaceImgBlock(btn){
  pendingReplaceFig=btn.closest('.ed-img-block');
  document.getElementById('imgFileInput').click();
}
function deleteImgBlock(btn){
  const fig=btn.closest('.ed-img-block');
  const path=fig.getAttribute('data-storage-path');
  fig.remove();
  if(path && window.NBookStorage) window.NBookStorage.deleteImage(path);
  updateStats(); markUnsaved(); scheduleSave();
  quickReflowFrom(0); scheduleFullReflow();
  toast('Зураг устгагдлаа');
}
