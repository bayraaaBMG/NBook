// NBook editor — onboarding tour, cover designer.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

// ══ ONBOARDING TOUR ══
function showOnboarding(){
  openM('m-onboarding');
}
function finishOnboarding(){
  localStorage.setItem('nbook_onboarded','1');
  closeM('m-onboarding');
  toast('Тавтай морил! Бичиж эхэл 🖊️');
}

function openCoverDesigner(){
  document.getElementById('cover-title-preview').textContent = bookSettings.title || 'Номын нэр';
  document.getElementById('cover-author-preview').textContent = bookSettings.author || 'Зохиолч';
  renderCoverPreview();
  openM('m-cover');
}
function setCoverColor(c1, c2){
  coverState.bg = c1; coverState.bg2 = c2;
  renderCoverPreview();
  cloudSaveCover();
}
function setCoverIcon(icon){
  coverState.icon = icon;
  renderCoverPreview();
  cloudSaveCover();
}
// Persists the cover so the "Миний номнууд" dashboard (books.html) can render each book's
// actual designed cover instead of a generic placeholder — same book-meta doc, no new
// Firestore structure, just three extra fields alongside title/genre/etc.
async function cloudSaveCover(){
  if(!window.NBookUser || !window.NBookCurrentBookId || !window.NBookStore) return;
  try{
    await window.NBookStore.saveBookMeta(window.NBookUser.uid, window.NBookCurrentBookId, {
      coverBg: coverState.bg, coverBg2: coverState.bg2, coverIcon: coverState.icon
    });
  }catch(err){ markSaveError(err); }
}
function renderCoverPreview(){
  const prev = document.getElementById('cover-preview');
  if(!prev) return;
  prev.style.background = 'linear-gradient(135deg,'+coverState.bg+','+coverState.bg2+')';
  document.getElementById('cover-icon-preview').textContent = coverState.icon;
  document.getElementById('cover-title-preview').textContent = bookSettings.title || 'Номын нэр';
  document.getElementById('cover-author-preview').textContent = bookSettings.author || 'Зохиолч';
}
function downloadCover(){
  // Render cover to canvas and download
  const canvas = document.createElement('canvas');
  canvas.width = 600; canvas.height = 900;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0,0,600,900);
  grad.addColorStop(0, coverState.bg);
  grad.addColorStop(1, coverState.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0,0,600,900);
  // Icon
  ctx.font = '120px serif';
  ctx.textAlign = 'center';
  ctx.fillText(coverState.icon, 300, 320);
  // Title
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 48px Georgia, serif';
  const title = bookSettings.title || 'Номын нэр';
  wrapText(ctx, title, 300, 500, 480, 56);
  // Author
  ctx.font = '28px Georgia, serif';
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.fillText(bookSettings.author || 'Зохиолч', 300, 780);
  // Download
  canvas.toBlob(blob=>{
    downloadBlob(blob, (bookSettings.title||'cover')+'-cover.png');
    toast('Хавтас татагдлаа ✓');
  });
}
function wrapText(ctx, text, x, y, maxWidth, lineHeight){
  const words = text.split(' ');
  let line = '', ly = y;
  for(let w of words){
    const test = line + w + ' ';
    if(ctx.measureText(test).width > maxWidth && line){
      ctx.fillText(line, x, ly);
      line = w + ' '; ly += lineHeight;
    } else line = test;
  }
  ctx.fillText(line, x, ly);
}


