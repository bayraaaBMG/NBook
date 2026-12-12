// NBook book page script (moved out of book.html unchanged).
document.getElementById('hdr').innerHTML = PubUI.header('');
const P = new URLSearchParams(location.search);
const { esc } = PubUI;
let book = null;

function renderBook(b, sampleHtml, opts) {
  book = b;
  document.title = (b.title || 'Ном') + ' — NBook';
  const own = window.NBookUser && window.NBookUser.uid === b.ownerUid;
  let banner = '';
  if (opts.preview) banner = '<div class="pub-banner">Урьдчилан харах. Энэ хуудас хараахан нийтлэгдээгүй, зөвхөн танд харагдана.</div>';
  else if (b.status !== 'published') banner = '<div class="pub-banner">Төлөв: ' + esc(PubUI.STATUS[b.status] || b.status) + (b.moderationNote ? '. Админы тэмдэглэл: ' + esc(b.moderationNote) : '') + '</div>';
  let n = 0;
  const toc = (b.toc || []).map((c, i) => { if (c.kind === 'body') n++; const h = c.kind === 'body' ? n + '. ' + c.title : c.title;
    return '<li>' + (opts.preview ? esc(h) : '<a href="read?id=' + encodeURIComponent(b.id) + '#ch' + i + '">' + esc(h) + '</a>') + '</li>'; }).join('');
  const sample = b.toc && b.toc[b.sampleChapter] ? b.toc[b.sampleChapter].title : '';
  document.getElementById('main').innerHTML = banner
    + '<article class="pub-detail"><div class="pub-detail-cover">' + PubUI.cover(b, 'pub-cover-lg') + '</div><div class="pub-detail-info">'
    + '<h1>' + esc(b.title) + '</h1>'
    + '<p class="pub-by">' + (opts.preview ? esc(b.author || '') : '<a href="author?uid=' + encodeURIComponent(b.ownerUid) + '">' + esc(b.author || 'Зохиолч') + '</a>') + '</p>'
    + '<p class="pub-meta">' + [b.genre, (b.chapterCount || 0) + ' бүлэг', (b.words || 0).toLocaleString('mn-MN') + ' үг', PubUI.fmtDate(b.publishedAt)].filter(Boolean).map(esc).join(' · ') + '</p>'
    + (b.description ? '<p class="pub-desc">' + esc(b.description) + '</p>' : '')
    + '<div class="pub-actions">' + (opts.preview ? '' : '<a class="btn-hero" href="read?id=' + encodeURIComponent(b.id) + '">Унших</a>'
      + '<button type="button" class="btn-ghost" onclick="copyLink()">Холбоос хуулах</button>'
      + (own ? '' : '<button type="button" class="btn-ghost" onclick="reportBook()">Зөрчил мэдээлэх</button>')) + '</div>'
    + '</div></article>'
    + '<section class="pub-section"><h2>Агуулга</h2><ol class="pub-toc">' + toc + '</ol></section>'
    + (sampleHtml ? '<section class="pub-section"><h2>Жишээ бүлэг: ' + esc(sample) + '</h2><div class="pub-sample reader-text">' + sampleHtml + '</div></section>' : '');
  document.getElementById('main').setAttribute('aria-busy', 'false');
}
async function hydrate(root, pubId) {
  for (const fig of root.querySelectorAll('figure[data-img-id]')) {
    const img = fig.querySelector('img'); const d = await NBookPub.getImage(pubId, fig.getAttribute('data-img-id'));
    if (img && d) img.src = d; else fig.remove();
  }
}
function copyLink() {
  const url = location.origin + '/book?id=' + encodeURIComponent(book.id);
  (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => PubUI.toast('Холбоос хуулагдлаа'), () => prompt('Холбоос:', url));
}
async function reportBook() {
  if (!window.NBookUser) { location.href = 'index?auth=required&next=' + encodeURIComponent('book?id=' + book.id); return; }
  const reason = prompt('Ямар зөрчил байна вэ? (зохиогчийн эрх, зохисгүй агуулга г.м.)');
  if (!reason || !reason.trim()) return;
  try { await NBookPub.report(window.NBookUser.uid, book.id, reason.trim()); PubUI.toast('Мэдээлэл илгээгдлээ. Админ шалгана.'); }
  catch (e) { PubUI.toast(PubUI.errText(e)); }
}
(async () => {
  if (P.get('preview') === '1') {
    let pv = null; try { pv = JSON.parse(localStorage.getItem('nbook_preview') || 'null'); } catch (e) {}
    if (!pv) { document.getElementById('main').innerHTML = '<p class="pub-muted">Урьдчилан харах мэдээлэл олдсонгүй. Editor-оос дахин нээнэ үү.</p>'; return; }
    const tmp = document.createElement('div'); tmp.innerHTML = NBookSanitize.html(pv.sampleHtml || '');
    tmp.querySelectorAll('figure[data-img-id] img').forEach((im) => { const d = pv.images && pv.images[im.closest('figure').getAttribute('data-img-id')]; if (d) im.src = d; else im.closest('figure').remove(); });
    renderBook(pv.book, tmp.innerHTML, { preview: true });
    return;
  }
  await PubUI.ready();
  const id = P.get('id') || '';
  try {
    const b = id && await NBookPub.getPublic(id);
    if (!b) { document.getElementById('main').innerHTML = '<div class="pub-empty"><h1>Ном олдсонгүй</h1><p>Холбоос буруу, эсвэл зохиолч номоо нийтлэлээс татсан байна.</p><a class="btn-ghost" href="library">Номын сан руу</a></div>'; return; }
    const ch = await NBookPub.getChapter(id, b.sampleChapter || 0);
    const tmp = document.createElement('div'); tmp.innerHTML = ch ? NBookSanitize.html(ch.content || '') : '';
    await hydrate(tmp, id);
    renderBook(b, tmp.innerHTML, {});
  } catch (e) { document.getElementById('main').innerHTML = '<p class="pub-muted">' + esc(PubUI.errText(e)) + '</p>'; }
})();
