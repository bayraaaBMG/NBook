// NBook — Firestore data access for per-user books/chapters/visual-story assets, exposed to
// the classic (non-module) app scripts as window.NBookStore.
//
// Layout (also see /firestore.rules — every path below is gated to request.auth.uid):
//   users/{uid}/books/{bookId}                        book metadata
//   users/{uid}/books/{bookId}/chapters/{chapterId}    chapter content, one doc each
//   users/{uid}/books/{bookId}/vsAssets/{assetId}      Visual Studio character/location/prop
//   users/{uid}/books/{bookId}/vsStoryboard/{cardId}   Visual Studio storyboard cards
//
// Chapters are separate documents (not one big array field on the book doc) because a
// full-length manuscript's HTML content can run into the hundreds of KB — well past what's
// comfortable bundled into a single Firestore document, and definitely past the 1 MiB/doc
// hard limit if a book has many long chapters. vsAssets/vsStoryboard are additive collections
// introduced alongside the Visual Studio feature — they don't touch the existing books/
// chapters shape at all, so no migration is needed for existing data.
import { db } from './app.js';
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc,
  query, orderBy, limit, writeBatch, serverTimestamp, runTransaction, getCountFromServer
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

function booksCol(uid) { return collection(db, 'users', uid, 'books'); }
function bookDoc(uid, bookId) { return doc(db, 'users', uid, 'books', bookId); }
function chaptersCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'chapters'); }
function chapterDoc(uid, bookId, chapterId) { return doc(db, 'users', uid, 'books', bookId, 'chapters', String(chapterId)); }
function vsAssetsCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'vsAssets'); }
function vsAssetDoc(uid, bookId, assetId) { return doc(db, 'users', uid, 'books', bookId, 'vsAssets', String(assetId)); }
function vsStoryboardCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'vsStoryboard'); }
function vsStoryboardDoc(uid, bookId, cardId) { return doc(db, 'users', uid, 'books', bookId, 'vsStoryboard', String(cardId)); }
function versionsCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'versions'); }
function versionDoc(uid, bookId, vid) { return doc(db, 'users', uid, 'books', bookId, 'versions', String(vid)); }
function partsCol(uid, bookId, vid) { return collection(db, 'users', uid, 'books', bookId, 'versions', String(vid), 'parts'); }
function imagesCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'images'); }

// Firestore caps a batch at 500 writes; stay well under it so very long books (hundreds of
// chapters + versions + parts) still delete completely, one committed chunk at a time.
const BATCH_LIMIT = 450;
async function deleteRefsChunked(refs) {
  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs.slice(i, i + BATCH_LIMIT).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

async function listBooks(uid) {
  const snap = await getDocs(query(booksCol(uid), orderBy('updatedAt', 'desc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function createBook(uid, meta) {
  const ref = doc(booksCol(uid)); // Firestore auto-id
  await setDoc(ref, {
    title: meta.title || 'Шинэ ном',
    author: meta.author || 'Зохиолч нэр',
    genre: meta.genre || 'Роман',
    goal: meta.goal || 500,
    description: meta.description || '',
    totalWords: 0,
    chapterCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

async function saveBookMeta(uid, bookId, meta) {
  await setDoc(bookDoc(uid, bookId), { ...meta, updatedAt: serverTimestamp() }, { merge: true });
}

// Deletes the book and everything under it. Children go first and the book document last, so
// an interrupted delete leaves the book listed (and retryable) instead of orphaning data.
async function deleteBook(uid, bookId) {
  const [chSnap, assetSnap, cardSnap, verSnap, imgSnap] = await Promise.all([
    getDocs(chaptersCol(uid, bookId)),
    getDocs(vsAssetsCol(uid, bookId)),
    getDocs(vsStoryboardCol(uid, bookId)),
    getDocs(versionsCol(uid, bookId)),
    getDocs(imagesCol(uid, bookId)),
  ]);
  const partSnaps = await Promise.all(verSnap.docs.map((d) => getDocs(partsCol(uid, bookId, d.id))));
  const refs = [];
  partSnaps.forEach((ps) => ps.docs.forEach((d) => refs.push(d.ref)));
  verSnap.docs.forEach((d) => refs.push(d.ref));
  chSnap.docs.forEach((d) => refs.push(d.ref));
  assetSnap.docs.forEach((d) => refs.push(d.ref));
  cardSnap.docs.forEach((d) => refs.push(d.ref));
  imgSnap.docs.forEach((d) => refs.push(d.ref));
  await deleteRefsChunked(refs);
  await deleteDoc(bookDoc(uid, bookId));
  return refs.length + 1;
}

// ── CLOUD VERSION HISTORY ──
// versions/{vid} holds metadata only; the book snapshot is JSON split across versions/{vid}/parts
// so a long book never hits Firestore's 1 MiB document limit (300k chars ≤ ~900 KB in UTF-8
// for Cyrillic). Parts are written before the metadata, so a half-written version is never listed.
const PART_CHARS = 300000;
async function saveVersion(uid, bookId, v) {
  const ref = doc(versionsCol(uid, bookId));
  const payload = JSON.stringify({ chapters: v.chapters || [], bookSettings: v.bookSettings || null });
  const parts = [];
  for (let i = 0; i < payload.length; i += PART_CHARS) parts.push(payload.slice(i, i + PART_CHARS));
  if (!parts.length) parts.push('');
  for (let i = 0; i < parts.length; i++) {
    await setDoc(doc(partsCol(uid, bookId, ref.id), String(i).padStart(4, '0')), { i, data: parts[i] });
  }
  await setDoc(ref, {
    label: String(v.label || '').slice(0, 200),
    kind: String(v.kind || 'manual').slice(0, 32),
    title: String(v.title || '').slice(0, 300),
    totalWords: Number(v.totalWords) || 0,
    chapterCount: (v.chapters || []).length,
    parts: parts.length,
    chars: payload.length,
    createdAt: serverTimestamp(),
    clientTs: Date.now()
  });
  return ref.id;
}
async function listVersions(uid, bookId, max) {
  const snap = await getDocs(query(versionsCol(uid, bookId), orderBy('clientTs', 'desc'), limit(max || 50)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function getVersion(uid, bookId, vid) {
  const meta = await getDoc(versionDoc(uid, bookId, vid));
  if (!meta.exists()) return null;
  const ps = await getDocs(query(partsCol(uid, bookId, vid), orderBy('i', 'asc')));
  const m = meta.data();
  if (ps.size !== m.parts) throw Object.assign(new Error('version incomplete'), { code: 'nbook/version-incomplete' });
  const data = JSON.parse(ps.docs.map((d) => d.data().data).join(''));
  return { id: meta.id, ...m, chapters: data.chapters || [], bookSettings: data.bookSettings || null };
}
async function deleteVersion(uid, bookId, vid) {
  const ps = await getDocs(partsCol(uid, bookId, vid));
  await deleteRefsChunked([versionDoc(uid, bookId, vid), ...ps.docs.map((d) => d.ref)]);
}

async function listChapters(uid, bookId) {
  const snap = await getDocs(query(chaptersCol(uid, bookId), orderBy('order', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Every content save bumps an integer `rev` on the chapter doc inside a transaction. The
// caller passes the rev its copy was loaded at (chapter.rev); if the server has moved on —
// another device or tab saved in between — the write is refused with code 'nbook/conflict'
// instead of silently overwriting the newer text. opts.force skips the check (used only for
// explicit user actions such as "keep my version" or restoring a backup/version).
// Resolves to the new rev. Needs a network connection (transactions don't queue offline);
// callers keep a local draft until this succeeds.
async function saveChapter(uid, bookId, chapter, order, opts) {
  const ref = chapterDoc(uid, bookId, chapter.id);
  const force = !!(opts && opts.force);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const serverRev = snap.exists() ? (snap.data().rev || 0) : 0;
    const baseRev = chapter.rev || 0;
    if (!force && snap.exists() && serverRev !== baseRev) {
      const err = new Error('chapter changed on another device');
      err.code = 'nbook/conflict';
      err.server = { id: snap.id, ...snap.data() };
      throw err;
    }
    const rev = serverRev + 1;
    tx.set(ref, {
      title: chapter.title || '',
      content: chapter.content || '',
      words: chapter.words || 0,
      order: order !== undefined ? order : 0,
      rev,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return rev;
  });
}

async function getChapter(uid, bookId, chapterId) {
  const snap = await getDoc(chapterDoc(uid, bookId, chapterId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function getBook(uid, bookId) {
  const snap = await getDoc(bookDoc(uid, bookId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function deleteChapterDoc(uid, bookId, chapterId) {
  await deleteDoc(chapterDoc(uid, bookId, chapterId));
}

// Re-stamps the `order` field on every chapter to match orderedIds' sequence —
// used after a delete (indices shift) or a drag-and-drop reorder.
async function reorderChapters(uid, bookId, orderedIds) {
  const batch = writeBatch(db);
  orderedIds.forEach((id, idx) => {
    batch.set(chapterDoc(uid, bookId, id), { order: idx, updatedAt: serverTimestamp() }, { merge: true });
  });
  await batch.commit();
}

// ── VISUAL STUDIO: characters / locations / props ──
async function listVsAssets(uid, bookId) {
  const snap = await getDocs(query(vsAssetsCol(uid, bookId), orderBy('order', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function saveVsAsset(uid, bookId, asset, order) {
  await setDoc(vsAssetDoc(uid, bookId, asset.id), {
    type: asset.type || 'character',
    name: asset.name || '',
    description: asset.description || '',
    imageUrl: asset.imageUrl || '',
    imagePath: asset.imagePath || '',
    tripoModelUrl: asset.tripoModelUrl || '',
    tripoTaskId: asset.tripoTaskId || '',
    order: order !== undefined ? order : (asset.order || 0),
    updatedAt: serverTimestamp()
  }, { merge: true });
}
async function deleteVsAsset(uid, bookId, assetId) {
  await deleteDoc(vsAssetDoc(uid, bookId, assetId));
}

// ── VISUAL STUDIO: storyboard ──
async function listStoryboard(uid, bookId) {
  const snap = await getDocs(query(vsStoryboardCol(uid, bookId), orderBy('order', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function saveStoryboardCard(uid, bookId, card, order) {
  await setDoc(vsStoryboardDoc(uid, bookId, card.id), {
    title: card.title || '',
    dialogue: card.dialogue || '',
    notes: card.notes || '',
    imageUrl: card.imageUrl || '',
    imagePath: card.imagePath || '',
    order: order !== undefined ? order : (card.order || 0),
    updatedAt: serverTimestamp()
  }, { merge: true });
}
async function deleteStoryboardCard(uid, bookId, cardId) {
  await deleteDoc(vsStoryboardDoc(uid, bookId, cardId));
}
async function reorderStoryboard(uid, bookId, orderedIds) {
  const batch = writeBatch(db);
  orderedIds.forEach((id, idx) => {
    batch.set(vsStoryboardDoc(uid, bookId, id), { order: idx, updatedAt: serverTimestamp() }, { merge: true });
  });
  await batch.commit();
}

// Free image storage (no Firebase Storage / Blaze): one compressed data URL per document.
async function saveImage(uid, bookId, imgId, dataUrl) {
  if (!/^data:image\/(webp|jpeg|png);base64,/.test(dataUrl) || dataUrl.length > 1000000) throw new Error('nbook/image-too-big');
  await setDoc(doc(imagesCol(uid, bookId), String(imgId)), { data: dataUrl, createdAt: serverTimestamp() });
}
async function countImages(uid, bookId) {
  return (await getCountFromServer(imagesCol(uid, bookId))).data().count;
}
// Ids + creation time of every stored image (downloads the images; used only by the manual cleanup).
async function listImages(uid, bookId) {
  const s = await getDocs(imagesCol(uid, bookId));
  return s.docs.map((d) => ({ id: d.id, createdAt: d.data().createdAt && d.data().createdAt.toMillis ? d.data().createdAt.toMillis() : 0, data: d.data().data }));
}
async function deleteImageDoc(uid, bookId, imgId) { await deleteDoc(doc(imagesCol(uid, bookId), String(imgId))); }

// Story notes (characters, places, events, notes): one JSON doc per user, mirrored in localStorage.
async function getNotesDoc(uid) {
  const s = await getDoc(doc(db, 'users', uid, 'private', 'notes'));
  return s.exists() ? s.data() : null;
}
async function saveNotesDoc(uid, json, updatedAt) {
  await setDoc(doc(db, 'users', uid, 'private', 'notes'), { json: String(json), updatedAt: Number(updatedAt) || Date.now() });
}

async function getImage(uid, bookId, imgId) {
  const snap = await getDoc(doc(imagesCol(uid, bookId), String(imgId)));
  return snap.exists() ? snap.data().data : null;
}

const api = {
  saveImage, getImage, countImages, listImages, deleteImageDoc, getNotesDoc, saveNotesDoc,
  listBooks, createBook, saveBookMeta, deleteBook,
  listChapters, saveChapter, getChapter, getBook, deleteChapterDoc, reorderChapters,
  saveVersion, listVersions, getVersion, deleteVersion,
  listVsAssets, saveVsAsset, deleteVsAsset,
  listStoryboard, saveStoryboardCard, deleteStoryboardCard, reorderStoryboard
};
if (!window.NBOOK_DEMO) window.NBookStore = api; // demo mode uses src/services/demo/demo-store.js instead
export default api;
