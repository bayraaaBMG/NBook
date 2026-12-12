// NBook — Open Library cover proxy. Every covers.openlibrary.org image answers with a redirect to
// a slow archive.org host; serving it from here lets Vercel's CDN cache each cover for a year
// (covers by numeric id never change), so the Library's first screen loads from the edge.
//
// Fixed upstream host, numeric id and S/M/L size only — never an open proxy.
const MAX_BYTES = 2 * 1024 * 1024;
const FINAL_HOSTS = /(^|\.)(openlibrary\.org|archive\.org)$/;

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).end(); return; }
  const id = String(req.query.id || '');
  const size = String(req.query.s || 'M');
  if (!/^\d{1,12}$/.test(id) || !/^[SML]$/.test(size)) { res.status(400).end(); return; }
  try {
    const upstream = await fetch(`https://covers.openlibrary.org/b/id/${id}-${size}.jpg?default=false`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'NBook/1.0 (+https://nbook-topaz.vercel.app)' },
      signal: AbortSignal.timeout(9000),
    });
    const type = upstream.headers.get('content-type') || '';
    if (upstream.status === 404) {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.status(404).end(); return;
    }
    if (!upstream.ok || !/^image\/(jpeg|png|gif|webp)$/.test(type.split(';')[0].trim()) || !FINAL_HOSTS.test(new URL(upstream.url || 'https://covers.openlibrary.org/').hostname)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).end(); return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) { res.setHeader('Cache-Control', 'no-store'); res.status(502).end(); return; }
    res.setHeader('Content-Type', type.split(';')[0].trim());
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(req.method === 'HEAD' ? undefined : buf);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).end();
  }
};
