// CampusRAG Tutor — SaaS plan catalog + subscription store (server-side source of truth)
// Amounts are in INR (rupees). The client never sets prices; orders are
// created only from this catalog so amounts cannot be tampered with.
import { putJSON, getJSON, listJSON, cleanId } from "./_db.js";

export const PLANS = {
  free: {
    id: "free", name: "Free", tagline: "Start asking your documents",
    monthly: 0, annual: 0,
    limits: { documentsPerMonth: 3, questionsPerMonth: 30, maxDocumentsAtOnce: 1 },
    features: { telugu: false, voice: false, emailReminders: false, multiDoc: false, shareAnswers: false, history: "basic", priority: false, institution: false }
  },
  pro: {
    id: "pro", name: "Student Pro", tagline: "For students who never miss a deadline",
    monthly: 99, annual: 999,
    limits: { documentsPerMonth: Infinity, questionsPerMonth: Infinity, maxDocumentsAtOnce: 1 },
    features: { telugu: true, voice: true, emailReminders: true, multiDoc: false, shareAnswers: false, history: "full", priority: false, institution: false }
  },
  classrep: {
    id: "classrep", name: "Class Rep", tagline: "For CRs who answer the whole class",
    monthly: 299, annual: 2999,
    limits: { documentsPerMonth: Infinity, questionsPerMonth: Infinity, maxDocumentsAtOnce: 3 },
    features: { telugu: true, voice: true, emailReminders: true, multiDoc: true, shareAnswers: true, history: "full", priority: true, institution: false }
  },
  institution: {
    id: "institution", name: "Institution", tagline: "For college help desks & departments",
    monthly: 4999, annual: 49999, setupFee: 9999, // OTS: one-time onboarding/setup, first purchase only
    limits: { documentsPerMonth: Infinity, questionsPerMonth: Infinity, maxDocumentsAtOnce: 3 },
    features: { telugu: true, voice: true, emailReminders: true, multiDoc: true, shareAnswers: true, history: "full", priority: true, institution: true }
  }
};

export function planAmount(planId, cycle, includeSetup = false) {
  const plan = PLANS[planId];
  if (!plan || planId === "free") return 0;
  const base = cycle === "annual" ? plan.annual : plan.monthly;
  return includeSetup && plan.setupFee ? base + plan.setupFee : base;
}

// OTS (One-Time Setup): the Institution setup fee is charged only on the
// first Institution purchase for an account; renewals are subscription-only.
export async function needsSetupFee(ownerId, planId) {
  const plan = PLANS[planId];
  if (!plan || !plan.setupFee) return false;
  const sub = await getJSON(subPath(ownerId));
  return !(sub && sub.setupPaid);
}

export function monthKey(date = new Date()) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}

const subPath = (ownerId) => "campusrag/subscriptions/" + cleanId(ownerId) + ".json";
const orderPath = (orderId) => "campusrag/orders/" + cleanId(orderId) + ".json";
const usagePath = (ownerId, mk) => "campusrag/usage/" + cleanId(ownerId) + "/" + mk + ".json";

export async function getSubscription(ownerId) {
  const sub = await getJSON(subPath(ownerId));
  if (!sub) return { ownerId: cleanId(ownerId), plan: "free", status: "active", cycle: null, periodEnd: null, source: "default" };
  // Expired paid plans fall back to Free automatically.
  if (sub.plan !== "free" && sub.periodEnd && new Date(sub.periodEnd) < new Date()) {
    return { ...sub, plan: "free", status: "expired", expiredPlan: sub.plan };
  }
  return sub;
}

export async function activateSubscription(ownerId, planId, cycle, source, paymentId, amountPaid) {
  if (!PLANS[planId]) throw new Error("Unknown plan: " + planId);
  const now = new Date();
  const periodEnd = new Date(now);
  // Clamp month-end overflow (Jan 31 + 1 month must end Feb 28, not Mar 3;
  // Feb 29 + 1 year must end Feb 28, not Mar 1).
  const day = periodEnd.getDate();
  if (cycle === "annual") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  else periodEnd.setMonth(periodEnd.getMonth() + 1);
  if (periodEnd.getDate() !== day) periodEnd.setDate(0);
  const prev = await getJSON(subPath(ownerId));
  const sub = {
    ownerId: cleanId(ownerId), plan: planId, status: "active", cycle,
    setupPaid: Boolean((prev && prev.setupPaid) || PLANS[planId].setupFee),
    amountPaid: typeof amountPaid === "number" ? amountPaid : planAmount(planId, cycle),
    activatedAt: now.toISOString(), periodEnd: periodEnd.toISOString(),
    source, paymentId: paymentId || null, updatedAt: now.toISOString()
  };
  await putJSON(subPath(ownerId), sub);
  await putJSON("campusrag/upgrades/" + now.getTime() + "-" + cleanId(ownerId) + ".json", {
    ownerId: sub.ownerId, plan: planId, cycle, amount: sub.amountPaid, source, paymentId: sub.paymentId, at: now.toISOString()
  });
  return sub;
}

export async function saveOrder(order) { await putJSON(orderPath(order.orderId), order); }
export async function getOrder(orderId) { return getJSON(orderPath(orderId)); }
export async function updateOrder(orderId, patch) {
  const order = await getOrder(orderId);
  if (!order) return null;
  const updated = { ...order, ...patch, updatedAt: new Date().toISOString() };
  await putJSON(orderPath(orderId), updated);
  return updated;
}

// Usage is stored append-only (one small record per question / per document)
// so concurrent writes never lose counts to read-modify-write races.
const usageDocPrefix = (ownerId, mk) => "campusrag/usage-docs/" + cleanId(ownerId) + "/" + mk + "/";
const usageQPrefix = (ownerId, mk) => "campusrag/usage-q/" + cleanId(ownerId) + "/" + mk + "/";

export async function getUsage(ownerId, mk = monthKey()) {
  const [docs, qs] = await Promise.all([
    listJSON(usageDocPrefix(ownerId, mk), 500),
    listJSON(usageQPrefix(ownerId, mk), 1000)
  ]);
  return {
    ownerId: cleanId(ownerId), month: mk,
    documents: docs.map((d) => d.docHash).filter(Boolean),
    questions: qs.length,
    updatedAt: new Date().toISOString()
  };
}

export async function recordUsage(ownerId, kind, docHash) {
  const mk = monthKey();
  if (kind === "question") {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    await putJSON(usageQPrefix(ownerId, mk) + id + ".json", { ownerId: cleanId(ownerId), month: mk, at: new Date().toISOString() });
  } else if (kind === "document" && docHash) {
    await putJSON(usageDocPrefix(ownerId, mk) + cleanId(String(docHash)) + ".json", { ownerId: cleanId(ownerId), month: mk, docHash: String(docHash), at: new Date().toISOString() });
  }
  return getUsage(ownerId, mk);
}

export async function listSubscriptions() { return listJSON("campusrag/subscriptions/", 1000); }
export async function listUpgrades() { return listJSON("campusrag/upgrades/", 1000); }
export async function listUsageOwners() {
  const [qs, docs] = await Promise.all([listJSON("campusrag/usage-q/", 1000), listJSON("campusrag/usage-docs/", 1000)]);
  const byOwnerMonth = new Map();
  const add = (rec, kind) => {
    if (!rec || !rec.ownerId || !rec.month) return;
    const key = rec.ownerId + "|" + rec.month;
    if (!byOwnerMonth.has(key)) byOwnerMonth.set(key, { ownerId: rec.ownerId, month: rec.month, documents: [], questions: 0 });
    const u = byOwnerMonth.get(key);
    if (kind === "q") u.questions += 1;
    else if (rec.docHash && !u.documents.includes(rec.docHash)) u.documents.push(rec.docHash);
  };
  qs.forEach((r) => add(r, "q"));
  docs.forEach((r) => add(r, "d"));
  return [...byOwnerMonth.values()];
}

export function publicPlan(planId) {
  const p = PLANS[planId] || PLANS.free;
  return {
    id: p.id, name: p.name, tagline: p.tagline, monthly: p.monthly, annual: p.annual,
    limits: {
      documentsPerMonth: p.limits.documentsPerMonth === Infinity ? null : p.limits.documentsPerMonth,
      questionsPerMonth: p.limits.questionsPerMonth === Infinity ? null : p.limits.questionsPerMonth,
      maxDocumentsAtOnce: p.limits.maxDocumentsAtOnce
    },
    features: p.features
  };
}

export function cashfreeConfigured() {
  return Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
}
export function cashfreeBase() {
  return process.env.CASHFREE_ENV === "production" ? "https://api.cashfree.com" : "https://sandbox.cashfree.com";
}
