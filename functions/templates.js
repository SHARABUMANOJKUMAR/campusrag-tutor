// CampusRAG Tutor — branded email templates (shared by Cloud Functions)
// Logo: hosted at the live site so emails render it without attachments.
const LOGO = "https://campusrag-tutor-shaivika.vercel.app/assets/logo-256.png"; // CampusRAG mark
const APP_URL = "https://campusrag-tutor-shaivika.vercel.app";

function shell(title, bodyHtml, preheader) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${title}</title>
<style>@media only screen and (max-width:620px){.wrap{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.cta{display:block!important;text-align:center!important}}</style></head>
<body style="margin:0;padding:0;background:#f4f6ff;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${preheader || title}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6ff"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f7">
<tr><td style="background:linear-gradient(135deg,#6d28d9,#0d9488);padding:22px 28px" class="px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${LOGO}" width="46" height="46" alt="CampusRAG Tutor" style="border-radius:12px;display:block"></td>
<td style="padding-left:12px;color:#ffffff"><div style="font-size:21px;font-weight:800">CampusRAG Tutor</div><div style="font-size:12px;opacity:.92">KaizenQ · Shaivika Groups</div></td></tr></table></td></tr>
<tr><td class="px" style="padding:26px 28px;color:#101a33;font-size:15px;line-height:1.65">
<div style="font-size:20px;font-weight:800;margin-bottom:12px">${title}</div>${bodyHtml}
<p style="margin-top:24px"><a class="cta" href="${APP_URL}" style="background:linear-gradient(135deg,#6d28d9,#0d9488);color:#ffffff;text-decoration:none;padding:13px 24px;border-radius:12px;font-weight:700;display:inline-block">Open CampusRAG Tutor</a></p></td></tr>
<tr><td class="px" style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f7;font-size:12px;color:#52637c">Built by <b>Shaivika Groups</b> · Prepared by Shaivika IT Technologies<br><a href="${APP_URL}" style="color:#6d28d9">campusrag-tutor-shaivika.vercel.app</a></td></tr>
</table></td></tr></table></body></html>`;
}

function toText(html) {
  return String(html || "").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<head[\s\S]*?<\/head>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() + "\n\nOpen CampusRAG Tutor: " + APP_URL + "\nBuilt by Shaivika Groups · Prepared by Shaivika IT Technologies";
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function welcomeEmail(name) {
  return {
    subject: "Welcome to CampusRAG Tutor 🎓",
    html: shell("Welcome aboard, " + esc(name || "Student") + "! 🎉", `
      <p style="line-height:1.7">Your CampusRAG Tutor account is ready. Here is what you can do:</p>
      <ul style="line-height:1.9">
        <li>📄 <b>Add any college document</b> — fee notices, exam timetables, hostel rules</li>
        <li>⏰ <b>Deadline &amp; fee alerts</b> — we warn you before dates pass</li>
        <li>💡 <b>Cited answers</b> — every answer shows its exact source lines</li>
        <li>🇮🇳 <b>Telugu answers &amp; voice questions</b> (Student Pro) — ask the way you like</li>
      </ul>
      <p style="line-height:1.7">Your documents, questions and history are saved to your account and sync across devices.</p>`)
  };
}

function summaryEmail(doc) {
  const deadlines = (doc.deadlines || []).map((d) =>
    `<tr><td style="padding:9px;border:1px solid #e3e9f5"><b>${esc(d.label)}</b></td><td style="padding:9px;border:1px solid #e3e9f5">${esc(d.dateLabel)}</td></tr>`).join("");
  return {
    subject: "Your document summary is ready 📄 — " + (doc.title || "CampusRAG Tutor"),
    html: shell("Your document summary is ready 📄", `
      <p style="line-height:1.7">We read <b>${esc(doc.title)}</b> (${esc(doc.type)}) and found <b>${(doc.deadlines || []).length} ${(doc.deadlines || []).length === 1 ? "deadline" : "deadlines"}</b> and <b>${(doc.amounts || []).length} ${(doc.amounts || []).length === 1 ? "amount" : "amounts"}</b> across ${doc.chunkCount || 0} chunks.</p>
      ${deadlines ? `<h3 style="margin:18px 0 8px">⏰ Deadlines found</h3><table style="width:100%;border-collapse:collapse">${deadlines}</table>` : "<p>No deadlines were found in this document.</p>"}
      ${(doc.amounts || []).length ? `<h3 style="margin:18px 0 8px">💰 Amounts found</h3><p>${doc.amounts.map(esc).join(" · ")}</p>` : ""}
      <p style="line-height:1.7">We will remind you 7 days and 1 day before each deadline. Ask your document anything in the app.</p>`)
  };
}

function reminderEmail(item, daysLeft) {
  const when = daysLeft === 0 ? "TODAY" : daysLeft === 1 ? "TOMORROW" : `in ${daysLeft} days`;
  return {
    subject: `⏰ Deadline ${when}: ${item.label} ${item.dateLabel}`,
    html: shell(`Deadline ${when} ⏰`, `
      <p style="line-height:1.7">This is your CampusRAG reminder from <b>${esc(item.docTitle || "your document")}</b>:</p>
      <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:14px;padding:16px;text-align:center">
        <div style="font-size:20px;font-weight:bold">${esc(item.label)} — ${esc(item.dateLabel)}</div>
        <div style="color:#92400e;margin-top:4px">${daysLeft === 0 ? "Last day — act now!" : daysLeft + (daysLeft === 1 ? " day left" : " days left")}</div>
      </div>
      <p style="line-height:1.7">Open CampusRAG Tutor to re-check the exact source lines in your document before you act.</p>`)
  };
}

function digestEmail(items) {
  const rows = (items || []).map((i) =>
    `<tr><td style="padding:9px;border:1px solid #e3e9f5"><b>${esc(i.label)}</b></td><td style="padding:9px;border:1px solid #e3e9f5">${esc(i.dateLabel)}</td><td style="padding:9px;border:1px solid #e3e9f5">${i.daysLeft} ${i.daysLeft === 1 ? "day" : "days"}</td></tr>`).join("");
  return {
    subject: "🎓 Your CampusRAG daily digest",
    html: shell("Your daily digest 🎓", rows
      ? `<p style="line-height:1.7">Deadlines coming up in your documents:</p><table style="width:100%;border-collapse:collapse"><tr><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Deadline</th><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Date</th><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Left</th></tr>${rows}</table>`
      : `<p style="line-height:1.7">No deadlines in the next 14 days. Great time to ask your documents anything!</p>`)
  };
}

function paymentEmail(name, planName, amount, orderId, periodEnd) {
  return { subject: "✅ Payment successful — " + (planName || "Student Pro"), html: shell("Payment successful ✅", `<p>Hi ${esc(name || "Student")},</p><p>Your payment of <b>₹${esc(amount ?? "")}</b> via Cashfree (UPI) was successful. Your <b>${esc(planName || "plan")}</b> is active${periodEnd ? " until <b>" + esc(periodEnd) + "</b>" : ""}.</p><p>🧾 Order: ${esc(orderId || "—")} · 7-day money-back applies. Thank you for supporting Shaivika Groups!</p>`, "Your plan is active.") };
}
function demoEmail(name, topic) {
  return { subject: "🎯 Your free demo is booked", html: shell("Your free demo is booked 🎯", `<p>Hi ${esc(name || "Student")},</p><p>Thanks for booking a free CampusRAG demo${topic ? " (" + esc(topic) + ")" : ""}. Our team will message you on WhatsApp within <b>one working day</b>. Keep any college notice PDF ready — we answer from your own document, live, with sources.</p>`, "We reply on WhatsApp within one working day.") };
}
function followupEmail(name, bodyText) {
  return { subject: "👋 Quick CampusRAG tip for you", html: shell("Quick tip for you 👋", `<p>Hi ${esc(name || "Student")},</p><p>${esc(bodyText || "Many colleges have exam-fee deadlines this month — missing one means a late fee. CampusRAG reads your notice and reminds you before the deadline.")}</p><p>Shall we do a free 10-minute demo with your own document? Just reply with a time.</p>`, "One deadline caught pays for months of Pro.") };
}

function withText(mail) { return { ...mail, text: toText(mail.html) }; }
module.exports = {
  welcomeEmail: (n) => withText(welcomeEmail(n)),
  paymentEmail: (...a) => withText(paymentEmail(...a)),
  demoEmail: (...a) => withText(demoEmail(...a)),
  followupEmail: (...a) => withText(followupEmail(...a)),
  summaryEmail: (d) => withText(summaryEmail(d)),
  reminderEmail: (...a) => withText(reminderEmail(...a)),
  digestEmail: (i) => withText(digestEmail(i))
};
