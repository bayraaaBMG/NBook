// NBook — per-user usage quotas and rate limits for the paid API endpoints, enforced server-side
// with a Firestore transaction (atomic: two parallel requests cannot both slip past the limit).
//
// Storage: apiUsage/{uid} — a TOP-LEVEL collection on purpose. firestore.rules lets users write
// anything under users/{uid}/**, so a counter there could be reset by its owner. apiUsage is
// denied to every client (see /firestore.rules); only this server code (Admin SDK) writes it.
//
// ── Limits (edit here, or override per deployment with NBOOK_LIMITS_JSON) ────────────────────
// Each bucket has a daily cap and a short-window (per minute) cap, counted in "units".
// Days roll over at midnight Asia/Ulaanbaatar (UTC+8).
// Example override: NBOOK_LIMITS_JSON='{"ai":{"perDay":100},"tripo_generate":{"perDay":3}}'
const DEFAULT_LIMITS = {
  ai: { perDay: 40, perMinute: 6 },                // Claude completions (units below)
  tripo_generate: { perDay: 5, perMinute: 2 },     // 3D generations — the most expensive call
  tripo_upload: { perDay: 10, perMinute: 4 },      // image uploads feeding image-to-3D
  tripo_status: { perDay: 2000, perMinute: 40 },   // polling — cheap, separate bucket so it never
                                                   // eats into the generation quota
};

// Global daily budget across ALL users (protects the monthly bill even if many accounts are
// created). Checked in the same transaction as the per-user limits. Units match the buckets above.
const DEFAULT_GLOBAL_PER_DAY = { ai: 1500, tripo_generate: 40, tripo_upload: 80, tripo_status: 50000 };

// AI actions cost different amounts of tokens, so they consume different units of the ai bucket.
const AI_UNITS = { outline: 2, chapter_draft: 3, rewrite: 1, summarize: 1, continue: 1, title: 1, chat: 1 };

const { HttpError } = require('./http');
const { FieldValue } = require('firebase-admin/firestore');

function limits() {
  const out = JSON.parse(JSON.stringify(DEFAULT_LIMITS));
  for (const [b, v] of Object.entries(DEFAULT_GLOBAL_PER_DAY)) out[b].globalPerDay = v;
  if (process.env.NBOOK_LIMITS_JSON) {
    try {
      const o = JSON.parse(process.env.NBOOK_LIMITS_JSON);
      for (const [bucket, v] of Object.entries(o || {})) {
        if (!out[bucket] || !v || typeof v !== 'object') continue;
        for (const k of ['perDay', 'perMinute', 'globalPerDay']) {
          if (Number.isInteger(v[k]) && v[k] >= 0) out[bucket][k] = v[k];
        }
      }
    } catch (err) {
      console.error('NBook: NBOOK_LIMITS_JSON ignored (invalid JSON)');
    }
  }
  return out;
}

// Global counters live in their own server-only collection: apiBudget/global.
const GLOBAL_DOC = 'global';

const UB_OFFSET_MS = 8 * 3600 * 1000;
function windowKeys(now) {
  const ub = new Date(now + UB_OFFSET_MS);
  const day = ub.toISOString().slice(0, 10);          // YYYY-MM-DD in Asia/Ulaanbaatar
  const minute = new Date(now).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM (UTC)
  const nextUbMidnight = Date.UTC(ub.getUTCFullYear(), ub.getUTCMonth(), ub.getUTCDate() + 1) - UB_OFFSET_MS;
  return {
    day, minute,
    secondsToNextDay: Math.max(1, Math.ceil((nextUbMidnight - now) / 1000)),
    secondsToNextMinute: Math.max(1, 60 - new Date(now).getUTCSeconds()),
  };
}

// Atomically consume `units` from `bucket` for `uid`, or throw HttpError 429 (nothing consumed).
async function consume(db, uid, bucket, units = 1, now = Date.now()) {
  const lim = limits()[bucket];
  if (!lim) throw new Error('unknown quota bucket ' + bucket);
  const ref = db.collection('apiUsage').doc(uid);
  const gref = db.collection('apiBudget').doc(GLOBAL_DOC);
  const w = windowKeys(now);
  for (let attempt = 1; ; attempt++) {
    try {
      await runConsume(db, ref, gref, w, lim, bucket, units);
      return;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (!isContention(err)) throw err;
      // Contended counters: the transaction never committed, so nothing was consumed.
      // Retry with jitter; after that, tell the client to retry instead of a fake 5xx.
      if (attempt >= OUTER_ATTEMPTS) {
        throw new HttpError(503, 'busy', 'Хүсэлт олон байна. Хэдэн секундийн дараа дахин оролдоно уу.', { 'Retry-After': '2' });
      }
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.floor(Math.random() * 60)));
    }
  }
}

function runConsume(db, ref, gref, w, lim, bucket, units) {
  return db.runTransaction(async (tx) => {
    const [snap, gsnap] = await Promise.all([tx.get(ref), tx.get(gref)]);
    const d = snap.exists ? snap.data() : {};
    const g = gsnap.exists && gsnap.get('day') === w.day ? { ...(gsnap.get('daily') || {}) } : {};
    if ((g[bucket] || 0) + units > lim.globalPerDay) {
      throw new HttpError(429, 'service_budget_exceeded', 'Өнөөдрийн нийт хэрэглээний хязгаарт хүрсэн байна. Маргааш дахин оролдоно уу.',
        { 'Retry-After': String(w.secondsToNextDay) });
    }
    const daily = d.day === w.day ? { ...(d.daily || {}) } : {};
    const perMinute = d.minute === w.minute ? { ...(d.perMinute || {}) } : {};
    const usedDay = daily[bucket] || 0;
    const usedMin = perMinute[bucket] || 0;
    if (usedDay + units > lim.perDay) {
      throw new HttpError(429, 'daily_quota_exceeded', 'Өнөөдрийн хэрэглээний хязгаарт хүрлээ. Маргааш дахин оролдоно уу.',
        { 'Retry-After': String(w.secondsToNextDay) });
    }
    if (usedMin + units > lim.perMinute) {
      throw new HttpError(429, 'rate_limited', 'Хэт олон хүсэлт. Түр хүлээгээд дахин оролдоно уу.',
        { 'Retry-After': String(w.secondsToNextMinute) });
    }
    daily[bucket] = usedDay + units;
    perMinute[bucket] = usedMin + units;
    tx.set(ref, { day: w.day, daily, minute: w.minute, perMinute, updatedAt: FieldValue.serverTimestamp() });
    g[bucket] = (g[bucket] || 0) + units;
    tx.set(gref, { day: w.day, daily: g, updatedAt: FieldValue.serverTimestamp() });
  }, { maxAttempts: TX_ATTEMPTS });
}

// Many parallel requests from one user contend on the same counter documents. Firestore retries
// ABORTED itself (TX_ATTEMPTS), but a transaction whose locks were taken over fails with
// INVALID_ARGUMENT "Transaction is invalid or closed", which the SDK does not retry — so retry
// the whole transaction here (OUTER_ATTEMPTS) before answering 503 busy.
const TX_ATTEMPTS = 10;
const OUTER_ATTEMPTS = 8;
function isContention(err) {
  const code = err && err.code;
  const msg = String(err && err.message);
  return code === 10 || code === 'aborted' || code === 'ABORTED' || /contention|aborted|transaction is invalid or closed/i.test(msg);
}

// Best-effort give-back when the upstream call failed for reasons that are not the user's fault
// (network error, upstream 5xx), so a provider outage doesn't burn the user's daily quota.
async function refund(db, uid, bucket, units = 1, now = Date.now()) {
  const ref = db.collection('apiUsage').doc(uid);
  const gref = db.collection('apiBudget').doc(GLOBAL_DOC);
  const w = windowKeys(now);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const d = snap.data();
      if (d.day !== w.day) return;
      const daily = { ...(d.daily || {}) };
      daily[bucket] = Math.max(0, (daily[bucket] || 0) - units);
      const gsnap = await tx.get(gref);
      tx.update(ref, { daily });
      if (gsnap.exists && gsnap.get('day') === w.day) {
        const g = { ...(gsnap.get('daily') || {}) };
        g[bucket] = Math.max(0, (g[bucket] || 0) - units);
        tx.update(gref, { daily: g });
      }
    });
  } catch (err) {
    console.error('NBook: quota refund failed —', err.message);
  }
}

module.exports = { isContention, consume, refund, limits, windowKeys, AI_UNITS, DEFAULT_LIMITS, DEFAULT_GLOBAL_PER_DAY, GLOBAL_DOC };
