// NBook — small HTTP helpers shared by the /api functions.

class HttpError extends Error {
  constructor(status, code, message, headers) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.publicMessage = message;
    this.headers = headers || {};
  }
}

// Same-origin API: no Access-Control-Allow-* headers are ever sent, so browsers refuse
// cross-origin calls. OPTIONS (a CORS preflight) is answered without allow headers, which makes
// the preflight fail for any other origin. Returns true when the request was fully handled.
function handleMethod(req, res, allowed) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', allowed.concat('OPTIONS').join(', '));
    res.status(204).end();
    return true;
  }
  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', allowed.join(', '));
    res.status(405).json({ error: 'method_not_allowed' });
    return true;
  }
  return false;
}

// JSON object body or 400. Vercel parses application/json bodies into req.body.
function requireJsonBody(req) {
  const b = req.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    throw new HttpError(400, 'invalid_body', 'Хүсэлтийн өгөгдөл буруу байна.');
  }
  return b;
}

// Single exit for errors: known HttpErrors become their status + public message; anything else
// is logged server-side and returned as a generic 500/502 — internal details, upstream error
// text and keys never reach the client.
function sendError(res, err, fallbackCode) {
  if (err instanceof HttpError) {
    Object.entries(err.headers).forEach(([k, v]) => res.setHeader(k, v));
    const body = { error: err.code };
    if (err.publicMessage) body.message = err.publicMessage;
    res.status(err.status).json(body);
    return;
  }
  console.error('NBook API error —', err);
  res.status(502).json({ error: fallbackCode || 'server_error', message: 'Серверийн алдаа гарлаа. Дахин оролдоно уу.' });
}

module.exports = { HttpError, handleMethod, requireJsonBody, sendError };
