const L = require('./lib.cjs'), S = require('./seed.cjs');
(async () => {
  const srv = await L.serve(); await S.seed(); const br = await L.browser();
  const step = (n, v) => console.log('- ' + n + ': ' + (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 260) : JSON.stringify(v)));
  const main = pg => pg.waitForSelector('.ssMain', { timeout: 12000 });
  try {
    await S.invite('tab@example.com', 'rookies-a'); await S.invite('oth@example.com', 'rookies-b');
    const p = await L.phone(br, { name: 'tab' }); p.setDefaultTimeout(8000); await L.signInGoogle(p, 'tab@example.com', 'Tab'); await main(p);
    const day = async (d, mon) => { await p.evaluate(m => { const v = window.SimpleSchedule._view(); v.tab = 'week'; v.side = 'field'; v.monday = m; v.wkMode = 'week'; return window.SimpleSchedule.reload(); }, mon); await p.click(`[data-wkday="${d}"]`); };
    await day('2027-04-13', '2027-04-12'); await p.click('[data-book]'); await p.click('[data-do]'); await p.waitForTimeout(900); step('booked', p.toasts.splice(0));
    // stale "cancel": the time moves to another team while the sheet is open
    await p.click('[data-ev], .ssWkChip'); await p.click('[data-ev-change]'); await L.db('PATCH', 'fieldSched/slots/fitz-baseball/2027-04-13/1730', { team: 'rookies-b' }); await p.click('.ssBtnDanger[data-do]'); await p.waitForTimeout(900); step('cancel a time that moved: toasts', p.toasts.splice(0)); step('slot', (await L.db('GET', 'fieldSched/slots/fitz-baseball/2027-04-13/1730')).v.team);
    // signed out elsewhere, mid-booking
    await day('2027-04-14', '2027-04-12'); await p.click('[data-book]'); const p2 = await p.context().newPage(); p2.setDefaultTimeout(8000); await p2.goto(L.URLP + 'schedule.html'); await main(p2); await p2.click('.ssTabsBottom [data-tab="more"]'); await p2.click('[data-morepage="you"]'); await p2.click('[data-signout]'); await p.waitForTimeout(1500); step('signed out in another tab: this one says', await L.text(p)); step('toasts', p.toasts.splice(0)); step('errs', p.errs);
    // the paste-a-link way in (iPhone home screen)
    const ip = await L.phone(br, { name: 'ip', ctx: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' } }); ip.setDefaultTimeout(8000); await ip.addInitScript("Object.defineProperty(navigator,'standalone',{get:()=>true})");
    await ip.goto(L.URLP + 'schedule.html'); await ip.click('[data-go-account]'); await ip.fill('#ssEmail', 'oth@example.com'); await ip.click('[data-email-link]'); await ip.waitForSelector('#ssPaste'); await ip.fill('#ssPaste', 'hello'); await ip.click('[data-paste-go]'); step('pasted junk', await ip.textContent('.ssErr'));
    const link = (await L.oob('oth@example.com')).pop().oobLink; await ip.fill('#ssPaste', 'https://www.google.com/url?q=' + encodeURIComponent(link) + '&sa=D'); await ip.click('[data-paste-go]'); await ip.waitForSelector('.ssMain, #ssName'); if (await ip.$('#ssName')) { await ip.fill('#ssName', 'Oth Name'); await ip.click('[data-name-go]'); } await main(ip); step('pasted the link (wrapped by the mail app)', await L.text(ip)); step('errs', ip.errs);
    await ip.click('.ssTabsBottom [data-tab="more"]'); await ip.click('[data-morepage="alerts"]').catch(() => {}); step('alerts card there', await L.text(ip));
  } finally { await br.close(); srv.close(); }
})().catch(e => { console.error('FAILED', String(e).slice(0, 500)); process.exit(1); });
