// NBook — client-side wrapper for the Tripo 3D-generation proxy (api/tripo/*).
// The real Tripo API key lives ONLY server-side (Vercel env var TRIPO_API_KEY); this module
// never sees it — it just calls our own same-origin /api/tripo/* endpoints. Plain classic
// script (not a module) since, unlike auth.js/store.js, it has no Firebase import to make it
// need one — exposed as window.NBookTripo for inline <script> callers.
(function () {
  class TripoError extends Error {
    constructor(data, status) {
      super((data && (data.message || data.error)) || 'Tripo API error');
      this.data = data;
      this.status = status;
      this.notConfigured = !!(data && data.error === 'not_configured');
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function callJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new TripoError(data, res.status);
    return data;
  }

  async function uploadImage(file) {
    const fileBase64 = await fileToBase64(file);
    const data = await callJson('/api/tripo/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileBase64, filename: file.name, mimeType: file.type }),
    });
    return data.data.file_token;
  }

  async function generateFromText(prompt) {
    const data = await callJson('/api/tripo/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'text', prompt }),
    });
    return data.data.task_id;
  }

  async function generateFromImage(file) {
    const fileToken = await uploadImage(file);
    const data = await callJson('/api/tripo/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'image', fileToken }),
    });
    return data.data.task_id;
  }

  async function pollStatus(taskId) {
    const data = await callJson('/api/tripo/status?taskId=' + encodeURIComponent(taskId));
    return data.data;
  }

  // Polls until the task finishes (success/failed/cancelled) or timeoutMs elapses.
  async function waitForResult(taskId, opts) {
    opts = opts || {};
    const intervalMs = opts.intervalMs || 3000;
    const timeoutMs = opts.timeoutMs || 180000;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const status = await pollStatus(taskId);
      if (opts.onProgress) opts.onProgress(status);
      if (status.status === 'success') return status.output;
      if (status.status === 'failed' || status.status === 'cancelled') {
        throw new Error('Tripo task ' + status.status);
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error('Tripo generation timed out');
  }

  window.NBookTripo = { generateFromText, generateFromImage, pollStatus, waitForResult, TripoError };
})();
