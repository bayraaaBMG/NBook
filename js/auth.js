// NBook — Firebase Authentication (email/password), exposed to the classic
// (non-module) app scripts as window.NBookAuth since index.html/editor.html
// are plain <script> apps, not ES modules.
import { auth } from './firebase.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';

// Firebase Auth error codes → Mongolian, user-facing messages.
const ERROR_MAP = {
  'auth/email-already-in-use': 'Энэ имэйл хаяг өмнө нь бүртгэгдсэн байна.',
  'auth/invalid-email': 'Имэйл хаягийн формат буруу байна.',
  'auth/weak-password': 'Нууц үг хэтэрхий богино байна (хамгийн багадаа 6 тэмдэгт).',
  'auth/missing-password': 'Нууц үгээ оруулна уу.',
  'auth/wrong-password': 'Нууц үг буруу байна.',
  'auth/invalid-credential': 'Имэйл эсвэл нууц үг буруу байна.',
  'auth/user-not-found': 'Ийм имэйлээр бүртгэлтэй хэрэглэгч олдсонгүй.',
  'auth/user-disabled': 'Энэ бүртгэл идэвхгүй болгогдсон байна.',
  'auth/too-many-requests': 'Хэт олон удаа буруу оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу.',
  'auth/network-request-failed': 'Сүлжээний алдаа гарлаа. Интернет холболтоо шалгаад дахин оролдоно уу.',
  'auth/requires-recent-login': 'Энэ үйлдлийг хийхийн тулд дахин нэвтэрнэ үү.',
  'auth/popup-closed-by-user': 'Google цонхыг хаасан байна. Дахин оролдоно уу.',
  'auth/popup-blocked': 'Browser popup цонхыг блоклолоо. Popup зөвшөөрөөд дахин оролдоно уу.',
  'auth/cancelled-popup-request': 'Өмнөх нэвтрэлтийн цонх хараахан хаагдаагүй байна. Дахин оролдоно уу.',
  'auth/account-exists-with-different-credential': 'Энэ имэйл өөр аргаар (имэйл/нууц үг) аль хэдийн бүртгэлтэй байна.',
  'permission-denied': 'Энэ үйлдлийг хийх эрхгүй байна.',
  'unavailable': 'Firestore-той холбогдож чадсангүй. Интернет холболтоо шалгана уу.',
};

function mapError(code) {
  return ERROR_MAP[code] || 'Тодорхойгүй алдаа гарлаа. Дахин оролдоно уу.';
}

async function signUp(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    try { await updateProfile(cred.user, { displayName: name }); }
    catch (err) { console.warn('NBook: displayName update skipped —', err); }
  }
  return cred.user;
}

async function logIn(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

async function logOut() {
  await signOut(auth);
}

// Google account picker (popup). Works uniformly with the rest of the app: bootWithUser()
// in editor.html only ever looks at user.uid/user.email/user.displayName, which Firebase
// populates the same way regardless of which provider signed the user in — so a Google
// user's book saves/loads through the exact same Firestore path as an email/password user.
async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

// Returns the unsubscribe function, matching Firebase's own onAuthStateChanged contract.
function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
}

function getCurrentUser() {
  return auth.currentUser;
}

const api = { signUp, logIn, logOut, signInWithGoogle, onAuthChange, getCurrentUser, mapError };
window.NBookAuth = api;
export default api;
