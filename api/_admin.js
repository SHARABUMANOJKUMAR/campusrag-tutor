// CampusRAG Admin auth — server-only. Password verified against SHA-256 hash.
// Preferred: set ADMIN_PASS_HASH + ADMIN_SESSION_SECRET in Vercel env.
// Fallback hash below (hash only, never plaintext) until env is set.
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { csrfFor, csrfOk } from "./_security.js";
export { csrfFor };
import { createHash } from "node:crypto";
import { getJSON, putJSON, dbReady } from "./_db.js";

const FALLBACK_HASH = "1d18f066cc6da2d9b65d0ca6869efa537ce5750f1c6dcabf8c759e84e748a584";
export const ADMIN_USER = "Manoj";
const SESSION_TTL_MS = 12 * 3600 * 1000;

function passHash() { return (process.env.ADMIN_PASS_HASH || FALLBACK_HASH).toLowerCase(); }
function secret() { return process.env.ADMIN_SESSION_SECRET || ("campusrag-admin-" + passHash().slice(0, 24)); }
function sha256(s) { return createHash("sha256").update(String(s)).digest("hex"); }
function safeEq(a, b) {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
export function verifyCredentials(username, password) {
  return safeEq(String(username || ""), ADMIN_USER) && safeEq(sha256(password || ""), passHash());
}
export function issueSession() {
  // Fresh jti on every login = session rotation (old tokens are superseded
  // in the browser; logout clears the cookie).
  const payload = Buffer.from(JSON.stringify({ u: ADMIN_USER, jti: randomBytes(12).toString("base64url"), iat: Date.now(), exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const sig = createHmac("sha256", secret()).update(payload).digest("base64url");
  return payload + "." + sig;
}
export function verifySession(token) {
  try {
    const [payload, sig] = String(token || "").split(".");
    if (!payload || !sig) return false;
    const expect = createHmac("sha256", secret()).update(payload).digest("base64url");
    if (!safeEq(sig, expect)) return false;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.u === ADMIN_USER && data.exp > Date.now();
  } catch { return false; }
}
export function cookieToken(req) {
  const raw = String(req.headers.cookie || "");
  const m = raw.match(/(?:^|;\s*)cr_admin=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}
export function requireAdmin(req) {
  const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return verifySession(bearer) || verifySession(cookieToken(req));
}
// Admin guard for state-changing routes: session + CSRF (cookie path).
// CSRF applies only when the cookie session is the credential in use;
// a Bearer-authenticated request is not ambient, so a stale/invalid
// cookie riding along must not force a CSRF token.
export function requireAdminWrite(req) {
  if (!requireAdmin(req)) return false;
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE") {
    const ct = cookieToken(req);
    if (ct && verifySession(ct)) return csrfOk(req, ct);
    return true;
  }
  return true;
}
export function sessionCookie(token, clear) {
  const base = "cr_admin=" + (clear ? "" : encodeURIComponent(token)) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + (clear ? 0 : SESSION_TTL_MS / 1000);
  return base;
}
// Rate limit: 5 attempts / 15 min / IP (Blob-backed, memory fallback)
const memAttempts = new Map();
export async function loginAllowed(ip) {
  const now = Date.now(); const windowMs = 15 * 60 * 1000;
  let list = memAttempts.get(ip) || [];
  if (dbReady()) { try { list = (await getJSON("campusrag/admin-attempts/" + ip.replace(/[^a-zA-Z0-9_-]/g, "_") + ".json")) || list; } catch {} }
  list = list.filter((t) => now - t < windowMs);
  return { allowed: list.length < 5, attempts: list };
}
export async function recordAttempt(ip, list) {
  const next = [...(list || []), Date.now()].slice(-20);
  memAttempts.set(ip, next);
  if (dbReady()) { try { await putJSON("campusrag/admin-attempts/" + ip.replace(/[^a-zA-Z0-9_-]/g, "_") + ".json", next); } catch {} }
}
export async function clearAttempts(ip) {
  memAttempts.delete(ip);
  if (dbReady()) { try { await putJSON("campusrag/admin-attempts/" + ip.replace(/[^a-zA-Z0-9_-]/g, "_") + ".json", []); } catch {} }
}
