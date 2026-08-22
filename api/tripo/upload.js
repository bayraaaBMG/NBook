// NBook — Vercel serverless function. Uploads an image to Tripo's File Upload API and
// returns the file_token used by image-to-model generation.
//
// TRIPO_API_KEY lives ONLY in Vercel's server-side environment variables — it is never sent
// to, or readable by, the browser. The client posts the image as base64 JSON (simplest way
// to avoid needing a multipart-parsing dependency on the way in); this function decodes it
// and re-encodes it as multipart/form-data on the way out to Tripo, using Node's built-in
// FormData/Blob (no extra package needed).
const TRIPO_UPLOAD_URL = 'https://openapi.tripo3d.ai/v3/files';
const MAX_BYTES = 20 * 1024 * 1024; // matches Tripo's own image size cap
const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/jpg'];

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const apiKey = process.env.TRIPO_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'not_configured', message: 'TRIPO_API_KEY тохируулагдаагүй байна. Vercel → Settings → Environment Variables-д нэмнэ үү.' });
    return;
  }

  try {
    const { fileBase64, filename, mimeType } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== 'string') {
      res.status(400).json({ error: 'missing_file' });
      return;
    }
    const buffer = Buffer.from(fileBase64, 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'empty_file' });
      return;
    }
    if (buffer.length > MAX_BYTES) {
      res.status(413).json({ error: 'file_too_large', message: 'Зураг 20MB-ээс бага байх ёстой.' });
      return;
    }
    const mime = ALLOWED_MIMES.includes(mimeType) ? mimeType : 'image/jpeg';

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime }), filename || 'upload.jpg');

    const upstream = await fetch(TRIPO_UPLOAD_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey },
      body: form,
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'upload_failed', message: String((err && err.message) || err) });
  }
};
