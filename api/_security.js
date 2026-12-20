// CampusRAG security helpers — shared by all API routes (2026-12-20 hardening).
// Rate limiting (Blob-backed sliding window + memory fallback), strict JSON
// body parsing with size limits, input sanitisation, honeypot/timing bot
// checks, CSRF tokens for cookie-authenticated admin POSTs, and generic
// error responses (no stack traces or internals to clients).
import { createHash, createHmac, timingSafeEqual, createSign } from "node:crypto";
import { dbReady, getJSON, putJSON, send } from "./_db.js";

export function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "unknown").trim();
}

function ipKey(bucket, ip) {
  const h = createHash("sha256").update(bucket + "|" + ip).digest("hex").slice(0, 24);
  return "campusrag/ratelimit/" + bucket + "-" + h + ".json";
}

const memWindows = new Map();

// Strongly-consistent rate limiting via Firestore (service account):
// each hit is a doc in ratelimit_hits; counting uses a single-field query
// (no composite index needed) with client-side window filtering and
// opportunistic cleanup of expired hits. Falls back to in-process memory
// when no service account is configured.
const FS_PROJECT = "onyx-incentive-457315-n8";
const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FS_PROJECT}/databases/(default)/documents`;
let _tok = { token: null, exp: 0 };
async function fsToken() {
  if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return null;
  const now = Math.floor(Date.now() / 1000);
  if (_tok.token && _tok.exp > now + 60) return _tok.token;
  const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  });
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const jwt = unsigned + "." + signer.sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + encodeURIComponent(jwt)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return null;
  _tok = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return _tok.token;
}
async function fsRateLimit(bucket, ip, limit, windowMs) {
  return fsRateLimitKey(bucket, ip, limit, windowMs);
}
async function fsRateLimitKey(bucket, keyValue, limit, windowMs) {
  const ip = keyValue;
  const token = await fsToken();
  if (!token) return null;
  const key = createHash("sha256").update(bucket + "|" + ip).digest("hex").slice(0, 32);
  const now = Date.now();
  const since = now - windowMs;
  const headers = { "Content-Type": "application/json", Authorization: "Bearer " + token };
  // Record this hit first, then count the window (strongly consistent).
  const createRes = await fetch(FS_BASE + "/ratelimit_hits", {
    method: "POST", headers,
    body: JSON.stringify({ fields: { k: { stringValue: key }, ts: { integerValue: String(now) } } })
  });
  if (!createRes.ok) return null;
  const qRes = await fetch(FS_BASE + ":runQuery", {
    method: "POST", headers,
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: "ratelimit_hits" }],
      where: { fieldFilter: { field: { fieldPath: "k" }, op: "EQUAL", value: { stringValue: key } } },
      limit: 300
    } })
  });
  const rows = await qRes.json().catch(() => []);
  if (!qRes.ok || !Array.isArray(rows)) return null;
  let count = 0; const expired = [];
  for (const r of rows) {
    if (!r.document) continue;
    const ts = Number((r.document.fields && r.document.fields.ts && r.document.fields.ts.integerValue) || 0);
    if (ts >= since) count++;
    else expired.push(r.document.name);
  }
  // Opportunistic cleanup keeps the collection small.
  for (const name of expired.slice(0, 20)) {
    fetch("https://firestore.googleapis.com/v1/" + name, { method: "DELETE", headers }).catch(() => {});
  }
  return count <= limit;
}

export async function rateLimit(req, res, bucket, limit, windowMs) {
  return rateLimitKey(req, res, bucket, clientIp(req), limit, windowMs);
}
// Limit by an application key (ownerId / email / phone) — catches abuse
// that rotates IPs but reuses one account or recipient.
export async function rateLimitKey(req, res, bucket, keyValue, limit, windowMs) {
  const ip = String(keyValue || clientIp(req));
  let allowed = null;
  try { allowed = await fsRateLimit(bucket, ip, limit, windowMs); } catch (e) { allowed = null; }
  if (req.query && req.query.debug === "1") res.setHeader("x-rl-mode", allowed === null ? "memory-fallback" : "firestore");
  if (allowed === null) {
    // Memory fallback (single-instance best effort).
    const now = Date.now();
    const memKey = bucket + "|" + ip;
    let mem = (memWindows.get(memKey) || []).filter((t) => now - t < windowMs);
    mem.push(now);
    memWindows.set(memKey, mem.slice(-limit * 2));
    allowed = mem.length <= limit;
    if (!allowed) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((mem[0] + windowMs - now) / 1000))));
    }
  } else if (!allowed) {
    res.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
  }
  if (!allowed) {
    send(res, 429, { ok: false, error: "Too many requests. Please wait a moment and try again." });
    return false;
  }
  return true;
}

// Strict JSON body: requires application/json on POST, enforces a size cap
// via Content-Length, and rejects malformed JSON with a generic 400.
// Returns the parsed object, or null after sending an error response.
export function jsonBody(req, res, maxBytes = 65536) {
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    const ct = String(req.headers["content-type"] || "").toLowerCase();
    if (ct && !ct.includes("application/json")) {
      send(res, 415, { ok: false, error: "Unsupported content type." });
      return null;
    }
    const len = Number(req.headers["content-length"] || 0);
    if (len > maxBytes) {
      send(res, 413, { ok: false, error: "Request is too large." });
      return null;
    }
  }
  let rawBody;
  try { rawBody = req.body; } catch (e) {
    // Platform body parser rejects malformed JSON on access.
    send(res, 400, { ok: false, error: "Invalid request." });
    return null;
  }
  if (!rawBody) return {};
  if (typeof rawBody === "string") {
    if (rawBody.length > maxBytes) {
      send(res, 413, { ok: false, error: "Request is too large." });
      return null;
    }
    try { return JSON.parse(rawBody); } catch (e) {
      send(res, 400, { ok: false, error: "Invalid request." });
      return null;
    }
  }
  return rawBody;
}

// Strip control characters (keeps \n \t for document text), collapse NULs,
// and cap length. Values are always rendered escaped client-side too.
export function cleanText(value, maxLen, keepNewlines = false) {
  let s = String(value ?? "");
  s = keepNewlines ? s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "") : s.replace(/[\u0000-\u001F\u007F]/g, " ");
  return s.slice(0, maxLen);
}

export function validEmail(email) {
  return typeof email === "string" && email.length <= 160 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

// Bot checks for public forms: honeypot field must stay empty, and when the
// client sends a form-start timestamp the submit must not be inhumanly fast.
// Missing fields are allowed (older cached pages) — rate limiting still applies.
export function botCheck(body) {
  if (!body || typeof body !== "object") return true;
  if (body.hp || body.website || body.company_url) return false;
  const ts = Number(body.formTs || 0);
  if (ts && Date.now() - ts < 1200) return false;
  return true;
}

export function safeEq(a, b) {
  const ba = Buffer.from(String(a ?? ""));
  const bb = Buffer.from(String(b ?? ""));
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}

// Internal server-to-server calls (e.g. verify-payment -> /api/email) carry
// this shared secret header. When the env var is unset (local/dev), internal
// checks pass so flows keep working; production has it set.
export function isInternalCall(req) {
  const secret = process.env.INTERNAL_API_SECRET || "";
  if (!secret) return true;
  return safeEq(String(req.headers["x-internal-secret"] || ""), secret);
}

export function internalHeaders() {
  const secret = process.env.INTERNAL_API_SECRET || "";
  return secret ? { "x-internal-secret": secret } : {};
}

// CSRF: token bound to the admin session token via HMAC. Required on
// cookie-authenticated admin POSTs (Bearer calls are not ambient, so they
// are exempt). Login and "me" responses hand the token to admin.js, which
// echoes it back in the x-csrf-token header.
export function csrfFor(sessionToken) {
  const secret = process.env.ADMIN_SESSION_SECRET || "campusrag-csrf-fallback";
  return createHmac("sha256", secret).update("csrf|" + String(sessionToken || "")).digest("base64url");
}

export function csrfOk(req, cookieTokenValue) {
  if (!cookieTokenValue) return true; // Bearer-authenticated: no ambient credential
  return safeEq(String(req.headers["x-csrf-token"] || ""), csrfFor(cookieTokenValue));
}

export function serverError(res, message = "Something went wrong. Please try again.") {
  return send(res, 500, { ok: false, fallback: true, error: message });
}
