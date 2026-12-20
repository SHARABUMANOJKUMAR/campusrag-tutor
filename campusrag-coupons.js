/* CampusRAG Coupons & Offers — client UI (2026-12-20).
   - Offers banner on Home + Pricing (dismissible, scheduled by server).
   - Coupon box inside the checkout modal + on the Pricing page.
   - The server always recomputes prices; this file only sends the code. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var applied = null; // { code, summary, discount, final, base }
  try { applied = JSON.parse(localStorage.getItem("cr_coupon_applied") || "null"); } catch (e) { applied = null; }

  function ownerId() {
    try {
      var s = JSON.parse(localStorage.getItem("campusrag_plan") || "null");
      if (s && s.ownerId) return s.ownerId;
    } catch (e) {}
    var id = localStorage.getItem("cr_owner_id") || "";
    return id;
  }
  function saveApplied() {
    try {
      if (applied) localStorage.setItem("cr_coupon_applied", JSON.stringify(applied));
      else localStorage.removeItem("cr_coupon_applied");
    } catch (e) {}
  }
  window.CRCoupon = {
    code: function () { return applied ? applied.code : ""; },
    applied: function () { return applied; },
    clear: function () { applied = null; saveApplied(); renderCheckoutCoupon(); },
    validate: validate
  };

  async function validate(code, planId, cycle) {
    var r;
    try {
      r = await fetch("/api/coupon?action=validate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code, plan: planId, cycle: cycle || "monthly", ownerId: ownerId(), email: ($("coEmail") ? $("coEmail").value.trim() : "") })
      });
    } catch (e) {
      return { ok: false, error: "We couldn't reach the coupon service. Check your connection and try again — your price is unchanged." };
    }
    var d = await r.json().catch(function () { return {}; });
    if (d.ok) {
      applied = { code: d.code, summary: d.summary, discount: d.discount, final: d.final, base: d.base, plan: planId, cycle: cycle || "monthly" };
      saveApplied();
    }
    return d;
  }

  /* ---------- Offers banner (Home + Pricing) ---------- */
  function dismissKey(offer) { return "cr_offer_dismissed_" + offer.code + "_" + (offer.endsAt || "open"); }
  async function loadOffers() {
    var host = $("offersBanner");
    if (!host) return;
    try {
      var r = await fetch("/api/coupon?action=offers");
      var d = await r.json().catch(function () { return {}; });
      if (!d.ok || !d.offers || !d.offers.length) { host.style.display = "none"; return; }
      var visible = d.offers.filter(function (o) { return !localStorage.getItem(dismissKey(o)); });
      if (!visible.length) { host.style.display = "none"; return; }
      host.innerHTML = visible.map(function (o) {
        var ends = o.endsAt ? " · Ends " + new Date(o.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
        return '<div class="offer-banner" role="region" aria-label="Special offer">' +
          '<span class="offer-ico" aria-hidden="true">🎟️</span>' +
          '<span class="offer-text"><b>' + esc(o.title) + "</b>" + (o.text ? " — " + esc(o.text) : "") + ends + "</span>" +
          '<button type="button" class="btn btn-light btn-small offer-apply" data-offer="' + esc(o.code) + '">Apply ' + esc(o.code) + "</button>" +
          '<button type="button" class="offer-x" data-dismiss="' + esc(o.code) + '" aria-label="Dismiss offer">✕</button></div>';
      }).join("");
      host.style.display = "";
      host.querySelectorAll("[data-offer]").forEach(function (b) {
        b.addEventListener("click", function () {
          var code = b.getAttribute("data-offer");
          try { localStorage.setItem("cr_coupon_pending", code); } catch (e) {}
          if (document.body.getAttribute("data-page") === "pricing") {
            var input = $("couponInput"); if (input) { input.value = code; input.scrollIntoView({ behavior: "smooth", block: "center" }); }
            applyFromPricing(code);
          } else {
            window.location.href = "/pricing";
          }
        });
      });
      host.querySelectorAll("[data-dismiss]").forEach(function (b) {
        b.addEventListener("click", function () {
          var code = b.getAttribute("data-dismiss");
          var offer = visible.filter(function (o) { return o.code === code; })[0];
          if (offer) try { localStorage.setItem(dismissKey(offer), "1"); } catch (e) {}
          loadOffers();
        });
      });
    } catch (e) { host.style.display = "none"; }
  }

  /* ---------- Pricing page coupon card ---------- */
  function pricingPlanCycle() {
    var annual = $("cycleAnnual") && $("cycleAnnual").classList.contains("active");
    return annual ? "annual" : "monthly";
  }
  async function applyFromPricing(code) {
    var msg = $("couponMsg"); if (!msg) return;
    code = (code || ($("couponInput") ? $("couponInput").value : "")).trim();
    if (!code) { msg.textContent = "Enter a coupon code first."; return; }
    msg.textContent = "Checking code…";
    // Validate against Student Pro by default; checkout re-validates per plan.
    var d = await validate(code, "pro", pricingPlanCycle());
    if (d.ok) {
      msg.innerHTML = "✅ <b>" + esc(d.code) + "</b> applied — " + esc(d.summary) + "! Student Pro: <s>₹" + d.base.toLocaleString("en-IN") + "</s> → <b>₹" + d.final.toLocaleString("en-IN") + "</b>. Pick your plan below; the discount shows at checkout.";
      renderCheckoutCoupon();
    } else {
      msg.textContent = "⚠️ " + (d.error || "Code not valid.");
    }
  }
  function initPricingCard() {
    var btn = $("couponApplyBtn");
    if (btn) btn.addEventListener("click", function () { applyFromPricing(); });
    var input = $("couponInput");
    if (input) input.addEventListener("keydown", function (e) { if (e.key === "Enter") applyFromPricing(); });
    try {
      var pending = localStorage.getItem("cr_coupon_pending");
      if (pending && input) { input.value = pending; localStorage.removeItem("cr_coupon_pending"); applyFromPricing(pending); }
      else if (applied && input) { input.value = applied.code; }
    } catch (e) {}
  }

  /* ---------- Checkout modal coupon box ---------- */
  function renderCheckoutCoupon() {
    var host = $("coCouponBox");
    if (!host) return;
    if (applied) {
      host.innerHTML = '<div class="coupon-applied">🎟️ <b>' + esc(applied.code) + "</b> — " + esc(applied.summary) +
        (applied.discount ? ' · You save ₹' + Number(applied.discount).toLocaleString("en-IN") : "") +
        ' <button type="button" class="btn btn-ghost btn-small" id="coCouponRemove">Remove</button></div>';
      var rm = $("coCouponRemove");
      if (rm) rm.addEventListener("click", function () { window.CRCoupon.clear(); if (window.SaaS && window.SaaS.refreshCheckoutAmount) window.SaaS.refreshCheckoutAmount(); });
    } else {
      host.innerHTML = '<div class="row" style="margin:8px 0"><input type="text" id="coCouponInput" aria-label="Coupon code" placeholder="Coupon code (e.g. WELCOME50)" style="flex:1;min-width:160px;text-transform:uppercase" autocomplete="off"><button type="button" class="btn btn-ghost btn-small" id="coCouponApply">Apply</button></div><p class="small" id="coCouponMsg" aria-live="polite"></p>';
      var btn = $("coCouponApply");
      if (btn) btn.addEventListener("click", async function () {
        var code = $("coCouponInput").value.trim();
        var planId = window.SaaS && window.SaaS.pendingPlan ? window.SaaS.pendingPlan() : "pro";
        var cycle = window.SaaS && window.SaaS.pendingCycle ? window.SaaS.pendingCycle() : "monthly";
        var m = $("coCouponMsg"); if (m) m.textContent = "Checking…";
        var d = await validate(code, planId, cycle);
        if (d.ok) {
          renderCheckoutCoupon();
          if (window.SaaS && window.SaaS.refreshCheckoutAmount) window.SaaS.refreshCheckoutAmount();
        } else if (m) m.textContent = "⚠️ " + (d.error || "Code not valid.");
      });
    }
  }
  function initCheckoutBox() {
    var step1 = $("checkoutStep1");
    if (!step1 || $("coCouponBox")) return;
    var box = document.createElement("div");
    box.id = "coCouponBox";
    var payRow = $("payBtn") ? $("payBtn").closest(".row") : null;
    if (payRow) step1.insertBefore(box, payRow); else step1.appendChild(box);
    renderCheckoutCoupon();
  }

  document.addEventListener("DOMContentLoaded", function () {
    loadOffers();
    initPricingCard();
    initCheckoutBox();
  });
  if (document.readyState !== "loading") { loadOffers(); initPricingCard(); initCheckoutBox(); }
})();
