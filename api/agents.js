// CampusRAG Agents API — ONE serverless function (Hobby 12-function limit)
// Routes (via vercel.json rewrites):
//   /api/cron/daily    -> ?route=daily         daily automation (08:00 IST cron)
//   /api/notifications -> ?route=notifications server notifications for owner
//   /api/agent-log     -> ?route=log           server agent activity log
//   /api/stats         -> ?route=stats         community statistics
// GET /api/cron/daily — CampusRAG daily automation (Vercel Cron, 08:00 IST)
// What it really does on every run:
//   1. Reads saved documents (with extracted deadlines) from Firestore.
//   2. Deadline Agent: for deadlines at the 7 / 1 / 0-day marks (IST),
//      creates an in-app notification (Firestore "notifications") and
//      queues a reminder email (Firestore "mail" outbox; sent immediately
//      only when an email provider key is configured).
//   3. Mondays: Analytics Agent weekly insight per owner + digest email.
//   4. Writes every action to the agent log (Vercel Blob + Firestore
//      "agent_activity" when rules allow), readable at /api/agent-log.
// Dedup: notifications carry a dedupKey; existing keys are skipped.
// Auth: if CRON_SECRET is set, requires Authorization: Bearer <secret>
// (Vercel Cron sends it automatically). Manual runs work for testing.
import { dbReady, dbUnavailable, getJSON, putJSON, send, uid, cleanId, listJSON, readStats } from "./_db.js";

const PROJECT = "onyx-incentive-457315-n8";
const API_KEY = "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk";
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const LOG_PATH = "campusrag/agent-log.json";
const APP_URL = "https://campusrag-tutor-shaivika.vercel.app";

// ---------- Firestore REST helpers ----------
function fsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v.slice(0, 4000) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, val]) => [k, fsValue(val)])) } };
  return { stringValue: String(v) };
}
function parseValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(parseValue);
  if ("mapValue" in v) return parseFields(v.mapValue.fields || {});
  return null;
}
function parseFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[k] = parseValue(v);
  return out;
}
async function fsList(collection, pageSize = 100) {
  const res = await fetch(`${FS}/${collection}?pageSize=${pageSize}&key=${API_KEY}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Firestore list ${collection}: HTTP ${res.status}`);
  return (data.documents || []).map((d) => ({ id: String(d.name || "").split("/").pop(), ...parseFields(d.fields) }));
}
async function fsGet(path) {
  const res = await fetch(`${FS}/${path}?key=${API_KEY}`);
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return parseFields(data.fields || {});
}
async function fsCreate(collection, record) {
  const res = await fetch(`${FS}/${collection}?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)])) })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.message) || `Firestore create ${collection}: HTTP ${res.status}`);
  return String(data.name || "").split("/").pop() || null;
}
async function fsQueryEquals(collection, field, value, limit = 5) {
  const res = await fetch(`${FS}:runQuery?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: fsValue(value) } },
        limit
      }
    })
  });
  const data = await res.json().catch(() => []);
  if (!res.ok || !Array.isArray(data)) return [];
  return data.filter((r) => r.document).map((r) => ({ id: String(r.document.name || "").split("/").pop(), ...parseFields(r.document.fields) }));
}

// ---------- Date helpers (IST) ----------
function istToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return new Date(`${get("year")}-${get("month")}-${get("day")}T00:00:00Z`);
}
function istWeekday() {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(new Date());
}
function dayDiff(a, b) {
  const x = new Date(a); x.setUTCHours(0, 0, 0, 0);
  const y = new Date(b); y.setUTCHours(0, 0, 0, 0);
  return Math.round((y - x) / 86400000);
}

// ---------- Email (queue-or-send, never faked) ----------
async function queueOrSendEmail(kind, to, subject, params) {
  let status = "queued", provider = "none", providerMessageId = null, sendError = null;
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "CampusRAG Tutor <onboarding@resend.dev>",
          to: [to], subject,
          text: `${params.bodyText || subject}\n\nOpen CampusRAG Tutor: ${APP_URL}`
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Resend HTTP ${res.status}`);
      status = "sent"; provider = "resend"; providerMessageId = data.id || null;
    } catch (e) { sendError = String(e.message || e).slice(0, 300); }
  }
  const record = { kind, to, ownerId: params.ownerId || "", subject, params, status, provider, providerMessageId, sendError, createdAt: new Date().toISOString() };
  try {
    const id = await fsCreate("mail", record);
    return { status, outbox: "firestore", id };
  } catch (e) {
    if (!dbReady()) return { status: "failed", outbox: null, id: null };
    const id = uid();
    await putJSON(`campusrag/mail/${id}.json`, { ...record, id });
    return { status, outbox: "blob", id };
  }
}

// ---------- Server notifications (Blob store; Firestore too when rules allow) ----------
async function blobNotifications(ownerId) {
  if (!dbReady()) return [];
  return (await getJSON(`campusrag/notifications/${ownerId}.json`)) || [];
}
async function createServerNotification(ownerId, notif) {
  // Dedup against Blob store first (always readable), then Firestore.
  const existing = await blobNotifications(ownerId);
  if (notif.dedupKey && existing.some((n) => n.dedupKey === notif.dedupKey)) return { deduped: true };
  try {
    const fsExisting = await fsQueryEquals("notifications", "dedupKey", notif.dedupKey || "", 5);
    if (fsExisting.some((n) => n.ownerId === ownerId)) return { deduped: true };
  } catch (e) { /* Firestore read may be denied pre-rules; Blob dedup already applied */ }
  const entry = { id: "srv" + uid(), ownerId, read: false, createdAt: new Date().toISOString(), ...notif };
  let firestore = false;
  try {
    await fsCreate("notifications", { ...entry, createdAtTs: entry.createdAt });
    firestore = true;
  } catch (e) { /* Blob copy below still delivers it to the app */ }
  if (dbReady()) {
    await putJSON(`campusrag/notifications/${ownerId}.json`, [entry, ...existing].slice(0, 100));
  }
  return { deduped: false, firestore, id: entry.id };
}

// ---------- Agent log ----------
async function appendLog(entries) {
  const results = { blob: false, firestore: 0 };
  if (dbReady()) {
    try {
      const existing = (await getJSON(LOG_PATH)) || [];
      const merged = [...entries, ...existing].slice(0, 200);
      await putJSON(LOG_PATH, merged);
      results.blob = true;
    } catch (e) { /* reported below */ }
  }
  for (const e of entries) {
    try { await fsCreate("agent_activity", e); results.firestore++; } catch (err) { /* rules may not be published yet */ }
  }
  return results;
}

async function dailyHandler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.authorization || "";
    if (auth !== `Bearer ${secret}`) return send(res, 401, { ok: false, error: "Unauthorized cron request." });
  }
  const startedAt = new Date().toISOString();
  const today = istToday();
  const weekday = istWeekday();
  const report = {
    ok: true, ranAt: startedAt, istDate: today.toISOString().slice(0, 10), weekday,
    documentsChecked: 0, deadlinesDue: 0, notificationsCreated: 0,
    emailsQueued: 0, emailsSent: 0, skippedNoEmail: 0, skippedSettings: 0, deduped: 0,
    weeklyInsights: 0, errors: []
  };
  const logEntries = [];
  const log = (action, detail) => logEntries.push({
    id: "cron" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    ownerId: "system", agent: "Daily Cron", action, detail, createdAt: new Date().toISOString()
  });

  let docs = [];
  try {
    docs = await fsList("documents", 100);
  } catch (e) {
    report.errors.push(String(e.message || e));
    log("Daily automation failed to read documents", String(e.message || e));
    await appendLog(logEntries);
    return send(res, 200, report);
  }
  report.documentsChecked = docs.length;

  const owners = new Map();
  for (const doc of docs) {
    const ownerId = doc.ownerId || "anon";
    if (!owners.has(ownerId)) owners.set(ownerId, { email: doc.email || "", docs: [] });
    const o = owners.get(ownerId);
    o.docs.push(doc);
    if (!o.email && doc.email) o.email = doc.email;
  }

  // --- Deadline Agent ---
  for (const doc of docs) {
    const ownerId = doc.ownerId || "anon";
    let remindersOn = true;
    try {
      const s = await fsGet(`automation_settings/${encodeURIComponent(ownerId)}`);
      if (s && s.deadlineReminders === false) remindersOn = false;
    } catch (e) { /* default on */ }
    const deadlines = Array.isArray(doc.deadlines) ? doc.deadlines : [];
    for (const d of deadlines) {
      if (!d || !d.date) continue;
      const diff = dayDiff(today, d.date);
      if (![7, 1, 0].includes(diff)) continue;
      report.deadlinesDue++;
      if (!remindersOn) { report.skippedSettings++; continue; }
      const when = diff === 0 ? "today" : diff === 1 ? "tomorrow" : "in 7 days";
      const dedupKey = `deadline|${d.label}|${d.dateLabel}|${diff}`;
      try {
        const made = await createServerNotification(ownerId, {
          type: "deadline",
          title: `⏰ Deadline ${when}: ${d.label}`,
          body: `${d.label} ${d.dateLabel} — ${when}${doc.title ? ` (from “${doc.title}”)` : ""}. Open CampusRAG to review the source lines.`,
          dedupKey
        });
        if (made.deduped) { report.deduped++; continue; }
        report.notificationsCreated++;
        log(`Deadline reminder created (${diff}-day mark)`, `${d.label} ${d.dateLabel} · owner ${ownerId.slice(0, 12)}… · ${made.firestore ? "Firestore+Blob" : "Blob (Firestore rules pending)"}`);
      } catch (e) {
        report.errors.push("notification: " + String(e.message || e).slice(0, 160));
        log("Deadline notification failed", String(e.message || e).slice(0, 160));
      }
      const email = owners.get(ownerId)?.email || doc.email || "";
      if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        const r = await queueOrSendEmail("reminder", email, `⏰ Deadline ${when}: ${d.label}`, {
          ownerId, label: d.label, date_label: d.dateLabel, days_left: diff, doc_title: doc.title || "",
          bodyText: `Friendly reminder from CampusRAG Tutor: ${d.label} ${d.dateLabel} — ${when}.`
        });
        if (r.status === "sent") report.emailsSent++; else if (r.status === "queued") report.emailsQueued++;
        log(`Reminder email ${r.status}`, `${d.label} ${d.dateLabel} → ${email}`);
      } else {
        report.skippedNoEmail++;
      }
    }
  }

  // --- Analytics Agent: weekly insight on Mondays (IST) ---
  if (weekday === "Mon") {
    for (const [ownerId, o] of owners.entries()) {
      try {
        const questions = await fsQueryEquals("questions", "ownerId", ownerId, 200);
        const weekAgo = Date.now() - 7 * 86400000;
        const last7 = questions.filter((q) => {
          const t = q.createdAt ? new Date(q.createdAt).getTime() : 0;
          return t >= weekAgo;
        });
        const answered = last7.filter((q) => !q.noAnswer);
        const avg = answered.length ? Math.round(answered.reduce((s, q) => s + (q.confidence || 0), 0) / answered.length) : 0;
        const upcoming = o.docs.flatMap((d) => (Array.isArray(d.deadlines) ? d.deadlines : []))
          .filter((d) => d && d.date && dayDiff(today, d.date) >= 0 && dayDiff(today, d.date) <= 14).length;
        const dedupKey = `insight|${report.istDate}`;
        const made = await createServerNotification(ownerId, {
          type: "insight", title: "📊 Your weekly CampusRAG insight",
          body: `${last7.length} question(s) this week, avg confidence ${avg || "—"}%. ${upcoming} deadline(s) in the next 14 days.`,
          dedupKey
        });
        if (made.deduped) { report.deduped++; continue; }
        report.weeklyInsights++;
        log("Weekly insight created", `owner ${ownerId.slice(0, 12)}… · ${last7.length} questions · ${upcoming} upcoming deadlines`);
        if (o.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) {
          const r = await queueOrSendEmail("digest", o.email, "📊 Your weekly CampusRAG insight", {
            ownerId, questions_last7: last7.length, avg_confidence: avg, upcoming_deadlines: upcoming,
            bodyText: `Your weekly CampusRAG insight: ${last7.length} question(s) this week, average answer confidence ${avg || "—"}%, ${upcoming} deadline(s) in the next 14 days.`
          });
          if (r.status === "sent") report.emailsSent++; else if (r.status === "queued") report.emailsQueued++;
        }
      } catch (e) {
        report.errors.push("insight: " + String(e.message || e).slice(0, 160));
      }
    }
  }

  log("Daily automation run complete",
    `${report.documentsChecked} documents · ${report.deadlinesDue} due · ${report.notificationsCreated} notifications · ${report.emailsQueued} emails queued · ${report.emailsSent} sent · ${report.deduped} deduped`);
  const logRes = await appendLog(logEntries);
  report.agentLog = logRes;
  return send(res, 200, report);
}

// ---------- Route: server notifications ----------
async function notificationsHandler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const ownerId = cleanId(req.query.ownerId || "");
  if (!ownerId || ownerId === "anon") return send(res, 200, { ok: true, notifications: [] });
  if (!dbReady()) return send(res, 200, { ok: true, notifications: [], note: "Blob store not configured." });
  try {
    const items = (await getJSON(`campusrag/notifications/${ownerId}.json`)) || [];
    return send(res, 200, { ok: true, notifications: items.slice(0, 50) });
  } catch (e) {
    return send(res, 200, { ok: true, notifications: [], note: "Server notifications unavailable right now." });
  }
}

// ---------- Route: agent log ----------
async function agentLogHandler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!dbReady()) return send(res, 200, { ok: true, entries: [], note: "Blob store not configured." });
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const entries = (await getJSON("campusrag/agent-log.json")) || [];
    return send(res, 200, { ok: true, entries: entries.slice(0, limit) });
  } catch (e) {
    return send(res, 200, { ok: true, entries: [], note: "Agent log unavailable right now." });
  }
}

// ---------- Route: community stats (moved from api/stats.js) ----------
async function statsHandler(req, res) {
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  try {
    const [docs, qas, aggregate, feedback] = await Promise.all([
      listJSON("campusrag/documents/", 500),
      listJSON("campusrag/qa/", 500),
      readStats(),
      listJSON("campusrag/feedback/", 1000)
    ]);
    const thumbs = feedback.filter((f) => f.kind === "thumbs");
    const positive = thumbs.filter((f) => f.rating > 0);
    const nps = feedback.filter((f) => f.kind === "nps" && f.stars);
    const satisfaction = {
      ratings: thumbs.length,
      score: thumbs.length ? Math.round((positive.length / thumbs.length) * 100) : null,
      stars: nps.length ? Math.round((nps.reduce((s, f) => s + f.stars, 0) / nps.length) * 10) / 10 : null,
      surveys: nps.length,
      quotes: positive.filter((f) => f.comment && f.comment.length >= 12)
        .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 3)
        .map((f) => ({ comment: f.comment, plan: f.plan || "free" }))
    };
    const answered = qas.filter((q) => !q.noAnswer);
    const totalDocuments = Math.max(docs.length, aggregate.totalDocuments || 0);
    const totalQuestions = Math.max(qas.length, aggregate.totalQuestions || 0);
    const answeredCount = Math.max(answered.length, aggregate.answeredCount || 0);
    const confidenceSum = answered.length
      ? answered.reduce((sum, q) => sum + (Number(q.confidence) || 0), 0)
      : (aggregate.confidenceSum || 0);
    const recentQuestions = (qas.length
      ? qas.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice(0, 20).map((q) => ({ question: q.question, confidence: q.confidence, createdAt: q.createdAt }))
      : (aggregate.recentQuestions || []));
    return send(res, 200, {
      ok: true,
      db: "Vercel Blob (private document store: campusrag-db)",
      totalDocuments, totalQuestions, answeredCount,
      avgConfidence: answeredCount ? Math.round(confidenceSum / answeredCount) : 0,
      recentQuestions, satisfaction,
      updatedAt: aggregate.updatedAt || null
    });
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Could not read community stats." });
  }
}

// ---------- Dispatcher ----------
export default async function handler(req, res) {
  const route = (req.query && req.query.route) || "daily";
  if (route === "notifications") return notificationsHandler(req, res);
  if (route === "log") return agentLogHandler(req, res);
  if (route === "stats") return statsHandler(req, res);
  return dailyHandler(req, res);
}
