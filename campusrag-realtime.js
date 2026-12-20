// ============================================================
// CampusRAG Tutor — Real-time layer
// Firestore onSnapshot listeners (documents, history, stats,
// plan, study plan, hub, agent activity) + presence/sync
// indicator + offline action queue with Background Sync.
// UI updates instantly across devices without reload.
// ============================================================
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function lsGet(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function fsReady() { return Boolean(window.FirebaseApp && FirebaseApp.isReady() && window.firebase); }
  function ownerId() { return window.FirebaseApp && FirebaseApp.ownerId ? FirebaseApp.ownerId() : (lsGet("campusrag_client_id", "anon") || "anon"); }
  function db() { return firebase.firestore(); }
  function emit(name, detail) { document.dispatchEvent(new CustomEvent(name, { detail })); }

  // ---------- Presence / connection indicator ----------
  const RT = { online: navigator.onLine, firestoreLive: false, degraded: false, pendingWrites: 0, lastSyncAt: null, queue: lsGet("campusrag_sync_queue", []) };
  function renderStatus() {
    const el = $("rtStatus");
    if (!el) return;
    const q = RT.queue.length;
    let dot, text;
    if (!RT.online) { dot = "🔴"; text = "Offline — queued"; }
    else if (q > 0) { dot = "🟡"; text = "Syncing " + q + " queued action(s)…"; }
    else if (RT.firestoreLive) { dot = "🟢"; text = "Live sync on"; }
    else if (RT.degraded) { dot = "🟡"; text = "Local mode — live sync retrying"; }
    else { dot = "🟡"; text = "Connecting…"; }
    el.innerHTML = dot + " " + text + (RT.lastSyncAt ? ' <span class="small">· ' + new Date(RT.lastSyncAt).toLocaleTimeString("en-IN") + "</span>" : "");
    el.setAttribute("aria-label", text);
  }
  function markSynced() { RT.lastSyncAt = Date.now(); RT.firestoreLive = true; renderStatus(); }
  window.addEventListener("online", () => { RT.online = true; renderStatus(); flushQueue(); emit("campusrag-connection", { online: true }); });
  window.addEventListener("offline", () => { RT.online = false; renderStatus(); emit("campusrag-connection", { online: false }); });

  // ---------- Offline action queue (page queue + SW Background Sync) ----------
  function queueAction(action) {
    RT.queue.push({ ...action, queuedAt: new Date().toISOString(), id: "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
    lsSet("campusrag_sync_queue", RT.queue);
    renderStatus();
    registerSync();
    return RT.queue[RT.queue.length - 1].id;
  }
  async function registerSync() {
    try {
      if ("serviceWorker" in navigator && "SyncManager" in window) {
        const reg = await navigator.serviceWorker.ready;
        await reg.sync.register("campusrag-sync");
      }
    } catch (e) { /* flush on online event still works */ }
  }
  async function runAction(a) {
    if (a.type === "api-post") {
      const res = await fetch(a.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a.body || {}) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json().catch(() => ({}));
    }
    if (a.type === "notif-read" && fsReady()) { await db().collection("notifications").doc(a.id).update({ read: a.read }); return { ok: true }; }
    if (a.type === "hub-save" && fsReady()) { await db().collection("btech_hub").doc(ownerId()).set({ ownerId: ownerId(), data: a.data, updatedAt: new Date().toISOString() }, { merge: true }); return { ok: true }; }
    return { ok: true, skipped: true };
  }
  async function flushQueue() {
    if (!RT.online || !RT.queue.length) { renderStatus(); return { flushed: 0 }; }
    let flushed = 0;
    const remaining = [];
    for (const a of RT.queue) {
      try { await runAction(a); flushed++; }
      catch (e) { remaining.push(a); }
    }
    RT.queue = remaining;
    lsSet("campusrag_sync_queue", RT.queue);
    if (flushed) { markSynced(); emit("campusrag-queue-flushed", { flushed }); }
    renderStatus();
    return { flushed, remaining: remaining.length };
  }
  // SW asks us to flush when Background Sync fires.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "campusrag-flush-queue") flushQueue();
    });
  }

  // ---------- Firestore real-time listeners ----------
  const unsubs = [];
  let retryTimer = null, retryDelay = 30000;
  function scheduleRetry() {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryDelay = Math.min(retryDelay * 2, 300000);
      unsubs.splice(0).forEach((u) => { try { u(); } catch (e) {} });
      subscribeAll();
    }, retryDelay);
  }
  function sub(label, makeQuery, onData) {
    try {
      const u = makeQuery().onSnapshot((snap) => {
        RT.firestoreLive = true;
        RT.degraded = false;
        retryDelay = 30000;
        RT.pendingWrites = snap.metadata && snap.metadata.hasPendingWrites ? 1 : 0;
        markSynced();
        onData(snap);
      }, () => {
        // Listener failed (quota, permissions, network): say so honestly
        // instead of "Connecting…" forever, and retry with backoff.
        // Polling/API fallbacks keep the page fully usable meanwhile.
        RT.firestoreLive = false;
        RT.degraded = true;
        renderStatus();
        scheduleRetry();
      });
      unsubs.push(u);
    } catch (e) { RT.degraded = true; renderStatus(); scheduleRetry(); }
  }
  function tsToISO(t) { return t && t.toDate ? t.toDate().toISOString() : (typeof t === "string" ? t : null); }
  function subscribeAll() {
    if (!fsReady()) { renderStatus(); return; }
    const oid = ownerId();
    // Page-gate listeners: every open listener costs Firestore reads.
    // Stats + plan stay global (single-doc, cheap); the heavier query
    // listeners attach only on pages that actually consume them.
    const page = (document.body && document.body.getAttribute("data-page")) || "";
    const isApp = page === "app" || Boolean(document.getElementById("doc"));
    const isHub = Boolean(document.querySelector(".btech-tabs, #hubTools, [data-hub]")) || /\/hub(\.html)?$/.test(location.pathname);
    const isAgents = page === "agents" || Boolean(document.getElementById("agentFeed"));
    // Community stats — instant counters
    sub("stats", () => db().collection("stats").doc("global"), (snap) => {
      if (!snap.exists) return;
      const s = snap.data();
      const answered = s.answeredCount || 0;
      emit("campusrag-rt-stats", { totalDocuments: s.totalDocuments || 0, totalQuestions: s.totalQuestions || 0, answeredCount: answered, avgConfidence: answered ? Math.round((s.confidenceSum || 0) / answered) : 0 });
    });
    // My documents — library updates live (other device saves appear instantly)
    if (isApp) sub("documents", () => db().collection("documents").where("ownerId", "==", oid).limit(30), (snap) => {
      const docs = snap.docs.map((d) => { const r = d.data(); return { id: d.id, title: r.title, type: r.type, chunkCount: r.chunkCount, text: r.text, createdAt: tsToISO(r.createdAt) }; })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      emit("campusrag-rt-documents", { documents: docs });
    });
    // My history — questions sync live
    if (isApp) sub("history", () => db().collection("questions").where("ownerId", "==", oid).limit(25), (snap) => {
      const items = snap.docs.map((d) => { const r = d.data(); return { id: d.id, question: r.question, answer: r.answer, confidence: r.confidence, noAnswer: r.noAnswer, language: r.language, createdAt: tsToISO(r.createdAt) }; })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      emit("campusrag-rt-history", { history: items });
    });
    // Recent community questions (live feed)
    if (isApp) sub("recent", () => db().collection("questions").limit(6), (snap) => {
      const items = snap.docs.map((d) => { const r = d.data(); return { question: r.question, confidence: r.confidence, createdAt: tsToISO(r.createdAt) }; })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);
      emit("campusrag-rt-recent", { recentQuestions: items });
    });
    // Subscription / plan — payment upgrades reflect instantly
    sub("subscription", () => db().collection("subscriptions").doc(oid), (snap) => {
      if (snap.exists) emit("campusrag-rt-plan", { subscription: snap.data() });
    });
    // Study plan — checkboxes sync across devices
    if (isApp || isAgents) sub("study", () => db().collection("study_plans").doc(oid), (snap) => {
      if (snap.exists) emit("campusrag-rt-study", { plan: snap.data() });
    });
    // B.Tech Hub — attendance/CGPA/exams sync live
    if (isHub) sub("hub", () => db().collection("btech_hub").doc(oid), (snap) => {
      if (snap.exists && snap.data().data) emit("campusrag-rt-hub", { data: snap.data().data });
    });
    // Agent activity — live feed (mine + system/cron)
    if (isAgents || isApp) sub("activity", () => db().collection("agent_activity").limit(20), (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((a) => a.ownerId === oid || a.ownerId === "system")
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 30);
      emit("campusrag-rt-activity", { activity: items });
    });
    // Automation settings sync
    sub("settings", () => db().collection("automation_settings").doc(oid), (snap) => {
      if (snap.exists) emit("campusrag-rt-settings", { settings: snap.data() });
    });
  }

  // ---------- Push token registration ----------
  async function registerPushToken() {
    if (!window.FirebaseApp || !FirebaseApp.enablePush) return { ok: false, reason: "firebase-unavailable" };
    const r = await FirebaseApp.enablePush();
    if (r.ok && r.token && fsReady()) {
      try {
        await db().collection("push_tokens").doc(ownerId()).set({ ownerId: ownerId(), token: r.token, updatedAt: new Date().toISOString(), ua: navigator.userAgent.slice(0, 160) }, { merge: true });
      } catch (e) { /* token also stored on user profile by FirebaseApp */ }
    }
    return r;
  }
  async function testPush() {
    const reg = await registerPushToken();
    const token = (reg && reg.token) || lsGet("campusrag_fcm_token", null);
    // Local browser notification proves the display path immediately.
    let localShown = false;
    if (window.FirebaseApp && FirebaseApp.Notify) localShown = FirebaseApp.Notify.show("🔔 CampusRAG test notification", "Browser notifications work. Deadline alerts will reach you here.", "push-test");
    let server = null;
    try {
      const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ownerId: ownerId(), token }) });
      server = await res.json().catch(() => null);
    } catch (e) { server = { ok: false, error: String(e.message || e) }; }
    return { permission: reg && reg.permission, tokenRegistered: Boolean(token), localShown, server };
  }

  // ---------- Automation health panel ----------
  async function loadHealth() {
    const box = $("autoHealth");
    if (!box) return null;
    try {
      const res = await fetch("/api/health");
      const d = await res.json();
      if (!d.ok) throw new Error("health unavailable");
      const c = d.cron || {};
      const last = c.lastRunAt ? new Date(c.lastRunAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Not run yet";
      const next = c.nextRunAt ? new Date(c.nextRunAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—";
      const r = c.lastReport || {};
      box.innerHTML =
        '<div class="intel-grid">' +
        '<div class="intel-card"><div class="t">Last automation run</div><div class="v" style="font-size:15px">' + last + '</div><div class="d">Status: ' + (c.lastStatus || "—") + " · Runs: " + (c.runCount || 0) + "</div></div>" +
        '<div class="intel-card"><div class="t">Next run (8:00 AM IST daily)</div><div class="v" style="font-size:15px">' + next + '</div><div class="d">Deadline + Hub agents + Monday insights</div></div>' +
        '<div class="intel-card"><div class="t">Last run results</div><div class="v" style="font-size:15px">' + (r.notificationsCreated || 0) + " notifications</div><div class=\"d\">" + (r.documentsChecked || 0) + " docs · " + (r.pushSent || 0) + " push sent · " + (r.deduped || 0) + " deduped</div></div>" +
        '<div class="intel-card"><div class="t">Email outbox</div><div class="v" style="font-size:15px">' + (d.email.providerConfigured ? "Provider: " + d.email.provider : "Queued mode") + '</div><div class="d">' + d.email.outbox.queued + " queued · " + d.email.outbox.sent + " sent · " + d.email.outbox.deadLetter + " need attention</div></div>" +
        '<div class="intel-card"><div class="t">Push (FCM)</div><div class="v" style="font-size:15px">' + (d.push.fcmConfigured ? "Server push ready" : "Client ready") + '</div><div class="d">' + d.push.note + "</div></div>" +
        '<div class="intel-card"><div class="t">Errors</div><div class="v" style="font-size:15px">' + ((r.errors && r.errors.length) ? r.errors.length + " in last run" : "None") + '</div><div class="d">' + ((r.errors && r.errors[0]) || "All automations healthy") + "</div></div>" +
        "</div>";
      return d;
    } catch (e) {
      box.innerHTML = '<p class="small">Automation health unavailable right now — automations still run daily at 8:00 AM IST.</p>';
      return null;
    }
  }

  // ---------- Announcement banner ----------
  async function loadAnnouncement() {
    try {
      const res = await fetch("/api/announcement");
      const d = await res.json().catch(() => ({}));
      const el = $("announceBar");
      if (!el) return;
      if (d.ok && d.announcement && d.announcement.active && d.announcement.text) {
        el.textContent = "📢 " + d.announcement.text;
        el.style.display = "block";
      } else el.style.display = "none";
    } catch (e) { /* banner optional */ }
  }

  function init() {
    renderStatus();
    subscribeAll();
    loadHealth();
    loadAnnouncement();
    flushQueue();
    setInterval(function(){ if(!document.hidden) loadHealth(); }, 60000);
    setInterval(function(){ if(!document.hidden) loadAnnouncement(); }, 120000);
    const healthBtn = $("healthRefreshBtn");
    if (healthBtn) healthBtn.addEventListener("click", loadHealth);
    const pushBtn = $("pushTestBtn");
    if (pushBtn) pushBtn.addEventListener("click", async () => {
      pushBtn.disabled = true;
      const out = $("pushTestResult");
      const r = await testPush();
      const serverNote = r.server && r.server.sent ? "Server FCM push sent ✅" : (r.server && r.server.reason === "fcm-not-configured" ? "Server FCM needs service-account env (see Admin guide) — browser notification shown locally." : (r.server ? "Server: " + (r.server.reason || "check Admin") : "Server unreachable"));
      if (out) out.textContent = "Permission: " + (r.permission || "unknown") + " · Token registered: " + (r.tokenRegistered ? "yes" : "no") + " · Browser notification: " + (r.localShown ? "shown ✅" : "not shown") + " · " + serverNote;
      pushBtn.disabled = false;
    });
    document.addEventListener("campusrag-auth", () => { subscribeAll(); });
  }
  document.addEventListener("DOMContentLoaded", init);
  if (document.readyState !== "loading") init();

  window.CampusRT = { RT, queueAction, flushQueue, registerPushToken, testPush, loadHealth, renderStatus, subscribeAll };
})();
