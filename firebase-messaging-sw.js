// CampusRAG Tutor — Firebase Cloud Messaging service worker (background push)
// Live config (project campusrag-tutor / onyx-incentive-457315-n8, activated
// 2026-12-20). Service workers cannot read window config, so the public web
// config is duplicated here — keep in sync with firebase-config.js.
importScripts("https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-app-compat.js");
importScripts("https://cdn.jsdelivr.net/npm/firebase@10.14.1/firebase-messaging-compat.js");

const firebaseConfig = {
  apiKey: "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk",
  authDomain: "campusrag-tutor-shaivika.vercel.app",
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
const CACHE_NAME = "campusrag-v12-authfix";
const V = "20261220auth3";
const APP_SHELL = ["./", "index.html", "app.html", "hub.html", "agents.html", "pricing.html", "about.html", "faq.html", "manifest.json",
  "campusrag-style.css?v=" + V, "campusrag-motion.css?v=" + V, "campusrag-boot.js?v=" + V, "campusrag-motion.js?v=" + V,
  "firebase-config.js?v=" + V, "firebase-app.js?v=" + V, "campusrag-app.js?v=" + V, "campusrag-app2.js?v=" + V,
  "campusrag-upgrade.js?v=" + V, "campusrag-agents.js?v=" + V, "campusrag-saas.js?v=" + V, "campusrag-coupons.js?v=" + V,
  "campusrag-btech.js?v=" + V, "campusrag-btech2.js?v=" + V, "campusrag-hub.js?v=" + V, "campusrag-pending.js?v=" + V,
  "campusrag-realtime.js?v=" + V, "campusrag-home.js?v=" + V,
  "assets/logo.svg", "assets/logo-icon.webp", "assets/logo.webp", "assets/logo-192.png", "assets/logo-256.png",
  "assets/favicon-32.png", "assets/apple-touch-icon.png",
  "assets/lottie/hero.json", "assets/lottie/bell.json", "assets/lottie/thinking.json", "assets/lottie/success.json"];
self.addEventListener("install", (event) => {
  // Per-item add: one missing file must not fail the whole precache.
  event.waitUntil(caches.open(CACHE_NAME)
    .then((c) => Promise.all(APP_SHELL.map((u) => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/* ===== Background Sync: offline POST queue (IndexedDB) ===== */
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("campusrag-sync", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("queue", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbAdd(item) {
  const dbi = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = dbi.transaction("queue", "readwrite");
    tx.objectStore("queue").add(item);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
async function idbAll() {
  const dbi = await idbOpen();
  return new Promise((resolve, reject) => {
    const req = dbi.transaction("queue", "readonly").objectStore("queue").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function idbDelete(id) {
  const dbi = await idbOpen();
  return new Promise((resolve) => {
    const tx = dbi.transaction("queue", "readwrite");
    tx.objectStore("queue").delete(id);
    tx.oncomplete = resolve; tx.onerror = resolve;
  });
}
async function replayQueue() {
  const items = await idbAll().catch(() => []);
  for (const item of items) {
    try {
      const res = await fetch(item.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: item.body });
      if (res.ok) await idbDelete(item.id);
    } catch (e) { /* keep queued for next sync */ }
  }
  const list = await clients.matchAll({ type: "window", includeUncontrolled: true });
  list.forEach((c) => c.postMessage({ type: "campusrag-flush-queue" }));
}
self.addEventListener("sync", (event) => {
  if (event.tag === "campusrag-sync") event.waitUntil(replayQueue());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method === "POST") {
    const u = new URL(event.request.url);
    if (u.origin === self.location.origin && u.pathname.startsWith("/api/")) {
      event.respondWith(
        fetch(event.request.clone()).catch(async () => {
          const body = await event.request.clone().text().catch(() => "{}");
          await idbAdd({ url: event.request.url, body, queuedAt: Date.now() }).catch(() => {});
          if (self.registration.sync) self.registration.sync.register("campusrag-sync").catch(() => {});
          return new Response(JSON.stringify({ ok: true, queued: true, note: "Offline — action queued and will sync automatically." }), { status: 202, headers: { "Content-Type": "application/json" } });
        })
      );
    }
    return;
  }
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/__/")) return; // Firebase Auth handler (proxied) always network, never cached
  if (url.pathname.startsWith("/api/")) return; // live API always network

  const putInCache = (req, res) => {
    if (res && (res.status === 200 || res.type === "opaque")) {
      const copy = res.clone();
      caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  };
  // Stale-while-revalidate: serve cache instantly, refresh in background.
  const swr = (req) => caches.match(req).then((cached) => {
    const network = fetch(req).then((res) => putInCache(req, res)).catch(() => cached);
    return cached || network;
  });

  // Cross-origin: cache only the versioned, immutable-ish CDN assets we
  // actually use (Firebase compat SDKs, Google Fonts). Everything else
  // (Cashfree checkout, auth endpoints) passes through untouched.
  if (url.origin !== self.location.origin) {
    if (url.hostname === "www.gstatic.com" || url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") {
      event.respondWith(swr(event.request));
    }
    return;
  }

  const isPage = event.request.mode === "navigate" || /\.html$/.test(url.pathname) || url.pathname === "/";
  // Auth-critical scripts are always network-first so a stale cached copy
  // can never break sign-in again.
  const isAuthAsset = /\/(firebase-config|firebase-app)\.js$/.test(url.pathname);
  if (isPage || isAuthAsset) {
    event.respondWith(
      fetch(event.request).then((res) => putInCache(event.request, res))
        .catch(() => caches.match(event.request, { ignoreSearch: true })
          .then((c) => c || (isPage && url.pathname !== "/" && !/\.html$/.test(url.pathname) ? caches.match(url.pathname + ".html") : null))
          .then((c) => c || caches.match("./")))
    );
    return;
  }
  // Static assets (CSS/JS/images/Lottie JSON/manifest): cache-first with
  // background revalidation. Versioned ?v= URLs make staleness impossible
  // across deploys; the revalidation keeps unversioned assets fresh.
  event.respondWith(swr(event.request));
});
