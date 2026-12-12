// NBook editor — page settings modal and editor events.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ── PAGE SETTINGS MODAL ──
function openPageSettingsModal(){
  document.getElementById('ps-size').value=pageSetup.size;
  document.getElementById('ps-custom-w').value=pageSetup.customW;
  document.getElementById('ps-custom-h').value=pageSetup.customH;
  document.getElementById('ps-custom-wrap').style.display=pageSetup.size==='custom'?'block':'none';
  document.getElementById('ps-orientation').value=pageSetup.orientation;
  document.getElementById('ps-mt').value=pageSetup.marginTop;
  document.getElementById('ps-mb').value=pageSetup.marginBottom;
  document.getElementById('ps-ml').value=pageSetup.marginLeft;
  document.getElementById('ps-mr').value=pageSetup.marginRight;
  document.getElementById('ps-lineheight').value=String(pageSetup.lineHeight);
  document.getElementById('ps-paragap').value=pageSetup.paraGap;
  document.getElementById('ps-header').checked=!!pageSetup.showHeader;
  document.getElementById('ps-footer').checked=!!pageSetup.showFooter;
  document.getElementById('ps-numbering').value=pageSetup.numbering;
  openM('m-page-settings');
}
function onPageSizeChange(){
  document.getElementById('ps-custom-wrap').style.display=document.getElementById('ps-size').value==='custom'?'block':'none';
}
function savePageSettings(){
  pageSetup.size=document.getElementById('ps-size').value;
  pageSetup.customW=parseFloat(document.getElementById('ps-custom-w').value)||210;
  pageSetup.customH=parseFloat(document.getElementById('ps-custom-h').value)||297;
  pageSetup.orientation=document.getElementById('ps-orientation').value;
  pageSetup.marginTop=parseFloat(document.getElementById('ps-mt').value)||0;
  pageSetup.marginBottom=parseFloat(document.getElementById('ps-mb').value)||0;
  pageSetup.marginLeft=parseFloat(document.getElementById('ps-ml').value)||0;
  pageSetup.marginRight=parseFloat(document.getElementById('ps-mr').value)||0;
  pageSetup.lineHeight=parseFloat(document.getElementById('ps-lineheight').value)||1.95;
  pageSetup.paraGap=document.getElementById('ps-paragap').value;
  pageSetup.showHeader=document.getElementById('ps-header').checked;
  pageSetup.showFooter=document.getElementById('ps-footer').checked;
  pageSetup.numbering=document.getElementById('ps-numbering').value;
  closeM('m-page-settings');
  saveCurrentChapter();
  loadContentIntoPages(chapters[currentChapter].content);
  updateStats(); renderChapters();
  cloudSavePageSetup();
  toast('Хуудасны тохиргоо хадгалагдлаа ✓');
}
async function cloudSavePageSetup(){
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore) return;
  try{ await window.NBookStore.saveBookMeta(window.NBookUser.uid, window.NBookCurrentBookId, { pageSetup: Object.assign({}, pageSetup) }); }
  catch(err){ markSaveError(err); }
}
function updateChapterTitle(val){
  chapters[currentChapter].title=val;
  markUnsaved();
}

function markUnsaved(){
  document.getElementById('savedDot').style.background='#f59e0b';
  document.getElementById('savedTxt').textContent='Хадгалагдаагүй...';
}
function markSaving(){
  const dot=document.getElementById('savedDot');
  const txt=document.getElementById('savedTxt');
  if(dot) dot.style.background='#3b82f6';
  if(txt) txt.textContent='Хадгалж байна...';
}
function markSaveError(err){
  const dot=document.getElementById('savedDot');
  const txt=document.getElementById('savedTxt');
  const msg=(window.NBookAuth&&window.NBookAuth.mapError)?window.NBookAuth.mapError(err&&err.code, err):'Хадгалах үед алдаа гарлаа';
  if(dot) dot.style.background='#ef4444';
  if(txt) txt.textContent='Хадгалах үед алдаа гарлаа';
  toast('⚠ '+msg);
  console.error('NBook save error:', err);
}
function markSaved(){
  lastSavedTime = new Date();
  const h = lastSavedTime.getHours().toString().padStart(2,'0');
  const m = lastSavedTime.getMinutes().toString().padStart(2,'0');
  document.getElementById('savedDot').style.background='#22c55e';
  document.getElementById('savedTxt').textContent=`Хадгалагдлаа ${h}:${m}`;
  const sb = document.getElementById('sb-autosave');
  if(sb) sb.textContent = `● Автоматаар хадгалагдлаа ✓ ${h}:${m}`;
}
function scheduleSave(){
  clearTimeout(saveTimer);
  saveTimer=setTimeout(saveNow,2000);
  clearTimeout(draftTimer);
  draftTimer=setTimeout(()=>{ try{ saveCurrentChapter(); }catch(e){} }, 400);
}
function saveNow(){
  saveCurrentChapter();
  renderChapters();
  saveToLibrary(); // async cloud sync — owns the saving/saved/error status indicator
}

function addChapter(){
  saveCurrentChapter();
  const n=chapters.length+1;
  const newCh={id:uid(),title:`${n}-р бүлэг`,content:'',words:0};
  chapters.push(newCh);
  currentChapter=chapters.length-1;
  renderChapters();
  loadChapter(currentChapter);
  document.getElementById('chapterTitleInput').focus();
  toast(`${n}-р бүлэг нэмэгдлээ`);
  markChapterDirty(newCh);
  saveToLibrary();
}

