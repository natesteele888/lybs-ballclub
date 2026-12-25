const L = require('./lib.cjs'), S = require('./seed.cjs');
(async () => {
  const srv = await L.serve(); await S.seed(); const br = await L.browser();
  const step = (n, v) => console.log('- ' + n + ': ' + (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 260) : JSON.stringify(v)));
  const main = (pg, ms = 12000) => pg.waitForSelector('.ssMain, .ssSignIn h1:has-text("coaches")', { timeout: ms }).catch(() => {});
  const isDb = u => u.pathname.startsWith('/db/');
  try {
    await S.invite('nat@example.com', 'rookies-a');
    const p = await L.phone(br, { name: 'nat' }); await L.signInGoogle(p, 'nat@example.com', 'Nat Net'); await main(p); step('signed in', await L.text(p));
    // A. page opens but the database can't be reached
    await p.route(isDb, r => r.abort()); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); step('A. reopen, database unreachable', await L.text(p)); step('toasts', [...new Set(p.toasts.splice(0))]);
    // B. some lookups fail (flaky signal): every access/ read drops
    await p.unroute(isDb); await p.route(u => /\/db\/(access|invites|boardMembers)\//.test(u.pathname), r => r.abort()); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); step('B. reopen, the "who is this" reads drop', await L.text(p)); step('toasts', [...new Set(p.toasts.splice(0))]);
    await p.unrouteAll(); await p.route(u => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), r => r.abort());
    // C. the sign-in script never loaded
    await p.route(u => u.pathname.startsWith('/sdk/'), r => r.abort()); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); step('C. reopen, sign-in script missing', await L.text(p)); step('errs', p.errs.splice(0)); await p.unroute(u => u.pathname.startsWith('/sdk/')); await p.unrouteAll();
    // D. slow signal: 1.5s per request, count
    await p.reload({ waitUntil: 'domcontentloaded' }); await main(p); let n = 0; await p.route(isDb, async r => { n++; await new Promise(z => setTimeout(z, 1500)); await r.continue().catch(() => {}); }); const t0 = Date.now(); await p.reload({ waitUntil: 'domcontentloaded' }); await main(p, 40000); step('D. slow phone (1.5s each way) to Home', { secs: ((Date.now() - t0) / 1000).toFixed(1), reads: n });
    await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.reload({ waitUntil: 'domcontentloaded' }); await main(p);
    // E. book while the signal drops, then again
    const openDay = async () => { await p.evaluate(() => { const v = window.SimpleSchedule._view(); v.tab = 'week'; v.side = 'field'; v.monday = '2027-04-05'; v.wkMode = 'week'; return window.SimpleSchedule.reload(); }); await p.click('[data-wkday="2027-04-06"]'); await p.waitForSelector('[data-book]'); await p.click('[data-book]'); await p.waitForSelector('[data-do]'); };
    await openDay(); await p.route(isDb, r => r.abort()); await p.click('[data-do]'); await p.waitForTimeout(1500); step('E. book with no signal: toasts', p.toasts.splice(0)); step('sheet still open, button', await p.$eval('[data-do]', b => b.textContent + (b.disabled ? ' (disabled)' : '')).catch(() => 'closed')); await p.unrouteAll();
    // F. the write lands but the answer never comes back
    let cut = 0; await p.route(isDb, async r => { if (r.request().method() === 'PATCH' && !cut) { cut++; await r.fetch(); return r.abort(); } return r.continue(); }); await p.click('[data-do]'); await p.waitForTimeout(1800); step('F. booking saved, reply lost: toasts', p.toasts.splice(0)); step('slot', (await L.db('GET', 'fieldSched/slots/fitz-baseball')).v); step('log/inbox', { log: (await L.db('GET', 'fieldSched/log')).v, inbox: (await L.db('GET', 'fieldSched/inbox')).v });
    await p.unrouteAll();
    // G. tap Book it twice fast
    await p.reload({ waitUntil: 'domcontentloaded' }); await main(p); await p.evaluate(() => { const v = window.SimpleSchedule._view(); v.tab = 'week'; v.side = 'field'; v.monday = '2027-04-05'; v.wkMode = 'week'; return window.SimpleSchedule.reload(); }); await p.click('[data-wkday="2027-04-08"]'); await p.click('[data-book]'); await p.evaluate(() => { const b = document.querySelector('[data-do]'); b.click(); b.click(); }); await p.waitForTimeout(1500); step('G. double tap: toasts', p.toasts.splice(0)); step('log entries', Object.values((await L.db('GET', 'fieldSched/log/fitz-baseball')).v || {}).length);
    // H. signed out in another tab mid-booking
    const p2 = await p.context().newPage(); p2.toasts = []; await p2.goto(L.URLP + 'schedule.html'); await main(p2); await p.evaluate(() => { const v = window.SimpleSchedule._view(); v.monday = '2027-04-12'; return window.SimpleSchedule.reload(); }); await p.click('[data-wkday="2027-04-13"]'); await p.click('[data-book]'); await p2.evaluate(() => { document.querySelector('[data-tab="more"]').click(); }); await p2.click('[data-morepage="you"]'); await p2.click('[data-signout]'); await p2.waitForTimeout(800); await p.click('[data-do]'); await p.waitForTimeout(2000); step('H. signed out in another tab, then Book it: toasts', p.toasts.splice(0)); step('screen', await L.text(p));
    step('errs', p.errs);
  } finally { await br.close(); srv.close(); }
})().catch(e => { console.error('FAILED', String(e).slice(0, 700)); process.exit(1); });
