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
service-worker.js     caching worker (cache name farmwise-v10). Network-first for html/js/json, stale-while-revalidate for the rest. Skips Firebase/Google hosts.
manifest.json, icon-192.png, icon-512.png, favicon.svg, favicon-32.png, logo-mark.svg   branding
templates/SOP-template.docx   Word template users download for SOP import
docs/ROADMAP.md       decisions, backlog, known issues
firestore.rules       the database lock (farm separation and roles). firebase.json is only for local tests
vendor/               copies of the libraries and fonts the app uses, with versions and checksums (see vendor/README.md)
tests/                database rules tests, browser tests on local Firebase emulators, escaping check (see tests/README.md)
```
Keep it a single `index.html` and no bundler unless Chintan asks. If you change cached files, bump the cache name in `service-worker.js`.

## Branding (never hard-code)
`const BRAND = { product:"FarmWise", company:"Click & Grow", invoicePrefix:"INV" }` near the top of the script (search `const BRAND`). The product name is **tentative and must stay changeable from that one place** plus the favicon/logo files. Customers upload their own logo in Settings (shown in sidebar and documents only). Login footer: "(c) <year> Click & Grow. All rights reserved. FarmWise is a Click & Grow product."

## Stack
All libraries are served from `vendor/`, never a CDN: Firebase compat SDK 10.12.0 (Firestore + Auth), Chart.js, jsPDF + autotable, SheetJS (writing files only, never reading), PDF.js 3.11.174 (lazy, keep `isEvalSupported:false`), mammoth.js 1.13.1 (lazy, for .docx). A Content-Security-Policy tag at the top of `index.html` lists the only outside hosts allowed. Fonts: Inter (Playfair Display only on printed documents). Palette "Soil and water" (tokens in the first `:root`): soil #2A231E top bar, irrigation blue #1E6390 for actions and links (kept in the older `--fw-forest` names), sprout #8CBF3F brand mark, stone #F4F2EF page, loam ink #221D19 text. Status colours stay green, amber and red.
The user's old laptop is a 2014 MacBook Pro (max macOS 12), so local tooling on it is limited; prefer GitHub plus Claude Code on the web. Avoid regex lookbehind and other very new syntax (old Safari).

## Data model (Firestore)
Each farm is separate: every record lives in `farms/{farmId}/<collection>/{id}`, and `farms/{farmId}/members/{uid}` holds that person's `role`, `permissions` and `active` (removing someone sets `active:false`). `users/{uid}` only says which farm to open and gives no access. `platformAdmins/{uid}` is added by hand in the Firebase Console and lets that person set up a new farm. In code, `db.collection(name)` always points inside the current farm (`'users'` maps to `members`); `fdb` is the raw database and is for those top-level items only. Records from before farm separation are copied in by the set-up screen (`fwMoveIntoFarm`) and the originals are kept.
Collections: buyers, products, invoices, documents, germBatches, transplantLogs, sprayLogs, nutrientLogs, ipmLogs, sprayRegister (recipes), sops, tasks, expenses, rebates, commLogs, visitors, harvest, settings, users. Settings are in `settings/company` (every member can read it), `settings/finance` (bank details) and `settings/secrets` (service keys, admin only); save through `fwSaveCompany()`, which splits them. `settings/_clock` is a scratch doc used to read the server time.
- Invoice: `{buyerId,date,number,dueDate,category,notes,lines:[{productId,description,crates,unitsPerCrate,qty,price,lineTotal}],subtotal,gstAmt,total,status,...}`. Paid: `amountPaid, amountReceived, paidAt`; if received < total a `rebates` doc is created. Number format `{prefix}-{BUYERCODE}{YEAR}-{SEQ}`; prefix from Settings (`invoicePrefix`, default INV) via `invPrefix()`. Buyer `invStart` is the next sequence.
- Spray recipe (`sprayRegister`): `{name,phi,version,approvedBy,approvedAt,sprayVolPerHa,rateSets:[{name,ingredients:[{name,form:'liquid'|'powder',rateType:'perL'|'perHa'|'percent',rate}]}],history:[]}`. Everything is normalised to per litre (mL/L liquids, g/L powders; 1% = 10 mL/L or 10 g/L; per-ha uses spray volume L/ha). Spray logs store `recipeSnapshot` (rates used at the time). Old-format recipes show "Needs update" until an admin edits them.
- Farm settings (in `settings/company`): `farmStyle` ('hydro' | 'field' | 'mixed', default hydro; styles live in `FW_FARM_STYLES`, add dairy etc. there), `farmSize` + `farmSizeUnit` (ha, acre, m2, ft2), `areas:[{name,size}]` (bays/blocks; empty means the style's defaults), `harvestUnit`.
- Harvest: new fields `qty, unit` (kg, t, lb, crates, bunches, trays, bins, units), `unitKg`, `kg`, `block`, `areaHarvested`, `areaUnit`. Old records with only `crates` are read as crates. Products may have `harvestUnit`, `harvestUnitKg`.
- SOP sign-off: collection `sopSignoffs` `{sopId,sopTitle,sopVersion,sopRevision,staffName,signedAt (farm tz text),tz,signedAtMs,signedAtServer,signedByUid,signedByEmail,statement}`. SOPs carry `revision`; editing title, version or text bumps it and older signatures show "Sign again".
- Chemicals: `chemicals` `{name,active,approvalNo,form:'liquid'|'powder',phi,reentryHours,crops,supplier,minStock,archived}`. Stock is never stored: it is the sum of `stockMoves` `{chemicalId,type:'delivery'|'use'|'useBack'|'count'|'disposal',qty (signed, mL or g),unit,batch,expiry,date,sprayId,reason,by,byUid,atServer}`, which can only be added to. `storeChecks` (`items:[{text,ok,note}]`, can be marked fixed once), `chemDisposals`, `equipment`, `equipmentLogs` (`type:'clean'|'calibrate'|'service'|'repair'|'fault'`; condition and due dates are worked out from these). Labels, invoices and certificates are in `farmFiles` `{area:'chem',linkId,kind,mimeType,fileData}`. The store checklist and its interval are in `settings/company` (`storeCheckItems`, `storeCheckDays`).
- Spray log extras: `finishTime, crop, mixed, reentryHours, reentryUntil, windSpeed, windUnit, windDir, applicatorCert, contractor, stockFrom:'own'|'contractor', equipmentId, equipmentName, used:[{chemicalId,name,active,approvalNo,qty,unit,batch}], enteredBy, enteredByUid`. Approval (`approvedBy, approvedByUid, approvedAt, approvedAtServer`) locks it. Every later save needs a `history` record.
- `history` `{col,recId,action,reason,before,by,byUid,atServer}`: how a record looked before a change. The rules check that `before` is true and that sprays, chemicals and equipment cannot be changed without one. Use `ceKeptBatch()`.
- People: `staff` `{name,kind:'permanent'|'seasonal'|'contractor'|'family',contractorId,contractorName,job,starts,ends,loginUid,archived}` is readable by every member and must never hold contact details. Those are in `staffPrivate/{same id}` (`phone,email,emergencyName,emergencyPhone,notes`, only `staff_view`/`staff_edit`, can be deleted). `contractors` `{name,work,contact,phone,email,notes,archived}`. `certificates` `{ownerType:'staff'|'contractors',ownerId,kind,title,number,issuer,issued,expires,archived}` hold every certificate, insurance and calibration paper; renewing adds a new one, and `ppCover()` answers "was this valid on that date".
- Safety: `incidents` `{kind:'injury'|'nearmiss'|'hazard'|'damage',date,time,place,what,who,injury,treatment,immediate,regulator,action,actionOwner,actionDue}` can be added by any member, who sees only their own; every correction needs a reason in `history`; closed once (`closedAt,closedBy,closedByUid,closedNote`). `hazards` (every member can read), `firstAidChecks` (like `storeChecks`, kits and questions in `settings/company`: `firstAidKits,firstAidItems,firstAidDays`).
- `history` and `farmFiles` are only as readable as the record they belong to, so always query them with `col` or `area`. `farmFiles.area` is `chem`, `people`, `safety` or `trace`.
- Trace: a harvest gets `lot` (code, never changes; built by `trCode`). Harvests with a lot need a `history` copy to change, and `history/del_<id>` to delete. `boughtIn` `{lot,crop,supplier,supplierLot,qty,unit,date,...}` is produce from other growers. Invoices carry `lots:[{id,src,lot,crop,qty,unit}]` plus `lotIds` (always save both); on a signed delivery they change only through `trLotsForm` with a reason. What is left of a lot is never stored: made minus sent plus `lotMoves` `{lotId,type:'waste'|'dumped'|'count',qty (signed),unit,date,reason}`, add only.
- `lotStatus/held` `{ids,holdId}` is the one list of lots that may not be sent; the rules check every delivery against it. `holds` `{lotId,lot,reason,outcome:'released'|'dumped',closedAt...}`; only `trace_approve` ends one, and a release must be saved together with taking the lot off the list. `recalls` `{practice,reason,lots,lotIds,buyers,contacts:{buyerId:{at,by,byUid,...}},closedAt,accounted}`; each buyer is ticked once at the server time. `complaints` (trace people) and `concerns` (from staff; only the writer and `concern_view` can read them, and what was said never changes).
- Harvest inside a withholding period needs an admin and a reason, kept as `phiOverride` on the harvest.
- Delivery: signed packing slip fields on the invoice: `deliveryStatus:'delivered', deliveredAt (text, farm time zone), deliveredAtServer (server timestamp), deliveryTz, receiverName, receiverRole, signatureData, deliveryNotes`.

## Features and where they live
- App frame and Home (v2 design): the last `<script>` block in `index.html` (search `FarmWise v2`) defines the top bar search, `renderSidebar()` (grouped `FW_NAV` with icons and counts) and the new `renderDashboard()`. It replaces the older sidebar/dashboard functions of the same name earlier in the file (the old Accounts/Operations/Tasks tab code is now unused). Styles: the `FarmWise v2 look` block at the end of the main `<style>`. Next audit date/scheme are in Settings (`auditScheme`, `auditDate`).
- Permissions: `currentUserRole`, `hasPermission(key)`, `PAGE_PERMISSIONS`, `MENU_CONFIG` + `renderSidebar()`. These only decide what is shown. `firestore.rules` decides what is allowed, so change both together. A login with no member record gets no access.
- Spray page (Calculator / Recipes / Spray Log): functions prefixed `sp` (`spCompute`, `spPerLitre`, `spRound`, `openSprayRegModal`, `saveSprayReg`, `spLogFromCalc`). Top-up maths: only dose for (tank - litres left). Rounding step is a setting (`sprayRoundStep`), small amounts round finer and never to zero. Offline via Firestore persistence + service worker; "recipes last synced" stamp in localStorage `farmwise_recipes_synced`.
- SOP import (.docx via mammoth, or CSV) with preview: `sopParseText`, `sopImportFiles`, `sopImportConfirm`. SOPs have `nextReview` with overdue/due-soon badges.
- CSV import centre: `IMP_TYPES` (products, expenses, spray/nutrient/IPM logs, invoices) with downloadable templates. Buyers have no import on purpose.
- Invoice PDF import (the Invoices page "Import invoices" button): `parseInvoicePages` (pure parser, reads PDF.js text items by position), `handlePDFImportFiles`, `showImportPreview`, `confirmInvoiceImport` near the end of `index.html`. It detects unknown buyers and offers to add them (prefilled from the invoice), skips duplicates, checks totals. Tested only on one invoice layout; add a new test file for each new layout.
- FarmWise v3 block (search `FarmWise v3`, last script): settings save feedback, farm style labels (`data-fs` attributes, `fwApplyFarmStyle`), 7-day forecast and spray windows (`fwBuildWeek`, Open-Meteo), Today on the farm items on Home, clickable rows (`tr.fw-click-row` with `data-open`), stepped spray calculator (`spx*`), harvest units (`FW_HARVEST_UNITS`, `fwHarvestKg`), SOP sign-off and training records (`fwSignSop`, `fwOpenTraining`).
- FarmWise v4 block (search `FarmWise v4`): Chemicals and Equipment pages (`ce*`, `eq*`), one shared form window (`ceForm`), products used and warnings on the spray form (`_spUsed`, `ceSprayWarn`), spray approval and corrections (`openSprayView`, `approveSpray`), harvest stop (`ceHarvestHold`), due soon items on Home (`ceAttention`). `ceCommit()` saves without signal and says so.
- FarmWise v5 block (search `FarmWise v5`): People and safety page (`pp*`), with staff, contractors, safety reports, hazards, first aid and the visitor register as tabs (`_ppTab`). `ppSprayWarn()` checks certificates for the spray form and the approver, `ppHarvestBy()` fills "Harvested by" from the staff list, `ppAttention()` adds to Home.
- FarmWise v6 block (search `FarmWise v6`, last script): Trace and recall page (`tr*`, tabs in `_trTab`), the lot picker used on invoices, slips and signed deliveries (`trPick*`), `trAttention()` on Home, certificate line on documents (`trCertLine`, from `certScheme, certNumber, certExpires` in `settings/company` and `certified` on the product). Staff concerns are a tab in People and safety. Practice recall reminder: `recallDays`.
- `db.collection(x).get()` returns an empty list when access is refused. Use `fwFarm().collection(x)` in a test to see the refusal.
- Dates: use `fwLocalToday()` and `fwAddDays()`. `todayStr()` is UTC and can be a day out.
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
- Test before reporting done: syntax check the inline scripts, then run the checks in `tests/README.md` that the change can affect. State plainly what was and was not tested.
- Write plain English in answers; Chintan is not a developer.

## Security (read before changing the app)
Use the `farmwise-security` skill on every change, and `security-code-review` when login, roles, rules, money, signatures, files or typed text are involved. `.github/workflows/security.yml` runs the checks on every pull request, every push to `main` and weekly.
- `firestore.rules` is the lock. It goes live only when Chintan publishes it in the Firebase Console, so say so whenever it changes.
- Do not describe an open hole in a commit, pull request, issue or doc (the repo is public). Tell Chintan in the project thread.

## Known issues / not done (see docs/ROADMAP.md)
Gmail sending needs a new OAuth client (`GMAIL_CLIENT_ID` is blank). Spray reminder days, bays 1-4 in the spray modal and some crop/template starter data are still farm-specific and need to become per-farm settings. Two people saving at the same moment can still give two invoices the same number (the app checks, the database does not).
