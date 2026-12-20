// POST /api/feedback — store customer-satisfaction signals (real DB records).
// Body: { ownerId, kind: "thumbs"|"report"|"nps", rating?: 1|-1, stars?: 1..5,
//         comment?, question?, answer?, confidence? }
// Feedback is also mirrored to Firestore from the browser (feedback / nps
// collections). The founder dashboard reads aggregates from here.
import { dbReady, dbUnavailable, send, parseBody, cleanId, putJSON, uid } from "./_db.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const body = parseBody(req);
  const ownerId = cleanId(body.ownerId || "");
  const kind = ["thumbs", "report", "nps"].includes(body.kind) ? body.kind : "thumbs";
  if (!ownerId || ownerId === "anon") return send(res, 400, { ok: false, error: "Missing account id." });
  const record = {
    id: uid(), ownerId, kind,
    rating: kind === "thumbs" ? (Number(body.rating) < 0 ? -1 : 1) : null,
    stars: kind === "nps" ? Math.max(1, Math.min(5, Number(body.stars) || 0)) : null,
    comment: String(body.comment || "").slice(0, 500),
    question: String(body.question || "").slice(0, 500),
    answer: String(body.answer || "").slice(0, 1500),
    confidence: Number(body.confidence) || 0,
    plan: String(body.plan || "free").slice(0, 20),
    at: new Date().toISOString()
  };
  if (kind === "nps" && !record.stars) return send(res, 400, { ok: false, error: "Choose 1–5 stars." });
  try {
    await putJSON("campusrag/feedback/" + record.id + ".json", record);
    return send(res, 200, { ok: true, id: record.id, message: "Thank you — your feedback helps us improve." });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Feedback could not be saved right now." });
  }
}
