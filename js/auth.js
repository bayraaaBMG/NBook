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
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';

// Firebase Auth error codes → Mongolian, user-facing messages.
const ERROR_MAP = {
  'auth/email-already-in-use': 'Энэ имэйл хаяг өмнө нь бүртгэгдсэн байна.',
  'auth/invalid-email': 'Имэйл хаягийн формат буруу байна.',
  'auth/weak-password': 'Нууц үг хэтэрхий богино байна (хамгийн багадаа 6 тэмдэгт).',
  'auth/missing-password': 'Нууц үгээ оруулна уу.',
  'auth/missing-email': 'Имэйл хаягаа оруулна уу.',
  'auth/wrong-password': 'Нууц үг буруу байна.',
  'auth/invalid-credential': 'Имэйл эсвэл нууц үг буруу байна.',
  'auth/user-not-found': 'Ийм имэйлээр бүртгэлтэй хэрэглэгч олдсонгүй.',
  'auth/user-disabled': 'Энэ бүртгэл идэвхгүй болгогдсон байна.',
  'auth/too-many-requests': 'Хэт олон удаа буруу оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу.',
  'auth/network-request-failed': 'Сүлжээний алдаа гарлаа. Интернет холболтоо шалгаад дахин оролдоно уу.',
  'auth/requires-recent-login': 'Энэ үйлдлийг хийхийн тулд дахин нэвтэрнэ үү.',
  'auth/popup-closed-by-user': 'Google цонхыг хаасан байна. Дахин оролдоно уу.',
  'auth/popup-blocked': 'Хөтөч Google-ийн цонхыг хаачихлаа. Энэ сайтад цонх нээхийг зөвшөөрөөд дахин дарна уу.',
  'auth/cancelled-popup-request': 'Өмнөх нэвтрэлтийн цонх хараахан хаагдаагүй байна. Дахин оролдоно уу.',
  'auth/account-exists-with-different-credential': 'Энэ имэйл өөр аргаар (имэйл/нууц үг) аль хэдийн бүртгэлтэй байна.',
  'auth/unauthorized-domain': 'Энэ хаягаас Google-ээр нэвтрэх боломжгүй байна. Имэйл, нууц үгээр нэвтэрнэ үү.',
  'auth/operation-not-allowed': 'Google-ээр нэвтрэх түр ажиллахгүй байна. Имэйл, нууц үгээр нэвтэрнэ үү.',
  'auth/operation-not-supported-in-this-environment': 'Энэ хөтөчид Google нэвтрэлт ажиллахгүй. Chrome эсвэл Safari-д нээж оролдоно уу.',
  'auth/web-storage-unsupported': 'Хөтөч тань cookie-г хориглосон байна. Тохиргоогоо шалгаад дахин оролдоно уу.',
  'auth/invalid-api-key': 'Үйлчилгээний тохиргооны алдаа гарлаа. Дараа дахин оролдоно уу.',
  'auth/app-deleted': 'Үйлчилгээний тохиргооны алдаа гарлаа. Дараа дахин оролдоно уу.',
  'auth/user-token-expired': 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  'auth/timeout': 'Хугацаа хэтэрлээ. Дахин оролдоно уу.',
  'auth/internal-error': 'Google-тэй холбогдоход алдаа гарлаа. Дахин оролдоно уу.',
  'permission-denied': 'Энэ үйлдлийг хийх эрхгүй байна.',
  'unavailable': 'Сервертэй холбогдож чадсангүй. Интернэт холболтоо шалгана уу.',
};

function mapError(code, err) {
  // Always surface the real code/message to the console — the Mongolian text shown to the
  // user is deliberately generic for unmapped codes, but this line is what actually lets
  // an unmapped case get diagnosed and added to ERROR_MAP instead of staying a mystery.
  if (code && !ERROR_MAP[code]) {
    console.error('NBook: unmapped auth error code —', code, err && err.message, err);
  } else if (err) {
    console.error('NBook auth error:', code, err.message, err);
  }
  return ERROR_MAP[code] || 'Тодорхойгүй алдаа гарлаа (' + (code || 'алдааны код тодорхойгүй') + '). Дахин оролдоно уу.';
}

async function signUp(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    try { await updateProfile(cred.user, { displayName: name }); }
    catch (err) { console.warn('NBook: displayName update skipped —', err); }
  }
  // Verification mail (free Firebase feature). Non-blocking: writing works without it; the
  // paid AI/3D tools require a verified address (see api/_lib/auth.js).
  sendVerification().catch((err) => console.warn('NBook: verification email not sent —', err && err.code));
  return cred.user;
}

async function sendVerification() {
  const u = auth.currentUser;
  if (!u || u.emailVerified) return false;
  auth.languageCode = 'mn';
  await sendEmailVerification(u);
  return true;
}

async function resetPassword(email) {
  auth.languageCode = 'mn';
  await sendPasswordResetEmail(auth, email);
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
// Google blocks OAuth inside embedded app browsers (Facebook, Instagram, Messenger, TikTok,
// LINE, KakaoTalk, generic Android WebView) with "disallowed_useragent". Detect them so the UI
// can explain how to open the page in a real browser instead of showing a cryptic Google error.
function isInAppBrowser(ua) {
  ua = ua || (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|KAKAOTALK|TikTok|musical_ly|Snapchat|Twitter|; wv\)/i.test(ua);
}

// Popup first. Where popups cannot work (blocked, or the browser does not support them) fall
// back to a full-page redirect — but only when the auth domain is this site's own origin
// (Firebase's /__/auth proxy, see firebase.js AUTH_PROXY_READY). With a cross-site auth domain,
// browsers that partition third-party storage lose the redirect result silently, so there the
// popup error is shown instead of sending the user on a redirect that cannot finish.
const REDIRECT_FALLBACK = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'];
const sameOriginAuth = () => auth.config && auth.config.authDomain === location.host;
async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    if (REDIRECT_FALLBACK.includes(err && err.code) && sameOriginAuth()) {
      await signInWithRedirect(auth, provider);
      return null; // the page navigates to Google and back
    }
    throw err;
  }
}
// Finish a redirect sign-in on return; onAuthChange then fires as for any sign-in.
if (sameOriginAuth()) getRedirectResult(auth).catch((err) => console.warn('NBook: Google redirect sign-in failed —', err && err.code));

// Returns the unsubscribe function, matching Firebase's own onAuthStateChanged contract.
function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
}

function getCurrentUser() {
  return auth.currentUser;
}

// Firebase ID token for our own /api/* endpoints (sent as "Authorization: Bearer <token>" and
// verified server-side). null when signed out. forceRefresh=true mints a fresh token.
async function getIdToken(forceRefresh) {
  const u = auth.currentUser;
  return u ? u.getIdToken(!!forceRefresh) : null;
}

const api = { signUp, logIn, logOut, signInWithGoogle, isInAppBrowser, onAuthChange, getCurrentUser, getIdToken, sendVerification, resetPassword, mapError };
window.NBookAuth = api;
export default api;
