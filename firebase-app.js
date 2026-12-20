// ============================================================
// CampusRAG Tutor — Firebase layer (Firestore + Auth + FCM)
// Primary database when configured; the app falls back to the
// Vercel API and then local storage, so guest mode always works.
// Collections:
//   users/{uid}                 — profile + email + digest opt-in
//   documents/{id}              — ownerId, title, type, text, chunks, deadlines[]
//   questions/{id}              — ownerId, question, answer, confidence, ...
//   stats/global                — community aggregate counters
//   mail/{id}                   — email outbox read by Cloud Functions
// ============================================================
(function () {
  const cfg = window.CAMPUSRAG_FIREBASE_CONFIG || {};
  const configured = cfg.apiKey && !String(cfg.apiKey).startsWith("REPLACE_");
  const state = {
    configured,
    ready: false,
    user: null,          // Firebase user or null (guest)
    ownerId: null,       // uid when signed in, else guest clientId
    messaging: null,
    fcmToken: null
  };

  function guestId() {
    try {
      let id = localStorage.getItem("campusrag_client_id");
      if (!id) {
        id = (crypto.randomUUID ? crypto.randomUUID() : "c" + Date.now().toString(36)).replace(/[^a-zA-Z0-9_-]/g, "");
        localStorage.setItem("campusrag_client_id", id);
      }
      return id;
    } catch (e) { return "anon"; }
  }
  state.ownerId = guestId();

  function ls(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
  function lsSet(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }

  // ---------- Browser notifications (Notification API fallback) ----------
  const Notify = {
    supported: "Notification" in window,
    permission() { return this.supported ? Notification.permission : "unsupported"; },
    async request() {
      if (!this.supported) return "unsupported";
      try { return await Notification.requestPermission(); } catch (e) { return "denied"; }
    },
    show(title, body, tag) {
      if (!this.supported || Notification.permission !== "granted") return false;
      try {
        const n = new Notification(title, { body, tag: tag || "campusrag", icon: "assets/logo-256.png", badge: "assets/favicon-32.png" });
        n.onclick = () => { window.focus(); n.close(); };
        return true;
      } catch (e) { return false; }
    },
    // Deadline alerts: notify once per deadline at 7-day and 1-day marks.
    deadlineAlerts(alerts) {
      if (!alerts || !alerts.length) return;
      const sent = ls("campusrag_notified", {});
      const today = new Date(); today.setHours(0, 0, 0, 0);
      alerts.forEach((a) => {
        const d = new Date(a.date); d.setHours(0, 0, 0, 0);
        const diff = Math.round((d - today) / 86400000);
        [7, 1, 0].forEach((mark) => {
          const key = a.label + "|" + a.dateLabel + "|" + mark;
          if (diff === mark && !sent[key]) {
            const when = mark === 0 ? "today" : (mark === 1 ? "tomorrow" : "in 7 days");
            if (this.show("⏰ CampusRAG Deadline Alert", `${a.label} ${a.dateLabel} — ${when}. Open CampusRAG Tutor to review.`, key)) {
              sent[key] = Date.now();
            }
          }
        });
      });
      lsSet("campusrag_notified", sent);
    },
    answerReady(question, ms) {
      if (ms > 1500) this.show("✅ Your answer is ready", "“" + String(question).slice(0, 90) + "” — tap to view the cited answer.", "answer-ready");
    },
    dailyDigest(alerts) {
      if (!ls("campusrag_digest_optin", false)) return;
      const todayKey = new Date().toDateString();
      if (ls("campusrag_digest_last", "") === todayKey) return;
      const upcoming = (alerts || []).filter((a) => {
        const diff = Math.round((new Date(a.date) - new Date()) / 86400000);
        return diff >= 0 && diff <= 14;
      });
      const body = upcoming.length
        ? upcoming.map((a) => `${a.label} ${a.dateLabel}`).join(" · ")
        : "No deadlines in the next 14 days. Ask your documents anything!";
      if (this.show("🎓 CampusRAG Daily Digest", body, "daily-digest")) lsSet("campusrag_digest_last", todayKey);
    }
  };

  // ---------- Email pipeline (honest: sent only when a provider accepts) ----------
  // Flow: POST /api/email → provider send (if key configured) + Firestore
  // "mail" outbox record. Fallbacks: EmailJS (if configured), then a direct
  // Firestore outbox write. Returns {status: "sent"|"queued"|"failed"|"no-email"}.
  const Mailer = {
    email() {
      if (state.user && state.user.email) return state.user.email;
      return ls("campusrag_email", "") || "";
    },
    async send(kind, params) {
      const to = params.to_email || this.email();
      if (!to) return { status: "no-email" };
      const payload = Object.assign({ to_email: to, app_name: "CampusRAG Tutor" }, params);
      // 1) Server pipeline — sends via provider when a key exists, else queues.
      try {
        const res = await fetch("/api/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, to, params: payload, ownerId: state.ownerId })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) return { status: data.status, provider: data.provider, outbox: data.outbox, id: data.id };
      } catch (e) { /* fall through to client routes */ }
      // 2) EmailJS client route (free, works on Spark plan) if configured.
      const ej = window.CAMPUSRAG_EMAILJS_CONFIG || {};
      const tpl = ej.templates && ej.templates[kind];
      if (window.emailjs && ej.publicKey && !String(ej.publicKey).startsWith("REPLACE_") && tpl && !String(tpl).startsWith("REPLACE_")) {
        try { await emailjs.send(ej.serviceId, tpl, payload, ej.publicKey); return { status: "sent", provider: "emailjs" }; } catch (e) { /* queue below */ }
      }
      // 3) Direct Firestore outbox write — queued, delivered once a provider connects.
      if (state.ready) {
        try {
          const ref = await firebase.firestore().collection("mail").add({
            kind, to, ownerId: state.ownerId, params: payload, status: "queued", provider: "none",
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          return { status: "queued", outbox: "firestore", id: ref.id };
        } catch (e) { /* failed below */ }
      }
      return { status: "failed" };
    },
    statusText(result) {
      if (!result) return "";
      if (result.status === "sent") return "✅ Email sent";
      if (result.status === "queued") return "📬 Email queued — delivered once the email provider is connected (browser alerts work now)";
      if (result.status === "no-email") return "Add your email first, then tap again";
      return "⚠️ Email could not be queued right now — browser alerts still work";
    },
    welcome(name) {
      return this.send("welcome", { to_name: name || "Student", subject: "Welcome to CampusRAG Tutor 🎓" });
    },
    documentSummary(doc) {
      const deadlines = (doc.alerts || []).map((a) => `${a.label} ${a.dateLabel}`).join("; ") || "No deadlines found";
      const amounts = (doc.amounts || []).join(", ") || "—";
      return this.send("summary", {
        subject: "Your document summary is ready 📄",
        doc_title: doc.title, doc_type: doc.type, deadlines, amounts,
        chunk_count: doc.chunkCount || 0
      });
    }
  };

  // ---------- Firebase init ----------
  async function init() {
    if (!configured || typeof firebase === "undefined") { updateAuthUI(); return; }
    try {
      firebase.initializeApp(cfg);
      state.ready = true;
      firebase.auth().onAuthStateChanged(async (user) => {
        state.user = user;
        state.ownerId = user ? user.uid : guestId();
        updateAuthUI();
        if (user) {
          await upsertUserProfile(user);
          if (!ls("campusrag_welcomed_" + user.uid, false)) {
            Mailer.welcome(user.displayName || "Student");
            lsSet("campusrag_welcomed_" + user.uid, true);
          }
        }
        document.dispatchEvent(new CustomEvent("campusrag-auth", { detail: { user } }));
      });
      initMessaging();
    } catch (e) { state.ready = false; updateAuthUI(); }
  }

  async function upsertUserProfile(user) {
    if (!state.ready) return;
    try {
      await firebase.firestore().collection("users").doc(user.uid).set({
        name: user.displayName || "", email: user.email || "",
        digestOptIn: Boolean(ls("campusrag_digest_optin", false)),
        fcmToken: state.fcmToken || null,
        lastSeenAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } catch (e) {}
  }

  // ---------- FCM push ----------
  async function initMessaging() {
    if (!("serviceWorker" in navigator) || typeof firebase.messaging === "undefined") return;
    try {
      const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
      state.messaging = firebase.messaging();
      state.messaging.onMessage((payload) => {
        const n = (payload && payload.notification) || {};
        Notify.show(n.title || "CampusRAG Tutor", n.body || "You have a new update.", "fcm");
      });
      state.swRegistration = reg;
    } catch (e) { /* FCM optional — Notification API fallback remains */ }
  }

  async function enablePush() {
    const perm = await Notify.request();
    if (perm !== "granted") return { ok: false, permission: perm };
    if (state.messaging && cfg.vapidKey && !String(cfg.vapidKey).startsWith("REPLACE_")) {
      try {
        const token = await state.messaging.getToken({ vapidKey: cfg.vapidKey, serviceWorkerRegistration: state.swRegistration });
        if (token) {
          state.fcmToken = token;
          lsSet("campusrag_fcm_token", token);
          if (state.user) await upsertUserProfile(state.user);
          return { ok: true, permission: perm, token };
        }
      } catch (e) { /* fall back to local notifications */ }
    }
    return { ok: true, permission: perm, token: null, localOnly: true };
  }

  // ---------- Firestore data API ----------
  const db = () => firebase.firestore();
  const now = () => firebase.firestore.FieldValue.serverTimestamp();

  async function saveDocument(doc) {
    if (!state.ready) return null;
    const ref = await db().collection("documents").add({
      ownerId: state.ownerId,
      email: Mailer.email() || "",
      title: doc.title, type: doc.type, text: String(doc.text || "").slice(0, 300000),
      chunks: (doc.chunks || []).slice(0, 200),
      chunkCount: doc.chunkCount || 0,
      deadlines: (doc.alerts || []).map((a) => ({ label: a.label, dateLabel: a.dateLabel, date: new Date(a.date).toISOString() })),
      amounts: doc.amounts || [],
      createdAt: now()
    });
    await db().collection("stats").doc("global").set(
      { totalDocuments: firebase.firestore.FieldValue.increment(1), updatedAt: now() }, { merge: true });
    return ref.id;
  }

  async function logQuestion(q) {
    if (!state.ready) return null;
    const ref = await db().collection("questions").add({
      ownerId: state.ownerId,
      documentId: q.documentId || null,
      question: q.question, answer: q.answer,
      confidence: q.confidence || 0, noAnswer: Boolean(q.noAnswer),
      language: q.language || "en", sourcesCount: q.sourcesCount || 0,
      createdAt: now()
    });
    await db().collection("stats").doc("global").set({
      totalQuestions: firebase.firestore.FieldValue.increment(1),
      answeredCount: firebase.firestore.FieldValue.increment(q.noAnswer ? 0 : 1),
      confidenceSum: firebase.firestore.FieldValue.increment(q.noAnswer ? 0 : (q.confidence || 0)),
      updatedAt: now()
    }, { merge: true });
    return ref.id;
  }

  // Query helper: ordered query first; if the composite index is not built
  // yet (FAILED_PRECONDITION), retry unordered and sort client-side so
  // Firestore stays primary instead of silently falling back.
  async function querySorted(collection, ownerOnly, limitN) {
    const base = ownerOnly
      ? db().collection(collection).where("ownerId", "==", state.ownerId)
      : db().collection(collection);
    try {
      return await base.orderBy("createdAt", "desc").limit(limitN).get();
    } catch (e) {
      const snap = await base.limit(200).get();
      const docs = snap.docs.slice().sort((a, b) => {
        const ta = a.data().createdAt && a.data().createdAt.toMillis ? a.data().createdAt.toMillis() : 0;
        const tb = b.data().createdAt && b.data().createdAt.toMillis ? b.data().createdAt.toMillis() : 0;
        return tb - ta;
      }).slice(0, limitN);
      return { docs };
    }
  }

  async function loadStats() {
    if (!state.ready) return null;
    const [statsDoc, recentSnap] = await Promise.all([
      db().collection("stats").doc("global").get(),
      querySorted("questions", false, 6)
    ]);
    const s = statsDoc.exists ? statsDoc.data() : {};
    const answered = s.answeredCount || 0;
    return {
      totalDocuments: s.totalDocuments || 0,
      totalQuestions: s.totalQuestions || 0,
      answeredCount: answered,
      avgConfidence: answered ? Math.round((s.confidenceSum || 0) / answered) : 0,
      recentQuestions: recentSnap.docs.map((d) => {
        const q = d.data();
        return { question: q.question, confidence: q.confidence, createdAt: q.createdAt && q.createdAt.toDate ? q.createdAt.toDate().toISOString() : null };
      })
    };
  }

  async function loadDocuments() {
    if (!state.ready) return null;
    const snap = await querySorted("documents", true, 30);
    return snap.docs.map((d) => {
      const r = d.data();
      return { id: d.id, title: r.title, type: r.type, chunkCount: r.chunkCount, text: r.text,
               createdAt: r.createdAt && r.createdAt.toDate ? r.createdAt.toDate().toISOString() : null };
    });
  }

  async function loadHistory() {
    if (!state.ready) return null;
    const snap = await querySorted("questions", true, 50);
    return snap.docs.map((d) => {
      const r = d.data();
      return { id: d.id, question: r.question, answer: r.answer, confidence: r.confidence,
               noAnswer: r.noAnswer, language: r.language,
               createdAt: r.createdAt && r.createdAt.toDate ? r.createdAt.toDate().toISOString() : null };
    });
  }

  // ---------- Auth UI ----------
  function updateAuthUI() {
    const btn = document.getElementById("authBtn");
    const label = document.getElementById("authState");
    if (label) {
      label.textContent = !configured
        ? "Guest mode (Firebase not configured yet)"
        : (state.user ? "Signed in as " + (state.user.displayName || state.user.email) : "Guest mode — sign in to sync history across devices");
    }
    if (btn) btn.textContent = state.user ? "Sign out" : "Sign in with Google";
  }

  async function toggleAuth() {
    if (!configured) { alert("Firebase is not configured yet. Paste your Firebase config in firebase-config.js — guest mode keeps working meanwhile."); return; }
    if (!state.ready) return;
    if (state.user) { await firebase.auth().signOut(); return; }
    const provider = new firebase.auth.GoogleAuthProvider();
    try { await firebase.auth().signInWithPopup(provider); }
    catch (e) { try { await firebase.auth().signInWithRedirect(provider); } catch (e2) {} }
  }

  window.FirebaseApp = {
    state, Notify, Mailer,
    init, toggleAuth, enablePush,
    saveDocument, logQuestion, loadStats, loadDocuments, loadHistory,
    isReady: () => state.ready,
    ownerId: () => state.ownerId,
    setEmail(email) { lsSet("campusrag_email", email); },
    setDigestOptIn(on) {
      lsSet("campusrag_digest_optin", Boolean(on));
      if (state.user) upsertUserProfile(state.user);
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("authBtn");
    if (btn) btn.addEventListener("click", toggleAuth);
    updateAuthUI();
  });
  init();
})();
