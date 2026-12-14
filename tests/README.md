# Browser tests

`firebase-stub.js` is a small in-memory fake of Firebase Auth and Firestore. Load it instead of the real
`firebase-*-compat.js` scripts (route those CDN URLs to it in Playwright) so the app starts as a signed-in
admin with an empty database. Seed data with `window.__seed(collection, id, data)`, read it back from `window.__DB`.
Also route `pdf.min.js` / `pdf.worker.min.js` (pdfjs-dist 3.11.174) and mammoth to local copies when testing imports.
