---
name: farmwise-security
description: FarmWise's own security rules and checks. Use before finishing ANY change to index.html, firestore.rules, service-worker.js, home/, vendor/ or .github/, when adding a page, field, collection, role, import, upload or outside service, and when asked if FarmWise is safe.
---

# FarmWise security

Use this on every change to the app, then use the `security-code-review` skill on the diff if the change touches login,
roles, database rules, money, signatures, files or anything typed by a person.

## Rules that must stay true
1. **The database decides, not the page.** Hiding a button is not protection. A new collection or field that matters needs a rule in `firestore.rules` and a test in `tests/rules.test.js`, including who is refused.
2. **Farms never mix.** Read and write through `db.collection(...)`, which stays inside the current farm. Use `fdb` only for `users`, `platformAdmins` and `farms/{id}` themselves.
3. **No default access.** A login with no member record gets nothing. Never fall back to a role.
4. **Escape everything that was typed or stored.** Use `fwEsc()` in HTML, `fwJs()` inside an `onclick`, `fwUrl()` in `src` and `href`. Prefer `textContent`. Add an exception to `tests/escaping-allowed.json` only after reading where the value comes from.
5. **Files are checked by content** with `fwReadFile()`, never by name or by what the browser says the type is.
6. **Money and signatures.** No negative amounts. Paid amounts and signed deliveries stay locked. The signing time comes from the server.
7. **Private settings stay private.** Bank details live in `settings/finance`, service keys in `settings/secrets`. Never put either in `settings/company`, which every member can read. Never commit a secret; the repo is public.
8. **No new outside hosts or script tags** without adding a copy to `vendor/` or, for a data service, the host to the page's Content-Security-Policy.

## Checks to run (see tests/README.md)
Run the ones the change can affect. Report exactly what ran and what did not.
- `npm run escaping`: any change to `index.html`.
- `npm run rules`: any change to `firestore.rules`.
- `npm run app`: any change to `index.html`, `firestore.rules` or `vendor/`.

## Reporting
The repo and its pull requests are public. Tell Chintan about an open hole privately in the project thread. Do not describe
it in a commit, pull request, issue or doc until the fix is live. The rules go live only when Chintan publishes them in the
Firebase Console, so always say when `firestore.rules` changed.
