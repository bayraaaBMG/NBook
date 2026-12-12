// NBook home — landing page: navigation, templates grid.
// Function declarations only (no top-level side effects); src/home/home-page.js runs the page.

function openM(id){
  const el=document.getElementById(id);
  lastFocusedEl=document.activeElement;
  el.classList.add('open');
  document.body.style.overflow='hidden';
  const target=el.querySelector('input,textarea,select')||el.querySelector('button,[tabindex]');
  if(target) target.focus();
}
function closeM(id){
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow='';
  if(lastFocusedEl && typeof lastFocusedEl.focus==='function') lastFocusedEl.focus();
  lastFocusedEl=null;
}
// ══ TOAST ══
function toast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),3000);
}

// ══ NAVIGATION ══
function openEditor(){
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(user){
    window.location.href = 'editor.html';
  } else {
    toast('Эхлээд бүртгүүлнэ үү');
    openM('m-signup');
  }
}

// ══ AUTH ══
function updateAuthUI(user){
  const out = document.getElementById('navLoggedOut');
  const inn = document.getElementById('navLoggedIn');
  const mOut = document.getElementById('navMobileLoggedOut');
  const mIn = document.getElementById('navMobileLoggedIn');
  if(!out || !inn) return;
  const name = user ? (user.displayName || user.email || '') : '';
  if(user){
    out.style.display = 'none';
    inn.style.display = 'flex';
    if(mOut) mOut.style.display = 'none';
    if(mIn) mIn.style.display = 'block';
    const emailEl = document.getElementById('navProfileEmail');
    if(emailEl) emailEl.textContent = name;
    const mEmailEl = document.getElementById('navMobileProfileEmail');
    if(mEmailEl) mEmailEl.textContent = name;
  } else {
    out.style.display = 'flex';
    inn.style.display = 'none';
    if(mOut) mOut.style.display = 'block';
    if(mIn) mIn.style.display = 'none';
  }
}

function scrollTo2(id){ document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'}); }
function showTemplates(){ scrollTo2('templates'); }

function onScrollFrame(){
  scrollTicking=false;
  const pct=window.scrollY/(document.body.scrollHeight-window.innerHeight)*100;
  document.getElementById('scrollBar').style.width=Math.min(pct,100)+'%';

  let cur='';
  spySections.forEach(id=>{ const el=document.getElementById(id); if(el&&window.scrollY>=el.offsetTop-120) cur=id; });
  document.querySelectorAll('.site-nav-links a,.nav-mobile-panel a').forEach(a=>a.classList.remove('active'));
  if(cur) document.querySelectorAll('.site-nav-links a[data-section="'+cur+'"]').forEach(a=>a.classList.add('active'));
}
// Blog modal
// Template modal
function openTplModal(i){
  const t=TEMPLATES[i]; selectedTpl=i;
  document.getElementById('tplTitle').textContent=t.title;
  document.getElementById('tplDesc').textContent=t.desc;
  document.getElementById('tplPrevTitle').textContent=t.title;
  document.getElementById('tplChapters').innerHTML=t.chapters.map((c,n)=>
    `<div class="tpl-toc-item"><span>${c}</span><span class="tpl-toc-n">${n+1}</span></div>`).join('');
  openM('m-tpl');
}

// Template grid
function setGenre(g, btn){
  activeGenre = g;
  document.querySelectorAll('.genre-btn').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  else {
    document.querySelectorAll('.genre-btn').forEach(b=>{
      if(b.dataset.genre===g) b.classList.add('active');
    });
  }
  renderTplGrid();
}

function renderTplGrid(retryCount){
  retryCount = retryCount || 0;
  const grid=document.getElementById('tplGrid');
  const countEl=document.getElementById('tplCount');
  if(!grid) return;
  // src/shared/book-templates.js is a normal blocking <script> loaded before this one, so TEMPLATES should
  // always exist by the time this runs — but if some environment ever delays that (a slow
  // network, an interfering browser extension), retry for a couple seconds instead of
  // leaving the section stuck on the "0" placeholder from the static HTML.
  if(typeof TEMPLATES === 'undefined' || !Array.isArray(TEMPLATES)){
    if(retryCount < 10){ setTimeout(()=>renderTplGrid(retryCount+1), 200); return; }
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">Загварууд ачаалахад алдаа гарлаа. Хуудсаа дахин ачаална уу.</div>';
    if(countEl) countEl.textContent = '0';
    return;
  }
  const q=(document.getElementById('tplSearch')?.value||'').toLowerCase();
  const filtered=TEMPLATES.filter((t)=>{
    const matchGenre=activeGenre==='Бүгд'||t.genre===activeGenre;
    const matchSearch=!q||t.title.toLowerCase().includes(q)||t.genre.toLowerCase().includes(q);
    return matchGenre&&matchSearch;
  });
  if(countEl) countEl.textContent=filtered.length;
  if(filtered.length===0){
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--ink-40)">Илэрц олдсонгүй. Өөр үг эсвэл жанраар хайж үзнэ үү.</div>';
    return;
  }
  // Unfiltered default view stays short (a preview row) so the page isn't dominated by
  // 50+ cards on first load — searching or picking a genre always shows the full match set.
  const isDefaultView = activeGenre==='Бүгд' && !q;
  const collapsed = isDefaultView && !tplExpanded;
  const visible = collapsed ? filtered.slice(0, 9) : filtered;
  grid.innerHTML=visible.map((t)=>{
    const realIdx=TEMPLATES.indexOf(t);
    return '<div class="tpl-card" onclick="openTplModal('+realIdx+')">'
      +'<div class="tpl-cover '+t.color+'" aria-hidden="true"><span class="tpl-cover-t">'+t.title+'</span></div>'
      +'<div class="tpl-body">'
      +'<div class="tpl-type">'+t.genre+'</div>'
      +'<h3 class="tpl-h">'+t.title+'</h3>'
      +'<p>'+t.desc+'</p>'
      +'<div class="tpl-foot"><span class="tpl-pages">'+t.pages+'</span>'
      +'<button class="tpl-btn" aria-label="'+t.title+' загварыг харах" onclick="event.stopPropagation();openTplModal('+realIdx+')">Харах</button>'
      +'</div></div></div>';
  }).join('');
  const moreWrap = document.getElementById('tplMoreWrap');
  if(moreWrap) moreWrap.style.display = collapsed ? 'flex' : 'none';
  const moreCount = document.getElementById('tplMoreCount');
  if(moreCount) moreCount.textContent = filtered.length;
}
function showAllTemplates(){
  tplExpanded = true;
  renderTplGrid();
}

function useTpl(){
  if(selectedTpl===null) return;
  localStorage.setItem('nbook_selected_tpl', String(selectedTpl));
  closeM('m-tpl');
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(user){
    window.location.href = 'editor.html';
  } else {
    toast('Загвараа сонголоо — эхлээд бүртгүүлнэ үү');
    openM('m-signup');
  }
}

