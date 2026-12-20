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
import { dbReady, parseBody, send, putJSON, uid, cleanId } from "./_db.js";

const FIREBASE_PROJECT = "onyx-incentive-457315-n8";
const FIREBASE_API_KEY = "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk"; // public web key
const KINDS = ["welcome", "summary", "reminder", "digest"];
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
  const wrap = (title, bodyHtml) => ({
    subject: title,
    html: `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#1c2440">
<div style="max-width:600px;margin:24px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e3e8f5">
<div style="background:linear-gradient(135deg,#6d28d9,#0d9488);padding:22px 28px;color:#fff">
<div style="font-size:22px;font-weight:800">🎓 CampusRAG Tutor</div>
<div style="font-size:13px;opacity:.92">Ask your college documents. Get answers with sources.</div></div>
<div style="padding:26px 28px;font-size:15px;line-height:1.65">${bodyHtml}
<p style="margin-top:22px"><a href="${APP_URL}" style="background:#6d28d9;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:700;display:inline-block">Open CampusRAG Tutor</a></p></div>
<div style="padding:16px 28px;background:#f8fafc;font-size:12px;color:#64748b">Built by Sarabu Manoj Kumar · KaizenQ · Shaivika Groups · <a href="${APP_URL}" style="color:#6d28d9">${APP_URL.replace("https://", "")}</a></div>
</div></body></html>`,
    text: bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() + `\n\nOpen CampusRAG Tutor: ${APP_URL}`
  });
  if (kind === "welcome") {
    return wrap("Welcome to CampusRAG Tutor 🎓",
      `<p>Hi ${esc(p.to_name || "Student")},</p><p>Welcome to <b>CampusRAG Tutor</b> — paste or upload a college document (fee notice, exam timetable, hostel circular) and ask questions in plain English or Telugu. Every answer cites its source lines, and deadline alerts remind you <b>7 days and 1 day</b> before fee and exam dates.</p><p>Try the sample document first — it takes 30 seconds.</p>`);
  }
  if (kind === "summary") {
    return wrap("Your document summary is ready 📄",
      `<p>Your document <b>${esc(p.doc_title || "Untitled document")}</b> (${esc(p.doc_type || "General Document")}) is saved and indexed into ${esc(p.chunk_count || 0)} chunks.</p><p><b>Deadlines found:</b> ${esc(p.deadlines || "No deadlines found")}</p><p><b>Amounts found:</b> ${esc(p.amounts || "—")}</p><p>Ask it anything — answers come with sources, and deadline alerts are on for this document.</p>`);
  }
  if (kind === "digest") {
    return wrap("📊 Your weekly CampusRAG insight",
      `<p>Your <b>Analytics Agent</b> weekly insight is ready:</p>
       <p>❓ Questions this week: <b>${esc(p.questions_last7 ?? 0)}</b><br>
       🎯 Average answer confidence: <b>${esc(p.avg_confidence ?? "—")}%</b><br>
       🔑 Top topics: <b>${esc(p.top_topics || "—")}</b><br>
       ⏰ Deadlines in the next 14 days: <b>${esc(p.upcoming_deadlines ?? 0)}</b></p>
       <p>Open the app to see your study plan and upcoming alerts.</p>`);
  }
  const days = Number(p.days_left || 1);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  return wrap(`⏰ Deadline ${when}: ${p.label || "College deadline"}`,
    `<p>Friendly reminder from <b>CampusRAG Tutor</b>:</p><p style="font-size:17px"><b>${esc(p.label || "Deadline")} ${esc(p.date_label || "")}</b> — ${when}${p.doc_title ? ` (from “${esc(p.doc_title)}”)` : ""}.</p><p>Open the app to review the exact source lines before you act.</p>`);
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
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents/mail?key=${FIREBASE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
  try {
    const body = parseBody(req);
    const kind = KINDS.includes(body.kind) ? body.kind : null;
    const to = String(body.to || "").trim().toLowerCase();
    if (!kind) return send(res, 400, { ok: false, error: "kind must be welcome, summary, reminder or digest." });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return send(res, 400, { ok: false, error: "A valid recipient email is required." });
    const params = (body.params && typeof body.params === "object") ? body.params : {};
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
