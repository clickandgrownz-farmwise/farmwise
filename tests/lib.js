// Shared helpers: serves the real app and points it at the local Firebase emulators. Never touches the live database.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), PROJECT = 'demo-farmwise', PORT = Number(process.env.FW_TEST_PORT || 5055);
const DB_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080', AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS = 'http://' + DB_HOST + '/v1/projects/' + PROJECT + '/databases/(default)/documents', AUTH = 'http://' + AUTH_HOST;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function appHtml(file) {
  let h = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const swap = (a, b) => { if (h.split(a).length !== 2) throw new Error('Test set-up: expected exactly one ' + a); h = h.replace(a, () => b); };
  if (!file.startsWith('order/index')) swap('firebase.initializeApp(firebaseConfig);', `firebaseConfig.projectId='${PROJECT}'; firebaseConfig.apiKey='demo'; (function(){ var init=firebase.initializeApp.bind(firebase); firebase.initializeApp=function(c,n){ var a=n?init(c,n):init(c); a.auth().useEmulator('${AUTH}',{disableWarnings:true}); a.firestore().useEmulator('127.0.0.1',${DB_HOST.split(':')[1]},{merge:true}); return a; }; })(); firebase.initializeApp(firebaseConfig);`);
  if (file.endsWith('.html')) swap("connect-src 'self'", "connect-src 'self' http://" + AUTH_HOST + " http://" + DB_HOST);
  return h;
}
function serve() {
  const html = appHtml('index.html'), order = appHtml('order/index.html'), orderJs = appHtml('order/portal.js');
  const s = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/' || p === '/index.html') { r.setHeader('content-type', 'text/html'); return r.end(html); }
    if (p === '/order/') { r.setHeader('content-type', 'text/html'); return r.end(order); }
    if (p === '/order/portal.js') { r.setHeader('content-type', 'text/javascript'); return r.end(orderJs); }
    const f = path.join(ROOT, path.normalize(p)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
  });
  return new Promise(ok => s.listen(PORT, '127.0.0.1', () => ok(s)));
}
const enc = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? new Date(v.timestampValue) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? decF(v.mapValue.fields) : null;
const decF = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const H = { authorization: 'Bearer owner', 'content-type': 'application/json' };
async function ok(r) { if (!r.ok) throw new Error(r.status + ' ' + await r.text()); return r.json(); }
const put = (p, d) => fetch(FS + '/' + p, { method: 'PATCH', headers: H, body: JSON.stringify({ fields: fields(d) }) }).then(ok);
const get = p => fetch(FS + '/' + p, { headers: H }).then(r => r.status === 404 ? null : ok(r).then(d => decF(d.fields)));
const list = p => fetch(FS + '/' + p + '?pageSize=300', { headers: H }).then(ok).then(r => (r.documents || []).map(d => ({ id: d.name.split('/').pop(), ...decF(d.fields) })));
const wipe = async () => { await fetch('http://' + DB_HOST + '/emulator/v1/projects/' + PROJECT + '/databases/(default)/documents', { method: 'DELETE', headers: H }); await fetch(AUTH + '/emulator/v1/projects/' + PROJECT + '/accounts', { method: 'DELETE', headers: H }); };
const PW = 'correct-horse-9';
const login = email => fetch(AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW, returnSecureToken: true }) }).then(ok).then(r => r.localId);
const URL_ = 'http://127.0.0.1:' + PORT + '/';
async function open(browser, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1360, height: 900 }, serviceWorkers: 'block' }, opts)), page = await ctx.newPage();
  page.problems = []; page.setDefaultTimeout(Number(process.env.FW_TIMEOUT || 30000));
  page.on('pageerror', e => page.problems.push('page error: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')));
  page.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/.test(t) && !/frame-ancestors/.test(t)) page.problems.push('blocked by CSP: ' + t); });
  page.on('dialog', d => d.accept());
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await page.goto(URL_); return page;
}
async function signIn(page, email) {
  await page.waitForSelector('#gate-signin:not([hidden])'); await page.fill('#login-email', email); await page.fill('#login-password', PW); await page.click('#gate-signin button[type=submit]');
  await page.waitForFunction(() => document.getElementById('app').style.display === 'flex' || ['noaccess', 'setup'].some(k => !document.getElementById('gate-' + k).hidden));
  return page.evaluate(() => document.getElementById('app').style.display === 'flex' ? 'app' : ['noaccess', 'setup'].find(k => !document.getElementById('gate-' + k).hidden));
}
module.exports = { chromium, serve, put, get, list, wipe, login, open, signIn, PW, PROJECT };
