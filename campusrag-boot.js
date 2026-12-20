/* CampusRAG Tutor — perf boot (deferred, first script in <head>).
   1) Applies the saved theme before the rest of the deferred JS runs,
      so dark-mode users do not get a long light flash.
   2) Promotes preloaded stylesheets (full CSS + Google Fonts) to real
      stylesheets. The inline critical CSS in <head> covers first paint;
      these files were preloaded in parallel and apply without blocking it.
      (External file because the CSP forbids inline onload handlers.)
   3) Registers the service worker so repeat visits are near-instant. */
(function () {
  "use strict";
  try {
    var t = localStorage.getItem("campusrag_theme");
    document.documentElement.setAttribute("data-theme", t === "dark" ? "dark" : "light");
    var mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute("content", t === "dark" ? "#0b1020" : "#6d28d9");
  } catch (e) { /* storage unavailable — light default */ }

  function applyCss() {
    document.querySelectorAll("link[data-async-css]").forEach(function (l) {
      l.rel = "stylesheet";
      l.removeAttribute("data-async-css");
    });
  }
  // Deferred scripts run after parsing, before DOMContentLoaded: the
  // preloads have been downloading since the <head> was parsed.
  applyCss();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("firebase-messaging-sw.js").catch(function () {});
    });
  }
})();

/* Image fallback without inline onerror (CSP blocks inline handlers):
   <img data-fallback="assets/logo-icon.png"> swaps to the PNG if the
   primary (WebP) source fails. Capture phase catches resource errors. */
document.addEventListener("error", function (e) {
  var t = e.target;
  if (t && t.tagName === "IMG" && t.getAttribute("data-fallback")) {
    var fb = t.getAttribute("data-fallback");
    t.removeAttribute("data-fallback");
    t.src = fb;
  }
}, true);
