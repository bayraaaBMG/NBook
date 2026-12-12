// NBook author page script (moved out of author.html unchanged).
document.getElementById('hdr').innerHTML = PubUI.header('author');
const { esc } = PubUI;
let uid = new URLSearchParams(location.search).get('uid') || '';

function card(b, own) {
  return '<li class="pub-card"><a href="book?id=' + encodeURIComponent(b.id) + '">' + PubUI.cover(b) + '<span class="pub-card-title">' + esc(b.title) + '</span></a>'
    + (own ? '<span class="pub-badge" data-status="' + esc(b.status) + '">' + esc(PubUI.STATUS[b.status] || b.status) + ', ' + esc(PubUI.VIS[b.visibility] || '') + '</span>'
      + (b.moderationNote ? '<span class="pub-note">Админ: ' + esc(b.moderationNote) + '</span>' : '')
      + '<span class="pub-card-actions">' + (b.status !== 'withdrawn' && b.status !== 'removed' ? '<button type="button" class="snap-btn" onclick="withdrawBook(\'' + esc(b.id) + '\')">Буцаан татах</button>' : '')
      + '<button type="button" class="snap-btn" onclick="deletePub(\'' + esc(b.id) + '\')">Устгах</button></span>' : '')
    + '</li>';
}
async function render() {
  const me = window.NBookUser;
  const own = !!me && me.uid === uid;
  const [prof, books, admin] = await Promise.all([
    NBookPub.getProfile(uid).catch(() => null),
    NBookPub.listByAuthor(uid, own).catch((e) => { if (own) throw e; return []; }),
    own ? NBookPub.isAdmin(uid) : false,
  ]);
  const name = (prof && prof.displayName) || (own ? (me.displayName || '') : '') || (books[0] && books[0].author) || 'Зохиолч';
  document.title = name + ' — NBook';
  let html = '<section class="pub-profile"><h1>' + esc(name) + '</h1>'
    + (prof && prof.bio ? '<p class="pub-desc">' + esc(prof.bio) + '</p>' : (own ? '<p class="pub-muted">Танилцуулгаа нэмээрэй. Уншигчид таны номын хуудаснаас энд орно.</p>' : ''))
    + (prof && prof.website ? '<p><a href="' + esc(prof.website) + '" rel="noopener noreferrer nofollow" target="_blank">' + esc(prof.website.replace(/^https:\/\//, '')) + '</a></p>' : '')
    + (admin ? '<p><a class="btn-ghost" href="admin">Админы хяналт</a></p>' : '') + '</section>';
  if (own) html += '<details class="pub-edit"' + (prof ? '' : ' open') + '><summary>Профайл засах</summary><form onsubmit="saveProf(event)">'
    + '<label class="note-form-lbl" for="pfName">Нэр</label><input id="pfName" class="form-input" maxlength="80" required value="' + esc(name === 'Зохиолч' ? '' : name) + '">'
    + '<label class="note-form-lbl" for="pfBio">Танилцуулга</label><textarea id="pfBio" class="form-input" rows="4" maxlength="2000">' + esc(prof ? prof.bio : '') + '</textarea>'
    + '<label class="note-form-lbl" for="pfWeb">Вэб хуудас <span>(https://, заавал биш)</span></label><input id="pfWeb" class="form-input" maxlength="200" pattern="https://.*" value="' + esc(prof ? prof.website : '') + '">'
    + '<button type="submit" class="form-btn">Хадгалах</button></form></details>';
  html += '<section class="pub-section"><h2>' + (own ? 'Миний нийтлэлүүд' : 'Нийтэлсэн номууд') + '</h2>'
    + (books.length ? '<ul class="pub-grid">' + books.map((b) => card(b, own)).join('') + '</ul>'
      : '<p class="pub-muted">' + (own ? 'Нийтэлсэн ном алга. Editor дээр "Хэрэгсэл → Ном нийтлэх"-ээр нийтэлнэ.' : 'Нийтэд нээлттэй ном алга.') + '</p>') + '</section>';
  document.getElementById('main').innerHTML = html;
  document.getElementById('main').setAttribute('aria-busy', 'false');
}
async function saveProf(e) {
  e.preventDefault();
  try { await NBookPub.saveProfile(uid, { displayName: pfName.value, bio: pfBio.value, website: pfWeb.value }); PubUI.toast('Профайл хадгалагдлаа'); render(); }
  catch (err) { PubUI.toast(PubUI.errText(err)); }
}
async function withdrawBook(id) {
  if (!confirm('Энэ номыг нийтлэлээс буцаан татах уу? Уншигчид дахин нээж чадахгүй. Дараа нь editor-оос дахин нийтэлж болно.')) return;
  try { await NBookPub.withdraw(id); PubUI.toast('Буцаан татлаа'); render(); } catch (err) { PubUI.toast(PubUI.errText(err)); }
}
async function deletePub(id) {
  if (!confirm('Нийтэлсэн хуулбарыг бүр устгах уу? Таны editor дахь эх ном хэвээр үлдэнэ.')) return;
  try { await NBookPub.unpublish(id); PubUI.toast('Нийтлэл устгагдлаа'); render(); } catch (err) { PubUI.toast(PubUI.errText(err)); }
}
(async () => {
  const me = await PubUI.ready();
  if (!uid) { if (!me) { location.href = 'index?auth=required&next=author'; return; } uid = me.uid; }
  try { await render(); } catch (e) { document.getElementById('main').innerHTML = '<p class="pub-muted">' + esc(PubUI.errText(e)) + '</p>'; }
})();
