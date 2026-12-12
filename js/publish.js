// NBook — publishing, author profiles, reading progress, moderation and print-order requests,
// exposed to classic scripts as window.NBookPub. All access rules live in /firestore.rules:
//   publicBooks/{pubId}(+/chapters, /images)  copy of a book; unlisted = link only,
//                                             public = listed after admin approval
//   authors/{uid}                             public profile
//   users/{uid}/reading/{pubId}               reader position + bookmarks (private)
//   reports/{id}, printOrders/{id}, admins/{uid}
// Queries use equality filters only, so no composite index has to be deployed.
import { db } from './firebase.js';
import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, limit, serverTimestamp, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

const pubDoc = (id) => doc(db, 'publicBooks', String(id));
const pubChapters = (id) => collection(db, 'publicBooks', String(id), 'chapters');
const pubImages = (id) => collection(db, 'publicBooks', String(id), 'images');
const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
const withId = (d) => ({ id: d.id, ...d.data() });
const byNewest = (a, b) => ms(b.publishedAt || b.updatedAt || b.createdAt) - ms(a.publishedAt || a.updatedAt || a.createdAt);

async function getPublic(pubId) {
  try { const s = await getDoc(pubDoc(pubId)); return s.exists() ? { id: s.id, ...s.data() } : null; }
  catch (e) { if (e && e.code === 'permission-denied') return null; throw e; }
}

// Publishes (or republishes) a copy of the book. src: { pubId?, bookId, visibility, title, author,
// description, genre, cover:{bg,bg2,icon}, sampleChapter, chapters:[{title,content,kind,words}],
// images: {id: dataUrl} }. Public books go to review (pending); unlisted ones go live at once.
async function publishBook(uid, src) {
  const pubId = src.pubId || doc(collection(db, 'publicBooks')).id;
  const prev = src.pubId ? await getPublic(pubId) : null;
  if (prev && prev.ownerUid !== uid) throw Object.assign(new Error('not owner'), { code: 'nbook/not-owner' });
  if (prev && prev.status === 'removed') throw Object.assign(new Error('removed'), { code: 'nbook/removed' });
  const data = {
    ownerUid: uid, sourceBookId: String(src.bookId || ''),
    title: String(src.title || 'Нэргүй ном').slice(0, 300), author: String(src.author || '').slice(0, 200),
    description: String(src.description || '').slice(0, 3000), genre: String(src.genre || '').slice(0, 100),
    visibility: src.visibility === 'public' ? 'public' : 'unlisted',
    status: src.visibility === 'public' ? 'pending' : 'published',
    rightsConfirmed: src.rightsConfirmed === true,
    toc: src.chapters.map((c) => ({ title: String(c.title || '').slice(0, 300), kind: c.kind || 'body', words: Number(c.words) || 0 })),
    sampleChapter: Math.max(0, Math.min(src.chapters.length - 1, Number(src.sampleChapter) || 0)),
    chapterCount: src.chapters.length, words: src.chapters.reduce((s, c) => s + (Number(c.words) || 0), 0),
    coverBg: String((src.cover && src.cover.bg) || '#234d3f').slice(0, 40), coverBg2: String((src.cover && src.cover.bg2) || '#1a3a2f').slice(0, 40),
    coverIcon: String((src.cover && src.cover.icon) || '').slice(0, 8),
    publishedAt: prev && prev.publishedAt ? prev.publishedAt : serverTimestamp(), updatedAt: serverTimestamp(),
  };
  if (prev && 'moderationNote' in prev) data.moderationNote = prev.moderationNote;
  await setDoc(pubDoc(pubId), data);
  const keep = new Set();
  for (let i = 0; i < src.chapters.length; i++) {
    const c = src.chapters[i]; const id = 'c' + String(i).padStart(4, '0'); keep.add(id);
    await setDoc(doc(pubChapters(pubId), id), { title: String(c.title || '').slice(0, 300), content: String(c.content || ''), order: i, kind: c.kind || 'body' });
  }
  const imgIds = Object.keys(src.images || {});
  for (const id of imgIds) await setDoc(doc(pubImages(pubId), id), { data: src.images[id] });
  if (prev) {
    const [oldCh, oldImg] = await Promise.all([getDocs(pubChapters(pubId)), getDocs(pubImages(pubId))]);
    const stale = oldCh.docs.filter((d) => !keep.has(d.id)).concat(oldImg.docs.filter((d) => !imgIds.includes(d.id)));
    for (let i = 0; i < stale.length; i += 400) { const b = writeBatch(db); stale.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
  }
  return { pubId, status: data.status };
}
async function withdraw(pubId) { await updateDoc(pubDoc(pubId), { status: 'withdrawn', updatedAt: serverTimestamp() }); }
async function unpublish(pubId) {
  const [ch, im] = await Promise.all([getDocs(pubChapters(pubId)), getDocs(pubImages(pubId))]);
  const refs = ch.docs.concat(im.docs).map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit(); }
  await deleteDoc(pubDoc(pubId));
}
async function getChapters(pubId) {
  const s = await getDocs(pubChapters(pubId));
  return s.docs.map(withId).sort((a, b) => a.order - b.order);
}
async function getChapter(pubId, n) {
  const s = await getDoc(doc(pubChapters(pubId), 'c' + String(n).padStart(4, '0')));
  return s.exists() ? withId(s) : null;
}
async function getImage(pubId, imgId) {
  try { const s = await getDoc(doc(pubImages(pubId), String(imgId))); return s.exists() ? s.data().data : null; } catch (e) { return null; }
}
async function listPublic(max) {
  const s = await getDocs(query(collection(db, 'publicBooks'), where('status', '==', 'published'), where('visibility', '==', 'public'), limit(max || 60)));
  return s.docs.map(withId).sort(byNewest);
}
async function listByAuthor(uid, ownerView) {
  const q = ownerView
    ? query(collection(db, 'publicBooks'), where('ownerUid', '==', uid))
    : query(collection(db, 'publicBooks'), where('ownerUid', '==', uid), where('status', '==', 'published'), where('visibility', '==', 'public'));
  return (await getDocs(q)).docs.map(withId).sort(byNewest);
}

// ── profiles ──
async function getProfile(uid) { const s = await getDoc(doc(db, 'authors', String(uid))); return s.exists() ? s.data() : null; }
async function saveProfile(uid, p) {
  const website = String(p.website || '').trim();
  await setDoc(doc(db, 'authors', uid), {
    displayName: String(p.displayName || '').trim().slice(0, 80), bio: String(p.bio || '').slice(0, 2000),
    website: /^https:\/\//.test(website) ? website.slice(0, 200) : '', updatedAt: serverTimestamp(),
  });
}

// ── reading progress / bookmarks ──
const readingDoc = (uid, pubId) => doc(db, 'users', uid, 'reading', String(pubId));
async function getReading(uid, pubId) { const s = await getDoc(readingDoc(uid, pubId)); return s.exists() ? s.data() : null; }
async function saveReading(uid, pubId, r) { await setDoc(readingDoc(uid, pubId), { pos: r.pos || null, bookmarks: (r.bookmarks || []).slice(0, 200), updatedAt: serverTimestamp() }); }

// ── moderation ──
async function isAdmin(uid) { try { return (await getDoc(doc(db, 'admins', uid))).exists(); } catch (e) { return false; } }
async function listByStatus(status) { return (await getDocs(query(collection(db, 'publicBooks'), where('status', '==', status), limit(200)))).docs.map(withId).sort(byNewest); }
async function setStatus(pubId, status, note) {
  const u = { status, updatedAt: serverTimestamp() };
  if (note !== undefined) u.moderationNote = String(note).slice(0, 1000);
  await updateDoc(pubDoc(pubId), u);
}
async function report(uid, pubId, reason) { await addDoc(collection(db, 'reports'), { pubId: String(pubId), reason: String(reason).slice(0, 1000), by: uid, createdAt: serverTimestamp() }); }
async function listReports() { return (await getDocs(query(collection(db, 'reports'), limit(200)))).docs.map(withId).sort(byNewest); }
async function deleteReport(id) { await deleteDoc(doc(db, 'reports', id)); }

// ── print orders ──
async function createOrder(uid, o) {
  const r = await addDoc(collection(db, 'printOrders'), {
    ownerUid: uid, bookId: String(o.bookId || ''), bookTitle: String(o.bookTitle || '').slice(0, 300),
    spec: o.spec, contact: o.contact, status: 'requested', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return r.id;
}
async function listMyOrders(uid) { return (await getDocs(query(collection(db, 'printOrders'), where('ownerUid', '==', uid)))).docs.map(withId).sort(byNewest); }
async function listAllOrders() { return (await getDocs(query(collection(db, 'printOrders'), limit(300)))).docs.map(withId).sort(byNewest); }
async function setOrderStatus(id, status) { await updateDoc(doc(db, 'printOrders', id), { status, updatedAt: serverTimestamp() }); }
async function adminUpdateOrder(id, u) {
  const d = { updatedAt: serverTimestamp() };
  if (u.status) d.status = u.status;
  if (u.quote !== undefined) d.quote = String(u.quote).slice(0, 200);
  if (u.adminNote !== undefined) d.adminNote = String(u.adminNote).slice(0, 1000);
  await updateDoc(doc(db, 'printOrders', id), d);
}

const api = {
  publishBook, withdraw, unpublish, getPublic, getChapters, getChapter, getImage, listPublic, listByAuthor,
  getProfile, saveProfile, getReading, saveReading,
  isAdmin, listByStatus, setStatus, report, listReports, deleteReport,
  createOrder, listMyOrders, listAllOrders, setOrderStatus, adminUpdateOrder,
};
window.NBookPub = api;
window.dispatchEvent(new Event('nbook-pub-ready'));
export default api;
