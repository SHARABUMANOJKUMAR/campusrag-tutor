// POST /api/feedback — store customer-satisfaction signals (real DB records).
// Body: { ownerId, kind: "thumbs"|"report"|"nps", rating?: 1|-1, stars?: 1..5,
//         comment?, question?, answer?, confidence? }
// Feedback is also mirrored to Firestore from the browser (feedback / nps
// collections). The founder dashboard reads aggregates from here.
import { dbReady, dbUnavailable, send, cleanId, putJSON, uid } from "./_db.js";
import { rateLimit, rateLimitKey, jsonBody, cleanText, serverError } from "./_security.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await rateLimit(req, res, "feedback", 30, 60000))) return;
  const body = jsonBody(req, res, 16384);
  if (!body) return;
  const ownerId = cleanId(body.ownerId || "");
  const kind = ["thumbs", "report", "nps"].includes(body.kind) ? body.kind : "thumbs";
  if (!ownerId || ownerId === "anon") return send(res, 400, { ok: false, error: "Missing account id." });
  if (!(await rateLimitKey(req, res, "feedback-owner", ownerId, 30, 60000))) return;
  const starsNum = Number(body.stars);
  if (kind === "nps" && (!Number.isInteger(starsNum) || starsNum < 1 || starsNum > 5)) {
    return send(res, 400, { ok: false, error: "Choose 1–5 stars." });
  }
  const record = {
    id: uid(), ownerId, kind,
    rating: kind === "thumbs" ? (Number(body.rating) < 0 ? -1 : 1) : null,
    stars: kind === "nps" ? starsNum : null,
    comment: cleanText(body.comment, 500),
    question: cleanText(body.question, 500),
    answer: cleanText(body.answer, 1500, true),
    confidence: Number(body.confidence) || 0,
    plan: String(body.plan || "free").slice(0, 20),
    at: new Date().toISOString()
  };
  try {
    await putJSON("campusrag/feedback/" + record.id + ".json", record);
    return send(res, 200, { ok: true, id: record.id, message: "Thank you — your feedback helps us improve." });
  } catch (err) {
    return serverError(res, "Feedback could not be saved right now.");
  }
}
