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
import { db } from './firebase.js';
import {
  collection, doc, getDocs, setDoc, deleteDoc,
  query, orderBy, writeBatch, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

function booksCol(uid) { return collection(db, 'users', uid, 'books'); }
function bookDoc(uid, bookId) { return doc(db, 'users', uid, 'books', bookId); }
function chaptersCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'chapters'); }
function chapterDoc(uid, bookId, chapterId) { return doc(db, 'users', uid, 'books', bookId, 'chapters', String(chapterId)); }
function vsAssetsCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'vsAssets'); }
function vsAssetDoc(uid, bookId, assetId) { return doc(db, 'users', uid, 'books', bookId, 'vsAssets', String(assetId)); }
function vsStoryboardCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'vsStoryboard'); }
function vsStoryboardDoc(uid, bookId, cardId) { return doc(db, 'users', uid, 'books', bookId, 'vsStoryboard', String(cardId)); }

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

async function deleteBook(uid, bookId) {
  const [chSnap, assetSnap, cardSnap] = await Promise.all([
    getDocs(chaptersCol(uid, bookId)),
    getDocs(vsAssetsCol(uid, bookId)),
    getDocs(vsStoryboardCol(uid, bookId)),
  ]);
  const batch = writeBatch(db);
  chSnap.docs.forEach((d) => batch.delete(d.ref));
  assetSnap.docs.forEach((d) => batch.delete(d.ref));
  cardSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(bookDoc(uid, bookId));
  await batch.commit();
}

async function listChapters(uid, bookId) {
  const snap = await getDocs(query(chaptersCol(uid, bookId), orderBy('order', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function saveChapter(uid, bookId, chapter, order) {
  await setDoc(chapterDoc(uid, bookId, chapter.id), {
    title: chapter.title || '',
    content: chapter.content || '',
    words: chapter.words || 0,
    order: order !== undefined ? order : 0,
    updatedAt: serverTimestamp()
  }, { merge: true });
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

const api = {
  listBooks, createBook, saveBookMeta, deleteBook,
  listChapters, saveChapter, deleteChapterDoc, reorderChapters,
  listVsAssets, saveVsAsset, deleteVsAsset,
  listStoryboard, saveStoryboardCard, deleteStoryboardCard, reorderStoryboard
};
window.NBookStore = api;
export default api;
