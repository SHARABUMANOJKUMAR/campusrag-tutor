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
import { dbReady, dbUnavailable, getJSON, putJSON, send, uid, cleanId, listJSON, blobCount, readStats, parseBody } from "./_db.js";
import { rateLimit as secRateLimit, rateLimitKey, jsonBody, cleanText, validEmail, botCheck, safeEq } from "./_security.js";
import { createSign } from "node:crypto";

const PROJECT = "onyx-incentive-457315-n8";
const API_KEY = "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk";
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const LOG_PATH = "campusrag/agent-log.json";
const APP_URL = "https://campusrag-tutor-shaivika.vercel.app";

// ---------- Firestore REST helpers ----------
// Security (2026-12-20): server Firestore calls authenticate with a
// service-account OAuth token (datastore scope) when FCM_SERVICE_ACCOUNT_JSON
// is configured — service accounts bypass Firestore rules, which is what
// allows the hardened rules to lock crm_*, contact reads, feedback/nps admin
// reads and push-token reads to the server only. Falls back to the web API
// key (rules-bound) only when no service account is configured.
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
async function fsFetch(pathWithQuery, options = {}) {
  const token = await fsAccessToken().catch(() => null);
  const sep = pathWithQuery.includes("?") ? "&" : "?";
  const url = token ? `${FS}/${pathWithQuery}` : `${FS}/${pathWithQuery}${sep}key=${API_KEY}`;
  const headers = { ...(options.headers || {}), ...(token ? { Authorization: "Bearer " + token } : {}) };
  return fetch(url, { ...options, headers });
}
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
  const res = await fsFetch(`${collection}?pageSize=${pageSize}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Firestore list ${collection}: HTTP ${res.status}`);
  return (data.documents || []).map((d) => ({ id: String(d.name || "").split("/").pop(), ...parseFields(d.fields) }));
}
async function fsGet(path) {
  const res = await fsFetch(`${path}`);
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return parseFields(data.fields || {});
}
async function fsCreate(collection, record) {
  const res = await fsFetch(`${collection}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)])) })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.message) || `Firestore create ${collection}: HTTP ${res.status}`);
  return String(data.name || "").split("/").pop() || null;
}
async function fsQueryEquals(collection, field, value, limit = 5) {
  const res = await fsFetch(`:runQuery`, {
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


// ---------- Reliability: retry with backoff ----------
async function withRetry(fn, label, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      lastErr = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 300 * Math.pow(2, i)));
    }
  }
  throw new Error((label || "op") + ": " + String(lastErr && lastErr.message || lastErr).slice(0, 180));
}

// ---------- Cron state (health panel + idempotency) ----------
const CRON_STATE_PATH = "campusrag/cron-state.json";
function nextCronRunISO(from = new Date()) {
  const next = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 2, 30, 0));
  if (next <= from) next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}
async function readCronState() {
  if (!dbReady()) return null;
  return (await getJSON(CRON_STATE_PATH)) || null;
}
async function writeCronState(state) {
  if (!dbReady()) return;
  try { await putJSON(CRON_STATE_PATH, state); } catch (e) { /* health is best-effort */ }
}

// ---------- FCM HTTP v1 push (service-account env; honest when absent) ----------
let _fcmTokenCache = { token: null, exp: 0 };
function fcmConfigured() { return Boolean(process.env.FCM_SERVICE_ACCOUNT_JSON); }
async function fcmAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (_fcmTokenCache.token && _fcmTokenCache.exp > now + 60) return _fcmTokenCache.token;
  const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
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
  if (!res.ok || !data.access_token) throw new Error("FCM OAuth failed: HTTP " + res.status);
  _fcmTokenCache = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return data.access_token;
}
async function sendFcmPush(token, title, body, data = {}) {
  if (!fcmConfigured()) return { sent: false, reason: "fcm-not-configured" };
  if (!token) return { sent: false, reason: "no-token" };
  const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
  const access = await fcmAccessToken();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id || PROJECT}/messages:send`, {
    method: "POST",
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, notification: { title, body }, data: { url: "/", ...data }, webpush: { fcm_options: { link: APP_URL } } } })
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return { sent: false, reason: "fcm-http-" + res.status, detail: String((d.error && d.error.message) || "").slice(0, 160) };
  return { sent: true, id: d.name || null };
}
async function ownerPushToken(ownerId) {
  try {
    const t = await fsGet(`push_tokens/${encodeURIComponent(ownerId)}`);
    if (t && t.token) return t.token;
  } catch (e) {}
  try {
    const u = await fsGet(`users/${encodeURIComponent(ownerId)}`);
    if (u && u.fcmToken) return u.fcmToken;
  } catch (e) {}
  return null;
}
async function pushToOwner(ownerId, title, body, data) {
  try {
    const token = await ownerPushToken(ownerId);
    if (!token) return { sent: false, reason: "no-token" };
    return await sendFcmPush(token, title, body, data || {});
  } catch (e) { return { sent: false, reason: String(e.message || e).slice(0, 160) }; }
}

async function dailyHandler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = String(req.headers.authorization || "");
    const cronOk = safeEq(auth, "Bearer " + secret);
    let adminOk = false;
    if (!cronOk) { try { const { requireAdmin } = await import("./_admin.js"); adminOk = requireAdmin(req); } catch (e) {} }
    if (!cronOk && !adminOk) return send(res, 401, { ok: false, error: "Unauthorized cron request." });
  }
  const startedAt = new Date().toISOString();
  const today = istToday();
  // Idempotency: one completed run per IST day unless ?force=1 (manual test).
  const force = String((req.query && req.query.force) || "") === "1";
  const prevState = await readCronState();
  const istDateStr = today.toISOString().slice(0, 10);
  if (!force && prevState && prevState.lastIstDate === istDateStr && prevState.lastStatus === "ok") {
    return send(res, 200, { ok: true, dedupedRun: true, note: "Daily automation already completed for " + istDateStr + " IST. Use ?force=1 to re-run manually.", lastRunAt: prevState.lastRunAt, nextRunAt: nextCronRunISO() });
  }
  const weekday = istWeekday();
  const report = {
    ok: true, ranAt: startedAt, istDate: today.toISOString().slice(0, 10), weekday,
    documentsChecked: 0, deadlinesDue: 0, notificationsCreated: 0,
    emailsQueued: 0, emailsSent: 0, skippedNoEmail: 0, skippedSettings: 0, deduped: 0,
    weeklyInsights: 0, pushSent: 0, pushSkipped: 0, pushFailed: 0, retries: 0, errors: []
  };
  const logEntries = [];
  const log = (action, detail) => logEntries.push({
    id: "cron" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    ownerId: "system", agent: "Daily Cron", action, detail, createdAt: new Date().toISOString()
  });

  let docs = [];
  try {
    docs = await withRetry(() => fsList("documents", 100), "list documents"); report.retries++;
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
        const push = await pushToOwner(ownerId, `⏰ Deadline ${when}: ${d.label}`, `${d.label} ${d.dateLabel} — ${when}. Tap to review source lines.`, { tag: dedupKey });
        if (push.sent) { report.pushSent++; log("Push sent (FCM)", `${d.label} ${d.dateLabel}`); }
        else if (push.reason === "no-token" || push.reason === "fcm-not-configured") report.pushSkipped++;
        else { report.pushFailed++; report.errors.push("push: " + push.reason); }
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


  // --- KaizenQ B.Tech Student Hub Agents (attendance / exams / streak / backlog / placement / CGPA) ---
  try {
    const hubDocs = await fsList("btech_hub", 100);
    report.hubOwnersChecked = hubDocs.length;
    const dayMs = 86400000;
    const wkKey = (() => { const d = new Date(today); const off = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - off); return d.toISOString().slice(0, 10); })();
    const du = (ds) => { if (!ds) return null; const d = new Date(ds + "T00:00:00Z"); if (isNaN(d)) return null; return Math.round((d - today) / dayMs); };
    const att = (attended, total, target) => {
      const p = Math.min(100, Math.max(1, target || 75)) / 100;
      if (!total) return null;
      const pct = Math.round((attended / total) * 10000) / 100;
      if (pct >= p * 100) { let skip = Math.max(0, Math.floor(attended / p - total)); while (skip > 0 && attended / (total + skip) < p - 1e-9) skip--; return { pct, canSkip: skip, needMore: 0, safe: true }; }
      let need = Math.ceil((p * total - attended) / (1 - p)); while ((attended + need) / (total + need) < p - 1e-12) need++;
      return { pct, canSkip: 0, needMore: need, safe: false };
    };
    for (const hd of hubDocs) {
      const ownerId = hd.ownerId || hd.id;
      let st = null;
      try { st = JSON.parse(hd.data || "null"); } catch (e) { continue; }
      if (!st) continue;
      const ag = st.agents || {};
      const on = (k) => ag[k] !== false;
      const notes = [];
      if (on("attendance") && st.attendance && Array.isArray(st.attendance.rows)) {
        const target = st.attendance.target || 75;
        for (const r of st.attendance.rows) {
          if (!r.subject || !r.total) continue;
          const a = att(+r.attended || 0, +r.total || 0, target);
          if (!a) continue;
          if (!a.safe) notes.push({ type: "deadline", title: `📊 Attendance alert: ${r.subject} at ${a.pct}%`, body: Number.isFinite(a.needMore) ? `${r.subject} is below ${target}%. Attend the next ${a.needMore} class(es) to reach ${target}%.` : `${r.subject} is below ${target}%. ${target}% is no longer reachable this term — attend every remaining class to get as close as possible.`, dedupKey: `btech-att-below|${r.subject}|${a.pct}|${wkKey}`, agent: "Attendance Agent" });
          else if (a.canSkip <= 2) notes.push({ type: "deadline", title: `📊 Careful: ${r.subject} at ${a.pct}%`, body: `Only ${a.canSkip} more bunk(s) and ${r.subject} drops below ${target}%. Plan carefully!`, dedupKey: `btech-att-near|${r.subject}|${a.canSkip}|${wkKey}`, agent: "Attendance Agent" });
        }
      }
      if (on("examPrep") && Array.isArray(st.exams)) {
        for (const e of st.exams) {
          const d = du(e.date);
          if (d === null || d < 0) continue;
          if ([7, 3, 1, 0].includes(d)) notes.push({ type: "deadline", title: `⏰ ${e.subject} exam ${d === 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days"}`, body: d === 0 ? "Exam today — revise only key points, reach 30 min early." : `Open your revision plan in the KaizenQ Student Hub and revise today's topics for ${e.subject}.`, dedupKey: `btech-exam|${e.subject}|${e.date}|${d}`, agent: "Exam Prep Agent" });
          if (d === 7) notes.push({ type: "deadline", title: `🎫 Hall-ticket reminder: ${e.subject}`, body: `Your ${e.subject} exam is in 7 days. Download/print your hall ticket and check your exam centre now.`, dedupKey: `btech-hallticket|${e.subject}|${e.date}`, agent: "Exam Prep Agent" });
          if (d === 1) notes.push({ type: "deadline", title: `✅ Day-before checklist: ${e.subject}`, body: `Mock test done? Formula sheet ready? Hall ticket + ID packed? Sleep early — tomorrow is ${e.subject}.`, dedupKey: `btech-daybefore|${e.subject}|${e.date}`, agent: "Exam Prep Agent" });
        }
      }
      if (on("streak") && st.pomodoro && Array.isArray(st.pomodoro.log) && st.pomodoro.log.length) {
        const days = new Set(st.pomodoro.log.map((e) => e.date));
        let streak = 0; let cursor = new Date(today);
        const key = (d) => d.toISOString().slice(0, 10);
        if (!days.has(key(cursor))) cursor = new Date(cursor.getTime() - dayMs);
        while (days.has(key(cursor))) { streak++; cursor = new Date(cursor.getTime() - dayMs); }
        if (streak > 0 && !days.has(key(today))) notes.push({ type: "study", title: `🍅 Keep your ${streak}-day streak alive`, body: "One 25-minute Pomodoro today keeps your streak going. Open the Study Timer in the Hub.", dedupKey: `btech-streak|${key(today)}`, agent: "Study Streak Agent" });
      }
      if (on("backlog") && Array.isArray(st.backlogs) && st.backlogs.length) {
        const sd = du(st.suppDate);
        if (sd !== null && [14, 7, 3, 1, 0].includes(sd)) notes.push({ type: "deadline", title: `📚 Supplementary exam ${sd === 0 ? "today" : "in " + sd + " days"}`, body: `${st.backlogs.length} backlog subject(s) in your plan. Follow the priority order in the Hub.`, dedupKey: `btech-supp|${st.suppDate}|${sd}`, agent: "Backlog Agent" });
      }
      if (on("placement") && Array.isArray(st.opportunities)) {
        for (const o of st.opportunities) {
          const od = du(o.deadline);
          if (od !== null && [3, 1, 0].includes(od)) notes.push({ type: "deadline", title: `🚀 ${o.name} — deadline ${od === 0 ? "today" : od === 1 ? "tomorrow" : "in " + od + " days"}`, body: `Apply before the deadline: ${o.name}${o.platform ? " on " + o.platform : ""}.`, dedupKey: `btech-opp|${o.name}|${o.deadline}|${od}`, agent: "Placement Agent" });
        }
      }
      if (on("cgpa") && st.cgpa) {
        const GP = { O: 10, "A+": 9, A: 8, "B+": 7, B: 6, C: 5, P: 4, F: 0 };
        let pts = 0, cr = 0;
        for (const s of st.cgpa.subjects || []) { const c = parseFloat(s.credits) || 0; const g = isNaN(parseFloat(s.grade)) ? GP[String(s.grade || "").toUpperCase()] : parseFloat(s.grade); if (c > 0 && g !== undefined && !isNaN(g)) { pts += c * g; cr += c; } }
        for (const s of st.cgpa.semesters || []) { const c = parseFloat(s.credits) || 0; const g = parseFloat(s.sgpa); if (c > 0 && !isNaN(g)) { pts += c * g; cr += c; } }
        if (cr > 0) {
          const cg = Math.round((pts / cr) * 100) / 100;
          const target = parseFloat(st.cgpa.target) || 8.5;
          const need = Math.round(((target * (cr + 20) - pts) / 20) * 100) / 100;
          if (need > 9.5) notes.push({ type: "insight", title: `🎯 CGPA trajectory alert: ${cg} → target ${target}`, body: `Reaching ${target} next semester needs SGPA ${need} — very tough in one sem. Aim for 9.5+ now and extend the target over 2 semesters.`, dedupKey: `btech-cgpa-risk|${wkKey}|${cg}`, agent: "CGPA Goal Agent" });
          else if (need > 0 && cg < target) notes.push({ type: "insight", title: `🎯 CGPA on track: need SGPA ${need} next sem`, body: `Current CGPA ${cg}. Score SGPA ${need} next semester (20 credits) to reach ${target}.`, dedupKey: `btech-cgpa-track|${wkKey}|${cg}`, agent: "CGPA Goal Agent" });
        }
      }
      for (const n of notes) {
        try {
          const made = await createServerNotification(ownerId, { type: n.type, title: n.title, body: n.body, dedupKey: n.dedupKey });
          if (made.deduped) { report.deduped++; continue; }
          report.notificationsCreated++;
          log(`${n.agent}: notification created`, `${n.title} · owner ${String(ownerId).slice(0, 12)}…`);
          const hp = await pushToOwner(ownerId, n.title, n.body, { tag: n.dedupKey });
          if (hp.sent) report.pushSent++; else if (hp.reason === "no-token" || hp.reason === "fcm-not-configured") report.pushSkipped++; else report.pushFailed++;
        } catch (e) {
          report.errors.push("hub notification: " + String(e.message || e).slice(0, 160));
        }
      }
    }
  } catch (e) {
    report.errors.push("hub agents: " + String(e.message || e).slice(0, 160));
    log("Hub agents failed", String(e.message || e).slice(0, 160));
  }

  await crmCronAutomations(report, log);
  log("Daily automation run complete",
    `${report.documentsChecked} documents · ${report.deadlinesDue} due · ${report.notificationsCreated} notifications · ${report.emailsQueued} emails queued · ${report.emailsSent} sent · ${report.deduped} deduped`);
  const logRes = await appendLog(logEntries);
  report.agentLog = logRes;
  report.nextRunAt = nextCronRunISO();
  await writeCronState({
    lastRunAt: startedAt, finishedAt: new Date().toISOString(), lastIstDate: istDateStr,
    lastStatus: report.errors.length ? "ok-with-errors" : "ok",
    nextRunAt: report.nextRunAt, runCount: ((prevState && prevState.runCount) || 0) + 1,
    lastReport: { documentsChecked: report.documentsChecked, deadlinesDue: report.deadlinesDue, notificationsCreated: report.notificationsCreated, emailsQueued: report.emailsQueued, emailsSent: report.emailsSent, pushSent: report.pushSent, pushSkipped: report.pushSkipped, pushFailed: report.pushFailed, deduped: report.deduped, errors: report.errors.slice(0, 5) }
  });
  return send(res, 200, report);
}

// ---------- Route: server notifications ----------
async function notificationsHandler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await secRateLimit(req, res, "notifications", 60, 60000))) return;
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
    let isAdmin = false;
    try { const { requireAdmin } = await import("./_admin.js"); isAdmin = requireAdmin(req); } catch (e) {}
    const redact = (t) => String(t || "").replace(/[^@\s]+@[^@\s]+\.[^@\s]+/g, "[email]").replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]").slice(0, 160);
    const safe = isAdmin ? entries : entries.map((e) => ({ ...e, detail: redact(e.detail) }));
    return send(res, 200, { ok: true, entries: safe.slice(0, limit) });
  } catch (e) {
    return send(res, 200, { ok: true, entries: [], note: "Agent log unavailable right now." });
  }
}

// ---------- Route: community stats (moved from api/stats.js) ----------
async function statsHandler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  // Scale (2026-12-20): stats is read by every visitor — serve from CDN edge
  // (s-maxage 60 + SWR 300) and a 60s in-memory cache; the aggregate Blob
  // record is the source of truth instead of listing 2,000 records per call.
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  if (!dbReady()) return dbUnavailable(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  const { memGet, memSet } = await import("./_scale.js");
  const cachedStats = memGet("stats:response");
  if (cachedStats) return send(res, 200, cachedStats);
  try {
    const [aggregate, feedback, docCount, qaCount] = await Promise.all([
      readStats(),
      listJSON("campusrag/feedback/", 200),
      blobCount("campusrag/documents/", 1000).catch(() => 0),
      blobCount("campusrag/qa/", 1000).catch(() => 0)
    ]);
    const docs = Array(docCount), qas = [];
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
    const totalQuestions = Math.max(qaCount, aggregate.totalQuestions || 0);
    const answeredCount = Math.max(answered.length, aggregate.answeredCount || 0);
    const confidenceSum = answered.length
      ? answered.reduce((sum, q) => sum + (Number(q.confidence) || 0), 0)
      : (aggregate.confidenceSum || 0);
    const recentQuestions = (qas.length
      ? qas.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice(0, 20).map((q) => ({ question: q.question, confidence: q.confidence, createdAt: q.createdAt }))
      : (aggregate.recentQuestions || []));
    const payload = {
      ok: true,
      db: "Vercel Blob (private document store: campusrag-db)",
      totalDocuments, totalQuestions, answeredCount,
      avgConfidence: answeredCount ? Math.round(confidenceSum / answeredCount) : 0,
      recentQuestions, satisfaction,
      updatedAt: aggregate.updatedAt || null
    };
    memSet("stats:response", payload, 60000);
    return send(res, 200, payload);
  } catch (err) {
    return send(res, 500, { ok: false, fallback: true, error: "Could not read community stats." });
  }
}


// ---------- Route: automation health ----------
async function healthHandler(req, res) {
  const state = await readCronState();
  let outbox = { queued: 0, sent: 0, failed: 0, deadLetter: 0 };
  if (dbReady()) {
    try {
      const mails = await listJSON("campusrag/mail/", 500);
      const dayAgo = Date.now() - 86400000;
      mails.forEach((m) => {
        if (m.status === "sent") outbox.sent++;
        else if (m.status === "failed") outbox.failed++;
        else { outbox.queued++; if (new Date(m.createdAt).getTime() < dayAgo) outbox.deadLetter++; }
        if (m.sendError) outbox.deadLetter++;
      });
    } catch (e) {}
  }
  return send(res, 200, {
    ok: true,
    cron: state ? { lastRunAt: state.lastRunAt, lastStatus: state.lastStatus, nextRunAt: state.nextRunAt || nextCronRunISO(), runCount: state.runCount || 0, lastReport: state.lastReport || null } : { lastRunAt: null, lastStatus: "never-run", nextRunAt: nextCronRunISO(), runCount: 0 },
    email: { providerConfigured: Boolean(process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY), provider: process.env.RESEND_API_KEY ? "resend" : (process.env.SENDGRID_API_KEY ? "sendgrid" : null), outbox },
    push: { fcmConfigured: fcmConfigured(), note: fcmConfigured() ? "FCM server push ready (service account configured)." : "FCM server send needs FCM_SERVICE_ACCOUNT_JSON env (Firebase service account). Client push registration + in-app + browser notifications work now." },
    serverTime: new Date().toISOString()
  });
}

// ---------- Route: push test / send ----------
async function pushHandler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await secRateLimit(req, res, "push", 10, 60000))) return;
  const body = jsonBody(req, res, 8192);
  if (!body) return;
  const ownerId = cleanId(body.ownerId || "");
  const ownToken = String(body.token || "").slice(0, 500);
  // Sending to another user's device (ownerId lookup) is admin-only; a
  // caller-supplied own token is the self-test path.
  if (!ownToken && ownerId && ownerId !== "anon") {
    let isAdmin = false;
    try { const { requireAdmin } = await import("./_admin.js"); isAdmin = requireAdmin(req); } catch (e) {}
    if (!isAdmin) return send(res, 403, { ok: false, error: "Push to another account is not allowed." });
  }
  const token = ownToken || (ownerId ? await ownerPushToken(ownerId) : null);
  const title = String(body.title || "🔔 CampusRAG test notification").slice(0, 120);
  const text = String(body.body || "Push notifications are working. Deadline alerts will reach you here.").slice(0, 300);
  const result = await sendFcmPush(token, title, text, { tag: "push-test" });
  return send(res, 200, { ok: true, ...result, tokenPresent: Boolean(token), fcmConfigured: fcmConfigured() });
}

// ---------- Route: email outbox (founder/admin session required by caller gate) ----------
async function outboxHandler(req, res) {
  const { requireAdmin, requireAdminWrite } = await import("./_admin.js");
  if (req.method === "POST" ? !requireAdminWrite(req) : !requireAdmin(req)) return send(res, 401, { ok: false, error: "Admin login required." });
  if (!dbReady()) return dbUnavailable(res);
  if (req.method === "GET") {
    const mails = await listJSON("campusrag/mail/", 200);
    const dayAgo = Date.now() - 86400000;
    const items = mails.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50)
      .map((m) => ({ id: m.id, kind: m.kind, to: m.to, subject: m.subject, status: m.status, provider: m.provider, sendError: m.sendError || null, createdAt: m.createdAt, deadLetter: m.status !== "sent" && (Boolean(m.sendError) || new Date(m.createdAt).getTime() < dayAgo) }));
    return send(res, 200, { ok: true, providerConfigured: Boolean(process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY), items });
  }
  if (req.method === "POST") {
    const body = parseBody(req);
    const id = cleanId(body.id || "");
    const mails = await listJSON("campusrag/mail/", 500);
    const m = mails.find((x) => x.id === id);
    if (!m) return send(res, 404, { ok: false, error: "Outbox item not found (Firestore-queued mail retries automatically when a provider connects)." });
    if (!process.env.RESEND_API_KEY && !process.env.SENDGRID_API_KEY) return send(res, 200, { ok: true, status: "queued", note: "No email provider configured yet — item stays queued, not faked as sent." });
    const r = await queueOrSendEmail(m.kind || "reminder", m.to, m.subject || "CampusRAG update", { ...(m.params || {}), ownerId: m.ownerId || "", bodyText: (m.params && m.params.bodyText) || m.subject || "" });
    return send(res, 200, { ok: true, status: r.status, note: "Retry attempted via provider." });
  }
  res.setHeader("Allow", "GET, POST");
  return send(res, 405, { ok: false, error: "Method not allowed" });
}

// ---------- Route: brand-site contact form ----------
async function contactHandler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://sarabu-manoj-kumar-shaivika.vercel.app");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return send(res, 200, { ok: true });
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
  if (!(await secRateLimit(req, res, "contact", 5, 60000))) return;
  const body = jsonBody(req, res, 16384);
  if (!body) return;
  if (!botCheck(body)) return send(res, 400, { ok: false, error: "Please try again." });
  const name = cleanText(body.name, 120).trim();
  const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
  const message = cleanText(body.message, 2000, true).trim();
  const topic = cleanText(body.topic || "General", 80).trim();
  if (!name || !message || !validEmail(email)) return send(res, 400, { ok: false, error: "Name, a valid email and a message are required." });
  const record = { name, email, topic, message, source: "brand-site", createdAt: new Date().toISOString() };
  let stored = null;
  try { stored = await fsCreate("contact_messages", record); } catch (e) {}
  if (!stored && dbReady()) { const id = uid(); await putJSON(`campusrag/contact/${id}.json`, { ...record, id }); stored = id; }
  try { await crmCreateLead({ name, email, notes: message, type: "client", keyword: topic }, "website-form"); } catch (e) {}
  // Notify founder: in-app server notification + queued email (honest queue-or-send).
  const founderId = "founder-inbox";
  await createServerNotification(founderId, { type: "system", title: `✉️ New contact: ${name}`, body: `${topic} — ${message.slice(0, 160)}`, dedupKey: "contact|" + stored });
  const mail = await queueOrSendEmail("reminder", "sarabumanojkumar@gmail.com", `✉️ Brand site contact from ${name}`, { ownerId: founderId, label: "Contact form", date_label: topic, bodyText: `${name} <${email}> wrote: ${message}` });
  return send(res, 201, { ok: true, id: stored, emailStatus: mail.status, note: "Message received. Founder notified in-app; email " + mail.status + "." });
}

// ---------- Route: announcement (public read; admin write) ----------
async function announcementHandler(req, res) {
  if (req.method === "GET") {
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
    const { memGet, memSet } = await import("./_scale.js");
    const hit = memGet("announcement");
    if (hit) return send(res, 200, hit);
    const a = dbReady() ? await getJSON("campusrag/announcement.json") : null;
    const payload = { ok: true, announcement: a || { text: "", active: false } };
    memSet("announcement", payload, 30000);
    return send(res, 200, payload);
  }
  if (req.method === "POST") {
    const { requireAdminWrite } = await import("./_admin.js");
    if (!requireAdminWrite(req)) return send(res, 401, { ok: false, error: "Admin login required." });
    const body = jsonBody(req, res, 8192);
    if (!body) return;
    const ann = { text: cleanText(body.text, 300), active: Boolean(body.active), updatedAt: new Date().toISOString() };
    if (dbReady()) await putJSON("campusrag/announcement.json", ann);
    return send(res, 200, { ok: true, announcement: ann });
  }
  res.setHeader("Allow", "GET, POST");
  return send(res, 405, { ok: false, error: "Method not allowed" });
}

// ---------- Route: admin ops (session required) ----------
async function adminOpsHandler(req, res) {
  const { requireAdmin } = await import("./_admin.js");
  if (!requireAdmin(req)) return send(res, 401, { ok: false, error: "Admin login required." });
  const state = await readCronState();
  let users = [], notifCount = 0, agentRunsToday = 0, questionsToday = 0, hubOwners = 0;
  try { const u = await fsList("users", 200); users = u.map((x) => ({ id: x.id, name: x.name || "", email: x.email || "", lastSeenAt: x.lastSeenAt || null })); } catch (e) {}
  try { const n = await fsList("notifications", 500); notifCount = n.length; } catch (e) {}
  try {
    const todayStr = istToday().toISOString().slice(0, 10);
    const acts = await fsList("agent_activity", 300);
    agentRunsToday = acts.filter((a) => String(a.createdAt || "").slice(0, 10) === todayStr).length;
    const qs = await fsList("questions", 500);
    questionsToday = qs.filter((q) => String(q.createdAt || "").slice(0, 10) === todayStr).length;
  } catch (e) {}
  try { hubOwners = (await fsList("btech_hub", 200)).length; } catch (e) {}
  let feedback = [];
  try { const f = await fsList("feedback", 100); feedback = f.slice(-20).map((x) => ({ kind: x.kind, rating: x.rating, comment: x.comment || "", question: x.question || "", createdAt: x.createdAt || null })); } catch (e) {}
  let nps = [];
  try { const nn = await fsList("nps", 100); nps = nn.slice(-20).map((x) => ({ stars: x.stars, createdAt: x.createdAt || null })); } catch (e) {}
  let contacts = [];
  try { const c = await fsList("contact_messages", 100); contacts = c.slice(-20); } catch (e) {}
  return send(res, 200, { ok: true, users, userCount: users.length, notificationsTotal: notifCount, agentRunsToday, questionsToday, hubOwners, feedback, nps, contacts, cron: state, nextRunAt: nextCronRunISO() });
}


// ---------- Route: admin auth (login/logout/me) ----------
async function adminAuthHandler(req, res) {
  const { verifyCredentials, issueSession, sessionCookie, requireAdmin, loginAllowed, recordAttempt, clearAttempts, csrfFor, cookieToken } = await import("./_admin.js");
  const action = (req.query && req.query.action) || "me";
  const ip = String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "unknown").split(",")[0].trim();
  if (action === "me") { const ok = requireAdmin(req); return send(res, ok ? 200 : 401, { ok, admin: ok, csrf: ok ? csrfFor(cookieToken(req)) : undefined }); }
  if (action === "logout") { res.setHeader("Set-Cookie", sessionCookie("", true)); return send(res, 200, { ok: true, note: "Logged out." }); }
  if (action === "login") {
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "Method not allowed" }); }
    const gate = await loginAllowed(ip);
    if (!gate.allowed) return send(res, 429, { ok: false, error: "Too many login attempts. Try again in 15 minutes." });
    const body = jsonBody(req, res, 4096);
    if (!body) return;
    if (!verifyCredentials(cleanText(body.username, 60), String(body.password || "").slice(0, 200))) { await recordAttempt(ip, gate.attempts); return send(res, 401, { ok: false, error: "Invalid username or password." }); }
    await clearAttempts(ip);
    const token = issueSession();
    res.setHeader("Set-Cookie", sessionCookie(token, false));
    return send(res, 200, { ok: true, token, csrf: csrfFor(token), note: "Admin session active for 12 hours." });
  }
  return send(res, 400, { ok: false, error: "Unknown action." });
}

// ---------- Route: admin trigger cron ----------
async function adminCronHandler(req, res) {
  const { requireAdminWrite } = await import("./_admin.js");
  if (!requireAdminWrite(req)) return send(res, 401, { ok: false, error: "Admin login required." });
  req.query = { ...(req.query || {}), force: "1" };
  return dailyHandler(req, res);
}


// ---------- CRM (admin session required; Firestore crm_* collections) ----------
const CRM_STAGES = ["New Lead", "Contacted", "Demo Booked", "Demo Done", "Trial/Pilot", "Won", "Nurture/Lost"];
const CRM_STAGE_RULES = {
  "New Lead": "Exit: first reply sent (Touch 1 within 1 hour).",
  "Contacted": "Exit: demo time agreed, or no reply after Touch 3 → Nurture.",
  "Demo Booked": "Exit: demo completed, or no-show → rebook once then Nurture.",
  "Demo Done": "Exit: trial/pilot started or offer accepted.",
  "Trial/Pilot": "Exit: payment received (Won) or trial ended without payment (Nurture).",
  "Won": "Exit: onboarding complete; move to customer success.",
  "Nurture/Lost": "Weekly value message; re-activate on reply."
};
async function fsPatch(path, record) {
  const fields = Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fsValue(v)]));
  const mask = Object.keys(record).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const res = await fsFetch(`${path}?${mask}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error("Firestore patch HTTP " + res.status);
  return true;
}
async function fsDelete(path) {
  const res = await fsFetch(`${path}`, { method: "DELETE" });
  return res.ok;
}
function touchSchedule(fromISO) {
  const t = new Date(fromISO).getTime();
  return [
    { touch: 1, label: "Touch 1 — Instant welcome (within 1h)", dueAt: new Date(t + 3600000).toISOString() },
    { touch: 2, label: "Touch 2 — Value + demo invite (next day)", dueAt: new Date(t + 86400000).toISOString() },
    { touch: 3, label: "Touch 3 — Offer + close (day 3)", dueAt: new Date(t + 3 * 86400000).toISOString() },
    { touch: 4, label: "Weekly nurture", dueAt: new Date(t + 7 * 86400000).toISOString() }
  ];
}
async function crmCreateLead(input, source) {
  const now = new Date().toISOString();
  const lead = {
    name: cleanText(input.name, 120).trim(),
    phone: String(input.phone || "").replace(/[^\d+]/g, "").slice(0, 20),
    email: String(input.email || "").trim().toLowerCase().slice(0, 160),
    type: ["student", "college", "classrep", "client"].includes(input.type) ? input.type : "student",
    source: String(source || input.source || "manual").slice(0, 60),
    keyword: String(input.keyword || "").slice(0, 30),
    stage: "New Lead",
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 8) : [],
    notes: cleanText(input.notes || input.message, 1000, true),
    value: Math.max(0, Math.min(10000000, Number(input.value) || 0)),
    createdAt: now, updatedAt: now, lastActivityAt: now
  };
  if (!lead.name && !lead.phone && !lead.email) throw new Error("Lead needs a name, phone or email.");
  const id = await fsCreate("crm_leads", lead);
  const contactId = await fsCreate("crm_contacts", { leadId: id, name: lead.name, phone: lead.phone, email: lead.email, type: lead.type, source: lead.source, tags: lead.tags, createdAt: now });
  await fsCreate("crm_activities", { leadId: id, kind: "created", text: `Lead created from ${lead.source}${lead.keyword ? " (" + lead.keyword + ")" : ""}`, createdAt: now });
  const tasks = touchSchedule(now);
  for (const t of tasks) await fsCreate("crm_tasks", { leadId: id, ...t, status: "pending", createdAt: now });
  // Instant admin notification: in-app + push + email queue.
  await createServerNotification("founder-inbox", { type: "system", title: `🎯 New CRM lead: ${lead.name || lead.phone || lead.email}`, body: `${lead.type} · ${lead.source}. Touch 1 due within 1 hour.`, dedupKey: "crm-lead|" + id });
  const push = await pushToOwner("founder-inbox", `🎯 New lead: ${lead.name || "New lead"}`, "Touch 1 due within 1 hour. Open Admin → CRM.", { tag: "crm-lead-" + id });
  await queueOrSendEmail("reminder", "sarabumanojkumar@gmail.com", `🎯 New CRM lead: ${lead.name || lead.phone || lead.email}`, { ownerId: "founder-inbox", label: "New lead", date_label: lead.source, bodyText: `New ${lead.type} lead from ${lead.source}: ${lead.name} ${lead.phone} ${lead.email}. Touch 1 due within 1 hour.` });
  if (lead.email) await queueOrSendEmail("demo", lead.email, "🎯 Your free demo is booked", { ownerId: id, to_name: lead.name, topic: lead.keyword || lead.source, bodyText: "Thanks for booking a free CampusRAG demo. Our team will message you on WhatsApp within one working day." });
  return { id, contactId, tasks: tasks.length, pushSent: push.sent };
}
async function crmHandler(req, res) {
  const { requireAdmin, requireAdminWrite } = await import("./_admin.js");
  const action = (req.query && req.query.action) || "dashboard";
  // Public intake: website/demo forms create leads without admin session.
  if (action === "intake" && req.method === "POST") {
    res.setHeader("Access-Control-Allow-Origin", "https://campusrag-tutor-shaivika.vercel.app");
    if (!(await secRateLimit(req, res, "intake", 5, 60000))) return;
    const body = jsonBody(req, res, 16384);
    if (!body) return;
    if (!botCheck(body)) return send(res, 400, { ok: false, error: "Please try again." });
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").replace(/\D/g, "");
    if (!(await rateLimitKey(req, res, "intake-contact", email || phone, 5, 60000))) return;
    if (!cleanText(body.name, 120).trim() || (!validEmail(email) && phone.length < 10)) {
      return send(res, 400, { ok: false, error: "Please add your name and a valid WhatsApp number or email." });
    }
    try {
      const r = await crmCreateLead(body, body.source || "website-form");
      return send(res, 201, { ok: true, leadId: r.id, note: "Lead created. Our team will reply on WhatsApp within one working day." });
    } catch (e) { return send(res, 400, { ok: false, error: "Could not book right now. Please WhatsApp us instead." }); }
  }
  if (req.method === "POST" ? !requireAdminWrite(req) : !requireAdmin(req)) return send(res, 401, { ok: false, error: "Admin login required." });
  try {
    if (action === "dashboard") {
      const [leads, tasks, activities] = await Promise.all([fsList("crm_leads", 500), fsList("crm_tasks", 500), fsList("crm_activities", 300)]);
      const now = Date.now(); const today = istToday().toISOString().slice(0, 10);
      const weekAgo = now - 7 * 86400000;
      const byStage = {}; CRM_STAGES.forEach((st) => { byStage[st] = leads.filter((l) => l.stage === st).length; });
      const bySource = {}; leads.forEach((l) => { bySource[l.source || "manual"] = (bySource[l.source || "manual"] || 0) + 1; });
      const overdue = tasks.filter((t) => t.status === "pending" && new Date(t.dueAt).getTime() < now);
      const stale = leads.filter((l) => !["Won", "Nurture/Lost"].includes(l.stage) && now - new Date(l.lastActivityAt || l.createdAt).getTime() > 7 * 86400000);
      const won = leads.filter((l) => l.stage === "Won");
      return send(res, 200, { ok: true, stages: CRM_STAGES, stageRules: CRM_STAGE_RULES,
        totals: { leads: leads.length, leadsToday: leads.filter((l) => String(l.createdAt).slice(0, 10) === today).length, leadsWeek: leads.filter((l) => new Date(l.createdAt).getTime() >= weekAgo).length, demosBooked: byStage["Demo Booked"] + byStage["Demo Done"] + byStage["Trial/Pilot"] + byStage["Won"], won: won.length, wonValue: won.reduce((s, l) => s + (Number(l.value) || 0), 0), overdueTasks: overdue.length, staleLeads: stale.length },
        byStage, bySource, overdue: overdue.slice(0, 20), stale: stale.slice(0, 20), recentActivities: activities.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20) });
    }
    if (action === "leads") {
      const leads = await fsList("crm_leads", 500);
      return send(res, 200, { ok: true, stages: CRM_STAGES, stageRules: CRM_STAGE_RULES, leads: leads.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
    }
    if (action === "create-lead" && req.method === "POST") {
      const input = parseBody(req);
      // Validation errors are 400, not 500: mirror crmCreateLead's rule.
      if (!cleanText(input.name, 120).trim() && !String(input.phone || "").replace(/[^\d+]/g, "") && !String(input.email || "").trim()) {
        return send(res, 400, { ok: false, error: "Lead needs a name, phone or email." });
      }
      const r = await crmCreateLead(input, "manual");
      return send(res, 201, { ok: true, ...r });
    }
    if (action === "move-stage" && req.method === "POST") {
      const body = parseBody(req);
      const id = cleanId(body.id || ""); const stage = String(body.stage || "");
      if (!CRM_STAGES.includes(stage)) return send(res, 400, { ok: false, error: "Invalid stage." });
      const now = new Date().toISOString();
      await fsPatch(`crm_leads/${id}`, { stage, updatedAt: now, lastActivityAt: now });
      await fsCreate("crm_activities", { leadId: id, kind: "stage", text: `Moved to ${stage}`, createdAt: now });
      if (stage === "Demo Booked") await fsCreate("crm_tasks", { leadId: id, touch: 0, label: "Prepare demo (use their own document)", dueAt: new Date(Date.now() + 3600000).toISOString(), status: "pending", createdAt: now });
      if (stage === "Won") await fsCreate("crm_tasks", { leadId: id, touch: 0, label: "Onboarding: welcome + setup help", dueAt: new Date(Date.now() + 3600000).toISOString(), status: "pending", createdAt: now });
      return send(res, 200, { ok: true, stage });
    }
    if (action === "lead-detail") {
      const id = cleanId(req.query.id || "");
      const [lead, activities, tasks] = await Promise.all([fsGet(`crm_leads/${id}`), fsQueryEquals("crm_activities", "leadId", id, 100), fsQueryEquals("crm_tasks", "leadId", id, 50)]);
      let payments = [];
      try {
        const subs = await fsList("subscriptions", 200);
        payments = subs.filter((s) => (lead && lead.email && s.email === lead.email) || s.ownerId === id).map((s) => ({ plan: s.plan, status: s.status || "active", updatedAt: s.updatedAt || null }));
      } catch (e) {}
      let couponRedemptions = [];
      try {
        const C = await import("./_coupons.js");
        const all = await C.listRedemptions();
        couponRedemptions = all.filter((r) => r.leadId === id || (lead && lead.email && r.email && String(r.email).toLowerCase() === String(lead.email).toLowerCase()));
      } catch (e) {}
      return send(res, 200, { ok: true, lead: lead ? { id, ...lead } : null, activities: activities.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))), tasks, payments, couponRedemptions });
    }
    if (action === "add-activity" && req.method === "POST") {
      const body = parseBody(req); const id = cleanId(body.leadId || "");
      const now = new Date().toISOString();
      await fsCreate("crm_activities", { leadId: id, kind: String(body.kind || "note").slice(0, 30), text: String(body.text || "").slice(0, 1000), createdAt: now });
      await fsPatch(`crm_leads/${id}`, { lastActivityAt: now, updatedAt: now });
      return send(res, 201, { ok: true });
    }
    if (action === "complete-task" && req.method === "POST") {
      const body = parseBody(req); const id = cleanId(body.id || "");
      await fsPatch(`crm_tasks/${id}`, { status: "done", completedAt: new Date().toISOString() });
      if (body.leadId) {
        const now = new Date().toISOString();
        await fsCreate("crm_activities", { leadId: cleanId(body.leadId), kind: "task", text: "Follow-up completed: " + String(body.label || ""), createdAt: now });
        await fsPatch(`crm_leads/${cleanId(body.leadId)}`, { lastActivityAt: now, updatedAt: now });
      }
      return send(res, 200, { ok: true });
    }
    if (action === "tasks") {
      const tasks = await fsList("crm_tasks", 500);
      const now = Date.now();
      return send(res, 200, { ok: true, tasks: tasks.sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt))).map((t) => ({ ...t, overdue: t.status === "pending" && new Date(t.dueAt).getTime() < now })) });
    }
    if (action === "contacts") {
      const contacts = await fsList("crm_contacts", 500);
      return send(res, 200, { ok: true, contacts });
    }
    if (action === "import" && req.method === "POST") {
      const body = parseBody(req);
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 100) : [];
      let created = 0; const errors = [];
      for (const r of rows) { try { await crmCreateLead(r, r.source || "csv-import"); created++; } catch (e) { errors.push("row skipped"); } }
      return send(res, 200, { ok: true, created, errors: errors.slice(0, 5) });
    }
    if (action === "export") {
      const leads = await fsList("crm_leads", 500);
      const head = "name,phone,email,type,source,keyword,stage,value,createdAt";
      const csv = head + "\n" + leads.map((l) => [l.name, l.phone, l.email, l.type, l.source, l.keyword, l.stage, l.value || 0, l.createdAt].map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(",")).join("\n");
      return send(res, 200, { ok: true, csv });
    }
    if (action === "delete-lead" && req.method === "POST") {
      const body = parseBody(req); const id = cleanId(body.id || "");
      await fsDelete(`crm_leads/${id}`);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { ok: false, error: "Unknown CRM action." });
  } catch (e) {
    return send(res, 500, { ok: false, error: "CRM is unavailable right now. Please try again." });
  }
}

// CRM automations inside daily cron: follow-up due + stale nudges.
async function crmCronAutomations(report, log) {
  try {
    const [tasks, leads] = await Promise.all([fsList("crm_tasks", 500), fsList("crm_leads", 500)]);
    const now = Date.now(); const todayStr = istToday().toISOString().slice(0, 10);
    const leadById = new Map(leads.map((l) => [l.id, l]));
    for (const t of tasks) {
      if (t.status !== "pending") continue;
      const due = new Date(t.dueAt).getTime();
      if (due <= now && due > now - 86400000) {
        const lead = leadById.get(t.leadId);
        const made = await createServerNotification("founder-inbox", { type: "system", title: `📞 Follow-up due: ${lead ? lead.name || lead.phone : "lead"}`, body: t.label + (due < now - 3600000 ? " (OVERDUE)" : ""), dedupKey: `crm-followup|${t.id}|${todayStr}` });
        if (!made.deduped) { report.notificationsCreated++; log("CRM follow-up due", t.label); await pushToOwner("founder-inbox", "📞 Follow-up due", t.label, { tag: "crm-followup-" + t.id }); }
        else report.deduped++;
      }
    }
    for (const l of leads) {
      if (["Won", "Nurture/Lost"].includes(l.stage)) continue;
      if (now - new Date(l.lastActivityAt || l.createdAt).getTime() > 7 * 86400000) {
        const made = await createServerNotification("founder-inbox", { type: "system", title: `💤 Stale lead: ${l.name || l.phone || l.email}`, body: `No activity for 7+ days at stage ${l.stage}. Send the weekly nurture message.`, dedupKey: `crm-stale|${l.id}|${todayStr}` });
        if (!made.deduped) { report.notificationsCreated++; log("CRM stale lead nudge", l.name || l.id); }
        else report.deduped++;
      }
    }
  } catch (e) { report.errors.push("crm: " + String(e.message || e).slice(0, 140)); }
}

// ---------- Coupons, Discounts & Offers (/api/coupon) ----------
// Public: ?action=validate (POST), ?action=offers (GET).
// Admin (session): list, create, update, toggle, delete, lead-coupon, generate.
async function couponHandler(req, res) {
  const C = await import("./_coupons.js");
  const action = (req.query && req.query.action) || "offers";
  try {
    if (action === "offers" && req.method === "GET") {
      const offers = await C.publicOffers();
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
      return send(res, 200, { ok: true, offers });
    }
    if (action === "validate" && req.method === "POST") {
      if (!(await secRateLimit(req, res, "coupon", 20, 60000))) return;
      const body = jsonBody(req, res, 4096);
      if (!body) return;
      const planId = String(body.plan || "");
      if (!C.PAID_PLANS.includes(planId)) return send(res, 400, { ok: false, error: "Choose a paid plan first, then apply a code." });
      const result = await C.validateCoupon(body.code, {
        planId,
        cycle: body.cycle === "annual" ? "annual" : "monthly",
        ownerId: cleanId(body.ownerId || ""),
        email: String(body.email || "").trim().toLowerCase()
      });
      if (!result.ok) return send(res, 200, { ok: false, error: result.error });
      const { planAmount } = await import("./_plans.js");
      const setupFee = planId === "institution" ? 9999 : 0;
      return send(res, 200, {
        ok: true, code: result.code, summary: result.summary, campaign: result.campaign,
        base: result.base, discount: result.discount, setupFee,
        final: result.final + setupFee,
        note: setupFee ? "Discount applies to the subscription. One-time setup ₹9,999 (first purchase only) is added separately." : ""
      });
    }
    // Admin actions below require the founder session.
    const { requireAdmin, requireAdminWrite } = await import("./_admin.js");
    if (req.method === "POST" ? !requireAdminWrite(req) : !requireAdmin(req)) {
      return send(res, 401, { ok: false, error: "Admin login required." });
    }
    if (action === "list") {
      const coupons = await C.couponStats();
      const redemptions = await C.listRedemptions();
      return send(res, 200, {
        ok: true, coupons,
        totals: {
          activeCoupons: coupons.filter((c) => c.active !== false).length,
          liveOffers: coupons.filter((c) => c.isOffer && c.active !== false).length,
          redemptions: redemptions.length,
          revenue: redemptions.reduce((s, r) => s + (Number(r.amountPaid) || 0), 0),
          discountGiven: redemptions.reduce((s, r) => s + (Number(r.discount) || 0), 0)
        },
        recentRedemptions: redemptions.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 15)
      });
    }
    if (action === "generate") {
      return send(res, 200, { ok: true, code: C.generateCode(String((req.query && req.query.prefix) || "SAVE")) });
    }
    if (action === "create" && req.method === "POST") {
      const body = jsonBody(req, res, 8192);
      if (!body) return;
      if (!body.code) body.code = C.generateCode(body.campaign || "SAVE");
      const r = await C.saveCoupon(body);
      if (!r.ok) return send(res, 400, { ok: false, error: r.error });
      return send(res, 201, { ok: true, coupon: r.coupon, summary: C.discountSummary(r.coupon) });
    }
    if (action === "update" && req.method === "POST") {
      const body = jsonBody(req, res, 8192);
      if (!body) return;
      const r = await C.updateCoupon(body.code, body);
      if (!r.ok) return send(res, 400, { ok: false, error: r.error });
      return send(res, 200, { ok: true, coupon: r.coupon, summary: C.discountSummary(r.coupon) });
    }
    if (action === "toggle" && req.method === "POST") {
      const body = jsonBody(req, res, 4096);
      if (!body) return;
      const existing = await C.getCoupon(body.code);
      if (!existing) return send(res, 404, { ok: false, error: "Coupon not found." });
      const r = await C.updateCoupon(existing.code, { active: existing.active === false });
      return send(res, 200, { ok: true, coupon: r.coupon });
    }
    if (action === "delete" && req.method === "POST") {
      const body = jsonBody(req, res, 4096);
      if (!body) return;
      const r = await C.deleteCoupon(body.code);
      if (!r.ok) return send(res, 404, { ok: false, error: r.error });
      return send(res, 200, { ok: true });
    }
    if (action === "lead-coupon" && req.method === "POST") {
      const body = jsonBody(req, res, 8192);
      if (!body) return;
      const leadId = cleanId(body.leadId || "");
      const lead = leadId ? await fsGet(`crm_leads/${leadId}`) : null;
      if (!lead) return send(res, 404, { ok: false, error: "Lead not found." });
      const code = C.generateCode("DEMO10");
      const r = await C.saveCoupon({
        code,
        type: C.DISCOUNT_TYPES.includes(body.type) ? body.type : "percent",
        value: Number(body.value) > 0 ? Number(body.value) : 10,
        plans: Array.isArray(body.plans) ? body.plans : [],
        usageLimit: 1, perUserLimit: 1,
        endsAt: new Date(Date.now() + 30 * 86400000).toISOString(),
        campaign: "CRM personal — " + (lead.name || lead.email || leadId),
        leadId, leadEmail: lead.email || ""
      });
      if (!r.ok) return send(res, 400, { ok: false, error: r.error });
      await C.crmLogCouponCreated(leadId, code, C.discountSummary(r.coupon));
      const msg = `Hi ${lead.name || ""}! Mee kosam special offer 🎟️ CampusRAG Tutor lo code *${code}* use cheste ${C.discountSummary(r.coupon)} vastundi. Pricing page lo code apply chesi UPI tho 1 minute lo upgrade avvandi: https://campusrag-tutor-shaivika.vercel.app/pricing (30 days valid)`;
      const phone = String(lead.phone || "").replace(/\D/g, "").replace(/^(\d{10})$/, "91$1");
      return send(res, 201, {
        ok: true, coupon: r.coupon, summary: C.discountSummary(r.coupon),
        whatsappUrl: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : ""
      });
    }
    return send(res, 400, { ok: false, error: "Unknown coupon action." });
  } catch (e) {
    return send(res, 500, { ok: false, error: "Coupons are unavailable right now. Please try again." });
  }
}

// ---------- Dispatcher ----------
export default async function handler(req, res) {
  const route = (req.query && req.query.route) || "daily";
  if (route === "notifications") return notificationsHandler(req, res);
  if (route === "log") return agentLogHandler(req, res);
  if (route === "stats") return statsHandler(req, res);
  if (route === "health") return healthHandler(req, res);
  if (route === "push") return pushHandler(req, res);
  if (route === "outbox") return outboxHandler(req, res);
  if (route === "contact") return contactHandler(req, res);
  if (route === "announcement") return announcementHandler(req, res);
  if (route === "admin-ops") return adminOpsHandler(req, res);
  if (route === "admin-auth") return adminAuthHandler(req, res);
  if (route === "admin-cron") return adminCronHandler(req, res);
  if (route === "crm") return crmHandler(req, res);
  if (route === "coupon") return couponHandler(req, res);
  return dailyHandler(req, res);
}
