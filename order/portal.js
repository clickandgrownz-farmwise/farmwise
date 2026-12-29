// The page where a buyer sees what is available and places an order.
// It writes text with textContent only, never as HTML, so nothing typed by anyone can run here.
// firestore.rules decides what this login may read and write: its own prices and orders, never another buyer's.
const firebaseConfig = {
  apiKey: "AIzaSyCDEPnvQcAzR0avXvU-2i48Hi3CvS36U0M",
  authDomain: "farmwise-1993.firebaseapp.com",
  projectId: "farmwise-1993",
  appId: "1:762294729913:web:e9ce63622ef2b359c32f68"
};
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth(), fdb = firebase.firestore();
const $ = id => document.getElementById(id);
const LEVELS = { none: 'None left', low: 'Low', medium: 'Medium', high: 'High' };
const STATES = { placed: 'Waiting for the farm', accepted: 'Accepted', delivered: 'Delivered', declined: 'Declined', cancelled: 'Cancelled' };
let farm = null, me = null, info = {}, items = [], page = {}, stock = {}, want = {}, stops = [], timer = null, busy = false;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function show(name) { ['wait', 'signin', 'closed', 'shop'].forEach(k => { $(k).hidden = k !== name; }); $('out').hidden = name === 'signin' || name === 'wait'; }
function closed(msg) { $('closed-msg').textContent = msg; show('closed'); }
const denied = e => !!e && e.code === 'permission-denied';
const crates = n => n + (n === 1 ? ' crate' : ' crates');
const money = n => '$' + n.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' });
const pid = id => new firebase.firestore.FieldPath('left', id);

// ---------- signing in
$('signin').addEventListener('submit', async e => {
  e.preventDefault(); $('signin-msg').textContent = '';
  try { await auth.signInWithEmailAndPassword($('email').value.trim(), $('password').value); $('password').value = ''; }
  catch (x) { $('signin-msg').textContent = x.code === 'auth/network-request-failed' ? 'No connection. Try again.' : 'That email and password do not match.'; }
});
$('forgot').addEventListener('click', async () => {
  const email = $('email').value.trim(); if (!email) { $('signin-msg').textContent = 'Type your email first.'; $('email').focus(); return; }
  try { await auth.sendPasswordResetEmail(email); } catch (x) { /* same answer either way, so nobody can test which emails exist */ }
  $('signin-msg').textContent = 'If that email has a login, a message is on its way. Follow the link in it to choose a password.';
});
$('out').addEventListener('click', () => auth.signOut());
auth.onAuthStateChanged(user => { stops.forEach(f => f()); stops = []; clearInterval(timer); want = {}; if (!user) { $('farm').textContent = 'Place an order'; show('signin'); return; } open(user); });

async function open(user) {
  show('wait');
  try {
    const ptr = await fdb.collection('users').doc(user.uid).get(), id = ptr.exists && ptr.data().farmId; if (!id) return closed('This login is not linked to a farm.');
    farm = fdb.collection('farms').doc(id); const u = await farm.collection('portalUsers').doc(user.uid).get();
    if (!u.exists) return location.replace('../'); // someone who works on the farm
    me = Object.assign({ uid: user.uid }, u.data()); if (!me.active) return closed('Your access has been removed. Contact the farm if you think this is a mistake.');
    const got = await Promise.all([farm.collection('portal').doc('info').get(), farm.collection('portal').doc('items').get(), farm.collection('portalBuyers').doc(me.buyerId).get()]);
    if (!got[0].exists) return closed('The farm has not opened ordering yet.');
    info = got[0].data(); items = (got[1].exists && got[1].data().list) || []; page = got[2].exists ? got[2].data() : {};
  } catch (x) { console.error(x); return closed(denied(x) ? 'Online ordering is switched off. Contact the farm to order.' : 'Could not connect. Check your internet and open the page again.'); }
  $('farm').textContent = info.name || 'Place an order'; document.title = info.name ? 'Order from ' + info.name : 'Place an order';
  drawInfo(); drawItems(); drawComing(); show('shop');
  const later = f => () => { if (farm) f(); }, watch = (ref, f) => stops.push(ref.onSnapshot(f, x => { if (denied(x)) closed('Online ordering is switched off. Contact the farm to order.'); }));
  watch(farm.collection('portal').doc('info'), s => { const was = info.show; if (s.exists) info = s.data(); drawInfo(); if (was !== info.show) location.reload(); });
  watch(farm.collection('portal').doc('items'), s => { items = (s.exists && s.data().list) || []; drawItems(); levels(); });
  watch(farm.collection('portalBuyers').doc(me.buyerId), s => { page = s.exists ? s.data() : {}; drawItems(); drawComing(); });
  watch(farm.collection('portalOrders').where('buyerId', '==', me.buyerId), s => drawMine(s.docs.filter(d => !d.metadata.hasPendingWrites).map(d => d.data()))); // listed only once the farm really has it
  if (info.show === 'exact') watch(farm.collection('portal').doc('stock'), s => { const l = (s.exists && s.data().left) || {}; stock = {}; items.forEach(i => { stock[i.id] = l[i.id] || 0; }); drawStock(); });
  else { await levels(); timer = setInterval(later(() => { if (!document.hidden) levels(); }), 30000); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && me && info.show === 'level' && !$('shop').hidden) levels(); });
// Farms that show Low, Medium or High: the database opens only the document that is true right now.
async function levels() {
  if (info.show !== 'level') return;
  await Promise.all(items.map(async i => {
    const order = [stock[i.id], 'high', 'medium', 'low', 'none'].filter((k, n, a) => LEVELS[k] && a.indexOf(k) === n);
    for (const k of order) { try { await farm.collection('portalLevel').doc(i.id).collection('is').doc(k).get({ source: 'server' }); stock[i.id] = k; return; } catch (x) { if (!denied(x)) return; } }
    stock[i.id] = 'none';
  }));
  drawStock();
}

// ---------- drawing
function openDays() { const now = Date.now(); return Object.keys(info.closes || {}).filter(d => info.closes[d].toMillis() > now).sort(); }
function drawInfo() {
  $('note').textContent = info.note || ''; $('note').hidden = !info.note;
  const days = info.open ? openDays() : [], had = $('day').value; $('day').replaceChildren(...days.map(d => { const o = el('option', '', day(d)); o.value = d; return o; })); if (days.includes(had)) $('day').value = had;
  const ways = [info.phone ? 'call ' + info.phone : '', info.email ? 'email ' + info.email : ''].filter(Boolean).join(' or ');
  $('change').textContent = 'An order cannot be changed here once it is placed. To change it, ' + (ways || 'contact the farm') + '.';
  $('go').disabled = !days.length; $('day').disabled = !days.length; drawCloses();
}
function drawCloses() {
  const d = $('day').value; $('closes').textContent = !info.open ? 'Ordering is closed at the moment. You can still see your orders below.' : !d ? 'There are no delivery days to choose right now. Contact the farm.' : 'Order before ' + info.closes[d].toDate().toLocaleString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: info.tz || undefined }) + '.';
}
$('day').addEventListener('change', drawCloses);
function drawItems() {
  $('items').replaceChildren(...items.map(i => {
    const row = el('div', 'item'), name = el('div', 'name', i.name), box = el('input'), price = (page.prices || {})[i.id];
    name.append(el('small', '', [price ? money(price) + (i.unit ? ' per ' + i.unit : ' each') : '', i.upc + ' ' + (i.unit || 'units') + ' in a crate'].filter(Boolean).join(', '))); if (i.note) name.append(el('small', '', i.note));
    const left = el('div', 'stock'); left.id = 'left-' + i.id;
    box.type = 'number'; box.min = 0; box.step = 1; box.inputMode = 'numeric'; box.placeholder = 'Crates'; box.id = 'n-' + i.id; box.setAttribute('aria-label', 'Crates of ' + i.name); box.value = want[i.id] || '';
    box.addEventListener('input', () => { const n = Math.floor(Number(box.value)); if (n > 0) want[i.id] = n; else delete want[i.id]; sum(); });
    row.append(name, left, box); return row;
  }));
  if (!items.length) $('items').append(el('p', 'note', 'Nothing is listed at the moment.'));
  drawStock(); sum();
}
function none(id) { return info.show === 'exact' ? !(stock[id] > 0) : stock[id] === 'none'; }
function drawStock() {
  items.forEach(i => { const e = $('left-' + i.id), s = stock[i.id], box = $('n-' + i.id); if (!e) return; const out = s != null && none(i.id);
    e.textContent = s == null ? '' : info.show === 'exact' ? (s > 0 ? crates(s) + ' left' : 'None left') : LEVELS[s]; e.className = 'stock' + (out ? ' none' : s === 'low' ? ' low' : ''); box.disabled = out; if (out && want[i.id]) { delete want[i.id]; box.value = ''; } });
  sum();
}
function picked() { return items.filter(i => want[i.id] > 0); }
function sum() {
  const p = picked(), n = p.reduce((t, i) => t + want[i.id], 0), all = p.every(i => (page.prices || {})[i.id]), cost = p.reduce((t, i) => t + want[i.id] * i.upc * ((page.prices || {})[i.id] || 0), 0);
  $('sum').textContent = n ? crates(n) + (all ? ', ' + money(cost) + ' before tax' : '') : '';
}
function card(title, state, stateText, lines, more) { const c = el('div', 'card'); c.append(el('strong', '', title), el('span', 'state ' + state, stateText), el('p', '', lines)); if (more) c.append(el('p', '', more)); return c; }
const text = l => l.map(x => crates(x.crates) + ' of ' + x.name).join(', ');
function drawMine(list) {
  const name = id => (items.find(i => i.id === id) || { name: 'Product' }).name;
  list.sort((a, b) => (b.nowDate || b.date).localeCompare(a.nowDate || a.date));
  $('mine').replaceChildren(...list.slice(0, 20).map(o => card(day(o.nowDate || o.date), STATES[o.status] ? o.status : '', STATES[o.status] || '', text(o.now || Object.keys(o.take).map(id => ({ name: name(id), crates: o.take[id] }))), [o.number ? 'Number ' + o.number : '', o.reason ? 'The farm says: ' + o.reason : ''].filter(Boolean).join('. '))));
  if (!list.length) $('mine').append(el('p', 'muted', 'You have not placed an order here yet.'));
}
function drawComing() { const l = page.coming || []; $('coming-box').hidden = !l.length; $('coming').replaceChildren(...l.map(o => card(day(o.date), '', '', text(o.lines)))); }

// ---------- placing the order
$('order').addEventListener('submit', e => {
  e.preventDefault(); const p = picked(), say = t => { $('order-msg').textContent = t; }; say('');
  if (!$('day').value) return say('Choose a delivery day.'); if (!p.length) return say('Type the number of crates next to what you want.'); if (p.length > 12) return say('One order can hold 12 products. Place a second order for the rest.');
  const over = info.show === 'exact' && p.find(i => want[i.id] > stock[i.id]); if (over) return say('Only ' + crates(stock[over.id]) + ' of ' + over.name + ' left.');
  $('confirm-list').replaceChildren(...p.map(i => { const li = el('li'); li.append(el('span', '', i.name), el('strong', '', crates(want[i.id]))); return li; }));
  $('confirm-text').textContent = 'For ' + day($('day').value) + '. ' + $('sum').textContent + '. Once you place it, only the farm can change it.'; $('confirm-msg').textContent = '';
  $('order').hidden = true; $('confirm').hidden = false; $('place').focus();
});
$('back').addEventListener('click', () => { $('confirm').hidden = true; $('order').hidden = false; });
$('place').addEventListener('click', async () => {
  if (busy) return; busy = true; $('place').disabled = true; $('confirm-msg').textContent = '';
  const p = picked(), ref = farm.collection('portalOrders').doc(), b = fdb.batch(), take = {}, change = []; p.forEach(i => { take[i.id] = want[i.id]; change.push(pid(i.id), firebase.firestore.FieldValue.increment(-want[i.id])); });
  b.set(ref, { buyerId: me.buyerId, date: $('day').value, take, note: $('say').value.trim(), status: 'placed', byUid: me.uid, byEmail: me.email, atServer: firebase.firestore.FieldValue.serverTimestamp() });
  b.update(farm.collection('portal').doc('stock'), ...change, 'lastOrder', ref.id); // both or neither: the order and the stock it takes
  try { await b.commit(); want = {}; $('say').value = ''; $('confirm').hidden = true; $('order').hidden = false; drawItems(); $('mine-h').scrollIntoView({ behavior: 'smooth' }); }
  catch (x) { console.error(x); $('confirm-msg').textContent = denied(x) ? (openDays().includes($('day').value) ? 'Not placed. There is not enough left of something on your order. Go back, lower the crates and try again.' : 'Not placed. Ordering for that day has just closed.') : 'Not placed. Check your internet and try again.'; }
  busy = false; $('place').disabled = false; levels();
});
