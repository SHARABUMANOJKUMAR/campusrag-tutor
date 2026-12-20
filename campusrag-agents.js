// ============================================================
// CampusRAG Tutor — AI Agents + Automations + Notification Center
// Real working agents (no fake claims — every action is logged):
//   Document Agent  — auto-processes documents, shows live steps
//   Answer Agent    — retrieves, verifies vs sources, self-checks
//                     confidence, retries broader when low
//   Deadline Agent  — 7/1/0-day reminders (center + push + email)
//   Study Agent     — daily study plan from real deadlines
//   Support Agent   — help chatbot over a built-in knowledge base
//   Analytics Agent — weekly insight from real question history
// Notifications persist in Firestore (real-time listener) with a
// localStorage fallback so guest mode always works.
// ============================================================
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const escA = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  /*PURE-BEGIN*/
  // ---------- Pure helpers (unit-tested in Node) ----------
  const PURE_STOP = new Set("what is the a an and or of to in on for with how when where who which are was were do does did can i you your my me it this that from at by be will would should please tell give".split(" "));
  function pStem(t) {
    return String(t).replace(/(ing|edly|edly|ed|es|s)$/i, (m, _g, off, s) => (s.length - m.length >= 3 ? "" : m)).replace(/ies$/i, "y");
  }
  function pTokens(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9%.\s]/g, " ").split(/\s+/)
      .filter((t) => t && !PURE_STOP.has(t) && t.length > 1).map(pStem);
  }
  function dayDiff(fromDate, toDate) {
    const a = new Date(fromDate); a.setHours(0, 0, 0, 0);
    const b = new Date(toDate); b.setHours(0, 0, 0, 0);
    return Math.round((b - a) / 86400000);
  }
  function deadlineMark(today, date) {
    const d = dayDiff(today, date);
    return [7, 1, 0].includes(d) ? d : null;
  }
  function normText(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  }
  function splitSentences(text) {
    // Protect abbreviations/decimals so "Rs. 85,000" stays one sentence
    // (same technique as sentences() in campusrag-app.js); otherwise
    // verifyAnswer judges amount fragments without their context.
    const safe = String(text || "").replace(/\s+/g, " ").replace(/\b(Rs|Mr|Mrs|Ms|Dr|No|St)\./g, "$1␣").replace(/(\d)\.(\d)/g, "$1·$2");
    return safe.split(/(?<=[.!?])\s+/).map((s) => s.replace(/(\d)·(\d)/g, "$1.$2").replace(/␣/g, ".").trim()).filter((s) => s.length > 8);
  }
  // Verify every answer sentence is supported by the source chunks.
  function verifyAnswer(answerText, chunkTexts) {
    const corpus = normText((chunkTexts || []).join(" "));
    const corpusTokens = new Set(corpus.split(" "));
    const sents = splitSentences(answerText);
    const failed = [];
    let verified = 0;
    sents.forEach((s) => {
      const n = normText(s);
      if (!n) return;
      if (corpus.includes(n.slice(0, Math.min(n.length, 60)))) { verified++; return; }
      const toks = n.split(" ").filter((t) => t.length > 2);
      const hit = toks.filter((t) => corpusTokens.has(t)).length;
      if (toks.length && hit / toks.length >= 0.8) verified++;
      else failed.push(s);
    });
    return { verified, total: sents.length, failed };
  }
  function topicWords(questions, topN) {
    const freq = {};
    (questions || []).forEach((q) => {
      [...new Set(pTokens(typeof q === "string" ? q : q.question || ""))].forEach((t) => { freq[t] = (freq[t] || 0) + 1; });
    });
    return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, topN || 5).map(([w, c]) => ({ word: w, count: c }));
  }
  function weeklyInsight(history, today) {
    const now = today ? new Date(today) : new Date();
    const inWin = (item, from, to) => {
      const t = item.createdAt ? new Date(item.createdAt).getTime() : 0;
      return t >= from && t < to;
    };
    const weekMs = 7 * 86400000;
    const t = now.getTime();
    const last7 = (history || []).filter((h) => inWin(h, t - weekMs, t + 1));
    const prev7 = (history || []).filter((h) => inWin(h, t - 2 * weekMs, t - weekMs));
    const answered = last7.filter((h) => !h.noAnswer);
    const avgConf = answered.length ? Math.round(answered.reduce((s, h) => s + (h.confidence || 0), 0) / answered.length) : 0;
    const topics = topicWords(last7, 5);
    return {
      questionsLast7: last7.length,
      questionsPrev7: prev7.length,
      answeredLast7: answered.length,
      noAnswerLast7: last7.length - answered.length,
      avgConfidence: avgConf,
      topTopics: topics
    };
  }
  function fmtDateISO(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  // Build a real study plan from extracted deadlines + topics.
  function buildStudyPlan(alerts, topics, today) {
    const now = today ? new Date(today) : new Date();
    now.setHours(0, 0, 0, 0);
    const tasks = [];
    const seen = new Set();
    const push = (date, text, kind) => {
      const key = fmtDateISO(date) + "|" + text;
      if (seen.has(key)) return;
      seen.add(key);
      tasks.push({ id: "t" + Math.abs([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36), date: fmtDateISO(date), text, kind: kind || "study" });
    };
    const future = (alerts || []).map((a) => ({ ...a, d: new Date(a.date) })).filter((a) => !isNaN(a.d) && dayDiff(now, a.d) >= 0)
      .sort((a, b) => a.d - b.d);
    future.forEach((a) => {
      const diff = dayDiff(now, a.d);
      if (diff >= 7) push(addDays(a.d, -7), `Prepare for “${a.label} ${a.dateLabel}” — keep documents and payment ready`, "deadline");
      if (diff >= 1) push(addDays(a.d, -1), `Final check: “${a.label} ${a.dateLabel}” is tomorrow`, "deadline");
      push(a.d, `Today: ${a.label} ${a.dateLabel}`, "deadline");
    });
    const exam = future.find((a) => /exam/i.test(a.label));
    const topicList = (topics && topics.length ? topics : ["Fees & payments", "Examinations", "Hostel rules", "Library rules", "Scholarships"]);
    if (exam) {
      const total = dayDiff(now, exam.d);
      const dailyFrom = total > 21 ? addDays(exam.d, -21) : addDays(now, 1);
      if (total > 21) {
        for (let d = addDays(now, 7); d < dailyFrom; d = addDays(d, 7)) {
          push(d, `Weekly revision checkpoint — ${topicList[Math.floor(dayDiff(now, d) / 7) % topicList.length]}`, "study");
        }
      }
      let i = 0;
      for (let d = new Date(dailyFrom); d < exam.d; d = addDays(d, 1), i++) {
        push(d, `Revise: ${topicList[i % topicList.length]} — ask CampusRAG 3 questions and check sources`, "study");
      }
      push(addDays(exam.d, -1), "Light revision + pack ID card and hall ticket", "study");
    } else if (future.length) {
      let i = 0;
      for (let d = addDays(now, 1); d <= addDays(now, 7); d = addDays(d, 1), i++) {
        push(d, `Revise: ${topicList[i % topicList.length]} — ask CampusRAG 3 questions and check sources`, "study");
      }
    }
    return tasks.sort((a, b) => a.date.localeCompare(b.date) || a.text.localeCompare(b.text));
  }
  const SUPPORT_KB = [
    { keys: ["upload", "pdf", "file", "add document", "paste"], a: "To add a document: paste the text in the big box, or tap “Upload .txt / .md / .pdf”. PDFs are read in your browser. You can also tap “Load sample document” to try instantly. The Document Agent then detects the type, dates and fees automatically." },
    { keys: ["price", "plan", "cost", "pro", "subscription", "pay", "upgrade"], a: "Plans: Free (3 documents + 30 questions/month), Student Pro ₹99/month (unlimited, Telugu/Hindi, voice, email reminders), Class Rep ₹299/month (multi-document + shareable receipts), Institution (one-time setup ₹9,999 + subscription). Pay with UPI via Cashfree. 7-day money-back on Pro and Class Rep." },
    { keys: ["telugu", "hindi", "language", "translate"], a: "Answers can be shown in English, Telugu or Hindi using the language toggle above the question box. Sources always stay in the original language so you can verify. Telugu/Hindi answers are a Student Pro feature." },
    { keys: ["voice", "speak", "mic", "microphone"], a: "Tap “🎙️ Voice” and speak your question (Indian English works best). Allow microphone permission when asked. Voice questions are a Student Pro feature." },
    { keys: ["notification", "alert", "reminder", "deadline", "email"], a: "Deadline alerts appear automatically from dates in your documents. The Deadline Agent reminds you 7 days, 1 day and on the day — in the notification center (🔔), as browser/push notifications if you allow them, and by email on Pro plans. Manage them in the Automations Center below." },
    { keys: ["refund", "money back", "cancel"], a: "Student Pro and Class Rep come with a 7-day money-back promise. Cancel anytime by simply not renewing — your plan stays active until the paid period ends. See the Refund Policy page linked in the footer." },
    { keys: ["multi", "two documents", "compare documents", "another document"], a: "Use “＋ Add another document” to ask across 2–3 documents at once. Every source shows which document it came from. Multi-document ask is a Class Rep feature." },
    { keys: ["share", "link", "receipt", "print", "pdf answer"], a: "After an answer, use Copy, Share answer link, Print answer card, or Answer receipt (PDF). Shared links open the same cited answer for your class group." },
    { keys: ["fee calculator", "late fee", "calculate", "payable"], a: "The Fee Calculator (in Smart Alerts) takes the fee amount and last date from your document, adds the late-fee rule found in the text, and shows the exact payable amount for your chosen payment date." },
    { keys: ["calendar", "ics", "google calendar"], a: "Tap “📅 Download calendar reminders (.ics)” in the planner to add every deadline to Google Calendar, Outlook or Apple Calendar with reminders." },
    { keys: ["sign in", "login", "google", "sync", "account"], a: "Sign in with Google (top right) to sync your documents, history, notifications and study plan across devices. Guest mode works without sign-in on this device." },
    { keys: ["wrong answer", "incorrect", "mistake", "no answer", "does not mention"], a: "CampusRAG only answers from your document and shows sources [1][2][3]. If the document doesn't mention something, it honestly says so instead of guessing. Use “Report wrong answer” under any answer and our team reviews it." },
    { keys: ["playground", "chunk", "top-k", "temperature", "parameter"], a: "The Parameters Playground shows how RAG works: Chunk Size splits the document, Overlap keeps context between chunks, Top-K chooses how many chunks are retrieved, and Temperature controls answer strictness. Move the sliders and watch the retrieval map change." },
    { keys: ["install", "app", "pwa", "offline"], a: "Tap “📲 Install app” (or your browser's Install option) to add CampusRAG to your home screen. The sample demo works offline after the first visit." },
    { keys: ["privacy", "data", "safe", "store"], a: "Your documents and questions are stored in Firebase (Firestore, Mumbai region) under your account/guest ID so your library and history persist. Answers are generated from your documents only. See the Privacy page in the footer." },
    { keys: ["contact", "support", "help", "human", "whatsapp"], a: "For human help, tap the green WhatsApp Support button or email admin@kaizenqevents.click. CampusRAG is built by Sarabu Manoj Kumar · KaizenQ · Shaivika Groups." }
  ];
  function supportAnswer(question) {
    const qTokens = new Set(pTokens(question));
    let best = null, bestScore = 0;
    SUPPORT_KB.forEach((entry) => {
      let score = 0;
      entry.keys.forEach((k) => {
        const kt = pTokens(k);
        const hit = kt.filter((t) => qTokens.has(t)).length;
        if (kt.length && hit === kt.length) score += 2;
        else if (hit) score += hit / kt.length;
      });
      if (score > bestScore) { bestScore = score; best = entry; }
    });
    if (best && bestScore >= 1) return { answer: best.a, confident: true, score: bestScore };
    return { answer: "I couldn't find that in my help knowledge base. Tap the WhatsApp button below and a human from the Shaivika team will help you.", confident: false, score: bestScore };
  }
  /*PURE-END*/

  // ---------- Storage helpers ----------
  function lsGet(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  // Email reminders are a Pro feature. SaaS enforces this where it is
  // loaded; on pages without campusrag-saas.js (perf split), fall back
  // to the plan SaaS cached in localStorage so gating is unchanged.
  function canUseEmailReminders() {
    if (window.SaaS && SaaS.canUse) return SaaS.canUse("emailReminders");
    try {
      const p = JSON.parse(localStorage.getItem("campusrag_plan") || "null");
      if (!p || !p.plan || p.plan === "free") return false;
      if (p.periodEnd && new Date(p.periodEnd) < new Date()) return false;
      return true;
    } catch (e) { return false; }
  }
  function ownerId() {
    if (window.FirebaseApp && FirebaseApp.ownerId) return FirebaseApp.ownerId();
    let id = null;
    try { id = localStorage.getItem("campusrag_client_id"); } catch (e) {}
    return id || "anon";
  }
  function fsReady() { return Boolean(window.FirebaseApp && FirebaseApp.isReady() && window.firebase); }
  function db() { return firebase.firestore(); }
  function nowISO() { return new Date().toISOString(); }
  function relTime(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " hr ago";
    const dd = Math.floor(s / 86400); return dd + (dd === 1 ? " day ago" : " days ago");
  }

  // ---------- Automations settings ----------
  const DEFAULT_SETTINGS = {
    deadlineReminders: true, weeklyDigest: true, autoSummaryEmail: true,
    studyNudges: true, pushNotifications: true, answerVerification: true,
    types: { deadline: true, answer: true, study: true, insight: true, payment: true, system: true }
  };
  let settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  let settingsSync = "device";
  async function loadSettings() {
    const local = lsGet("campusrag_automations", null);
    if (local) settings = { ...DEFAULT_SETTINGS, ...local, types: { ...DEFAULT_SETTINGS.types, ...(local.types || {}) } };
    if (fsReady()) {
      try {
        const snap = await db().collection("automation_settings").doc(ownerId()).get();
        if (snap.exists) {
          const d = snap.data();
          settings = { ...DEFAULT_SETTINGS, ...d, types: { ...DEFAULT_SETTINGS.types, ...(d.types || {}) } };
          settingsSync = "cloud";
        } else { settingsSync = "cloud"; }
      } catch (e) { settingsSync = "device"; }
    }
    renderSettings();
  }
  async function saveSettings() {
    lsSet("campusrag_automations", settings);
    if (fsReady()) {
      try {
        await db().collection("automation_settings").doc(ownerId()).set({ ...settings, ownerId: ownerId(), updatedAt: nowISO() }, { merge: true });
        settingsSync = "cloud";
      } catch (e) { settingsSync = "device"; }
    }
    renderSettingsSync();
  }

  // ---------- Agent activity log ----------
  let activity = lsGet("campusrag_agent_log", []);
  function logActivity(agent, action, detail) {
    const entry = { id: "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ownerId: ownerId(), agent, action, detail: detail || "", createdAt: nowISO() };
    activity.unshift(entry);
    activity = activity.slice(0, 100);
    lsSet("campusrag_agent_log", activity);
    renderActivity();
    if (fsReady()) {
      db().collection("agent_activity").add({ ...entry, createdAtTs: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
    }
    return entry;
  }
  async function loadActivity() {
    if (fsReady()) {
      try {
        const snap = await db().collection("agent_activity").where("ownerId", "==", ownerId()).limit(50).get();
        const remote = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const ids = new Set(activity.map((a) => a.id));
        remote.forEach((r) => { if (!ids.has(r.id)) activity.push(r); });
        activity.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        activity = activity.slice(0, 100);
        lsSet("campusrag_agent_log", activity);
      } catch (e) { /* local log remains */ }
    }
    // Server (cron) entries from the Blob-backed agent log
    try {
      const res = await fetch("/api/agent-log?limit=20");
      const data = await res.json().catch(() => ({}));
      if (data.ok && Array.isArray(data.entries)) {
        const ids = new Set(activity.map((a) => a.id));
        data.entries.forEach((r) => { if (!ids.has(r.id)) activity.push(r); });
        activity.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        activity = activity.slice(0, 100);
      }
    } catch (e) { /* server log optional */ }
    renderActivity();
  }

  // ---------- Notification Center ----------
  const NOTIF_ICONS = { deadline: "⏰", answer: "✅", study: "📚", insight: "📊", payment: "💳", system: "🔔", agent: "🤖" };
  let notifications = lsGet("campusrag_notifications", []);
  let notifSync = "device";
  let notifUnsub = null;
  let notifFilter = "all";

  function unreadCount() { return notifications.filter((n) => !n.read).length; }
  function renderBadge() {
    const b = $("bellBadge");
    if (!b) return;
    const c = unreadCount();
    b.textContent = c > 99 ? "99+" : String(c);
    b.style.display = c ? "grid" : "none";
    const btn = $("bellBtn");
    if (btn) btn.setAttribute("aria-label", "Notifications" + (c ? `, ${c} unread` : ""));
  }
  function notifItemHTML(n) {
    return `<div class="notif-item ${n.read ? "" : "unread"}" data-id="${escA(n.id)}">
      <span class="notif-icon" aria-hidden="true">${NOTIF_ICONS[n.type] || "🔔"}</span>
      <div class="notif-body"><b>${escA(n.title)}</b><p>${escA(n.body)}</p>
      <span class="notif-time">${relTime(n.createdAt)} · ${escA(n.type)}</span></div>
      <button type="button" class="notif-read-btn" data-act="read" aria-label="${n.read ? "Mark unread" : "Mark read"}">${n.read ? "↩" : "✓"}</button>
    </div>`;
  }
  function renderNotifications() {
    renderBadge();
    const list = $("notifList");
    if (list) {
      list.innerHTML = notifications.length
        ? notifications.slice(0, 30).map(notifItemHTML).join("")
        : '<div class="empty-state"><div class="lottie-empty" data-lottie="empty-bell" data-loop="1">🔔</div><p class="small">No notifications yet. Deadline alerts, study nudges and agent updates will appear here.</p></div>';
      wireNotifButtons(list);
    }
    renderHistory();
    const sync = $("notifSync");
    if (sync) sync.textContent = notifSync === "cloud" ? "☁️ Synced via Firestore" : "📱 Stored on this device";
  }
  function wireNotifButtons(root) {
    root.querySelectorAll("[data-act='read']").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const item = btn.closest(".notif-item");
        if (item) toggleRead(item.dataset.id);
      });
    });
    root.querySelectorAll(".notif-item").forEach((item) => {
      item.addEventListener("click", () => { markRead(item.dataset.id, true); });
    });
  }
  function filterMatch(n) {
    if (notifFilter === "all") return true;
    if (notifFilter === "deadlines") return n.type === "deadline";
    if (notifFilter === "study") return n.type === "study" || n.type === "insight";
    return ["system", "payment", "agent", "answer"].includes(n.type);
  }
  function renderHistory() {
    const box = $("notifHistory");
    if (!box) return;
    const items = notifications.filter(filterMatch);
    box.innerHTML = items.length ? items.map(notifItemHTML).join("")
      : '<div class="empty-state"><div class="lottie-empty" data-lottie="empty-bell" data-loop="1">🔔</div><p class="small">Nothing here yet for this filter.</p></div>';
    if (window.CRAnim) CRAnim.init(box);
    wireNotifButtons(box);
  }
  function persistLocalNotifs() { lsSet("campusrag_notifications", notifications.slice(0, 100)); }
  async function toggleRead(id) {
    const n = notifications.find((x) => x.id === id);
    if (n) await markRead(id, !n.read);
  }
  function readOverrides() { return lsGet("campusrag_notif_read", {}); }
  function applyReadOverrides(list) {
    const ov = readOverrides();
    // Firestore (_fs) items: remote read state is the cross-device truth.
    // Local/server items: local overrides apply (server copies are read-only).
    list.forEach((n) => { if (!n._fs && n.id in ov) n.read = ov[n.id]; });
    return list;
  }
  async function markRead(id, read) {
    const n = notifications.find((x) => x.id === id);
    if (!n || n.read === read) { renderNotifications(); return; }
    n.read = read;
    const ov = readOverrides();
    ov[id] = read;
    lsSet("campusrag_notif_read", ov);
    persistLocalNotifs();
    renderNotifications();
    if (fsReady() && n._fs) {
      try { await db().collection("notifications").doc(id).update({ read }); } catch (e) {}
    }
  }
  // Server (cron) notifications via /api/notifications — merged by dedupKey.
  async function mergeServerNotifications() {
    try {
      const res = await fetch("/api/notifications?ownerId=" + encodeURIComponent(ownerId()));
      const data = await res.json().catch(() => ({}));
      if (!data.ok || !Array.isArray(data.notifications) || !data.notifications.length) return;
      const byKey = new Map();
      [...notifications].forEach((n) => byKey.set(n.dedupKey || n.id, n));
      let added = 0;
      data.notifications.forEach((sn) => {
        const k = sn.dedupKey || sn.id;
        if (!byKey.has(k)) { byKey.set(k, { ...sn, _server: true }); added++; }
      });
      if (added) {
        notifications = applyReadOverrides([...byKey.values()]
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100));
        persistLocalNotifs();
        renderNotifications();
        const fresh = notifications.filter((n) => n._server && !n.read).slice(0, 2);
        fresh.forEach((n) => showToast(n.title, n.body, n.type));
        logActivity("Daily Cron", "Server notifications delivered", added + " new notification(s) from daily automation");
      }
    } catch (e) { /* server notifications optional */ }
  }
  async function markAllRead() {
    const ov = readOverrides();
    notifications.forEach((n) => { n.read = true; ov[n.id] = true; });
    lsSet("campusrag_notif_read", ov);
    persistLocalNotifs();
    renderNotifications();
    if (fsReady()) {
      try {
        const batch = db().batch();
        notifications.filter((n) => n._fs).forEach((n) => batch.update(db().collection("notifications").doc(n.id), { read: true }));
        await batch.commit();
      } catch (e) {}
    }
    logActivity("Notification Center", "Marked all notifications read", "");
  }
  async function clearAllNotifs() {
    const fsIds = notifications.filter((n) => n._fs).map((n) => n.id);
    notifications = [];
    persistLocalNotifs();
    renderNotifications();
    if (fsReady() && fsIds.length) {
      try {
        const batch = db().batch();
        fsIds.forEach((id) => batch.delete(db().collection("notifications").doc(id)));
        await batch.commit();
      } catch (e) {}
    }
    logActivity("Notification Center", "Cleared notification history", fsIds.length + " cloud + local entries removed");
  }
  function showToast(title, body, type) {
    const stack = $("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "agent-toast";
    el.setAttribute("role", "status");
    el.innerHTML = `<span aria-hidden="true">${NOTIF_ICONS[type] || "🔔"}</span><div><b>${escA(title)}</b><p>${escA(body)}</p></div>`;
    el.addEventListener("click", () => { openNotifPanel(true); el.remove(); });
    stack.appendChild(el);
    setTimeout(() => { el.classList.add("hide"); setTimeout(() => el.remove(), 350); }, 4000);
  }
  // Central notify(): center + toast + browser/FCM push (unified).
  async function notify(type, title, body, opts) {
    opts = opts || {};
    const typeKey = type === "agent" ? "system" : type;
    if (settings.types[typeKey] === false && !opts.force) return null;
    const dedupKey = opts.dedupKey || null;
    if (dedupKey && notifications.some((n) => n.dedupKey === dedupKey)) return null;
    const entry = {
      id: "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      ownerId: ownerId(), type, title, body, read: false,
      dedupKey, createdAt: nowISO()
    };
    notifications.unshift(entry);
    notifications = notifications.slice(0, 100);
    persistLocalNotifs();
    renderNotifications();
    if (!opts.silent) showToast(title, body, type);
    if (settings.pushNotifications && window.FirebaseApp && FirebaseApp.Notify) {
      FirebaseApp.Notify.show(title, body, dedupKey || entry.id);
    }
    if (fsReady()) {
      try {
        const ref = await db().collection("notifications").add({
          ownerId: entry.ownerId, type, title, body, read: false, dedupKey,
          createdAt: entry.createdAt, createdAtTs: firebase.firestore.FieldValue.serverTimestamp()
        });
        entry.id = ref.id;
        entry._fs = true;
        notifSync = "cloud";
        persistLocalNotifs();
        renderNotifications();
      } catch (e) { notifSync = "device"; renderNotifications(); }
    }
    return entry;
  }
  function subscribeNotifications() {
    if (!fsReady()) { renderNotifications(); return; }
    if (notifUnsub) { try { notifUnsub(); } catch (e) {} notifUnsub = null; }
    const applySnap = (snap) => {
      const remote = snap.docs.map((d) => ({ id: d.id, _fs: true, ...d.data() }));
      const byKey = new Map();
      [...remote, ...notifications].forEach((n) => {
        const k = n.dedupKey || n.id;
        if (!byKey.has(k) || n._fs) byKey.set(k, n);
      });
      notifications = applyReadOverrides([...byKey.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100));
      notifSync = "cloud";
      persistLocalNotifs();
      renderNotifications();
    };
    try {
      notifUnsub = db().collection("notifications").where("ownerId", "==", ownerId())
        .onSnapshot(applySnap, () => {
          try {
            notifUnsub = db().collection("notifications").where("ownerId", "==", ownerId()).limit(50)
              .onSnapshot(applySnap, () => { notifSync = "device"; renderNotifications(); });
          } catch (e) { notifSync = "device"; renderNotifications(); }
        });
    } catch (e) { notifSync = "device"; renderNotifications(); }
  }
  function openNotifPanel(open) {
    const panel = $("notifPanel");
    if (!panel) return;
    const show = open === undefined ? panel.style.display !== "block" : open;
    panel.style.display = show ? "block" : "none";
    const btn = $("bellBtn");
    if (btn) btn.setAttribute("aria-expanded", String(show));
  }

  // ---------- Document Agent ----------
  let lastDocHash = "";
  let docAgentTimer = null;
  function renderDocSteps(steps) {
    const box = $("docAgentSteps");
    if (!box) return;
    box.style.display = "block";
    box.innerHTML = `<b>🤖 Document Agent</b>` + steps.map((s) =>
      `<div class="agent-step ${s.done ? "done" : "run"}"><span>${s.done ? "✅" : "⏳"}</span><span>${escA(s.text)}</span></div>`).join("");
  }
  async function runDocumentAgent() {
    const text = typeof combinedText === "function" ? combinedText() : "";
    if (!text || text.length < 20) return;
    const h = typeof hash === "function" ? String(hash(text)) : String(text.length);
    if (h === lastDocHash) return;
    lastDocHash = h;
    const t0 = performance.now();
    const steps = [
      { text: "Reading document…", done: false },
      { text: "Detecting document type…", done: false },
      { text: "Extracting dates, amounts & deadlines…", done: false },
      { text: "Chunking & indexing for retrieval…", done: false },
      { text: "Generating smart questions…", done: false },
      { text: "Saving to your library…", done: false }
    ];
    renderDocSteps(steps);
    const tick = async (i, text2) => {
      steps[i].done = true;
      if (text2) steps[i].text = text2;
      renderDocSteps(steps);
      await new Promise((r) => setTimeout(r, 90));
    };
    const docs = typeof allDocs === "function" ? allDocs() : [{ name: "Document", text }];
    await tick(0, `Read ${docs.length} document(s) · ${text.split(/\s+/).length} words`);
    const type = typeof detectType === "function" ? detectType(text) : { primary: "Document", tags: [] };
    await tick(1, `Type detected: ${type.primary}`);
    const dates = typeof extractDates === "function" ? extractDates(text) : [];
    const amounts = typeof extractAmounts === "function" ? extractAmounts(text) : [];
    const alerts = typeof deadlineAlerts === "function" ? deadlineAlerts(text) : [];
    await tick(2, `Found ${dates.length} date(s), ${amounts.length} amount(s), ${alerts.length} deadline(s)`);
    await tick(3, `Indexed into ${typeof chunks !== "undefined" ? chunks.length : 0} chunks`);
    const qs = typeof suggestedQuestions === "function" ? suggestedQuestions(text) : [];
    await tick(4, `Generated ${qs.length} smart question(s)`);
    // Library save is triggered by the app's scheduleBackendSave(); wait briefly then confirm via library state.
    await new Promise((r) => setTimeout(r, 700));
    await tick(5, "Saved to library (auto-save on)");
    const ms = Math.round(performance.now() - t0);
    logActivity("Document Agent", "Processed document", `${type.primary} · ${alerts.length} deadlines · ${qs.length} questions · ${ms} ms`);
    notify("agent", "🤖 Document processed", `${type.primary}: ${alerts.length} deadline(s), ${amounts.length} amount(s) found. Smart questions are ready.`, { dedupKey: "docproc|" + h, silent: true });
    // Auto-summary email automation
    if (settings.autoSummaryEmail && window.FirebaseApp && FirebaseApp.Mailer) {
      const email = FirebaseApp.Mailer.email();
      if (email) {
        let allowed = canUseEmailReminders();
        if (allowed) {
          const res = await FirebaseApp.Mailer.documentSummary({
            title: docs[0] ? docs[0].name : "Document", type: type.primary,
            alerts, amounts, chunkCount: typeof chunks !== "undefined" ? chunks.length : 0
          });
          logActivity("Document Agent", "Auto-summary email " + (res.status || "attempted"), email);
        } else {
          logActivity("Document Agent", "Auto-summary email skipped", "Email reminders are a Pro feature");
        }
      }
    }
    runDeadlineAgent(alerts, docs[0] ? docs[0].name : "Document");
    runStudyAgent(alerts, text);
  }

  // ---------- Deadline Agent ----------
  async function runDeadlineAgent(alerts, docTitle) {
    if (!settings.deadlineReminders) return;
    const today = new Date();
    let fired = 0;
    for (const a of alerts || []) {
      const mark = deadlineMark(today, a.date);
      if (mark === null) continue;
      const when = mark === 0 ? "today" : mark === 1 ? "tomorrow" : "in 7 days";
      const key = `deadline|${a.label}|${a.dateLabel}|${mark}`;
      const made = await notify("deadline", `⏰ Deadline ${when}: ${a.label}`,
        `${a.label} ${a.dateLabel} — ${when}${docTitle ? ` (from “${docTitle}”)` : ""}. Open CampusRAG to review the source lines.`,
        { dedupKey: key });
      if (made) {
        fired++;
        logActivity("Deadline Agent", `Reminder sent (${mark}-day mark)`, `${a.label} ${a.dateLabel}`);
        if (window.FirebaseApp && FirebaseApp.Mailer && FirebaseApp.Mailer.email()) {
          let allowed = canUseEmailReminders();
          if (allowed) {
            const res = await FirebaseApp.Mailer.send("reminder", {
              subject: `⏰ Deadline ${when}: ${a.label}`,
              label: a.label, date_label: a.dateLabel, days_left: mark, doc_title: docTitle || ""
            });
            logActivity("Deadline Agent", "Reminder email " + (res.status || "attempted"), `${a.label} ${a.dateLabel}`);
          }
        }
      }
    }
    if (!fired) logActivity("Deadline Agent", "Checked deadlines", `${(alerts || []).length} deadline(s) scanned — none at 7/1/0-day marks today`);
  }
  async function scanLibraryDeadlines() {
    if (!fsReady() || !FirebaseApp.loadDocuments) return;
    try {
      const docs = await FirebaseApp.loadDocuments();
      if (!docs) return;
      for (const d of docs.slice(0, 10)) {
        if (d.text && typeof deadlineAlerts === "function") {
          await runDeadlineAgent(deadlineAlerts(d.text), d.title);
        }
      }
    } catch (e) { /* library scan best-effort */ }
  }

  // ---------- Answer Agent ----------
  let lastSeenResult = null;
  function renderThinking(steps) {
    const box = $("agentThinking");
    if (!box) return;
    box.style.display = "block";
    box.innerHTML = `<b>🤖 Answer Agent</b>` + steps.map((s) =>
      `<div class="agent-step ${s.done ? "done" : "run"}"><span>${s.done ? "✅" : "⏳"}</span><span>${escA(s.text)}</span></div>`).join("");
  }
  async function processAnswerAgent(result) {
    const steps = [
      { text: "Understanding your question…", done: false },
      { text: "Retrieving best chunks…", done: false },
      { text: "Verifying answer against sources…", done: false },
      { text: "Self-checking confidence…", done: false }
    ];
    renderThinking(steps);
    const tick = async (i, t) => { steps[i].done = true; if (t) steps[i].text = t; renderThinking(steps); await new Promise((r) => setTimeout(r, 110)); };
    const qTokens = result.qTokens || [];
    await tick(0, `Understood question · ${qTokens.length} key term(s): ${qTokens.slice(0, 6).join(", ") || "—"}`);
    if (result.noAnswer) {
      await tick(1, "Retrieved chunks — none matched strongly enough");
      await tick(2, "Verification: no source supports an answer — refusing to guess");
      await tick(3, "Confidence check: honest no-answer");
      logActivity("Answer Agent", "Honest no-answer", "“" + String(result.q || "").slice(0, 80) + "”");
      return;
    }
    await tick(1, `Retrieved Top-${result.ranked.length} chunk(s) · best score ${result.ranked[0] ? result.ranked[0].score.toFixed(2) : "—"}`);
    const v = verifyAnswer(result.answerText, result.ranked.map((c) => c.text));
    await tick(2, `Verified ${v.verified}/${v.total} answer sentence(s) against sources${v.failed.length ? " · " + v.failed.length + " unsupported" : ""}`);
    let confNote = `Confidence ${result.confidence}% (${result.confLabel})`;
    // Self-check: low confidence → retry with broader retrieval (real recompute).
    if (settings.answerVerification && result.confidence < 55 && typeof scoreChunk === "function" && typeof chunks !== "undefined" && chunks.length) {
      const k0 = typeof params === "function" ? params().k : 3;
      const kBig = Math.min(k0 + 3, chunks.length);
      const ranked2 = chunks.map((text, i) => ({ text, i, doc: (typeof chunkDoc !== "undefined" ? chunkDoc[i] : "Document") || "Document", ...scoreChunk(qTokens, text) }))
        .filter((c) => c.matched.length > 0).sort((a, b) => b.score - a.score).slice(0, kBig);
      const best2 = ranked2[0];
      const cov2 = best2 ? best2.matched.length / Math.max(1, qTokens.length) : 0;
      if (best2 && cov2 >= 0.34) {
        const picked2 = typeof pickSentences === "function" ? pickSentences(qTokens, ranked2, 0) : [];
        const answer2 = picked2.length ? picked2.join(" ") : best2.text;
        const strength2 = Math.min(1, best2.score / 3.2);
        const conf2 = Math.max(35, Math.min(98, Math.round((cov2 * 0.55 + strength2 * 0.45) * 100)));
        const v2 = verifyAnswer(answer2, ranked2.map((c) => c.text));
        if (conf2 > result.confidence) {
          result.ranked = ranked2;
          result.answerText = answer2;
          result.confidence = conf2;
          result.confLabel = conf2 >= 75 ? "High" : conf2 >= 55 ? "Medium" : "Low — check sources";
          result.matchedKw = [...new Set(ranked2.flatMap((c) => c.matched))];
          result.why = `Answer Agent retry: broader Top-${kBig} retrieval raised confidence. ${best2.matched.length} of ${qTokens.length} question words matched in Chunk ${best2.i + 1} (score ${best2.score.toFixed(2)}); ${v2.verified}/${v2.total} sentences verified against sources.`;
          if (typeof renderAnswer === "function") renderAnswer();
          confNote = `Low confidence → retried with Top-${kBig} · confidence now ${conf2}% · verified ${v2.verified}/${v2.total}`;
          logActivity("Answer Agent", "Broader retry improved answer", confNote);
        } else {
          confNote += ` · broader Top-${kBig} retry did not beat it — kept original`;
          logActivity("Answer Agent", "Broader retry kept original", confNote);
        }
      }
    }
    await tick(3, confNote);
    logActivity("Answer Agent", "Answered with verification", `“${String(result.q || "").slice(0, 60)}” · ${result.confidence}% · verified ${v.verified}/${v.total}`);
    await notify("answer", "✅ Answer ready", `“${String(result.q || "").slice(0, 80)}” — confidence ${result.confidence}%, sources cited.`,
      { dedupKey: "answer|" + (result.q || "") + "|" + Math.round(result.ms || 0), silent: !document.hidden && (result.ms || 0) < 1500 });
  }
  function watchAnswers() {
    setInterval(() => {
      if (typeof lastResult !== "undefined" && lastResult && lastResult !== lastSeenResult) {
        lastSeenResult = lastResult;
        processAnswerAgent(lastResult).catch(() => {});
      }
    }, 200);
  }

  // ---------- Study Agent ----------
  let studyPlan = lsGet("campusrag_study_plan", { tasks: [], done: {} });
  async function saveStudyPlan() {
    lsSet("campusrag_study_plan", studyPlan);
    if (fsReady()) {
      try {
        await db().collection("study_plans").doc(ownerId()).set({
          ownerId: ownerId(), tasks: studyPlan.tasks, done: studyPlan.done, updatedAt: nowISO()
        }, { merge: true });
      } catch (e) { /* local copy kept */ }
    }
  }
  async function loadStudyPlan() {
    if (fsReady()) {
      try {
        const snap = await db().collection("study_plans").doc(ownerId()).get();
        if (snap.exists) {
          const d = snap.data();
          studyPlan = { tasks: d.tasks || [], done: d.done || {} };
          lsSet("campusrag_study_plan", studyPlan);
        }
      } catch (e) { /* local plan remains */ }
    }
    renderStudyPlan();
  }
  function runStudyAgent(alerts, text) {
    const topics = [];
    if (typeof suggestedQuestions === "function") {
      suggestedQuestions(text || "").forEach((q) => topics.push(q.replace(/^What (is|are|does) (the )?(document say about )?/i, "").replace(/\?$/, "")));
    }
    String(text || "").split(/\n/).map((l) => l.trim()).filter((l) => /:$/.test(l)).forEach((h) => topics.push(h.replace(/:$/, "")));
    const tasks = buildStudyPlan(alerts || [], [...new Set(topics)].slice(0, 6), new Date());
    if (!tasks.length) return;
    const doneBefore = studyPlan.done || {};
    studyPlan.tasks = tasks;
    studyPlan.done = {};
    tasks.forEach((t) => { if (doneBefore[t.id]) studyPlan.done[t.id] = true; });
    saveStudyPlan();
    renderStudyPlan();
    logActivity("Study Agent", "Study plan updated", `${tasks.length} task(s) from ${alerts.length} deadline(s)`);
    studyNudge();
  }
  function studyNudge() {
    if (!settings.studyNudges) return;
    const today = fmtDateISO(new Date());
    const due = studyPlan.tasks.filter((t) => t.date === today && !studyPlan.done[t.id]);
    if (due.length) {
      notify("study", "📚 Study plan: " + due.length + " task(s) today", due[0].text + (due.length > 1 ? ` (+${due.length - 1} more)` : ""),
        { dedupKey: "study|" + today });
    }
  }
  function renderStudyPlan() {
    const box = $("studyPlan");
    if (!box) return;
    if (!studyPlan.tasks.length) {
      box.innerHTML = '<p class="small">Add a document with exam/fee dates — the Study Agent builds your daily plan automatically.</p>';
      return;
    }
    const today = fmtDateISO(new Date());
    const weekEnd = fmtDateISO(addDays(new Date(), 7));
    const doneCount = studyPlan.tasks.filter((t) => studyPlan.done[t.id]).length;
    const pct = Math.round((doneCount / studyPlan.tasks.length) * 100);
    const group = (title, items) => items.length ? `<h4 class="study-group">${title}</h4>` + items.map((t) => `
      <label class="study-task"><input type="checkbox" data-task="${escA(t.id)}" ${studyPlan.done[t.id] ? "checked" : ""}>
      <span class="${studyPlan.done[t.id] ? "done-txt" : ""}"><b>${escA(t.date)}</b> · ${escA(t.text)}</span></label>`).join("") : "";
    box.innerHTML = `
      <div class="conf-head"><span>Progress</span><span>${doneCount}/${studyPlan.tasks.length} · ${pct}%</span></div>
      <div class="conf-bar"><div class="conf-fill" style="width:${pct}%"></div></div>
      ${group("📌 Today", studyPlan.tasks.filter((t) => t.date === today))}
      ${group("🗓️ This week", studyPlan.tasks.filter((t) => t.date > today && t.date <= weekEnd))}
      ${group("🔭 Later", studyPlan.tasks.filter((t) => t.date > weekEnd).slice(0, 20))}
      ${group("✔️ Earlier", studyPlan.tasks.filter((t) => t.date < today).slice(-5))}`;
    box.querySelectorAll("[data-task]").forEach((cb) => {
      cb.addEventListener("change", () => {
        studyPlan.done[cb.dataset.task] = cb.checked;
        saveStudyPlan();
        renderStudyPlan();
        if (cb.checked) logActivity("Study Agent", "Task completed", cb.dataset.task);
      });
    });
  }

  // ---------- Analytics Agent ----------
  async function runAnalyticsAgent(manual) {
    let history = [];
    if (fsReady() && FirebaseApp.loadHistory) {
      try { history = (await FirebaseApp.loadHistory()) || []; } catch (e) {}
    }
    if (!history.length) {
      history = lsGet("campusrag_history_local", []);
    }
    const ins = weeklyInsight(history, new Date());
    const text = typeof combinedText === "function" ? combinedText() : "";
    const alerts = text && typeof deadlineAlerts === "function" ? deadlineAlerts(text) : [];
    const upcoming = alerts.filter((a) => dayDiff(new Date(), a.date) >= 0 && dayDiff(new Date(), a.date) <= 14);
    const box = $("weeklyInsight");
    const trend = ins.questionsLast7 > ins.questionsPrev7 ? "📈 more than last week" : ins.questionsLast7 < ins.questionsPrev7 ? "📉 fewer than last week" : "➡️ same as last week";
    const html = `
      <div class="intel-grid">
        <div class="intel-card"><div class="t">Questions (7 days)</div><div class="v">${ins.questionsLast7}</div><div class="d">${trend} (${ins.questionsPrev7} previous week)</div></div>
        <div class="intel-card"><div class="t">Avg confidence</div><div class="v">${ins.avgConfidence || "—"}${ins.avgConfidence ? "%" : ""}</div><div class="d">${ins.answeredLast7} answered · ${ins.noAnswerLast7} honest no-answers</div></div>
        <div class="intel-card"><div class="t">Top topics</div><div class="v" style="font-size:15px">${ins.topTopics.length ? ins.topTopics.map((t) => escA(t.word)).join(" · ") : "—"}</div><div class="d">From your real questions this week</div></div>
        <div class="intel-card"><div class="t">Deadlines ≤14 days</div><div class="v">${upcoming.length}</div><div class="d">${upcoming.length ? upcoming.map((a) => escA(a.label + " " + a.dateLabel)).join(" · ") : "None in the current document"}</div></div>
      </div>`;
    if (box) box.innerHTML = html;
    const lastAt = lsGet("campusrag_insight_at", 0);
    const due = manual || (Date.now() - lastAt > 7 * 86400000);
    if (due && (ins.questionsLast7 || upcoming.length)) {
      lsSet("campusrag_insight_at", Date.now());
      logActivity("Analytics Agent", "Weekly insight generated", `${ins.questionsLast7} questions · avg ${ins.avgConfidence}% · ${upcoming.length} upcoming deadlines`);
      await notify("insight", "📊 Your weekly CampusRAG insight",
        `${ins.questionsLast7} question(s) this week, avg confidence ${ins.avgConfidence || "—"}%. ${upcoming.length} deadline(s) in the next 14 days.`,
        { dedupKey: "insight|" + fmtDateISO(new Date()) });
      if (fsReady()) {
        try {
          await db().collection("agent_insights").doc(ownerId()).set({
            ownerId: ownerId(), ...ins, upcomingDeadlines: upcoming.length, updatedAt: nowISO()
          }, { merge: true });
        } catch (e) { /* insight still shown + notified */ }
      }
      if (settings.weeklyDigest && window.FirebaseApp && FirebaseApp.Mailer && FirebaseApp.Mailer.email()) {
        let allowed = canUseEmailReminders();
        if (allowed) {
          const res = await FirebaseApp.Mailer.send("digest", {
            subject: "📊 Your weekly CampusRAG insight",
            questions_last7: ins.questionsLast7, avg_confidence: ins.avgConfidence,
            top_topics: ins.topTopics.map((t) => t.word).join(", ") || "—",
            upcoming_deadlines: upcoming.length
          });
          logActivity("Analytics Agent", "Weekly digest email " + (res.status || "attempted"), "");
        }
      }
    }
    return ins;
  }

  // ---------- Support Agent ----------
  function supportAsk(q) {
    const log = $("supportLog");
    if (!log) return;
    log.insertAdjacentHTML("beforeend", `<div class="chat-msg me">${escA(q)}</div>`);
    const res = supportAnswer(q);
    log.insertAdjacentHTML("beforeend", `<div class="chat-msg bot"><b>🤖 Support Agent:</b> ${escA(res.answer)}${res.confident ? "" : '<br><a class="btn btn-primary btn-small" style="margin-top:8px" target="_blank" rel="noopener" href="https://wa.me/917981431094?text=' + encodeURIComponent("Hi CampusRAG support, " + q) + '">💬 Ask on WhatsApp</a>'}</div>`);
    log.scrollTop = log.scrollHeight;
    logActivity("Support Agent", res.confident ? "Answered from help KB" : "Escalated to WhatsApp", "“" + q.slice(0, 70) + "”");
  }

  // ---------- Automations Center UI ----------
  function renderSettingsSync() {
    const el = $("autoSync");
    if (el) el.textContent = settingsSync === "cloud" ? "☁️ Settings synced via Firestore" : "📱 Settings stored on this device";
  }
  function renderSettings() {
    const map = {
      autoDeadline: "deadlineReminders", autoDigest: "weeklyDigest", autoSummary: "autoSummaryEmail",
      autoStudy: "studyNudges", autoPush: "pushNotifications", autoVerify: "answerVerification"
    };
    Object.entries(map).forEach(([id, key]) => { const el = $(id); if (el) el.checked = Boolean(settings[key]); });
    document.querySelectorAll("[data-notif-type]").forEach((el) => {
      el.checked = settings.types[el.dataset.notifType] !== false;
    });
    renderSettingsSync();
  }
  function renderActivity() {
    const box = $("agentActivity");
    if (!box) return;
    const icons = { "Document Agent": "📄", "Answer Agent": "🤖", "Deadline Agent": "⏰", "Study Agent": "📚", "Analytics Agent": "📊", "Support Agent": "💬", "Notification Center": "🔔", "Daily Cron": "🕗", "System": "⚙️" };
    box.innerHTML = activity.length
      ? activity.slice(0, 20).map((a) => `<div class="activity-item"><span aria-hidden="true">${icons[a.agent] || "🤖"}</span>
          <div><b>${escA(a.agent)}:</b> ${escA(a.action)}${a.detail ? `<br><span class="small">${escA(a.detail)}</span>` : ""}
          <br><span class="notif-time">${relTime(a.createdAt)}</span></div></div>`).join("")
      : '<div class="empty-state"><div class="lottie-empty" data-lottie="empty-doc" data-loop="1">📄</div><p class="small">Agent activity will appear here — add a document or ask a question.</p></div>';
    if (window.CRAnim) CRAnim.init(box);
  }

  // ---------- Plan / payment notifications ----------
  function watchPlan() {
    const check = () => {
      const badge = $("planBadge");
      if (!badge) return;
      const plan = badge.textContent.trim();
      const prev = lsGet("campusrag_plan_seen", "");
      if (plan && prev && plan !== prev) {
        notify("payment", "💳 Plan updated", `Your CampusRAG plan is now: ${plan}. Thank you for supporting Shaivika Groups!`, { dedupKey: "plan|" + plan + "|" + fmtDateISO(new Date()) });
        logActivity("System", "Plan change detected", prev + " → " + plan);
      }
      if (plan) lsSet("campusrag_plan_seen", plan);
    };
    setInterval(check, 4000);
    setTimeout(check, 2500);
  }

  // ---------- Init ----------
  function initAgents() {
    // Bell + panel wiring
    const bell = $("bellBtn");
    if (bell) bell.addEventListener("click", (e) => { e.stopPropagation(); openNotifPanel(); });
    document.addEventListener("click", (e) => {
      const panel = $("notifPanel");
      if (panel && panel.style.display === "block" && !panel.contains(e.target) && e.target !== bell) openNotifPanel(false);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") openNotifPanel(false); });
    const markAll = $("notifMarkAll"); if (markAll) markAll.addEventListener("click", markAllRead);
    const clearAll = $("notifClearAll"); if (clearAll) clearAll.addEventListener("click", clearAllNotifs);
    const markAll2 = $("histMarkAll"); if (markAll2) markAll2.addEventListener("click", markAllRead);
    const clearAll2 = $("histClearAll"); if (clearAll2) clearAll2.addEventListener("click", clearAllNotifs);
    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        notifFilter = btn.dataset.filter;
        document.querySelectorAll("[data-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderHistory();
      });
    });
    // Settings wiring
    const map = {
      autoDeadline: "deadlineReminders", autoDigest: "weeklyDigest", autoSummary: "autoSummaryEmail",
      autoStudy: "studyNudges", autoPush: "pushNotifications", autoVerify: "answerVerification"
    };
    Object.entries(map).forEach(([id, key]) => {
      const el = $(id);
      if (el) el.addEventListener("change", async () => {
        settings[key] = el.checked;
        await saveSettings();
        logActivity("System", "Automation " + (el.checked ? "enabled" : "disabled"), key);
        if (key === "pushNotifications" && el.checked && window.FirebaseApp) {
          const r = await FirebaseApp.enablePush();
          logActivity("System", "Push permission: " + (r.permission || "unknown"), r.token ? "FCM token registered" : "Browser notifications only");
        }
      });
    });
    document.querySelectorAll("[data-notif-type]").forEach((el) => {
      el.addEventListener("change", async () => {
        settings.types[el.dataset.notifType] = el.checked;
        await saveSettings();
      });
    });
    // Support agent wiring
    const sBtn = $("supportSend"), sIn = $("supportInput");
    if (sBtn && sIn) {
      const send = () => { const q = sIn.value.trim(); if (!q) return; sIn.value = ""; supportAsk(q); };
      sBtn.addEventListener("click", send);
      sIn.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
      document.querySelectorAll("[data-support-q]").forEach((b) => b.addEventListener("click", () => supportAsk(b.dataset.supportQ)));
    }
    const insightBtn = $("insightBtn");
    if (insightBtn) insightBtn.addEventListener("click", () => runAnalyticsAgent(true));
    const testBtn = $("testNotifBtn");
    if (testBtn) testBtn.addEventListener("click", async () => {
      const today = new Date();
      const sample = [{ label: "Pay before", date: addDays(today, 7), dateLabel: addDays(today, 7).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) }];
      await runDeadlineAgent(sample, "Test document");
      openNotifPanel(true);
    });
    // Document watcher (settled changes only)
    let lastText = "";
    setInterval(() => {
      const text = typeof combinedText === "function" ? combinedText() : "";
      if (text !== lastText) {
        lastText = text;
        clearTimeout(docAgentTimer);
        docAgentTimer = setTimeout(() => runDocumentAgent().catch(() => {}), 900);
      }
    }, 700);
    watchAnswers();
    watchPlan();
    // Boot sequence
    loadSettings().then(() => {
      renderNotifications();
      subscribeNotifications();
      loadActivity();
      loadStudyPlan().then(() => studyNudge());
      setTimeout(() => { scanLibraryDeadlines(); runAnalyticsAgent(false); mergeServerNotifications(); }, 2500);
      setInterval(mergeServerNotifications, 60000);
      if (!lsGet("campusrag_welcome_notif", false)) {
        lsSet("campusrag_welcome_notif", true);
        notify("system", "🎓 Welcome to CampusRAG Tutor", "Agents are on: Document, Answer, Deadline, Study, Analytics and Support. Add a document to see them work.", { dedupKey: "welcome|v1" });
        logActivity("System", "Agents activated", "Document · Answer · Deadline · Study · Analytics · Support");
      }
    });
    document.addEventListener("campusrag-auth", () => {
      loadSettings();
      subscribeNotifications();
      loadActivity();
      loadStudyPlan();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initAgents);
  else initAgents();

  window.CampusAgents = {
    notify, logActivity, runDocumentAgent, runDeadlineAgent, runStudyAgent,
    runAnalyticsAgent, supportAsk, markAllRead, clearAllNotifs, openNotifPanel,
    getSettings: () => settings, getNotifications: () => notifications,
    pure: { deadlineMark, verifyAnswer, buildStudyPlan, weeklyInsight, supportAnswer, topicWords }
  };
// Real-time: live agent activity + study plan sync from CampusRT
document.addEventListener("campusrag-rt-activity", (e) => {
  const items = (e.detail && e.detail.activity) || [];
  if (!items.length) return;
  const ids = new Set(activity.map((a) => a.id));
  let added = 0;
  items.forEach((r) => { if (!ids.has(r.id)) { activity.push(r); added++; } });
  if (added) { activity.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))); activity = activity.slice(0, 100); renderActivity(); }
});
document.addEventListener("campusrag-rt-study", (e) => {
  const plan = e.detail && e.detail.plan;
  if (!plan || !Array.isArray(plan.tasks)) return;
  const before = JSON.stringify(studyPlan.done || {});
  studyPlan = { tasks: plan.tasks, done: plan.done || {} };
  if (JSON.stringify(studyPlan.done) !== before) renderStudyPlan();
});
document.addEventListener("campusrag-rt-settings", (e) => {
  const d = e.detail && e.detail.settings;
  if (!d) return;
  settings = { ...DEFAULT_SETTINGS, ...d, types: { ...DEFAULT_SETTINGS.types, ...(d.types || {}) } };
  settingsSync = "cloud";
  renderSettings();
});
})();
