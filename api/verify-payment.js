// POST /api/verify-payment — verify a Cashfree payment and activate the plan.
// Body: { orderId, ownerId, testPaid?: boolean }
// Live/sandbox: asks Cashfree for the order status (server-to-server, secret key)
// and activates only when Cashfree reports PAID. TEST MODE (no keys configured):
// activates after the simulated UPI flow completes in the app (testPaid=true),
// clearly recorded as source "test-mode" so it is never confused with real revenue.
import { dbReady, dbUnavailable, send, cleanId } from "./_db.js";
import { rateLimit, jsonBody, internalHeaders } from "./_security.js";
import { getOrder, updateOrder, activateSubscription, cashfreeConfigured, cashfreeBase, publicPlan } from "./_plans.js";


async function sendPaymentEmail(req, order, sub) {
  try {
    // Orders store the buyer under order.customer (see create-order.js);
    // reading order.email/order.name here meant the receipt never sent.
    const customer = (order && order.customer) || {};
    const email = String(customer.email || (order && order.email) || "").trim();
    if (!email) return;
    const base = "https://" + (req.headers.host || "campusrag-tutor-shaivika.vercel.app");
    await fetch(base + "/api/email", { method: "POST", headers: { "Content-Type": "application/json", ...internalHeaders() }, body: JSON.stringify({ kind: "payment", to: email, ownerId: order.ownerId || "", params: { to_name: customer.name || "Student", plan_name: publicPlan(order.plan).name, amount: order.amount, order_id: order.orderId || "", period_end: (sub && sub.periodEnd) || "" } }) });
  } catch (e) { /* email never blocks activation */ }
}

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await rateLimit(req, res, "verify-payment", 20, 60000))) return;
  const body = jsonBody(req, res, 8192);
  if (!body) return;
  const orderId = cleanId(body.orderId || "");
  const ownerId = cleanId(body.ownerId || "");
  const order = orderId ? await getOrder(orderId) : null;
  if (!order || order.ownerId !== ownerId) return send(res, 404, { ok: false, error: "Order not found for this account." });
  if (order.status === "paid") {
    return send(res, 200, { ok: true, alreadyActive: true, plan: publicPlan(order.plan), message: "This plan is already active." });
  }

  // Coupon-covered order (₹0 after discount): activate without Cashfree.
  // The amount was computed server-side at order creation, so a ₹0 order can
  // only exist when a valid coupon covered the full price.
  if (order.amount <= 0 && order.couponCode) {
    const { validateCoupon, recordRedemption } = await import("./_coupons.js");
    const v = await validateCoupon(order.couponCode, { planId: order.plan, cycle: order.cycle, ownerId, email: (order.customer && order.customer.email) || "" });
    if (!v.ok) return send(res, 400, { ok: false, error: v.error, couponError: true });
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: "COUPON-" + orderId });
    const sub = await activateSubscription(ownerId, order.plan, order.cycle, "coupon", "COUPON-" + orderId, 0);
    await recordRedemption(order);
    await sendPaymentEmail(req, order, sub);
    return send(res, 200, {
      ok: true, mode: "coupon-free", plan: publicPlan(order.plan), subscription: sub,
      couponCode: order.couponCode, discount: order.discount || 0,
      message: "🎉 Coupon applied — your plan is active. Enjoy!"
    });
  }

  if (!cashfreeConfigured()) {
    if (body.testPaid !== true) return send(res, 400, { ok: false, error: "Complete the test UPI payment first." });
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: "TEST-" + orderId });
    const sub = await activateSubscription(ownerId, order.plan, order.cycle, "test-mode", "TEST-" + orderId, order.amount);
    try { const { recordRedemption } = await import("./_coupons.js"); await recordRedemption(order); } catch (e) {}
    return send(res, 200, {
      ok: true, mode: "test", plan: publicPlan(order.plan), subscription: sub,
      message: "TEST MODE upgrade activated. Real payments start after Cashfree live keys are added."
    });
  }

  try {
    const cfRes = await fetch(cashfreeBase() + "/pg/orders/" + encodeURIComponent(orderId), {
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": process.env.CASHFREE_APP_ID,
        "x-client-secret": process.env.CASHFREE_SECRET_KEY
      }
    });
    const data = await cfRes.json().catch(() => ({}));
    const status = String(data.order_status || "").toUpperCase();
    if (status !== "PAID") {
      await updateOrder(orderId, { status: status.toLowerCase() || "pending" });
      return send(res, 200, { ok: false, pending: true, status, error: "Payment is not completed yet (status: " + (status || "unknown") + "). If you just paid, wait a few seconds and tap Verify again." });
    }
    // Amount integrity: Cashfree must have collected exactly the catalog
    // amount stored on the order (order.amount is server-computed, incl.
    // any coupon discount). A mismatch means the payment does not belong
    // to this order's price — never activate on it.
    const paidAmount = Number(data.order_amount);
    if (Number.isFinite(paidAmount) && Math.abs(paidAmount - Number(order.amount)) > 0.01) {
      await updateOrder(orderId, { status: "amount-mismatch", cashfreeAmount: paidAmount });
      return send(res, 200, { ok: false, pending: false, status, error: "Payment amount does not match this order. Please contact support — your plan was not changed." });
    }
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: data.cf_order_id ? String(data.cf_order_id) : orderId });
    const sub = await activateSubscription(ownerId, order.plan, order.cycle, "cashfree", data.cf_order_id ? String(data.cf_order_id) : orderId, order.amount);
    try { const { recordRedemption } = await import("./_coupons.js"); await recordRedemption(order); } catch (e) {}
    await sendPaymentEmail(req, order, sub);
    return send(res, 200, { ok: true, mode: order.mode, plan: publicPlan(order.plan), subscription: sub, message: "Payment successful — your plan is active." });
  } catch (err) {
    return send(res, 502, { ok: false, error: "Could not verify with Cashfree right now. Your payment is safe — tap Verify again in a minute." });
  }
}
