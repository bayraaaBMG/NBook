// NBook public catalog (Firebase provider) — window.NBookCatalog.
// One Firestore REST query for public, admin-approved books: no SDK listeners, no sign-in.
// firestore.rules allow exactly this filter (status == published && visibility == public).
import { projectId, usingEmulator } from './app.js';

const base = (usingEmulator ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com') + '/v1/projects/' + projectId + '/databases/(default)/documents';
const eq = (f, v) => ({ fieldFilter: { field: { fieldPath: f }, op: 'EQUAL', value: { stringValue: v } } });

// Resolves to [{ id, title, author, coverBg, coverBg2 }], newest first; [] when publishing is
// not enabled (rules not deployed) or on any network error.
async function listPublicBooks(limit = 24) {
  try {
    const r = await fetch(base + ':runQuery', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'publicBooks' }], where: { compositeFilter: { op: 'AND', filters: [eq('status', 'published'), eq('visibility', 'public')] } }, limit } }),
    });
    if (!r.ok) return [];
    const rows = await r.json();
    return (rows || []).filter((x) => x.document).map((x) => {
      const f = x.document.fields || {}; const s = (k) => (f[k] && f[k].stringValue) || '';
      return { id: x.document.name.split('/').pop(), title: s('title'), author: s('author'), coverBg: s('coverBg'), coverBg2: s('coverBg2'), t: x.document.updateTime || '' };
    }).sort((a, b) => (a.t < b.t ? 1 : -1));
  } catch (e) { return []; }
}

window.NBookCatalog = { listPublicBooks };
