// NBook admin page script (moved out of admin.html unchanged).
document.getElementById('hdr').innerHTML = PubUI.header('');
const { esc } = PubUI;
const ST = { requested: 'Хүсэлт', quoted: 'Үнийн санал өгсөн', confirmed: 'Баталгаажсан', printing: 'Хэвлэгдэж байна', shipped: 'Хүргэлтэнд', done: 'Дууссан', cancelled: 'Цуцлагдсан' };
let tab = 'pending';
const TABS = [['pending', 'Хянах'], ['published', 'Нийтлэгдсэн'], ['removed', 'Хасагдсан'], ['reports', 'Мэдээлэл'], ['orders', 'Хэвлэлийн захиалга']];

function bookRow(b) {
  return '<li class="adm-row"><div class="adm-main"><a href="book?id=' + encodeURIComponent(b.id) + '" target="_blank" rel="noopener"><strong>' + esc(b.title) + '</strong></a>, ' + esc(b.author)
    + '<div class="pub-muted">' + esc(PubUI.VIS[b.visibility] || '') + ', ' + (b.chapterCount || 0) + ' бүлэг, ' + (b.words || 0) + ' үг. Эрхийн баталгаа: ' + (b.rightsConfirmed ? 'тийм' : 'үгүй') + '</div>'
    + (b.moderationNote ? '<div class="pub-note">Тэмдэглэл: ' + esc(b.moderationNote) + '</div>' : '') + '</div><div class="pub-card-actions">'
    + (b.status !== 'published' ? '<button type="button" class="snap-btn snap-btn-primary" onclick="setSt(\'' + esc(b.id) + '\',\'published\')">Зөвшөөрөх</button>' : '')
    + (b.status !== 'removed' ? '<button type="button" class="snap-btn" onclick="setSt(\'' + esc(b.id) + '\',\'removed\',true)">Хасах</button>' : '') + '</div></li>';
}
async function render() {
  const main = document.getElementById('main');
  let body = '';
  try {
    if (tab === 'reports') {
      const r = await NBookPub.listReports();
      body = r.length ? r.map((x) => '<li class="adm-row"><div class="adm-main"><a href="book?id=' + encodeURIComponent(x.pubId) + '" target="_blank" rel="noopener">' + esc(x.pubId) + '</a><div>' + esc(x.reason) + '</div><div class="pub-muted">' + esc(PubUI.fmtDate(x.createdAt)) + '</div></div><div class="pub-card-actions"><button type="button" class="snap-btn" onclick="delReport(\'' + esc(x.id) + '\')">Шийдсэн</button></div></li>').join('') : '<li class="pub-muted">Мэдээлэл алга</li>';
    } else if (tab === 'orders') {
      const o = await NBookPub.listAllOrders();
      body = o.length ? o.map((x) => '<li class="adm-row"><div class="adm-main"><strong>' + esc(x.bookTitle) + '</strong> <span class="pub-badge" data-status="' + esc(x.status) + '">' + esc(ST[x.status] || x.status) + '</span>'
        + '<div class="pub-muted">' + esc([x.spec.size, x.spec.pages + ' хуудас', x.spec.qty + ' ширхэг', x.spec.paper, x.spec.color, x.spec.cover, x.spec.binding, 'нуруу ' + x.spec.spineMm + ' мм'].join(', ')) + '</div>'
        + '<div>' + esc([x.contact.name, x.contact.phone, x.contact.city, x.contact.address].filter(Boolean).join(', ')) + '</div>' + (x.contact.note ? '<div class="pub-muted">' + esc(x.contact.note) + '</div>' : '')
        + (x.quote ? '<div>Санал: ' + esc(x.quote) + '</div>' : '') + '</div>'
        + '<form class="adm-order" onsubmit="saveOrder(event,\'' + esc(x.id) + '\')"><input class="form-input" name="quote" maxlength="200" placeholder="Үнийн санал (хэвлэх газрын)" value="' + esc(x.quote || '') + '" aria-label="Үнийн санал">'
        + '<select class="form-input" name="status" aria-label="Төлөв">' + Object.keys(ST).map((k) => '<option value="' + k + '"' + (k === x.status ? ' selected' : '') + '>' + ST[k] + '</option>').join('') + '</select>'
        + '<input class="form-input" name="note" maxlength="1000" placeholder="Захиалагчид харагдах тэмдэглэл" value="' + esc(x.adminNote || '') + '" aria-label="Тэмдэглэл"><button type="submit" class="snap-btn snap-btn-primary">Хадгалах</button></form></li>').join('') : '<li class="pub-muted">Захиалга алга</li>';
    } else {
      const b = await NBookPub.listByStatus(tab);
      body = b.length ? b.map(bookRow).join('') : '<li class="pub-muted">Хоосон</li>';
    }
  } catch (e) { body = '<li class="pub-muted">' + esc(PubUI.errText(e)) + '</li>'; }
  main.innerHTML = '<h1>Админы хяналт</h1><div class="lib-tabs" role="tablist">' + TABS.map(([k, t]) => '<button type="button" role="tab" class="lib-tab' + (k === tab ? ' active' : '') + '" aria-selected="' + (k === tab) + '" onclick="tab=\'' + k + '\';render()">' + t + '</button>').join('') + '</div><ul class="adm-list">' + body + '</ul>';
  main.setAttribute('aria-busy', 'false');
}
async function setSt(id, status, ask) {
  let note;
  if (ask) { note = prompt('Хасах шалтгаан (зохиолчид харагдана):'); if (note === null) return; }
  try { await NBookPub.setStatus(id, status, note); PubUI.toast('Хадгалагдлаа'); render(); } catch (e) { PubUI.toast(PubUI.errText(e)); }
}
async function delReport(id) { try { await NBookPub.deleteReport(id); render(); } catch (e) { PubUI.toast(PubUI.errText(e)); } }
async function saveOrder(e, id) {
  e.preventDefault(); const f = e.target;
  try { await NBookPub.adminUpdateOrder(id, { status: f.status.value, quote: f.quote.value.trim(), adminNote: f.note.value.trim() }); PubUI.toast('Захиалга шинэчлэгдлээ'); render(); }
  catch (err) { PubUI.toast(PubUI.errText(err)); }
}
(async () => {
  const me = await PubUI.ready();
  if (!me) { location.href = 'index?auth=required&next=admin'; return; }
  if (!(await NBookPub.isAdmin(me.uid))) { document.getElementById('main').innerHTML = '<div class="pub-empty"><h1>Хандах эрхгүй</h1><p>Энэ хуудас зөвхөн админд нээлттэй.</p></div>'; return; }
  render();
})();
