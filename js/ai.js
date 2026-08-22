// NBook — client-side wrapper for the real AI writing backend (api/ai/complete.js).
// ANTHROPIC_API_KEY lives only server-side; this module never sees it, it just calls our own
// same-origin /api/ai/complete endpoint. Plain classic script (matches js/tripo.js), exposed
// as window.NBookAI for inline <script> callers.
(function () {
  class AIError extends Error {
    constructor(data, status) {
      super((data && (data.message || data.error)) || 'AI error');
      this.data = data;
      this.status = status;
      this.notConfigured = !!(data && data.error === 'not_configured');
      this.refused = !!(data && data.error === 'refused');
    }
  }

  async function complete(action, input) {
    const res = await fetch('/api/ai/complete', {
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

  window.NBookAI = { complete, generateOutline, draftChapter, rewrite, summarize, continueWriting, suggestTitles, chat, AIError };
})();
