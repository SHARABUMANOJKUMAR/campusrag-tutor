// GET /api/admin-stats — founder revenue dashboard data (real DB records).
// Access: header x-admin-key must match ADMIN_KEY when that env is set;
// otherwise the x-admin-email header must be on the founder allowlist.
// (Set ADMIN_KEY in Vercel env before public launch for hard protection.)
import { dbReady, dbUnavailable, send, listJSON } from "./_db.js";
import { safeEq, rateLimit } from "./_security.js";
import { listSubscriptions, listUpgrades, listUsageOwners, PLANS, monthKey, cashfreeConfigured } from "./_plans.js";

const ADMIN_EMAILS = ["sarabumanojkumar@gmail.com", "sharabumanoj123@gmail.com", "admin@kaizenqevents.click"];

function monthlyEquivalent(sub) {
  const plan = PLANS[sub.plan];
  if (!plan || sub.plan === "free") return 0;
  return sub.cycle === "annual" ? Math.round(plan.annual / 12) : plan.monthly;
}

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  // SECURITY: an email header is spoofable, so it never authorizes.
  // Access = admin session cookie/Bearer, or ADMIN_KEY (timing-safe).
  if (!(await rateLimit(req, res, "admin-stats", 30, 60000))) return;
  const adminKey = process.env.ADMIN_KEY || "";
  const givenKey = String(req.headers["x-admin-key"] || "");
  let authorized = adminKey ? safeEq(givenKey, adminKey) : false;
  if (!authorized) { try { const { requireAdmin } = await import("./_admin.js"); authorized = requireAdmin(req); } catch (e) {} }
  if (!authorized) return send(res, 403, { ok: false, error: "Founder access only." });

  try {
    const [subs, upgrades, usageRecords, feedback] = await Promise.all([listSubscriptions(), listUpgrades(), listUsageOwners(), listJSON("campusrag/feedback/", 1000)]);
    const thumbs = feedback.filter((f) => f.kind === "thumbs");
    const positive = thumbs.filter((f) => f.rating > 0).length;
    const nps = feedback.filter((f) => f.kind === "nps" && f.stars);
    const reports = feedback.filter((f) => f.kind === "report");
    const satisfaction = {
      totalFeedback: thumbs.length,
      satisfactionScore: thumbs.length ? Math.round((positive / thumbs.length) * 100) : null,
      npsCount: nps.length,
      npsAverage: nps.length ? Math.round((nps.reduce((s, f) => s + f.stars, 0) / nps.length) * 10) / 10 : null,
      openReports: reports.length,
      recentReports: reports.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 5)
        .map((r) => ({ question: r.question, comment: r.comment, at: r.at }))
    };
    const now = new Date();
    const active = subs.filter((s) => s.plan !== "free" && (!s.periodEnd || new Date(s.periodEnd) >= now));
    const distribution = { free: 0, pro: 0, classrep: 0, institution: 0 };
    active.forEach((s) => { distribution[s.plan] = (distribution[s.plan] || 0) + 1; });
    const ownerIds = new Set();
    subs.forEach((s) => ownerIds.add(s.ownerId));
    usageRecords.forEach((u) => ownerIds.add(u.ownerId));
    distribution.free = Math.max(0, ownerIds.size - active.length);

    const mrr = active.reduce((sum, s) => sum + monthlyEquivalent(s), 0);
    const testMrr = active.filter((s) => s.source === "test-mode").reduce((sum, s) => sum + monthlyEquivalent(s), 0);
    const mk = monthKey(now);
    const monthUsage = usageRecords.filter((u) => u.month === mk);
    const setupRevenue = upgrades.reduce((sum, u) => {
      const p = PLANS[u.plan]; if (!p || !p.setupFee) return sum;
      const base = u.cycle === "annual" ? p.annual : p.monthly;
      return sum + Math.max(0, (u.amount || 0) - base);
    }, 0);
    const recentUpgrades = upgrades.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10)
      .map((u) => ({ plan: u.plan, cycle: u.cycle, amount: u.amount, source: u.source, at: u.at }));

    return send(res, 200, {
      ok: true,
      paymentsMode: cashfreeConfigured() ? (process.env.CASHFREE_ENV === "production" ? "live" : "sandbox") : "test",
      totalUsers: ownerIds.size,
      activeSubscribers: active.length,
      planDistribution: distribution,
      mrrEstimate: mrr,
      mrrFromTestMode: testMrr,
      mrrReal: mrr - testMrr,
      arrEstimate: mrr * 12,
      totalUpgrades: upgrades.length,
      setupFeeRevenue: setupRevenue,
      recentUpgrades,
      thisMonth: {
        activeUsers: new Set(monthUsage.map((u) => u.ownerId)).size,
        documents: monthUsage.reduce((s, u) => s + (u.documents ? u.documents.length : 0), 0),
        questions: monthUsage.reduce((s, u) => s + (u.questions || 0), 0)
      },
      satisfaction,
      note: "MRR = sum of active paid plans at monthly-equivalent price. Test-mode upgrades are shown separately and are not real revenue."
    });
  } catch (err) {
    return send(res, 500, { ok: false, error: "Could not load revenue data." });
  }
}
