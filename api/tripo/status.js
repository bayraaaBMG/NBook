// NBook — Vercel serverless function. Polls a Tripo generation task's status/result.
// TRIPO_API_KEY is read server-side only — see api/tripo/upload.js for why.
//
// Access: Firebase ID token required, and the task must belong to the caller (recorded by
// api/tripo/generate.js). Polling uses its own cheap "tripo_status" quota bucket, so it never
// counts against the expensive generation quota.
const { getAdmin } = require('../_lib/admin');
const { requireUser } = require('../_lib/auth');
const { HttpError, handleMethod, sendError } = require('../_lib/http');
const { consume } = require('../_lib/quota');
const { TASK_ID_RE, apiKeyOrThrow, tripoFetch, assertTaskOwner } = require('../_lib/tripo');

module.exports = async function handler(req, res) {
  if (handleMethod(req, res, ['GET'])) return;
  try {
    const user = await requireUser(req);
    const apiKey = apiKeyOrThrow();
    const taskId = req.query && req.query.taskId;
    if (typeof taskId !== 'string' || !TASK_ID_RE.test(taskId)) throw new HttpError(400, 'invalid_task_id');

    const { db } = getAdmin();
    await consume(db, user.uid, 'tripo_status');
    await assertTaskOwner(db, user.uid, taskId);

    const data = await tripoFetch('/tasks/' + encodeURIComponent(taskId), {
      headers: { Authorization: 'Bearer ' + apiKey },
    }, 'status_failed');
    // Same shape the client already reads (data.data.status / data.data.output).
    res.status(200).json({ code: 0, data: data.data });
  } catch (err) {
    sendError(res, err, 'status_failed');
  }
};
