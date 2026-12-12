// NBook auth — login, sign-up, Google sign-in, password reset, profile menu.
// Function declarations only (no top-level side effects); src/home/home-page.js runs the page.

// ══ PROFILE MENU ══
function toggleProfileMenu(e){
  e.stopPropagation();
  const m = document.getElementById('profileMenu');
  if(!m) return;
  const open = m.classList.toggle('open');
  e.currentTarget?.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function closeProfileMenu(){
  document.getElementById('profileMenu')?.classList.remove('open');
  document.querySelector('[aria-controls="profileMenu"]')?.setAttribute('aria-expanded','false');
}
// ══ NAV: WRITE / MY BOOKS (auth-gated, same pattern as the old "Номоо эхлүүлэх" button) ══
function goWriteNav(){
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(!user){ toast('Эхлээд нэвтэрнэ үү'); openM('m-login'); return; }
  openEditor();
}
function goMyBooksNav(){
  const user = window.NBookAuth && window.NBookAuth.getCurrentUser();
  if(!user){ toast('Эхлээд нэвтэрнэ үү'); openM('m-login'); return; }
  window.location.href = 'books.html';
}

// ══ MOBILE NAV ══
function toggleMobileNav(){
  const panel = document.getElementById('navMobilePanel');
  const btn = document.getElementById('navHamburger');
  if(!panel || !btn) return;
  const open = panel.classList.toggle('open');
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('is-open', open);
}

// Where to go after signing in: a same-site app path passed as ?next=… (e.g. a book link that
// required login), otherwise the editor. Anything else is ignored (no open redirects).
function nextAfterAuth(){
  const n = new URLSearchParams(location.search).get('next') || '';
  return /^(editor|books|library|visual-studio|book|read|author|admin|print)(\?[\w=&%.-]*)?$/.test(n) ? n : 'editor';
}

async function doResetPassword(){
  const email = document.getElementById('login-email').value.trim();
  const errEl = document.getElementById('login-error');
  const info = document.getElementById('login-info');
  info.style.display='none'; errEl.style.display='none';
  if(!email){ errEl.textContent='Нууц үг сэргээх холбоос авахын тулд дээр имэйлээ оруулна уу.'; errEl.style.display='block'; return; }
  try{
    await window.NBookAuth.resetPassword(email);
  }catch(err){
    // Don't reveal whether an account exists; only surface format/network problems.
    if(err && (err.code==='auth/invalid-email' || err.code==='auth/network-request-failed' || err.code==='auth/too-many-requests')){
      errEl.textContent = window.NBookAuth.mapError(err.code, err); errEl.style.display='block'; return;
    }
  }
  info.textContent = 'Хэрэв энэ имэйлээр бүртгэл байгаа бол нууц үг сэргээх холбоос илгээгдлээ. Имэйлээ (spam хавтсыг оролцуулан) шалгана уу.';
  info.style.display='block';
}

function clearAuthErrors(){
  ['login-error','signup-error'].forEach(id=>{
    const el = document.getElementById(id);
    if(el){ el.style.display='none'; el.textContent=''; }
  });
}

async function doLogin(){
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  const btn = document.getElementById('login-submit-btn');
  if(!email || !password){
    errEl.textContent = 'Имэйл болон нууц үгээ оруулна уу.';
    errEl.style.display = 'block';
    return;
  }
  errEl.style.display = 'none';
  btn.disabled = true; btn.textContent = 'Нэвтэрж байна...';
  try{
    await window.NBookAuth.logIn(email, password);
    closeM('m-login');
    toast('Амжилттай нэвтэрлээ!');
    window.location.href = nextAfterAuth();
  }catch(err){
    errEl.textContent = window.NBookAuth.mapError(err.code, err);
    errEl.style.display = 'block';
  }finally{
    btn.disabled = false; btn.textContent = 'Нэвтрэх';
  }
}

async function doSignup(){
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const errEl = document.getElementById('signup-error');
  const btn = document.getElementById('signup-submit-btn');
  if(!email || !password){
    errEl.textContent = 'Имэйл болон нууц үгээ оруулна уу.';
    errEl.style.display = 'block';
    return;
  }
  if(password.length < 6){
    errEl.textContent = 'Нууц үг хамгийн багадаа 6 тэмдэгт байх ёстой.';
    errEl.style.display = 'block';
    return;
  }
  errEl.style.display = 'none';
  btn.disabled = true; btn.textContent = 'Бүртгэж байна...';
  try{
    await window.NBookAuth.signUp(name, email, password);
    closeM('m-signup');
    toast('Тавтай морилно уу! Баталгаажуулах холбоосыг имэйлээр илгээлээ.');
    window.location.href = nextAfterAuth();
  }catch(err){
    errEl.textContent = window.NBookAuth.mapError(err.code, err);
    errEl.style.display = 'block';
  }finally{
    btn.disabled = false; btn.textContent = 'Бүртгэл үүсгэх — Үнэгүй';
  }
}

async function doGoogleAuth(modalId){
  const errEl = document.getElementById(modalId==='m-signup' ? 'signup-error' : 'login-error');
  if(!window.NBookAuth || typeof window.NBookAuth.signInWithGoogle !== 'function'){
    console.error('NBook: window.NBookAuth.signInWithGoogle is not available — src/services/auth.js may have failed to load.');
    if(errEl){ errEl.textContent = 'Google нэвтрэлтийн модуль ачаалагдсангүй. Хуудсаа дахин ачаалаад (Ctrl+Shift+R) дахин оролдоно уу.'; errEl.style.display='block'; }
    return;
  }
  if(window.NBookAuth.isInAppBrowser && window.NBookAuth.isInAppBrowser()){
    if(errEl){
      errEl.innerHTML = 'Энэ апп доторх хөтчид Google нэвтрэлт ажиллахгүй. Баруун дээд буланд байгаа цэснээс «Хөтчид нээх»-ийг сонгох, эсвэл имэйлээр нэвтэрнэ үү. <button type="button" class="linklike" onclick="navigator.clipboard&&navigator.clipboard.writeText(location.href).then(()=>toast(\'Холбоос хуулагдлаа\'))">Холбоос хуулах</button>';
      errEl.style.display='block';
    }
    return;
  }
  try{
    await window.NBookAuth.signInWithGoogle();
    closeM(modalId);
    toast('Амжилттай нэвтэрлээ!');
    window.location.href = nextAfterAuth();
  }catch(err){
    console.error('NBook: Google sign-in failed —', err && err.code, err && err.message, err);
    if(err && err.code === 'auth/popup-closed-by-user') return; // user just cancelled — no need to show an error
    if(errEl){ errEl.textContent = window.NBookAuth.mapError(err && err.code, err); errEl.style.display='block'; }
  }
}

async function doLogout(){
  try{
    await window.NBookAuth.logOut();
    toast('Гарлаа');
  }catch(err){
    toast('⚠ Гарахад алдаа гарлаа');
  }
}

// ══ LANDING UI ══
function scrollTop(){ window.scrollTo({top:0,behavior:'smooth'}); }
