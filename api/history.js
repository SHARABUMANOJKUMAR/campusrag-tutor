// GET /api/history?clientId=... — the client's recent Q&A from the database
import { dbReady, dbUnavailable, send, listJSON, cleanId } from "./_db.js";
import { rateLimit, serverError } from "./_security.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!(await rateLimit(req, res, "history", 60, 60000))) return;
  try {
    const clientId = cleanId(req.query.clientId);
    const records = await listJSON(`campusrag/qa/${clientId}/`, 100);
    records.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return send(res, 200, {
      ok: true,
      items: records.slice(0, 50).map((r) => ({
        id: r.id,
        question: r.question,
        answer: r.answer,
        confidence: r.confidence,
        noAnswer: r.noAnswer,
        language: r.language,
        documentId: r.documentId,
        createdAt: r.createdAt
      }))
    });
  } catch (err) {
    return serverError(res, "Could not read history.");
  }
}
