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

- **HTML5 + CSS3 + JavaScript** — single-page app, no login, runs fully in the browser.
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

## 🏆 Built For

**Hostinger Community India Weekend Challenge** — build a brand-new AI Builder project, publish it, and submit. CampusRAG Tutor turns a real student problem (missed deadlines, rumours, 40-page PDFs) into a smart, honest, real-time solver.

---

<picture>
  <img src="assets/footer-banner.svg" alt="Built by Sharabu Manoj Kumar, KaizenQ, Shaivika Groups" width="100%">
</picture>

<p align="center">
  <b>Built by Sharabu Manoj Kumar · KaizenQ · Shaivika Groups</b><br>
  🌐 <a href="https://kaizenq.in">kaizenq.in</a> &nbsp;·&nbsp;
  🌐 <a href="https://shaivikaittechnologies.in">shaivikaittechnologies.in</a> &nbsp;·&nbsp;
  ✉️ <a href="mailto:admin@kaizenqevents.click">admin@kaizenqevents.click</a>
</p>
