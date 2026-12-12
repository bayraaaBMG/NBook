// NBook editor — side panel, tools menu, unload guard, openEditor.
// Function declarations only (no top-level side effects); src/editor/main.js runs the page.

function closeDrawers(){
  document.querySelector('.ed-sidebar')?.classList.remove('mobile-open');
  document.querySelector('.ed-ai-panel')?.classList.remove('mobile-open');
  document.getElementById('mobileBackdrop')?.classList.remove('show');
  document.getElementById('mobileSidebarBtn')?.setAttribute('aria-expanded','false');
}
function openSidePanel(tab){
  if(tab) setPanelTab(tab);
  if(isNarrow()){
    document.querySelector('.ed-sidebar')?.classList.remove('mobile-open');
    document.querySelector('.ed-ai-panel')?.classList.add('mobile-open');
    document.getElementById('mobileBackdrop')?.classList.add('show');
  } else {
    document.body.classList.remove('ed-panel-hidden');
    try{ localStorage.setItem('nbook_panel_hidden','0'); }catch(e){}
  }
  syncPanelBtn();
  renderNotes();
  document.querySelector('.ed-panel-tab.active')?.focus();
}
function closeSidePanel(){
  if(isNarrow()){ closeDrawers(); document.getElementById('mobileAiBtn')?.focus(); return; }
  document.body.classList.add('ed-panel-hidden');
  try{ localStorage.setItem('nbook_panel_hidden','1'); }catch(e){}
  syncPanelBtn();
  document.getElementById('togglePanelBtn')?.focus();
}
function syncRailBtn(){
  const b=document.getElementById('toggleSidebarBtn');
  if(b) b.setAttribute('aria-pressed', document.body.classList.contains('ed-sidebar-hidden')?'false':'true');
  const w=document.getElementById('wideBtn');
  const wide=document.body.classList.contains('ed-sidebar-hidden') && document.body.classList.contains('ed-panel-hidden');
  if(w) w.textContent = wide ? 'Хажуугийн самбаруудыг дэлгэх' : 'Хажуугийн самбаруудыг хураах';
}
function setChapterRail(hidden){
  document.body.classList.toggle('ed-sidebar-hidden', hidden);
  try{ localStorage.setItem('nbook_sidebar_hidden', hidden?'1':'0'); }catch(e){}
  syncRailBtn();
  if(zoomMode!=='fixed') fitZoom(zoomMode);
}
function toggleChapterRail(){ setChapterRail(!document.body.classList.contains('ed-sidebar-hidden')); }
function toggleWideWriting(){
  const wide=document.body.classList.contains('ed-sidebar-hidden') && document.body.classList.contains('ed-panel-hidden');
  setChapterRail(!wide);
  if(wide) openSidePanel(); else closeSidePanel();
  syncRailBtn();
}
function toggleSidePanel(){
  if(document.body.classList.contains('ed-panel-hidden')) openSidePanel(); else closeSidePanel();
}
function syncPanelBtn(){
  syncRailBtn();
  if(typeof zoomMode!=='undefined' && zoomMode!=='fixed') fitZoom(zoomMode);
  const b = document.getElementById('togglePanelBtn');
  if(b) b.setAttribute('aria-pressed', document.body.classList.contains('ed-panel-hidden') ? 'false' : 'true');
}
function setPanelTab(tab){
  ['notes','ai'].forEach(t=>{
    const b = document.getElementById('ptab-'+t), p = document.getElementById('ppane-'+t);
    const on = t===tab;
    b?.classList.toggle('active', on);
    b?.setAttribute('aria-selected', on ? 'true' : 'false');
    b?.setAttribute('tabindex', on ? '0' : '-1');
    if(p) p.hidden = !on;
  });
  if(tab==='ai') checkAiStatus();
  if(tab==='notes') renderNotes();
}
async function checkAiStatus(){
  if(aiStatusChecked) return;
  aiStatusChecked = true;
  const el = document.getElementById('aiStatus');
  const setState = (state, label, intro)=>{
    if(el){ el.dataset.state = state; el.textContent = label; }
    const off = state !== 'ready';
    document.querySelectorAll('#ppane-ai .ai-chip, #aiInput, #ppane-ai .ed-ai-send').forEach(x=>{ x.disabled = off; });
    if(intro){ const i = document.getElementById('aiIntro'); if(i) i.textContent = intro; }
  };
  if(window.NBOOK_DEMO){ setState('off','Демод идэвхгүй','Туршилтын горимд AI туслах ажиллахгүй. Бүртгүүлсний дараа ашиглах боломжтой болно.'); return; }
  if(!window.NBookAI || !window.NBookAI.status){ setState('off','Идэвхгүй'); return; }
  const st = await window.NBookAI.status();
  if(st==='ready') setState('ready','Идэвхтэй');
  else if(st==='not_configured') setState('off','Идэвхгүй','AI туслах одоогоор идэвхгүй байна. Бэлэн болмогц энд ажиллана. Бусад бүх боломж хэвийн.');
  else { aiStatusChecked = false; setState('off','Холбогдсонгүй','AI туслахтай холбогдож чадсангүй. Дараа дахин оролдоно уу.'); }
}
// ══ TOOLS DROPDOWN MENU ══
function toggleToolsMenu(e){
  e.stopPropagation();
  const m = document.getElementById('toolsMenu');
  const open = m.classList.toggle('open');
  e.currentTarget?.setAttribute('aria-expanded', open ? 'true' : 'false');
  if(open) m.querySelector('button.tools-menu-item')?.focus();
}
function closeToolsMenu(){
  document.getElementById('toolsMenu')?.classList.remove('open');
  document.querySelector('[aria-controls="toolsMenu"]')?.setAttribute('aria-expanded','false');
}
// Helper: open book settings with values filled
function openBookSettingsModal(){
  document.getElementById('bs-title').value = bookSettings.title;
  document.getElementById('bs-author').value = bookSettings.author;
  document.getElementById('bs-genre').value = bookSettings.genre;
  document.getElementById('bs-goal').value = bookSettings.goal;
  document.getElementById('bs-desc').value = bookSettings.description;
  openM('m-book-settings');
}

function toggleAiPanel(){
  const panel = document.querySelector('.ed-ai-panel');
  if(!panel) return;
  aiCollapsed = !aiCollapsed;
  if(aiCollapsed){
    panel.style.width = '0';
    panel.style.minWidth = '0';
    panel.style.overflow = 'hidden';
    panel.style.borderLeft = 'none';
    document.getElementById('aiCollapseBtn').textContent = '◀ AI';
  } else {
    panel.style.width = '280px';
    panel.style.minWidth = '280px';
    panel.style.overflow = '';
    panel.style.borderLeft = '';
    document.getElementById('aiCollapseBtn').textContent = '✦ AI ▶';
  }
}

// Add AI collapse button to AI header
function injectAiCollapse(){
  return; // replaced by the side-panel toggle (togglePanelBtn) and closeSidePanel()
  const header = document.querySelector('.ed-ai-header');
  if(header && !document.getElementById('aiCollapseBtn')){
    const btn = document.createElement('button');
    btn.id = 'aiCollapseBtn';
    btn.textContent = '✦ AI';
    btn.style.cssText = 'margin-left:auto;background:none;border:none;color:var(--ink-40);cursor:pointer;font-size:11px;font-family:var(--sans)';
    btn.onclick = toggleAiPanel;
    // Replace the "online" span action — keep online text, add collapse
    header.appendChild(btn);
  }
}

