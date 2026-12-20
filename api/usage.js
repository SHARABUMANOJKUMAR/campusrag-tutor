// POST /api/usage — server-side usage metering with plan-limit enforcement.
// Body: { ownerId, kind: "document"|"question", docHash? }
// Returns { allowed, reason?, usage } — the app blocks the action and shows
// the upgrade prompt when allowed=false. GET returns current usage.
import { dbReady, dbUnavailable, send, parseBody, cleanId } from "./_db.js";
import { getSubscription, getUsage, recordUsage, PLANS } from "./_plans.js";

function usageView(usage, plan) {
  return {
    month: usage.month,
    documentsUsed: usage.documents.length,
    documentsLimit: plan.limits.documentsPerMonth === Infinity ? null : plan.limits.documentsPerMonth,
    questionsUsed: usage.questions,
    questionsLimit: plan.limits.questionsPerMonth === Infinity ? null : plan.limits.questionsPerMonth
  };
}

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  const ownerId = cleanId(req.method === "GET" ? (req.query.ownerId || "") : (parseBody(req).ownerId || ""));
  if (!ownerId || ownerId === "anon") return send(res, 400, { ok: false, error: "Missing account id." });
  try {
    const sub = await getSubscription(ownerId);
    const plan = PLANS[sub.plan] || PLANS.free;
    if (req.method === "GET") {
      const usage = await getUsage(ownerId);
      return send(res, 200, { ok: true, plan: sub.plan, usage: usageView(usage, plan) });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
    const body = parseBody(req);
    const kind = body.kind === "document" ? "document" : "question";
    const docHash = body.docHash ? String(body.docHash) : null;
    const before = await getUsage(ownerId);

    if (kind === "document") {
      const isNew = docHash && !before.documents.includes(docHash);
      if (isNew && before.documents.length >= plan.limits.documentsPerMonth) {
        return send(res, 200, { ok: true, allowed: false, reason: "document-limit", plan: sub.plan, usage: usageView(before, plan) });
      }
    } else {
      if (before.questions >= plan.limits.questionsPerMonth) {
        return send(res, 200, { ok: true, allowed: false, reason: "question-limit", plan: sub.plan, usage: usageView(before, plan) });
      }
    }
    const usage = await recordUsage(ownerId, kind, docHash);
    return send(res, 200, { ok: true, allowed: true, plan: sub.plan, usage: usageView(usage, plan) });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Usage metering unavailable." });
  }
}
