// NBook — Firestore data access for per-user books/chapters, exposed to the
// classic (non-module) app scripts as window.NBookStore.
//
// Layout (also see /firestore.rules — every path below is gated to request.auth.uid):
//   users/{uid}/books/{bookId}                      book metadata
//   users/{uid}/books/{bookId}/chapters/{chapterId}  chapter content, one doc each
//
// Chapters are separate documents (not one big array field on the book doc) because a
// full-length manuscript's HTML content can run into the hundreds of KB — well past what's
// comfortable bundled into a single Firestore document, and definitely past the 1 MiB/doc
// hard limit if a book has many long chapters.
import { db } from './firebase.js';
import {
  collection, doc, getDocs, setDoc, deleteDoc,
  query, orderBy, writeBatch, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

function booksCol(uid) { return collection(db, 'users', uid, 'books'); }
function bookDoc(uid, bookId) { return doc(db, 'users', uid, 'books', bookId); }
function chaptersCol(uid, bookId) { return collection(db, 'users', uid, 'books', bookId, 'chapters'); }
function chapterDoc(uid, bookId, chapterId) { return doc(db, 'users', uid, 'books', bookId, 'chapters', String(chapterId)); }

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
  const snap = await getDocs(chaptersCol(uid, bookId));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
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

const api = {
  listBooks, createBook, saveBookMeta, deleteBook,
  listChapters, saveChapter, deleteChapterDoc, reorderChapters
};
window.NBookStore = api;
export default api;
