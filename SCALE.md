# CampusRAG Tutor — Scale Plan: 1 Lakh (100,000) Users

_Last updated: 20 Dec 2026 · Stack: Vercel (Hobby→Pro) + Firebase Spark→Blaze + Vercel Blob_

## Architecture in one line

Static multi-page site on Vercel's global CDN + 12 serverless API functions +
Firestore (real-time sync, notifications) + Vercel Blob (documents, Q&A log,
stats, answer cache). The RAG answering itself runs **client-side** (TF-IDF in
the browser), so the server only logs, syncs and notifies — that is why this
stack scales so far for free.

## What was optimized (20 Dec 2026)

### 1. CDN / static layer (90%+ of requests never touch a function)
- HTML pages: `s-maxage=60, stale-while-revalidate=600` — served from the
  nearest Vercel edge PoP, refreshed in the background.
- JS/CSS: 1-day browser + 7-day edge cache with 30-day SWR (cache-busted
  with `?v=` in HTML when changed).
- `/assets/*` (logos, Lottie JSON, images): `immutable`, 1 year.
- APIs: `no-store` except read endpoints that set their own edge cache
  (`/api/stats` s-maxage=60+SWR=300, `/api/announcement` s-maxage=30).
- Preconnect to Firebase origins + dns-prefetch Cashfree on every page;
  non-hero images lazy-loaded; WebP versions of logos generated;
  Lottie player (299 KB) moved to cdnjs/jsDelivr CDN (global edge cache,
  zero origin bandwidth); Lottie JSONs lazy-load via IntersectionObserver.
- Vercel automatically serves Brotli/gzip compression on all text assets.

### 2. API efficiency (`api/_scale.js`)
- **Answer cache**: key = SHA-256(docHash|documentId + normalized question).
  Two layers: per-instance memory (10 min) + Blob (shared, survives cold
  starts). Repeat questions ("What is the CSE fee?") skip the write entirely.
- **Request deduping**: identical in-flight writes collapse to one.
- **Rate limiting**: token bucket per owner/IP (60 burst, 1/s refill) with a
  sampled Blob minute-window backstop across instances. Returns honest 429
  with `Retry-After`; local (client-side) answers keep working.
- **Payload caps**: `/api/ask` rejects bodies > 64 KB (413).
- **Batched stats**: stats.json updates accumulate in memory and flush every
  10 asks / 5 s — removes the read-modify-write contention hotspot (~10×
  fewer Blob writes).
- **Stats endpoint**: previously listed 500 docs + 500 Q&As + 1,000 feedback
  records (2,000 Blob downloads) per call. Now: aggregate record + cheap
  `list()` counts + 60 s memory cache + CDN edge cache.
- Documents API: paginated (default 20, max 50) + 30 s private cache.

### 3. Data layer
- Firestore listeners are owner-scoped with limits (documents 25, history 25,
  recent feed 6, agent activity 20); polling pauses on hidden tabs.
- Composite indexes declared in `firestore.indexes.json`
  (ownerId+createdAt for documents/questions/notifications/agent_activity;
  stage+createdAt for CRM).
- Shared counters live in one Blob aggregate, written in batches (above).

## Load test results (live site, 20 Dec 2026)

Script: `tests/loadtest.mjs` (Node fetch, from one test IP).

| Test | Before p50 / p95 | After p50 / p95 | Errors |
|---|---|---|---|
| Homepage ×500 (50 conc) | 98 ms / 1,096 ms | 123 ms / 1,217 ms | 0 / 0 |
| `/api/stats` ×100 (25 conc) | 1,090 ms / 2,005 ms | **119 ms / 209 ms** | 0 / 0 |
| `/api/ask` repeat ×100 (20 conc) | 1,502 ms / 2,492 ms | **147 ms / 910 ms** | 0 / 0 |
| `/api/ask` unique (successes) | — | ~96 ms p50 | see note |
| CSS asset ×200 (50 conc) | 154 ms / 1,000 ms | 123 ms / 650 ms | 0 / 0 |

Note: heavy unique-question bursts from a **single test IP** were throttled
with HTTP 403 by Vercel's edge bot/DDoS mitigation — that is platform
protection working as designed; 1 lakh real users arrive from distributed
IPs. Single requests and moderate concurrency pass cleanly.

## Capacity: what breaks first (honest limits)

| Layer | Free limit | Breaks at approx. | Fix |
|---|---|---|---|
| Firestore Spark reads | 50,000 reads/day | ~5,000 DAU (listeners ≈10 reads/user/day) | Blaze pay-as-you-go |
| Firestore Spark writes | 20,000 writes/day | ~4,000 DAU | Blaze |
| Vercel Hobby bandwidth | 100 GB/mo | ~50k–100k visits/mo (CDN-cached, ~1 MB/visit → ~100k visits) | Pro ($20/mo) |
| Vercel Hobby functions | invocation/duration caps | sustained >~50 req/s API | Pro |
| Blob stats contention | single stats.json | fixed by batching (this release) | — |
| Function region | iad1 (US East) | India latency ~200–300 ms on API calls | Pro: pin functions to `bom1` (Mumbai) |

Current comfortable capacity on the free stack: **~3,000–5,000 daily active
users** (≈30k–50k registered). The CDN layer itself (pages/assets) already
handles 1-lakh-user traffic easily — it is the data quotas that bind first.

## Upgrade triggers + cost estimate at 1 lakh users (estimates)

Assumptions (labelled estimates): 100,000 registered, 20% DAU = 20,000,
5 asks/user/day = 100,000 asks/day, ~10 Firestore reads + 5 writes per
active user/day.

| Item | Trigger | Est. monthly cost |
|---|---|---|
| Firebase Blaze (Firestore) | >50k reads/day sustained | Reads 6M × $0.06/100k = $3.6 · Writes 3M × $0.18/100k = $5.4 · Storage/egress ~$2 → **~$11/mo (₹950)** |
| Vercel Pro | >100 GB bandwidth or function caps | **$20/mo (₹1,750)** + modest overages |
| Vercel Blob | >1 GB storage / op limits | ~$1–3/mo |
| Resend (email) | >3,000 emails/mo free tier | $20/mo at 50k emails (only if email volume grows) |
| **Total at 1 lakh users** | | **≈ ₹2,800–4,500/mo** (vs revenue: 1,000 Pro users = ₹99,000/mo) |

## Scale checklist (next steps when triggers hit)

1. Firebase Console → upgrade to Blaze (set budget alert ₹1,000).
2. Vercel → Pro; set function region `bom1`; enable Speed Insights.
3. Publish `firestore.indexes.json` indexes (Firebase CLI or console).
4. Move stats aggregation to a scheduled rollup if asks exceed ~500k/day.
5. Add a second Blob store / shard Q&A by month if Blob op limits approach.
6. Consider Upstash Redis (free tier) for rate-limit counters if Blob
   backstop sampling becomes the bottleneck.
