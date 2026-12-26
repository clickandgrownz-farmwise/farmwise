// Chemicals, stock, equipment, spray approval and the harvest stop, used in a browser the way a person would.
const assert = require('assert'), path = require('path'), fs = require('fs'); const L = require('./lib');
let failed = 0; const SHOTS = process.env.FW_SHOTS; // set to a folder to keep pictures of the pages
async function step(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 8).join('\n     ')); if (process.env.FW_STOP) process.exit(1); } }
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
(async () => {
  const server = await L.serve(), browser = await L.chromium.launch(); await L.wipe();
  const farm = 'farmT', F = p => 'farms/' + farm + '/' + p, person = async (email, role, permissions) => { const u = await L.login(email); await L.put('users/' + u, { farmId: farm }); await L.put(F('members/' + u), { email, name: email.split('@')[0], role, permissions, active: true }); return u; };
  const boss = await person('jane@example.com', 'admin', []); await person('sam@example.com', 'custom', ['ops_spray', 'harvest_view', 'chem_view', 'chem_add']); await person('pat@example.com', 'custom', ['harvest_view']);
  await L.put('farms/' + farm, { name: 'Fresh Produce Co', createdBy: boss }); await L.put(F('settings/company'), { company: 'Fresh Produce Co', farmStyle: 'mixed', areas: [{ name: 'North block', size: 1 }, { name: 'South block', size: 1 }], addressCountry: 'NZ' });
  await L.put(F('products/p1'), { name: 'Butterhead lettuce', isCrop: true, unit: 'head', upc: 12 });
  await L.put(F('transplantLogs/t1'), { batchNumber: 'GERM-1', cropName: 'Butterhead lettuce', bays: ['North block'], dateTransplanted: day(-30) });
  const ready = p => p.waitForFunction(() => document.getElementById('app').style.display === 'flex' && products.length === 1 && document.getElementById('dash-attention').textContent);
  const page = await L.open(browser); assert.equal(await L.signIn(page, 'jane@example.com'), 'app'); await ready(page);
  const go = (p, n) => p.evaluate(n => showPage(n), n), rows = c => L.list(F(c)), set = (p, k, v) => p.fill('#cef-' + k, String(v));
  const save = async p => { await p.click('#ce-form-save'); await p.waitForFunction(() => !document.getElementById('ce-form-save').disabled && !document.getElementById('ce-form-modal').classList.contains('open') || !document.getElementById('ce-form-error').hidden); const e = await p.evaluate(() => document.getElementById('ce-form-modal').classList.contains('open') ? document.getElementById('ce-form-error').textContent : ''); return e; };
  const said = p => p.evaluate(() => document.getElementById('toast').textContent), shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const saveSpray = async p => { await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.click('#spray-save-btn'); await p.waitForFunction(() => document.getElementById('toast').textContent && !document.getElementById('spray-save-btn').disabled); return said(p); };
  const stock = () => page.evaluate(async () => { await loadOpsData(); return ceStock(chemicals[0].id).total; });

  await step('add a product with a photo of its label', async () => {
    await go(page, 'chemicals'); await page.click('#ce-actions >> text=+ Add product'); assert.match(await page.textContent('#ce-form-body'), /HSNO or ACVM/);
    await set(page, 'name', 'Example copper'); assert.match(await save(page), /Days before harvest/); await set(page, 'phi', 7); await set(page, 'reentryHours', 24); await set(page, 'active', 'copper 350 g/L'); await set(page, 'crops', 'Lettuce'); await set(page, 'minStock', 1);
    await page.setInputFiles('#cef-label', path.join(__dirname, '..', 'icon-192.png')); assert.equal(await save(page), '');
    const c = (await rows('chemicals'))[0]; assert.equal(c.phi, 7); assert.equal(c.minStock, 1000); const f = (await rows('farmFiles'))[0]; assert.equal(f.linkId, c.id); assert.equal(f.mimeType, 'image/png');
    await page.click('#ce-actions >> text=+ Add product'); await set(page, 'name', 'example COPPER'); await set(page, 'phi', 0); await set(page, 'reentryHours', 0); assert.match(await save(page), /already on the list/); await page.click('#ce-form-modal .btn-ghost');
  });
  await step('a big phone photo is made smaller instead of refused', async () => {
    const r = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2200; const g = c.getContext('2d'), d = g.createImageData(3000, 2200); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; g.putImageData(d, 0, 0); const b = await new Promise(k => c.toBlob(k, 'image/jpeg', 0.9)); const f = await fwReadFile(b); return [b.size, f.data.length, f.kind]; });
    assert(r[0] > 750000 && r[1] < 1040000 && r[2] === 'image/jpeg', r.join());
  });
  await step('deliveries add to the total; the batch that expires first is suggested', async () => {
    for (const [n, x] of [[2, day(300)], [1, day(20)]]) { await page.click('#ce-actions >> text=Record delivery'); await set(page, 'amount', n); await page.selectOption('#cef-unit', 'L'); await set(page, 'batch', 'B' + n); await set(page, 'expiry', x); await set(page, 'supplier', 'Example Supplies'); assert.equal(await save(page), ''); }
    assert.equal(await stock(), 3000); assert.equal(await page.evaluate(() => ceBestBatch(chemicals[0].id)), 'B1'); assert.match(await page.textContent('#ce-tbody'), /3 L/); await shot(page, 'chemicals');
  });
  await step('a recipe links to the product and cannot allow an earlier harvest than its label', async () => {
    await page.evaluate(() => { showPage('spray'); openSprayRegModal(); spEdit.name = 'Mildew mix'; spEdit.phi = 3; const i = spEdit.rateSets[0].ingredients[0]; i.name = 'Example copper'; i.rate = 2.5; spEditRender(); }); assert.match(await page.textContent('#sp-pl-0'), /Linked to stock/);
    await page.evaluate(() => saveSprayReg()); assert.match(await said(page), /needs 7 days/); assert.equal((await rows('sprayRegister')).length, 0);
    await page.evaluate(() => { spEdit.phi = 7; return saveSprayReg(); }); const r = (await rows('sprayRegister'))[0]; assert.equal(r.rateSets[0].ingredients[0].chemicalId, (await rows('chemicals'))[0].id);
  });
  await step('add a sprayer', async () => { await go(page, 'equipment'); await page.click('#eq-actions >> text=+ Add equipment'); await set(page, 'name', 'Knapsack 1'); await set(page, 'calibrateDays', 180); await set(page, 'startDate', day(-200)); assert.equal(await save(page), ''); assert.match(await page.textContent('#eq-tbody'), /Calibration overdue/); });
  let sid;
  await step('a sprayer records a spray and the stock goes down', async () => {
    const p = await L.open(browser); await L.signIn(p, 'sam@example.com'); await ready(p); await go(p, 'spray'); await p.evaluate(() => spTab('log')); await p.click('#sp-panel-log >> text=+ Log spray');
    await p.selectOption('#spray-product-select', { label: 'Mildew mix' }); await p.fill('#spray-volume', '100'); assert.equal(await p.inputValue('#spray-mixed'), '100'); assert.match(await p.textContent('#spray-used'), /750 mL after/);
    await p.fill('#spray-time', '07:00'); await p.fill('#spray-finish', '08:30'); await p.check('#spray-area-list input[value="North block"]'); await p.fill('#spray-crop', 'Tomato'); await p.dispatchEvent('#spray-crop', 'change'); await p.selectOption('#spray-equipment', { label: 'Knapsack 1' });
    assert.match(await p.textContent('#spray-warn'), /not listed for Tomato/); assert.match(await p.textContent('#spray-warn'), /overdue for calibration/); await p.fill('#spray-crop', 'Butterhead lettuce'); await p.dispatchEvent('#spray-crop', 'change'); assert.doesNotMatch(await p.textContent('#spray-warn'), /Tomato/);
    await p.fill('#spray-phi', '2'); assert.match(await saveSpray(p), /needs 7 days/); await p.fill('#spray-phi', '7'); await p.fill('#spray-operator', 'Sam Lee'); await p.fill('#spray-cert', 'C-1'); await p.fill('#spray-weather', 'Dry'); await p.selectOption('#spray-winddir', 'SW'); await p.fill('#spray-target', 'Mildew');
    await p.evaluate(() => document.querySelector('.ce-used').scrollIntoView()); await shot(p, 'spray-form'); assert.match(await saveSpray(p), /saved/);
    const s = (await rows('sprayLogs'))[0]; sid = s.id; assert.equal(s.safeHarvestDate, day(7)); assert.equal(s.reentryUntil, day(1) + 'T08:30'); assert.equal(s.used[0].active, 'copper 350 g/L'); assert.equal(s.used[0].batch, 'B1'); assert.equal(await stock(), 2750);
    assert(!(await p.isVisible('#ce-view-foot >> text=Approve and lock'))); assert.deepEqual(p.problems, []); await p.context().close();
  });
  await step('editing before approval moves the stock by the difference and keeps the old version', async () => {
    await go(page, 'spray'); await page.evaluate(i => { spTab('log'); editSpray(i); }, sid); await page.fill('#spray-used input', '300'); assert.match(await saveSpray(page), /saved/); assert.equal(await stock(), 2700);
    const h = (await rows('history')).filter(x => x.recId === sid); assert.equal(h.length, 1); assert.equal(h[0].before.used[0].qty, 250);
  });
  await step('approve locks the record; a correction needs a reason and shows in the history', async () => {
    await page.evaluate(i => openSprayView(i), sid); assert.match(await page.textContent('#ce-view-body'), /usually asks for is filled in/); await page.click('#ce-view-foot >> text=Approve and lock'); await page.waitForSelector('text=This record is locked'); const s = (await rows('sprayLogs'))[0]; assert(Math.abs(s.approvedAtServer - Date.now()) < 60000); assert.equal(s.approvedBy, 'jane'); assert.equal(s.approvedByUid, boss);
    assert.equal(await page.evaluate(i => db.collection('sprayLogs').doc(i).update({ phi: 0 }).then(() => 'saved', e => e.code), sid), 'permission-denied'); await page.evaluate(i => deleteSpray(i), sid); assert.equal((await rows('sprayLogs')).length, 1);
    await page.click('#ce-view-foot >> text=Correct this record'); await page.fill('#spray-notes', 'Light drift on the fence line'); assert.match(await saveSpray(page), /Say why/); await page.fill('#spray-reason', 'Note was left out'); assert.match(await saveSpray(page), /Correction saved/);
    await page.evaluate(i => openSprayView(i), sid); await page.waitForSelector('.ce-hist'); assert.match(await page.textContent('#ce-hist'), /Note was left out/); assert.match(await page.textContent('#ce-hist'), /empty changed to Light drift/); assert.equal(await stock(), 2700); await shot(page, 'spray-record'); await page.click('#ce-view-foot .btn-ghost');
  });
  const harvest = async (p, block, extra) => { await go(p, 'harvestlog'); await p.evaluate(() => openHarvestModal()); await p.selectOption('#harvest-crop', 'Butterhead lettuce'); if (block) await p.selectOption('#harvest-block', block); await p.fill('#harvest-qty', '10'); if (extra) await extra(); await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.evaluate(() => saveHarvestEntry()); return said(p); };
  await step('harvest is stopped in the sprayed block, by batch too, and allowed in the other block', async () => {
    const p = await L.open(browser); await L.signIn(p, 'pat@example.com'); await ready(p); assert.match(await harvest(p, 'North block'), /cannot be harvested before/); assert(await p.isVisible('#harvest-hold')); assert(!(await p.isVisible('#harvest-hold-reason'))); await shot(p, 'harvest-stop');
    assert.match(await harvest(p, ''), /Choose where/); await p.waitForSelector('#harvest-batch option[value="GERM-1"]', { state: 'attached' }); assert.match(await harvest(p, '', async () => { await p.waitForSelector('#harvest-batch option[value="GERM-1"]', { state: 'attached' }); await p.selectOption('#harvest-batch', 'GERM-1'); }), /cannot be harvested before/);
    assert.equal((await rows('harvest')).length, 0); assert.match(await harvest(p, 'South block'), /saved/i); assert.equal((await rows('harvest')).length, 1); assert.deepEqual(p.problems, []); await p.context().close();
  });
  await step('an admin can allow it with a reason, which is kept', async () => {
    assert.match(await harvest(page, 'North block'), /cannot be harvested/); await page.fill('#harvest-hold-reason', 'Residue test came back clear'); await page.evaluate(() => saveHarvestEntry()); const h = (await rows('harvest')).find(x => x.phiOverride); assert.equal(h.phiOverride.reason, 'Residue test came back clear'); assert.equal(h.phiOverride.byUid, boss); assert.equal(h.phiOverride.safeFrom, day(7));
  });
  await step('stock count, disposal, store check and a fault', async () => {
    await go(page, 'chemicals'); await page.evaluate(() => ceTab('stock')); await page.click('#ce-actions >> text=Count stock'); await page.selectOption('#cef-batch', 'B1'); await set(page, 'amount', 0.5); assert.match(await save(page), /Reason/); await set(page, 'reason', 'Monthly count'); assert.equal(await save(page), ''); assert.equal(await stock(), 2500);
    await page.evaluate(() => ceTab('disposal')); await page.click('#ce-actions >> text=Record disposal'); await page.selectOption('#cef-kind', 'product'); await page.selectOption('#cef-batch', 'B1'); await set(page, 'qty', 9); assert.match(await save(page), /only 500 mL/); await page.selectOption('#cef-unit', 'mL'); await set(page, 'qty', 100); assert.equal(await save(page), ''); assert.equal(await stock(), 2400);
    await page.evaluate(() => ceTab('checks')); await page.click('#ce-actions >> text=Check the store'); assert.match(await save(page), /no answer/); for (const r of await page.$$('#ce-form-body input[value=ok]')) await r.check(); await page.check('input[name="cek-5"][value=bad]'); assert.match(await save(page), /Say what is wrong/); await page.fill('#cek-n5', 'Half empty'); await shot(page, 'store-check'); assert.equal(await save(page), '');
    assert.match(await page.textContent('#ce-tbody'), /1 to fix/); await page.evaluate(() => ceFixedForm(storeChecks[0].id)); await set(page, 'note', 'Refilled'); assert.equal(await save(page), ''); assert.match(await page.textContent('#ce-tbody'), /Refilled/);
    await go(page, 'equipment'); await page.evaluate(() => eqWorkForm(equipment[0].id)); await page.selectOption('#cef-type', 'fault'); await set(page, 'details', 'Hose leaks'); assert.equal(await save(page), ''); assert.match(await page.textContent('#eq-tbody'), /Out of use/);
  });
  await step('Home shows what is due', async () => { await go(page, 'dashboard'); const t = await page.textContent('#dash-attention'); assert.match(t, /expires within 30 days/); assert.match(t, /not fit to use/); assert.match(t, /Keep out of North block/); assert.match(t, /Do not harvest North block/); });
  await step('a spray saved without signal is sent later, with its stock', async () => {
    const before = await stock(); await go(page, 'spray'); await page.context().setOffline(true); await page.evaluate(() => { spTab('log'); openSprayModal(); }); await page.selectOption('#spray-product-select', { label: 'Mildew mix' }); await page.fill('#spray-volume', '10'); assert.match(await saveSpray(page), /on this device/);
    await page.evaluate(() => approveSpray(sprayLogs[0].id)); assert.match(await said(page), /offline/i); await page.context().setOffline(false);
    for (let i = 0; i < 40 && (await rows('sprayLogs')).length < 2; i++) await page.waitForTimeout(500); assert.equal((await rows('sprayLogs')).length, 2); await page.waitForTimeout(500); assert.equal(await stock(), before - 25);
  });
  await step('demo data loads and is removed completely, leaving real records', async () => {
    const n = async () => { const o = {}; for (const c of ['chemicals', 'stockMoves', 'storeChecks', 'chemDisposals', 'equipment', 'equipmentLogs', 'sprayLogs', 'history']) o[c] = (await rows(c)).length; return o; }; const a = await n();
    await page.evaluate(() => fwLoadDemoData()); assert.match(await said(page), /added/); const b = await n(); for (const k in b) if (k !== 'history') assert(b[k] > a[k], k); await page.waitForTimeout(400); await go(page, 'dashboard'); await shot(page, 'home');
    for (const t of ['products', 'stock', 'checks', 'disposal']) { await page.evaluate(t => { _ceTab = t; showPage('chemicals'); }, t); await shot(page, 'demo-' + t); } await go(page, 'equipment'); await shot(page, 'demo-equipment'); await page.evaluate(() => { window._spPendingTab = 'log'; showPage('spray'); }); await shot(page, 'demo-spraylog');
    assert.deepEqual(await page.evaluate(() => chemicals.filter(c => c.demo && ceStock(c.id).total < 0).map(c => c.name)), []);
    const d = (await rows('sprayLogs')).find(x => x.demo && !x.approvedAtServer); await page.evaluate(i => editSpray(i), d.id); await page.fill('#spray-notes', 'changed'); assert.match(await saveSpray(page), /saved/);
    await page.evaluate(() => fwRemoveDemoData()); assert.match(await said(page), /Removed/); assert.deepEqual(await n(), a);
  });
  await step('phone size: no page is wider than the screen', async () => { const p = await L.open(browser, { viewport: { width: 390, height: 800 } }); await L.signIn(p, 'jane@example.com'); await ready(p); for (const n of ['chemicals', 'equipment', 'spray']) { await go(p, n); await p.waitForTimeout(150); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), n); } await p.evaluate(() => { showPage('spray'); openSprayModal(); ceUsedAdd(chemicals[0].id); }); await p.waitForTimeout(200); assert(await p.evaluate(() => { const m = document.querySelector('#spray-modal .modal'); return m.scrollWidth <= m.clientWidth + 1; }), 'spray form'); await p.evaluate(() => document.querySelector('.ce-used').scrollIntoView()); await shot(p, 'phone-spray'); await p.context().close(); });
  await step('no errors or blocked files on the way', async () => assert.deepEqual([...new Set(page.problems)], []));
  await browser.close(); server.close(); console.log(failed ? failed + ' failed' : 'All chemicals and equipment checks passed'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
