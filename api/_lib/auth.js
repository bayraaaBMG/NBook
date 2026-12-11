// NBook — server-side Firebase ID token verification for the paid API endpoints.
//
// The caller's identity comes ONLY from a verified ID token (Authorization: Bearer <token>).
// Any uid/email in the request body is ignored.
//
// Authorization policy (who may use AI / Tripo), configurable without code changes:
//   NBOOK_API_REQUIRE_VERIFIED_EMAIL  "true" (default) → the token must carry email_verified=true.
//                                     Google sign-in tokens are verified; email/password accounts
//                                     are not until they verify their address.
//   NBOOK_API_ALLOWED_UIDS            optional comma-separated allowlist (e.g. for a private beta).
//                                     When set, every other signed-in user gets 403.
const { getAdmin } = require('./admin');
const { HttpError } = require('./http');

function bearerToken(req) {
  const h = req.headers && (req.headers.authorization || req.headers.Authorization);
  if (!h || typeof h !== 'string') return null;
  const m = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(h.trim());
  return m ? m[1] : null;
}

function policy() {
  const allow = (process.env.NBOOK_API_ALLOWED_UIDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    requireVerifiedEmail: (process.env.NBOOK_API_REQUIRE_VERIFIED_EMAIL || 'true').toLowerCase() !== 'false',
    allowedUids: allow.length ? new Set(allow) : null,
  };
}

// Resolves to { uid, email } or throws HttpError 401 / 403 / 503.
async function requireUser(req) {
  const admin = getAdmin();
  if (!admin) throw new HttpError(503, 'not_configured', 'Серверийн нэвтрэлтийн тохиргоо хийгдээгүй байна.');
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'unauthenticated', 'Нэвтэрнэ үү.', { 'WWW-Authenticate': 'Bearer' });
  let decoded;
  try {
    // checkRevoked: a disabled account or revoked session is rejected even before the token expires.
    decoded = await admin.auth.verifyIdToken(token, true);
  } catch (err) {
    const expired = err && err.code === 'auth/id-token-expired';
    throw new HttpError(401, expired ? 'token_expired' : 'invalid_token',
      expired ? 'Нэвтрэлтийн хугацаа дууссан. Дахин нэвтэрнэ үү.' : 'Нэвтрэлт хүчингүй байна. Дахин нэвтэрнэ үү.',
      { 'WWW-Authenticate': 'Bearer error="invalid_token"' });
  }
  const p = policy();
  if (p.allowedUids && !p.allowedUids.has(decoded.uid)) {
    throw new HttpError(403, 'forbidden', 'Энэ үйлдлийг ашиглах эрхгүй байна.');
  }
  if (p.requireVerifiedEmail && decoded.email_verified !== true) {
    throw new HttpError(403, 'email_not_verified', 'Энэ үйлдлийг ашиглахын тулд имэйл хаягаа баталгаажуулна уу.');
  }
  return { uid: decoded.uid, email: decoded.email || null };
}

module.exports = { requireUser, bearerToken };
