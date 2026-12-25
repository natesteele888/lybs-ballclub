const L = require('./lib.cjs'), S = require('./seed.cjs');
const who = p => p.evaluate(() => { const w = window.SimpleSchedule._who(); return w && { team: w.teamId, coach: w.isCoach, board: w.isBoard, dev: w.isDev, admin: w.isAdmin }; });
(async () => {
  const srv = await L.serve(); await S.seed(); const br = await L.browser();
  const main = pg => pg.waitForSelector('.ssMain, .ssSignIn h1:has-text("coaches")', { timeout: 12000 }).catch(() => {});
  const step = (n, v) => console.log('- ' + n + ': ' + (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 300) : JSON.stringify(v)));
  try {
    const a = await L.phone(br, { name: 'admin' }); await L.signInGoogle(a, 'admin@example.com', 'Ada Admin'); await main(a); step('admin who is not board or coach opens schedule', await L.text(a));
    await a.goto(L.URLP + 'access.html'); await a.waitForSelector('#acCoach', { timeout: 12000 }); step('admin page opens', 'ok ' + a.toasts.join('|'));
    const addCoach = async (e, t) => { await a.selectOption('#acTeam', t); await a.fill('#acCoach', e); await a.click('[data-add-coach]'); await a.waitForTimeout(700); await a.waitForSelector('#acCoach'); };
    await addCoach('Cory@Example.com', 'minors-a'); await addCoach('cory@example.com', 'minors-a');
    step('invites after adding twice with other capitals', (await L.db('GET', 'invites')).v);
    const c = await L.phone(br, { name: 'cory' }); await L.signInGoogle(c, 'cory@example.com', 'Cory Coach'); await main(c); step('coach in', await who(c));
    // alerts on
    await c.evaluate(async () => { navigator.serviceWorker.register = async () => ({}); const r = await window.ScheduleAlerts.turnOn('minors-a', 'coach', { me: true }); window.__r = r; }); step('alerts on', await c.evaluate(() => window.__r)); step('schedPush', (await L.db('GET', 'schedPush')).v);
    // admin adds the same coach again (already in), then removes them
    await a.reload(); await a.waitForSelector('#acCoach'); await addCoach('cory@example.com', 'minors-a'); step('toast when adding someone already in', a.toasts.slice(-1)); step('coach list', (await L.text(a)).match(/Coaches[\s\S]*?Board members/)[0].slice(-330));
    // their page has the booking sheet open while the admin takes them off
    await c.evaluate(() => { const v = window.SimpleSchedule._view(); v.tab = 'week'; v.side = 'field'; v.monday = '2027-04-05'; v.wkMode = 'week'; return window.SimpleSchedule.reload(); }); await c.click('[data-wkday="2027-04-06"]'); await c.click('[data-book]'); await c.waitForSelector('[data-do]'); c.toasts.splice(0);
    await a.click('[data-rm-access]'); await a.waitForTimeout(400); const y = await a.$('text=/^(OK|Yes|Confirm|Remove)$/'); await a.waitForTimeout(800);
    step('access after remove', (await L.db('GET', 'access')).v); step('invites after remove', (await L.db('GET', 'invites')).v);
    // removed coach, page still open: tries to book
    await c.click('[data-do]').catch(e => step('book button', 'gone: ' + e.message.slice(0, 80))); await c.waitForTimeout(2500); step('removed coach presses Book on the open page', c.toasts.splice(0)); step('booked?', JSON.stringify((await L.db('GET', 'fieldSched/slots/mcnally')).v || {}).includes('minors-a') ? 'YES' : 'no'); step('their page now', await L.text(c)); step('button left stuck', await c.evaluate(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Saving…')));
    await c.evaluate(() => window.SimpleSchedule.reload().catch(() => {})); await c.waitForTimeout(1800); step('after refresh, open page says', await L.text(c)); step('toasts', c.toasts.splice(0));
    await c.reload(); await main(c); step('after a reload the removed coach is', await who(c)); step('screen', await L.text(c));
    step('schedPush after removal', (await L.db('GET', 'schedPush')).v);
    // board + coach + director
    await a.reload(); await a.waitForSelector('#acBoard'); await a.fill('#acBoard', 'bo@example.com'); await a.selectOption('#acBoardTeam', 'tball-b'); await a.click('[data-add-board]'); await a.waitForTimeout(1200);
    const b = await L.phone(br, { name: 'bo' }); await L.signInGoogle(b, 'bo@example.com', 'Bo Board'); await main(b); step('board + coach', await who(b)); step('hat', await b.evaluate(() => [...document.querySelectorAll('[data-hat] option')].map(o => o.textContent + (o.selected ? '*' : ''))));
    await b.evaluate(() => { window.location.hash = ''; }); step('board member on access page', await (async () => { const x = await b.context().newPage(); await x.goto(L.URLP + 'access.html'); await x.waitForTimeout(2500); return L.text(x); })());
    // director from the coach row
    await a.reload(); await a.waitForSelector('#acCoach'); await addCoach('dee@example.com', 'rookies-a'); const d = await L.phone(br, { name: 'dee' }); await L.signInGoogle(d, 'dee@example.com', 'Dee Dev'); await main(d);
    await a.reload(); await a.waitForSelector('#acCoach'); const du = (await L.db('GET', 'people')).v; const dk = Object.keys(du).find(k => du[k].email === 'dee@example.com'); await a.click(`[data-add-dev="${dk}"]`); await a.waitForTimeout(1200);
    await d.reload(); await main(d); step('director', await who(d));
    await d.evaluate(() => { document.querySelector('[data-tab="more"]').click(); }); await d.click('[data-morepage="focus"]'); await d.waitForSelector('#ssFcTitle', { timeout: 8000 }); await d.fill('#ssFcTitle', 'Ground balls'); await d.click('[data-focuspost]'); await d.waitForTimeout(1500); step('director posts focus', d.toasts.splice(0));
    await b.reload(); await main(b); await b.waitForTimeout(1500); step('focus on coach home', /Ground balls/.test(await L.text(b)) ? 'shown' : 'NOT shown'); step('reads saved', (await L.db('GET', 'coachingFocusReads')).v);
    await b.selectOption('[data-hat]', '_board'); await b.waitForTimeout(800); b.toasts.length = 0; await b.evaluate(() => { document.querySelector('[data-tab="more"]').click(); }); await b.click('[data-morepage="focus"]'); await b.waitForTimeout(2500); step('board sees who opened it', (await L.text(b)).match(/Posted[\s\S]*/)?.[0] || 'no list'); step('toasts', b.toasts.splice(0));
    await d.waitForTimeout(300); step('director sees who opened it', (await L.text(d)).match(/Posted[\s\S]*/)?.[0] || 'no list'); step('director toasts', d.toasts.splice(0));
    // admin removes board member
    await a.reload(); await a.waitForSelector('#acBoard'); await a.click('[data-rm-board]'); await a.waitForTimeout(1200); step('board members left', (await L.db('GET', 'boardMembers')).v); await b.reload(); await main(b); step('Bo after losing the board', await who(b));
    step('page errors', [a, b, c, d].map(p => p.errs));
  } finally { await br.close(); srv.close(); }
})().catch(e => { console.error('FAILED', String(e).slice(0, 700)); process.exit(1); });
