// CampusRAG scale helpers (1-lakh-user hardening, 2026-12-20)
// - Per-instance in-memory cache (warm serverless instances serve repeats free)
// - Blob-backed answer cache (survives cold starts; shared across instances)
// - Token-bucket rate limiter (in-memory fast path + Blob minute-window counter)
// - Payload limits + graceful 429/413 responses
import { createHash } from "node:crypto";
import { getJSON, putJSON, dbReady } from "./_db.js";

// ---------- In-memory cache (per warm instance) ----------
const mem = new Map();
export function memGet(key) {
  const e = mem.get(key);
  if (!e) return null;
  if (Date.now() > e.exp) { mem.delete(key); return null; }
  return e.val;
}
export function memSet(key, val, ttlMs = 60000) {
  if (mem.size > 500) mem.clear(); // crude bound; cache is best-effort
  mem.set(key, { val, exp: Date.now() + ttlMs });
}

// ---------- Request deduping (collapse identical in-flight requests) ----------
const inflight = new Map();
export function dedupe(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// ---------- Answer cache (doc hash + normalized question) ----------
export function normalizeQ(q) {
  return String(q || "").toLowerCase().replace(/[^a-z0-9\u0C00-\u0C7F\u0900-\u097F ]/gi, " ").replace(/\s+/g, " ").trim().slice(0, 300);
}
export function answerCacheKey(documentId, question, docHash) {
  const base = `${docHash || documentId || "nodoc"}|${normalizeQ(question)}`;
  return "campusrag/cache/qa/" + createHash("sha256").update(base).digest("hex").slice(0, 40) + ".json";
}
export async function answerCacheGet(documentId, question, docHash) {
  const key = answerCacheKey(documentId, question, docHash);
  const hit = memGet(key);
  if (hit) return { ...hit, cacheLayer: "memory" };
  if (!dbReady()) return null;
  const rec = await getJSON(key).catch(() => null);
  if (rec) { memSet(key, rec, 10 * 60000); return { ...rec, cacheLayer: "blob" }; }
  return null;
}
export async function answerCacheSet(documentId, question, docHash, record) {
  const key = answerCacheKey(documentId, question, docHash);
  memSet(key, record, 10 * 60000);
  if (dbReady()) { try { await putJSON(key, record); } catch (e) { /* cache is best-effort */ } }
}

// ---------- Rate limiter: token bucket (memory) + Blob minute window ----------
const buckets = new Map();
export function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "unknown").split(",")[0].trim();
}
// Returns {allowed, retryAfterSec}. Memory bucket refills continuously;
// Blob counter is a coarse cross-instance backstop (checked 1 in 10 requests
// to keep Blob ops cheap).
export async function rateLimit(req, ownerKey, { capacity = 60, refillPerSec = 1 } = {}) {
  const key = `${ownerKey || clientIp(req)}`;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) { b = { tokens: capacity, last: now, n: 0 }; buckets.set(key, b); }
  b.tokens = Math.min(capacity, b.tokens + ((now - b.last) / 1000) * refillPerSec);
  b.last = now; b.n++;
  if (buckets.size > 2000) buckets.clear();
  if (b.tokens < 1) return { allowed: false, retryAfterSec: refillPerSec > 0 ? Math.ceil((1 - b.tokens) / refillPerSec) : 60 };
  b.tokens -= 1;
  // Cross-instance backstop via Blob minute-window (sampled to save ops).
  if (dbReady() && b.n % 10 === 0) {
    try {
      const win = Math.floor(now / 60000);
      const path = `campusrag/ratelimit/${createHash("sha256").update(key).digest("hex").slice(0, 24)}-${win}.json`;
      const rec = (await getJSON(path)) || { count: 0 };
      rec.count += 10;
      await putJSON(path, rec);
      if (rec.count > capacity * 3) return { allowed: false, retryAfterSec: 60 - Math.floor((now % 60000) / 1000) };
    } catch (e) { /* limiter backstop is best-effort; memory bucket already applied */ }
  }
  return { allowed: true, retryAfterSec: 0 };
}
export function tooMany(res, retryAfterSec, message) {
  res.setHeader("Retry-After", String(retryAfterSec || 30));
  res.status(429).json({ ok: false, fallback: true, error: message || "Too many requests right now. Please wait a few seconds and try again — your local answers still work." });
}

// ---------- Payload guard ----------
export function bodyTooLarge(req, maxBytes = 512 * 1024) {
  const len = Number(req.headers["content-length"] || 0);
  return len > maxBytes;
}

// ---------- Batched stats (avoid read-modify-write contention on stats.json) ----------
// Accumulates increments in memory per instance; flushes every 10 increments
// or 5s. At 1-lakh scale the shared stats file is the #1 contention point —
// batching cuts Blob writes ~10x. Flush is best-effort; readStats merges.
let pending = null, pendingCount = 0, flushTimer = null;
export function queueStats(mutator, flushFn) {
  if (!pending) pending = [];
  pending.push(mutator); pendingCount++;
  const doFlush = async () => {
    const muts = pending; pending = null; pendingCount = 0;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (muts && muts.length) { try { await flushFn((s) => muts.forEach((m) => m(s))); } catch (e) { /* next flush retries via fresh reads */ } }
  };
  if (pendingCount >= 10) return doFlush();
  if (!flushTimer) flushTimer = setTimeout(doFlush, 5000);
  return Promise.resolve();
}
