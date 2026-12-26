// Runs the real app in a browser against local Firebase emulators with firestore.rules switched on.
const assert = require('assert'); const L = require('./lib');
const BAD = `"><img src=x onerror=window.__ran=1>'); window.__ran=1; ('`;
const out = []; let failed = 0;
async function step(name, fn) { const t = Date.now(); try { await fn(); out.push('ok   ' + name); } catch (e) { failed++; out.push('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } console.log(out[out.length - 1], (Date.now() - t) + 'ms'); }
const settle = p => p.waitForTimeout(250);
(async () => {
  const server = await L.serve(), browser = await L.chromium.launch(); await L.wipe();
  const boss = await L.login('boss@example.com'), drv = await L.login('driver@example.com'), out1 = await L.login('unknown@example.com'), other = await L.login('other@example.com');
  // Records from before farms were separated
  await L.put('platformAdmins/' + boss, { note: 'x' });
  await L.put('users/' + boss, { email: 'boss@example.com', name: 'Jane Smith', role: 'admin' }); await L.put('users/' + drv, { email: 'driver@example.com', name: 'Dan', role: 'driver', permissions: ['ps_view', 'ps_deliver', 'inv_view', 'ops_view', 'ops_transplant'] }); await L.put('users/' + out1, { email: 'unknown@example.com', name: 'Who', role: 'admin' });
  await L.put('settings/company', { company: 'Fresh Produce Co', gstRate: 15, bankName: 'Test Bank', bankAcc: '00-1', weatherKey: 'wk', invoicePrefix: 'FPC' });
  await L.put('buyers/b1', { name: 'Green Grocer', code: 'GG', address: '1 Road\nTown', invStart: 5, contacts: [{ name: 'A', email: 'a@example.com' }] }); await L.put('products/p1', { name: 'Lettuce', price: 2, unitsPerCrate: 12 });
  const inv = x => Object.assign({ buyerId: 'b1', date: '2026-11-01', dueDate: '2026-12-01', number: 'FPC-GG2026-1', lines: [{ productId: 'p1', description: 'Lettuce', crates: 1, unitsPerCrate: 12, qty: 12, price: 2, lineTotal: 24 }], subtotal: 24, gstAmt: 3.6, total: 27.6, status: 'unpaid' }, x);
  await L.put('invoices/i1', inv()); await L.put('invoices/i2', inv({ number: 'FPC-GG2026-2', status: 'paid', amountPaid: 27.6, amountReceived: 27.6 })); await L.put('invoices/i3', inv({ number: 'FPC-GG2026-3', deliveryStatus: 'delivered', receiverName: 'Pat', signatureData: 'data:image/png;base64,iVBORw0KGgo=', deliveredAt: 't' })); await L.put('invoices/i4', inv({ number: 'FPC-GG2026-4', total: -4 }));
  await L.put('expenses/e1', { date: '2026-11-02', supplier: 'Seeds', amount: 10, total: 11.5, category: 'Seeds' });
  await L.put('farms/farmB', { name: 'B', createdBy: other }); await L.put('farms/farmB/members/' + other, { email: 'other@example.com', name: 'O', role: 'admin', permissions: [], active: true }); await L.put('users/' + other, { farmId: 'farmB' }); await L.put('farms/farmB/buyers/bx', { name: 'Secret Buyer B' });
  let page, farm;
  const F = p => 'farms/' + farm + '/' + p;
  await step('a login nobody added gets no access, even with an old admin record', async () => { const p = await L.open(browser); assert.equal(await L.signIn(p, 'unknown@example.com'), 'noaccess'); await p.context().close(); });
  await step('set-up copies old records into the farm and keeps only ticked people', async () => {
    page = await L.open(browser); assert.equal(await L.signIn(page, 'boss@example.com'), 'setup');
    await page.waitForSelector('#setup-people input'); assert.equal(await page.inputValue('#setup-name'), 'Fresh Produce Co'); assert.equal(await page.locator('#setup-people input').count(), 2);
    await page.check(`#setup-people input[data-uid="${drv}"]`); await page.click('#setup-go');
    await page.waitForFunction(() => (document.getElementById('app')||{style:{}}).style.display === 'flex' && typeof invoices !== 'undefined' && invoices.length === 4, null, { timeout: 30000 });
    farm = (await L.get('users/' + boss)).farmId; assert.equal((await L.get('farms/' + farm)).migrating, false);
    assert.equal((await L.list(F('members'))).length, 2); assert.equal((await L.list('invoices')).length, 4);
    const c = await L.get(F('settings/company')); assert(!('bankAcc' in c) && !('weatherKey' in c)); assert.equal((await L.get(F('settings/finance'))).bankAcc, '00-1'); assert.equal((await L.get(F('settings/secrets'))).weatherKey, 'wk');
    assert.equal(await page.evaluate(() => settings.bankAcc), '00-1');
  });
  await step('another farm sees only its own records', async () => { const p = await L.open(browser); assert.equal(await L.signIn(p, 'other@example.com'), 'app'); await p.waitForFunction(() => buyers.length === 1); assert.equal(await p.evaluate(() => buyers[0].name + invoices.length), 'Secret Buyer B0'); assert.deepEqual(p.problems, []); await p.context().close(); });
  await step('demo data loads', async () => { await page.evaluate(() => fwLoadDemoData()); await page.waitForFunction(() => invoices.length > 8, null, { timeout: 30000 }); });
  const pages = await page.evaluate(() => [].map.call(document.querySelectorAll('[id^=page-]'), e => e.id.slice(5)));
  await step('every page opens with no errors or blocked files', async () => { for (const n of pages) { await page.evaluate(n => showPage(n), n); await settle(page); } assert.deepEqual(page.problems, []); });
  await step('invoice checks: negatives, duplicates, paid and signed are refused', async () => {
    const r = await page.evaluate(async () => {
      const msgs = [], t = window.toast; window.toast = (m) => { msgs.push(m); }; const res = {};
      const id = n => invoices.find(i => i.number === n).id, S = (k, v) => { document.getElementById(k).value = v; };
      openInvoiceModal(id('FPC-GG2026-1')); S('inv-number', 'FPC-GG2026-2'); await saveInvoice(); res.dup = msgs.splice(0);
      openInvoiceModal(id('FPC-GG2026-1')); lineItems[0].price = -5; lineItems[0].lineTotal = -60; await saveInvoice(); res.neg = msgs.splice(0);
      openInvoiceModal(id('FPC-GG2026-2')); lineItems[0].price = 9; await saveInvoice(); res.paid = msgs.splice(0); openInvoiceModal(id('FPC-GG2026-3')); lineItems[0].price = 9; await saveInvoice(); res.signed = msgs.splice(0);
      window.toast = t; document.querySelectorAll('.open').forEach(e => e.classList.remove('open')); return res; });
    console.log('     ', JSON.stringify(r)); for (const k in r) assert(r[k].length && !/saved|updated/i.test(r[k].join()), k + ' was accepted');
    const list = await L.list(F('invoices')); assert.equal(list.find(i => i.id === 'i1').number, 'FPC-GG2026-1'); assert.equal(list.find(i => i.id === 'i1').total, 27.6);
  });
  await step('driver: signs a delivery, sees no money pages', async () => {
    const p = await L.open(browser); assert.equal(await L.signIn(p, 'driver@example.com'), 'app'); await p.waitForFunction(() => invoices.length > 4);
    assert.equal(await p.evaluate(() => (settings.bankAcc || '') + (settings.weatherKey || '') + (typeof expenses !== 'undefined' ? expenses.length : 0)), '0');
    await p.evaluate(() => { showPage('settings'); }); assert(!(await p.isVisible('#page-settings')), 'driver opened Settings');
    await p.evaluate(() => { showPage('packingslips'); openDeliveryModal('i1'); }); await settle(p); await p.waitForTimeout(600);
    await p.evaluate(() => { const c = document.querySelector('#delivery-modal canvas'); c.scrollIntoView(); }); const b = await p.locator('#delivery-modal canvas').first().boundingBox();
    await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(b.x + 90, b.y + 50, { steps: 5 }); await p.mouse.up();
        await p.evaluate(() => confirmDelivery()); await p.waitForTimeout(1500);
    const d = await L.get(F('invoices/i1')); assert.equal(d.deliveryStatus, 'delivered'); assert(d.receiverName && d.signatureData.length > 200); assert(Math.abs(new Date(d.deliveredAtServer) - Date.now()) < 60000); assert.equal(d.status, 'unpaid'); assert.equal(d.total, 27.6);
    const r = await p.evaluate(() => db.collection('invoices').doc('i4').update({ status: 'paid' }).then(() => 'saved', e => e.code)); assert.equal(r, 'permission-denied'); assert.deepEqual(p.problems, []); await p.context().close();
  });
  await step('add, remove and restore a person', async () => {
    await page.evaluate(async pw => { showPage('users-manage'); showPage('settings'); const S = (k, v) => { document.getElementById(k).value = v; }; S('new-user-name', 'New'); S('new-user-email', 'new@example.com'); S('new-user-password', pw); S('new-user-role', 'manager'); if (typeof applyRolePreset === 'function') applyRolePreset('manager'); await addNewUser(); }, L.PW);
    const m = (await L.list(F('members'))).find(x => x.email === 'new@example.com'); assert(m, 'not added: ' + await page.textContent('#user-add-status')); assert.equal(m.active, true);
    const p = await L.open(browser); assert.equal(await L.signIn(p, 'new@example.com'), 'app');
    await p.waitForTimeout(1200);
    await page.evaluate(u => removeUser(u), m.id); await p.waitForSelector('#gate-noaccess:not([hidden])', { timeout: 10000 });
    await page.evaluate(u => restoreUser(u), m.id); await settle(page); await p.reload(); await p.waitForFunction(() => (document.getElementById('app')||{style:{}}).style.display === 'flex'); await p.context().close();
  });
  await step('text that tries to run code is shown as text everywhere', async () => {
    let n = 0; const safe = /^(date|dueDate|status|role|deliveryStatus|farmStyle|mimeType|type|email|active|buyerId|productId|cropId|batchId|recipeId|sopId|fileData|signatureData|logoUrl|timezone|harvestUnit|unit|farmSizeUnit|frequency|priority|season|id|form|kind|result|expiry|expires|issued|starts|ends|actionDue|level|ownerType|stockFrom|rateType|.*[aA]t|.*Date|.*Id)$/;
    const spoil = v => typeof v === 'string' ? BAD : Array.isArray(v) ? v.map(spoil) : v && typeof v === 'object' && !(v instanceof Date) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, safe.test(k) && x !== '' ? x : spoil(x)])) : v;
    for (const c of ['buyers', 'products', 'invoices', 'expenses', 'rebates', 'crops', 'germBatches', 'transplantLogs', 'sprayLogs', 'nutrientLogs', 'ipmLogs', 'sprayRegister', 'sops', 'sopSignoffs', 'tasks', 'commLogs', 'visitors', 'harvest', 'members', 'documents', 'chemicals', 'stockMoves', 'storeChecks', 'chemDisposals', 'equipment', 'equipmentLogs', 'staff', 'staffPrivate', 'contractors', 'certificates', 'incidents', 'hazards', 'firstAidChecks', 'holds', 'lotMoves', 'boughtIn', 'recalls', 'complaints', 'concerns', 'waterSources', 'waterUse', 'testLimits', 'labTests', 'soilRecords', 'washRecords', 'payments'])
      for (const d of (await L.list(F(c))).slice(0, 12)) { const { id, ...x } = d; const y = spoil(x); if (c === 'members') { y.role = x.role; y.permissions = x.permissions; } await L.put(F(c + '/' + id), y); n++; }
    const s = await L.get(F('settings/company')); s.company = s.address = s.gst = s.weatherLocation = BAD; await L.put(F('settings/company'), s);
    for (const t of ['chemicals', 'equipmentLogs', 'stockMoves']) { const d = (await L.list(F(t)))[0]; await L.put(F('farmFiles/bad' + t), { area: 'chem', linkId: d.id, kind: BAD, fileName: BAD, by: BAD, mimeType: 'image/png', fileData: 'x' }); }
    for (const [c, k] of [['sprayLogs', 'sprayLogs'], ['chemicals', 'chemicals'], ['equipment', 'equipment'], ['staff', 'staff'], ['contractors', 'contractors'], ['incidents', 'incidents'], ['hazards', 'hazards'], ['harvest', 'harvest'], ['boughtIn', 'boughtIn'], ['complaints', 'complaints'], ['concerns', 'concerns'], ['labTests', 'labTests'], ['waterSources', 'waterSources'], ['soilRecords', 'soilRecords'], ['washRecords', 'washRecords'], ['expenses', 'expenses']]) for (const d of await L.list(F(c))) await L.put(F('history/bad' + c + d.id), { col: k, recId: d.id, reason: BAD, by: BAD, before: { name: BAD, notes: BAD, product: BAD, what: BAD, job: BAD, controls: BAD } });
    for (const [t, area] of [['certificates', 'people'], ['incidents', 'safety'], ['boughtIn', 'trace'], ['complaints', 'trace'], ['recalls', 'trace'], ['labTests', 'tests'], ['waterSources', 'tests'], ['soilRecords', 'tests'], ['expenses', 'expense'], ['payments', 'payment']]) for (const d of await L.list(F(t))) await L.put(F('farmFiles/bad' + d.id), { area, linkId: d.id, kind: BAD, fileName: BAD, by: BAD, mimeType: 'image/png', fileData: 'x' });
    await L.put(F('documents/bad'), { name: BAD, category: BAD, fileName: BAD, mimeType: 'application/pdf', fileData: 'data:application/pdf;base64,AAAA', date: '2026-01-01', notes: BAD });
    await page.reload(); await page.waitForFunction(() => (document.getElementById('app')||{style:{}}).style.display === 'flex' && invoices.length > 4); await page.waitForTimeout(1200);
    const check = async where => { const r = await page.evaluate(() => [window.__ran, document.querySelectorAll('img[src="x"]').length]); assert(!r[0] && !r[1], 'code ran on ' + where + ' ' + r); };
    for (const p of pages) { await page.evaluate(p => showPage(p), p); await settle(page); await check(p); }
    for (const t of ['staff', 'contractors', 'incidents', 'hazards', 'firstaid', 'concerns', 'visitors']) { await page.evaluate(t => { _ppTab = t; _ppLeft = true; showPage('people'); }, t); await settle(page); await check('people ' + t); }
    for (const t of ['trace', 'lots', 'balance', 'holds', 'complaints']) { await page.evaluate(t => { _trTab = t; showPage('trace'); if (t === 'trace') trGo('lot', trLots()[0].id, trLots()[0].code); }, t); await settle(page); await check('trace ' + t); }
    for (const t of ['tests', 'water', 'soil', 'wash', 'limits']) { await page.evaluate(t => { _waTab = t; showPage('water'); }, t); await settle(page); await check('water ' + t); }
    for (const t of ['check', 'actions', 'plans', 'sops', 'pack']) { await page.evaluate(t => { _auTab = t; _auOpen = ''; showPage('audit'); }, t); await settle(page); await check('audit ' + t); }
    await page.evaluate(() => auOpen(audits[0].id)); await settle(page); await check('audit one check');
    for (const t of ['day', 'list', 'mine', 'report', 'rates']) { await page.evaluate(t => { _tsTab = t; _ts = null; showPage('timesheets'); }, t); await settle(page); await check('timesheets ' + t); }
    await page.evaluate(() => tsGo(timeSheets[0].date)); await settle(page); await check('timesheets a full day');
    for (const t of ['in', 'bills', 'flow', 'cost']) { await page.evaluate(t => { _moTab = t; showPage('money'); }, t); await settle(page); await check('payments ' + t); }
    const opened = await page.evaluate(async () => {
      window.print = () => {}; const real = window.open, prints = []; window.open = () => { const w = { document: { write: h => prints.push(h), close() {}, open() {} }, focus() {}, print() {}, close() {}, addEventListener() {} }; return w; };
      const log = [], tryIt = async (n, f) => { try { await f(); log.push(n); } catch (e) { log.push('!' + n + ': ' + e.message); } await new Promise(r => setTimeout(r, 60)); const hit = document.querySelector('img[src="x"]'); if (hit) { let e = hit, p = []; while (e && p.length < 6) { p.push(e.id || e.className || e.tagName); e = e.parentElement; } log.push('!' + n + ' let code in at ' + p.join(' < ')); hit.remove(); } document.querySelectorAll('.modal.open,.modal-overlay.open,.open[id$=modal]').forEach(e => e.classList.remove('open')); };
      const first = a => a && a[0] && a[0].id, all = { invoices, buyers, products };
      for (const i of invoices.slice(0, 4)) for (const f of ['viewInvoice', 'openInvoiceModal', 'openPSViewModal', 'moPayView', 'moPayForm', 'moReopenForm', 'deleteInvoice', 'openAddRatesModal', 'viewInvoiceFromStatement', 'openPSViewAndSend']) if (window[f]) await tryIt(f, () => window[f](i.id));
      for (const [f, id] of [['openBuyerModal', first(buyers)], ['openProductModal', first(products)], ['openCommsCompose', first(buyers)], ['openExpenseModal', first(expenses)], ['openCropModal', first(crops)], ['openTaskModal', first(tasks)], ['openSOPModal', first(sops)], ['viewSOP', first(sops)], ['printSOPById', first(sops)], ['viewDoc', 'bad'], ['openEditUserModal', auth.currentUser.uid], ['ceProductView', first(chemicals)], ['ceProductForm', first(chemicals)], ['ceDeliveryForm', first(chemicals)], ['ceCountForm', first(chemicals)], ['ceStoreCheckView', first(storeChecks)], ['eqView', first(equipment)], ['eqForm', first(equipment)], ['eqWorkForm', first(equipment)], ['openSprayView', first(sprayLogs)], ...staff.map(x => ['ppStaffView', x.id]), ['ppStaffForm', first(staff)], ['ppFirmView', first(contractors)], ['ppFirmForm', first(contractors)], ...incidents.map(x => ['ppReportView', x.id]), ['ppReportForm', first(incidents)], ['ppFollowForm', first(incidents)], ['ppCloseForm', first(incidents)], ['ppHazardView', first(hazards)], ['ppHazardForm', first(hazards)], ['editSpray', first(sprayLogs)], ['editSpray', sprayLogs[3] && sprayLogs[3].id]]) await tryIt(f, () => window[f](id));
      await tryIt('ppPaperForm', () => ppPaperForm('staff', staff[0].id, '', certificates[0].id)); await tryIt('ppPaperForm', () => ppPaperForm('contractors', contractors[0].id));
      for (const l of trLots()) await tryIt('trLotView', () => trLotView(l.id));
      for (const [f, a] of [['trRecallView', recalls], ['trComplaintView', complaints], ['trConcernView', concerns], ['trComplaintForm', complaints], ['trComplaintClose', complaints], ['trConcernPlan', concerns], ['trConcernClose', concerns], ['trBuyForm', boughtIn], ['trRelease', holds], ['trLotsForm', invoices], ['waTestView', labTests], ['waTestForm', labTests], ['waTestClose', labTests], ['waSourceView', waterSources], ['waSourceForm', waterSources], ['waLimitForm', testLimits], ['waSoilView', soilRecords], ['waSoilForm', soilRecords], ['waWashView', washRecords], ['auActionView', auditActions], ['auActionForm', auditActions], ['auActionDone', auditActions], ['auPlanView', farmPlans], ['auPlanForm', farmPlans], ['auFigureForm', monthFigures], ['auFinish', audits], ['auListsView', audits], ['tsView', timeSheets], ['tsVoid', timeSheets], ['tsWrong', timeSheets], ['tsPeopleForm', timeSheets], ['tsJobForm', timeSheets], ['tsRateForm', timeSheets], ['moExpView', expenses], ['openExpenseModal', expenses], ['moExpOff', expenses], ['moBillPaid', moBills()], ['moCancelForm', payments], ['moReceipt', payments]]) for (const x of a.slice(0, 3)) await tryIt(f, () => window[f](x.id));
      for (const i of invoices.slice(0, 4)) await tryIt('printInvoice', () => trDocHtml(i) && (document.getElementById('tr-body').innerHTML = trDocHtml(i)));
      for (const x of labTests.filter(t => t.items && t.items.length).slice(0, 2)) await tryIt('waTestForm fail', () => { waTestForm(x.id); waField('result').value = 'fail'; waLinesSay(); _waLines.forEach((l, i) => waLineOwn(i)); waLinesDraw(); });
      for (const w of washRecords) await tryIt('waWashForm', () => waWashForm('', w.id)); for (const t of ['check', 'change', 'treat']) await tryIt('waWashForm', () => waWashForm(t)); await tryIt('waUseForm', () => waUseForm('', waterUse[0].id));
      await tryIt('moPayMany', () => moPayMany(invoices.map(i => i.id)));
      for (const f of ['trWasteForm', 'trCountForm', 'trHoldForm']) await tryIt(f, () => window[f](trLots()[0].id));
      for (const f of ['trPrint', 'trBuyForm', 'trRecallForm', 'trRemindForm', 'trComplaintForm', 'trConcernForm', 'waTestForm', 'waUseForm', 'waLinesForm', 'waCheckLinesForm', 'waSoilForm', 'openGermModal', 'openNutrientModal', 'openIPMModal', 'openNewPackingSlipModal', 'openSprayModal', 'ceStoreCheckForm', 'ceDisposalForm', 'ceHarvestHoldShow', 'ppStaffForm', 'ppReportForm', 'ppHazardForm', 'ppKitForm', 'ppKitSettings', 'openVisitorSignIn', 'openHarvestModal', 'openSprayRegModal', 'fwOpenTraining', 'openSendEmailModal', 'openSendStatementEmail', 'printStatement', 'openBulkUploadModal', 'renderBroadcastBuyerCheckboxes', 'renderBroadcastHistory', 'renderCommsBuyerList', 'renderSales', 'renderAgingReport', 'renderRebates', 'moPickForm', 'moApproveMany', 'openExpenseModal']) await tryIt(f, () => window[f]());
      viewInvoice(invoices[0].id); for (const t of ['invoice', 'ps']) await tryIt('printDoc ' + t, () => printDoc(t));
      window.open = real; const d = prints.join(''); return { log, prints: prints.length, bad: /<img src=x/.test(d) }; });
    console.log('      changed', n, 'records;', opened.log.length, 'windows opened,', opened.prints, 'prints; problems:', opened.log.filter(x => x[0] === '!').join(' | ') || 'none');
    assert(!opened.bad, 'code in a printed page'); await check('pop-ups');
    await page.evaluate(() => { document.getElementById('fw-search') && 0; const i = document.querySelector('header input, .topbar input, input[type=search]'); if (i) { i.focus(); i.value = 'img'; i.dispatchEvent(new Event('input', { bubbles: true })); } }); await settle(page); await check('search');
  });
  await step('nothing was blocked and no errors on the way', async () => assert.deepEqual([...new Set(page.problems)], []));
  await step('signing out clears saved records from this device', async () => {
    await page.evaluate(() => localStorage.setItem('farmwise_x', '1')); page.evaluate(() => doLogout()).catch(() => {}); await page.waitForSelector('#gate-signin:not([hidden])', { timeout: 15000 }); await page.waitForTimeout(500);
    const r = await page.evaluate(async () => ({ ls: Object.keys(localStorage).filter(k => /^farmwise_/.test(k)), inv: invoices.length, db: (await indexedDB.databases()).map(d => d.name).filter(n => /^firestore/.test(n)) }));
    assert.deepEqual(r.ls, []); assert.equal(r.inv, 0);
    const rows = await page.evaluate(async names => { let n = 0; for (const x of names) await new Promise(ok => { const q = indexedDB.open(x); q.onsuccess = () => { const d = q.result; const s = [...d.objectStoreNames].filter(s => /^remoteDocuments/.test(s)); if (!s.length) { d.close(); return ok(); } let k = s.length; const t = d.transaction(s); s.forEach(m => { t.objectStore(m).count().onsuccess = e => { n += e.target.result; if (!--k) { d.close(); ok(); } }; }); }; q.onerror = ok; }); return n; }, r.db); assert.equal(rows, 0);
  });
  await browser.close(); server.close(); console.log(failed ? failed + ' failed' : 'All app checks passed'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
