# Libraries the app uses

These are copies of public libraries, served from our own site instead of other companies' servers.

To update one: replace the file with the build from the same npm package, change its version in `package.json` here,
run `sha256sum *.js *.css fonts/* > SHA256SUMS` in this folder, run the tests (see `tests/README.md`), and raise the cache
name in `service-worker.js`. The automatic checks fail if a file here does not match `SHA256SUMS`.

Licences: Firebase and pdf.js are Apache-2.0; Chart.js, jsPDF and jspdf-autotable are MIT; SheetJS is Apache-2.0;
mammoth is BSD-2-Clause; Inter and Playfair Display are under the SIL Open Font License.
