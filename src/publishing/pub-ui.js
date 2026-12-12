// Shared helpers for the publishing pages (book, read, author, admin, print): header, toast,
// escaping, cover rendering, status labels and waiting for the auth/publish modules.
(function () {
  'use strict';
  try { const t = localStorage.getItem('nbook_theme'); if (t === 'dark') document.documentElement.setAttribute('data-theme', 'dark'); } catch (e) {}
  const LOGO = '<svg class="brand-mark" width="22" height="22" viewBox="0 0 40 32" fill="none" aria-hidden="true"><path d="M20 10C17 7.5 11.5 6 5 6.6V25C11.5 24.4 17 25.7 20 28C23 25.7 28.5 24.4 35 25V6.6C28.5 6 23 7.5 20 10Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><path d="M20 10V28" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function header(active) {
    const links = [['library', 'Номын сан'], ['books', 'Миний номнууд'], ['author', 'Профайл'], ['print', 'Хэвлэх']];
    return '<nav class="pub-nav" aria-label="Үндсэн цэс"><a class="nav-logo" href="index">' + LOGO + 'N<span>Book</span></a><div class="pub-nav-links">'
      + links.map(([h, t]) => '<a href="' + h + '"' + (h === active ? ' aria-current="page"' : '') + '>' + t + '</a>').join('') + '</div></nav>';
  }
  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
  }
  const safeColor = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : d);
  function cover(b, cls) {
    return '<div class="pub-cover ' + (cls || '') + '" style="background:linear-gradient(135deg,' + safeColor(b.coverBg, '#234d3f') + ',' + safeColor(b.coverBg2, '#1a3a2f') + ')">'
      + '<div class="pub-cover-title">' + esc(b.title || '') + '</div><div class="pub-cover-author">' + esc(b.author || '') + '</div></div>';
  }
  const STATUS = { published: 'Нийтлэгдсэн', pending: 'Хянагдаж байна', withdrawn: 'Буцаан татсан', removed: 'Админ хассан' };
  const VIS = { public: 'Бүх хүнд нээлттэй', unlisted: 'Холбоостой хүнд' };
  // Resolves once the Firebase modules have loaded and the first auth state is known.
  function ready() {
    return new Promise((resolve) => {
      const go = () => window.NBookAuth.onAuthChange((u) => { window.NBookUser = u || null; resolve(u || null); });
      const wait = () => (window.NBookAuth && window.NBookPub ? go() : setTimeout(wait, 30));
      wait();
    });
  }
  // Rules not deployed yet (or offline) show up as permission/unavailable errors.
  function errText(e) {
    const c = e && e.code;
    if (c === 'permission-denied') return 'Хандах эрхгүй байна. Нийтлэх систем идэвхжээгүй эсвэл энэ ном нийтлэгдээгүй байж болно.';
    if (c === 'unavailable') return 'Сүлжээ тасарсан байна. Дахин оролдоно уу.';
    return 'Алдаа гарлаа. Дахин оролдоно уу.';
  }
  const fmtDate = (t) => (t && t.toDate ? t.toDate().toLocaleDateString('mn-MN') : '');
  window.PubUI = { esc, header, toast, cover, STATUS, VIS, ready, errText, fmtDate };
})();
