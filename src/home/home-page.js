// NBook home — page state and every top-level statement, in the original order.
// Loaded after the function modules listed in index.html.

// ══ STATE ══
let selectedTpl = null;
let activeGenre = 'Бүгд';
let tplExpanded = false;

// ══ MODAL HELPERS ══
let lastFocusedEl=null;
document.querySelectorAll('.modal').forEach(m=>{
  m.addEventListener('click',e=>{ if(e.target===m) closeM(m.id); });
});
document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('.modal.open').forEach(m=>closeM(m.id)); });

// ══ FOOTER YEAR ══
(function(){ const y=document.getElementById('footYear'); if(y) y.textContent=new Date().getFullYear(); })();

document.addEventListener('click', (e)=>{
  if(!e.target.closest('#profileMenu') && !e.target.closest('[aria-controls="profileMenu"]')) closeProfileMenu();
});

// Scroll progress + scroll spy — merged into one rAF-throttled handler instead of
// two separate unthrottled scroll listeners.
const spySections=['templates'];
let scrollTicking=false;
window.addEventListener('scroll',()=>{
  if(!scrollTicking){ requestAnimationFrame(onScrollFrame); scrollTicking=true; }
});

// FAQ accordion — mouse + keyboard (Enter/Space, since .faq-q is a div with role="button")
document.querySelectorAll('.faq-q').forEach(q=>{
  const a=q.nextElementSibling, arr=q.querySelector('.faq-arrow');
  const toggle=()=>{
    const open=a.style.display!=='none';
    document.querySelectorAll('.faq-a').forEach(x=>x.style.display='none');
    document.querySelectorAll('.faq-arrow').forEach(x=>x.textContent='+');
    document.querySelectorAll('.faq-q').forEach(x=>x.setAttribute('aria-expanded','false'));
    if(!open){ a.style.display='block'; arr.textContent='−'; q.setAttribute('aria-expanded','true'); }
  };
  q.addEventListener('click',toggle);
  q.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){ e.preventDefault(); toggle(); }
  });
});

// Make click-only cards keyboard-operable (Tab to focus, Enter/Space to activate)
document.querySelectorAll('.tool-card,.bt-card,.blog-card').forEach(el=>{
  el.setAttribute('tabindex','0');
  el.setAttribute('role','button');
});
document.addEventListener('keydown', e=>{
  if((e.key==='Enter'||e.key===' ') && e.target.matches('.tool-card,.bt-card,.blog-card,.tpl-card')){
    e.preventDefault();
    e.target.click();
  }
});



// Init template grid on page load
document.addEventListener('DOMContentLoaded', ()=>{
  renderTplGrid();
  if(window.NBookAuth){
    window.NBookAuth.onAuthChange(user=>{ updateAuthUI(user); });
  }
  const qs = new URLSearchParams(location.search);
  if(qs.get('auth')==='signup'){
    openM('m-signup');
    history.replaceState(null,'', location.pathname);
  } else if(qs.get('auth')==='required'){
    openM('m-login');
    const info = document.getElementById('login-info');
    if(info){ info.textContent = 'Үргэлжлүүлэхийн тулд нэвтэрнэ үү.'; info.style.display='block'; }
    // keep ?next so we can return the user where they were going
    history.replaceState(null,'', qs.get('next') ? '?next='+encodeURIComponent(qs.get('next')) : location.pathname);
  }
});
setTimeout(renderTplGrid, 200);
window.addEventListener('load', ()=>renderTplGrid());

