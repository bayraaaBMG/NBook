// NBook — Firebase Storage for in-book images, exposed to the classic (non-module) app
// scripts as window.NBookStorage. Images are uploaded as real files and only their download
// URL is ever stored in a chapter's HTML content — never base64 inside Firestore documents.
// See /storage.rules for the matching per-user access rules (published separately in the
// Firebase Console, same pattern as /firestore.rules).
import { app, usingEmulator } from './firebase.js';
import {
  getStorage, ref, uploadBytes, getDownloadURL, deleteObject, connectStorageEmulator
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-storage.js';

const storage = getStorage(app);
if (usingEmulator) connectStorageEmulator(storage, '127.0.0.1', 9199);

function imagePath(uid, bookId, filename) {
  return `users/${uid}/books/${bookId}/images/${filename}`;
}

function safeExt(name) {
  const ext = (name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  return ext || 'jpg';
}

async function uploadImage(uid, bookId, file) {
  const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).slice(2));
  const path = imagePath(uid, bookId, id + '.' + safeExt(file.name || 'image.jpg'));
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, file, { contentType: file.type || 'image/jpeg' });
  const url = await getDownloadURL(fileRef);
  return { url, path };
}

async function deleteImage(path) {
  if (!path) return;
  try { await deleteObject(ref(storage, path)); }
  catch (err) { console.warn('NBook: image delete skipped —', err); }
}

const api = { uploadImage, deleteImage };
window.NBookStorage = api;
export default api;
