// CampusRAG Tutor — branded email templates (shared by Cloud Functions)
// Logo: hosted at the live site so emails render it without attachments.
const LOGO = "https://campusrag-tutor-shaivika.vercel.app/assets/logo-256.png";
const APP_URL = "https://campusrag-tutor-shaivika.vercel.app";

function shell(title, bodyHtml) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4f6ff;font-family:Arial,Helvetica,sans-serif;color:#101a33">
  <div style="max-width:600px;margin:0 auto;padding:28px 18px">
    <div style="background:linear-gradient(120deg,#1e1b4b,#6d28d9 55%,#0ea5a4);border-radius:20px 20px 0 0;padding:26px;text-align:center;color:#fff">
      <img src="${LOGO}" alt="CampusRAG Tutor" width="72" height="72" style="border-radius:18px">
      <h1 style="margin:12px 0 4px;font-size:24px">CampusRAG Tutor</h1>
      <p style="margin:0;color:#e6e9ff;font-size:14px">Ask your college documents. Get answers with sources.</p>
    </div>
    <div style="background:#ffffff;border:1px solid #e3e9f5;border-top:0;border-radius:0 0 20px 20px;padding:26px">
      <h2 style="margin:0 0 14px;font-size:20px">${title}</h2>
      ${bodyHtml}
      <p style="text-align:center;margin:26px 0 4px">
        <a href="${APP_URL}" style="background:linear-gradient(90deg,#6d28d9,#0ea5a4);color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:12px;display:inline-block">Open CampusRAG Tutor</a>
      </p>
    </div>
    <p style="text-align:center;color:#5b6b82;font-size:12px;margin-top:16px">Built by Sharabu Manoj Kumar · KaizenQ · Shaivika Groups<br>You are receiving this because you use CampusRAG Tutor.</p>
  </div></body></html>`;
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
        <li>🇮🇳 <b>Telugu answers &amp; voice questions</b> — ask the way you like</li>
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
      <p style="line-height:1.7">We read <b>${esc(doc.title)}</b> (${esc(doc.type)}) and found <b>${(doc.deadlines || []).length} deadlines</b> and <b>${(doc.amounts || []).length} amounts</b> across ${doc.chunkCount || 0} chunks.</p>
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
        <div style="color:#92400e;margin-top:4px">${daysLeft === 0 ? "Last day — act now!" : daysLeft + " day(s) left"}</div>
      </div>
      <p style="line-height:1.7">Open CampusRAG Tutor to re-check the exact source lines in your document before you act.</p>`)
  };
}

function digestEmail(items) {
  const rows = (items || []).map((i) =>
    `<tr><td style="padding:9px;border:1px solid #e3e9f5"><b>${esc(i.label)}</b></td><td style="padding:9px;border:1px solid #e3e9f5">${esc(i.dateLabel)}</td><td style="padding:9px;border:1px solid #e3e9f5">${i.daysLeft} day(s)</td></tr>`).join("");
  return {
    subject: "🎓 Your CampusRAG daily digest",
    html: shell("Your daily digest 🎓", rows
      ? `<p style="line-height:1.7">Deadlines coming up in your documents:</p><table style="width:100%;border-collapse:collapse"><tr><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Deadline</th><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Date</th><th style="padding:9px;border:1px solid #e3e9f5;background:#eef2ff;text-align:left">Left</th></tr>${rows}</table>`
      : `<p style="line-height:1.7">No deadlines in the next 14 days. Great time to ask your documents anything!</p>`)
  };
}

module.exports = { welcomeEmail, summaryEmail, reminderEmail, digestEmail };
