// NBook — Firebase initialization (single source of truth for app/auth/db/analytics).
// Loaded as an ES module by auth.js and store.js — never import this directly from a
// classic <script>, and never duplicate initializeApp() elsewhere.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-analytics.js';

const firebaseConfig = {
  apiKey: "AIzaSyDEobDr6-4wtH8l3a1NY8JWSxo25st20lk",
  authDomain: "nbook-topaz.firebaseapp.com",
  projectId: "nbook-topaz",
  storageBucket: "nbook-topaz.firebasestorage.app",
  messagingSenderId: "510313224782",
  appId: "1:510313224782:web:920b6a9531ff67551e411f",
  measurementId: "G-LF0CL9S4D6"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Analytics is optional and environment-sensitive (blocked storage, unsupported browser,
// non-browser context, ad blockers). isSupported() is the officially documented guard;
// wrapping in try/catch on top of that means a failure here can never take the app down.
export let analytics = null;
isSupported()
  .then((supported) => {
    if (!supported) return;
    try { analytics = getAnalytics(app); }
    catch (err) { console.warn('NBook: analytics init skipped —', err); }
  })
  .catch((err) => { console.warn('NBook: analytics support check failed —', err); });
