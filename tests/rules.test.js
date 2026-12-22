// Proves the database lock: strangers, other farms, and staff without permission are refused.
const { test, before, after, beforeEach } = require('node:test');
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment, assertFails: no, assertSucceeds: yes } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, writeBatch, serverTimestamp, setLogLevel } = require('firebase/firestore');
setLogLevel('silent');
let env;
const now = serverTimestamp;
const PRESET = {
  manager: ['inv_view', 'inv_create', 'inv_edit', 'inv_pay', 'inv_send', 'ps_view', 'ps_deliver', 'ps_send', 'buy_view', 'buy_edit', 'prod_view', 'sales_view', 'exp_view', 'stmt_view', 'stmt_send', 'aging_view', 'comms_view', 'comms_send', 'docs_view', 'docs_upload', 'ops_view', 'ops_germ', 'ops_transplant', 'ops_spray', 'ops_nutrient', 'ops_ipm', 'ops_sops', 'ops_edit'],
  accounts: ['inv_view', 'inv_pay', 'inv_send', 'ps_view', 'buy_view', 'sales_view', 'exp_view', 'exp_edit', 'stmt_view', 'stmt_send', 'aging_view', 'docs_view'],
  driver: ['ps_view', 'ps_deliver', 'inv_view', 'ops_view', 'ops_transplant']
};
const inv = x => Object.assign({ number: 'INV-1', buyerId: 'b1', date: '2026-01-01', lines: [{ qty: 1, price: 100 }], subtotal: 100, gstAmt: 15, total: 115, status: 'unpaid' }, x);
const as = uid => env.authenticatedContext(uid).firestore();
const A = (db, ...p) => doc(db, 'farms', 'farmA', ...p), AC = (db, c) => collection(db, 'farms', 'farmA', c);
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-farmwise', firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } }); });
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore(), m = (f, u, role, active = true) => setDoc(doc(db, 'farms', f, 'members', u), { email: u + '@example.com', name: u, role, permissions: PRESET[role] || [], active });
    await setDoc(doc(db, 'platformAdmins', 'boss'), { note: 'x' });
    await setDoc(doc(db, 'farms', 'farmA'), { name: 'A', createdBy: 'adminA' }); await setDoc(doc(db, 'farms', 'farmB'), { name: 'B', createdBy: 'adminB' });
    await Promise.all([m('farmA', 'adminA', 'admin'), m('farmA', 'mgr', 'manager'), m('farmA', 'acc', 'accounts'), m('farmA', 'drv', 'driver'), m('farmA', 'none', 'custom'), m('farmA', 'gone', 'admin', false), m('farmB', 'adminB', 'admin')]);
    await setDoc(A(db, 'invoices', 'open'), inv()); await setDoc(A(db, 'invoices', 'paid'), inv({ number: 'INV-2', status: 'paid' }));
    await setDoc(A(db, 'invoices', 'signed'), inv({ number: 'INV-3', deliveryStatus: 'delivered', receiverName: 'Pat', signatureData: 'x', deliveredAt: 't' }));
    await setDoc(A(db, 'invoices', 'draftSigned'), inv({ number: 'INV-4', status: 'draft', isDraftPS: true, total: 0, subtotal: 0, gstAmt: 0, deliveryStatus: 'delivered', receiverName: 'Pat', signatureData: 'x' }));
    await setDoc(A(db, 'expenses', 'e1'), { amount: 5, total: 5, supplier: 's' }); await setDoc(A(db, 'buyers', 'b1'), { name: 'B', invStart: 1 });
    await setDoc(A(db, 'settings', 'company'), { company: 'A' }); await setDoc(A(db, 'settings', 'finance'), { bankAcc: '1' }); await setDoc(A(db, 'settings', 'secrets'), { weatherKey: 'k' });
    await setDoc(A(db, 'sopSignoffs', 's1'), { staffName: 'x' }); await setDoc(A(db, 'tasks', 't1'), { name: 't' }); await setDoc(A(db, 'sprayRegister', 'r1'), { name: 'r' });
    await setDoc(doc(db, 'buyers', 'old1'), { name: 'Old' }); await setDoc(doc(db, 'users', 'adminA'), { role: 'admin', email: 'a', farmId: 'farmA' });
    await setDoc(doc(db, 'users', 'stranger'), { role: 'admin', email: 'bad@example.com' }); // the old way in
  });
});
const COLS = ['members', 'settings', 'invoices', 'buyers', 'products', 'rebates', 'expenses', 'documents', 'commLogs', 'crops', 'germBatches', 'transplantLogs', 'sprayLogs', 'nutrientLogs', 'ipmLogs', 'harvest', 'sprayRegister', 'sops', 'sopSignoffs', 'tasks', 'visitors'];
test('not signed in: nothing', async () => {
  const db = env.unauthenticatedContext().firestore();
  for (const c of COLS) { await no(getDocs(AC(db, c))); await no(setDoc(A(db, c, 'x'), { a: 1 })); }
  await no(getDoc(doc(db, 'users', 'adminA'))); await no(getDocs(collection(db, 'buyers')));
});
for (const who of ['stranger', 'adminB', 'gone']) test(who + ' (new login, another farm\'s admin, removed person) cannot touch farm A', async () => {
  const db = as(who);
  for (const c of COLS) { await no(getDocs(AC(db, c))); await no(setDoc(A(db, c, 'x'), { a: 1 })); await no(deleteDoc(A(db, c, 'open'))); }
  await no(getDoc(A(db, 'invoices', 'open'))); await no(getDoc(doc(db, 'farms', 'farmA'))); await no(updateDoc(doc(db, 'farms', 'farmA'), { name: 'mine' }));
  await no(getDocs(collection(db, 'buyers'))); await no(getDocs(collection(db, 'users'))); await no(getDocs(collection(db, 'farms')));
});
test('nobody can make themselves an admin', async () => {
  await no(setDoc(A(as('stranger'), 'members', 'stranger'), { role: 'admin', permissions: [], active: true }));
  await no(updateDoc(A(as('drv'), 'members', 'drv'), { role: 'admin' })); await no(updateDoc(A(as('drv'), 'members', 'drv'), { permissions: ['exp_view'] }));
  await no(updateDoc(A(as('gone'), 'members', 'gone'), { active: true })); await no(setDoc(doc(as('stranger'), 'platformAdmins', 'stranger'), { a: 1 }));
  await no(setDoc(doc(as('stranger'), 'farms', 'mine'), { name: 'x', createdBy: 'stranger' }));
  await no(updateDoc(doc(as('drv'), 'users', 'drv'), { role: 'admin' }));
  await yes(setDoc(doc(as('stranger'), 'users', 'stranger'), { farmId: 'farmA' }, { merge: true })); await no(getDocs(AC(as('stranger'), 'invoices')));
  await yes(updateDoc(A(as('drv'), 'members', 'drv'), { name: 'Dee', phone: '1' })); await no(updateDoc(A(as('drv'), 'members', 'mgr'), { name: 'x' }));
});
test('admin manages people, but cannot lock themselves out or delete people', async () => {
  const db = as('adminA');
  await yes(setDoc(A(db, 'members', 'new1'), { email: 'n', name: 'n', role: 'driver', permissions: [], active: true })); await yes(updateDoc(A(db, 'members', 'drv'), { active: false })); await yes(updateDoc(A(db, 'members', 'drv'), { active: true, role: 'manager' }));
  await no(updateDoc(A(db, 'members', 'adminA'), { active: false })); await no(updateDoc(A(db, 'members', 'adminA'), { role: 'driver' })); await no(deleteDoc(A(db, 'members', 'drv')));
  await no(setDoc(A(db, 'members', 'new2'), { role: 'owner', permissions: [], active: true })); await no(setDoc(A(db, 'members', 'new2'), { role: 'driver', permissions: 'all', active: true }));
});
test('driver sees deliveries, not money or settings', async () => {
  const db = as('drv');
  await yes(getDocs(query(AC(db, 'invoices'), orderBy('date', 'desc')))); await yes(getDocs(AC(db, 'buyers'))); await yes(getDoc(A(db, 'settings', 'company'))); await yes(getDocs(AC(db, 'tasks')));
  await no(getDocs(AC(db, 'expenses'))); await no(getDocs(AC(db, 'rebates'))); await no(getDocs(AC(db, 'documents'))); await no(getDoc(A(db, 'settings', 'finance'))); await no(getDoc(A(db, 'settings', 'secrets')));
  await no(updateDoc(A(db, 'invoices', 'open'), { status: 'paid' })); await no(updateDoc(A(db, 'invoices', 'open'), { total: 1 })); await no(deleteDoc(A(db, 'invoices', 'open'))); await no(addDoc(AC(db, 'invoices'), inv()));
  await no(updateDoc(A(db, 'settings', 'company'), { company: 'x' })); await yes(updateDoc(A(db, 'tasks', 't1'), { lastDone: 'd' })); await no(updateDoc(A(db, 'tasks', 't1'), { name: 'x' }));
  await yes(addDoc(AC(db, 'transplantLogs'), { a: 1 })); await no(addDoc(AC(db, 'sprayLogs'), { a: 1 }));
});
const sign = t => ({ deliveryStatus: 'delivered', receiverName: 'Pat', receivedBy: 'Pat', receiverRole: '', signatureData: 'x', deliveredAt: 't', signedAt: 't', deliveryNotes: '', deliveryTz: 'UTC', deliveredAtServer: t, updatedAt: now() });
test('deliveries: signed once, with the real time, then locked', async () => {
  await no(updateDoc(A(as('drv'), 'invoices', 'open'), sign(new Date('2020-01-01')))); await no(updateDoc(A(as('acc'), 'invoices', 'open'), sign(now())));
  await yes(updateDoc(A(as('drv'), 'invoices', 'open'), sign(now())));
  for (const w of ['drv', 'mgr', 'adminA']) { await no(updateDoc(A(as(w), 'invoices', 'open'), { demo: true })); await no(updateDoc(A(as(w), 'invoices', 'open'), sign(now()))); await no(updateDoc(A(as(w), 'invoices', 'signed'), { receiverName: 'Else' })); await no(updateDoc(A(as(w), 'invoices', 'signed'), { deliveryStatus: '' })); await no(updateDoc(A(as(w), 'invoices', 'signed'), { total: 1 })); await no(updateDoc(A(as(w), 'invoices', 'signed'), { lines: [] })); }
  await yes(updateDoc(A(as('acc'), 'invoices', 'signed'), { status: 'paid', amountReceived: 100 }));
  await yes(updateDoc(A(as('mgr'), 'invoices', 'draftSigned'), { lines: [{ qty: 1, price: 5 }], subtotal: 5, gstAmt: 1, total: 6, status: 'unpaid', isDraftPS: false })); await no(updateDoc(A(as('mgr'), 'invoices', 'draftSigned'), { total: 7 }));
});
test('invoices: no negatives, paid amounts locked', async () => {
  const m = as('mgr');
  await yes(addDoc(AC(m, 'invoices'), inv())); await no(addDoc(AC(m, 'invoices'), inv({ total: -5 }))); await no(addDoc(AC(m, 'invoices'), inv({ status: 'free' }))); await no(addDoc(AC(m, 'invoices'), inv({ total: '5' }))); await no(addDoc(AC(m, 'invoices'), inv(sign(now()))));
  await no(updateDoc(A(m, 'invoices', 'paid'), { total: 1.15 })); await no(updateDoc(A(as('adminA'), 'invoices', 'paid'), { lines: [] })); await yes(updateDoc(A(m, 'invoices', 'paid'), { status: 'unpaid' })); await yes(updateDoc(A(m, 'invoices', 'paid'), { total: 1.15 }));
  await no(updateDoc(A(as('acc'), 'invoices', 'open'), { status: 'paid', amountReceived: -20 })); await yes(updateDoc(A(as('acc'), 'invoices', 'open'), { status: 'paid', amountReceived: 100, rebateAmount: 15 })); await no(updateDoc(A(as('acc'), 'invoices', 'open'), { total: 2 }));
  await no(deleteDoc(A(m, 'invoices', 'open'))); await yes(deleteDoc(A(as('adminA'), 'invoices', 'open')));
  await no(setDoc(A(m, 'invoices', "x');alert(1)"), inv()));
});
test('harvest amounts cannot be negative', async () => { await yes(addDoc(AC(as('mgr'), 'harvest'), { qty: 3 })); await no(addDoc(AC(as('mgr'), 'harvest'), { qty: -3 })); });
test('money, files, recipes and signatures', async () => {
  await yes(addDoc(AC(as('acc'), 'expenses'), { amount: 5 })); await no(addDoc(AC(as('acc'), 'expenses'), { amount: -5 })); await no(addDoc(AC(as('mgr'), 'expenses'), { amount: 5 }));
  await yes(addDoc(AC(as('mgr'), 'documents'), { mimeType: 'application/pdf', fileData: 'x' })); await no(addDoc(AC(as('mgr'), 'documents'), { mimeType: 'text/html', fileData: 'x' })); await no(addDoc(AC(as('drv'), 'documents'), { mimeType: 'image/png' }));
  await no(updateDoc(A(as('mgr'), 'sprayRegister', 'r1'), { name: 'x' })); await yes(updateDoc(A(as('adminA'), 'sprayRegister', 'r1'), { name: 'x' }));
  await yes(addDoc(AC(as('mgr'), 'sopSignoffs'), { signedByUid: 'mgr', signedAtServer: now() })); await no(addDoc(AC(as('mgr'), 'sopSignoffs'), { signedByUid: 'adminA', signedAtServer: now() })); await no(addDoc(AC(as('mgr'), 'sopSignoffs'), { signedByUid: 'mgr', signedAtServer: new Date(0) }));
  await no(updateDoc(A(as('adminA'), 'sopSignoffs', 's1'), { staffName: 'y' })); await no(deleteDoc(A(as('adminA'), 'sopSignoffs', 's1')));
  await yes(setDoc(A(as('drv'), 'settings', '_clock'), { t: now() })); await no(setDoc(A(as('drv'), 'settings', '_clock'), { t: 1 }));
  await no(setDoc(A(as('adminA'), 'settings', 'company'), { company: 'A', bankAcc: '1' })); await yes(updateDoc(A(as('mgr'), 'settings', 'company'), { defaultHolesPerSlab: 9 })); await no(updateDoc(A(as('mgr'), 'settings', 'company'), { gstRate: 9 }));
  await yes(getDoc(A(as('acc'), 'settings', 'finance'))); await no(setDoc(A(as('acc'), 'settings', 'finance'), { bankAcc: '2' })); await no(getDoc(A(as('mgr'), 'settings', 'secrets')));
});
test('someone with no permissions sees only shared basics', async () => {
  const db = as('none');
  for (const c of ['invoices', 'buyers', 'products', 'rebates', 'expenses', 'documents', 'commLogs', 'sprayLogs', 'harvest', 'sops', 'sopSignoffs', 'sprayRegister']) await no(getDocs(AC(db, c)));
  await yes(getDocs(query(AC(db, 'visitors'), where('date', '==', 'x')))); await yes(addDoc(AC(db, 'visitors'), { name: 'v' }));
});
test('set-up: only the person who runs FarmWise creates farms and reads old records; no peeking at other farms', async () => {
  const db = as('boss'); await yes(getDocs(collection(db, 'buyers'))); await no(setDoc(doc(db, 'buyers', 'old1'), { a: 1 })); await yes(getDocs(collection(db, 'users'))); await no(getDocs(AC(db, 'invoices'))); await no(getDocs(collection(as('adminA'), 'buyers')));
  await no(setDoc(A(db, 'members', 'boss'), { role: 'admin', permissions: [], active: true }));
  let b = writeBatch(db); b.set(doc(db, 'farms', 'farmN'), { name: 'N', createdBy: 'boss', migrating: true }); b.set(doc(db, 'farms', 'farmN', 'members', 'boss'), { role: 'admin', permissions: [], active: true }); await yes(b.commit());
  const N = (...p) => doc(db, 'farms', 'farmN', ...p);
  b = writeBatch(db); for (let i = 0; i < 200; i++) b.set(N('invoices', 'i' + i), inv({ total: -i })); await yes(b.commit()); await yes(setDoc(N('sopSignoffs', 'x'), { old: 1 })); await yes(setDoc(N('harvest', 'h'), { crates: '5' })); await yes(setDoc(N('harvest', 'h'), { crates: '6' })); await yes(setDoc(doc(db, 'users', 'drv'), { farmId: 'farmN' }, { merge: true }));
  await yes(updateDoc(N(), { migrating: false })); await no(updateDoc(N(), { migrating: true })); await no(setDoc(N('invoices', 'z'), inv({ total: -1 }))); await no(setDoc(N('sopSignoffs', 'y'), { old: 1 }));
});
test('large batches by an admin work (demo data, imports)', async () => {
  const db = as('adminA'), b = writeBatch(db);
  for (let i = 0; i < 400; i++) b.set(A(db, ['buyers', 'products', 'sprayLogs', 'harvest', 'invoices'][i % 5], 'd' + i), i % 5 === 4 ? inv(Object.assign(sign(now()), { demo: true })) : { demo: true, qty: 1 });
  await yes(b.commit());
});
