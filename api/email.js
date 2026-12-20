// POST /api/email — CampusRAG email pipeline (honest queue-or-send)
// GET  /api/email — provider status (used by the UI + health checks)
//
// How it works:
//   1. Validates the request and renders the branded email.
//   2. If an email provider key is configured (RESEND_API_KEY or
//      SENDGRID_API_KEY in Vercel env), sends immediately and records
//      status "sent" with the provider message id.
//   3. If NO provider key is configured, the email is QUEUED in the
//      Firestore "mail" outbox (status "queued") — never faked as sent.
//      Queued mail is delivered as soon as a provider is connected
//      (Resend/EmailJS free account, Gmail App Password via Cloud
//      Functions on Blaze, etc. — all need Manoj's own account).
//   4. If the Firestore outbox write fails, the queue record falls back
//      to the Vercel Blob store so nothing is silently lost.
import { dbReady, send, putJSON, uid, cleanId } from "./_db.js";
import { rateLimit, rateLimitKey, jsonBody, cleanText, validEmail, isInternalCall } from "./_security.js";
import { createSign } from "node:crypto";

// Security (2026-12-20): write the mail outbox with a service-account OAuth
// token when configured (bypasses rules, so the web API key can later be
// referrer-restricted to the browser only). Falls back to the API key.
let _fsTokenCache = { token: null, exp: 0 };
async function fsAccessToken() {
  if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return null;
  const now = Math.floor(Date.now() / 1000);
  if (_fsTokenCache.token && _fsTokenCache.exp > now + 60) return _fsTokenCache.token;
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
  if (!res.ok || !data.access_token) throw new Error("Firestore OAuth failed: HTTP " + res.status);
  _fsTokenCache = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return _fsTokenCache.token;
}

const FIREBASE_PROJECT = "onyx-incentive-457315-n8";
const FIREBASE_API_KEY = "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk"; // public web key
const KINDS = ["welcome", "summary", "reminder", "digest", "payment", "demo", "followup"];
const APP_URL = "https://campusrag-tutor-shaivika.vercel.app";

function provider() {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SENDGRID_API_KEY) return "sendgrid";
  return null;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderEmail(kind, p) {
  const LOGO = APP_URL + "/assets/logo-256.png";
  const FOOTER_LOGO = APP_URL + "/assets/logo-256.png"; // CampusRAG mark (text credit carries the Shaivika Groups name)
  const wrap = (title, preheader, bodyHtml, ctaText) => ({
    subject: title,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title>
<style>
@media only screen and (max-width:620px){.wrap{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:22px!important}.cta{display:block!important;text-align:center!important}}
@media (prefers-color-scheme:dark){.card{background:#ffffff!important}.ink{color:#101a33!important}}
</style></head>
<body style="margin:0;padding:0;background:#f4f6ff;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6ff"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f7">
<tr><td style="background:linear-gradient(135deg,#6d28d9,#0d9488);padding:22px 28px" class="px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${LOGO}" width="46" height="46" alt="CampusRAG Tutor" style="border-radius:12px;display:block"></td>
<td style="padding-left:12px;color:#ffffff"><div style="font-size:21px;font-weight:800">CampusRAG Tutor</div><div style="font-size:12px;opacity:.92">KaizenQ · Shaivika Groups — Ask your college documents. Get answers with sources.</div></td></tr></table></td></tr>
<tr><td class="px ink" style="padding:26px 28px;color:#101a33;font-size:15px;line-height:1.65">
<div class="h1" style="font-size:20px;font-weight:800;margin-bottom:12px">${esc(title)}</div>
${bodyHtml}
<p style="margin-top:24px"><a class="cta" href="${APP_URL}" style="background:linear-gradient(135deg,#6d28d9,#0d9488);color:#ffffff;text-decoration:none;padding:13px 24px;border-radius:12px;font-weight:700;display:inline-block">${esc(ctaText || "Open CampusRAG Tutor")}</a></p>
</td></tr>
<tr><td class="px" style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f7">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${FOOTER_LOGO}" width="30" height="30" alt="CampusRAG Tutor" style="border-radius:8px;display:block"></td>
<td style="padding-left:10px;font-size:12px;color:#52637c">Built by <b>Shaivika Groups</b> · Prepared by Shaivika IT Technologies<br><a href="${APP_URL}" style="color:#6d28d9">campusrag-tutor-shaivika.vercel.app</a> · <a href="https://wa.me/917981431094" style="color:#0d9488">WhatsApp support</a></td></tr></table>
</td></tr></table></td></tr></table></body></html>`,
    text: preheader + "\n\n" + bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() + `\n\nOpen CampusRAG Tutor: ${APP_URL}\nBuilt by Shaivika Groups · Prepared by Shaivika IT Technologies`
  });
  const name = esc(p.to_name || p.name || "Student");
  if (kind === "welcome") {
    return wrap("Welcome to CampusRAG Tutor 🎓", "Your free college document Q&A with deadline alerts is ready.",
      `<p>Hi ${name},</p><p>Welcome to <b>CampusRAG Tutor</b> — paste or upload a college document (fee notice, exam timetable, hostel circular) and ask questions in English. Every answer cites its source lines, and Student Pro adds Telugu and Hindi answers and voice questions., and deadline alerts remind you <b>7 days and 1 day</b> before fee and exam dates.</p><p>Try the sample document first — it takes 30 seconds. Your B.Tech Student Hub (attendance, CGPA, viva prep) is free too.</p>`, "Try the free demo →");
  }
  if (kind === "summary") {
    return wrap("Your document summary is ready 📄", "Deadlines and amounts found in your document.",
      `<p>Your document <b>${esc(p.doc_title || "Untitled document")}</b> (${esc(p.doc_type || "General Document")}) is saved and indexed into ${esc(p.chunk_count || 0)} chunks.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6ff;border-radius:12px"><tr><td style="padding:14px 16px"><b>⏰ Deadlines found:</b> ${esc(p.deadlines || "No deadlines found")}<br><b>💰 Amounts found:</b> ${esc(p.amounts || "—")}</td></tr></table><p>Ask it anything — answers come with sources, and deadline alerts are on for this document.</p>`, "Ask your document →");
  }
  if (kind === "digest") {
    return wrap("📊 Your weekly CampusRAG insight", "Questions, confidence and upcoming deadlines this week.",
      `<p>Your <b>Analytics Agent</b> weekly insight is ready:</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6ff;border-radius:12px"><tr><td style="padding:14px 16px">❓ Questions this week: <b>${esc(p.questions_last7 ?? 0)}</b><br>🎯 Average answer confidence: <b>${esc(p.avg_confidence ?? "—")}%</b><br>🔑 Top topics: <b>${esc(p.top_topics || "—")}</b><br>⏰ Deadlines in the next 14 days: <b>${esc(p.upcoming_deadlines ?? 0)}</b></td></tr></table><p>Open the app to see your study plan and upcoming alerts.</p>`, "View my insight →");
  }
  if (kind === "payment") {
    return wrap("✅ Payment successful — welcome to " + esc(p.plan_name || "Student Pro"), "Your plan is active. Receipt inside.",
      `<p>Hi ${name},</p><p>Your payment of <b>₹${esc(p.amount ?? "")}</b> was successful via Cashfree (UPI). Your <b>${esc(p.plan_name || "plan")}</b> is now active${p.period_end ? " until <b>" + esc(p.period_end) + "</b>" : ""}.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ecfdf5;border-radius:12px"><tr><td style="padding:14px 16px">🧾 Order: ${esc(p.order_id || "—")}<br>📦 Plan: ${esc(p.plan_name || "—")}<br>💳 Amount: ₹${esc(p.amount ?? "—")}</td></tr></table><p>7-day money-back applies. Thank you for supporting Shaivika Groups!</p>`, "Open my Pro account →");
  }
  if (kind === "demo") {
    return wrap("🎯 Your free demo is booked", "We reply on WhatsApp within one working day.",
      `<p>Hi ${name},</p><p>Thanks for booking a free CampusRAG demo${p.topic ? " (" + esc(p.topic) + ")" : ""}. Our team will message you on WhatsApp within <b>one working day</b>.</p><p>Keep any college notice PDF ready — we will answer from <b>your own document</b>, live, with sources shown.</p>`, "Try the demo now →");
  }
  if (kind === "followup") {
    return wrap("👋 Quick CampusRAG tip for you", "One deadline caught pays for months of Pro.",
      `<p>Hi ${name},</p><p>${esc(p.bodyText || "Many colleges have exam-fee deadlines this month — missing one means a late fee. CampusRAG reads your notice and reminds you before the deadline.")}</p><p>Shall we do a free 10-minute demo with your own document? Just reply with a time.</p>`, "Book my free demo →");
  }
  const days = Number(p.days_left || 1);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  return wrap(`⏰ Deadline ${when}: ${p.label || "College deadline"}`, `${p.label || "Deadline"} ${p.date_label || ""} — ${when}.`,
    `<p>Friendly reminder from <b>CampusRAG Tutor</b>:</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px"><tr><td style="padding:16px"><span style="font-size:17px"><b>${esc(p.label || "Deadline")} ${esc(p.date_label || "")}</b> — ${when}</span>${p.doc_title ? `<br><span style="color:#52637c">From “${esc(p.doc_title)}”</span>` : ""}</td></tr></table><p>Open the app to review the exact source lines before you act.</p>`, "Review source lines →");
}

async function sendViaProvider(name, to, mail) {
  const from = process.env.EMAIL_FROM || "CampusRAG Tutor <onboarding@resend.dev>";
  if (name === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: mail.subject, html: mail.html, text: mail.text })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Resend HTTP ${res.status}`);
    return data.id || null;
  }
  if (name === "sendgrid") {
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: (from.match(/<([^>]+)>/) || [])[1] || "onboarding@resend.dev", name: "CampusRAG Tutor" },
        subject: mail.subject,
        content: [{ type: "text/html", value: mail.html }, { type: "text/plain", value: mail.text }]
      })
    });
    if (!res.ok && res.status !== 202) throw new Error(`SendGrid HTTP ${res.status}`);
    return res.headers.get("x-message-id") || null;
  }
  return null;
}

// --- Firestore REST outbox (public web key; rules allow mail create) ---
function fsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v.slice(0, 4000) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, val]) => [k, fsValue(val)])) } };
  return { stringValue: String(v) };
}

async function writeOutbox(record) {
  try {
    const token = await fsAccessToken().catch(() => null);
    const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents/mail`;
    const res = await fetch(
      token ? base : `${base}?key=${FIREBASE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: JSON.stringify({ fields: Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)])) })
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || `Firestore HTTP ${res.status}`);
    const id = String(data.name || "").split("/").pop() || null;
    return { outbox: "firestore", id };
  } catch (e) {
    if (!dbReady()) return { outbox: null, id: null, error: String(e.message || e) };
    const id = uid();
    await putJSON(`campusrag/mail/${id}.json`, { ...record, id });
    return { outbox: "blob", id };
  }
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const p = provider();
    return send(res, 200, {
      ok: true,
      providerConfigured: Boolean(p),
      provider: p,
      firestoreProject: FIREBASE_PROJECT,
      note: p
        ? "Email provider connected — emails send immediately and are logged in the outbox."
        : "No email provider key configured yet — emails are queued in the Firestore mail outbox (status: queued), not sent. Browser + FCM push notifications work today."
    });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!(await rateLimit(req, res, "email", 10, 60000))) return;
  try {
    const body = jsonBody(req, res, 32768);
    if (!body) return;
    const kind = KINDS.includes(body.kind) ? body.kind : null;
    const to = String(body.to || "").trim().toLowerCase();
    if (!kind) return send(res, 400, { ok: false, error: "kind must be welcome, summary, reminder, digest, payment, demo or followup." });
    if (!validEmail(to)) return send(res, 400, { ok: false, error: "A valid recipient email is required." });
    if (!isInternalCall(req) && !(await rateLimitKey(req, res, "email-to", to, 5, 60000))) return;
    // Payment/follow-up mail is server-initiated only — never a public relay.
    if ((kind === "payment" || kind === "followup") && !isInternalCall(req)) {
      return send(res, 403, { ok: false, error: "This email type is sent automatically by the system." });
    }
    const rawParams = (body.params && typeof body.params === "object") ? body.params : {};
    const params = {};
    for (const [k, v] of Object.entries(rawParams).slice(0, 20)) {
      params[String(k).slice(0, 40)] = typeof v === "string" ? cleanText(v, 500, true) : v;
    }
    const ownerId = cleanId(body.ownerId || params.ownerId || "");
    const mail = renderEmail(kind, params);
    const p = provider();

    let status = "queued";
    let providerMessageId = null;
    let sendError = null;
    if (p) {
      try {
        providerMessageId = await sendViaProvider(p, to, mail);
        status = "sent";
      } catch (e) {
        sendError = String(e.message || e).slice(0, 300);
        status = "queued"; // provider failed — keep it queued, never fake a send
      }
    }

    const record = {
      kind, to, ownerId,
      subject: mail.subject,
      params: { ...params, to_email: to },
      status,
      provider: p || "none",
      providerMessageId,
      sendError,
      createdAt: new Date().toISOString()
    };
    const box = await writeOutbox(record);

    return send(res, 201, {
      ok: true,
      status, // "sent" only when a provider actually accepted the email
      provider: p,
      providerMessageId,
      outbox: box.outbox,
      id: box.id,
      note: status === "sent"
        ? "Email sent via " + p + " and logged in the outbox."
        : "Email queued in the outbox — it will be delivered when an email provider is connected. Browser/FCM notifications work now."
    });
  } catch (err) {
    return send(res, 500, { ok: false, error: "Email pipeline error. Browser notifications still work." });
  }
}
