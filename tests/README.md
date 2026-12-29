# Checks

These run the real app and the real database rules on a private copy of Firebase on your own computer. They never touch the live database.
They also run by themselves on GitHub on every change and every Monday (see `.github/workflows/security.yml`).

Needs Node 22 and Java 11 or newer. In this folder:

```
npm ci --ignore-scripts
npx playwright install chromium
npm run escaping     typed or stored text is never put in the page unescaped
npm run rules        the database lock: strangers, other farms, removed people and each role
npm run app          the app in a browser: login, moving old records, every page, deliveries, exports, imports, uploads
```

- `rules.test.js`: who is allowed and who is refused, for each kind of record.
- `app.test.js`, `files.test.js`: use the app the way a person would. `lib.js` holds the shared set-up.
- `chemicals.test.js`: products, stock, equipment, spray approval and corrections, the harvest stop, and saving without signal.
- `people.test.js`: staff, contractors, expired papers on the spray form, safety reports, hazards, first aid and the visitors tab.
- `trace.test.js`: lot codes, lots on invoices and slips, tracing both ways, the balance, holds, recalls, complaints and staff concerns.
- `water.test.js`: reading lab figures, limits, failed tests that hold lots, water sources and use, soil records, wash checks and treatments.
- `audit.test.js`: checklist answers, actions, pasted question lists, finishing a check, plans and figures, and what the audit pack holds and leaves out.
- `timesheets.test.js`: the crew day sheet, confirming, approving and correcting hours, pay rates, kg an hour and labour cost, and the payroll file.
- `money.test.js`: expenses, bills, approving, payments, cancelling, two people at once, deleting, imports, the reports and the receipt.
- `sales.test.js`: season rates, standing orders, the pick list, harvest dates, the buyer portal (stock, placing, answering, removed access) and the weekly report.
- `check-escaping.js`: reads `index.html`. `escaping-allowed.json` lists the few expressions a person read and judged safe.

Run one test file on its own with `npx firebase emulators:exec --config ../firebase.json --project demo-farmwise --only auth,firestore "node chemicals.test.js"`.

When adding a new invoice layout to the PDF import, add a made-up example of it here. Never use a real customer's invoice.
