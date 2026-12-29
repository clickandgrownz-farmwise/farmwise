// Proves the database lock: strangers, other farms, and staff without permission are refused.
const { test, before, after, beforeEach } = require('node:test');
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment, assertFails: no, assertSucceeds: yes } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, addDoc, collection, query, where, orderBy, limit, writeBatch, increment, FieldPath, getDocFromServer, serverTimestamp, arrayUnion, setLogLevel } = require('firebase/firestore');
setLogLevel('silent');
let env;
const now = serverTimestamp;
const PRESET = {
  manager: ['inv_view', 'inv_create', 'inv_edit', 'inv_pay', 'inv_send', 'ps_view', 'ps_deliver', 'ps_send', 'buy_view', 'buy_edit', 'prod_view', 'sales_view', 'exp_view', 'stmt_view', 'stmt_send', 'aging_view', 'comms_view', 'comms_send', 'docs_view', 'docs_upload', 'ops_view', 'ops_germ', 'ops_transplant', 'ops_spray', 'ops_nutrient', 'ops_ipm', 'ops_sops', 'ops_edit', 'chem_view', 'chem_add', 'chem_edit', 'spray_approve', 'staff_view', 'staff_edit', 'safety_view', 'safety_edit', 'trace_view', 'trace_edit', 'trace_approve', 'test_view', 'test_add', 'test_edit', 'audit_view', 'audit_edit', 'audit_approve', 'time_view', 'time_add', 'time_approve', 'exp_approve'],
  accounts: ['inv_view', 'inv_pay', 'inv_send', 'ps_view', 'buy_view', 'sales_view', 'exp_view', 'exp_edit', 'stmt_view', 'stmt_send', 'aging_view', 'docs_view'],
  driver: ['ps_view', 'ps_deliver', 'inv_view', 'ops_view', 'ops_transplant'],
  sprayer: ['ops_spray'], keeper: ['chem_view', 'chem_add'], looker: ['chem_view'], picker: ['harvest_view'], clerk: ['staff_view'], safety: ['safety_view'], opsview: ['ops_view'], tracer: ['trace_view'], packer: ['trace_edit'], seller: ['inv_view', 'inv_create', 'inv_edit'], listener: ['concern_view'], sampler: ['test_add'], tester: ['test_view'], auditor: ['audit_view'], checker: ['audit_edit'], timer: ['time_add'], hourlook: ['time_view'], buyer2: ['exp_edit', 'exp_approve'], remover: ['inv_view', 'inv_delete']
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
    await Promise.all([m('farmA', 'adminA', 'admin'), m('farmA', 'mgr', 'manager'), m('farmA', 'acc', 'accounts'), m('farmA', 'drv', 'driver'), m('farmA', 'none', 'custom'), m('farmA', 'gone', 'admin', false), m('farmB', 'adminB', 'admin'),
      ...['sprayer', 'keeper', 'looker', 'picker', 'clerk', 'safety', 'opsview', 'tracer', 'packer', 'seller', 'listener', 'sampler', 'tester', 'auditor', 'checker', 'timer', 'hourlook', 'buyer2', 'remover'].map(u => setDoc(A(db, 'members', u), { email: u, name: u, role: 'custom', permissions: PRESET[u], active: true }))]);
    await setDoc(A(db, 'chemicals', 'c1'), { name: 'Copper', phi: 7 }); await setDoc(A(db, 'equipment', 'q1'), { name: 'Sprayer' });
    await setDoc(A(db, 'sprayLogs', 'sp1'), { date: '2026-01-01', product: 'Copper', phi: 7 }); await setDoc(A(db, 'sprayLogs', 'spOk'), { date: '2026-01-01', product: 'Copper', phi: 7, approvedAtServer: new Date(0), approvedByUid: 'adminA', approvedBy: 'A' });
    await setDoc(A(db, 'staff', 'p1'), { name: 'Sam Lee' }); await setDoc(A(db, 'staffPrivate', 'p1'), { phone: '1' }); await setDoc(A(db, 'contractors', 'o1'), { name: 'Example Spraying Ltd' }); await setDoc(A(db, 'certificates', 'z1'), { kind: 'spray', ownerType: 'staff', ownerId: 'p1', expires: '2027-01-01' });
    await setDoc(A(db, 'incidents', 'n1'), { kind: 'injury', what: 'Cut finger', date: '2026-01-01', byUid: 'picker' }); await setDoc(A(db, 'hazards', 'g1'), { name: 'Forklift', level: 'high' }); await setDoc(A(db, 'firstAidChecks', 'f1'), { kit: 'Main', items: [] }); await setDoc(A(db, 'history', 'hi'), { col: 'incidents', recId: 'n1', before: {} }); await setDoc(A(db, 'history', 'hs'), { col: 'staff', recId: 'p1', before: {} });
    await setDoc(A(db, 'harvest', 'hv1'), { crop: 'Lettuce', date: '2026-01-01', qty: 10, unit: 'crates', lot: 'LET-260101-HV1' }); await setDoc(A(db, 'harvest', 'hv2'), { crop: 'Lettuce', date: '2026-01-02', qty: 10, unit: 'crates', lot: 'LET-260102-HV2' });
    await setDoc(A(db, 'lotStatus', 'held'), { ids: ['hv2'] }); await setDoc(A(db, 'holds', 'hd2'), { lotId: 'hv2', reason: 'Residue result late' });
    await setDoc(A(db, 'boughtIn', 'bi1'), { lot: 'BI-1', crop: 'Lettuce', supplier: 'Example Growers', qty: 5 }); await setDoc(A(db, 'complaints', 'cp1'), { from: 'Shop', what: 'Slugs in crate', date: '2026-01-03' });
    await setDoc(A(db, 'concerns', 'cn1'), { what: 'No breaks on Friday', date: '2026-01-03', byUid: 'picker' }); await setDoc(A(db, 'recalls', 'rc1'), { practice: false, lotIds: ['hv1'], buyers: [{ id: 'b1' }, { id: 'b2' }], contacts: {}, reason: 'Test' });
    await setDoc(A(db, 'storeChecks', 'k1'), { items: [], problems: 1 }); await setDoc(A(db, 'stockMoves', 'v1'), { chemicalId: 'c1', type: 'delivery', qty: 5 }); await setDoc(A(db, 'history', 'h1'), { col: 'sprayLogs', recId: 'spOk', before: {} });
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
const COLS = ['standingOrders', 'portal', 'portalUsers', 'portalBuyers', 'portalOrders', 'members', 'settings', 'invoices', 'buyers', 'products', 'rebates', 'expenses', 'documents', 'commLogs', 'crops', 'germBatches', 'transplantLogs', 'sprayLogs', 'nutrientLogs', 'ipmLogs', 'harvest', 'sprayRegister', 'sops', 'sopSignoffs', 'tasks', 'visitors', 'history', 'chemicals', 'stockMoves', 'storeChecks', 'chemDisposals', 'equipment', 'equipmentLogs', 'farmFiles', 'staff', 'staffPrivate', 'contractors', 'certificates', 'incidents', 'hazards', 'firstAidChecks', 'lotStatus', 'holds', 'lotMoves', 'boughtIn', 'recalls', 'complaints', 'concerns', 'waterSources', 'waterUse', 'testLimits', 'labTests', 'soilRecords', 'washRecords', 'auditLists', 'audits', 'auditAnswers', 'auditActions', 'farmPlans', 'monthFigures', 'timeSheets', 'payRates', 'payments'];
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
  await yes(pay('acc', 'signed', { amount: 115 }));
  await yes(updateDoc(A(as('mgr'), 'invoices', 'draftSigned'), { lines: [{ qty: 1, price: 5 }], subtotal: 5, gstAmt: 1, total: 6, status: 'unpaid', isDraftPS: false })); await no(updateDoc(A(as('mgr'), 'invoices', 'draftSigned'), { total: 7 }));
});
test('invoices: no negatives, paid amounts locked', async () => {
  const m = as('mgr');
  await yes(addDoc(AC(m, 'invoices'), inv())); await no(addDoc(AC(m, 'invoices'), inv({ total: -5 }))); await no(addDoc(AC(m, 'invoices'), inv({ status: 'free' }))); await no(addDoc(AC(m, 'invoices'), inv({ total: '5' }))); await no(addDoc(AC(m, 'invoices'), inv(sign(now()))));
  await no(updateDoc(A(m, 'invoices', 'paid'), { total: 1.15 })); await no(updateDoc(A(as('adminA'), 'invoices', 'paid'), { lines: [] })); await no(updateDoc(A(m, 'invoices', 'paid'), { status: 'unpaid' })); await yes(change('mgr', 'invoices', 'paid', reopened)); await yes(updateDoc(A(m, 'invoices', 'paid'), { total: 1.15 }));
  await no(updateDoc(A(as('acc'), 'invoices', 'open'), { status: 'paid', amountReceived: -20 })); await no(updateDoc(A(as('acc'), 'invoices', 'open'), { status: 'paid', amountReceived: 100, rebateAmount: 15 })); await no(updateDoc(A(as('acc'), 'invoices', 'open'), { total: 2 }));
  await no(deleteDoc(A(m, 'invoices', 'open'))); await no(deleteDoc(A(as('adminA'), 'invoices', 'open')));
  await no(setDoc(A(m, 'invoices', "x');alert(1)"), inv()));
});
test('harvest amounts cannot be negative', async () => { await yes(addDoc(AC(as('mgr'), 'harvest'), { qty: 3 })); await no(addDoc(AC(as('mgr'), 'harvest'), { qty: -3 })); });
test('money, files, recipes and signatures', async () => {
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
  for (const c of ['invoices', 'buyers', 'products', 'rebates', 'expenses', 'documents', 'commLogs', 'sprayLogs', 'harvest', 'sops', 'sopSignoffs', 'sprayRegister', 'history', 'chemicals', 'stockMoves', 'storeChecks', 'chemDisposals', 'equipment', 'equipmentLogs', 'staffPrivate', 'contractors', 'certificates', 'incidents', 'firstAidChecks']) await no(getDocs(AC(db, c)));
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
const by = u => ({ byUid: u, by: u, atServer: now() });
// Saves a change together with the copy of how the record was, as the app does.
async function change(who, col, id, data, o = {}) {
  const db = as(who), b = writeBatch(db), hid = o.hid || 'h' + Math.random().toString(36).slice(2), was = o.before || (await getDoc(A(as('adminA'), col, id))).data();
  if (!o.noHistory) b.set(A(db, 'history', hid), Object.assign({ col: o.col || col, recId: o.recId || id, before: was, reason: 'reason' in o ? o.reason : 'Wrong volume', ...by(who) }, o.h));
  if (o.del) b.delete(A(db, col, id)); else b.update(A(db, col, id), Object.assign({ historyId: hid }, data)); return b.commit();
}
test('sprays: approving locks the record; corrections need a reason and keep the old copy', async () => {
  const ok = u => ({ approvedByUid: u, approvedBy: u, approvedAt: 't', approvedTz: 'UTC', approvedAtServer: now() }), sp = (u, id) => A(as(u), 'sprayLogs', id);
  await yes(addDoc(AC(as('sprayer'), 'sprayLogs'), { product: 'x', volume: 5 })); await no(addDoc(AC(as('sprayer'), 'sprayLogs'), { product: 'x', volume: -5 })); await no(addDoc(AC(as('looker'), 'sprayLogs'), { product: 'x' }));
  await no(addDoc(AC(as('adminA'), 'sprayLogs'), { product: 'x', ...ok('adminA') })); await no(addDoc(AC(as('mgr'), 'sprayLogs'), { product: 'x', demo: true })); await no(addDoc(AC(as('sprayer'), 'sprayLogs'), { product: 'x', enteredByUid: 'mgr' })); await yes(addDoc(AC(as('sprayer'), 'sprayLogs'), { product: 'x', enteredByUid: 'sprayer' }));
  await no(updateDoc(sp('sprayer', 'sp1'), ok('sprayer'))); await no(updateDoc(sp('mgr', 'sp1'), ok('adminA'))); await no(updateDoc(sp('mgr', 'sp1'), { ...ok('mgr'), approvedAtServer: new Date(0) })); await no(updateDoc(sp('mgr', 'sp1'), { ...ok('mgr'), volume: 9 }));
  await no(updateDoc(sp('mgr', 'sp1'), { volume: 2 })); await no(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { noHistory: true })); await no(change('sprayer', 'sprayLogs', 'sp1', { volume: 2 }));
  await no(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { before: { date: '2026-01-01', product: 'Other', phi: 0 } })); await no(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { recId: 'spOk' })); await no(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { h: { atServer: new Date(0) } })); await no(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { h: { byUid: 'adminA' } }));
  await no(change('mgr', 'sprayLogs', 'sp1', { demo: true })); await no(change('mgr', 'sprayLogs', 'sp1', ok('mgr')));
  await yes(change('mgr', 'sprayLogs', 'sp1', { volume: 2 }, { hid: 'once', reason: '' })); await no(updateDoc(sp('mgr', 'sp1'), { volume: 3 })); await no(updateDoc(sp('mgr', 'sp1'), { volume: 3, historyId: 'once' }));
  await yes(updateDoc(sp('mgr', 'sp1'), ok('mgr')));
  for (const w of ['mgr', 'adminA']) { await no(updateDoc(sp(w, 'sp1'), ok(w))); await no(updateDoc(sp(w, 'sp1'), { volume: 3 })); await no(change(w, 'sprayLogs', 'sp1', { volume: 3 }, { reason: '' })); await no(change(w, 'sprayLogs', 'sp1', { approvedAtServer: null })); await no(deleteDoc(sp(w, 'sp1'))); await no(change(w, 'sprayLogs', 'sp1', {}, { del: true, hid: 'del_sp1' })); }
  await yes(change('mgr', 'sprayLogs', 'sp1', { volume: 3 })); await no(change('sprayer', 'sprayLogs', 'sp1', { volume: 4 }));
  await yes(addDoc(AC(as('mgr'), 'sprayLogs'), { product: 'typo' }).then(r => change('mgr', 'sprayLogs', r.id, {}, { del: true, hid: 'del_' + r.id }))); const t = await addDoc(AC(as('mgr'), 'sprayLogs'), { product: 'typo' }); await no(deleteDoc(sp('mgr', t.id)));
  for (const w of ['mgr', 'adminA']) { await no(updateDoc(A(as(w), 'history', 'h1'), { reason: 'x' })); await no(deleteDoc(A(as(w), 'history', 'h1'))); }
  const hist = (u, c) => getDocs(query(AC(as(u), 'history'), where('recId', '==', 'x'), where('col', '==', c)));
  await yes(hist('mgr', 'sprayLogs')); await yes(getDocs(AC(as('adminA'), 'history'))); await no(hist('acc', 'sprayLogs')); await no(getDocs(AC(as('mgr'), 'history')));
  for (const c of ['incidents', 'hazards']) { await no(hist('opsview', c)); await no(hist('clerk', c)); await yes(hist('safety', c)); } for (const c of ['staff', 'contractors', 'certificates']) { await no(hist('opsview', c)); await no(hist('safety', c)); await yes(hist('clerk', c)); }
  await no(getDoc(A(as('opsview'), 'history', 'hi'))); await no(getDoc(A(as('opsview'), 'history', 'hs')));
});
test('stock: movements are added, never changed, and each kind needs the right permission', async () => {
  const mv = (u, x) => addDoc(AC(as(u), 'stockMoves'), { chemicalId: 'c1', unit: 'mL', reason: 'why', ...by(u), ...x });
  await yes(mv('keeper', { type: 'delivery', qty: 100 })); await no(mv('looker', { type: 'delivery', qty: 100 })); await no(mv('sprayer', { type: 'delivery', qty: 100 })); await no(mv('keeper', { type: 'delivery', qty: -100 })); await no(mv('keeper', { type: 'delivery', qty: '9' })); await no(mv('keeper', { type: 'gift', qty: 9 }));
  await no(mv('keeper', { type: 'delivery', qty: 1, atServer: new Date(0) })); await no(mv('keeper', { type: 'delivery', qty: 1, byUid: 'mgr' })); await no(mv('keeper', { type: 'delivery', qty: 1, chemicalId: 'nope' })); await no(mv('keeper', { type: 'delivery', qty: 1, demo: true }));
  await yes(mv('keeper', { type: 'disposal', qty: -1 })); await no(mv('keeper', { type: 'disposal', qty: 1 })); await no(mv('keeper', { type: 'disposal', qty: -1, reason: '' }));
  await no(mv('keeper', { type: 'count', qty: -1 })); await yes(mv('mgr', { type: 'count', qty: -1 })); await no(mv('mgr', { type: 'count', qty: -1, reason: '' }));
  await yes(mv('sprayer', { type: 'use', qty: -5, sprayId: 'sp1' })); await no(mv('sprayer', { type: 'use', qty: -5, sprayId: 'nope' })); await no(mv('sprayer', { type: 'use', qty: 5, sprayId: 'sp1' })); await no(mv('sprayer', { type: 'useBack', qty: 5, sprayId: 'sp1' })); await yes(mv('mgr', { type: 'useBack', qty: 5, sprayId: 'sp1' }));
  for (const w of ['keeper', 'mgr', 'adminA']) { await no(updateDoc(A(as(w), 'stockMoves', 'v1'), { qty: 1 })); await no(deleteDoc(A(as(w), 'stockMoves', 'v1'))); }
  const d = as('sprayer'), b = writeBatch(d); b.set(A(d, 'sprayLogs', 'n1'), { product: 'x' }); b.set(A(d, 'stockMoves', 'n1'), { chemicalId: 'c1', unit: 'mL', type: 'use', qty: -5, sprayId: 'n1', ...by('sprayer') }); await yes(b.commit());
});
test('chemicals, equipment, store checks, disposal and files', async () => {
  for (const [c, id] of [['chemicals', 'c1'], ['equipment', 'q1']]) {
    await yes(getDocs(AC(as('looker'), c))); await yes(getDocs(AC(as('sprayer'), c))); await no(getDocs(AC(as('drv'), c))); await no(addDoc(AC(as('keeper'), c), { name: 'n' })); await yes(addDoc(AC(as('mgr'), c), { name: 'n' })); await no(addDoc(AC(as('mgr'), c), { name: '' })); await no(addDoc(AC(as('mgr'), c), { name: 'n', phi: -1 })); await no(addDoc(AC(as('mgr'), c), { name: 'n', demo: true }));
    await no(updateDoc(A(as('mgr'), c, id), { name: 'z' })); await yes(change('mgr', c, id, { name: 'z' })); await no(change('keeper', c, id, { name: 'y' })); await no(deleteDoc(A(as('adminA'), c, id)));
  }
  await yes(addDoc(AC(as('keeper'), 'storeChecks'), { items: [], ...by('keeper') })); await no(addDoc(AC(as('looker'), 'storeChecks'), { items: [], ...by('looker') }));
  const fix = u => ({ fixedAt: now(), fixedByUid: u, fixedBy: u, fixedNote: 'Lock replaced' }); await no(updateDoc(A(as('keeper'), 'storeChecks', 'k1'), { ...fix('keeper'), problems: 0 })); await yes(updateDoc(A(as('keeper'), 'storeChecks', 'k1'), fix('keeper'))); await no(updateDoc(A(as('mgr'), 'storeChecks', 'k1'), fix('mgr'))); await no(deleteDoc(A(as('adminA'), 'storeChecks', 'k1')));
  await yes(addDoc(AC(as('keeper'), 'chemDisposals'), { kind: 'containers', qty: 3, ...by('keeper') })); await no(addDoc(AC(as('sprayer'), 'chemDisposals'), { kind: 'mix', qty: 3, ...by('sprayer') })); await no(addDoc(AC(as('keeper'), 'chemDisposals'), { qty: -3, ...by('keeper') }));
  await yes(addDoc(AC(as('keeper'), 'equipmentLogs'), { equipmentId: 'q1', type: 'clean', ...by('keeper') })); await no(addDoc(AC(as('keeper'), 'equipmentLogs'), { equipmentId: 'q1', type: 'other', ...by('keeper') })); await no(addDoc(AC(as('sprayer'), 'equipmentLogs'), { equipmentId: 'q1', type: 'clean', ...by('sprayer') }));
  const file = (u, x) => addDoc(AC(as(u), 'farmFiles'), { area: 'chem', linkId: 'c1', mimeType: 'image/png', fileData: 'x', ...by(u), ...x });
  await yes(file('keeper')); await no(file('looker')); await no(file('keeper', { mimeType: 'text/html' })); await no(file('keeper', { area: 'people' })); await no(file('keeper', { area: 'other' })); await yes(getDocs(query(AC(as('looker'), 'farmFiles'), where('area', '==', 'chem'), where('linkId', '==', 'c1')))); await no(getDocs(query(AC(as('drv'), 'farmFiles'), where('area', '==', 'chem'))));
});
test('early harvest: only an admin can allow it, with a reason', async () => {
  const ov = (u, x) => ({ phiOverride: { byUid: u, by: u, reason: 'Residue test clear', at: now(), ...x } }), h = (u, x) => addDoc(AC(as(u), 'harvest'), { qty: 1, ...x });
  await yes(h('picker')); await no(h('picker', ov('picker'))); await no(h('mgr', ov('mgr'))); const r = await h('adminA', ov('adminA')); await no(h('adminA', ov('adminA', { reason: '' }))); await no(h('adminA', ov('mgr'))); await no(h('adminA', ov('adminA', { at: new Date(0) })));
  await yes(updateDoc(A(as('picker'), 'harvest', r.id), { qty: 2 })); await no(updateDoc(A(as('picker'), 'harvest', r.id), { phiOverride: null })); await no(updateDoc(A(as('picker'), 'harvest', r.id), ov('picker')));
});
test('people: names for everyone, contact details and certificates only for those who need them', async () => {
  await yes(getDocs(AC(as('picker'), 'staff'))); await no(getDocs(AC(as('picker'), 'staffPrivate'))); await no(getDocs(AC(as('sprayer'), 'staffPrivate'))); await yes(getDocs(AC(as('clerk'), 'staffPrivate')));
  for (const c of ['contractors', 'certificates']) { await yes(getDocs(AC(as('sprayer'), c))); await yes(getDocs(AC(as('clerk'), c))); await no(getDocs(AC(as('picker'), c))); }
  for (const c of ['staff', 'contractors']) { await yes(addDoc(AC(as('mgr'), c), { name: 'New' })); await no(addDoc(AC(as('clerk'), c), { name: 'New' })); await no(addDoc(AC(as('mgr'), c), { name: '' })); await no(addDoc(AC(as('mgr'), c), { name: 'New', demo: true })); }
  await no(addDoc(AC(as('mgr'), 'staff'), { name: 'New', phone: '1' }));
  for (const [c, id] of [['staff', 'p1'], ['contractors', 'o1']]) { await no(updateDoc(A(as('mgr'), c, id), { name: 'z' })); await no(change('clerk', c, id, { name: 'z' })); await yes(change('mgr', c, id, { name: 'z' }, { reason: '' })); await no(deleteDoc(A(as('adminA'), c, id))); }
  await yes(setDoc(A(as('mgr'), 'staffPrivate', 'p1'), { phone: '2' })); await no(setDoc(A(as('mgr'), 'staffPrivate', 'nobody'), { phone: '2' })); await no(setDoc(A(as('mgr'), 'staffPrivate', 'p1'), { phone: '2', bank: '1' })); await no(setDoc(A(as('clerk'), 'staffPrivate', 'p1'), { phone: '2' })); await yes(deleteDoc(A(as('mgr'), 'staffPrivate', 'p1')));
  const cert = (u, x) => addDoc(AC(as(u), 'certificates'), { kind: 'spray', ownerType: 'staff', ownerId: 'p1', expires: '', ...by(u), ...x });
  await yes(cert('mgr')); await yes(cert('mgr', { ownerType: 'contractors', ownerId: 'o1' })); await no(cert('clerk')); await no(cert('sprayer')); await no(cert('mgr', { ownerId: 'nobody' })); await no(cert('mgr', { ownerType: 'members', ownerId: 'mgr' })); await no(cert('mgr', { atServer: new Date(0) }));
  await no(updateDoc(A(as('mgr'), 'certificates', 'z1'), { expires: '2030-01-01' })); await yes(change('mgr', 'certificates', 'z1', { expires: '2030-01-01' })); await no(change('mgr', 'certificates', 'z1', { ownerId: 'p2' })); await no(change('sprayer', 'certificates', 'z1', { expires: '2031-01-01' })); await no(deleteDoc(A(as('adminA'), 'certificates', 'z1')));
  const file = (u, x) => addDoc(AC(as(u), 'farmFiles'), { area: 'people', linkId: 'z1', mimeType: 'image/png', fileData: 'x', ...by(u), ...x }), seen = (u, a) => getDocs(query(AC(as(u), 'farmFiles'), where('area', '==', a), where('linkId', '==', 'z1')));
  await yes(file('mgr')); await no(file('clerk')); await no(file('sprayer')); await yes(seen('clerk', 'people')); await no(seen('sprayer', 'people')); await no(seen('looker', 'people')); await no(seen('clerk', 'safety'));
});
test('safety: anyone reports, few people read, nothing is rewritten quietly', async () => {
  const rep = (u, x) => addDoc(AC(as(u), 'incidents'), { kind: 'nearmiss', what: 'Slipped on wet floor', date: '2026-01-02', ...by(u), ...x }), I = (u, id) => A(as(u), 'incidents', id), mine = u => getDocs(query(AC(as(u), 'incidents'), where('byUid', '==', u)));
  const r = await rep('none'); await yes(mine('none')); await no(getDocs(AC(as('none'), 'incidents'))); await no(getDoc(I('none', 'n1'))); await no(getDoc(I('opsview', 'n1'))); await yes(getDocs(AC(as('safety'), 'incidents')));
  await no(rep('none', { byUid: 'mgr' })); await no(rep('none', { atServer: new Date(0) })); await no(rep('none', { what: '' })); await no(rep('none', { kind: 'joke' })); await no(rep('none', { closedAt: now() })); await no(rep('none', { demo: true })); await no(rep('gone')); await no(rep('stranger'));
  await no(updateDoc(I('none', r.id), { what: 'Nothing happened' })); await no(change('none', 'incidents', r.id, { what: 'Nothing happened' })); await no(change('safety', 'incidents', 'n1', { what: 'Nothing happened' }));
  await no(updateDoc(I('mgr', 'n1'), { what: 'Nothing happened' })); await no(change('mgr', 'incidents', 'n1', { what: 'Cut finger on blade' }, { reason: '' })); await yes(change('mgr', 'incidents', 'n1', { what: 'Cut finger on blade' })); await no(change('mgr', 'incidents', 'n1', { byUid: 'mgr' })); await no(change('mgr', 'incidents', 'n1', { closedAt: now() }));
  const shut = (u, x) => updateDoc(I(u, 'n1'), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'Blade guard fitted', ...x });
  await no(shut('picker')); await no(shut('safety')); await no(shut('mgr', { closedNote: '' })); await no(shut('mgr', { closedAt: new Date(0) })); await no(shut('mgr', { what: 'x y z' })); await yes(shut('mgr')); await no(shut('adminA')); await no(change('adminA', 'incidents', 'n1', { closedNote: 'Other' })); await no(deleteDoc(I('adminA', 'n1')));
  await yes(getDocs(AC(as('picker'), 'hazards'))); await no(getDocs(AC(as('stranger'), 'hazards'))); await yes(addDoc(AC(as('mgr'), 'hazards'), { name: 'Wet floor', level: 'low' })); await no(addDoc(AC(as('mgr'), 'hazards'), { name: 'Wet floor', level: 'none' })); await no(addDoc(AC(as('safety'), 'hazards'), { name: 'Wet floor', level: 'low' }));
  await no(updateDoc(A(as('mgr'), 'hazards', 'g1'), { level: 'low' })); await yes(change('mgr', 'hazards', 'g1', { level: 'low' }, { reason: '' })); await no(deleteDoc(A(as('adminA'), 'hazards', 'g1')));
  await yes(addDoc(AC(as('mgr'), 'firstAidChecks'), { kit: 'Main', items: [], ...by('mgr') })); await no(addDoc(AC(as('safety'), 'firstAidChecks'), { kit: 'Main', items: [], ...by('safety') })); await no(getDocs(AC(as('picker'), 'firstAidChecks')));
  const fix = u => updateDoc(A(as(u), 'firstAidChecks', 'f1'), { fixedAt: now(), fixedByUid: u, fixedBy: u, fixedNote: 'Restocked' }); await no(fix('safety')); await yes(fix('mgr')); await no(fix('adminA'));
  const file = (u, link) => addDoc(AC(as(u), 'farmFiles'), { area: 'safety', linkId: link, mimeType: 'image/jpeg', fileData: 'x', ...by(u) }), seen = u => getDocs(query(AC(as(u), 'farmFiles'), where('area', '==', 'safety'), where('linkId', '==', 'n1')));
  await yes(file('none', r.id)); await no(file('none', 'n1')); await yes(file('mgr', 'n1')); await no(seen('none')); await no(seen('looker')); await yes(seen('safety'));
});
const lots = (...ids) => ({ lots: ids.map(id => ({ id, qty: 1 })), lotIds: ids });
test('lots on deliveries: a lot on hold is refused, and a signed delivery needs a reason and a copy', async () => {
  const add = (u, x) => addDoc(AC(as(u), 'invoices'), inv({ number: 'INV-9', ...x })), up = (u, id, x) => updateDoc(A(as(u), 'invoices', id), x);
  await yes(add('seller', lots('hv1'))); await no(add('seller', lots('hv2'))); await no(add('seller', lots('hv1', 'hv2'))); await no(add('seller', { lots: [{ id: 'hv2' }], lotIds: [] })); await no(add('seller', { lots: [{ id: 'hv2' }] }));
  await yes(up('seller', 'open', lots('hv1'))); await no(up('seller', 'open', lots('hv1', 'hv2'))); await yes(up('packer', 'open', lots('hv1', 'bi1'))); await no(up('packer', 'open', { total: 1 })); await no(up('tracer', 'open', lots('hv1'))); await no(up('drv', 'open', lots('hv1')));
  await no(up('seller', 'signed', lots('hv1'))); await no(change('seller', 'invoices', 'signed', lots('hv1'), { reason: '' })); await yes(change('seller', 'invoices', 'signed', lots('hv1'))); await yes(change('seller', 'invoices', 'signed', lots('hv1', 'bi1'))); await no(change('seller', 'invoices', 'signed', lots('hv2'))); await no(change('seller', 'invoices', 'signed', { ...lots('bi1'), notes: 'x' })); await no(change('seller', 'invoices', 'signed', { total: 1 })); await yes(up('seller', 'paid', lots('hv1')));
  await env.withSecurityRulesDisabled(c => updateDoc(A(c.firestore(), 'invoices', 'open'), lots('hv1', 'hv2'))); await yes(up('seller', 'open', { notes: 'x' })); await yes(up('seller', 'open', lots('hv2'))); // already sent before the hold: the record stays true
  // A whole invoice edited and saved with its lots, then signed by the driver: both must fit in one check.
  await yes(up('seller', 'open', { ...inv({ number: 'INV-7', total: 5, subtotal: 5 }), ...lots('hv1', 'bi1'), notes: 'y' })); await yes(up('drv', 'open', sign(now()))); await no(up('seller', 'open', lots('hv1')));
  await env.withSecurityRulesDisabled(c => deleteDoc(A(c.firestore(), 'lotStatus', 'held'))); await yes(add('seller', lots('hv2')));
});
test('a harvest with a lot code: the code never changes, and changes and deletions leave a copy', async () => {
  const h = u => A(as(u), 'harvest', 'hv1'), gone = (u, x) => { const d = as(u), b = writeBatch(d); b.set(A(d, 'history', 'del_hv1'), { col: 'harvest', recId: 'hv1', action: 'deleted', reason: 'Entered twice', before: { crop: 'Lettuce', date: '2026-01-01', qty: 10, unit: 'crates', lot: 'LET-260101-HV1' }, ...by(u), ...x }); b.delete(A(d, 'harvest', 'hv1')); return b.commit(); };
  await no(updateDoc(h('picker'), { qty: 2 })); await yes(change('picker', 'harvest', 'hv1', { qty: 2 }, { reason: '' })); await no(change('picker', 'harvest', 'hv1', { lot: 'OTHER' })); await no(change('tracer', 'harvest', 'hv1', { qty: 3 })); await no(updateDoc(h('mgr'), { lot: 'OTHER' })); await yes(updateDoc(h('seller'), { packingSlipCreated: true, invoiceRef: 'INV-1' }));
  await env.withSecurityRulesDisabled(c => setDoc(A(c.firestore(), 'harvest', 'hv1'), { crop: 'Lettuce', date: '2026-01-01', qty: 10, unit: 'crates', lot: 'LET-260101-HV1' })); await no(deleteDoc(h('mgr'))); await no(deleteDoc(h('adminA'))); await no(gone('picker')); await no(gone('mgr', { before: {} })); await yes(gone('mgr'));
  await yes(getDocs(AC(as('tracer'), 'harvest'))); await yes(getDocs(AC(as('tracer'), 'transplantLogs'))); await yes(getDocs(AC(as('tracer'), 'sprayLogs'))); await no(getDocs(AC(as('tracer'), 'nutrientLogs'))); await no(getDocs(AC(as('tracer'), 'invoices'))); await yes(getDocs(query(AC(as('tracer'), 'history'), where('col', '==', 'harvest')))); await no(getDocs(query(AC(as('tracer'), 'history'), where('col', '==', 'invoices'))));
});
test('holds: put on by many, taken off only by an approver together with the release', async () => {
  const hold = (u, ids, x) => { const d = as(u), b = writeBatch(d); b.set(A(d, 'lotStatus', 'held'), { ids }); b.set(doc(AC(d, 'holds')), { lotId: 'hv1', reason: 'Slugs found', ...by(u), ...x }); return b.commit(); };
  const end = (u, outcome, ids, x, holdId = 'hd2') => { const d = as(u), b = writeBatch(d); if (ids) b.update(A(d, 'lotStatus', 'held'), { ids, holdId }); b.update(A(d, 'holds', 'hd2'), { outcome, closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'Result is clear', ...x }); return b.commit(); };
  await no(hold('tracer', ['hv2', 'hv1'])); await no(hold('seller', ['hv2', 'hv1'])); await no(hold('packer', ['hv2'])); await no(hold('packer', ['hv1'])); await no(hold('packer', ['hv2', 'hv1'], { reason: '' })); await no(hold('packer', ['hv2', 'hv1'], { outcome: 'released' })); await yes(hold('packer', ['hv2', 'hv1']));
  await no(updateDoc(A(as('packer'), 'lotStatus', 'held'), { ids: [] })); await no(updateDoc(A(as('adminA'), 'lotStatus', 'held'), { ids: ['hv1'] })); await no(deleteDoc(A(as('adminA'), 'lotStatus', 'held'))); await no(setDoc(A(as('mgr'), 'lotStatus', 'held'), { ids: [] })); await no(setDoc(A(as('mgr'), 'lotStatus', 'other'), { ids: [] }));
  await no(end('packer', 'released', ['hv1'])); await no(end('mgr', 'released', null)); await no(end('mgr', 'released', [])); await no(end('mgr', 'released', ['hv1'], { closedNote: '' })); await no(end('mgr', 'released', ['hv1'], { closedAt: new Date(0) })); await no(end('mgr', 'dumped', ['hv1'])); await no(end('mgr', 'released', ['hv1'], { reason: 'changed' })); await yes(end('mgr', 'released', ['hv1'])); await no(end('mgr', 'dumped', null));
  await yes(getDocs(AC(as('seller'), 'holds'))); await no(getDocs(AC(as('picker'), 'holds'))); await no(deleteDoc(A(as('adminA'), 'holds', 'hd2')));
});
test('waste, store counts and bought-in produce', async () => {
  const mv = (u, x) => addDoc(AC(as(u), 'lotMoves'), { lotId: 'hv1', type: 'waste', qty: -1, reason: 'Bruised', ...by(u), ...x });
  await yes(mv('packer')); await no(mv('tracer')); await no(mv('picker')); await no(mv('packer', { qty: 1 })); await no(mv('packer', { reason: '' })); await no(mv('packer', { type: 'gift' })); await yes(mv('packer', { type: 'count', qty: 2 })); await no(mv('packer', { atServer: new Date(0) })); await no(mv('packer', { demo: true }));
  const r = await mv('packer'); await no(updateDoc(A(as('mgr'), 'lotMoves', r.id), { qty: -5 })); await no(deleteDoc(A(as('adminA'), 'lotMoves', r.id)));
  const buy = (u, x) => addDoc(AC(as(u), 'boughtIn'), { lot: 'BI-2', crop: 'Lettuce', supplier: 'Example Growers', qty: 5, ...by(u), ...x });
  await yes(buy('packer')); await no(buy('tracer')); await no(buy('packer', { supplier: '' })); await no(buy('packer', { qty: 0 })); await no(updateDoc(A(as('packer'), 'boughtIn', 'bi1'), { qty: 6 })); await yes(change('packer', 'boughtIn', 'bi1', { qty: 6 }, { reason: '' })); await no(change('packer', 'boughtIn', 'bi1', { lot: 'BI-9' })); await no(deleteDoc(A(as('adminA'), 'boughtIn', 'bi1')));
});
test('recalls: each buyer ticked once at the real time, closed once by an approver', async () => {
  const rec = (u, x) => addDoc(AC(as(u), 'recalls'), { practice: true, lotIds: ['hv1'], buyers: [], contacts: {}, reason: 'Yearly practice', ...by(u), ...x }), R = u => A(as(u), 'recalls', 'rc1'), tell = (u, b, x, y) => updateDoc(R(u), { ['contacts.' + b]: { at: now(), by: u, byUid: u, how: 'Phone', ...x }, lastContact: b, ...y });
  await yes(rec('packer')); await no(rec('tracer')); await no(rec('packer', { contacts: { b1: { at: new Date(0) } } })); await no(rec('packer', { closedAt: now() })); await no(rec('packer', { lotIds: [] })); await no(rec('packer', { reason: '' })); await no(rec('packer', { practice: 'yes' }));
  await no(tell('tracer', 'b1')); await no(tell('packer', 'b1', { at: new Date(0) })); await no(tell('packer', 'b1', { byUid: 'mgr' })); await no(tell('packer', 'b1', {}, { reason: 'Other' })); await no(updateDoc(R('packer'), { contacts: { b1: { at: now(), byUid: 'packer' }, b2: { at: new Date(0), byUid: 'x' } }, lastContact: 'b1' })); await yes(tell('packer', 'b1')); await no(tell('mgr', 'b1')); await no(updateDoc(R('mgr'), { contacts: {}, lastContact: 'b1' })); await yes(tell('mgr', 'b2'));
  const shut = (u, x) => updateDoc(R(u), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'All stock returned', accounted: [], ...x }); await no(shut('packer')); await no(shut('mgr', { closedNote: '' })); await no(shut('mgr', { practice: true })); await yes(shut('mgr')); await no(shut('adminA')); await no(tell('mgr', 'b3')); await no(deleteDoc(R('adminA')));
});
test('complaints for people who trace; staff concerns only for the writer and the people chosen', async () => {
  const cp = (u, x) => addDoc(AC(as(u), 'complaints'), { from: 'Shop', what: 'Wilted on arrival', date: '2026-01-04', ...by(u), ...x }), C = u => A(as(u), 'complaints', 'cp1');
  await yes(cp('packer')); await no(cp('tracer')); await no(cp('packer', { what: '' })); await no(cp('packer', { closedAt: now() })); await yes(getDocs(AC(as('tracer'), 'complaints'))); await no(getDocs(AC(as('seller'), 'complaints')));
  await no(updateDoc(C('packer'), { what: 'All fine' })); await no(change('packer', 'complaints', 'cp1', { what: 'All fine' }, { reason: '' })); await yes(change('packer', 'complaints', 'cp1', { cause: 'Van was warm' })); await no(change('tracer', 'complaints', 'cp1', { cause: 'x' })); await no(change('packer', 'complaints', 'cp1', { closedAt: now() }));
  const shut = (u, col, id) => updateDoc(A(as(u), col, id), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'Sorted out' }); await no(shut('tracer', 'complaints', 'cp1')); await yes(shut('packer', 'complaints', 'cp1')); await no(shut('mgr', 'complaints', 'cp1'));
  const cn = (u, x) => addDoc(AC(as(u), 'concerns'), { what: 'Heater is broken', date: '2026-01-04', ...by(u), ...x }); await yes(cn('none')); await no(cn('stranger')); await no(cn('gone')); await no(cn('none', { byUid: 'mgr' })); await no(cn('none', { closedAt: now() }));
  for (const u of ['mgr', 'safety', 'clerk', 'tracer', 'none']) { await no(getDocs(AC(as(u), 'concerns'))); await no(getDoc(A(as(u), 'concerns', 'cn1'))); await no(shut(u, 'concerns', 'cn1')); }
  await yes(getDocs(query(AC(as('picker'), 'concerns'), where('byUid', '==', 'picker')))); await yes(getDocs(AC(as('listener'), 'concerns'))); await yes(getDocs(AC(as('adminA'), 'concerns'))); await no(getDocs(query(AC(as('mgr'), 'history'), where('col', '==', 'concerns')))); await no(change('picker', 'concerns', 'cn1', { what: 'Nothing' })); await no(change('listener', 'concerns', 'cn1', { what: 'Nothing' })); await yes(change('listener', 'concerns', 'cn1', { action: 'Add breaks to the roster' })); await no(change('listener', 'concerns', 'cn1', { action: 'x' }, { reason: '' })); await yes(shut('listener', 'concerns', 'cn1')); await no(deleteDoc(A(as('adminA'), 'concerns', 'cn1')));
  const f = u => addDoc(AC(as(u), 'farmFiles'), { area: 'trace', linkId: 'cp1', mimeType: 'image/png', fileData: 'x', ...by(u) }), seen = u => getDocs(query(AC(as(u), 'farmFiles'), where('area', '==', 'trace'))); await yes(f('packer')); await no(f('tracer')); await no(f('seller')); await yes(seen('tracer')); await no(seen('picker'));
});
const tdb = (u, col, x, id) => setDoc(A(as(u), col, id || 'n' + Math.random().toString(36).slice(2)), { ...by(u), ...x });
test('water, limits, soil and wash records: added by some, corrected with a copy, never without a source or an answer', async () => {
  const src = { name: 'Bore', kind: 'bore' }; await yes(tdb('mgr', 'waterSources', src, 'ws1')); await no(tdb('sampler', 'waterSources', src)); await no(tdb('mgr', 'waterSources', { ...src, permitMax: -1 })); await no(updateDoc(A(as('mgr'), 'waterSources', 'ws1'), { name: 'X' })); await yes(change('mgr', 'waterSources', 'ws1', { name: 'Main bore' })); await no(deleteDoc(A(as('adminA'), 'waterSources', 'ws1')));
  const use = { sourceId: 'ws1', date: '2026-01-31', qty: 10, unit: 'm3' }; await yes(tdb('sampler', 'waterUse', use, 'wu1')); await no(tdb('tester', 'waterUse', use)); await no(tdb('picker', 'waterUse', use)); await no(tdb('sampler', 'waterUse', { ...use, qty: -1 })); await no(tdb('sampler', 'waterUse', { ...use, byUid: 'mgr' })); await no(change('sampler', 'waterUse', 'wu1', { qty: 5 })); await yes(change('mgr', 'waterUse', 'wu1', { qty: 5 })); await no(change('mgr', 'waterUse', 'wu1', { qty: 6 }, { reason: '' })); await no(change('mgr', 'waterUse', 'wu1', { by: 'Other' }));
  const lim = { kind: 'water', name: 'pH', min: 5, max: null, unit: '', source: 'Buyer rule', checked: '2026-01-01' }; await yes(tdb('mgr', 'testLimits', lim)); await no(tdb('sampler', 'testLimits', lim)); await no(tdb('mgr', 'testLimits', { ...lim, source: '' })); await no(tdb('mgr', 'testLimits', { ...lim, min: null })); await no(tdb('mgr', 'testLimits', { ...lim, checked: '' }));
  const soil = { type: 'fumigate', date: '2026-01-02', place: 'North block' }; await yes(tdb('sampler', 'soilRecords', soil, 'so1')); await no(tdb('sampler', 'soilRecords', { ...soil, type: 'other' })); await no(tdb('sampler', 'soilRecords', { ...soil, place: '' })); await yes(change('mgr', 'soilRecords', 'so1', { place: 'South block' })); await no(updateDoc(A(as('mgr'), 'soilRecords', 'so1'), { place: 'x' }));
  const wash = { type: 'check', date: '2026-01-02', ok: true, lotIds: [] }; await yes(tdb('sampler', 'washRecords', wash, 'wa1')); await no(tdb('sampler', 'washRecords', { ...wash, ok: false })); await yes(tdb('sampler', 'washRecords', { ...wash, ok: false, action: 'Changed the water' })); await no(change('sampler', 'washRecords', 'wa1', { place: 'x' })); await yes(change('mgr', 'washRecords', 'wa1', { place: 'x' }));
  for (const u of ['tester', 'sampler']) for (const c of ['waterSources', 'waterUse', 'testLimits', 'labTests', 'soilRecords', 'washRecords', 'harvest', 'boughtIn', 'holds']) await yes(getDocs(AC(as(u), c)));
  await yes(getDocs(AC(as('tracer'), 'labTests'))); await no(getDocs(AC(as('tracer'), 'waterUse'))); await no(getDocs(AC(as('picker'), 'labTests'))); await no(getDocs(AC(as('tester'), 'invoices'))); await no(getDocs(AC(as('tester'), 'complaints')));
});
test('lab tests: a failed one needs a plan and holds its lots, and is closed once', async () => {
  const lab = { kind: 'residue', date: '2026-01-05', result: 'pass', items: [], lotIds: [] }, bad = { ...lab, result: 'fail', action: 'Test again', actionOwner: 'Jane Smith' };
  await yes(tdb('sampler', 'labTests', lab)); await no(tdb('tester', 'labTests', lab)); await no(tdb('sampler', 'labTests', { ...lab, result: 'fail' })); await no(tdb('sampler', 'labTests', { ...bad, action: '' })); await no(tdb('sampler', 'labTests', { ...bad, actionOwner: '' })); await no(tdb('sampler', 'labTests', { ...lab, result: 'fine' })); await no(tdb('sampler', 'labTests', { ...bad, closedAt: now() })); await yes(tdb('sampler', 'labTests', bad, 'lt1'));
  await no(tdb('sampler', 'labTests', { ...bad, lotIds: ['lotZ'] })); const held = (u, id, x) => { const d = as(u), b = writeBatch(d); b.set(A(d, 'lotStatus', 'held'), { ids: arrayUnion('lotZ'), holdId: '', updatedAt: now() }, { merge: true }); b.set(A(d, 'holds', 'h' + id), { lotId: 'lotZ', reason: 'Failed test', ...by(u) }); b.set(A(d, 'labTests', id), { ...bad, lotIds: ['lotZ'], ...by(u), ...x }); return b.commit(); };
  await yes(held('sampler', 'lt2')); await no(held('tester', 'lt3')); const off = as('sampler'); await no(updateDoc(A(off, 'lotStatus', 'held'), { ids: [], holdId: 'hlt2' })); await no(updateDoc(A(off, 'holds', 'hlt2'), { outcome: 'released', closedAt: now(), closedBy: 's', closedByUid: 'sampler', closedNote: 'fine now' }));
  await yes(tdb('sampler', 'labTests', { ...lab, result: 'wait' }, 'lt4')); await yes(change('sampler', 'labTests', 'lt4', { result: 'pass' })); await no(change('sampler', 'labTests', 'lt4', { result: 'wait' })); await no(change('mgr', 'labTests', 'lt4', { result: 'fail' })); await yes(change('mgr', 'labTests', 'lt4', { notes: 'x' })); await no(updateDoc(A(as('mgr'), 'labTests', 'lt4'), { notes: 'y' })); await no(change('mgr', 'labTests', 'lt4', { notes: 'z' }, { reason: '' }));
  const shut = (u, x) => updateDoc(A(as(u), 'labTests', 'lt1'), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'Repeat test was clear', ...x }); await no(shut('sampler')); await no(shut('mgr', { closedNote: '' })); await no(shut('mgr', { closedAt: new Date(0) })); await yes(shut('mgr')); await no(shut('mgr')); await no(change('mgr', 'labTests', 'lt1', { closedNote: 'other' })); await no(deleteDoc(A(as('adminA'), 'labTests', 'lt1')));
  const file = u => tdb(u, 'farmFiles', { area: 'tests', linkId: 'lt1', kind: 'Lab report', mimeType: 'application/pdf', fileData: 'x' }); await yes(file('sampler')); await no(file('tester')); await no(file('packer')); await yes(getDocs(query(AC(as('tester'), 'farmFiles'), where('area', '==', 'tests')))); await no(getDocs(query(AC(as('tracer'), 'farmFiles'), where('area', '==', 'tests'))));
});
test('audit: answers can change until the check is finished, then nothing moves; actions are closed once', async () => {
  const q = [{ id: 's1', text: 'Every spray is recorded' }], a = { name: 'Own check', date: '2026-01-01', items: q };
  await yes(tdb('checker', 'audits', a, 'au1')); await no(tdb('auditor', 'audits', a)); await no(tdb('checker', 'audits', { ...a, items: [] })); await no(tdb('checker', 'audits', { ...a, closedAt: now() })); await no(tdb('picker', 'audits', a));
  const say = (u, x, id) => tdb(u, 'auditAnswers', { auditId: 'au1', itemId: 's1', answer: 'yes', comment: '', ...x }, id || 'au1_s1');
  await yes(say('checker')); await yes(say('mgr', { answer: 'no', comment: 'Two are missing' })); await no(say('checker', { answer: 'no' })); await no(say('checker', { answer: 'maybe' })); await no(say('auditor')); await no(say('checker', {}, 'au1_s2'));
  await no(say('checker', { auditId: 'none' }, 'none_s1')); await no(say('checker', { byUid: 'mgr' })); await no(say('checker', { demo: true }));
  await no(updateDoc(A(as('mgr'), 'audits', 'au1'), { items: [] })); const end = (u, x) => updateDoc(A(as(u), 'audits', 'au1'), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'All looked at', counts: { yes: 1 }, ...x });
  await no(end('checker')); await no(end('mgr', { closedAt: new Date(0) })); await no(end('mgr', { name: 'Other' })); await yes(end('mgr')); await no(end('mgr'));
  await no(say('checker')); await no(say('adminA')); await no(deleteDoc(A(as('adminA'), 'auditAnswers', 'au1_s1'))); await no(deleteDoc(A(as('adminA'), 'audits', 'au1')));
  await yes(tdb('mgr', 'auditLists', { name: 'Scheme', items: q }, 'li1')); await no(tdb('checker', 'auditLists', { name: 'Scheme', items: q })); await yes(updateDoc(A(as('mgr'), 'auditLists', 'li1'), { archived: true })); await no(updateDoc(A(as('checker'), 'auditLists', 'li1'), { archived: false }));
  const act = { what: 'Write it down', owner: 'Jane Smith', date: '2026-01-01' }; await yes(tdb('checker', 'auditActions', act, 'ac1')); await no(tdb('auditor', 'auditActions', act)); await no(tdb('checker', 'auditActions', { ...act, owner: '' }));
  await no(updateDoc(A(as('mgr'), 'auditActions', 'ac1'), { due: '2027-01-01' })); await yes(change('checker', 'auditActions', 'ac1', { due: '2027-01-01' })); await no(change('checker', 'auditActions', 'ac1', { due: '2028-01-01' }, { reason: '' }));
  const done = (u, x) => updateDoc(A(as(u), 'auditActions', 'ac1'), { closedAt: now(), closedBy: u, closedByUid: u, closedNote: 'Written down', ...x });
  await no(done('auditor')); await no(done('checker', { closedNote: '' })); await yes(done('checker')); await no(done('mgr')); await no(change('mgr', 'auditActions', 'ac1', { what: 'Other thing' }));
  await yes(tdb('checker', 'farmPlans', { title: 'Less waste' }, 'pl1')); await no(tdb('auditor', 'farmPlans', { title: 'x' })); await no(updateDoc(A(as('checker'), 'farmPlans', 'pl1'), { goal: 'x' })); await yes(change('checker', 'farmPlans', 'pl1', { goal: 'x' }, { reason: '' }));
  const fig = { month: '2026-01', type: 'Diesel', qty: 5, unit: 'L' }; await yes(tdb('checker', 'monthFigures', fig, 'mf1')); await no(tdb('checker', 'monthFigures', { ...fig, qty: -1 })); await no(tdb('checker', 'monthFigures', { ...fig, month: 'January' }));
  await yes(change('checker', 'monthFigures', 'mf1', { qty: 6 })); await no(change('auditor', 'monthFigures', 'mf1', { qty: 7 }));
  for (const c of ['auditLists', 'audits', 'auditAnswers', 'auditActions', 'farmPlans', 'monthFigures']) { await yes(getDocs(AC(as('auditor'), c))); await no(getDocs(AC(as('picker'), c))); }
  await no(getDocs(AC(as('auditor'), 'concerns'))); await no(getDocs(AC(as('auditor'), 'staffPrivate')));
});
test('timesheets: own hours are confirmed by the worker, approved once by someone else, then only corrected with a reason; pay is for admins', async () => {
  for (const [id, uid] of [['w1', 'picker'], ['w2', ''], ['w3', 'mgr']]) await yes(tdb('adminA', 'staff', { name: 'Worker ' + id, loginUid: uid }, id));
  const s = { date: '2026-01-05', staffId: 'w1', staffName: 'Worker w1', loginUid: 'picker', hours: 8, lines: [{ job: 'Packing', hours: 8 }] }, id = '2026-01-05_w1', sheet = (u, x, i) => tdb(u, 'timeSheets', { ...s, ...x }, i || id);
  await no(sheet('hourlook')); await no(sheet('picker')); await no(sheet('timer', { hours: 25 })); await no(sheet('timer', { hours: -1 })); await no(sheet('timer', { loginUid: '' })); await no(sheet('timer', {}, '2026-01-06_w1')); await no(sheet('timer', { approvedAtServer: now(), approvedByUid: 'timer' })); await no(sheet('timer', { workerSays: 'ok' })); await yes(sheet('timer')); await no(sheet('mgr'));
  const AS = (u, i) => A(as(u), 'timeSheets', i || id); await yes(getDoc(AS('picker'))); await no(getDoc(AS('spray'))); await no(getDocs(AC(as('picker'), 'timeSheets'))); await yes(getDocs(AC(as('hourlook'), 'timeSheets')));
  const say = (u, x, i) => updateDoc(AS(u, i), { workerSays: 'ok', workerNote: '', workerAt: now(), workerBy: u, workerUid: u, workerHow: 'self', ...x }), ok = (u, i) => updateDoc(AS(u, i), { approvedAtServer: now(), approvedBy: u, approvedByUid: u });
  await no(say('timer')); await no(say('timer', { workerHow: 'shown' })); await no(say('picker', { workerSays: 'wrong' })); await no(say('picker', { hours: 9 })); await no(say('picker', { workerAt: new Date(0) })); await yes(say('picker', { workerSays: 'wrong', workerNote: 'It was nine' })); await no(ok('mgr'));
  const gone = { workerSays: deleteField(), workerNote: deleteField(), workerAt: deleteField(), workerBy: deleteField(), workerUid: deleteField(), workerHow: deleteField() };
  await no(change('timer', 'timeSheets', id, { hours: 9 })); await no(updateDoc(AS('timer'), { hours: 9, ...gone })); await yes(change('timer', 'timeSheets', id, { hours: 9, ...gone }, { reason: '' })); await yes(say('picker')); await no(say('picker', { workerSays: 'wrong', workerNote: 'No wait' }));
  await no(ok('timer')); await no(ok('picker')); await no(updateDoc(AS('mgr'), { approvedAtServer: new Date(0), approvedBy: 'x', approvedByUid: 'mgr' })); await yes(ok('mgr')); await no(ok('mgr'));
  await no(change('timer', 'timeSheets', id, { hours: 7, ...gone })); await no(change('mgr', 'timeSheets', id, { hours: 7, ...gone }, { reason: '' })); await no(change('mgr', 'timeSheets', id, { hours: 7, approvedBy: 'Other', ...gone })); await yes(change('mgr', 'timeSheets', id, { hours: 7, ...gone })); await no(change('mgr', 'timeSheets', id, { loginUid: 'mgr' })); await no(deleteDoc(AS('adminA')));
  const two = '2026-01-05_w2', three = '2026-01-05_w3'; await yes(sheet('timer', { staffId: 'w2', staffName: 'Worker w2', loginUid: '' }, two)); await no(say('timer', {}, two)); await no(say('hourlook', { workerHow: 'shown' }, two)); await yes(say('timer', { workerHow: 'shown' }, two));
  await yes(sheet('timer', { staffId: 'w3', staffName: 'Worker w3', loginUid: 'mgr' }, three)); await no(ok('mgr', three)); await yes(ok('adminA', three)); await no(change('mgr', 'timeSheets', three, { hours: 12 }));
  const rate = { type: 'hour', rate: 25, from: '2026-01-01', staffId: 'w1' }; await yes(tdb('adminA', 'payRates', rate, 'pr1')); await no(tdb('mgr', 'payRates', rate)); await no(getDocs(AC(as('mgr'), 'payRates'))); await no(getDoc(A(as('picker'), 'payRates', 'pr1'))); await no(tdb('adminA', 'payRates', { ...rate, rate: 0 })); await no(updateDoc(A(as('adminA'), 'payRates', 'pr1'), { rate: 99 })); await yes(updateDoc(A(as('adminA'), 'payRates', 'pr1'), { archived: true }));
  await no(getDoc(A(as('adminB'), 'timeSheets', id))); await no(getDocs(AC(as('adminB'), 'payRates')));
});
const reopened = { status: 'unpaid', amountPaid: 0, amountReceived: 0, rebateAmount: 0 };
// One payment and its invoice in one save, the way the app does it. x changes the payment, y the invoice, base is what was paid before.
const pay = (u, invoiceId, x, y, base) => {
  const db = as(u), b = writeBatch(db), id = (x && x.id) || 'pm' + Math.random().toString(36).slice(2), was = { p: 0, r: 0, live: 0, total: 115, number: invoiceId === 'signed' ? 'INV-3' : 'INV-1', ...base };
  const p = { invoiceId, invoiceNumber: was.number, buyerId: 'b1', invoiceTotal: was.total, amount: 0, rebate: 0, date: '2026-01-10', method: 'Bank transfer', reference: '', notes: '', receiptNo: 'R1', voided: false, ...by(u), ...x }; delete p.id;
  const a = was.p + p.amount, r = was.r + p.rebate; b.set(A(db, 'payments', id), p);
  b.update(A(db, 'invoices', invoiceId), { amountPaid: a, amountReceived: a, rebateAmount: r, status: a + r > was.total - 0.01 ? 'paid' : 'partial', payId: id, payWay: 'in', payLive: was.live + 1, updatedAt: now(), ...y });
  return b.commit();
};
const unpay = (u, id, invoiceId, y, x) => { const db = as(u), b = writeBatch(db); b.update(A(db, 'payments', id), { voided: true, voidedAt: now(), voidedBy: u, voidedByUid: u, voidReason: 'Cheque bounced', ...x }); b.update(A(db, 'invoices', invoiceId), { payId: id, payWay: 'out', updatedAt: now(), ...y }); return b.commit(); };
test('payments: an invoice is only paid by a payment record, the sums must be right, and a mistake is cancelled once', async () => {
  const I = (u, i = 'open') => A(as(u), 'invoices', i), P = (u, i) => A(as(u), 'payments', i);
  await no(pay('drv', 'open', { amount: 50 })); await no(pay('seller', 'open', { amount: 50 })); await no(pay('gone', 'open', { amount: 50 })); await no(pay('adminB', 'open', { amount: 50 }));
  await no(pay('acc', 'open', { amount: 50 }, { amountPaid: 115, amountReceived: 115, status: 'paid' })); await no(pay('acc', 'open', { amount: 50 }, { status: 'paid' })); await no(pay('acc', 'open', { amount: 115 }, { status: 'partial' })); await no(pay('acc', 'open', { amount: 50 }, { total: 50, status: 'paid' })); await no(pay('mgr', 'open', { amount: 50 }, { total: 50, status: 'paid' }));
  await no(pay('acc', 'open', { amount: -50 })); await no(pay('acc', 'open', { amount: 0 })); await no(pay('acc', 'open', { amount: 100, rebate: 50 })); await no(pay('acc', 'open', { amount: 50, atServer: new Date(0) })); await no(pay('acc', 'open', { amount: 50, byUid: 'mgr' })); await no(pay('acc', 'open', { amount: 50, date: 'soon' })); await no(pay('acc', 'open', { amount: 50, buyerId: 'b2' })); await no(pay('acc', 'open', { amount: 50, extra: 1 })); await no(pay('acc', 'open', { amount: 50, invoiceTotal: 50 })); await no(pay('acc', 'open', { amount: 50, demo: true }));
  await no(tdb('acc', 'payments', { invoiceId: 'open', invoiceNumber: 'INV-1', buyerId: 'b1', amount: 5, rebate: 0, date: '2026-01-10', receiptNo: 'R', voided: false })); await no(updateDoc(I('adminA'), { amountPaid: 115, status: 'paid' })); await no(updateDoc(I('adminA'), { status: 'draft' })); await no(updateDoc(I('adminA'), { demo: true }));
  await no(pay('acc', 'draftSigned', { amount: 5 }, {}, { total: 0, number: 'INV-4' }));
  await yes(pay('acc', 'open', { id: 'one', amount: 50 })); await no(pay('acc', 'open', { id: 'one', amount: 50 }, {}, { p: 50, live: 1 })); await no(updateDoc(I('acc'), { payId: 'one', payWay: 'in', amountPaid: 100, amountReceived: 100, payLive: 2 }));
  await no(pay('acc', 'open', { amount: 65 })); // worked out from an old copy
  await yes(pay('mgr', 'open', { id: 'two', amount: 60, rebate: 5 }, {}, { p: 50, live: 1 })); await no(updateDoc(I('mgr'), { total: 1 })); await no(updateDoc(I('adminA'), { lines: [] }));
  await no(updateDoc(P('adminA', 'one'), { amount: 5 })); await no(updateDoc(P('adminA', 'one'), { voided: true, voidedAt: now(), voidedBy: 'x', voidedByUid: 'adminA', voidReason: 'Alone' })); await no(deleteDoc(P('adminA', 'one'))); await no(updateDoc(P('adminA', 'two'), { voided: true, voidedAt: now(), voidedBy: 'x', voidedByUid: 'adminA', voidReason: 'Alone, the newest one' }));
  const back = { amountPaid: 60, amountReceived: 60, rebateAmount: 5, status: 'partial', payLive: 1 }; await no(unpay('acc', 'one', 'open', { ...back, amountPaid: 110, amountReceived: 110 })); await no(unpay('acc', 'one', 'open', back, { voidReason: '' })); await no(unpay('acc', 'one', 'open', back, { amount: 1 })); await no(unpay('seller', 'one', 'open', back)); await no(change('mgr', 'invoices', 'open', reopened)); await yes(unpay('acc', 'one', 'open', back)); await no(unpay('acc', 'one', 'open', { ...back, amountPaid: 10, amountReceived: 10, payLive: 0 }));
  await yes(unpay('acc', 'two', 'open', { amountPaid: 0, amountReceived: 0, rebateAmount: 0, status: 'unpaid', payLive: 0 })); await yes(updateDoc(I('mgr'), { subtotal: 200, gstAmt: 30, total: 230 }));
  await yes(getDocs(AC(as('acc'), 'payments'))); await no(getDocs(AC(as('buyer2'), 'payments'))); await no(getDocs(AC(as('adminB'), 'payments'))); await no(getDocs(AC(as('gone'), 'payments')));
});
test('payments from before: an old paid invoice is opened again with a reason, and a new one can arrive with its payment', async () => {
  await no(change('acc', 'invoices', 'paid', reopened, { reason: '' })); await no(change('acc', 'invoices', 'paid', { ...reopened, amountPaid: 5 })); await no(change('acc', 'invoices', 'paid', { ...reopened, total: 5 })); await no(change('seller', 'invoices', 'paid', reopened)); await yes(change('acc', 'invoices', 'paid', reopened));
  const bring = (u, x, y) => { const db = as(u), b = writeBatch(db); b.set(A(db, 'invoices', 'im1'), inv({ number: 'OLD-1', status: 'paid', amountPaid: 115, amountReceived: 115, rebateAmount: 0, payId: 'ip1', payWay: 'in', payLive: 1, ...x })); if (y) b.set(A(db, 'payments', 'ip1'), { invoiceId: 'im1', invoiceNumber: 'OLD-1', buyerId: 'b1', invoiceTotal: 115, amount: 115, rebate: 0, date: '2026-01-02', receiptNo: 'R', imported: true, voided: false, ...by(u), ...y }); return b.commit(); };
  await no(bring('mgr')); await no(bring('mgr', { amountPaid: 100, amountReceived: 100 }, {})); await no(bring('mgr', {}, { amount: 5 })); await no(bring('seller', {}, {})); await yes(bring('mgr', {}, {})); await no(addDoc(AC(as('mgr'), 'invoices'), inv({ status: 'paid' }))); await no(addDoc(AC(as('mgr'), 'invoices'), inv({ amountPaid: 5 })));
  await env.withSecurityRulesDisabled(c => setDoc(A(c.firestore(), 'rebates', 'rb1'), { rebateAmount: 5 })); const R = u => A(as(u), 'rebates', 'rb1'), off = u => ({ voided: true, voidedAt: now(), voidedBy: u, voidedByUid: u, voidReason: 'Counted twice' }); await no(addDoc(AC(as('mgr'), 'rebates'), { rebateAmount: 5 })); await no(deleteDoc(R('adminA'))); await no(updateDoc(R('adminA'), { rebateAmount: 1 })); await no(updateDoc(R('seller'), off('seller'))); await yes(updateDoc(R('acc'), off('acc'))); await no(updateDoc(R('acc'), off('acc')));
});
test('deleting an invoice leaves a copy and a reason, and never works with money on it', async () => {
  const del = async (u, id, x) => { let before; await env.withSecurityRulesDisabled(async c => { before = (await getDoc(A(c.firestore(), 'invoices', id))).data(); }); const db = as(u), b = writeBatch(db); b.set(A(db, 'history', 'del_' + id), { col: 'invoices', recId: id, action: 'deleted', reason: 'Made twice', before, ...by(u), ...x }); b.delete(A(db, 'invoices', id)); return b.commit(); };
  await no(del('remover', 'signed')); await no(del('adminA', 'paid')); await no(del('mgr', 'open')); await no(del('remover', 'open', { reason: '' })); await no(del('remover', 'open', { before: {} })); await no(deleteDoc(A(as('remover'), 'invoices', 'open'))); await yes(pay('acc', 'open', { amount: 5 })); await no(del('adminA', 'open')); await yes(del('adminA', 'signed'));
});
test('expenses: stamped, changed only with a reason, approved by someone else, taken off instead of deleted', async () => {
  const e = { date: '2026-01-05', supplier: 'Fuel stop', category: 'fuel', amount: 100, gstAmt: 15, total: 115, paid: false, voided: false }, E = (u, i = 'x1') => A(as(u), 'expenses', i), add = (u, x, i) => tdb(u, 'expenses', { ...e, ...x }, i);
  await no(add('mgr')); await no(add('drv')); await no(add('acc', { amount: -5 })); await no(add('acc', { total: 100 })); await no(add('acc', { supplier: '' })); await no(add('acc', { date: 'x' })); await no(add('acc', { byUid: 'mgr' })); await no(add('acc', { atServer: new Date(0) })); await no(add('acc', { approvedAtServer: now(), approvedByUid: 'acc' })); await no(add('acc', { demo: true })); await no(add('acc', { voided: true })); await yes(add('acc', {}, 'x1'));
  await no(updateDoc(E('acc'), { amount: 1, gstAmt: 0, total: 1 })); await no(change('acc', 'expenses', 'x1', { notes: 'x' }, { reason: '' })); await no(change('acc', 'expenses', 'x1', { byUid: 'mgr' })); await no(change('acc', 'expenses', 'x1', { total: 1 })); await yes(change('acc', 'expenses', 'x1', { amount: 200, gstAmt: 30, total: 230 })); await no(deleteDoc(E('acc'))); await no(deleteDoc(E('adminA')));
  const paid = u => ({ paid: true, paidDate: '2026-01-20', paidMethod: 'Card', paidRef: '', paidBy: u, paidByUid: u, paidAtServer: now(), updatedAt: now() }), ok = (u, x) => updateDoc(E(u, x), { approvedAtServer: now(), approvedBy: u, approvedByUid: u });
  await no(ok('acc')); await no(updateDoc(E('mgr'), { approvedAtServer: new Date(0), approvedBy: 'x', approvedByUid: 'mgr' })); await yes(ok('mgr')); await no(ok('mgr')); await no(updateDoc(E('acc'), { ...paid('acc'), total: 5 })); await no(updateDoc(E('acc'), paid('mgr'))); await no(updateDoc(E('mgr'), paid('mgr'))); await yes(updateDoc(E('acc'), paid('acc'))); await no(updateDoc(E('acc'), paid('acc')));
  await no(change('acc', 'expenses', 'x1', { notes: 'later' })); await no(change('mgr', 'expenses', 'x1', { approvedBy: 'Else' })); await yes(change('mgr', 'expenses', 'x1', { notes: 'later' })); await yes(change('mgr', 'expenses', 'x1', { voided: true })); await no(change('mgr', 'expenses', 'x1', { voided: false })); await no(change('adminA', 'expenses', 'x1', { voided: false }));
  await yes(add('buyer2', {}, 'x2')); await no(ok('buyer2', 'x2')); await yes(change('acc', 'expenses', 'e1', { date: '2026-01-01', gstAmt: 0 }));
  await yes(getDocs(AC(as('mgr'), 'expenses'))); await no(getDocs(AC(as('seller'), 'expenses'))); await no(getDoc(E('adminB'))); await no(getDoc(E('gone')));
  const f = (u, area) => tdb(u, 'farmFiles', { area, linkId: 'x1', kind: 'Receipt', mimeType: 'image/jpeg', fileData: 'x' }), list = (u, area) => getDocs(query(AC(as(u), 'farmFiles'), where('area', '==', area), where('linkId', '==', 'x1')));
  await yes(f('acc', 'expense')); await no(f('seller', 'expense')); await yes(f('acc', 'payment')); await no(f('buyer2', 'payment')); await yes(list('mgr', 'expense')); await no(list('seller', 'expense')); await yes(list('seller', 'payment')); await no(list('buyer2', 'payment')); await no(list('drv', 'payment'));
  const h = u => getDocs(query(AC(as(u), 'history'), where('recId', '==', 'x1'), where('col', '==', 'expenses'))); await yes(h('mgr')); await no(h('seller'));
});
test('large batches by an admin work (demo data, imports)', async () => {
  const db = as('adminA'), b = writeBatch(db);
  for (let i = 0; i < 400; i++) b.set(A(db, ['buyers', 'products', 'sprayLogs', 'harvest', 'invoices'][i % 5], 'd' + i), i % 5 === 4 ? inv(Object.assign(sign(now()), { demo: true })) : { demo: true, qty: 1 });
  await yes(b.commit());
});

// ---------- sales add-on ----------
const seed = f => env.withSecurityRulesDisabled(c => f(c.firestore()));
const SOON = () => new Date(Date.now() + 36e5), standing = x => Object.assign({ buyerId: 'b1', days: [1], every: 1, from: '2026-01-01', until: '', paused: false, skips: [], made: [], steps: [{ from: '2026-01-01', lines: [{ productId: 'pA', crates: 2 }] }] }, x);
async function shop(info) { // farm A with the add-on on, two buyers with a login, and a removed one
  await seed(async db => {
    await updateDoc(doc(db, 'farms', 'farmA'), { addons: { sales: true } }); await setDoc(A(db, 'portal', 'info'), Object.assign({ open: true, show: 'level', low: 5, high: 20, closes: { '2030-01-02': SOON(), '2030-01-01': new Date(0) } }, info));
    await setDoc(A(db, 'portal', 'items'), { list: [] }); await setDoc(A(db, 'portal', 'stock'), { left: { pA: 25, pB: 5, pC: 0 }, low: 5, high: 20, lastOrder: '' });
    for (const [u, b, active] of [['ann', 'b1', true], ['bob', 'b2', true], ['old', 'b1', false]]) await setDoc(A(db, 'portalUsers', u), { buyerId: b, name: u, email: u + '@example.com', active });
    await setDoc(A(db, 'portalBuyers', 'b1'), { prices: { pA: 1 } }); await setDoc(A(db, 'portalBuyers', 'b2'), { prices: { pA: 2 } });
  });
}
let nth = 0;
function place(who, take, over = {}, stockOver) {
  const db = as(who), id = over.id || 'po' + (++nth), b = writeBatch(db), o = Object.assign({ buyerId: who === 'bob' ? 'b2' : 'b1', date: '2030-01-02', take, note: '', status: 'placed', byUid: who, byEmail: who + '@example.com', atServer: now() }, over); delete o.id;
  b.set(A(db, 'portalOrders', id), o); if (stockOver !== null) b.update(A(db, 'portal', 'stock'), ...Object.entries(stockOver || take).flatMap(([k, n]) => [new FieldPath('left', k), increment(-n)]), 'lastOrder', id); return b.commit();
}
const stockNow = async () => { let s; await seed(async db => { s = (await getDoc(A(db, 'portal', 'stock'))).data(); }); return s; };
test('the Sales add-on is switched only by the people who run FarmWise', async () => {
  const set = (u, d) => updateDoc(doc(as(u), 'farms', 'farmA'), d);
  await no(set('adminA', { addons: { sales: true } })); await no(set('mgr', { addons: { sales: true } })); await no(set('adminB', { addons: { sales: true } })); await no(set('adminA', { name: 'A', addons: { sales: true } }));
  await no(set('boss', { name: 'x' })); await no(set('boss', { addons: { sales: true, more: 1 } })); await yes(set('boss', { addons: { sales: true } })); await yes(set('adminA', { name: 'New name' }));
});
test('standing orders: need the add-on and permission, and the buyer cannot be swapped', async () => {
  const add = (u, d, id = 's1') => setDoc(A(as(u), 'standingOrders', id), standing(d)), up = (u, d) => updateDoc(A(as(u), 'standingOrders', 's1'), d);
  await no(add('mgr')); await shop(); await yes(add('mgr')); await no(add('acc', {}, 's2')); await no(add('drv', {}, 's2')); await no(add('adminB', {}, 's2')); await no(add('ann', {}, 's2')); await no(add('mgr', { days: [] }, 's2')); await no(add('mgr', { steps: [] }, 's2')); await no(add('mgr', { demo: true }, 's2'));
  await yes(up('mgr', { paused: true })); await no(up('mgr', { buyerId: 'b2' })); await no(up('acc', { paused: false })); await yes(getDocs(AC(as('drv'), 'standingOrders'))); await no(getDocs(AC(as('none'), 'standingOrders'))); await no(deleteDoc(A(as('adminA'), 'standingOrders', 's1')));
  await seed(db => updateDoc(doc(db, 'farms', 'farmA'), { addons: { sales: false } })); await no(up('mgr', { paused: false }));
});
test('an order becomes an invoice when it is delivered, and only then for a driver', async () => {
  await seed(async db => { for (const [id, d] of [['o1', {}], ['o2', {}], ['o3', { isDraftPS: true }], ['o4', { ordered: false }]]) await setDoc(A(db, 'invoices', id), inv({ number: id, status: 'draft', ordered: true, isDraftPS: false, ...d })); });
  const go = (u, id, d) => updateDoc(A(as(u), 'invoices', id), d), signed = { deliveryStatus: 'delivered', deliveredAt: 't', deliveredAtServer: now(), receiverName: 'Pat', signatureData: 'x' };
  await no(go('drv', 'o1', { status: 'unpaid', ordered: false })); await no(go('drv', 'o1', { ...signed, status: 'unpaid' })); await no(go('drv', 'o1', { ...signed, status: 'paid', ordered: false })); await no(go('drv', 'o1', { ...signed, status: 'unpaid', ordered: false, total: 1 }));
  await no(go('drv', 'o1', { ...signed, deliveredAtServer: new Date(0), status: 'unpaid', ordered: false })); await yes(go('drv', 'o1', { ...signed, status: 'unpaid', ordered: false })); await no(go('drv', 'o3', { ...signed, status: 'unpaid', ordered: false })); await yes(go('drv', 'o3', signed)); await no(go('drv', 'o4', { ...signed, status: 'unpaid', ordered: false }));
  await yes(go('mgr', 'o2', { status: 'unpaid', ordered: false })); await no(go('mgr', 'o2', { status: 'draft' })); await yes(setDoc(A(as('mgr'), 'invoices', 'new'), inv({ number: 'N', status: 'draft', ordered: true })));
});
test('a buyer login reaches only the portal, and only its own part', async () => {
  await shop(); const db = as('ann');
  for (const c of COLS.filter(c => !c.startsWith('portal'))) { await no(getDocs(AC(db, c))); await no(setDoc(A(db, c, 'x'), { a: 1 })); }
  for (const [c, id] of [['invoices', 'open'], ['buyers', 'b1'], ['settings', 'company'], ['settings', 'finance'], ['members', 'adminA'], ['portalBuyers', 'b2'], ['portalUsers', 'bob'], ['portal', 'stock'], ['harvest', 'hv1']]) await no(getDoc(A(db, c, id)));
  await no(getDoc(doc(db, 'farms', 'farmA'))); for (const c of ['portal', 'portalUsers', 'portalBuyers', 'portalOrders']) await no(getDocs(AC(db, c)));
  await yes(getDoc(A(db, 'portal', 'info'))); await yes(getDoc(A(db, 'portal', 'items'))); await yes(getDoc(A(db, 'portalBuyers', 'b1'))); await yes(getDoc(A(db, 'portalUsers', 'ann')));
  await no(updateDoc(A(db, 'portalBuyers', 'b1'), { prices: { pA: 0 } })); await no(updateDoc(A(db, 'portalUsers', 'ann'), { buyerId: 'b2' })); await no(updateDoc(A(db, 'portal', 'info'), { open: true })); await no(setDoc(A(db, 'members', 'ann'), { role: 'admin', permissions: [], active: true }));
  for (const u of ['old', 'stranger', 'adminB']) { await no(getDoc(A(as(u), 'portal', 'info'))); await no(getDoc(A(as(u), 'portalBuyers', 'b1'))); }
  await no(place('old', { pA: 1 })); await no(place('stranger', { pA: 1 }));
  await seed(db => updateDoc(doc(db, 'farms', 'farmA'), { addons: { sales: false } })); await no(getDoc(A(db, 'portal', 'info'))); await no(place('ann', { pA: 1 }));
});
test('an order takes exactly its crates off the stock, never below zero', async () => {
  await shop(); await yes(place('ann', { pA: 10, pB: 5 })); assertLeft(await stockNow(), { pA: 15, pB: 0, pC: 0 });
  await no(place('bob', { pB: 1 })); await no(place('bob', { pA: 16 })); await yes(place('bob', { pA: 15 })); assertLeft(await stockNow(), { pA: 0, pB: 0, pC: 0 });
  await shop(); await no(place('ann', { pA: 5 }, {}, { pA: 1 })); await no(place('ann', { pA: 5 }, {}, { pA: 5, pB: 1 })); await no(place('ann', { pA: 5 }, {}, { pA: -5 })); await no(place('ann', { pA: 5 }, {}, null)); await no(place('ann', { pA: -5 })); await no(place('ann', { pA: 0 })); await no(place('ann', { pA: 1.5 })); await no(place('ann', { pZ: 1 })); await no(place('ann', {}));
  const db = as('ann'); await no(updateDoc(A(db, 'portal', 'stock'), new FieldPath('left', 'pA'), increment(-1))); await no(updateDoc(A(db, 'portal', 'stock'), new FieldPath('left', 'pA'), increment(-1), 'lastOrder', 'ghost'));
  await yes(place('ann', { pA: 1 }, { id: 'once' })); await no(place('ann', { pA: 1 }, { id: 'once' })); assertLeft(await stockNow(), { pA: 24, pB: 5, pC: 0 });
});
function assertLeft(s, want) { require('assert').deepEqual(s.left, want); }
test('an order with twelve products fits, thirteen does not', async () => {
  await shop(); const many = n => Object.fromEntries(Array.from({ length: n }, (x, i) => ['m' + i, 1])); await seed(db => updateDoc(A(db, 'portal', 'stock'), { left: Object.fromEntries(Array.from({ length: 40 }, (x, i) => ['m' + i, 3])) }));
  await yes(place('ann', many(12))); await no(place('ann', many(13)));
});
test('an order is for the buyer\'s own account, on an open day, before it closes', async () => {
  await shop(); await no(place('ann', { pA: 1 }, { buyerId: 'b2' })); await no(place('ann', { pA: 1 }, { byUid: 'bob' })); await no(place('ann', { pA: 1 }, { byEmail: 'x@example.com' })); await no(place('ann', { pA: 1 }, { status: 'accepted' })); await no(place('ann', { pA: 1 }, { atServer: new Date(0) })); await no(place('ann', { pA: 1 }, { number: 'INV-9' })); await no(place('ann', { pA: 1 }, { note: 'x'.repeat(501) }));
  await no(place('ann', { pA: 1 }, { date: '2030-01-01' })); await no(place('ann', { pA: 1 }, { date: '2030-01-03' })); await seed(db => updateDoc(A(db, 'portal', 'info'), { open: false })); await no(place('ann', { pA: 1 }));
});
test('a buyer cannot change or cancel a placed order; the farm can only answer it', async () => {
  await shop(); await yes(place('ann', { pA: 3 }, { id: 'a1' })); const at = u => A(as(u), 'portalOrders', 'a1');
  for (const d of [{ take: { pA: 1 } }, { status: 'cancelled' }, { note: 'less' }, { date: '2030-01-03' }]) await no(updateDoc(at('ann'), d)); await no(deleteDoc(at('ann')));
  await yes(getDoc(at('ann'))); await no(getDoc(at('bob'))); await yes(getDocs(query(AC(as('ann'), 'portalOrders'), where('buyerId', '==', 'b1')))); await no(getDocs(query(AC(as('bob'), 'portalOrders'), where('buyerId', '==', 'b1')))); await yes(getDocs(AC(as('mgr'), 'portalOrders')));
  await no(updateDoc(at('mgr'), { take: { pA: 1 } })); await no(updateDoc(at('acc'), { status: 'accepted' })); await no(updateDoc(at('mgr'), { status: 'placed', buyerId: 'b2' })); await yes(updateDoc(at('mgr'), { status: 'accepted', number: 'INV-9', now: [], nowDate: '2030-01-02' })); await no(deleteDoc(at('adminA')));
});
test('Low, Medium or High: only the true level opens, and the number stays hidden', async () => {
  await shop(); const lv = (p, l, u = 'ann') => getDocFromServer(A(as(u), 'portalLevel', p, 'is', l));
  await yes(lv('pA', 'high')); for (const l of ['medium', 'low', 'none', 'x']) await no(lv('pA', l)); await yes(lv('pB', 'low')); await no(lv('pB', 'medium')); await yes(lv('pC', 'none')); await no(lv('pZ', 'none')); await no(lv('pA', 'high', 'old')); await no(lv('pA', 'high', 'stranger'));
  await yes(place('bob', { pA: 10 })); await yes(lv('pA', 'medium')); await no(lv('pA', 'high')); await no(setDoc(A(as('ann'), 'portalLevel', 'pA', 'is', 'high'), { a: 1 }));
  await shop({ show: 'exact' }); await yes(getDoc(A(as('ann'), 'portal', 'stock'))); await no(getDoc(A(as('old'), 'portal', 'stock'))); await no(lv('pA', 'high'));
});
test('portal set-up: logins by admins only, stock and prices by staff who may edit invoices', async () => {
  const u = (who, id, d) => setDoc(A(as(who), 'portalUsers', id), { buyerId: 'b1', name: 'N', email: 'n@example.com', active: true, ...d });
  await no(u('adminA', 'new1')); await shop(); await yes(u('adminA', 'new1')); await no(u('mgr', 'new2')); await no(u('adminB', 'new2')); await no(u('new2', 'new2')); await no(u('adminA', 'drv')); await no(getDocs(AC(as('mgr'), 'portalUsers')));
  await yes(updateDoc(A(as('mgr'), 'portal', 'stock'), { left: { pA: 1 } })); await no(updateDoc(A(as('drv'), 'portal', 'stock'), { left: { pA: 1 } })); await no(updateDoc(A(as('acc'), 'portalBuyers', 'b1'), { prices: {} })); await yes(updateDoc(A(as('mgr'), 'portalBuyers', 'b1'), { prices: {} }));
  await seed(db => updateDoc(doc(db, 'farms', 'farmA'), { addons: { sales: false } })); await no(updateDoc(A(as('mgr'), 'portal', 'stock'), { left: { pA: 1 } })); await yes(updateDoc(A(as('adminA'), 'portalUsers', 'ann'), { active: false }));
});
