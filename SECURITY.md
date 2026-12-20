# CampusRAG Tutor — Security

Honest note: no system is literally "unhackable". CampusRAG is built with
defense-in-depth so that one failure does not expose money or personal data.
This file records what protects the live app and what remains planned.

## Layers in place (2026-12-20 hardening pass)

### Browser / transport
- Strict Content-Security-Policy (scripts only from self + Firebase, EmailJS
  and Cashfree CDNs; no inline scripts — all JS is external; frames only for
  Google sign-in and Cashfree checkout; `frame-ancestors 'none'`).
- HSTS (2 years, preload), X-Frame-Options DENY, X-Content-Type-Options
  nosniff, Referrer-Policy, Permissions-Policy (camera/geolocation off,
  microphone self-only for voice questions), COOP same-origin-allow-popups
  (keeps Google sign-in popup working), CORP same-site.
- Subresource Integrity hashes on pinned Firebase + EmailJS CDN scripts.
- API responses carry a locked-down `default-src 'none'; sandbox` CSP.

### API hardening
- Every POST endpoint: JSON content-type enforced (415 otherwise), body-size
  caps (413), malformed JSON rejected (400), generic error messages (no
  stack traces or internals to clients).
- Input sanitisation: control characters stripped, strict length caps,
  email/phone validation, plan/amount always computed server-side.
- Rate limiting per IP **and per account/recipient** (ownerId, email,
  phone) on ask, upload, orders, payment verify, email, feedback,
  contact, CRM intake, push, history, usage, admin-stats — enforced
  with a strongly-consistent Firestore counter (429 + Retry-After).
  Admin login: 5 attempts / 15 min / IP.
- Bot checks on public forms: honeypot field + minimum fill time.
- Upload guard: document text must be readable text (binary garbage
  rejected); size and chunk caps enforced server-side.
- XSS: all user content rendered through HTML escaping; stored payloads
  stay inert data. Announcement banner uses textContent.

### Payments
- Cashfree webhook: HMAC-SHA256 signature verified with timing-safe
  comparison, fails closed when unconfigured, stale timestamps rejected
  (replay guard), payload size capped.
- Plan activation only after server-to-server Cashfree order verification
  or a verified webhook. Order amounts are server-computed.

### Admin
- Password checked against a SHA-256 hash (env override supported);
  sessions are HMAC-signed, 12-hour, rotated on every login (fresh jti).
- Cookie: HttpOnly + Secure + SameSite=Strict. CSRF token (HMAC bound to
  the session) required on cookie-authenticated admin POSTs.
- Revenue stats require an admin session or the ADMIN_KEY secret
  (timing-safe). A spoofable email header never authorizes.
- Daily cron requires the CRON_SECRET bearer (or an admin session);
  unauthenticated manual triggers are rejected.
- Push sends to another user's device are admin-only.
- Payment/follow-up emails are server-initiated only (internal secret
  header); the email API cannot be used as a public spam relay.
- Agent log redacts emails/phones for non-admin readers.

### Data
- Firestore hardened rules (published): subscriptions/usage read-only to
  clients (nobody can grant themselves Pro), CRM + contact reads +
  push tokens locked to the server (service account), deletes locked on
  demo collections, mail outbox create-only.
- Resilience: if the Vercel Blob store is unavailable, the data layer
  falls back to Firestore (kv_store) automatically — payments and
  metering keep working (verified live 2026-12-20 during a Blob
  store suspension).
- Server Firestore access uses a service-account OAuth token; the service
  account JSON lives only in Vercel env (`FCM_SERVICE_ACCOUNT_JSON`),
  never in the repo (`.gitignore` covers key files; verified untracked).
- The Firebase web API key in client code is public by design (it
  identifies the project; rules are the lock). Recommended extra step:
  restrict the key by HTTP referrer in Google Cloud Console.

## Pen-test summary (2026-12-20, live)
Passed: admin endpoints 401 without auth; spoofed email header 403;
forged bearer 403; wrong admin password 401; webhook bad/missing
signature 401; cron force unauthenticated 401; push-to-other 403;
public payment-email 403; oversized upload 413; binary upload 400;
XSS/SQLi payloads stored as inert data; malformed JSON 400; wrong
content-type 415; honeypot intake 400; intake burst rate-limited 429;
security headers present on pages and APIs; create-order, ask, hub and
all pages verified working after hardening.

## Remaining risks (honest)
1. Guest demo identity: documents/history are keyed by a client-generated
   ID (demo posture). Anyone who learns an ID could read that guest's
   documents. Stage 2 fixes this with anonymous Firebase Auth +
   owner-scoped rules.
2. Firestore demo collections (documents/questions/notifications) still
   allow client create/update for the guest demo; deletes are locked and
   money/personal collections are server-only.
3. `style-src 'unsafe-inline'` remains because the UI uses inline styles;
   script execution is fully locked down, which is the critical vector.
4. Admin password fallback hash is in code until `ADMIN_PASS_HASH` +
   `ADMIN_SESSION_SECRET` env vars are set (hash only, never plaintext;
   rotate the password when setting them).
5. No CAPTCHA yet; honeypot + rate limits cover current abuse levels.
   Add Turnstile/hCaptcha if intake spam appears.

## Stage-2 plan
- Anonymous Firebase Auth for guests; owner-scoped Firestore rules
  (`request.auth.uid == ownerId`) for documents, questions,
  notifications, btech_hub, study_plans.
- Set `ADMIN_PASS_HASH` + `ADMIN_SESSION_SECRET` env vars; rotate the
  admin password; optionally add TOTP for admin login.
- HTTP-referrer restriction on the Firebase web API key; App Check.
- Move inline styles into CSS files to drop `'unsafe-inline'`.
- CAPTCHA on intake/contact if abuse appears; alerting on 401/429 spikes.

## Reporting
Found a security issue? WhatsApp +91 79814 31094 or email
admin@kaizenqevents.click. Please do not test against other students'
data; use your own account.
