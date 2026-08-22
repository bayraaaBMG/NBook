// NBook — Vercel serverless function. Project Gutenberg's raw text/HTML files don't send
// CORS headers, so the browser can't fetch() them directly from nbook-topaz.vercel.app; this
// proxies the request server-side (server-to-server requests aren't subject to CORS).
//
// Host-allowlisted to gutenberg.org only — never forwards to an arbitrary caller-supplied
// host, so this can't be turned into an open proxy / SSRF vector.
const ALLOWED_HOSTS = ['www.gutenberg.org', 'gutenberg.org'];
const MAX_BYTES = 6 * 1024 * 1024; // a long novel is well under this

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const target = req.query.url;
  if (!target || typeof target !== 'string') {
    res.status(400).json({ error: 'missing_url' });
    return;
  }

  let parsed;
  try {
    parsed = new URL(target);
  } catch (err) {
    res.status(400).json({ error: 'invalid_url' });
    return;
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.includes(parsed.hostname)) {
    res.status(400).json({ error: 'host_not_allowed', message: 'Зөвхөн gutenberg.org хаяг зөвшөөрөгдөнө.' });
    return;
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'NBook/1.0 (+https://nbook-topaz.vercel.app)' },
    });
    if (!upstream.ok) {
      res.status(502).json({ error: 'upstream_error', status: upstream.status });
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'text/plain';
    const text = await upstream.text();
    const truncated = text.length > MAX_BYTES;
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Gutenberg texts are static
    res.status(200).json({
      text: truncated ? text.slice(0, MAX_BYTES) : text,
      truncated,
      contentType,
    });
  } catch (err) {
    res.status(502).json({ error: 'fetch_failed', message: String((err && err.message) || err) });
  }
};
