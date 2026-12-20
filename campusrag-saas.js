/* ============================================================
   CampusRAG Tutor — SaaS layer
   Plans · usage metering · feature gating · Cashfree checkout
   (UPI-first) · founder revenue dashboard.
   Payments run in TEST MODE until Cashfree live keys are added
   in Vercel env (CASHFREE_APP_ID / CASHFREE_SECRET_KEY).
   ============================================================ */
(function () {
  const $ = (id) => document.getElementById(id);
  const PLANS = {
    free: { name: "Free", monthly: 0, annual: 0, docs: 3, questions: 30, maxDocs: 1, features: {} },
    pro: { name: "Student Pro", monthly: 99, annual: 999, docs: null, questions: null, maxDocs: 1, features: { telugu: 1, voice: 1, emailReminders: 1, fullHistory: 1 } },
    classrep: { name: "Class Rep", monthly: 299, annual: 2999, docs: null, questions: null, maxDocs: 3, features: { telugu: 1, voice: 1, emailReminders: 1, fullHistory: 1, multiDoc: 1, shareAnswers: 1, priority: 1 } },
    institution: { name: "Institution", monthly: 4999, annual: 49999, docs: null, questions: null, maxDocs: 3, features: { telugu: 1, voice: 1, emailReminders: 1, fullHistory: 1, multiDoc: 1, shareAnswers: 1, priority: 1, institution: 1 } }
  };
  const ADMIN_EMAILS = ["sarabumanojkumar@gmail.com", "sharabumanoj123@gmail.com", "admin@kaizenqevents.click"];
  const state = {
    plan: "free", status: "active", cycle: null, periodEnd: null, source: "default",
    paymentsMode: "test", cycleToggle: "monthly",
    usage: { documentsUsed: 0, documentsLimit: 3, questionsUsed: 0, questionsLimit: 30 },
    docHashes: new Set(), tourPreview: false, loaded: false, pendingOrder: null
  };

  function lsGet(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch (e) { return f; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function monthKey() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
  function ownerId() {
    if (window.FirebaseApp && FirebaseApp.state && FirebaseApp.state.user) return FirebaseApp.state.user.uid;
    return lsGet("campusrag_client_id", "") || (window.Backend && Backend.clientId) || "guest";
  }
  function plan() { return PLANS[state.plan] || PLANS.free; }
  function canUse(feature) {
    if (state.tourPreview) return true;
    return Boolean(plan().features[feature]);
  }
  function toastSafe(msg) { if (window.toast) toast(msg); }

  /* ---------- Local usage mirror (works offline; server is source of truth) ---------- */
  function localUsage() {
    const mk = monthKey();
    let u = lsGet("campusrag_usage", null);
    if (!u || u.month !== mk) u = { month: mk, documents: [], questions: 0 };
    return u;
  }
  function saveLocalUsage(u) { lsSet("campusrag_usage", u); }
  function syncUsageUI() {
    const u = localUsage();
    state.usage.documentsUsed = Math.max(u.documents.length, state.usage.documentsUsed || 0);
    state.usage.questionsUsed = Math.max(u.questions, state.usage.questionsUsed || 0);
    const p = plan();
    state.usage.documentsLimit = p.docs; state.usage.questionsLimit = p.questions;
    renderPlanUI();
  }

  /* ---------- Server sync ---------- */
  async function api(path, options) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(path, Object.assign({ signal: ctrl.signal, headers: { "Content-Type": "application/json" } }, options || {}));
      return await res.json().catch(() => ({}));
    } finally { clearTimeout(t); }
  }

  async function loadSubscription() {
    try {
      const data = await api("/api/subscription?ownerId=" + encodeURIComponent(ownerId()));
      if (data && data.ok) {
        state.plan = data.subscription.plan;
        state.status = data.subscription.status;
        state.cycle = data.subscription.cycle;
        state.periodEnd = data.subscription.periodEnd;
        state.source = data.subscription.source;
        state.paymentsMode = data.paymentsMode;
        if (data.usage) {
          state.usage.documentsUsed = data.usage.documentsUsed;
          state.usage.questionsUsed = data.usage.questionsUsed;
        }
        state.loaded = true;
        syncFirestoreSubscription();
      }
    } catch (e) { /* local fallback below */ }
    const cached = lsGet("campusrag_plan", null);
    if (!state.loaded && cached && cached.ownerId === ownerId()) {
      state.plan = cached.plan; state.periodEnd = cached.periodEnd; state.source = cached.source;
    }
    syncUsageUI();
    renderPricing();
    renderAdminGate();
  }

  function syncFirestoreSubscription() {
    if (!window.FirebaseApp || !FirebaseApp.isReady()) return;
    try {
      const db = firebase.firestore();
      const sub = {
        plan: state.plan, status: state.status, cycle: state.cycle,
        periodEnd: state.periodEnd, source: state.source,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      db.collection("subscriptions").doc(ownerId()).set(sub, { merge: true }).catch(() => {});
      if (FirebaseApp.state.user) {
        db.collection("users").doc(FirebaseApp.state.user.uid).set({ plan: state.plan }, { merge: true }).catch(() => {});
      }
    } catch (e) {}
  }

  /* ---------- Guards (called from app code) ---------- */
  function currentDocHash() {
    try { const t = $("doc").value.trim(); return t.length >= 20 ? String(hash(t)) : null; } catch (e) { return null; }
  }
  function guardAsk() {
    const p = plan();
    const u = localUsage();
    const h = currentDocHash();
    if (h && !u.documents.includes(h) && p.docs !== null && u.documents.length >= p.docs) {
      showUpgrade("document-limit");
      setAnswerWarn("Free plan limit reached: " + p.docs + " documents per month. Upgrade to Student Pro for unlimited documents — or reload a document from your Library.");
      return false;
    }
    if (p.questions !== null && u.questions >= p.questions) {
      showUpgrade("question-limit");
      setAnswerWarn("Free plan limit reached: " + p.questions + " questions this month. Upgrade to Student Pro for unlimited questions.");
      return false;
    }
    return true;
  }
  function setAnswerWarn(msg) {
    const ans = $("answer"); if (!ans) return;
    ans.className = "answer warn"; ans.textContent = msg;
  }
  function recordQuestion() {
    const u = localUsage(); u.questions += 1; saveLocalUsage(u);
    const h = currentDocHash();
    if (h && !u.documents.includes(h)) { u.documents.push(h); saveLocalUsage(u); }
    syncUsageUI();
    api("/api/usage", { method: "POST", body: JSON.stringify({ ownerId: ownerId(), kind: "question", docHash: h }) })
      .then((d) => { if (d && d.usage) { state.usage.documentsUsed = d.usage.documentsUsed; state.usage.questionsUsed = d.usage.questionsUsed; renderPlanUI(); } })
      .catch(() => {});
    if (h) api("/api/usage", { method: "POST", body: JSON.stringify({ ownerId: ownerId(), kind: "document", docHash: h }) }).catch(() => {});
    mirrorUsageFirestore(u);
  }
  function registerDocument(hashVal) {
    const p = plan(); const u = localUsage();
    const h = String(hashVal);
    if (u.documents.includes(h)) return true;
    if (p.docs !== null && u.documents.length >= p.docs) { showUpgrade("document-limit"); return false; }
    u.documents.push(h); saveLocalUsage(u); syncUsageUI();
    api("/api/usage", { method: "POST", body: JSON.stringify({ ownerId: ownerId(), kind: "document", docHash: h }) }).catch(() => {});
    mirrorUsageFirestore(u);
    return true;
  }
  function mirrorUsageFirestore(u) {
    if (!window.FirebaseApp || !FirebaseApp.isReady()) return;
    try {
      firebase.firestore().collection("usage").doc(ownerId() + "_" + u.month).set({
        ownerId: ownerId(), month: u.month, documentsUsed: u.documents.length, questionsUsed: u.questions,
        plan: state.plan, updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true }).catch(() => {});
    } catch (e) {}
  }
  function guardFeature(feature, label) {
    if (canUse(feature)) return true;
    showUpgrade(feature);
    toastSafe("🔒 " + label + " is a Pro feature — see plans below");
    return false;
  }

  /* ---------- Plan UI ---------- */
  function fmtLimit(used, limit) { return limit === null ? used + " · Unlimited" : used + " / " + limit; }
  function renderPlanUI() {
    const badge = $("planBadge");
    if (badge) badge.textContent = "🎓 " + plan().name + (state.plan !== "free" ? " · Active" : "");
    const meter = $("usageMeter");
    if (meter) {
      const p = plan();
      meter.innerHTML = "📊 This month: Documents <b>" + fmtLimit(state.usage.documentsUsed, p.docs) + "</b> · Questions <b>" + fmtLimit(state.usage.questionsUsed, p.questions) + "</b>" +
        (state.plan === "free" ? ' · <a href="#pricing">Upgrade for unlimited →</a>' : "");
    }
    const modeChip = $("paymentsModeChip");
    if (modeChip) {
      modeChip.textContent = state.paymentsMode === "live" ? "🟢 Cashfree live payments · UPI first"
        : state.paymentsMode === "sandbox" ? "🟡 Cashfree SANDBOX — test payments only"
        : "🟡 TEST MODE — simulated UPI payments (Cashfree keys pending)";
    }
    const inst = $("institutionPanel");
    if (inst) inst.style.display = canUse("institution") ? "" : "none";
  }

  function priceFor(planId) {
    const p = PLANS[planId];
    return state.cycleToggle === "annual" ? p.annual : p.monthly;
  }
  function renderPricing() {
    const grid = $("pricingGrid"); if (!grid) return;
    const cards = [
      { id: "free", emoji: "🎓", points: ["3 documents / month", "30 questions / month", "Cited answers with sources", "Deadline alerts + calendar reminders", "Document library (this device)"] },
      { id: "pro", emoji: "⭐", badge: "Most popular", points: ["Unlimited documents & questions", "Telugu answers + voice questions", "Deadline email reminders (7-day & 1-day)", "Full history across devices", "Daily digest"] },
      { id: "classrep", emoji: "📣", points: ["Everything in Student Pro", "Ask across 3 documents together", "Share answers + receipt PDF for class groups", "Priority support from KaizenQ team"] },
      { id: "institution", emoji: "🏫", points: ["Everything in Class Rep", "Multi-user help-desk access", "Institution analytics dashboard", "Custom branding on answer cards", "Onboarding help for your college"] }
    ];
    grid.innerHTML = cards.map((c) => {
      const p = PLANS[c.id];
      const price = priceFor(c.id);
      const per = c.id === "free" ? "forever" : (state.cycleToggle === "annual" ? "/ year" : "/ month");
      const save = c.id !== "free" && state.cycleToggle === "annual" ? '<div class="small" style="color:#0f766e;font-weight:800">Save ₹' + (p.monthly * 12 - p.annual).toLocaleString("en-IN") + " vs monthly</div>" : "";
      const current = state.plan === c.id;
      const btn = current
        ? '<button class="btn btn-ghost" type="button" disabled>✓ Current plan</button>'
        : c.id === "free"
          ? '<button class="btn btn-ghost" type="button" data-plan="free">Stay free</button>'
          : '<button class="btn btn-primary" type="button" data-plan="' + c.id + '">Upgrade with UPI →</button>';
      return '<div class="card price-card' + (c.badge ? " price-hot" : "") + '">' +
        (c.badge ? '<span class="price-badge">' + c.badge + '</span>' : "") +
        "<h3>" + c.emoji + " " + p.name + "</h3>" +
        '<div class="price-num">₹' + price.toLocaleString("en-IN") + '<span class="small"> ' + per + "</span></div>" + save +
        "<ul class='price-list'>" + c.points.map((x) => "<li>✓ " + x + "</li>").join("") + "</ul>" + btn + "</div>";
    }).join("");
    grid.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.plan === "free") { document.getElementById("demo").scrollIntoView({ behavior: "smooth" }); return; }
      openCheckout(b.dataset.plan);
    }));
    const mt = $("cycleMonthly"), at = $("cycleAnnual");
    if (mt && at) { mt.classList.toggle("active", state.cycleToggle === "monthly"); at.classList.toggle("active", state.cycleToggle === "annual"); }
  }

  /* ---------- Upgrade prompt + checkout ---------- */
  const REASONS = {
    "document-limit": "You have used all 3 free documents this month. Student Pro gives unlimited documents.",
    "question-limit": "You have used all 30 free questions this month. Student Pro gives unlimited questions.",
    telugu: "Telugu answers are a Student Pro feature — perfect for students who prefer తెలుగు.",
    voice: "Voice questions are a Student Pro feature.",
    emailReminders: "Deadline email reminders (7 days & 1 day before) are a Student Pro feature. Browser alerts stay free.",
    multiDoc: "Asking across multiple documents is a Class Rep feature.",
    shareAnswers: "Sharing answers and receipt PDFs with your class group is a Class Rep feature."
  };
  function showUpgrade(reason) {
    const note = $("upgradeReason");
    if (note) note.textContent = REASONS[reason] || "Upgrade to unlock this feature.";
    const sec = $("pricing");
    if (sec) sec.scrollIntoView({ behavior: "smooth" });
  }

  function openCheckout(planId) {
    state.pendingOrder = { plan: planId, cycle: state.cycleToggle };
    const p = PLANS[planId];
    $("checkoutTitle").textContent = "Upgrade to " + p.name;
    $("checkoutAmount").innerHTML = "₹" + priceFor(planId).toLocaleString("en-IN") + " <span class='small'>" + (state.cycleToggle === "annual" ? "for 1 year" : "for 1 month") + (planId === "institution" ? " + one-time setup ₹9,999 (first purchase only, OTS model)" : "") + " · UPI, cards, netbanking via Cashfree</span>";
    $("checkoutMode").textContent = state.paymentsMode === "live" ? "Secure payment by Cashfree · UPI first"
      : state.paymentsMode === "sandbox" ? "Cashfree SANDBOX — use test UPI, no real money moves"
      : "TEST MODE — Cashfree keys pending; this simulates a UPI payment end-to-end";
    const user = window.FirebaseApp && FirebaseApp.state.user;
    if (user && user.email) $("coEmail").value = user.email;
    else if (!$("coEmail").value) $("coEmail").value = lsGet("campusrag_email", "") || "";
    if (user && user.displayName && !$("coName").value) $("coName").value = user.displayName;
    $("checkoutStep1").style.display = "";
    $("checkoutStep2").style.display = "none";
    $("checkoutModal").classList.add("show");
  }
  function closeCheckout() { $("checkoutModal").classList.remove("show"); }

  async function startPayment() {
    const pending = state.pendingOrder; if (!pending) return;
    const name = $("coName").value.trim() || "Student";
    const email = $("coEmail").value.trim();
    const phone = $("coPhone").value.replace(/\D/g, "").slice(-10);
    const msg = $("checkoutMsg");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = "Please enter a valid email for the receipt."; return; }
    if (phone.length !== 10) { msg.textContent = "Please enter a valid 10-digit mobile number (needed for UPI)."; return; }
    msg.textContent = "Creating secure Cashfree order…";
    $("payBtn").disabled = true;
    const data = await api("/api/create-order", {
      method: "POST",
      body: JSON.stringify({ ownerId: ownerId(), plan: pending.plan, cycle: pending.cycle, customer: { name, email, phone } })
    }).catch(() => null);
    $("payBtn").disabled = false;
    if (!data || !data.ok) { msg.textContent = (data && data.error) || "Could not create the order. Please try again."; return; }
    state.pendingOrder.orderId = data.orderId;
    state.pendingOrder.mode = data.mode;
    if (data.mode === "test") {
      $("checkoutStep1").style.display = "none";
      $("checkoutStep2").style.display = "";
      $("testUpiLabel").textContent = "Pay ₹" + data.amount.toLocaleString("en-IN") + " to campusrag@upi (TEST MODE simulation)";
      msg.textContent = "";
      return;
    }
    // Cashfree JS checkout (UPI shown first by Cashfree for Indian customers)
    try {
      const cashfree = Cashfree({ mode: data.mode === "production" ? "production" : "sandbox" });
      const result = await cashfree.checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: "_modal" });
      if (result && result.error) { msg.textContent = "Payment window closed: " + (result.error.message || "payment not completed") + ". You can retry safely."; return; }
      msg.textContent = "Payment done — verifying with Cashfree…";
      await verifyPayment(false);
    } catch (e) {
      msg.textContent = "Payment window could not open. Tap Verify if you already paid, or try again.";
      $("verifyBtn").style.display = "";
    }
  }

  async function verifyPayment(testPaid) {
    const pending = state.pendingOrder; if (!pending || !pending.orderId) return;
    const msg = $("checkoutMsg");
    msg.textContent = "Verifying payment…";
    const data = await api("/api/verify-payment", {
      method: "POST",
      body: JSON.stringify({ orderId: pending.orderId, ownerId: ownerId(), testPaid: Boolean(testPaid) })
    }).catch(() => null);
    if (data && data.ok) {
      state.plan = data.plan.id; state.status = "active"; state.source = data.mode === "test" ? "test-mode" : "cashfree";
      state.periodEnd = data.subscription && data.subscription.periodEnd;
      lsSet("campusrag_plan", { ownerId: ownerId(), plan: state.plan, periodEnd: state.periodEnd, source: state.source });
      syncFirestoreSubscription();
      renderPricing(); renderPlanUI(); renderAdminGate();
      msg.innerHTML = "🎉 <b>" + data.plan.name + " activated!</b> " + (data.mode === "test" ? "(TEST MODE — no money moved. Real payments start after Cashfree live keys.)" : "Receipt sent by Cashfree to your email.");
      toastSafe("🎉 " + data.plan.name + " active — enjoy unlimited CampusRAG!");
      setTimeout(closeCheckout, 2600);
      loadSubscription();
    } else {
      msg.textContent = (data && data.error) || "Verification pending. If you paid, wait a few seconds and tap Verify again — your plan activates automatically via webhook too.";
      $("verifyBtn").style.display = "";
    }
  }

  /* ---------- Founder revenue dashboard ---------- */
  function isAdmin() {
    const user = window.FirebaseApp && FirebaseApp.state.user;
    return Boolean(user && user.email && ADMIN_EMAILS.includes(String(user.email).toLowerCase()));
  }
  function renderAdminGate() {
    const gate = $("adminGate"), panel = $("adminPanel");
    if (!gate || !panel) return;
    if (isAdmin()) { gate.style.display = "none"; panel.style.display = ""; loadAdminStats(); }
    else { gate.style.display = ""; panel.style.display = "none"; }
  }
  async function loadAdminStats() {
    const user = FirebaseApp.state.user;
    const box = $("adminStats");
    box.innerHTML = '<p class="small">Loading real revenue data from the database…</p>';
    try {
      const res = await fetch("/api/admin-stats", { headers: { "x-admin-email": user.email } });
      const d = await res.json();
      if (!d.ok) { box.innerHTML = '<p class="small">' + (d.error || "Could not load.") + "</p>"; return; }
      const dist = d.planDistribution;
      box.innerHTML =
        '<div class="stats" style="margin:0 0 14px">' +
        '<div class="stat-card"><div class="n">' + d.totalUsers + '</div><div class="l">Total users</div></div>' +
        '<div class="stat-card"><div class="n">' + d.activeSubscribers + '</div><div class="l">Paying subscribers</div></div>' +
        '<div class="stat-card"><div class="n">₹' + d.mrrEstimate.toLocaleString("en-IN") + '</div><div class="l">MRR (monthly revenue est.)</div></div>' +
        '<div class="stat-card"><div class="n">₹' + d.arrEstimate.toLocaleString("en-IN") + '</div><div class="l">ARR run-rate</div></div></div>' +
        '<p class="small"><b>Plan distribution:</b> Free ' + dist.free + " · Student Pro " + dist.pro + " · Class Rep " + dist.classrep + " · Institution " + dist.institution + "<br>" +
        "<b>Real MRR:</b> ₹" + d.mrrReal.toLocaleString("en-IN") + " · <b>Test-mode MRR (not real money):</b> ₹" + d.mrrFromTestMode.toLocaleString("en-IN") + " · <b>OTS setup-fee revenue:</b> ₹" + (d.setupFeeRevenue || 0).toLocaleString("en-IN") + " · Payments mode: <b>" + d.paymentsMode + "</b><br>" +
        "<b>This month:</b> " + d.thisMonth.activeUsers + " active users · " + d.thisMonth.documents + " documents · " + d.thisMonth.questions + " questions</p>" +
        (d.satisfaction ? '<p class="small"><b>💚 Customer satisfaction:</b> ' + (d.satisfaction.satisfactionScore === null ? "no ratings yet" : d.satisfaction.satisfactionScore + "% positive (" + d.satisfaction.totalFeedback + " ratings)") +
          " · <b>Helpfulness:</b> " + (d.satisfaction.npsAverage === null ? "no surveys yet" : d.satisfaction.npsAverage + "★ (" + d.satisfaction.npsCount + " surveys)") +
          " · <b>Wrong-answer reports:</b> " + d.satisfaction.openReports + "</p>" +
          (d.satisfaction.recentReports && d.satisfaction.recentReports.length ? "<label>Latest reports to review</label>" + d.satisfaction.recentReports.map((r) => '<div class="recent-q">🚩 ' + (r.question || "") + (r.comment ? " — “" + r.comment + "”" : "") + "</div>").join("") : "") : "") +
        "<label>Recent upgrades</label>" +
        (d.recentUpgrades.length ? d.recentUpgrades.map((u) => '<div class="recent-q">⬆️ ' + PLANS[u.plan].name + " (" + u.cycle + ") · ₹" + Number(u.amount).toLocaleString("en-IN") + " · " + u.source + " · " + new Date(u.at).toLocaleString("en-IN") + "</div>").join("") : '<p class="small">No upgrades yet — share the app with KaizenQ students to get the first subscribers.</p>');
    } catch (e) { box.innerHTML = '<p class="small">Could not load revenue data right now.</p>'; }
  }

  /* ---------- Institution branding (Institution plan) ---------- */
  function applyInstitutionBranding() {
    const name = lsGet("campusrag_institution_name", "");
    const chip = $("institutionChip");
    if (chip) { chip.textContent = name ? "🏫 " + name : ""; chip.style.display = name && canUse("institution") ? "" : "none"; }
  }

  /* ---------- Customer satisfaction: feedback, reports, NPS survey ---------- */
  let _fbRating = 0, _fbKind = "thumbs", _lastAnswerSeen = null;
  async function sendFeedback(payload) {
    const body = Object.assign({ ownerId: ownerId(), plan: state.plan }, payload);
    let ok = false;
    try { const d = await api("/api/feedback", { method: "POST", body: JSON.stringify(body) }); ok = Boolean(d && d.ok); } catch (e) {}
    if (window.FirebaseApp && FirebaseApp.isReady()) {
      try {
        await firebase.firestore().collection(payload.kind === "nps" ? "nps" : "feedback").add(Object.assign({}, body, {
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }));
        ok = true;
      } catch (e) {}
    }
    return ok;
  }
  function currentResult() { return typeof lastResult !== "undefined" ? lastResult : null; }
  function answerContext() {
    const r = currentResult();
    if (!r) return {};
    return {
      question: r.q || "",
      answer: r.noAnswer ? "This document does not mention that." : (r.answerText || ""),
      confidence: r.confidence || 0
    };
  }
  function onAnswerShown() {
    const r = currentResult();
    if (!r || r === _lastAnswerSeen) return;
    const lastResult = r;
    _lastAnswerSeen = lastResult;
    const box = $("feedbackBox");
    if (box) {
      box.style.display = "";
      $("fbCommentRow").style.display = "none";
      $("fbMsg").textContent = "";
      _fbRating = 0; _fbKind = "thumbs";
    }
    // NPS-style survey after the 5th answer (once per 30 days)
    const count = lsGet("campusrag_answer_count", 0) + 1;
    lsSet("campusrag_answer_count", count);
    const lastSurvey = lsGet("campusrag_survey_at", 0);
    if (count >= 5 && Date.now() - lastSurvey > 30 * 86400000) {
      const sb = $("surveyBox"); if (sb) sb.style.display = "";
    }
  }
  function wireSatisfaction() {
    const up = $("fbUp"), down = $("fbDown"), report = $("fbReport"), send = $("fbSend");
    if (!up) return;
    up.addEventListener("click", async () => {
      _fbRating = 1; _fbKind = "thumbs";
      const ok = await sendFeedback(Object.assign({ kind: "thumbs", rating: 1 }, answerContext()));
      $("fbMsg").textContent = ok ? "✅ Thank you! Glad it helped." : "Thanks! (saved on this device)";
      $("fbCommentRow").style.display = ""; $("fbSend").textContent = "Add a comment (optional)";
    });
    down.addEventListener("click", () => {
      _fbRating = -1; _fbKind = "thumbs";
      $("fbCommentRow").style.display = "";
      $("fbMsg").textContent = "Sorry about that — tell us what was missing and we will fix it.";
      $("fbSend").textContent = "Send feedback";
    });
    report.addEventListener("click", () => {
      _fbKind = "report"; _fbRating = -1;
      $("fbCommentRow").style.display = "";
      $("fbMsg").textContent = "Your report goes to our review queue with the question and sources attached.";
      $("fbSend").textContent = "Send report";
      $("fbComment").focus();
    });
    send.addEventListener("click", async () => {
      const comment = $("fbComment").value.trim();
      const ok = await sendFeedback(Object.assign({ kind: _fbKind, rating: _fbRating, comment }, answerContext()));
      $("fbMsg").textContent = ok ? (_fbKind === "report" ? "✅ Report received — we review every report. Thank you." : "✅ Feedback saved. Thank you!") : "Could not save right now — please try again.";
      if (ok) $("fbComment").value = "";
    });
    const stars = $("surveyStars");
    if (stars) stars.querySelectorAll("[data-stars]").forEach((b) => b.addEventListener("click", async () => {
      const ok = await sendFeedback({ kind: "nps", stars: Number(b.dataset.stars) });
      lsSet("campusrag_survey_at", Date.now());
      $("surveyMsg").textContent = ok ? "✅ Thank you for " + b.dataset.stars + "★ — your rating shapes our roadmap." : "Thank you!";
      setTimeout(() => { $("surveyBox").style.display = "none"; }, 1600);
    }));
    const skip = $("surveySkip");
    if (skip) skip.addEventListener("click", () => { lsSet("campusrag_survey_at", Date.now()); $("surveyBox").style.display = "none"; });
    // Show feedback after every fresh answer
    if (window.renderAnswer && !window.renderAnswer._saasWrapped) {
      const orig = window.renderAnswer;
      window.renderAnswer = function () { orig(); onAnswerShown(); };
      window.renderAnswer._saasWrapped = true;
    }
  }

  /* ---------- Testimonials (real feedback data only) ---------- */
  async function renderTestimonials() {
    const box = $("testimonials"); if (!box) return;
    try {
      const res = await fetch("/api/stats");
      const d = await res.json();
      const s = d && d.satisfaction;
      if (!s || (!s.ratings && !s.surveys)) {
        box.innerHTML = '<p class="sub">CampusRAG Tutor just launched — be our first reviewer. Ask a question above, tap 👍, and your words can appear here. We publish only real student feedback, never invented testimonials.</p><a class="btn btn-ghost btn-small" href="#demo">Try the demo</a>';
        return;
      }
      const head = '<p class="sub">' +
        (s.score !== null ? "<b>" + s.score + "%</b> of " + s.ratings + " rated answers were helpful" : "") +
        (s.stars !== null ? " · <b>" + s.stars + "★</b> average helpfulness (" + s.surveys + " surveys)" : "") + "</p>";
      const quotes = (s.quotes || []).map((q) =>
        '<div class="source">“' + String(q.comment).replace(/</g, "&lt;") + '”<br><span class="small">— CampusRAG student (' + (PLANS[q.plan] ? PLANS[q.plan].name : "Free") + " plan)</span></div>").join("");
      box.innerHTML = head + (quotes || '<p class="small">Ratings are live above — written reviews will appear here as students share them.</p>');
    } catch (e) {
      box.innerHTML = '<p class="sub">Student feedback loads here from our live database. Ask a question and rate the answer to be featured.</p>';
    }
  }

  /* ---------- First-time onboarding (succeed in 60 seconds) ---------- */
  function wireOnboarding() {
    const card = $("onboardingCard"); if (!card) return;
    const seen = lsGet("campusrag_onboarded", false);
    if (!seen) {
      card.style.display = "";
      try {
        if (!$("doc").value.trim() && typeof SAMPLE !== "undefined") { $("doc").value = SAMPLE; if (typeof analyzeDocument === "function") analyzeDocument(); }
      } catch (e) {}
    }
    const dismiss = $("onboardDismiss");
    if (dismiss) dismiss.addEventListener("click", () => { lsSet("campusrag_onboarded", true); card.style.display = "none"; });
    const tour = $("onboardTourBtn");
    if (tour) tour.addEventListener("click", () => { lsSet("campusrag_onboarded", true); card.style.display = "none"; const tb = $("tourBtn"); if (tb) tb.click(); });
  }

  /* ---------- Wire up ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    const mt = $("cycleMonthly"), at = $("cycleAnnual");
    if (mt) mt.addEventListener("click", () => { state.cycleToggle = "monthly"; renderPricing(); });
    if (at) at.addEventListener("click", () => { state.cycleToggle = "annual"; renderPricing(); });
    const pay = $("payBtn"); if (pay) pay.addEventListener("click", startPayment);
    const tp = $("testPayBtn"); if (tp) tp.addEventListener("click", async () => {
      $("testPayBtn").disabled = true;
      $("testPayBtn").textContent = "Processing UPI…";
      await new Promise((r) => setTimeout(r, 1400));
      $("testPayBtn").disabled = false; $("testPayBtn").textContent = "Pay now (TEST)";
      verifyPayment(true);
    });
    const vb = $("verifyBtn"); if (vb) vb.addEventListener("click", () => verifyPayment(false));
    const cb = $("checkoutClose"); if (cb) cb.addEventListener("click", closeCheckout);
    const modal = $("checkoutModal");
    if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeCheckout(); });
    const tourBtn = $("tourBtn");
    if (tourBtn) tourBtn.addEventListener("click", () => { state.tourPreview = true; });
    const tourBox = $("tourBox");
    if (tourBox && window.MutationObserver) {
      new MutationObserver(() => { if (!tourBox.classList.contains("show")) state.tourPreview = false; }).observe(tourBox, { attributes: true, attributeFilter: ["class"] });
    }
    const instSave = $("institutionSave");
    if (instSave) instSave.addEventListener("click", () => {
      lsSet("campusrag_institution_name", $("institutionName").value.trim());
      lsSet("campusrag_institution_team", $("institutionTeam").value.trim());
      applyInstitutionBranding();
      toastSafe("🏫 Institution branding saved — it now appears on answer cards");
    });
    const refresh = $("adminRefresh"); if (refresh) refresh.addEventListener("click", loadAdminStats);
    // Return from Cashfree redirect checkout
    const params = new URLSearchParams(location.search);
    if (params.get("payment") === "return" && params.get("order_id")) {
      state.pendingOrder = { orderId: params.get("order_id") };
      $("checkoutModal").classList.add("show");
      verifyPayment(false);
      history.replaceState({}, "", location.pathname);
    }
    loadSubscription();
    applyInstitutionBranding();
    wireSatisfaction();
    wireOnboarding();
    renderTestimonials();
  });
  document.addEventListener("campusrag-auth", () => { loadSubscription(); });

  window.SaaS = {
    state, canUse, guardAsk, recordQuestion, registerDocument, guardFeature,
    showUpgrade, openCheckout, loadSubscription, planName: () => plan().name,
    historyLimit: () => (canUse("fullHistory") ? 50 : 5)
  };
})();
