# FarmWise - Claude Code context

## What this is
FarmWise is a farm operations and business dashboard sold as a subscription (SaaS) to fresh-produce growers. It is a **Click & Grow** product. Owner and decision-maker: Chintan Mistry (Click & Grow, Christchurch NZ). Target: global scaling, minimal running cost, free to start.

The product started from a private farm dashboard. **No data, name, logo, address or bank detail from that farm may appear anywhere in this repo.** All example/placeholder text must be neutral (e.g. "Fresh Produce Co", "Jane Smith", "FPC"). No sample SOPs or spray recipes are built in. Demo data comes only from a seed script (not written yet) containing made-up data.

## Repo and hosting
- GitHub: `clickandgrownz-farmwise/farmwise` (public only because free GitHub Pages needs it; nothing secret may ever be committed)
- Live: https://clickandgrownz-farmwise.github.io/farmwise/ (GitHub Pages, branch `main`, root). Pushing to `main` publishes the site, so work on branches and merge.
- Planned domain: app.clickandgrow.nz. Possible later move to Firebase Hosting (then the repo can go private).
- Firebase project: `farmwise-1993` (Spark/free plan). Firestore `(default)` in australia-southeast1, production mode. Email/Password auth. Authorized domain includes `clickandgrownz-farmwise.github.io`.
- The Firebase web config in `index.html` is public by design; security comes from Firestore rules, not from hiding it.

## Files
```
index.html            the whole app (~13.6k lines: HTML, CSS, JS inline). This IS the source. No build step.
service-worker.js     caching worker (cache name farmwise-v8). Network-first for html/js/json, stale-while-revalidate for the rest. Skips Firebase/Google hosts.
manifest.json, icon-192.png, icon-512.png, favicon.svg, favicon-32.png, logo-mark.svg   branding
templates/SOP-template.docx   Word template users download for SOP import
docs/ROADMAP.md       decisions, backlog, known issues
tests/firebase-stub.js   in-memory fake of firebase auth + firestore for browser tests
tests/libraries/   list of the CDN libraries in index.html so GitHub Dependabot can warn about them. Change a version in index.html and package.json together, then run `node tests/libraries/check.js`
```
Keep it a single `index.html` and no bundler unless Chintan asks. If you change cached files, bump the cache name in `service-worker.js`.

## Branding (never hard-code)
`const BRAND = { product:"FarmWise", company:"Click & Grow", invoicePrefix:"INV" }` near the top of the script (search `const BRAND`). The product name is **tentative and must stay changeable from that one place** plus the favicon/logo files. Customers upload their own logo in Settings (shown in sidebar and documents only). Login footer: "(c) <year> Click & Grow. All rights reserved. FarmWise is a Click & Grow product."

## Stack
Firebase compat SDK 10.12.0 via script tags (Firestore + Auth), Chart.js, jsPDF + autotable, SheetJS, PDF.js 3.11.174 (lazy, cdnjs), mammoth.js 1.8.0 (lazy, jsDelivr, for .docx). Fonts: Inter (Playfair Display only on printed documents). Palette "Soil and water" (tokens in the first `:root`): soil #2A231E top bar, irrigation blue #1E6390 for actions and links (kept in the older `--fw-forest` names), sprout #8CBF3F brand mark, stone #F4F2EF page, loam ink #221D19 text. Status colours stay green, amber and red.
The user's old laptop is a 2014 MacBook Pro (max macOS 12), so local tooling on it is limited; prefer GitHub plus Claude Code on the web. Avoid regex lookbehind and other very new syntax (old Safari).

## Data model (Firestore)
Collections: buyers, products, invoices, documents, germBatches, transplantLogs, sprayLogs, nutrientLogs, ipmLogs, sprayRegister (recipes), sops, tasks, expenses, rebates, commLogs, visitors, harvest, settings, users. Settings are in `settings/company`. `settings/_clock` is a scratch doc used to read the server time.
- Invoice: `{buyerId,date,number,dueDate,category,notes,lines:[{productId,description,crates,unitsPerCrate,qty,price,lineTotal}],subtotal,gstAmt,total,status,...}`. Paid: `amountPaid, amountReceived, paidAt`; if received < total a `rebates` doc is created. Number format `{prefix}-{BUYERCODE}{YEAR}-{SEQ}`; prefix from Settings (`invoicePrefix`, default INV) via `invPrefix()`. Buyer `invStart` is the next sequence.
- Spray recipe (`sprayRegister`): `{name,phi,version,approvedBy,approvedAt,sprayVolPerHa,rateSets:[{name,ingredients:[{name,form:'liquid'|'powder',rateType:'perL'|'perHa'|'percent',rate}]}],history:[]}`. Everything is normalised to per litre (mL/L liquids, g/L powders; 1% = 10 mL/L or 10 g/L; per-ha uses spray volume L/ha). Spray logs store `recipeSnapshot` (rates used at the time). Old-format recipes show "Needs update" until an admin edits them.
- Farm settings (in `settings/company`): `farmStyle` ('hydro' | 'field' | 'mixed', default hydro; styles live in `FW_FARM_STYLES`, add dairy etc. there), `farmSize` + `farmSizeUnit` (ha, acre, m2, ft2), `areas:[{name,size}]` (bays/blocks; empty means the style's defaults), `harvestUnit`.
- Harvest: new fields `qty, unit` (kg, t, lb, crates, bunches, trays, bins, units), `unitKg`, `kg`, `block`, `areaHarvested`, `areaUnit`. Old records with only `crates` are read as crates. Products may have `harvestUnit`, `harvestUnitKg`.
- SOP sign-off: collection `sopSignoffs` `{sopId,sopTitle,sopVersion,sopRevision,staffName,signedAt (farm tz text),tz,signedAtMs,signedAtServer,signedByUid,signedByEmail,statement}`. SOPs carry `revision`; editing title, version or text bumps it and older signatures show "Sign again".
- Delivery: signed packing slip fields on the invoice: `deliveryStatus:'delivered', deliveredAt (text, farm time zone), deliveredAtServer (server timestamp), deliveryTz, receiverName, receiverRole, signatureData, deliveryNotes`.

## Features and where they live
- App frame and Home (v2 design): the last `<script>` block in `index.html` (search `FarmWise v2`) defines the top bar search, `renderSidebar()` (grouped `FW_NAV` with icons and counts) and the new `renderDashboard()`. It replaces the older sidebar/dashboard functions of the same name earlier in the file (the old Accounts/Operations/Tasks tab code is now unused). Styles: the `FarmWise v2 look` block at the end of the main `<style>`. Next audit date/scheme are in Settings (`auditScheme`, `auditDate`).
- Permissions: `currentUserRole`, `hasPermission(key)`, `PAGE_PERMISSIONS`, `MENU_CONFIG` + `renderSidebar()`. First user without a users doc becomes `admin`.
- Spray page (Calculator / Recipes / Spray Log): functions prefixed `sp` (`spCompute`, `spPerLitre`, `spRound`, `openSprayRegModal`, `saveSprayReg`, `spLogFromCalc`). Top-up maths: only dose for (tank - litres left). Rounding step is a setting (`sprayRoundStep`), small amounts round finer and never to zero. Offline via Firestore persistence + service worker; "recipes last synced" stamp in localStorage `farmwise_recipes_synced`.
- SOP import (.docx via mammoth, or CSV) with preview: `sopParseText`, `sopImportFiles`, `sopImportConfirm`. SOPs have `nextReview` with overdue/due-soon badges.
- CSV import centre: `IMP_TYPES` (products, expenses, spray/nutrient/IPM logs, invoices) with downloadable templates. Buyers have no import on purpose.
- Invoice PDF import (the Invoices page "Import invoices" button): `parseInvoicePages` (pure parser, reads PDF.js text items by position), `handlePDFImportFiles`, `showImportPreview`, `confirmInvoiceImport` near the end of `index.html`. It detects unknown buyers and offers to add them (prefilled from the invoice), skips duplicates, checks totals. Tested only on one invoice layout; add a new test file for each new layout.
- FarmWise v3 block (search `FarmWise v3`, last script): settings save feedback, farm style labels (`data-fs` attributes, `fwApplyFarmStyle`), 7-day forecast and spray windows (`fwBuildWeek`, Open-Meteo), Today on the farm items on Home, clickable rows (`tr.fw-click-row` with `data-open`), stepped spray calculator (`spx*`), harvest units (`FW_HARVEST_UNITS`, `fwHarvestKg`), SOP sign-off and training records (`fwSignSop`, `fwOpenTraining`).
- Delivery stamping: `serverNow()`, `fmtInTz()`, `farmTz()`; date/time inputs on the delivery modal are read-only; signed slips are locked; signing is refused offline. Settings has a Time zone select (defaults to browser zone).

## Product decisions already made (do not reverse without asking)
- **Pricing is undecided.** Do not write prices into the UI or docs; say "TBD, premium tier".
- Packing slip needs only: driver role for access, receiver signature, automatic tamper-proof date/time. **No driver signature.**
- Country/time zone/location to be captured at customer signup; weather, time zone, currency and tax name/rate hang off it. Signup flow not built yet.
- One Spray page (not separate register and log). Recipes are admin-only to edit, versioned, with history.
- Harvest and rebates have no import by design (harvest is tied to transplant batches; rebates come from paid invoices).
- Gmail contacts sync was removed; email must not be tied to one provider (see roadmap).
- Real data of the previous farm is never migrated. UI/UX redesign is the next big phase and is a priority.

## Working rules
- Never commit secrets or customer data. Never add the previous farm's name, logo, bank or address.
- Before changing security-sensitive behaviour (rules, roles, billing) explain the plan to Chintan first.
- He prefers to talk through big changes before building, then asks for "build it now". Confirm scope in one short message for anything large.
- Test before reporting done: syntax check the inline scripts, then run browser tests with `tests/firebase-stub.js` (Playwright; route CDN scripts to local copies or stubs). State plainly what was and was not tested.
- Write plain English in answers; Chintan is not a developer.

## Known issues / not done (see docs/ROADMAP.md)
Security rules are only "any signed-in user"; roles are enforced in the browser only. `uploadDocument()` references an undefined `path`. The AI-based importer (`importBuyerFromFile` and similar) calls the Anthropic API from the browser with no key and is broken, so it should be removed or moved behind a backend. Gmail sending needs a new OAuth client (`GMAIL_CLIENT_ID` is blank). Spray reminder days, bays 1-4 in the spray modal and some crop/template starter data are still farm-specific and need to become per-farm settings.
