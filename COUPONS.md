# Coupons, Discounts & Offers — CampusRAG Tutor

Built 2026-12-20. Admin: **/admin → 🎟️ Coupons & Offers tab**.

## Create your first offer (30 seconds)
1. Open `/admin`, log in, tap **🎟️ Coupons & Offers**.
2. Tap **🚀 One-click: WELCOME50 launch offer** — creates 50% off Student Pro
   & Class Rep for the first 200 students, with the banner live on Home +
   Pricing immediately.
3. Share the code on WhatsApp/Instagram: "Use code **WELCOME50** at checkout".

## Coupon fields
- **Code** — custom (e.g. `DIWALI40`) or 🎲 auto-generated.
- **Discount type** — % off, ₹ off (flat), or free months
  (free months = months × monthly price discounted; 1 free month on a
  monthly plan = ₹0 → plan activates free, no payment needed).
- **Applicable plans** — tick Pro / Class Rep / Institution (none = all).
- **Usage limit** — total redemptions allowed (0 = unlimited).
- **Per-user limit** — default 1, so one student can't reuse a code.
- **Validity** — start/end date-time; offers appear/disappear automatically.
- **Public offer** — tick to show a banner on Home + Pricing with one-click
  Apply. Add a title + line (festival offers: set start/end and forget).
- **Active toggle** — pause a code instantly without deleting history.

Discounts apply to the subscription price only. The one-time Institution
setup fee (₹9,999) is never discounted. The server always recomputes the
final price — students can never tamper with amounts.

## CRM tie-in
- Open any lead in **CRM Pipeline** → **🎟️ Create personal coupon** creates a
  `DEMO10-XXXXX` code (10% off, 30 days, single use) locked to that lead's
  email, logs it on the lead timeline, and gives a one-tap WhatsApp send.
- When a lead pays with a coupon, the redemption appears on their timeline
  and in the lead's "Coupon usage" section.

## Safety
- Codes are validated server-side at validate-time AND again at order
  creation AND again at ₹0 activation (expired/limit/plan/personal checks).
- A redemption is recorded exactly once per paid order (webhook +
  verify-payment both write the same order-keyed record).
- Stats in Admin show uses, revenue from coupons, and total discount given.

## Data
- Source of truth: Vercel Blob (`campusrag/coupons/`,
  `campusrag/coupon-redemptions/`), mirrored to Firestore collections
  `coupons` + `coupon_redemptions` (locked in firestore.rules — publish
  rules in Firebase Console after deploy for the mirror to be fully live).
- API: `POST /api/coupon?action=validate`, `GET /api/coupon?action=offers`,
  admin actions `list/create/update/toggle/delete/generate/lead-coupon`.
