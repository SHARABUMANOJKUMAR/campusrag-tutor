// POST /api/ask — log a question + answer (with confidence) to the database
import { dbReady, dbUnavailable, parseBody, send, putJSON, updateStats, uid, cleanId } from "./_db.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  }
  try {
    const body = parseBody(req);
    const clientId = cleanId(body.clientId);
    const question = String(body.question || "").trim().slice(0, 500);
    if (!question) return send(res, 400, { ok: false, error: "Question is required." });

    const noAnswer = Boolean(body.noAnswer);
    const confidence = noAnswer ? 0 : Math.max(0, Math.min(100, Number(body.confidence) || 0));
    const record = {
      id: uid(),
      clientId,
      documentId: body.documentId ? cleanId(body.documentId) : null,
      question,
      answer: String(body.answer || "").slice(0, 4000),
      confidence,
      noAnswer,
      language: body.language === "te" ? "te" : "en",
      sourcesCount: Number(body.sourcesCount) || 0,
      createdAt: new Date().toISOString()
    };
    await putJSON(`campusrag/qa/${clientId}/${record.id}.json`, record);
    const stats = await updateStats((s) => {
      s.totalQuestions += 1;
      if (!noAnswer) { s.answeredCount += 1; s.confidenceSum += confidence; }
      s.recentQuestions.unshift({ question, confidence, createdAt: record.createdAt });
      s.recentQuestions = s.recentQuestions.slice(0, 20);
    });
    return send(res, 201, { ok: true, id: record.id, totalQuestions: stats.totalQuestions });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Could not log the question. Local mode still works." });
  }
}
