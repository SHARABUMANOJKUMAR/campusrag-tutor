// POST /api/documents  — save a document (metadata + text + chunks)
// GET  /api/documents?clientId=... — list the client's saved documents
import { dbReady, dbUnavailable, parseBody, send, putJSON, listJSON, updateStats, uid, cleanId } from "./_db.js";

const MAX_TEXT = 300000;

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  try {
    if (req.method === "POST") {
      const body = parseBody(req);
      const clientId = cleanId(body.clientId);
      const text = String(body.text || "").slice(0, MAX_TEXT);
      if (text.trim().length < 20) {
        return send(res, 400, { ok: false, error: "Document text is too short to save." });
      }
      const title = String(body.title || "").trim().slice(0, 120) ||
        text.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 80) || "Untitled document";
      const chunks = Array.isArray(body.chunks)
        ? body.chunks.slice(0, 200).map((c) => String(c).slice(0, 4000))
        : [];
      const record = {
        id: uid(),
        clientId,
        title,
        type: String(body.type || "General Document").slice(0, 60),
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
      const records = await listJSON(`campusrag/documents/${clientId}/`, 50);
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
    return send(res, 500, { ok: false, fallback: true, error: "Could not save the document. Local mode still works." });
  }
}
