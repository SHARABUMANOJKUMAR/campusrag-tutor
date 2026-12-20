/* ===== KaizenQ Student Hub page glue (hub.html) =====
   Sub-navigation wiring, note -> RAG handoff to the home demo,
   and light-theme default for the Hub page. */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  // Light is the Hub default: only honour an explicit saved dark choice.
  try {
    var saved = localStorage.getItem("campusrag_theme");
    document.documentElement.setAttribute("data-theme", saved === "dark" ? "dark" : "light");
  } catch (e) { document.documentElement.setAttribute("data-theme", "light"); }

  // Sub-navigation: jump to tools inside the Hub.
  document.querySelectorAll("[data-hub-nav]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var tab = a.getAttribute("data-hub-nav");
      if (window.__BTechHub && __BTechHub.showTab) __BTechHub.showTab(tab);
      var sec = $("btech");
      if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth" });
      document.querySelectorAll("[data-hub-nav]").forEach(function (x) { x.classList.toggle("active", x === a); });
    });
  });

  // Keep sub-nav highlight in sync with tab clicks.
  document.querySelectorAll(".btech-tab").forEach(function (b) {
    b.addEventListener("click", function () {
      var tab = (b.id || "").replace("btech-tab-", "");
      document.querySelectorAll("[data-hub-nav]").forEach(function (x) {
        x.classList.toggle("active", x.getAttribute("data-hub-nav") === tab);
      });
    });
  });

  // Theme toggle (hub header reuses the app header button id).
  var themeBtn = $("themeBtn");
  if (themeBtn) {
    themeBtn.textContent = document.documentElement.getAttribute("data-theme") === "dark" ? "☀️ Light" : "🌙 Dark";
    themeBtn.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("campusrag_theme", next); } catch (e) {}
      themeBtn.textContent = next === "dark" ? "☀️ Light" : "🌙 Dark";
    });
  }

  // PWA: the Hub does not load campusrag-upgrade.js, so wire the install
  // prompt + service worker here (same behaviour as the other pages).
  var _installPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    _installPrompt = e;
    var b = $("installBtn"); if (b) b.style.display = "";
  });
  var installBtn = $("installBtn");
  if (installBtn) installBtn.addEventListener("click", function () {
    if (!_installPrompt) return;
    _installPrompt.prompt();
    var p = _installPrompt; _installPrompt = null;
    Promise.resolve(p.userChoice).catch(function () {}).then(function () { installBtn.style.display = "none"; });
  });
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("firebase-messaging-sw.js").catch(function () {}); });
  }
})();
