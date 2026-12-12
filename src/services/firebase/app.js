// NBook — Firebase initialization (single source of truth for app/auth/db/analytics).
// Loaded as an ES module by auth.js and store.js — never import this directly from a
// classic <script>, and never duplicate initializeApp() elsewhere.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js';
import { getAuth, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

// Google sign-in redirect fallback needs the auth domain to be this site (vercel.json proxies
// /__/auth/* to Firebase). Owner switch, after adding
// https://nbook-topaz.vercel.app/__/auth/handler to the OAuth client's redirect URIs and
// allowing /__/auth/* to be framed by this origin: set AUTH_PROXY_READY = true.
const AUTH_PROXY_READY = false;
const firebaseConfig = {
  apiKey: "AIzaSyDEobDr6-4wtH8l3a1NY8JWSxo25st20lk",
  authDomain: (AUTH_PROXY_READY && location.hostname === 'nbook-topaz.vercel.app') ? location.host : "nbook-topaz.firebaseapp.com",
  projectId: "nbook-topaz",
  storageBucket: "nbook-topaz.firebasestorage.app",
  messagingSenderId: "510313224782",
  appId: "1:510313224782:web:920b6a9531ff67551e411f",
  measurementId: "G-LF0CL9S4D6"
};

// Local testing only: on localhost, localStorage.nbook_emulator === '1' points the app at the
// Firebase Emulator Suite (demo project, no real data). Never active on any deployed host.
export const usingEmulator = ['localhost', '127.0.0.1'].includes(location.hostname)
  && (() => { try { return localStorage.getItem('nbook_emulator') === '1'; } catch (e) { return false; } })();
if (usingEmulator) { firebaseConfig.projectId = 'demo-nbook'; firebaseConfig.storageBucket = 'demo-nbook.appspot.com'; }

export const projectId = firebaseConfig.projectId;
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
if (usingEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

// Analytics is optional and environment-sensitive (blocked storage, unsupported browser,
// non-browser context, ad blockers). isSupported() is the officially documented guard;
// wrapping in try/catch on top of that means a failure here can never take the app down.
export let analytics = null;
// Loaded only after the page has finished loading and the browser is idle, so the ~170 KB
// analytics bundle never competes with first paint.
function initAnalytics() {
  if (usingEmulator) return;
  import('https://www.gstatic.com/firebasejs/10.13.2/firebase-analytics.js')
    .then(({ getAnalytics, isSupported }) => isSupported().then((supported) => {
      if (!supported) return;
      try { analytics = getAnalytics(app); }
      catch (err) { console.warn('NBook: analytics init skipped —', err); }
    }))
    .catch((err) => { console.warn('NBook: analytics support check failed —', err); });
}
const later = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 3000));
if (document.readyState === 'complete') later(initAnalytics);
else window.addEventListener('load', () => later(initAnalytics), { once: true });
