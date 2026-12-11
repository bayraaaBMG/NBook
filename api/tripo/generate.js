// NBook — Vercel serverless function. Submits a text-to-3D or image-to-3D generation task to
// Tripo's OpenAPI and returns the task_id to poll (see api/tripo/status.js).
//
// TRIPO_API_KEY is read server-side only (process.env) — see api/tripo/upload.js for the
// same note on why this must never live in client-side JS.
//
// Access: Firebase ID token required; per-user quota bucket "tripo_generate" (the expensive
// call). Image mode only accepts a file_token the caller uploaded; the new task_id is recorded
// as owned by the caller so only they can poll it.
const { getAdmin } = require('../_lib/admin');
const { requireUser } = require('../_lib/auth');
const { HttpError, handleMethod, requireJsonBody, sendError } = require('../_lib/http');
const { consume, refund } = require('../_lib/quota');
const { TASK_ID_RE, apiKeyOrThrow, tripoFetch, assertFileOwner, recordTask } = require('../_lib/tripo');

// Tripo's model identifiers are date-versioned and roll forward over time — these are the
// current defaults as of this integration; update if Tripo deprecates them.
const DEFAULT_TEXT_MODEL = 'v3.1-20260211';
const DEFAULT_IMAGE_MODEL = 'P1-20260311';
const MAX_PROMPT_LEN = 800;
const FACE_LIMIT = { min: 500, max: 20000, default: 5000 };

module.exports = async function handler(req, res) {
  if (handleMethod(req, res, ['POST'])) return;
  try {
    const user = await requireUser(req);
    const apiKey = apiKeyOrThrow();
    const { mode, prompt, fileToken, faceLimit } = requireJsonBody(req);
    const { db } = getAdmin();

    let path, payload;
    if (mode === 'image') {
      if (typeof fileToken !== 'string' || !fileToken || fileToken.length > 512) throw new HttpError(400, 'missing_file_token');
      let face = FACE_LIMIT.default;
      if (faceLimit !== undefined && faceLimit !== null) {
        if (!Number.isInteger(faceLimit) || faceLimit < FACE_LIMIT.min || faceLimit > FACE_LIMIT.max) {
          throw new HttpError(400, 'invalid_face_limit');
        }
        face = faceLimit;
      }
      await assertFileOwner(db, user.uid, fileToken);
      path = '/generation/image-to-model';
      payload = { file_token: fileToken, model: DEFAULT_IMAGE_MODEL, face_limit: face };
    } else if (mode === 'text' || mode === undefined) {
      if (typeof prompt !== 'string' || !prompt.trim()) throw new HttpError(400, 'missing_prompt');
      if (prompt.length > MAX_PROMPT_LEN) {
        throw new HttpError(400, 'prompt_too_long', 'Дээд тал нь ' + MAX_PROMPT_LEN + ' тэмдэгт.');
      }
      path = '/generation/text-to-model';
      payload = { prompt: prompt.trim(), model: DEFAULT_TEXT_MODEL };
    } else {
      throw new HttpError(400, 'invalid_mode');
    }

    await consume(db, user.uid, 'tripo_generate');
    let data;
    try {
      data = await tripoFetch(path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }, 'generate_failed');
    } catch (err) {
      if (err.providerFault) await refund(db, user.uid, 'tripo_generate');
      throw err;
    }
    const taskId = data && data.data && data.data.task_id;
    if (typeof taskId !== 'string' || !TASK_ID_RE.test(taskId)) throw new Error('Tripo generate: bad task_id in response');
    await recordTask(db, user.uid, taskId, mode === 'image' ? 'image' : 'text');
    res.status(200).json({ code: 0, data: { task_id: taskId } });
  } catch (err) {
    sendError(res, err, 'generate_failed');
  }
};
