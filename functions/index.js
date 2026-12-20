// CampusRAG Tutor — Cloud Functions (email automation + FCM push)
// Deploy:  cd functions && npm install && cd .. && firebase deploy --only functions
// Requires the Firebase Blaze plan (free within quotas; outbound email needs it).
// One-time setup (Manoj, 2 minutes):
//   firebase functions:secrets:set SMTP_USER   (your Gmail address)
//   firebase functions:secrets:set SMTP_PASS   (Gmail App Password — myaccount.google.com/apppasswords)
// On the free Spark plan instead, use the EmailJS client route (firebase-config.js).
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const nodemailer = require("nodemailer");
const templates = require("./templates");

admin.initializeApp();
const db = admin.firestore();

const SMTP_USER = defineSecret("SMTP_USER");
const SMTP_PASS = defineSecret("SMTP_PASS");

function transporter() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user: SMTP_USER.value(), pass: SMTP_PASS.value() }
  });
}

async function sendEmail(to, subject, html, text) {
  if (!to) return;
  await transporter().sendMail({
    from: `"CampusRAG Tutor" <${SMTP_USER.value()}>`,
    to, subject, html, text: text || undefined
  });
}

async function emailForOwner(ownerId) {
  if (!ownerId) return "";
  try {
    const user = await admin.auth().getUser(ownerId);
    return user.email || "";
  } catch (e) {
    const snap = await db.collection("users").doc(ownerId).get();
    return snap.exists ? (snap.data().email || "") : "";
  }
}

async function pushToOwner(ownerId, title, body, tag) {
  try {
    const snap = await db.collection("users").doc(ownerId).get();
    const token = snap.exists ? snap.data().fcmToken : null;
    if (!token) return;
    await admin.messaging().send({
      token,
      notification: { title, body },
      data: { tag: tag || "campusrag", url: "/" }
    });
  } catch (e) { /* push is best-effort */ }
}

// 1) Welcome email on sign-up
exports.onUserCreated = onDocumentCreated(
  { document: "users/{uid}", secrets: [SMTP_USER, SMTP_PASS] },
  async (event) => {
    const user = event.data.data();
    if (!user.email) return;
    const mail = templates.welcomeEmail(user.name || "Student");
    await sendEmail(user.email, mail.subject, mail.html, mail.text);
  }
);

// 2) "Your document summary is ready" email + push on new document
exports.onDocumentSaved = onDocumentCreated(
  { document: "documents/{docId}", secrets: [SMTP_USER, SMTP_PASS] },
  async (event) => {
    const doc = event.data.data();
    const to = await emailForOwner(doc.ownerId);
    const mail = templates.summaryEmail(doc);
    if (to) await sendEmail(to, mail.subject, mail.html, mail.text);
    await pushToOwner(doc.ownerId, "📄 Document summary ready",
      `${doc.title}: ${(doc.deadlines || []).length} deadlines found.`, "doc-summary");
  }
);

// 3) Mail outbox worker (client-queued emails: welcome / summary / reminder)
exports.onMailQueued = onDocumentCreated(
  { document: "mail/{mailId}", secrets: [SMTP_USER, SMTP_PASS] },
  async (event) => {
    const item = event.data.data();
    const p = item.params || {};
    let mail;
    if (item.kind === "welcome") mail = templates.welcomeEmail(p.to_name);
    else if (item.kind === "summary") mail = templates.summaryEmail({
      title: p.doc_title, type: p.doc_type, chunkCount: p.chunk_count,
      deadlines: String(p.deadlines || "").split(";").filter(Boolean).map((s) => ({ label: s.trim(), dateLabel: "" })),
      amounts: String(p.amounts || "").split(",").map((s) => s.trim()).filter(Boolean)
    });
    else mail = templates.reminderEmail({ label: p.label || "Deadline", dateLabel: p.date_label || "", docTitle: p.doc_title }, Number(p.days_left || 1));
    await sendEmail(item.to, mail.subject, mail.html, mail.text);
    await event.data.ref.update({ status: "sent", sentAt: admin.firestore.FieldValue.serverTimestamp() });
  }
);

// 4) Daily deadline reminders (7 days & 1 day before) + digest — runs 8:00 AM IST
exports.dailyDeadlineReminders = onSchedule(
  { schedule: "0 8 * * *", timeZone: "Asia/Kolkata", secrets: [SMTP_USER, SMTP_PASS] },
  async () => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const snap = await db.collection("documents").get();
    const byOwner = {};
    snap.forEach((d) => {
      const doc = d.data();
      (doc.deadlines || []).forEach((dl) => {
        const date = new Date(dl.date); date.setHours(0, 0, 0, 0);
        const daysLeft = Math.round((date - today) / 86400000);
        if ([7, 1, 0].includes(daysLeft)) {
          (byOwner[doc.ownerId] = byOwner[doc.ownerId] || []).push(
            { label: dl.label, dateLabel: dl.dateLabel, daysLeft, docTitle: doc.title });
        }
      });
    });
    for (const [ownerId, items] of Object.entries(byOwner)) {
      const to = await emailForOwner(ownerId);
      for (const item of items) {
        const mail = templates.reminderEmail(item, item.daysLeft);
        if (to) await sendEmail(to, mail.subject, mail.html, mail.text);
        await pushToOwner(ownerId, "⏰ Deadline " + (item.daysLeft === 0 ? "today" : "in " + item.daysLeft + (item.daysLeft === 1 ? " day" : " days")),
          `${item.label} ${item.dateLabel}`, "deadline-" + item.label);
      }
      // Daily digest for opted-in users
      const userSnap = await db.collection("users").doc(ownerId).get();
      if (to && userSnap.exists && userSnap.data().digestOptIn) {
        const digest = templates.digestEmail(items);
        await sendEmail(to, digest.subject, digest.html, digest.text);
      }
    }
  }
);
