// CampusRAG Tutor — database layer
// Database: Vercel Blob (private document store, store "campusrag-db").
// Records are JSON documents organised in collections:
//   campusrag/documents/{clientId}/{id}.json  — saved documents + chunks
//   campusrag/qa/{clientId}/{id}.json         — question/answer log
//   campusrag/stats.json                      — community aggregate counters
import { put, get, list } from "@vercel/blob";
import { createHash, createSign } from "node:crypto";

// Resilience (2026-12-20): if the Blob store is unavailable/suspended,
// fall back to Firestore (service account) so payments, feedback and
// metering keep working. Records live in kv_store {path, prefix, data}.
const FS_PROJECT = "onyx-incentive-457315-n8";
const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FS_PROJECT}/databases/(default)/documents`;
let _tok = { token: null, exp: 0 };
// Circuit breaker: on Firestore quota (429) or slow responses, skip the
// Firestore fallback for a few minutes so API calls stay fast on Blob
// alone instead of timing out into the client's "Local mode".
let _fsDownUntil = 0;
function fsDown() { return Date.now() < _fsDownUntil; }
function fsTrip(status) { if (status === 429 || status >= 500) _fsDownUntil = Date.now() + 5 * 60 * 1000; }
function fsFetch(url, opts) {
  return fetch(url, { ...(opts || {}), signal: AbortSignal.timeout(3000) });
}
async function fsToken() {
  if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return null;
  const now = Math.floor(Date.now() / 1000);
  if (_tok.token && _tok.exp > now + 60) return _tok.token;
  try {
    const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
      iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
    });
    const signer = createSign("RSA-SHA256");
    signer.update(unsigned);
    const jwt = unsigned + "." + signer.sign(sa.private_key, "base64url");
    const res = await fsFetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + encodeURIComponent(jwt)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) return null;
    _tok = { token: data.access_token, exp: now + (data.expires_in || 3600) };
    return _tok.token;
  } catch (e) { return null; }
}
function kvId(pathname) { return createHash("sha256").update(pathname).digest("hex").slice(0, 40); }
function kvPrefix(pathname) { const i = pathname.lastIndexOf("/"); return i >= 0 ? pathname.slice(0, i + 1) : ""; }
async function fsPut(pathname, obj) {
  if (fsDown()) throw new Error("Firestore fallback cooling down (quota)");
  const token = await fsToken();
  if (!token) throw new Error("Firestore fallback unavailable");
  const res = await fsFetch(`${FS_BASE}/kv_store/${kvId(pathname)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ fields: {
      path: { stringValue: pathname },
      prefix: { stringValue: kvPrefix(pathname) },
      data: { stringValue: JSON.stringify(obj).slice(0, 900000) }
    } })
  });
  if (!res.ok) { fsTrip(res.status); throw new Error("Firestore fallback write failed: HTTP " + res.status); }
}
async function fsGet(pathname) {
  if (fsDown()) return null;
  const token = await fsToken();
  if (!token) return null;
  const res = await fsFetch(`${FS_BASE}/kv_store/${kvId(pathname)}`, { headers: { Authorization: "Bearer " + token } });
  if (!res.ok) { fsTrip(res.status); return null; }
  const data = await res.json().catch(() => ({}));
  const raw = data.fields && data.fields.data && data.fields.data.stringValue;
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function fsList(prefix, limit = 100) {
  if (fsDown()) return [];
  const token = await fsToken();
  if (!token) return [];
  const res = await fsFetch(FS_BASE + ":runQuery", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: "kv_store" }],
      where: { fieldFilter: { field: { fieldPath: "prefix" }, op: "EQUAL", value: { stringValue: prefix } } },
      limit
    } })
  });
  const rows = await res.json().catch(() => []);
  if (!res.ok || !Array.isArray(rows)) { fsTrip(res.status); return []; }
  const out = [];
  for (const r of rows) {
    if (!r.document) continue;
    const raw = r.document.fields && r.document.fields.data && r.document.fields.data.stringValue;
    if (!raw) continue;
    try { out.push(JSON.parse(raw)); } catch (e) {}
  }
  return out;
}

const ACCESS = "private";

export function dbReady() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function cleanId(value) {
  const cleaned = String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned || "anon";
}

export function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

export function send(res, status, obj) {
  res.status(status).json(obj);
}

export function dbUnavailable(res) {
  return send(res, 503, {
    ok: false,
    fallback: true,
    error: "Database is not reachable right now. The app keeps working in local mode."
  });
}

export async function putJSON(pathname, obj) {
  try {
    await put(pathname, JSON.stringify(obj), {
      access: ACCESS,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json"
    });
  } catch (e) {
    await fsPut(pathname, obj);
  }
}

export async function getJSON(pathname) {
  try {
    const result = await get(pathname, { access: ACCESS });
    if (!result || !result.stream) return fsGet(pathname);
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch {
    return fsGet(pathname);
  }
}

// Cheap count: list() metadata only, no per-record downloads (scale fix).
export async function blobCount(prefix, limit = 1000) {
  const { blobs } = await list({ prefix, limit });
  return blobs.length;
}

export async function listJSON(prefix, limit = 100) {
  let records = [];
  let blobOk = false;
  try {
    const { blobs } = await list({ prefix, limit });
    blobOk = true;
    const fetched = await Promise.all(blobs.map((b) => getJSON(b.pathname).catch(() => null)));
    records = fetched.filter(Boolean);
  } catch (e) { records = []; }
  // Firestore fallback only when Blob itself failed — an empty Blob
  // prefix is a legitimate empty result, not a reason to pay a
  // Firestore round-trip (and quota) on every call.
  if (!blobOk) {
    try { records = await fsList(prefix, limit); } catch (e) { records = []; }
  }
  return records;
}

const STATS_PATH = "campusrag/stats.json";

export function emptyStats() {
  return {
    totalDocuments: 0,
    totalQuestions: 0,
    answeredCount: 0,
    confidenceSum: 0,
    recentQuestions: [],
    updatedAt: null
  };
}

export async function readStats() {
  return (await getJSON(STATS_PATH)) || emptyStats();
}

export async function updateStats(mutator) {
  const stats = await readStats();
  mutator(stats);
  stats.updatedAt = new Date().toISOString();
  await putJSON(STATS_PATH, stats);
  return stats;
}
