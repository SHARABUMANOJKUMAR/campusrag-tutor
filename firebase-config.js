// ============================================================
// CampusRAG Tutor — Firebase configuration
// ------------------------------------------------------------
// MANOJ: paste your Firebase web app config here (2 minutes):
//   1. Open https://console.firebase.google.com → Add project
//      → name it "campusrag-tutor" → Create project.
//   2. Build → Firestore Database → Create database (Production mode).
//   3. Build → Authentication → Get started → enable "Google".
//   4. Project settings (gear) → Your apps → Web (</>) → register
//      "CampusRAG Tutor" → copy the firebaseConfig values below.
//   5. Project settings → Cloud Messaging → Web Push certificates
//      → Generate key pair → paste the public key as vapidKey below.
//   6. Authentication → Settings → Authorized domains → add
//      campusrag-tutor-shaivika.vercel.app
// Until these are filled, the app runs in guest mode on the
// Vercel API + local storage fallback — nothing breaks.
// ============================================================
window.CAMPUSRAG_FIREBASE_CONFIG = {
  apiKey: "REPLACE_WITH_FIREBASE_API_KEY",
  authDomain: "REPLACE_WITH_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_PROJECT_ID",
  storageBucket: "REPLACE_WITH_PROJECT_ID.appspot.com",
  messagingSenderId: "REPLACE_WITH_SENDER_ID",
  appId: "REPLACE_WITH_APP_ID",
  vapidKey: "REPLACE_WITH_WEB_PUSH_VAPID_PUBLIC_KEY"
};

// EmailJS (free email route that works without a server — optional):
//   1. Create a free account at https://www.emailjs.com
//   2. Add an Email Service (Gmail) and 3 templates using the HTML in /emails
//   3. Paste the IDs below. Cloud Functions (functions/) is the
//      server-side alternative once the Firebase Blaze plan is on.
window.CAMPUSRAG_EMAILJS_CONFIG = {
  publicKey: "REPLACE_WITH_EMAILJS_PUBLIC_KEY",
  serviceId: "REPLACE_WITH_EMAILJS_SERVICE_ID",
  templates: {
    welcome: "REPLACE_WITH_WELCOME_TEMPLATE_ID",
    summary: "REPLACE_WITH_SUMMARY_TEMPLATE_ID",
    reminder: "REPLACE_WITH_REMINDER_TEMPLATE_ID"
  }
};
