// NBook — Vercel serverless function. Polls a Tripo generation task's status/result.
// TRIPO_API_KEY is read server-side only — see api/tripo/upload.js for why.
const TRIPO_TASKS_URL = 'https://openapi.tripo3d.ai/v3/tasks/';

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const apiKey = process.env.TRIPO_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'not_configured', message: 'TRIPO_API_KEY тохируулагдаагүй байна.' });
    return;
  }

  const taskId = req.query.taskId;
  if (!taskId || typeof taskId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(taskId)) {
    res.status(400).json({ error: 'invalid_task_id' });
    return;
  }

  try {
    const upstream = await fetch(TRIPO_TASKS_URL + encodeURIComponent(taskId), {
      headers: { Authorization: 'Bearer ' + apiKey },
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'status_failed', message: String((err && err.message) || err) });
  }
};
