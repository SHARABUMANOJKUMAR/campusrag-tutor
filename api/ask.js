// POST /api/ask — log a question + answer (with confidence) to the database
// Scale hardening (2026-12-20): rate limit, payload cap, answer cache
// (doc hash + normalized question), deduped writes, batched stats updates.
import { dbReady, dbUnavailable, parseBody, send, putJSON, updateStats, readStats, uid, cleanId } from "./_db.js";
import { rateLimit, tooMany, bodyTooLarge, answerCacheGet, answerCacheSet, dedupe, queueStats, memGet, memSet } from "./_scale.js";
import { jsonBody, cleanText, rateLimit as ipRateLimit, rateLimitKey } from "./_security.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (bodyTooLarge(req, 64 * 1024)) {
    return send(res, 413, { ok: false, fallback: true, error: "Question payload too large. Please shorten the question." });
  }
  try {
    const body = jsonBody(req, res, 65536);
    if (!body) return;
    const clientId = cleanId(body.clientId);
    const question = cleanText(body.question, 500).trim();
    if (!question) return send(res, 400, { ok: false, error: "Question is required." });

    // Cross-instance IP ceiling (Firestore-backed): 180 asks/min per IP.
    // A full classroom on one college Wi-Fi IP stays well under this;
    // scripted abuse from one IP trips it on every instance.
    if (!(await ipRateLimit(req, res, "ask-ip", 180, 60000))) return;
    // Cross-instance per-client ceiling: 90 asks/min for one clientId.
    // Catches single-account abuse even when source IPs rotate; a real
    // student never asks 90 questions in a minute.
    if (!(await rateLimitKey(req, res, "ask-client", clientId, 90, 60000))) return;
    const rl = await rateLimit(req, `ask:${clientId}`, { capacity: 60, refillPerSec: 1 });
    if (!rl.allowed) return tooMany(res, rl.retryAfterSec, "You are asking very fast. Please wait a few seconds — your local answers still work.");

    const documentId = body.documentId ? cleanId(body.documentId) : null;
    const docHash = body.docHash ? cleanId(body.docHash) : null;

    // Answer cache: identical question on the same document within the
    // cache window returns the stored record id without a duplicate write.
    const cached = await answerCacheGet(documentId, question, docHash);
    if (cached && cached.id) {
      const stats = memGet("stats:total") || (await readStats().catch(() => null));
      return send(res, 200, { ok: true, id: cached.id, cached: true, cacheLayer: cached.cacheLayer, totalQuestions: stats ? stats.totalQuestions : undefined });
    }

    const noAnswer = Boolean(body.noAnswer);
    const confidence = noAnswer ? 0 : Math.max(0, Math.min(100, Number(body.confidence) || 0));
    const record = {
      id: uid(),
      clientId,
      documentId,
      question,
      answer: cleanText(body.answer, 4000, true),
      confidence,
      noAnswer,
      language: body.language === "te" ? "te" : "en",
      sourcesCount: Number(body.sourcesCount) || 0,
      createdAt: new Date().toISOString()
    };
    await dedupe(`ask:${clientId}:${record.id}`, () => putJSON(`campusrag/qa/${clientId}/${record.id}.json`, record));
    await answerCacheSet(documentId, question, docHash, { id: record.id, confidence, noAnswer, createdAt: record.createdAt });
    // Batched stats: flush every 10 asks / 5s instead of a write per ask.
    await queueStats((s) => {
      s.totalQuestions += 1;
      if (!noAnswer) { s.answeredCount += 1; s.confidenceSum += confidence; }
      s.recentQuestions.unshift({ question, confidence, createdAt: record.createdAt });
      s.recentQuestions = s.recentQuestions.slice(0, 20);
    }, updateStats);
    const stats = await readStats().catch(() => null);
    if (stats) memSet("stats:total", stats, 15000);
    return send(res, 201, { ok: true, id: record.id, totalQuestions: stats ? stats.totalQuestions : undefined });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Could not log the question. Local mode still works." });
  }
}
