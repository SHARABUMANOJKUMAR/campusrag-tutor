/* CampusRAG Tutor — home page glue (perf split, 2026-12-20).
   The landing page used to load the full Tutor engine just for the
   demo-booking form and the tour button. This file carries only those
   two bindings; the RAG engine (campusrag-app*.js + upgrade) now loads
   only on /app. Behaviour mirrors the original app2 lead-form handler. */
(function () {
  "use strict";

  // 60-second tour: the tour demos live Tutor elements, so run it on /app.
  var tourBtn = document.getElementById("tourBtn");
  if (tourBtn) tourBtn.addEventListener("click", function () { location.href = "/app?tour=1"; });

  // Demo booking → CRM lead intake
  var btn = document.getElementById("leadSubmitBtn");
  if (!btn) return;
  btn.addEventListener("click", async function () {
    var msg = document.getElementById("leadMsg");
    function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ""; }
    var body = {
      name: val("leadName"),
      phone: val("leadPhone"),
      email: val("leadEmail"),
      type: (document.getElementById("leadType") || {}).value || "",
      keyword: (document.getElementById("leadKeyword") || {}).value || "",
      hp: (document.getElementById("leadHp") || {}).value || "",
      formTs: window.__leadFormTs || 0,
      source: "demo-booking-form"
    };
    if (!body.name || (!body.phone && !body.email)) { msg.textContent = "Please add your name and a WhatsApp number or email."; return; }
    btn.disabled = true; msg.textContent = "Booking your demo…";
    try {
      var res = await fetch("/api/crm?action=intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      var d = await res.json().catch(function () { return {}; });
      if (d.ok) { document.dispatchEvent(new CustomEvent("campusrag-success")); msg.textContent = "✅ Demo booked! Our team will reply within 1 working hour on WhatsApp."; }
      else if (d.queued) msg.textContent = "📥 You're offline — your demo request is queued and will send automatically when you reconnect.";
      else msg.textContent = "⚠️ " + (d.error || "Could not book right now. WhatsApp us: DEMO to +91 79814 31094.");
    } catch (e) {
      if (window.CampusRT) { CampusRT.queueAction({ type: "api-post", url: "/api/crm?action=intake", body: body }); msg.textContent = "📥 Offline — demo request queued, will sync automatically."; }
      else msg.textContent = "⚠️ Network issue — WhatsApp us: DEMO to +91 79814 31094.";
    }
    btn.disabled = false;
  });
})();
