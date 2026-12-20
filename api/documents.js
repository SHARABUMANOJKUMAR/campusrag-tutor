// POST /api/documents  — save a document (metadata + text + chunks)
// GET  /api/documents?clientId=... — list the client's saved documents
import { dbReady, dbUnavailable, send, putJSON, listJSON, updateStats, uid, cleanId } from "./_db.js";
import { rateLimit as secRateLimit, jsonBody, cleanText, serverError } from "./_security.js";

const MAX_TEXT = 300000;

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  try {
    if (req.method === "POST") {
      if (!(await secRateLimit(req, res, "upload", 20, 60000))) return;
      const body = jsonBody(req, res, 1048576);
      if (!body) return;
      const clientId = cleanId(body.clientId);
      const text = cleanText(body.text, MAX_TEXT, true);
      const printable = text.replace(/[^\x20-\x7E\n\t\u0900-\u097F\u0C00-\u0C7F]/g, "").length;
      if (text.length > 200 && printable / text.length < 0.7) {
        return send(res, 400, { ok: false, error: "That file could not be read as text. Please upload a PDF, DOCX or TXT document." });
      }
      if (text.trim().length < 20) {
        return send(res, 400, { ok: false, error: "Document text is too short to save." });
      }
      const title = cleanText(body.title, 120).trim() ||
        text.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 80) || "Untitled document";
      const chunks = Array.isArray(body.chunks)
        ? body.chunks.slice(0, 200).map((c) => cleanText(c, 4000, true))
        : [];
      const record = {
        id: uid(),
        clientId,
        title,
        type: cleanText(body.type || "General Document", 60),
        chunkCount: Number(body.chunkCount) || chunks.length,
        charCount: text.length,
        text,
        chunks,
        createdAt: new Date().toISOString()
      };
      await putJSON(`campusrag/documents/${clientId}/${record.id}.json`, record);
      await updateStats((s) => { s.totalDocuments += 1; });
      return send(res, 201, { ok: true, id: record.id, title: record.title, createdAt: record.createdAt });
    }

    if (req.method === "GET") {
      const clientId = cleanId(req.query.clientId);
      // Scale: paginate (default 20, max 50) + short private cache so repeat
      // library opens don't re-list Blob records every time.
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
      res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
      const records = await listJSON(`campusrag/documents/${clientId}/`, limit);
      records.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return send(res, 200, {
        ok: true,
        documents: records.map((r) => ({
          id: r.id, title: r.title, type: r.type, chunkCount: r.chunkCount,
          charCount: r.charCount, text: r.text, createdAt: r.createdAt
        }))
      });
    }

    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  } catch (err) {
    return serverError(res, "Could not save the document. Local mode still works.");
  }
}
