// NBook visual-studio page script (moved out of visual-studio.html unchanged).
function toast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3000);
}
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
// Only https URLs from the 3D service are ever turned into links.
function safeHttpsUrl(u){ return /^https:\/\//i.test(String(u||'')) ? escapeHtml(u) : ''; }
function uid(){
  if(typeof crypto!=='undefined' && typeof crypto.randomUUID==='function') return crypto.randomUUID();
  return 'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
}

// ══ STATE ══
let currentBookId = null;
let vsAssets = [];
let vsStoryboard = [];
let activeAssetTab = 'character';
let selectedItem = null; // {kind:'asset'|'card', id}

const ASSET_LABELS = { character:'Дүр', location:'Газар', prop:'Эд зүйл' };

// ══ MOBILE PANEL TOGGLE ══
function openVsRightMobile(){
  if(window.innerWidth>900) return;
  document.getElementById('vsLeft').classList.remove('mobile-open');
  document.getElementById('vsRight').classList.add('mobile-open');
  document.getElementById('vsBackdrop').classList.add('show');
}
function toggleVsPanel(which){
  const panel = document.getElementById(which==='left' ? 'vsLeft' : 'vsRight');
  const backdrop = document.getElementById('vsBackdrop');
  const otherPanel = document.getElementById(which==='left' ? 'vsRight' : 'vsLeft');
  otherPanel.classList.remove('mobile-open');
  const open = panel.classList.toggle('mobile-open');
  backdrop.classList.toggle('show', open);
}
document.getElementById('vsBackdrop').onclick = ()=>{
  document.getElementById('vsLeft').classList.remove('mobile-open');
  document.getElementById('vsRight').classList.remove('mobile-open');
  document.getElementById('vsBackdrop').classList.remove('show');
};
function injectVsMobileToggles(){
  if(window.innerWidth > 900) return;
  document.getElementById('vsLeftToggle').style.display='flex';
  document.getElementById('vsRightToggle').style.display='flex';
}

// ══ ASSETS ══
function setAssetTab(type){
  activeAssetTab = type;
  document.querySelectorAll('.vs-tab').forEach(t=>t.classList.toggle('active', t.dataset.type===type));
  renderAssetList();
}
function renderAssetList(){
  const list = document.getElementById('vsAssetList');
  const filtered = vsAssets.filter(a=>a.type===activeAssetTab);
  if(!filtered.length){
    list.innerHTML = `<div class="vs-empty-list">${ASSET_LABELS[activeAssetTab]} алга байна.<br>Дээрх "+ Шинэ нэмэх"-ээр эхлүүлнэ үү.</div>`;
    return;
  }
  list.innerHTML = filtered.map(a=>`
    <div class="vs-asset-item ${selectedItem && selectedItem.kind==='asset' && selectedItem.id===a.id ? 'selected':''}" onclick="selectAsset('${a.id}')">
      <div class="vs-asset-thumb">${a.imageUrl?`<img src="${a.imageUrl}" alt="">`:'◈'}</div>
      <div class="vs-asset-name">${escapeHtml(a.name||'Нэргүй')}</div>
    </div>`).join('');
}
async function vsAddAsset(){
  if(!currentBookId){ toast('Эхлээд ном сонгоно уу'); return; }
  const asset = { id: uid(), type: activeAssetTab, name: '', description: '', imageUrl:'', imagePath:'', tripoModelUrl:'', tripoTaskId:'' };
  const order = vsAssets.filter(a=>a.type===activeAssetTab).length;
  try{
    await window.NBookStore.saveVsAsset(window.NBookUser.uid, currentBookId, asset, order);
    vsAssets.push(Object.assign({order}, asset));
    renderAssetList();
    selectAsset(asset.id);
  }catch(err){
    console.error('NBook: failed to add asset —', err);
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Алдаа гарлаа'));
  }
}
function selectAsset(id){
  selectedItem = { kind:'asset', id };
  renderAssetList();
  renderStoryboard();
  renderProps();
  openVsRightMobile();
}
async function vsSaveAssetField(id, field, value){
  const asset = vsAssets.find(a=>a.id===id);
  if(!asset) return;
  asset[field] = value;
  try{ await window.NBookStore.saveVsAsset(window.NBookUser.uid, currentBookId, asset); }
  catch(err){ console.error('NBook: failed to save asset field —', err); toast('⚠ Хадгалахад алдаа гарлаа'); }
  if(field==='name') renderAssetList();
}
async function vsDeleteAsset(id){
  if(!confirm('Устгах уу?')) return;
  const asset = vsAssets.find(a=>a.id===id);
  try{
    await window.NBookStore.deleteVsAsset(window.NBookUser.uid, currentBookId, id);
    if(asset && asset.imagePath && window.NBookStorage) window.NBookStorage.deleteImage(asset.imagePath);
    vsAssets = vsAssets.filter(a=>a.id!==id);
    if(selectedItem && selectedItem.id===id) selectedItem=null;
    renderAssetList(); renderProps();
    toast('Устгагдлаа');
  }catch(err){
    console.error('NBook: failed to delete asset —', err);
    toast('⚠ Устгахад алдаа гарлаа');
  }
}

// ══ STORYBOARD ══
function renderStoryboard(){
  const list = document.getElementById('vsStoryboardList');
  if(!vsStoryboard.length){
    list.innerHTML = `<div class="vs-empty-list" style="padding:40px 14px">Үйл явдлын самбар хоосон байна.<br>"+ Шинэ хуудас"-аар эхний үзэгдлээ нэмнэ үү.</div>`;
    return;
  }
  list.innerHTML = vsStoryboard.map((c,i)=>`
    <div class="vs-card ${selectedItem && selectedItem.kind==='card' && selectedItem.id===c.id ? 'selected':''}" draggable="true" data-id="${c.id}" onclick="selectCard('${c.id}')">
      <div class="vs-card-drag" title="Чирж дараалал өөрчлөх">⠿</div>
      <div class="vs-card-thumb">${c.imageUrl?`<img src="${c.imageUrl}" alt="">`:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-9 9"/></svg>'}</div>
      <div class="vs-card-body">
        <div class="vs-card-num">Хуудас ${i+1}</div>
        <div class="vs-card-title">${escapeHtml(c.title||'Нэргүй хуудас')}</div>
        <div class="vs-card-dialogue">${escapeHtml(c.dialogue||c.notes||'')}</div>
      </div>
    </div>`).join('');
  enableStoryboardDragDrop();
}
async function vsAddStoryboardCard(){
  if(!currentBookId){ toast('Эхлээд ном сонгоно уу'); return; }
  const card = { id: uid(), title:'', dialogue:'', notes:'', imageUrl:'', imagePath:'' };
  try{
    await window.NBookStore.saveStoryboardCard(window.NBookUser.uid, currentBookId, card, vsStoryboard.length);
    vsStoryboard.push(Object.assign({order:vsStoryboard.length}, card));
    renderStoryboard();
    selectCard(card.id);
  }catch(err){
    console.error('NBook: failed to add storyboard card —', err);
    toast('⚠ '+(window.NBookAuth?window.NBookAuth.mapError(err.code, err):'Алдаа гарлаа'));
  }
}
function selectCard(id){
  selectedItem = { kind:'card', id };
  renderStoryboard();
  renderAssetList();
  renderProps();
  openVsRightMobile();
}
async function vsSaveCardField(id, field, value){
  const card = vsStoryboard.find(c=>c.id===id);
  if(!card) return;
  card[field] = value;
  try{ await window.NBookStore.saveStoryboardCard(window.NBookUser.uid, currentBookId, card); }
  catch(err){ console.error('NBook: failed to save card field —', err); toast('⚠ Хадгалахад алдаа гарлаа'); }
  if(field==='title' || field==='dialogue') renderStoryboard();
}
async function vsDeleteCard(id){
  if(!confirm('Устгах уу?')) return;
  const card = vsStoryboard.find(c=>c.id===id);
  try{
    await window.NBookStore.deleteStoryboardCard(window.NBookUser.uid, currentBookId, id);
    if(card && card.imagePath && window.NBookStorage) window.NBookStorage.deleteImage(card.imagePath);
    vsStoryboard = vsStoryboard.filter(c=>c.id!==id);
    if(selectedItem && selectedItem.id===id) selectedItem=null;
    renderStoryboard(); renderProps();
    toast('Устгагдлаа');
  }catch(err){
    console.error('NBook: failed to delete card —', err);
    toast('⚠ Устгахад алдаа гарлаа');
  }
}
function enableStoryboardDragDrop(){
  const list = document.getElementById('vsStoryboardList');
  let dragId = null;
  list.querySelectorAll('.vs-card').forEach(card=>{
    card.addEventListener('dragstart', (e)=>{ dragId = card.dataset.id; card.classList.add('dragging'); e.dataTransfer.effectAllowed='move'; });
    card.addEventListener('dragend', ()=>{ card.classList.remove('dragging'); });
    card.addEventListener('dragover', (e)=>{ e.preventDefault(); });
    card.addEventListener('drop', async (e)=>{
      e.preventDefault();
      const targetId = card.dataset.id;
      if(!dragId || dragId===targetId) return;
      const fromIdx = vsStoryboard.findIndex(c=>c.id===dragId);
      const toIdx = vsStoryboard.findIndex(c=>c.id===targetId);
      if(fromIdx===-1||toIdx===-1) return;
      const [moved] = vsStoryboard.splice(fromIdx,1);
      vsStoryboard.splice(toIdx,0,moved);
      renderStoryboard();
      try{ await window.NBookStore.reorderStoryboard(window.NBookUser.uid, currentBookId, vsStoryboard.map(c=>c.id)); }
      catch(err){ console.error('NBook: reorder failed —', err); }
    });
  });
}

// ══ PROPERTIES PANEL ══
function renderProps(){
  const body = document.getElementById('vsPropsBody');
  if(!selectedItem){
    body.className='vs-props-empty';
    body.innerHTML = 'Зүүн эсвэл дунд талаас зүйл сонгож дэлгэрэнгүйг харна уу';
    return;
  }
  body.className='vs-props';
  if(selectedItem.kind==='asset'){
    const a = vsAssets.find(x=>x.id===selectedItem.id);
    if(!a){ selectedItem=null; renderProps(); return; }
    body.innerHTML = `
      <h4>${ASSET_LABELS[a.type]} <button class="vs-del-btn" onclick="vsDeleteAsset('${a.id}')">Устгах</button></h4>
      <div class="vs-img-drop" id="vsImgDrop" role="button" tabindex="0" aria-label="Зураг оруулах" onclick="document.getElementById('vsImgInput').click()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
        ${a.imageUrl?`<img src="${a.imageUrl}" alt="">`:'<span>Зураг оруулах эсвэл чирж буулгах</span>'}
      </div>
      <input type="file" id="vsImgInput" accept="image/png,image/jpeg,image/webp" style="display:none" onchange="vsUploadAssetImage('${a.id}', this.files[0])">
      <div class="form-group"><label>Нэр</label><input type="text" class="form-input" value="${escapeHtml(a.name)}" onchange="vsSaveAssetField('${a.id}','name',this.value)"></div>
      <div class="form-group"><label>Тайлбар</label><textarea class="form-input" rows="4" onchange="vsSaveAssetField('${a.id}','description',this.value)">${escapeHtml(a.description)}</textarea></div>
      <button class="form-btn" onclick="vsGenerate3D('${a.id}')">◆ 3D болгох (Tripo)</button>
      <div class="vs-3d-status" id="vs3dStatus">${safeHttpsUrl(a.tripoModelUrl)?`✓ Бэлэн. <a href="${safeHttpsUrl(a.tripoModelUrl)}" target="_blank" rel="noopener noreferrer">Татаж авах →</a>`:''}</div>
    `;
    setupAssetImageDrop(a.id);
  } else {
    const c = vsStoryboard.find(x=>x.id===selectedItem.id);
    if(!c){ selectedItem=null; renderProps(); return; }
    body.innerHTML = `
      <h4>Самбарын хуудас <button class="vs-del-btn" onclick="vsDeleteCard('${c.id}')">Устгах</button></h4>
      <div class="vs-img-drop" id="vsImgDrop" role="button" tabindex="0" aria-label="Зураг оруулах" onclick="document.getElementById('vsImgInput').click()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
        ${c.imageUrl?`<img src="${c.imageUrl}" alt="">`:'<span>Зураг оруулах эсвэл чирж буулгах</span>'}
      </div>
      <input type="file" id="vsImgInput" accept="image/png,image/jpeg,image/webp" style="display:none" onchange="vsUploadCardImage('${c.id}', this.files[0])">
      <div class="form-group"><label>Үзэгдлийн гарчиг</label><input type="text" class="form-input" value="${escapeHtml(c.title)}" onchange="vsSaveCardField('${c.id}','title',this.value)"></div>
      <div class="form-group"><label>Диалог / өгүүлэл</label><textarea class="form-input" rows="4" onchange="vsSaveCardField('${c.id}','dialogue',this.value)">${escapeHtml(c.dialogue)}</textarea></div>
      <div class="form-group"><label>Тэмдэглэл</label><textarea class="form-input" rows="3" onchange="vsSaveCardField('${c.id}','notes',this.value)">${escapeHtml(c.notes)}</textarea></div>
    `;
    setupCardImageDrop(c.id);
  }
}

// ══ IMAGE UPLOAD (Firebase Storage via src/services/storage.js) ══
const MAX_VS_IMAGE_MB = 8;
async function vsUploadImage(file, onDone){
  if(!file || !file.type || !file.type.startsWith('image/')){ toast('⚠ Зөвхөн зураг оруулна уу'); return; }
  if(file.size > MAX_VS_IMAGE_MB*1024*1024){ toast('⚠ Зураг '+MAX_VS_IMAGE_MB+'MB-ээс бага байх ёстой'); return; }
  if(!window.NBookStorage || !window.NBookUser || !currentBookId){ toast('⚠ Зураг оруулж чадсангүй'); return; }
  try{
    const {url, path} = await window.NBookStorage.uploadImage(window.NBookUser.uid, currentBookId, file);
    onDone(url, path);
  }catch(err){
    console.error('NBook: image upload failed —', err);
    toast('⚠ Зураг байршуулахад алдаа гарлаа');
  }
}
async function vsUploadAssetImage(id, file){
  if(!file) return;
  await vsUploadImage(file, async (url, path)=>{
    const a = vsAssets.find(x=>x.id===id);
    const oldPath = a.imagePath;
    a.imageUrl = url; a.imagePath = path;
    await window.NBookStore.saveVsAsset(window.NBookUser.uid, currentBookId, a);
    if(oldPath) window.NBookStorage.deleteImage(oldPath);
    renderAssetList(); renderProps();
    toast('Зураг нэмэгдлээ ✓');
  });
}
async function vsUploadCardImage(id, file){
  if(!file) return;
  await vsUploadImage(file, async (url, path)=>{
    const c = vsStoryboard.find(x=>x.id===id);
    const oldPath = c.imagePath;
    c.imageUrl = url; c.imagePath = path;
    await window.NBookStore.saveStoryboardCard(window.NBookUser.uid, currentBookId, c);
    if(oldPath) window.NBookStorage.deleteImage(oldPath);
    renderStoryboard(); renderProps();
    toast('Зураг нэмэгдлээ ✓');
  });
}
function setupAssetImageDrop(id){
  const drop = document.getElementById('vsImgDrop');
  if(!drop) return;
  drop.addEventListener('dragover', e=>{ e.preventDefault(); drop.classList.add('dragging'); });
  drop.addEventListener('dragleave', ()=>drop.classList.remove('dragging'));
  drop.addEventListener('drop', e=>{ e.preventDefault(); drop.classList.remove('dragging'); if(e.dataTransfer.files[0]) vsUploadAssetImage(id, e.dataTransfer.files[0]); });
}
function setupCardImageDrop(id){
  const drop = document.getElementById('vsImgDrop');
  if(!drop) return;
  drop.addEventListener('dragover', e=>{ e.preventDefault(); drop.classList.add('dragging'); });
  drop.addEventListener('dragleave', ()=>drop.classList.remove('dragging'));
  drop.addEventListener('drop', e=>{ e.preventDefault(); drop.classList.remove('dragging'); if(e.dataTransfer.files[0]) vsUploadCardImage(id, e.dataTransfer.files[0]); });
}

// ══ TRIPO 3D GENERATION ══
async function vsGenerate3D(assetId){
  const asset = vsAssets.find(a=>a.id===assetId);
  if(!asset) return;
  const statusEl = document.getElementById('vs3dStatus');
  if(!window.NBookTripo){ statusEl.textContent = 'Tripo модуль ачаалагдсангүй.'; return; }
  if(!asset.imageUrl && !asset.description){ statusEl.textContent = 'Эхлээд зураг эсвэл тайлбар нэмнэ үү.'; return; }
  statusEl.innerHTML = '<span class="lib-spinner" style="width:12px;height:12px"></span> Эхэлж байна...';
  try{
    let taskId;
    if(asset.imageUrl){
      const blob = await fetch(asset.imageUrl).then(r=>r.blob());
      taskId = await window.NBookTripo.generateFromImage(blob);
    } else {
      taskId = await window.NBookTripo.generateFromText((asset.name?asset.name+': ':'') + asset.description);
    }
    const output = await window.NBookTripo.waitForResult(taskId, {
      onProgress: (s)=>{ statusEl.textContent = 'Үүсгэж байна... ' + (s.progress||0) + '%'; }
    });
    asset.tripoModelUrl = /^https:\/\//i.test(String(output.model_url||'')) ? output.model_url : '';
    asset.tripoTaskId = taskId;
    await window.NBookStore.saveVsAsset(window.NBookUser.uid, currentBookId, asset);
    statusEl.innerHTML = asset.tripoModelUrl ? '✓ Бэлэн. <a href="'+safeHttpsUrl(asset.tripoModelUrl)+'" target="_blank" rel="noopener noreferrer">Татаж авах →</a>' : '⚠ 3D загварын холбоос буруу ирлээ.';
  }catch(err){
    console.error('NBook: 3D generation failed —', err);
    statusEl.textContent = (err && err.notConfigured)
      ? 'Tripo API key тохируулагдаагүй байна.'
      : '⚠ Алдаа: ' + (err && err.message ? err.message : 'тодорхойгүй алдаа');
  }
}

// ══ BOOT ══
async function boot(user){
  window.NBookUser = user;
  currentBookId = localStorage.getItem('nbook_current_book_'+user.uid);
  if(!currentBookId){
    document.getElementById('authGate')?.remove();
    document.getElementById('vsNoBook').style.display='flex';
    return;
  }
  try{
    const books = await window.NBookStore.listBooks(user.uid);
    const book = books.find(b=>b.id===currentBookId);
    if(!book){
      document.getElementById('authGate')?.remove();
      document.getElementById('vsNoBook').style.display='flex';
      return;
    }
    document.getElementById('vsBookLabel').textContent = '— ' + book.title;
    vsAssets = await window.NBookStore.listVsAssets(user.uid, currentBookId);
    vsStoryboard = await window.NBookStore.listStoryboard(user.uid, currentBookId);
    renderAssetList();
    renderStoryboard();
    renderProps();
    document.getElementById('vsBody').style.display='flex';
    document.getElementById('authGate')?.remove();
    injectVsMobileToggles();
  }catch(err){
    console.error('NBook: Visual Studio boot failed —', err);
    toast('⚠ Ачаалахад алдаа гарлаа');
    document.getElementById('authGate')?.remove();
    document.getElementById('vsNoBook').style.display='flex';
  }
}

document.addEventListener('DOMContentLoaded', ()=>{
  if(!window.NBookAuth){ window.location.href='index.html'; return; }
  window.NBookAuth.onAuthChange(user=>{
    if(!user){ window.location.href='index?auth=required&next=visual-studio'; return; }
    boot(user);
  });
});
