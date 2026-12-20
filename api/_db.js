// CampusRAG Tutor — database layer
// Database: Vercel Blob (private document store, store "campusrag-db").
// Records are JSON documents organised in collections:
//   campusrag/documents/{clientId}/{id}.json  — saved documents + chunks
//   campusrag/qa/{clientId}/{id}.json         — question/answer log
//   campusrag/stats.json                      — community aggregate counters
import { put, get, list } from "@vercel/blob";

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
  await put(pathname, JSON.stringify(obj), {
    access: ACCESS,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json"
  });
}

export async function getJSON(pathname) {
  try {
    const result = await get(pathname, { access: ACCESS });
    if (!result || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function listJSON(prefix, limit = 100) {
  const { blobs } = await list({ prefix, limit });
  const records = [];
  for (const blob of blobs) {
    const record = await getJSON(blob.pathname);
    if (record) records.push(record);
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
