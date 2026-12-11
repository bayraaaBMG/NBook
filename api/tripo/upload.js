// NBook — Vercel serverless function. Uploads an image to Tripo's File Upload API and
// returns the file_token used by image-to-model generation.
//
// TRIPO_API_KEY lives ONLY in Vercel's server-side environment variables — it is never sent
// to, or readable by, the browser. The client posts the image as base64 JSON (simplest way
// to avoid needing a multipart-parsing dependency on the way in); this function decodes it
// and re-encodes it as multipart/form-data on the way out to Tripo, using Node's built-in
// FormData/Blob (no extra package needed).
//
// Access: Firebase ID token required; per-user quota bucket "tripo_upload". The returned
// file_token is recorded as owned by the caller (api/_lib/tripo.js) so nobody else can use it.
const { getAdmin } = require('../_lib/admin');
const { requireUser } = require('../_lib/auth');
const { HttpError, handleMethod, requireJsonBody, sendError } = require('../_lib/http');
const { consume, refund } = require('../_lib/quota');
const { apiKeyOrThrow, tripoFetch, recordFile } = require('../_lib/tripo');

// Vercel rejects request bodies over ~4.5 MB, and base64 inflates by 4/3, so ~3 MB of image is
// the real ceiling for this JSON upload path (Tripo itself would accept up to 20 MB).
const MAX_BYTES = 3 * 1024 * 1024;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

// Trust the file's magic bytes, not the client-declared mime type.
function sniffMime(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

module.exports = async function handler(req, res) {
  if (handleMethod(req, res, ['POST'])) return;
  try {
    const user = await requireUser(req);
    const apiKey = apiKeyOrThrow();

    const { fileBase64, filename } = requireJsonBody(req);
    if (typeof fileBase64 !== 'string' || !fileBase64) throw new HttpError(400, 'missing_file');
    if (fileBase64.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) {
      throw new HttpError(413, 'file_too_large', 'Зураг 3MB-ээс бага байх ёстой.');
    }
    if (!BASE64_RE.test(fileBase64)) throw new HttpError(400, 'invalid_file');
    const buffer = Buffer.from(fileBase64, 'base64');
    if (buffer.length === 0) throw new HttpError(400, 'empty_file');
    if (buffer.length > MAX_BYTES) throw new HttpError(413, 'file_too_large', 'Зураг 3MB-ээс бага байх ёстой.');
    const mime = sniffMime(buffer);
    if (!mime) throw new HttpError(415, 'unsupported_type', 'Зөвхөн JPG эсвэл PNG зураг оруулна уу.');
    const safeName = (typeof filename === 'string' && /^[\w .-]{1,100}$/.test(filename))
      ? filename : (mime === 'image/png' ? 'upload.png' : 'upload.jpg');

    const { db } = getAdmin();
    await consume(db, user.uid, 'tripo_upload');

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime }), safeName);
    let data;
    try {
      data = await tripoFetch('/files', { method: 'POST', headers: { Authorization: 'Bearer ' + apiKey }, body: form }, 'upload_failed');
    } catch (err) {
      if (err.providerFault) await refund(db, user.uid, 'tripo_upload');
      throw err;
    }
    const fileToken = data && data.data && data.data.file_token;
    if (typeof fileToken !== 'string' || !fileToken) throw new Error('Tripo upload: no file_token in response');
    await recordFile(db, user.uid, fileToken);
    res.status(200).json({ code: 0, data: { file_token: fileToken } });
  } catch (err) {
    sendError(res, err, 'upload_failed');
  }
};
