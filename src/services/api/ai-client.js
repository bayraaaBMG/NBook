// NBook — client-side wrapper for the real AI writing backend (api/ai/complete.js).
// ANTHROPIC_API_KEY lives only server-side; this module never sees it, it just calls our own
// same-origin /api/ai/complete endpoint. Plain classic script (matches src/services/api/tripo-client.js), exposed
// as window.NBookAI for inline <script> callers.
(function () {
  class AIError extends Error {
    constructor(data, status) {
      super((data && (data.message || data.error)) || 'AI error');
      this.data = data;
      this.status = status;
      this.notConfigured = !!(data && data.error === 'not_configured');
      this.refused = !!(data && data.error === 'refused');
      this.unauthenticated = status === 401;
      this.forbidden = status === 403;
      this.rateLimited = status === 429;
    }
  }

  // Signed-in fetch: attaches the Firebase ID token; on an expired/invalid token retries once
  // with a force-refreshed one. Throws {status:401,error:'unauthenticated'} when signed out.
  async function authedFetch(url, options) {
    const A = window.NBookAuth;
    let token = A && A.getIdToken ? await A.getIdToken(false) : null;
    if (!token) return { status: 401, ok: false, json: async () => ({ error: 'unauthenticated', message: 'Энэ үйлдлийг ашиглахын тулд нэвтэрнэ үү.' }) };
    const go = (t) => fetch(url, Object.assign({}, options, { headers: Object.assign({}, (options && options.headers) || {}, { Authorization: 'Bearer ' + t }) }));
    let res = await go(token);
    if (res.status === 401) {
      token = await A.getIdToken(true);
      if (token) res = await go(token);
    }
    return res;
  }

  async function complete(action, input) {
    const res = await authedFetch('/api/ai/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, input }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new AIError(data, res.status);
    if (data.error === 'refused') throw new AIError(data, res.status);
    return data;
  }

  async function generateOutline(idea, genre, audience, tone, length) {
    const data = await complete('outline', { idea, genre, audience, tone, length });
    return data.outline;
  }
  async function draftChapter(opts) {
    const data = await complete('chapter_draft', opts);
    return data.text;
  }
  async function rewrite(text, instruction) {
    const data = await complete('rewrite', { text, instruction });
    return data.text;
  }
  async function summarize(text) {
    const data = await complete('summarize', { text });
    return data.text;
  }
  async function continueWriting(text) {
    const data = await complete('continue', { text });
    return data.text;
  }
  async function suggestTitles(text) {
    const data = await complete('title', { text });
    return data.text;
  }
  async function chat(prompt, context) {
    const data = await complete('chat', { prompt, context });
    return data.text;
  }

  // Resolves 'ready' | 'not_configured' | 'signed_out' | 'error'. Costs nothing server-side.
  async function status() {
    try { await complete('status', {}); return 'ready'; }
    catch (e) { return e.notConfigured ? 'not_configured' : (e.unauthenticated ? 'signed_out' : 'error'); }
  }

  window.NBookAI = { status, complete, generateOutline, draftChapter, rewrite, summarize, continueWriting, suggestTitles, chat, AIError };
})();
