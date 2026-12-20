// POST /api/cashfree-webhook — Cashfree server-to-server payment notifications.
// Verifies the Cashfree signature: base64(HMAC-SHA256(timestamp + rawBody, secret))
// using headers x-webhook-signature / x-webhook-timestamp. On a successful
// payment the plan is activated in the database even if the student closed
// the browser mid-payment. The app syncs the activated plan to Firestore on
// next load (the browser holds the Firebase session).
import crypto from "crypto";
import { send } from "./_db.js";
import { getOrder, updateOrder, activateSubscription } from "./_plans.js";

export const config = { api: { bodyParser: false } };

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const secret = process.env.CASHFREE_SECRET_KEY || "";
  if (!secret) return send(res, 401, { ok: false, error: "Webhook not configured" });
  const raw = await readRawBody(req).catch(() => "");
  if (raw.length > 65536) return send(res, 413, { ok: false, error: "Payload too large" });
  const signature = String(req.headers["x-webhook-signature"] || "");
  const timestamp = String(req.headers["x-webhook-timestamp"] || "");
  {
    const expected = crypto.createHmac("sha256", secret).update(timestamp + raw).digest("base64");
    // Compare BYTE lengths: a multibyte signature can share the expected
    // char length yet differ in bytes, and timingSafeEqual throws on
    // unequal byte lengths (that turned a bad signature into a 500).
    const sigBuf = Buffer.from(signature), expBuf = Buffer.from(expected);
    const ok = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
    if (!ok) return send(res, 401, { ok: false, error: "Invalid webhook signature" });
    // Replay guard: reject stale timestamps (Cashfree sends epoch ms or s).
    const tsNum = Number(timestamp);
    if (Number.isFinite(tsNum) && tsNum > 0) {
      const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
      if (Math.abs(Date.now() - tsMs) > 15 * 60 * 1000) return send(res, 401, { ok: false, error: "Stale webhook" });
    }
  }
  let payload = {};
  try { payload = JSON.parse(raw || "{}"); } catch { return send(res, 400, { ok: false, error: "Invalid payload" }); }

  const type = String(payload.type || "");
  const data = payload.data || {};
  const orderInfo = data.order || {};
  const payment = data.payment || {};
  const orderId = String(orderInfo.order_id || "");
  const order = orderId ? await getOrder(orderId) : null;
  if (!order) return send(res, 200, { ok: true, ignored: "unknown order" });

  const paymentStatus = String(payment.payment_status || "").toUpperCase();
  const isSuccess = type.includes("PAYMENT_SUCCESS") || paymentStatus === "SUCCESS";
  const isFailed = type.includes("PAYMENT_FAILED") || paymentStatus === "FAILED" || paymentStatus === "USER_DROPPED";

  // Amount integrity: the collected amount must equal the server-computed
  // order amount (catalog price incl. coupon discount). The signature
  // proves the sender is Cashfree; this proves the payment matches the
  // order's price before any plan is activated.
  const paidAmount = Number(payment.payment_amount ?? orderInfo.order_amount);
  const amountMismatch = isSuccess && Number.isFinite(paidAmount) && Math.abs(paidAmount - Number(order.amount)) > 0.01;
  if (amountMismatch && order.status !== "paid") {
    await updateOrder(orderId, { status: "amount-mismatch", cashfreeAmount: paidAmount, webhookType: type });
  } else if (isSuccess && order.status !== "paid") {
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: payment.cf_payment_id ? String(payment.cf_payment_id) : orderId, webhookType: type });
    await activateSubscription(order.ownerId, order.plan, order.cycle, "cashfree-webhook", payment.cf_payment_id ? String(payment.cf_payment_id) : orderId, order.amount);
    try { const { recordRedemption } = await import("./_coupons.js"); await recordRedemption(order); } catch (e) { /* redemption is idempotent; verify-payment also records */ }
  } else if (isFailed && order.status !== "paid") {
    await updateOrder(orderId, { status: "failed", webhookType: type });
  } else {
    await updateOrder(orderId, { webhookType: type, lastWebhookAt: new Date().toISOString() });
  }
  return send(res, 200, { ok: true });
}
