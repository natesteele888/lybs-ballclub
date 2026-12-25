const L = require('./lib.cjs'), S = require('./seed.cjs');
(async () => {
  const srv = await L.serve(); await S.seed(); const br = await L.browser();
  const say = async (n, pg) => { console.log(`\n## ${n}\n   screen: ${(await L.text(pg)).replace(/\s+/g, ' ').slice(0, 260)}\n   toasts: ${JSON.stringify(pg.toasts)} errs: ${JSON.stringify(pg.errs)}`); pg.toasts.length = 0; };
  const main = pg => pg.waitForSelector('.ssMain, .ssSignIn h1:has-text("coaches")', { timeout: 15000 }).catch(() => {});
  const askLink = async (pg, email) => { await pg.goto(L.URLP + 'schedule.html'); await pg.click('[data-go-account]'); await pg.fill('#ssEmail', email); await pg.click('[data-email-link]'); await pg.waitForSelector('text=Check your email'); return (await L.until(async () => { const l = await L.oob(email); return l.length && l[l.length - 1]; })).oobLink; };
  try {
    // 1 google, invited
    await S.invite('pat.coach@example.com', '10u-sb-red');
    let p = await L.phone(br, { name: 'pat' }); await L.signInGoogle(p, 'pat.coach@example.com', 'Pat Coach'); await main(p); await say('invited coach, Google', p);
    // 2 email link same phone
    await S.invite('Lee.Mail@Example.com', 'tball-a');
    let q = await L.phone(br, { name: 'lee' }); let link = await askLink(q, 'lee.mail@example.com'); console.log('link host/path', link.slice(0, 120));
    await q.goto(link); await main(q); await say('invited T-ball coach, email link, same phone', q);
    console.log('   who', JSON.stringify(await q.evaluate(() => window.SimpleSchedule._who())).slice(0, 300));
    // 3 link used a second time
    let q2 = await L.phone(br, { name: 'x' }); await q2.goto(link); await q2.waitForTimeout(800); await say('same link opened again on another device', q2);
    await q2.fill('#ssEmail', 'lee.mail@example.com'); await q2.click('[data-finish]'); await q2.waitForTimeout(1200); await say('...typed the right email, link already used', q2);
    // 4 opened in another browser, wrong email typed
    await S.invite('sam@example.com', 'minors-a');
    let r = await L.phone(br, { name: 'sam' }); link = await askLink(r, 'sam@example.com');
    let r2 = await L.phone(br, { name: 'sam-mailapp' }); await r2.goto(link); await r2.waitForSelector('#ssEmail'); await r2.fill('#ssEmail', 'smith@example.com'); await r2.click('[data-finish]'); await r2.waitForTimeout(1500); await say('mail app browser, typed another email', r2);
    let r3 = await L.phone(br, { name: 'sam-mailapp2' }); await r3.goto(link); await r3.waitForSelector('#ssEmail'); await r3.fill('#ssEmail', ''); await r3.click('[data-finish]'); await r3.waitForTimeout(600); await say('typed nothing', r3);
    let r4 = await L.phone(br, { name: 'sam-mailapp3' }); await r4.goto(link); await r4.waitForSelector('#ssEmail'); await r4.fill('#ssEmail', 'sam@example.com'); await r4.click('[data-finish]'); await main(r4); await say('other browser, right email', r4);
    await r.reload(); await r.waitForTimeout(600); await say('the first phone after signing in elsewhere', r);
    // 5 not invited / wrong email
    let u = await L.phone(br, { name: 'u' }); await L.signInGoogle(u, 'wrong@example.com', 'Pat Coach'); await main(u); await say('wrong Google account', u);
    // then invited, tries again by reload
    await S.invite('wrong@example.com', 'minors-b'); await u.reload(); await main(u); await say('...added, then reloads', u);
    // 6 invited twice, two teams
    await S.invite('two@example.com', 'minors-c'); await S.invite('two@example.com', 'minors-c'); await S.invite('two@example.com', 'rookies-a');
    let w = await L.phone(br, { name: 'two' }); await L.signInGoogle(w, 'two@example.com', 'Two Teams'); await main(w); await say('invited twice, two teams', w);
    console.log('   leftover invites', JSON.stringify((await L.db('GET', 'invites')).v), JSON.stringify((await L.db('GET', 'access')).v));
    // 7 coach code session, then email link
    let g = await L.phone(br, { name: 'g' }); await g.goto(L.URLP + 'schedule.html'); await g.evaluate(() => { localStorage.setItem('lybsScheduleWho', JSON.stringify({ kind: 'coach', teamId: 'select' })); localStorage.setItem('lybsGateSession', JSON.stringify({ refreshToken: 'x', teamId: 'select', role: 'coach' })); localStorage.setItem('lybsEmailForSignIn', 'gate@example.com'); });
    await S.invite('gate@example.com', 'minors-d'); await g.evaluate(async () => { await window.googleAuth.sendEmailLink('gate@example.com', location.origin + location.pathname); });
    const gl = (await L.oob('gate@example.com')).pop().oobLink; await g.goto(gl); await g.waitForTimeout(2500); await say('had a coach code, then taps an email link', g);
    // plus sign, apostrophe
    for (const e of ["o'brien+ball@example.com", 'under_score-dash@sub.example.co.uk']) { await S.invite(e, 'rookies-b'); const z = await L.phone(br, { name: 'z' }); await L.signInGoogle(z, e, 'Odd Email'); await main(z); await say('odd email ' + e, z); }
    console.log('people', JSON.stringify((await L.db('GET', 'people')).v));
  } finally { await br.close(); srv.close(); }
})().catch(e => { console.error('FAILED', e); process.exit(1); });
