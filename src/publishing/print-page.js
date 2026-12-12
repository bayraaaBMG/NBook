// NBook print page script (moved out of print.html unchanged).
document.getElementById('hdr').innerHTML = PubUI.header('print');
const { esc } = PubUI;
const SIZES = { A4: [210, 297], A5: [148, 210], B5: [176, 250] };
const WPP = { A4: 480, B5: 340, A5: 250 };              // words per page at ~11pt body text
const PAPER = { offset70: [70, 0.088], offset80: [80, 0.1], cream80: [80, 0.11], offset100: [100, 0.122] }; // g/m², mm per leaf
const L = { bw: 'Хар цагаан', color: 'Өнгөт', soft: 'Зөөлөн хавтас', hard: 'Хатуу хавтас', matte: 'Царцмал', gloss: 'Гялгар', perfect: 'Наалт', sewn: 'Оёдол', saddle: 'Төмөр үдээс', spiral: 'Спираль',
  offset70: 'Офсет 70 г/м²', offset80: 'Офсет 80 г/м²', cream80: 'Шаргал 80 г/м²', offset100: 'Офсет 100 г/м²' };
const ST = { requested: 'Хүсэлт илгээсэн', quoted: 'Үнийн санал ирсэн', confirmed: 'Баталгаажсан', printing: 'Хэвлэгдэж байна', shipped: 'Хүргэлтэнд гарсан', done: 'Дууссан', cancelled: 'Цуцлагдсан' };
let books = [], spec = null;
const $ = (id) => document.getElementById(id);

function calc() {
  const size = $('pcSize').value, [w, h] = SIZES[size];
  const [gsm, leaf] = PAPER[$('pcPaper').value];
  const words = Math.max(0, +$('pcWords').value || 0);
  let pages = +$('pcPages').value || (Math.ceil(words / WPP[size]) + 6); // + title, copyright, TOC pages
  pages = Math.max(4, Math.ceil(pages / 4) * 4);
  const qty = Math.max(1, Math.min(100000, +$('pcQty').value || 1));
  const hard = $('pcCover').value === 'hard', bind = $('pcBind').value;
  const leaves = pages / 2;
  const spine = bind === 'saddle' || bind === 'spiral' ? 0 : Math.round((leaves * leaf + (hard ? 4 : 0.5)) * 10) / 10;
  const coverW = hard ? 2 * w + spine + 2 * 18 : 2 * w + spine + 6, coverH = hard ? h + 36 : h + 6;
  const grams = leaves * (w * h / 1e6) * gsm + (hard ? 220 : 2 * (w * h / 1e6) * 300);
  spec = { size, w, h, pages, words, paper: $('pcPaper').value, color: $('pcColor').value, cover: $('pcCover').value, finish: $('pcFinish').value, binding: bind, qty, spineMm: spine, coverMm: [Math.round(coverW), Math.round(coverH)] };
  const rows = [['Хуудас', pages + ' (' + leaves + ' хуудас цаас)'], ['Нурууны зузаан', spine ? spine + ' мм' : 'Нуруугүй'], ['Хавтасны дэлгэмэл (тайралтын нөөцтэй)', spec.coverMm.join(' × ') + ' мм'],
    ['Нэг номын жин', Math.round(grams) + ' г орчим'], ['Нийт жин', Math.round(grams * qty / 100) / 10 + ' кг орчим'], ['Үнэ', 'Хэвлэх газрын үнийн санал ирсний дараа']];
  $('pcOut').innerHTML = rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
  const warn = [];
  if (bind === 'saddle' && pages > 64) warn.push('Төмөр үдээс 64-өөс дээш хуудастай номд тохиромжгүй. Наалт эсвэл оёдол сонгоно уу.');
  if (bind === 'perfect' && pages < 48) warn.push('Наалт 48-аас цөөн хуудастай номд сул барина. Төмөр үдээс илүү тохиромжтой.');
  if (bind === 'spiral' && hard) warn.push('Спираль үдэлтэд хатуу хавтас ихэвчлэн хэрэглэгддэггүй.');
  if (!+$('pcPages').value && words) warn.push('Хуудсыг үгийн тооноос ойролцоогоор бодсон. Эцсийн PDF-ийн хуудсыг оруулбал нарийн болно.');
  $('pcWarn').innerHTML = warn.map((t) => '<li>' + esc(t) + '</li>').join('');
}
function useBook() {
  const b = books.find((x) => x.id === $('pcBook').value);
  if (b) { $('pcWords').value = b.totalWords || 0; if (b.pageSetup && SIZES[b.pageSetup.size]) $('pcSize').value = b.pageSetup.size; }
  calc();
}
async function sendOrder(e) {
  e.preventDefault(); calc();
  const b = books.find((x) => x.id === $('pcBook').value);
  $('oSubmit').disabled = true;
  try {
    await NBookPub.createOrder(window.NBookUser.uid, { bookId: b ? b.id : '', bookTitle: b ? b.title : 'Гараар оруулсан', spec,
      contact: { name: $('oName').value.trim(), phone: $('oPhone').value.trim(), city: $('oCity').value.trim(), address: $('oAddr').value.trim(), note: $('oNote').value.trim() } });
    PubUI.toast('Хүсэлт илгээгдлээ'); $('orderForm').reset(); loadOrders();
  } catch (err) { PubUI.toast(PubUI.errText(err)); }
  finally { $('oSubmit').disabled = false; }
}
async function setOrder(id, status) {
  if (status === 'cancelled' && !confirm('Захиалгыг цуцлах уу?')) return;
  try { await NBookPub.setOrderStatus(id, status); loadOrders(); } catch (err) { PubUI.toast(PubUI.errText(err)); }
}
async function loadOrders() {
  try {
    const list = await NBookPub.listMyOrders(window.NBookUser.uid);
    $('myOrders').innerHTML = list.length ? list.map((o) => '<li class="pc-order"><div><strong>' + esc(o.bookTitle) + '</strong>, ' + esc(o.spec.size) + ', ' + esc(o.spec.pages) + ' хуудас, ' + esc(o.spec.qty) + ' ширхэг</div>'
      + '<div class="pub-badge" data-status="' + esc(o.status) + '">' + esc(ST[o.status] || o.status) + '</div>'
      + (o.quote ? '<div>Хэвлэх газрын үнийн санал: <strong>' + esc(o.quote) + '</strong></div>' : '')
      + (o.adminNote ? '<div class="pub-muted">' + esc(o.adminNote) + '</div>' : '')
      + '<div class="pub-card-actions">' + (o.status === 'quoted' ? '<button type="button" class="snap-btn snap-btn-primary" onclick="setOrder(\'' + esc(o.id) + '\',\'confirmed\')">Санал зөвшөөрөх</button>' : '')
      + (o.status === 'requested' || o.status === 'quoted' ? '<button type="button" class="snap-btn" onclick="setOrder(\'' + esc(o.id) + '\',\'cancelled\')">Цуцлах</button>' : '') + '</div></li>').join('')
      : '<li class="pub-muted">Захиалга алга</li>';
  } catch (err) { $('myOrders').innerHTML = '<li class="pub-muted">' + esc(PubUI.errText(err)) + '</li>'; }
}
calc();
(async () => {
  const me = await PubUI.ready();
  if (!me) { $('orderGate').innerHTML = '<p class="pub-muted">Захиалгын хүсэлт илгээхийн тулд <a href="index?auth=required&next=print">нэвтэрнэ үү</a>.</p>'; $('myOrders').innerHTML = ''; return; }
  $('orderForm').hidden = false;
  if (me.displayName) $('oName').value = me.displayName;
  const wait = () => new Promise((r) => { const t = () => (window.NBookStore ? r() : setTimeout(t, 30)); t(); });
  await wait();
  try {
    books = await window.NBookStore.listBooks(me.uid);
    $('pcBook').innerHTML += books.map((b) => '<option value="' + esc(b.id) + '">' + esc(b.title || 'Нэргүй ном') + '</option>').join('');
    const want = new URLSearchParams(location.search).get('book');
    if (want && books.some((b) => b.id === want)) { $('pcBook').value = want; useBook(); }
  } catch (e) {}
  loadOrders();
})();
