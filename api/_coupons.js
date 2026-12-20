// CampusRAG Coupons, Discounts & Offers — server-side engine (2026-12-20).
// Storage: Vercel Blob is the billing source of truth (same pattern as
// orders/subscriptions in _plans.js):
//   campusrag/coupons/{CODE}.json            — one doc per coupon/offer
//   campusrag/coupon-redemptions/{orderId}.json — one doc per paid order
//     (keyed by orderId, so webhook + verify-payment can both record safely
//      and the redemption is still counted exactly once)
// Every write is mirrored best-effort to Firestore collections `coupons` and
// `coupon_redemptions` via the service account (rules lock them to the
// server; see firestore.rules — publish after deploy). CRM reads the mirror
// for lead timelines. Prices are ALWAYS recomputed here on the server; the
// client only sends a code, never an amount.
import { createSign } from "node:crypto";
import { putJSON, getJSON, listJSON, cleanId } from "./_db.js";
import { PLANS, planAmount } from "./_plans.js";

export const PAID_PLANS = ["pro", "classrep", "institution"];
export const DISCOUNT_TYPES = ["percent", "flat", "freeMonths"];

const couponPath = (code) => "campusrag/coupons/" + cleanId(code) + ".json";
const redemptionPath = (orderId) => "campusrag/coupon-redemptions/" + cleanId(orderId) + ".json";

export function normalizeCode(raw) {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
}
export function validCodeFormat(code) {
  return /^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code);
}
export function generateCode(prefix = "SAVE") {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 5; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return normalizeCode(prefix).slice(0, 10) + "-" + suffix;
}

// ---------- Pure discount math (unit-tested) ----------
// Discount applies to the subscription base only; the one-time Institution
// setup fee (OTS) is never discounted.
export function computeDiscount(coupon, planId, cycle) {
  const plan = PLANS[planId];
  if (!plan || planId === "free") return { base: 0, discount: 0, final: 0 };
  const base = cycle === "annual" ? plan.annual : plan.monthly;
  let discount = 0;
  if (coupon.type === "percent") {
    discount = Math.round((base * Math.min(100, Math.max(0, Number(coupon.value) || 0))) / 100);
  } else if (coupon.type === "flat") {
    discount = Math.round(Math.max(0, Number(coupon.value) || 0));
  } else if (coupon.type === "freeMonths") {
    const monthlyEq = cycle === "annual" ? plan.annual / 12 : plan.monthly;
    discount = Math.round(monthlyEq * Math.max(0, Math.floor(Number(coupon.value) || 0)));
  }
  discount = Math.min(discount, base);
  return { base, discount, final: base - discount };
}

export function discountSummary(coupon) {
  if (!coupon) return "";
  if (coupon.type === "percent") return coupon.value + "% off";
  if (coupon.type === "flat") return "₹" + Number(coupon.value).toLocaleString("en-IN") + " off";
  if (coupon.type === "freeMonths") return coupon.value + (Number(coupon.value) === 1 ? " month free" : " months free");
  return "";
}

// Pure validation. ctx: { planId, cycle, ownerId, email, now, totalUsed, userUsed }
export function validateCouponLogic(coupon, ctx) {
  if (!coupon) return { ok: false, error: "This code is not valid. Check the spelling and try again." };
  const now = ctx.now ? new Date(ctx.now) : new Date();
  if (coupon.active === false) return { ok: false, error: "This code is no longer active." };
  if (coupon.startsAt && new Date(coupon.startsAt) > now) return { ok: false, error: "This offer has not started yet." };
  if (coupon.endsAt && new Date(coupon.endsAt) < now) return { ok: false, error: "This code has expired." };
  const plans = Array.isArray(coupon.plans) && coupon.plans.length ? coupon.plans : PAID_PLANS;
  if (!plans.includes(ctx.planId)) {
    const names = plans.map((p) => (PLANS[p] ? PLANS[p].name : p)).join(", ");
    return { ok: false, error: "This code works only for: " + names + "." };
  }
  if (coupon.leadEmail && ctx.email && String(coupon.leadEmail).toLowerCase() !== String(ctx.email).toLowerCase()) {
    return { ok: false, error: "This is a personal code for another account." };
  }
  if (coupon.usageLimit && Number(coupon.usageLimit) > 0 && (ctx.totalUsed || 0) >= Number(coupon.usageLimit)) {
    return { ok: false, error: "This code has reached its limit. All coupons are claimed." };
  }
  const perUser = coupon.perUserLimit === undefined || coupon.perUserLimit === null ? 1 : Number(coupon.perUserLimit);
  if (perUser > 0 && (ctx.userUsed || 0) >= perUser) {
    return { ok: false, error: "You have already used this code." };
  }
  const money = computeDiscount(coupon, ctx.planId, ctx.cycle);
  return {
    ok: true,
    code: coupon.code,
    summary: discountSummary(coupon),
    campaign: coupon.campaign || "",
    ...money
  };
}

// ---------- Store (Blob primary) ----------
export async function getCoupon(code) {
  const c = normalizeCode(code);
  if (!validCodeFormat(c)) return null;
  return getJSON(couponPath(c));
}
export async function listCoupons() {
  const rows = await listJSON("campusrag/coupons/", 500);
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
export async function listRedemptions() {
  return listJSON("campusrag/coupon-redemptions/", 1000);
}
export async function usageCounts(code, ownerId) {
  const all = await listRedemptions();
  const mine = all.filter((r) => r.code === code);
  return {
    totalUsed: mine.length,
    userUsed: ownerId ? mine.filter((r) => r.ownerId === cleanId(ownerId)).length : 0,
    revenue: mine.reduce((s, r) => s + (Number(r.amountPaid) || 0), 0),
    discountGiven: mine.reduce((s, r) => s + (Number(r.discount) || 0), 0)
  };
}

export async function validateCoupon(code, ctx) {
  const coupon = await getCoupon(code);
  if (!coupon) return validateCouponLogic(null, ctx);
  const counts = await usageCounts(coupon.code, ctx.ownerId);
  return validateCouponLogic(coupon, { ...ctx, ...counts });
}

function sanitizeCouponInput(input, existing) {
  const now = new Date().toISOString();
  const type = DISCOUNT_TYPES.includes(input.type) ? input.type : (existing && existing.type) || "percent";
  let value = Number(input.value);
  if (!Number.isFinite(value) || value < 0) value = existing ? existing.value : 0;
  if (type === "percent") value = Math.min(100, value);
  if (type === "freeMonths") value = Math.min(12, Math.floor(value));
  if (type === "flat") value = Math.min(100000, Math.round(value));
  const plans = Array.isArray(input.plans) ? input.plans.filter((p) => PAID_PLANS.includes(p)) : (existing && existing.plans) || [];
  const dateOrNull = (v, fallback) => {
    if (v === undefined) return fallback || null;
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? (fallback || null) : d.toISOString();
  };
  return {
    code: existing ? existing.code : normalizeCode(input.code),
    type,
    value,
    plans,
    usageLimit: input.usageLimit === undefined ? (existing ? existing.usageLimit : 0) : Math.max(0, Math.floor(Number(input.usageLimit) || 0)),
    perUserLimit: input.perUserLimit === undefined ? (existing ? existing.perUserLimit : 1) : Math.max(0, Math.floor(Number(input.perUserLimit) || 0)),
    startsAt: dateOrNull(input.startsAt, existing && existing.startsAt),
    endsAt: dateOrNull(input.endsAt, existing && existing.endsAt),
    active: input.active === undefined ? (existing ? existing.active !== false : true) : Boolean(input.active),
    campaign: String(input.campaign ?? (existing && existing.campaign) ?? "").slice(0, 80),
    isOffer: input.isOffer === undefined ? Boolean(existing && existing.isOffer) : Boolean(input.isOffer),
    offerTitle: String(input.offerTitle ?? (existing && existing.offerTitle) ?? "").slice(0, 90),
    offerText: String(input.offerText ?? (existing && existing.offerText) ?? "").slice(0, 220),
    leadId: String(input.leadId ?? (existing && existing.leadId) ?? "").slice(0, 64),
    leadEmail: String(input.leadEmail ?? (existing && existing.leadEmail) ?? "").trim().toLowerCase().slice(0, 160),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    createdBy: existing ? existing.createdBy : "admin"
  };
}

export async function saveCoupon(input) {
  const code = normalizeCode(input.code);
  if (!validCodeFormat(code)) return { ok: false, error: "Code must be 3–24 letters/numbers (hyphens allowed)." };
  const existing = await getCoupon(code);
  if (existing && input.mode !== "update") return { ok: false, error: "Code " + code + " already exists. Edit it instead." };
  const coupon = sanitizeCouponInput({ ...input, code }, existing);
  if (coupon.value <= 0) return { ok: false, error: "Discount value must be more than 0." };
  if (coupon.startsAt && coupon.endsAt && new Date(coupon.endsAt) < new Date(coupon.startsAt)) {
    return { ok: false, error: "End date must be after the start date." };
  }
  await putJSON(couponPath(code), coupon);
  mirrorCoupon(coupon).catch(() => {});
  return { ok: true, coupon };
}

export async function updateCoupon(code, patch) {
  const existing = await getCoupon(code);
  if (!existing) return { ok: false, error: "Coupon not found." };
  const coupon = sanitizeCouponInput({ ...patch, code: existing.code, mode: "update" }, existing);
  // Same validation as saveCoupon: an update must not create a zero-value
  // coupon or an inverted validity window.
  if (coupon.value <= 0) return { ok: false, error: "Discount value must be more than 0." };
  if (coupon.startsAt && coupon.endsAt && new Date(coupon.endsAt) < new Date(coupon.startsAt)) {
    return { ok: false, error: "End date must be after the start date." };
  }
  await putJSON(couponPath(existing.code), coupon);
  mirrorCoupon(coupon).catch(() => {});
  return { ok: true, coupon };
}

export async function deleteCoupon(code) {
  const existing = await getCoupon(code);
  if (!existing) return { ok: false, error: "Coupon not found." };
  // Soft-delete: deactivate + tombstone so redemption history stays meaningful.
  const coupon = { ...existing, active: false, deleted: true, updatedAt: new Date().toISOString() };
  await putJSON(couponPath(existing.code), coupon);
  mirrorCoupon(coupon).catch(() => {});
  return { ok: true };
}

// Record a redemption exactly once per order (idempotent by orderId key).
export async function recordRedemption(order) {
  if (!order || !order.couponCode) return { recorded: false };
  const existing = await getJSON(redemptionPath(order.orderId));
  if (existing) return { recorded: false, already: true, redemption: existing };
  const redemption = {
    orderId: order.orderId,
    code: order.couponCode,
    ownerId: order.ownerId,
    email: (order.customer && order.customer.email) || "",
    phone: (order.customer && order.customer.phone) || "",
    plan: order.plan,
    cycle: order.cycle,
    originalAmount: order.originalAmount ?? order.amount,
    discount: order.discount || 0,
    amountPaid: order.amount,
    campaign: order.couponCampaign || "",
    leadId: order.couponLeadId || "",
    at: new Date().toISOString()
  };
  await putJSON(redemptionPath(order.orderId), redemption);
  mirrorRedemption(redemption).catch(() => {});
  crmLogRedemption(redemption).catch(() => {});
  return { recorded: true, redemption };
}

export async function publicOffers() {
  const now = new Date();
  const coupons = await listCoupons();
  return coupons
    .filter((c) => c.isOffer && c.active !== false && !c.deleted)
    .filter((c) => (!c.startsAt || new Date(c.startsAt) <= now) && (!c.endsAt || new Date(c.endsAt) >= now))
    .map((c) => ({
      code: c.code,
      title: c.offerTitle || (discountSummary(c) + " — limited offer"),
      text: c.offerText || "",
      summary: discountSummary(c),
      plans: Array.isArray(c.plans) && c.plans.length ? c.plans : PAID_PLANS,
      endsAt: c.endsAt || null,
      campaign: c.campaign || ""
    }));
}

export async function couponStats() {
  const [coupons, redemptions] = await Promise.all([listCoupons(), listRedemptions()]);
  return coupons.filter((c) => !c.deleted).map((c) => {
    const mine = redemptions.filter((r) => r.code === c.code);
    return {
      ...c,
      summary: discountSummary(c),
      usedCount: mine.length,
      revenue: mine.reduce((s, r) => s + (Number(r.amountPaid) || 0), 0),
      discountGiven: mine.reduce((s, r) => s + (Number(r.discount) || 0), 0),
      lastUsedAt: mine.length ? mine.map((r) => r.at).sort().pop() : null
    };
  });
}

// ---------- Firestore mirror + CRM tie-in (service account, best-effort) ----------
const PROJECT = "onyx-incentive-457315-n8";
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
let _tok = { token: null, exp: 0 };
async function fsToken() {
  if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return null;
  const now = Math.floor(Date.now() / 1000);
  if (_tok.token && _tok.exp > now + 60) return _tok.token;
  const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  });
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const jwt = unsigned + "." + signer.sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + encodeURIComponent(jwt)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return null;
  _tok = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return _tok.token;
}
function fsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v.slice(0, 4000) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, val]) => [k, fsValue(val)])) } };
  return { stringValue: String(v) };
}
async function fsSet(collection, docId, record) {
  const token = await fsToken();
  if (!token) return false;
  const res = await fetch(`${FS}/${collection}/${encodeURIComponent(docId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)])) })
  });
  return res.ok;
}
async function fsCreate(collection, record) {
  const token = await fsToken();
  if (!token) return null;
  const res = await fetch(`${FS}/${collection}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)])) })
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? String(data.name || "").split("/").pop() : null;
}
async function fsQueryEquals(collection, field, value, limit = 5) {
  const token = await fsToken();
  if (!token) return [];
  const res = await fetch(`${FS}:runQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection }], where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: fsValue(value) } }, limit } })
  });
  const data = await res.json().catch(() => []);
  if (!res.ok || !Array.isArray(data)) return [];
  return data.filter((r) => r.document).map((r) => ({ id: String(r.document.name || "").split("/").pop() }));
}
async function mirrorCoupon(coupon) { return fsSet("coupons", coupon.code, coupon); }
async function mirrorRedemption(r) { return fsSet("coupon_redemptions", r.orderId, r); }

// CRM timeline: log coupon use on the matching lead (by stored leadId, else email).
async function crmLogRedemption(r) {
  let leadId = r.leadId || "";
  if (!leadId && r.email) {
    const found = await fsQueryEquals("crm_leads", "email", String(r.email).toLowerCase(), 1);
    if (found.length) leadId = found[0].id;
  }
  if (!leadId) return false;
  const now = new Date().toISOString();
  await fsCreate("crm_activities", {
    leadId, kind: "coupon",
    text: `🎟️ Used coupon ${r.code} — saved ₹${Number(r.discount || 0).toLocaleString("en-IN")} on ${PLANS[r.plan] ? PLANS[r.plan].name : r.plan} (paid ₹${Number(r.amountPaid || 0).toLocaleString("en-IN")})`,
    createdAt: now
  });
  return true;
}
export async function crmLogCouponCreated(leadId, code, summary) {
  if (!leadId) return false;
  return fsCreate("crm_activities", {
    leadId, kind: "coupon",
    text: `🎟️ Personal coupon created: ${code} (${summary}) — send it on WhatsApp to close the deal.`,
    createdAt: new Date().toISOString()
  });
}
