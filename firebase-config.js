// ============================================================
// CampusRAG Tutor — Firebase configuration (LIVE, activated 2026-12-20)
// Project: campusrag-tutor (Spark free plan), Firestore region asia-south1.
// Google sign-in enabled. Web Push (FCM) VAPID key configured.
// Custom auth domain (2026-12-20): authDomain is our own Vercel domain;
// vercel.json proxies /__/auth/* and /__/firebase/* to the Firebase
// project's firebaseapp.com host so the OAuth handler runs on our domain.
// Requires (Firebase Console): Authentication → Settings → Authorized
// domains includes campusrag-tutor-shaivika.vercel.app, and the Google
// OAuth client has redirect URI
// https://campusrag-tutor-shaivika.vercel.app/__/auth/handler.
// The web apiKey below is a public Firebase web config value (safe to ship
// in browser code; access is controlled by Firestore Security Rules).
// ============================================================
window.CAMPUSRAG_FIREBASE_CONFIG = {
  apiKey: "AIzaSyBUSLP6jmNR3wLEfo8K4ZjNhdJlkhdrFyk",
  authDomain: "campusrag-tutor-shaivika.vercel.app",
  projectId: "onyx-incentive-457315-n8",
  storageBucket: "onyx-incentive-457315-n8.firebasestorage.app",
  messagingSenderId: "1030314011271",
  appId: "1:1030314011271:web:be0cf44d527f2036e9e622",
  vapidKey: "BLDySTW5Yy43XQV2as5MvY-wgFByyWNhDMT3GF8BgW042gjUdLomKuAJOBbL5PvMkL8rn2qHCqR1WPzBAOOzifg"
};

// Email delivery: no provider key is configured yet (EmailJS / Resend /
// Gmail SMTP all need Manoj's own account or app password — see /api/email).
// Until a provider is connected, emails are QUEUED in the Firestore "mail"
// outbox (status "queued") and the UI says so honestly. Browser + FCM push
// notifications work today without any email provider.
window.CAMPUSRAG_EMAILJS_CONFIG = {
  publicKey: "REPLACE_WITH_EMAILJS_PUBLIC_KEY",
  serviceId: "REPLACE_WITH_EMAILJS_SERVICE_ID",
  templates: {
    welcome: "REPLACE_WITH_WELCOME_TEMPLATE_ID",
    summary: "REPLACE_WITH_SUMMARY_TEMPLATE_ID",
    reminder: "REPLACE_WITH_REMINDER_TEMPLATE_ID"
  }
};
