// NBook — shared Tripo helpers: the upstream call (errors sanitized, key never echoed) and the
// ownership records that tie Tripo file tokens and task ids to the Firebase user that created them.
//
// Ownership lives in top-level collections that firestore.rules denies to every client:
//   tripoFiles/{sha256(fileToken)} = { uid, createdAt }   — written after a successful upload
//   tripoTasks/{taskId}            = { uid, mode, createdAt } — written after a successful generate
// so image-to-3D only accepts the caller's own uploads, and status polling only shows the
// caller's own tasks.
const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpError } = require('./http');

const TRIPO_BASE = 'https://openapi.tripo3d.ai/v3';
const TASK_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function apiKeyOrThrow() {
  const k = process.env.TRIPO_API_KEY;
  if (!k) throw new HttpError(503, 'not_configured', '3D үүсгэх үйлчилгээ одоогоор тохируулагдаагүй байна.');
  return k;
}

// Calls Tripo; returns parsed JSON on 2xx. Anything else is logged server-side and surfaced as a
// generic error (err.providerFault tells the caller whether to refund the user's quota).
async function tripoFetch(path, init, failCode) {
  let upstream, data;
  try {
    upstream = await fetch(TRIPO_BASE + path, init);
    data = await upstream.json().catch(() => null);
  } catch (err) {
    console.error('NBook: Tripo request failed —', err && err.message);
    const e = new HttpError(502, failCode, '3D үйлчилгээтэй холбогдож чадсангүй. Дахин оролдоно уу.');
    e.providerFault = true;
    throw e;
  }
  if (!upstream.ok || !data || (data.code !== undefined && data.code !== 0)) {
    console.error('NBook: Tripo error —', upstream.status, data && data.code, data && data.message);
    const e = upstream.status === 429
      ? new HttpError(503, 'upstream_busy', '3D үйлчилгээ завгүй байна. Түр хүлээгээд дахин оролдоно уу.', { 'Retry-After': '30' })
      : new HttpError(502, failCode, '3D үйлчилгээ хүсэлтийг биелүүлсэнгүй.');
    e.providerFault = upstream.status >= 500 || upstream.status === 429;
    throw e;
  }
  return data;
}

const fileKey = (fileToken) => crypto.createHash('sha256').update(String(fileToken)).digest('hex');

async function recordFile(db, uid, fileToken) {
  await db.collection('tripoFiles').doc(fileKey(fileToken)).set({ uid, createdAt: FieldValue.serverTimestamp() });
}

async function assertFileOwner(db, uid, fileToken) {
  const snap = await db.collection('tripoFiles').doc(fileKey(fileToken)).get();
  if (!snap.exists) throw new HttpError(404, 'file_not_found', 'Зураг олдсонгүй. Дахин байршуулна уу.');
  if (snap.get('uid') !== uid) throw new HttpError(403, 'forbidden', 'Энэ зургийг ашиглах эрхгүй байна.');
}

async function recordTask(db, uid, taskId, mode) {
  await db.collection('tripoTasks').doc(taskId).set({ uid, mode, createdAt: FieldValue.serverTimestamp() });
}

async function assertTaskOwner(db, uid, taskId) {
  const snap = await db.collection('tripoTasks').doc(taskId).get();
  if (!snap.exists) throw new HttpError(404, 'task_not_found', 'Даалгавар олдсонгүй.');
  if (snap.get('uid') !== uid) throw new HttpError(403, 'forbidden', 'Энэ даалгаврыг харах эрхгүй байна.');
}

module.exports = { TASK_ID_RE, apiKeyOrThrow, tripoFetch, recordFile, assertFileOwner, recordTask, assertTaskOwner, fileKey };
