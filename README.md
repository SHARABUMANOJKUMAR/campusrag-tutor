<p align="center">
  <img src="assets/logo-lockup.svg" alt="CampusRAG Tutor logo — Ask your college documents. Get answers with sources." width="640" style="max-width:100%">
</p>

<picture>
  <source media="(max-width: 640px)" srcset="assets/hero-mobile.svg">
  <img src="assets/hero-desktop.svg" alt="CampusRAG Tutor — Ask your college documents. Get answers with sources." width="100%">
</picture>

<p align="center">
  <a href="https://campusrag-tutor-shaivika.vercel.app"><img src="https://img.shields.io/badge/Live%20Demo-Try%20it%20now-0e7c86?style=for-the-badge" alt="Live Demo"></a>
  <img src="https://img.shields.io/badge/RAG-Cited%20Answers-7c3aed?style=for-the-badge" alt="RAG with cited answers">
  <img src="https://img.shields.io/badge/HTML5-CSS3-JavaScript-2563eb?style=for-the-badge" alt="HTML5 CSS3 JavaScript">
  <img src="https://img.shields.io/badge/Hostinger-Community%20India%20Challenge-db2777?style=for-the-badge" alt="Hostinger Community India Weekend Challenge">
</p>

<p align="center"><b>🚀 Live app:</b> <a href="https://campusrag-tutor-shaivika.vercel.app">campusrag-tutor-shaivika.vercel.app</a> &nbsp;·&nbsp; No login. Works on phone and desktop.</p>

---

## 🎓 What is CampusRAG Tutor?

**CampusRAG Tutor is a real-time problem solver for students.** It reads your fee notice, exam timetable or hostel rules, warns you before deadlines, and answers every question **with proof** — in English or Telugu, by typing or voice.

Paste or upload a college document, ask a question in simple words, and get a clear answer with the **exact source lines** shown below it. If the document does not contain the answer, the app honestly says so instead of guessing.

> **One-line pitch:** Students paste a college document, ask any question, and get a clear answer with the exact source lines — in seconds, not hours of searching.

**CampusRAG Tutor is a free college document Q&A app and RAG chatbot for students** — an AI tutor for college circulars that turns fee notices, exam timetables, hall-ticket notices, hostel rules and scholarship circulars into instant, source-cited answers with **fee notice deadline reminders**, **exam timetable alerts** and **Telugu answers**. Built by **Sarabu Manoj Kumar** (Founder, Shaivika Groups · KaizenQ), Kadapa, Andhra Pradesh, India.

## 😖 The Problem

College information is buried in long PDFs and notices. Students:

- ⏰ **Miss fee deadlines** because the last date is hidden on page 7 of a circular.
- 🤔 **Trust rumours** in group chats because checking the real notice takes too long.
- 📄 **Waste hours** searching 40-page documents for one small answer.

CampusRAG Tutor fixes all three — live, in the browser.

## ⚙️ How It Works

<picture>
  <source media="(max-width: 640px)" srcset="assets/how-it-works-mobile.svg">
  <img src="assets/how-it-works-desktop.svg" alt="How CampusRAG works: Document to Chunks to Retrieve to Cited Answer" width="100%">
</picture>

1. **📄 Document** — Paste text or upload a `.txt` / `.pdf` college document.
2. **🧩 Chunks** — The document is split into small, searchable pieces called chunks.
3. **🔍 Retrieve** — When you ask a question, the app finds the chunks most relevant to it.
4. **✅ Cited Answer** — The app answers using only those chunks and shows them as numbered sources **[1] [2] [3]**, so every answer can be verified.

## ✨ Smart Features (all live)

### 🧠 Smart Document Intelligence
The moment a document is added, the app detects its type (fee notice, exam timetable, hostel rules…), counts key dates, finds amounts, and flags deadlines — no manual reading.

### ⏰ Deadline & Fee Alerts
Every date in the document becomes an alert with a live countdown — *"Pay before 15 August 2026 — 27 days left"* — so a deadline is never missed again.

### 💡 Suggested Questions
Smart questions are auto-generated from your document. Tap one and get the answer instantly — perfect when you don't know what to ask.

### 🎯 Confidence Meter + "Why this answer?"
Each answer carries a confidence score based on retrieval strength, plus the matched keywords — so you know exactly why the app answered that way. **No proof, no claim.**

### 🇮🇳 English / Telugu Answers
Ask and read answers in English or Telugu (తెలుగు). Sources always stay in the document's original words.

### 🎙️ Voice Questions
Speak your question instead of typing (Web Speech API, with graceful fallback where unsupported).

### 🗺️ Retrieval Map + Compare Mode
See which Top-K chunks were retrieved, highlighted on a visual map. Compare mode weighs evidence across chunks side by side.

### 📋 Copy · Share · Print
Copy the answer, share it, or print a clean answer card for your class group.

### ⚡ Real-Time Stats
Live counters show documents processed, questions answered, average answer time, and chunks indexed — measured in the app, in real time.

## 🎛️ Parameters Playground

Learn how RAG settings change answers — move a slider, watch the chunk count and retrieval map update, then ask again.

- **Chunk Size (words)** — How big each piece of the document is. Smaller chunks are more focused; bigger chunks carry more context.
- **Overlap (words)** — Words repeated between neighbouring chunks, so an answer split across a boundary is not lost.
- **Top-K (chunks retrieved)** — How many of the best-matching chunks are used to answer. Higher K sees more evidence.
- **Temperature** — Answer style: low gives short, strict answers; higher adds more supporting detail — always from the sources, never guessed.

## 🎬 Demo — 60-Second Walkthrough

1. **Open the [live app](https://campusrag-tutor-shaivika.vercel.app)** and click **Load sample document**.
2. Watch **Smart Document Intelligence**, deadline alerts and suggested questions appear.
3. Ask: *"What is the CSE tuition fee and the last date to pay?"*
4. Read the answer, then check the **Sources [1] [2]** — the exact lines from the document.
5. Move the **Top-K** slider in the Playground and ask again — see the retrieval map change.
6. Try a question with no answer (e.g. *"What is the college bus route to the airport?"*) and see the honest reply: *"This document does not mention that."*

## 🧑‍🎓 Who It Helps

- **Students** who need fast, correct information from fee circulars, exam notices, hostel rules and timetables.
- **Class representatives** who answer the same questions again and again.
- **College help desks** that want every answer backed by the official document.

## 🛠️ Tech Stack

- **HTML5 + CSS3 + JavaScript** — single-page PWA, guest mode with no login, optional Google sign-in.
- **Firebase** — Firestore database, Auth, Cloud Messaging push, Cloud Functions email automation. **Vercel** — hosting + serverless API fallback.
- **RAG approach** — document chunking, relevance-based retrieval, and answers grounded only in retrieved text with source citations.
- **Web Speech API** — voice questions. **In-browser PDF reader** — `.pdf` uploads are read locally.
- **Vercel** — live hosting. **Hostinger AI Builder** — built for the Hostinger Community India Weekend Challenge.

## ✅ Quality & Polish

CampusRAG Tutor is built to be trusted with real student questions:

- **📱 Fully responsive** — tested from 360px phones to 1440px desktops; every panel, slider and answer card adapts cleanly.
- **🎯 Retrieval that ranks right** — fee amounts, synonyms and multiple date formats are handled, so the best-matching evidence wins.
- **🔄 Always fresh** — changing a Playground slider re-asks cleanly; answers never go stale.
- **📤 Honest uploads** — if a file can't be read, the app says so clearly instead of pretending.
- **🙊 No guessing, ever** — answers come only from your document's chunks, with sources you can check.

## ▶️ Run Locally

No build step needed:

```bash
git clone https://github.com/SHARABUMANOJKUMAR/campusrag-tutor.git
cd campusrag-tutor
```

Then open `index.html` in any modern browser — or serve it:

```bash
npx serve .
```


### 🏆 More winning features

- **▶ 60-Second Judge Tour** — a guided demo that runs the whole story automatically.
- **📚 Multi-document ask** — one question across up to 3 documents, every source labelled by document.
- **🧾 Verifiable answer receipts** — unique ID, timestamp, confidence and source lines anyone can re-verify.
- **📅 Calendar reminders (.ics)** + study planner + fee calculator with late-fee math.
- **📲 Installable PWA** with offline support and dark mode — phone, tablet and desktop.
- **🔔 Notifications & email automation** — browser alerts and deadline reminder emails (7 days and 1 day before).

## Architecture — Full-Stack with Firebase

CampusRAG Tutor is a full-stack product. The browser runs the RAG engine (chunking, retrieval, cited answers) for instant responses, while **Firebase** provides the database, accounts, push notifications and email automation — with a Vercel Serverless API + local-storage fallback so guest mode never breaks.

```
┌──────────────────────── Browser (Student) ────────────────────────┐
│  RAG engine · Smart Intelligence · Deadline alerts · Telugu/voice │
│  Notification API  ·  Firebase JS SDK (Auth/Firestore/FCM)        │
└──────────────┬──────────────────────────────┬─────────────────────┘
               │                              │
     ┌─────────▼─────────┐          ┌─────────▼──────────────┐
     │  Firebase         │          │  Vercel (hosting)      │
     │  • Firestore DB   │          │  • Static app          │
     │  • Google Auth    │          │  • /api Serverless API │
     │  • Cloud Messaging│          │  • Vercel Blob DB      │
     │  • Cloud Functions│          │    (fallback store)    │
     └─────────┬─────────┘          └────────────────────────┘
               │  welcome · summary · 7-day/1-day reminders · digest
        ┌──────▼───────┐
        │  Email (SMTP)│
        └──────────────┘
```

### Database (Cloud Firestore)

| Collection | Fields |
|---|---|
| `users/{uid}` | name, email, digestOptIn, fcmToken, lastSeenAt |
| `documents/{id}` | ownerId, title, type, text, chunks[], chunkCount, deadlines[], amounts[], createdAt |
| `questions/{id}` | ownerId, documentId, question, answer, confidence, noAnswer, language, sourcesCount, createdAt |
| `stats/global` | totalDocuments, totalQuestions, answeredCount, confidenceSum |
| `mail/{id}` | kind (welcome/summary/reminder), to, params, status — outbox read by Cloud Functions |

Guests get a random `clientId` as `ownerId`; Google sign-in upgrades it to a real `uid` so history syncs across devices. Security rules (`firestore.rules`) restrict every client to its own records.

### Backend API (Vercel Serverless — fallback + public stats)

| Endpoint | Purpose |
|---|---|
| `POST /api/documents` | Save document metadata + text + chunks |
| `GET /api/documents?clientId=` | Document library |
| `POST /api/ask` | Log question, answer, confidence |
| `GET /api/stats` | Community totals, average confidence, recent questions |
| `GET /api/history?clientId=` | Past Q&A |

### Email automation (Cloud Functions, `functions/`)

- **Welcome email** on sign-up
- **"Your document summary is ready"** — extracted deadlines & amounts
- **Deadline reminders** — 7 days and 1 day before (scheduled daily, 8:00 AM IST)
- **Daily digest** for opted-in users
- Branded HTML templates in `functions/templates.js` and `emails/`
- Free Spark-plan route: EmailJS client triggers (config in `firebase-config.js`)

### Notifications

- **Firebase Cloud Messaging** push (service worker `firebase-messaging-sw.js`)
- **Notification API** fallback: deadline alerts at 7-day/1-day marks, answer-ready alerts, daily digest
- Permission UX in the Library section; denied permission degrades gracefully to email

### Setup (one-time, ~2 minutes)

1. [Firebase Console](https://console.firebase.google.com) → Add project `campusrag-tutor`
2. Firestore → Create database (Production mode) → deploy `firestore.rules` + `firestore.indexes.json`
3. Authentication → enable **Google** → add `campusrag-tutor-shaivika.vercel.app` to Authorized domains
4. Project settings → Web app → paste config into `firebase-config.js` **and** `firebase-messaging-sw.js`
5. Cloud Messaging → Web Push certificates → generate key pair → paste `vapidKey`
6. Email: Blaze plan → `firebase functions:secrets:set SMTP_USER` / `SMTP_PASS` (Gmail App Password) → `firebase deploy --only functions` — or stay free with EmailJS keys in `firebase-config.js`

## ❓ Frequently Asked Questions

**What is CampusRAG Tutor?**
A free college document Q&A app for students. Paste or upload a fee notice, exam timetable or circular, ask questions in simple words, and get answers with the exact source lines as proof.

**How does the fee notice deadline reminder work?**
The app extracts every date and amount automatically, shows countdown alert chips, and offers calendar reminders (.ics), browser notifications and deadline reminder emails 7 days and 1 day before.

**Can I ask questions in Telugu?**
Yes — English and Telugu answers, by typing or voice. Sources always stay in the document's original words.

**Does it invent answers?**
No. Answers come only from your document, with a confidence meter and sources. If the document does not mention something, the app says so honestly.

**Is it free?**
Yes. Guest mode needs no sign-in; optional Google sign-in saves your library and history.

**Who built CampusRAG Tutor?**
Sarabu Manoj Kumar, Founder of Shaivika Groups (KaizenQ · Shaivika IT Technologies), Kadapa, Andhra Pradesh, India — for the Hostinger Community India Weekend Challenge and Build with Codex.

## 👤 About the Builder — Sarabu Manoj Kumar

**Sarabu Manoj Kumar** is the Founder of **Shaivika Groups** — the team behind **KaizenQ** (learning platform) and **Shaivika IT Technologies** (AI automation, web development and software) — building from Kadapa, Andhra Pradesh, India. His tagline for the group: *"Building Technology. Empowering People. Creating Innovation."*

He built CampusRAG Tutor to solve a real student problem: fee deadlines missed because the last date was buried in a long circular, and rumours trusted because checking the real notice took too long. His rule for this project: **proof, not promises** — cited answers, honest no-answers, and deadline reminders that turn information into action.

- 🌐 KaizenQ: [kaizenq.in](https://kaizenq.in)
- 🌐 Shaivika IT Technologies: [shaivikaittechnologies.in](https://shaivikaittechnologies.in)
- 💻 GitHub: [github.com/SHARABUMANOJKUMAR](https://github.com/SHARABUMANOJKUMAR)
- ✉️ Email: [admin@kaizenqevents.click](mailto:admin@kaizenqevents.click)

### 🔎 Project keywords

`college document Q&A` · `fee notice deadline reminder` · `RAG chatbot for students` · `exam timetable alerts` · `AI tutor for college circulars` · `fee deadline alerts` · `hall ticket alerts` · `Telugu student app` · `Firebase` · `education` · `India`

## 💼 CampusRAG Tutor as a SaaS — a Shaivika Groups product

**CampusRAG Tutor is Product #1 of the Shaivika SaaS suite** — a revenue-streaming SaaS product under Shaivika Groups, built on the **OTS model (One-Time Setup + Subscription)**:

| Plan | Price | Highlights |
|---|---|---|
| **Free** | ₹0 | 3 documents + 30 questions/month, cited answers, deadline alerts |
| **Student Pro** | ₹99/mo · ₹999/yr | Unlimited documents & questions, Telugu + voice, deadline email reminders, full history |
| **Class Rep** | ₹299/mo · ₹2,999/yr | Multi-document ask (3 docs), shareable answer receipts, priority support |
| **Institution (OTS)** | ₹9,999 one-time setup + ₹4,999/mo | Multi-user help desk, analytics, custom branding, onboarding + training, SLA support |

**How the SaaS works:** plans and monthly usage (documents/questions) are metered server-side (`/api/usage`, Firestore `usage` mirror); Free limits are enforced with friendly upgrade prompts; Pro features (Telugu, voice, email reminders, multi-doc, sharing) are gated by plan. Payments run through **Cashfree** (UPI-first checkout, server-created orders, signature-verified webhook activation at `/api/cashfree-webhook`) — TEST MODE until live keys are added in Vercel env (`CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=production`). The founder **Revenue Dashboard** (`#admin`, founder sign-in) shows real users, plan distribution, MRR, OTS setup revenue and customer-satisfaction scores from the database.

**Customer satisfaction first:** 👍/👎 answer feedback with comments, one-tap wrong-answer reports, a 1–5★ helpfulness survey after the 5th answer, 7-day money-back on Pro/Class Rep, cancel-anytime (no auto-debit traps), WhatsApp support (+91 79814 31094), and a 60-second first-run onboarding. Legal: [Terms](terms.html) · [Refunds](refund.html) · [Privacy](privacy.html) · [Support SLA](sla.html). Institution demo: [calendly.com/sarabumanojkumar/30min](https://calendly.com/sarabumanojkumar/30min).

## 🏆 Built For

**Hostinger Community India Weekend Challenge** — build a brand-new AI Builder project, publish it, and submit. CampusRAG Tutor turns a real student problem (missed deadlines, rumours, 40-page PDFs) into a smart, honest, real-time solver.

---

<picture>
  <img src="assets/footer-banner.svg" alt="Built by Sarabu Manoj Kumar, KaizenQ, Shaivika Groups" width="100%">
</picture>

<p align="center">
  <b>Built by Sarabu Manoj Kumar · KaizenQ · Shaivika Groups</b><br>
  🌐 <a href="https://kaizenq.in">kaizenq.in</a> &nbsp;·&nbsp;
  🌐 <a href="https://shaivikaittechnologies.in">shaivikaittechnologies.in</a> &nbsp;·&nbsp;
  ✉️ <a href="mailto:admin@kaizenqevents.click">admin@kaizenqevents.click</a>
</p>
