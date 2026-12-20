// CampusRAG Tutor — Firebase Cloud Messaging service worker (background push)
// Live config (project campusrag-tutor / onyx-incentive-457315-n8, activated
// 2026-12-20). Service workers cannot read window config, so the public web
// config is duplicated here — keep in sync with firebase-config.js.
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

const firebaseConfig = {
  apiKey: "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk",
  authDomain: "onyx-incentive-457315-n8.firebaseapp.com",
  projectId: "onyx-incentive-457315-n8",
  storageBucket: "onyx-incentive-457315-n8.firebasestorage.app",
  messagingSenderId: "1030314011271",
  appId: "1:1030314011271:web:be0cf44d527f2036e9e622"
};

if (!String(firebaseConfig.apiKey).startsWith("REPLACE_")) {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const n = (payload && payload.notification) || {};
    const data = (payload && payload.data) || {};
    self.registration.showNotification(n.title || data.title || "CampusRAG Tutor", {
      body: n.body || data.body || "You have a deadline update.",
      icon: "assets/logo-256.png",
      badge: "assets/favicon-32.png",
      tag: data.tag || "campusrag-push",
      data: { url: data.url || "/" }
    });
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      return clients.openWindow(url);
    })
  );
});

/* ===== PWA offline cache (CampusRAG installable app) ===== */
const CACHE_NAME = "campusrag-v6-firebase-live";
const APP_SHELL = ["./", "index.html", "campusrag-style.css", "manifest.json", "assets/logo.svg", "assets/logo.png", "assets/logo-256.png", "assets/favicon-32.png", "assets/apple-touch-icon.png", "firebase-config.js", "firebase-app.js", "campusrag-app.js", "campusrag-app2.js", "campusrag-upgrade.js", "assets/shaivika-groups-logo.png", "assets/shaivika-groups-icon.png"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // CDN/Firebase pass through
  if (url.pathname.startsWith("/api/")) return; // live API always network
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request).then((res) => {
        if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)); }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
