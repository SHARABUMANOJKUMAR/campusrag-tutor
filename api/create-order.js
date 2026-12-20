// POST /api/create-order — create a Cashfree order for a plan upgrade.
// Body: { ownerId, plan, cycle ("monthly"|"annual"), customer: {name,email,phone} }
// With CASHFREE_APP_ID/CASHFREE_SECRET_KEY set -> real Cashfree PG order (sandbox
// unless CASHFREE_ENV=production). Without keys -> TEST MODE simulated order so the
// full upgrade flow can be demoed end-to-end (clearly labelled, no money moves).
import { dbReady, dbUnavailable, send, parseBody, cleanId } from "./_db.js";
import { PLANS, planAmount, saveOrder, cashfreeConfigured, cashfreeBase, needsSetupFee } from "./_plans.js";

export default async function handler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const body = parseBody(req);
  const ownerId = cleanId(body.ownerId || "");
  const planId = String(body.plan || "");
  const cycle = body.cycle === "annual" ? "annual" : "monthly";
  const plan = PLANS[planId];
  if (!ownerId || ownerId === "anon" || !plan || planId === "free") {
    return send(res, 400, { ok: false, error: "Choose a paid plan to upgrade." });
  }
  const includeSetup = await needsSetupFee(ownerId, planId);
  const amount = planAmount(planId, cycle, includeSetup);
  const customer = body.customer || {};
  const phone = String(customer.phone || "").replace(/\D/g, "").slice(-10);
  const email = String(customer.email || "").trim();
  if (phone.length !== 10) return send(res, 400, { ok: false, error: "Enter a valid 10-digit mobile number for UPI payment." });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { ok: false, error: "Enter a valid email for the payment receipt." });

  const orderId = "CR" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 7).toUpperCase();
  const origin = "https://campusrag-tutor-shaivika.vercel.app";
  const order = {
    orderId, ownerId, plan: planId, cycle, amount, setupFee: includeSetup ? PLANS[planId].setupFee : 0, currency: "INR",
    customer: { name: String(customer.name || "Student").slice(0, 60), email, phone },
    status: "created", mode: cashfreeConfigured() ? (process.env.CASHFREE_ENV === "production" ? "production" : "sandbox") : "test",
    createdAt: new Date().toISOString()
  };

  if (!cashfreeConfigured()) {
    order.paymentSessionId = "test_session_" + orderId;
    await saveOrder(order);
    return send(res, 200, {
      ok: true, mode: "test", orderId, amount, setupFee: order.setupFee, currency: "INR", plan: planId, cycle,
      paymentSessionId: order.paymentSessionId,
      message: "TEST MODE: Cashfree keys are not configured yet, so this is a simulated UPI payment. No money will move."
    });
  }

  try {
    const cfRes = await fetch(cashfreeBase() + "/pg/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": "2023-08-01",
        "x-client-id": process.env.CASHFREE_APP_ID,
        "x-client-secret": process.env.CASHFREE_SECRET_KEY
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: amount,
        order_currency: "INR",
        customer_details: {
          customer_id: ownerId.slice(0, 50),
          customer_name: order.customer.name,
          customer_email: email,
          customer_phone: phone
        },
        order_meta: {
          return_url: origin + "/?payment=return&order_id=" + orderId,
          notify_url: origin + "/api/cashfree-webhook",
          payment_methods: "upi,cc,dc,nb,app"
        },
        order_tags: { plan: planId, cycle, ownerId, product: "CampusRAG Tutor" },
        order_note: "CampusRAG Tutor " + plan.name + " (" + cycle + ")"
      })
    });
    const data = await cfRes.json().catch(() => ({}));
    if (!cfRes.ok || !data.payment_session_id) {
      return send(res, 502, { ok: false, error: "Cashfree could not create the order. " + (data.message || "Please try again.") });
    }
    order.paymentSessionId = data.payment_session_id;
    order.cfOrderId = data.cf_order_id || null;
    order.status = String(data.order_status || "ACTIVE").toLowerCase();
    await saveOrder(order);
    return send(res, 200, {
      ok: true, mode: order.mode, orderId, amount, currency: "INR", plan: planId, cycle,
      paymentSessionId: data.payment_session_id,
      message: order.mode === "sandbox" ? "Cashfree SANDBOX order created — use Cashfree test UPI to pay." : "Cashfree order created."
    });
  } catch (err) {
    return send(res, 502, { ok: false, error: "Payment service is unreachable right now. Please try again in a minute." });
  }
}
