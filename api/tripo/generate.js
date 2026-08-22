// NBook — Vercel serverless function. Submits a text-to-3D or image-to-3D generation task to
// Tripo's OpenAPI and returns the task_id to poll (see api/tripo/status.js).
//
// TRIPO_API_KEY is read server-side only (process.env) — see api/tripo/upload.js for the
// same note on why this must never live in client-side JS.
const TRIPO_TEXT_URL = 'https://openapi.tripo3d.ai/v3/generation/text-to-model';
const TRIPO_IMAGE_URL = 'https://openapi.tripo3d.ai/v3/generation/image-to-model';
// Tripo's model identifiers are date-versioned and roll forward over time — these are the
// current defaults as of this integration; update if Tripo deprecates them.
const DEFAULT_TEXT_MODEL = 'v3.1-20260211';
const DEFAULT_IMAGE_MODEL = 'P1-20260311';
const MAX_PROMPT_LEN = 800;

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
    const { mode, prompt, fileToken, faceLimit } = req.body || {};
    let endpoint, payload;

    if (mode === 'image') {
      if (!fileToken || typeof fileToken !== 'string') {
        res.status(400).json({ error: 'missing_file_token' });
        return;
      }
      endpoint = TRIPO_IMAGE_URL;
      payload = { file_token: fileToken, model: DEFAULT_IMAGE_MODEL, face_limit: faceLimit || 5000 };
    } else {
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'missing_prompt' });
        return;
      }
      if (prompt.length > MAX_PROMPT_LEN) {
        res.status(400).json({ error: 'prompt_too_long', message: 'Дээд тал нь ' + MAX_PROMPT_LEN + ' тэмдэгт.' });
        return;
      }
      endpoint = TRIPO_TEXT_URL;
      payload = { prompt: prompt.trim(), model: DEFAULT_TEXT_MODEL };
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'generate_failed', message: String((err && err.message) || err) });
  }
};
