// GET /api/subscription?ownerId= — current plan + usage + payments mode.
// The app calls this on load and after checkout; it also syncs the result
// into Firestore (subscriptions/{ownerId}) from the browser session.
import { dbReady, dbUnavailable, send, cleanId } from "./_db.js";
import { rateLimit, serverError } from "./_security.js";
import { getSubscription, getUsage, publicPlan, PLANS, cashfreeConfigured } from "./_plans.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await rateLimit(req, res, "subscription", 60, 60000))) return;
  const ownerId = cleanId(req.query.ownerId || "");
  if (!ownerId || ownerId === "anon") return send(res, 400, { ok: false, error: "Missing account id." });
  try {
    const [sub, usage] = await Promise.all([getSubscription(ownerId), getUsage(ownerId)]);
    const plan = PLANS[sub.plan] || PLANS.free;
    return send(res, 200, {
      ok: true,
      paymentsMode: cashfreeConfigured() ? (process.env.CASHFREE_ENV === "production" ? "live" : "sandbox") : "test",
      subscription: {
        plan: sub.plan, status: sub.status, cycle: sub.cycle || null,
        periodEnd: sub.periodEnd || null, activatedAt: sub.activatedAt || null,
        source: sub.source || "default", expiredPlan: sub.expiredPlan || null
      },
      planDetails: publicPlan(sub.plan),
      usage: {
        month: usage.month,
        documentsUsed: usage.documents.length,
        documentsLimit: plan.limits.documentsPerMonth === Infinity ? null : plan.limits.documentsPerMonth,
        questionsUsed: usage.questions,
        questionsLimit: plan.limits.questionsPerMonth === Infinity ? null : plan.limits.questionsPerMonth
      }
    });
  } catch (err) {
    return serverError(res, "Could not load subscription.");
  }
}
