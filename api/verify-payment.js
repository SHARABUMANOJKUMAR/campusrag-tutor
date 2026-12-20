// POST /api/verify-payment — verify a Cashfree payment and activate the plan.
// Body: { orderId, ownerId, testPaid?: boolean }
// Live/sandbox: asks Cashfree for the order status (server-to-server, secret key)
// and activates only when Cashfree reports PAID. TEST MODE (no keys configured):
// activates after the simulated UPI flow completes in the app (testPaid=true),
// clearly recorded as source "test-mode" so it is never confused with real revenue.
import { dbReady, dbUnavailable, send, parseBody, cleanId } from "./_db.js";
import { getOrder, updateOrder, activateSubscription, cashfreeConfigured, cashfreeBase, publicPlan } from "./_plans.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const body = parseBody(req);
  const orderId = cleanId(body.orderId || "");
  const ownerId = cleanId(body.ownerId || "");
  const order = orderId ? await getOrder(orderId) : null;
  if (!order || order.ownerId !== ownerId) return send(res, 404, { ok: false, error: "Order not found for this account." });
  if (order.status === "paid") {
    return send(res, 200, { ok: true, alreadyActive: true, plan: publicPlan(order.plan), message: "This plan is already active." });
  }

  if (!cashfreeConfigured()) {
    if (body.testPaid !== true) return send(res, 400, { ok: false, error: "Complete the test UPI payment first." });
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: "TEST-" + orderId });
    const sub = await activateSubscription(ownerId, order.plan, order.cycle, "test-mode", "TEST-" + orderId, order.amount);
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
    await updateOrder(orderId, { status: "paid", paidAt: new Date().toISOString(), paymentId: data.cf_order_id ? String(data.cf_order_id) : orderId });
    const sub = await activateSubscription(ownerId, order.plan, order.cycle, "cashfree", data.cf_order_id ? String(data.cf_order_id) : orderId, order.amount);
    return send(res, 200, { ok: true, mode: order.mode, plan: publicPlan(order.plan), subscription: sub, message: "Payment successful — your plan is active." });
  } catch (err) {
    return send(res, 502, { ok: false, error: "Could not verify with Cashfree right now. Your payment is safe — tap Verify again in a minute." });
  }
}
