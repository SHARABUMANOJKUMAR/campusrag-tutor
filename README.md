# CampusRAG Tutor

**Ask your college documents. Get answers with sources.**

Students paste a college document, ask any question, and get a clear answer with the exact source lines — in seconds, not hours of searching.

## What it does

CampusRAG Tutor answers questions from a student's own college document. The student uploads or pastes the document, asks a question in simple words, and gets a clear answer with the exact source lines shown below it. If the document does not contain the answer, the app says so instead of guessing.

## How it works

1. **Chunk** — the document is split into small pieces called chunks.
2. **Retrieve** — when a question is asked, the app finds the chunks most relevant to that question.
3. **Cited answer** — the app answers using only those chunks and shows them as numbered sources, so every answer can be verified.

A **Parameters Playground** (Chunk Size, Overlap, Top-K, Temperature) lets users see how each setting changes the result.

## Who it helps

Students who need fast, correct information from fee circulars, exam notices, hostel rules, and timetables — plus class representatives and college help desks who answer the same questions again and again.

## Tech

Single-page web app (HTML/CSS/JavaScript), no login, runs fully in the browser. Retrieval-augmented generation (RAG) approach: document chunking, relevance-based retrieval, and answer generation grounded in the retrieved text with source citations.

## Try it

Open `index.html`, click **Load sample document**, then ask: *"What is the CSE tuition fee and the last date to pay?"*

---

Built by Sharabu Manoj Kumar · KaizenQ · Shaivika Groups
