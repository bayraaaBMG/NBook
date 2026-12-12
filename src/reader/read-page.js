// NBook read page script (moved out of read.html unchanged).
const P = new URLSearchParams(location.search), pubId = P.get('id') || '';
const { esc } = PubUI;
const LKEY = 'nbook_read_' + pubId;
let book = null, chapters = [], cur = 0, state = { pos: null, bookmarks: [], ts: 0 };
let opts = Object.assign({ font: 'serif', size: 100, theme: 'light' }, JSON.parse(localStorage.getItem('nbook_reader_opts') || '{}'));

function applyOpts() {
  const t = document.getElementById('rdText');
  document.body.dataset.rdTheme = opts.theme;
  t.style.fontFamily = opts.font === 'sans' ? "'Noto Sans', Arial, sans-serif" : "'Noto Serif', Georgia, serif";
  t.style.fontSize = (19 * opts.size / 100) + 'px';
  document.getElementById('sizeOut').textContent = opts.size + '%';
  document.querySelectorAll('[data-font]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.font === opts.font)));
  document.querySelectorAll('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === opts.theme)));
  localStorage.setItem('nbook_reader_opts', JSON.stringify(opts));
}
function setOpt(k, v) { if (k === 'size') opts.size = Math.max(70, Math.min(180, opts.size + v * 10)); else opts[k] = v; applyOpts(); }
function togglePanel(name) {
  const map = { toc: 'rdToc', marks: 'rdMarks', opts: 'rdOpts' };
  Object.entries(map).forEach(([k, id]) => {
    const el = document.getElementById(id); const open = k === name ? el.hidden : false;
    el.hidden = !open; document.querySelector('[aria-controls="' + id + '"]').setAttribute('aria-expanded', String(open));
  });
}
function heading(i) { let n = 0; for (let j = 0; j <= i; j++) if ((chapters[j].kind || 'body') === 'body') n++; return (chapters[i].kind || 'body') === 'body' ? n + '. ' + chapters[i].title : chapters[i].title; }
const frac = () => { const h = document.documentElement.scrollHeight - innerHeight; return h > 0 ? Math.min(1, Math.max(0, scrollY / h)) : 0; };
async function go(i, f) {
  if (i < 0 || i >= chapters.length) return;
  cur = i;
  const t = document.getElementById('rdText');
  t.innerHTML = '<h1>' + esc(heading(i)) + '</h1>' + NBookSanitize.html(chapters[i].content || '');
  for (const fig of t.querySelectorAll('figure[data-img-id]')) {
    const img = fig.querySelector('img'); const d = await NBookPub.getImage(pubId, fig.getAttribute('data-img-id'));
    if (img && d) img.src = d; else fig.remove();
  }
  document.getElementById('prevBtn').disabled = i === 0;
  document.getElementById('nextBtn').disabled = i === chapters.length - 1;
  document.getElementById('rdPos').textContent = (i + 1) + ' / ' + chapters.length;
  document.querySelectorAll('#tocList a').forEach((a, j) => a.toggleAttribute('aria-current', j === i));
  history.replaceState(null, '', '#ch' + i);
  requestAnimationFrame(() => { const h = document.documentElement.scrollHeight - innerHeight; scrollTo(0, f ? f * h : 0); savePos(); });
}
let saveT = null;
function savePos() {
  state.pos = { ch: cur, f: Math.round(frac() * 1000) / 1000 }; state.ts = Date.now();
  localStorage.setItem(LKEY, JSON.stringify(state));
  clearTimeout(saveT);
  saveT = setTimeout(() => { if (window.NBookUser) NBookPub.saveReading(window.NBookUser.uid, pubId, state).catch(() => {}); }, 2500);
}
function renderMarks() {
  const l = document.getElementById('markList');
  l.innerHTML = state.bookmarks.length ? state.bookmarks.map((m, i) => '<li><button type="button" class="rd-mark" onclick="go(' + m.ch + ',' + m.f + ');togglePanel(\'\')">' + esc(m.label) + '</button><button type="button" class="note-del" aria-label="Тэмдэглэгээ устгах" onclick="delMark(' + i + ')">✕</button></li>').join('') : '<li class="pub-muted">Тэмдэглэгээ алга</li>';
}
function addBookmark() {
  const f = Math.round(frac() * 1000) / 1000;
  state.bookmarks.push({ ch: cur, f, label: heading(cur) + ' — ' + Math.round(f * 100) + '%', at: Date.now() });
  renderMarks(); savePos(); PubUI.toast('Тэмдэглэгдлээ');
}
function delMark(i) { state.bookmarks.splice(i, 1); renderMarks(); savePos(); }
addEventListener('scroll', () => { if (chapters.length) { clearTimeout(window._sp); window._sp = setTimeout(savePos, 400); } }, { passive: true });
document.addEventListener('keydown', (e) => { if (e.target.closest('input,textarea')) return; if (e.key === 'ArrowRight') go(cur + 1); if (e.key === 'ArrowLeft') go(cur - 1); if (e.key === 'Escape') togglePanel(''); });
applyOpts();
(async () => {
  await PubUI.ready();
  try {
    book = pubId && await NBookPub.getPublic(pubId);
    if (!book) { document.getElementById('rdText').innerHTML = '<h1>Ном олдсонгүй</h1><p>Холбоос буруу, эсвэл ном нийтлэлээс татагдсан байна.</p>'; document.getElementById('rdTitle').textContent = ''; return; }
    chapters = await NBookPub.getChapters(pubId);
    document.title = book.title + ' — NBook';
    document.getElementById('rdTitle').textContent = book.title;
    document.getElementById('rdBack').href = 'book?id=' + encodeURIComponent(pubId);
    document.getElementById('tocList').innerHTML = chapters.map((c, i) => '<li><a href="#ch' + i + '" onclick="event.preventDefault();go(' + i + ');togglePanel(\'\')">' + esc(heading(i)) + '</a></li>').join('');
    try { const l = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (l) state = Object.assign(state, l); } catch (e) {}
    if (window.NBookUser) { try { const r = await NBookPub.getReading(window.NBookUser.uid, pubId); if (r && (!state.ts || (r.updatedAt && r.updatedAt.toMillis() > state.ts))) state = { pos: r.pos, bookmarks: r.bookmarks || [], ts: r.updatedAt ? r.updatedAt.toMillis() : 0 }; } catch (e) {} }
    renderMarks();
    const hash = /^#ch(\d+)$/.exec(location.hash);
    if (hash) go(Math.min(chapters.length - 1, +hash[1]));
    else if (state.pos) go(Math.min(chapters.length - 1, state.pos.ch), state.pos.f);
    else go(0);
  } catch (e) { document.getElementById('rdText').innerHTML = '<p>' + esc(PubUI.errText(e)) + '</p>'; }
})();
