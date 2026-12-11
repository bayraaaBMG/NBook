// NBook — Firebase Admin SDK, server-side only (Vercel functions). Never import from frontend code.
//
// Credentials come from ONE environment variable set in Vercel → Settings → Environment Variables:
//   FIREBASE_SERVICE_ACCOUNT_JSON   the service-account key JSON, either raw or base64-encoded.
// It is never sent to the browser: files under /api run only on the server, and files under
// /api/_lib are not exposed as routes (Vercel ignores paths starting with "_").
//
// For local tests against the Firebase Emulator Suite, set FIREBASE_AUTH_EMULATOR_HOST and
// FIRESTORE_EMULATOR_HOST (plus GCLOUD_PROJECT); no credentials are needed then.
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

let cached = null;

function parseServiceAccount(raw) {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const json = JSON.parse(text);
  if (!json.project_id || !json.client_email || !json.private_key) throw new Error('incomplete service account');
  return json;
}

// Returns { auth, db } or null when the Admin SDK cannot be configured. Callers must treat null
// as "service unavailable" and refuse the request (fail closed): without Admin we can neither
// verify tokens reliably nor enforce quotas.
function getAdmin() {
  if (cached) return cached;
  // Emulator tokens are unsigned, so emulator mode must never be reachable on a real deployment.
  const onVercel = !!process.env.VERCEL_ENV;
  const usingEmulators = !onVercel && !!(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST);
  // firebase-admin itself skips token signature checks whenever FIREBASE_AUTH_EMULATOR_HOST is
  // set, so on Vercel its presence is a misconfiguration: fail closed rather than run unverified.
  if (onVercel && (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST)) {
    console.error('NBook: emulator env vars are set on a Vercel deployment — refusing to start Admin.');
    return null;
  }
  let options = null;
  if (usingEmulators) {
    options = { projectId: process.env.GCLOUD_PROJECT || 'demo-nbook' };
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      options = { credential: cert(sa), projectId: sa.project_id };
    } catch (err) {
      console.error('NBook: FIREBASE_SERVICE_ACCOUNT_JSON is invalid —', err.message);
      return null;
    }
  } else {
    return null;
  }
  const app = getApps().length ? getApps()[0] : initializeApp(options);
  cached = { auth: getAuth(app), db: getFirestore(app) };
  return cached;
}

module.exports = { getAdmin };
