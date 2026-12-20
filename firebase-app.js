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
      // Perf: the EmailJS SDK loads lazily here, only when real keys exist
      // (it is not a static script tag any more).
      const ej = window.CAMPUSRAG_EMAILJS_CONFIG || {};
      const tpl = ej.templates && ej.templates[kind];
      if (!window.emailjs && ej.publicKey && !String(ej.publicKey).startsWith("REPLACE_")) {
        await new Promise((resolve) => {
          const s = document.createElement("script");
          s.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4.4.1/dist/email.min.js";
          s.onload = resolve; s.onerror = resolve;
          document.head.appendChild(s);
        });
      }
      if (window.emailjs && ej.publicKey && !String(ej.publicKey).startsWith("REPLACE_") && tpl && !String(tpl).startsWith("REPLACE_")) {
        try { await emailjs.send(ej.serviceId, tpl, payload, ej.publicKey); return { status: "sent", provider: "emailjs" }; } catch (e) { /* queue below */ }
      }
      // 3) Direct Firestore outbox write — queued, delivered once a provider connects.
      if (state.firestoreReady) {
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
  // Auth-first readiness (2026-12-20 fix): sign-in must work even when
  // Firestore is slow/quota-exhausted or a CDN script fails. The SDK is
  // loaded from jsDelivr with a gstatic fallback, so sign-in no longer depends on a
  // single CDN; the loader falls back across jsDelivr and gstatic. `state.ready` means AUTH is ready; Firestore has its
  // own flag and every Firestore call is guarded by it.
  function authLog() { try { console.info.apply(console, ["[CampusRAG Auth]"].concat([].slice.call(arguments))); } catch (e) {} }
  function authErrLog(e) { try { console.error("[CampusRAG Auth]", (e && e.code) || "", (e && e.message) || e); } catch (x) {} }
  let readyResolve = null;
  const readyPromise = new Promise((r) => { readyResolve = r; });
  let initStarted = false;
  let sdkLoadPromise = null;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = false;
      s.onload = resolve; s.onerror = () => reject(new Error("script load failed: " + src));
      document.head.appendChild(s);
    });
  }
  const SDK_SETS = [
    ["https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-app-compat.js", "https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-auth-compat.js", "https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-firestore-compat.js"],
    ["https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js", "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js", "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"]
  ];
  const authSdkReady = () => typeof firebase !== "undefined" && firebase.initializeApp && firebase.auth;
  async function loadSdk() {
    if (authSdkReady()) return true;
    if (!sdkLoadPromise) {
      sdkLoadPromise = (async () => {
        // Brief grace period: the deferred self-hosted tags usually land first.
        for (let i = 0; i < 12 && !authSdkReady(); i++) await new Promise((r) => setTimeout(r, 250));
        for (const set of SDK_SETS) {
          if (authSdkReady()) break;
          try {
            authLog("loading SDK from", set[0]);
            for (const src of set) { if (!authSdkReady() || src.indexOf("firestore") !== -1) await loadScript(src).catch(() => {}); }
          } catch (e) { authErrLog(e); }
        }
        return authSdkReady();
      })();
    }
    return sdkLoadPromise;
  }
  async function ensureReady(timeoutMs) {
    if (state.ready) return true;
    if (!configured) return false;
    if (!initStarted) init();
    const timeout = timeoutMs || 15000;
    await Promise.race([readyPromise, new Promise((r) => setTimeout(r, timeout))]);
    if (!state.ready) { initStarted = false; sdkLoadPromise = null; await init(); }
    return state.ready;
  }
  async function init() {
    if (initStarted && state.ready) return;
    initStarted = true;
    if (!configured) { updateAuthUI(); readyResolve(false); return; }
    const ok = await loadSdk();
    if (!ok) {
      state.lastAuthError = "Sign-in could not load. Please check your connection and tap Try again.";
      authErrLog(new Error("Firebase SDK failed to load from all sources"));
      updateAuthUI(); readyResolve(false); return;
    }
    try {
      if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(cfg);
      state.ready = true;
      state.firestoreReady = typeof firebase.firestore === "function";
      readyResolve(true);
      authLog("ready (authDomain:", cfg.authDomain + ", firestore:", state.firestoreReady + ")");
      firebase.auth().getRedirectResult().then((result) => {
        if (result && result.user) { state.user = result.user; authLog("redirect sign-in completed"); }
      }).catch((e) => {
        authErrLog(e);
        state.lastAuthError = friendlyAuthError(e);
      });
      firebase.auth().onAuthStateChanged(async (user) => {
        state.user = user;
        state.ownerId = user ? user.uid : guestId();
        updateAuthUI();
        if (user) {
          authLog("signed in:", user.email || user.uid);
          await upsertUserProfile(user);
          if (!ls("campusrag_welcomed_" + user.uid, false)) {
            Mailer.welcome(user.displayName || "Student");
            lsSet("campusrag_welcomed_" + user.uid, true);
          }
        }
        document.dispatchEvent(new CustomEvent("campusrag-auth", { detail: { user } }));
      });
      if (typeof Notification !== "undefined" && Notification.permission === "granted") initMessaging();
    } catch (e) {
      authErrLog(e);
      state.ready = false;
      state.lastAuthError = friendlyAuthError(e);
      updateAuthUI(); readyResolve(false);
    }
  }

  async function upsertUserProfile(user) {
    if (!state.firestoreReady) return;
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
  // Perf: firebase-messaging-compat (~38 KB) is no longer a static script
  // tag. It loads lazily, only for users who already granted notification
  // permission (auto-init below) or when push is explicitly enabled.
  let messagingSdkPromise = null;
  function loadMessagingSdk() {
    if (typeof firebase !== "undefined" && firebase.messaging) return Promise.resolve();
    if (!messagingSdkPromise) {
      messagingSdkPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-messaging-compat.js";
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return messagingSdkPromise;
  }
  async function initMessaging() {
    if (!("serviceWorker" in navigator)) return;
    try { await loadMessagingSdk(); } catch (e) { return; }
    if (typeof firebase.messaging === "undefined") return;
    if (state.messaging) return;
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
    await initMessaging();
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
    if (!state.firestoreReady) return null;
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
    if (!state.firestoreReady) return null;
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
    if (!state.firestoreReady) return null;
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
    if (!state.firestoreReady) return null;
    const snap = await querySorted("documents", true, 30);
    return snap.docs.map((d) => {
      const r = d.data();
      return { id: d.id, title: r.title, type: r.type, chunkCount: r.chunkCount, text: r.text,
               createdAt: r.createdAt && r.createdAt.toDate ? r.createdAt.toDate().toISOString() : null };
    });
  }

  async function loadHistory() {
    if (!state.firestoreReady) return null;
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
    if (btn) btn.textContent = state.user ? ("👤 " + ((state.user.displayName || state.user.email || "Account").split(" ")[0]) + " ▾") : "Access Portal";
  }

  async function signInGoogle() {
    if (!configured) return { ok: false, error: "Sign-in is not configured yet." };
    // Fast path: auth already ready → open the popup inside the click's
    // user-activation window so Chrome never treats it as unsolicited.
    if (!state.ready) {
      authLog("sign-in requested before ready; waiting for SDK…");
      if (!(await ensureReady())) return { ok: false, error: state.lastAuthError || "Sign-in could not load. Please check your connection and tap Try again.", code: "sdk-load-failed" };
    }
    const provider = new firebase.auth.GoogleAuthProvider();
    if (provider.setCustomParameters) provider.setCustomParameters({ prompt: "select_account" });
    try {
      authLog("opening Google popup…");
      await firebase.auth().signInWithPopup(provider);
      authLog("popup sign-in succeeded");
      return { ok: true };
    } catch (e) {
      const code = (e && e.code) || "";
      authErrLog(e);
      if (code.indexOf("popup-closed") !== -1 || code.indexOf("cancelled-popup") !== -1) {
        return { ok: false, error: "The Google window was closed before finishing. Tap Continue with Google to try again.", code };
      }
      if (code.indexOf("unauthorized-domain") !== -1) {
        return { ok: false, error: "This domain is not authorized for sign-in yet (" + location.hostname + "). Please tell support — error auth/unauthorized-domain.", code };
      }
      // Popup blocked or result could not be delivered: redirect flow
      // (completed by getRedirectResult on return).
      try {
        authLog("popup failed (" + code + "); falling back to redirect…");
        await firebase.auth().signInWithRedirect(provider);
        return { ok: true };
      } catch (e2) {
        authErrLog(e2);
        return { ok: false, error: friendlyAuthError(e2), code: (e2 && e2.code) || code };
      }
    }
  }
  async function signInEmail(email, password) {
    if (!configured) return { ok: false, error: "Sign-in is not configured yet." };
    if (!(await ensureReady())) return { ok: false, error: state.lastAuthError || "Sign-in could not load. Please check your connection and tap Try again.", code: "sdk-load-failed" };
    try { await firebase.auth().signInWithEmailAndPassword(email, password); return { ok: true }; }
    catch (e) { authErrLog(e); return { ok: false, error: friendlyAuthError(e), code: (e && e.code) || "" }; }
  }
  async function signUpEmail(name, email, password) {
    if (!configured) return { ok: false, error: "Sign-up is not configured yet." };
    if (!(await ensureReady())) return { ok: false, error: state.lastAuthError || "Sign-up could not load. Please check your connection and tap Try again.", code: "sdk-load-failed" };
    try {
      const cred = await firebase.auth().createUserWithEmailAndPassword(email, password);
      if (name) { try { await cred.user.updateProfile({ displayName: name }); } catch (e) {} }
      return { ok: true };
    } catch (e) { authErrLog(e); return { ok: false, error: friendlyAuthError(e), code: (e && e.code) || "" }; }
  }
  function friendlyAuthError(e) {
    const c = (e && e.code) || "";
    if (c.indexOf("wrong-password") !== -1 || c.indexOf("invalid-credential") !== -1) return "Wrong email or password. Please check and try again.";
    if (c.indexOf("user-not-found") !== -1) return "No account with this email. Use Sign Up to create one.";
    if (c.indexOf("email-already-in-use") !== -1) return "This email already has an account. Use Sign In.";
    if (c.indexOf("weak-password") !== -1) return "Password is too weak — use at least 6 characters.";
    if (c.indexOf("invalid-email") !== -1) return "Please enter a valid email address.";
    if (c.indexOf("too-many-requests") !== -1) return "Too many tries. Please wait a few minutes.";
    if (c.indexOf("network-request-failed") !== -1) return "Network problem while signing in. Check your connection and tap Try again.";
    if (c.indexOf("unauthorized-domain") !== -1) return "This domain is not authorized for sign-in yet. Please tell support — error auth/unauthorized-domain.";
    if (c.indexOf("operation-not-allowed") !== -1) return "This sign-in method is not enabled yet. Please tell support — error auth/operation-not-allowed.";
    if (c.indexOf("popup-blocked") !== -1) return "Your browser blocked the Google window. Allow popups for this site, or tap again to use the redirect sign-in.";
    const base = (e && e.message) || "Something went wrong. Please try again.";
    return c ? base + " (" + c + ")" : base;
  }
  async function signOutUser() { if (state.ready) { try { await firebase.auth().signOut(); } catch (e) {} } }
  async function toggleAuth() {
    if (!configured) { alert("Firebase is not configured yet. Paste your Firebase config in firebase-config.js — guest mode keeps working meanwhile."); return; }
    if (!(await ensureReady())) return;
    if (state.user) { await firebase.auth().signOut(); return; }
    const provider = new firebase.auth.GoogleAuthProvider();
    try { await firebase.auth().signInWithPopup(provider); }
    catch (e) { try { await firebase.auth().signInWithRedirect(provider); } catch (e2) {} }
  }

  window.FirebaseApp = {
    state, Notify, Mailer,
    init, ensureReady, toggleAuth, signInGoogle, signInEmail, signUpEmail, signOutUser, enablePush,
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
    if (btn) btn.addEventListener("click", function(){ if (window.__openAccessPortal) window.__openAccessPortal(); else toggleAuth(); });
    updateAuthUI();
  });
  init();
})();
