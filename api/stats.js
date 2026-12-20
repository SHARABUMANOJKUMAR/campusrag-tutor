// GET /api/stats — community statistics from the database.
// Counts are recomputed from the stored records (source of truth), so the
// numbers stay correct even if an aggregate write races or lags.
import { dbReady, dbUnavailable, send, listJSON, readStats } from "./_db.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  }
  try {
    const [docs, qas, aggregate] = await Promise.all([
      listJSON("campusrag/documents/", 500),
      listJSON("campusrag/qa/", 500),
      readStats()
    ]);
    const answered = qas.filter((q) => !q.noAnswer);
    const totalDocuments = Math.max(docs.length, aggregate.totalDocuments || 0);
    const totalQuestions = Math.max(qas.length, aggregate.totalQuestions || 0);
    const answeredCount = Math.max(answered.length, aggregate.answeredCount || 0);
    const confidenceSum = answered.length
      ? answered.reduce((sum, q) => sum + (Number(q.confidence) || 0), 0)
      : (aggregate.confidenceSum || 0);
    const recentQuestions = (qas.length
      ? qas.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice(0, 20).map((q) => ({ question: q.question, confidence: q.confidence, createdAt: q.createdAt }))
      : (aggregate.recentQuestions || []));
    return send(res, 200, {
      ok: true,
      db: "Vercel Blob (private document store: campusrag-db)",
      totalDocuments,
      totalQuestions,
      answeredCount,
      avgConfidence: answeredCount ? Math.round(confidenceSum / answeredCount) : 0,
      recentQuestions,
      updatedAt: aggregate.updatedAt || null
    });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Could not read community stats." });
  }
}
