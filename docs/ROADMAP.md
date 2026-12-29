# FarmWise roadmap

Order is a suggestion; Chintan decides. "Now" items block selling to a second farm.

## Now (before any second farm)
1. **Per-farm separation and database rules.** Built 22 Dec 2026 (`firestore.rules`, set-up screen, tests). Still to do: let one person open several farms and switch between them, and remove the old top-level copies once Chintan has checked the move.
2. **Signup flow.** Create account, create farm, choose country and time zone (a country with several zones asks which), set currency, tax name and rate, date format, weather location. Free to start.
3. **Remove the farm-specific leftovers.** Spray reminder days, bays 1-4, starter crops, task and email templates; make them per-farm settings.
4. **Demo data seed.** A script or a button for admins that loads made-up buyers, products, invoices, logs and one example recipe.
5. **Privacy policy and terms.** Needed before other farms join. A lawyer should check them.
6. **Decide on the "bulk mark delivered" (unsigned) action**: keep, limit to admins, or remove.

## Audit records, agreed 26 Dec 2026 (one pull request per section, in this order)
1. Chemicals and equipment: built. Products, stock, store checks, disposal, equipment, full spray record with approval, harvest stop.
2. People and safety: built. Staff with or without a login, contractors, certificates with expiry warnings on the spray form, safety reports, hazards, first aid checks, visitors.
3. Trace and recall: built. Lot codes, lots on invoices and slips, tracing both ways, balance by crop, holds, real and practice recalls, complaints, private staff concerns, certificate number on invoices for certified crops.
4. Water, soil and tests: built. Lab results judged against limits the farm enters with a source, failed tests hold lots, water sources, permits and use, soil and growing media, wash checks and treatments. No limits are built in. Report lines are editable until a sample water report arrives.
5. Audit centre: built. Checklists with the records FarmWise found beside each question, one list of open actions, plans and monthly figures, SOPs and training, and an audit pack in PDF or Excel. The farm pastes in its scheme's own question list. Still to do: a ready list for NZGAP once we have it.
6. Harvest timesheets: built. A crew day sheet, workers confirm, a manager approves, then reports of kg an hour and labour cost, and a payroll file. No tax or leave.
7. Money: built. Expenses with receipts, bills to pay, payments from buyers as their own records with a receipt PDF, money by month, and cost by crop or block. Not built: one bill split over several crops, refunds and credit notes.
8. Sales add-on: built. Season rates per buyer, standing orders, pick list, ready to harvest and sell first, buyer portal and weekly report. Paid add-on, switched on per farm by the people who run FarmWise. Price TBD, premium tier. Still to do: the weekly report by email on Mondays (needs email switched on), one buyer login for several farms.
9. Xero, then MYOB. Both need a small server that keeps the keys secret. FarmWise stays the farm system, not the ledger.

Waiting on Chintan: the NZGAP checklist and a sample water report. Until then those lists stay editable in the app. Do not say the app is GlobalG.A.P. compliant.

## UI/UX redesign (priority)
Chintan wants a premium, polished look and said the design work will happen in Claude Code. Questions to ask him first: a reference app he likes, keep or change the forest/cream/gold palette, redesign everything vs bug pass first. Mobile-first for the spray calculator and packing slips (used in the field). Keep one file unless he agrees otherwise.

## Agreed with Chintan, 14 Dec 2026
Selling point: relief at audit time (NZ GAP and similar) plus control of the whole farm, all in one place.
- Accounting link (Xero or MYOB) so invoices flow into the farm's books.
- Full export of a farm's data (no lock-in).
- Farm layout: site map with blocks, beds, packhouse, chemical store, water and boundaries; records link to areas.
- Audit centre: checklist per scheme, evidence linked to records, gaps flagged; one-click audit pack export. Home shows a quiet "next audit" countdown only.
- Optional: drag-to-rearrange Home blocks per user; phone "field mode".
- Design direction: admin-style layout (top bar, grouped sidebar, neutral greys, forest and gold accents). Mock-ups for every page are in the FarmWise design canvas.

## Next
- Void-and-redo for signed delivery slips (admin only, logged).
- Offline sign-off with a clearly marked "time unverified" option (currently signing is refused offline).
- Email: provider-agnostic sending through a small backend (e.g. Firebase Cloud Functions plus a transactional email service); Gmail OAuth only as an option. Needs the Blaze plan with a budget cap.
- Next-review reminders for SOPs (email or in-app).
- Invoice PDF import: more layouts, optional OCR for scans (backend), CSV invoice import that can create buyers.

## Later
- Billing with Stripe (price TBD, premium tier), plan limits, trial.
- Custom domain app.clickandgrow.nz; move hosting to Firebase Hosting; private repo.
- Marketing/landing page, privacy policy and terms, SOC 2 readiness, backups/export, audit trail.
- Compliance features (spray records, visitor register, traceability: germination to transplant to harvest to packing slip to invoice).
- Delete the previous farm's old repo and Firebase project only after FarmWise is confirmed working and Chintan agrees (the Firebase project is recoverable for about 30 days after deletion).

## Done 17 Dec 2026 (one bundle)
Settings save message; 7-day forecast with spray windows; Home "Today on the farm" replaces the audit countdown (audit date shows on the SOPs page and on Home only in the last 30 days); click a row to open invoices, packing slips, products, SOPs and harvest entries; farm style (hydroponic, open field, mixed) with farm size and named bays or blocks; stepped spray calculator; harvest in any unit with kg conversion and yield per area; SOP staff sign-off and training records.
Still to do from this: germination and transplant forms are only relabelled for open field (no direct-sowing by area yet); dairy style not built (decided: later).

## Decisions log
- 2026-12-17: Dairy is not built now. Farm styles are Hydroponic/NFT greenhouse, Open field and Mixed; the code is set up so more styles can be added later.
- 2026-12: Product name FarmWise (tentative, changeable via BRAND). Owned by Click & Grow.
- 2026-12: Pricing left open on purpose.
- 2026-12: One Spray page; recipes normalised per litre; top-up calculator; rounding step setting; versioned recipes with snapshots in logs.
- 2026-12: Invoice import is PDF first (CSV secondary); unknown buyers are created from the invoice after a prompt; no buyer import.
- 2026-12: Delivery time comes from the server clock and is stamped automatically; signed slips locked; no driver signature.
- 2026-12: Previous farm's data and sample recipes/SOPs are not carried over.
