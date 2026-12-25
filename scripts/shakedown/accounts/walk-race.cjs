const L = require('./lib.cjs'), S = require('./seed.cjs');
(async () => {
  const srv = await L.serve(); await S.seed(); const br = await L.browser();
  const step = (n, v) => console.log('- ' + n + ': ' + (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 300) : JSON.stringify(v)));
  const main = pg => pg.waitForSelector('.ssMain', { timeout: 15000 });
  const F = 'fitz-softball', T = S.FIELDS[F];
  try {
    const phones = await Promise.all(T.map(async t => { await S.invite(t + '@example.com', t); const p = await L.phone(br, { name: t }); await L.signInGoogle(p, t + '@example.com', 'Coach ' + t); await main(p); p.team = t; return p; }));
    const book = (p, key, mins = 90) => p.evaluate(([f, k, t, m]) => window.FieldSchedule.api.book(f, k, t, m, '', { name: 'Coach' }), [F, key, p.team, mins]);
    const slots = async () => (await L.db('GET', `fieldSched/slots/${F}`)).v || {};
    // 1 five coaches, one slot, ten times
    let bad = 0; const rounds = ['2027-04-05', '2027-04-06', '2027-04-07', '2027-04-08', '2027-04-09'].map(d => d + '/1730');
    for (const k of rounds) { const r = await Promise.all(phones.map(p => book(p, k))); const w = r.filter(x => x === true).length; const h = (await slots())[k.split('/')[0]][k.split('/')[1]].team; if (w !== 1 || phones[r.indexOf(true)].team !== h) bad++; }
    step('1. five coaches tap one time at once, 5 rounds, wrong outcomes', bad); step('loser toasts', phones[0].toasts.concat(phones[1].toasts).slice(0, 6)); phones.forEach(p => { p.toasts.length = 0; });
    // 2 one coach with two phones past the weekly limit
    const A = phones[0]; const wk = ['2027-05-03', '2027-05-04', '2027-05-05', '2027-05-06'].map(d => d + '/1730'); await Promise.all(wk.map(k => book(A, k))); step('2. one team books 4 times in a 2-a-week week at once: got', Object.keys(await slots()).filter(d => d >= '2027-05-03' && d <= '2027-05-09').length); A.toasts.length = 0;
    // 3 board and coach at once
    await S.invite('board@example.com', 'board', 'board'); const B = await L.phone(br, { name: 'b' }); await L.signInGoogle(B, 'board@example.com', 'Bea Board'); await main(B);
    let lost = 0; for (const k of ['2027-05-10/1730', '2027-05-11/1730', '2027-05-12/1730', '2027-05-13/1730']) { const c = phones[1 + (['2027-05-10/1730', '2027-05-11/1730', '2027-05-12/1730', '2027-05-13/1730'].indexOf(k) % 4)]; const [x, y] = await Promise.all([book(c, k), B.evaluate(([f, k, t]) => window.FieldSchedule.api.book(f, k, t, 90, '', { name: 'Bea', isBoard: true, teamId: '' }), [F, k, T[0]])]); if (x === true && y === true) lost++; }
    step('3. board and a coach book the same time at once: both told "Booked" (one lost)', lost); 
    // 3b forced overlap: board read the slot as empty, coach writes, then board writes
    await B.evaluate(() => { const o = window.dbUpdate; window.dbUpdate = async function (u) { if (window.__hold) { await window.__hold; } return o.apply(this, arguments); }; window.__hold = new Promise(r => { window.__go = r; }); });
    const bp = B.evaluate(([f, k, t]) => window.FieldSchedule.api.book(f, k, t, 90, '', { name: 'Bea', isBoard: true, teamId: '' }), [F, '2027-05-17/1730', T[0]]); await B.waitForTimeout(700); const cr = await book(phones[2], '2027-05-17/1730'); await B.evaluate(() => { window.__go(); window.__hold = null; }); step('3b. slow board phone: coach result, board result, who holds it', [cr, await bp, (await slots())['2027-05-17']['1730'].team, 'coach was ' + phones[2].team]); step('board toasts', B.toasts.splice(0));
    // 4 swap accepted twice from two phones
    const X = phones[3], Y = phones[4]; await book(X, '2027-05-18/1730'); await book(Y, '2027-05-19/1730'); X.toasts.length = Y.toasts.length = 0;
    await Y.evaluate(([f, k, g, t]) => window.FieldSchedule.api.ask(f, k, t, g, 'swap?', { name: 'Y' }, 'other'), [F, '2027-05-18/1730', '2027-05-19/1730', Y.team]);
    const rid = Object.keys((await L.db('GET', `fieldSched/requests/${F}`)).v)[0]; const X2 = await X.context().newPage(); X2.toasts = []; await X2.goto(L.URLP + 'schedule.html'); await main(X2);
    await Promise.all([X, X2].map(p => p.evaluate(([f, r]) => window.FieldSchedule.api.accept(f, r, { name: 'X' }), [F, rid]))); const s4 = await slots(); step('4. swap yes tapped on two phones: result', [s4['2027-05-18']['1730'].team, s4['2027-05-19']['1730'].team, 'log swaps ' + Object.values((await L.db('GET', `fieldSched/log/${F}`)).v).filter(l => l.k === 'swap').length]); step('toasts', X.toasts.splice(0));
    // 5 asked for a time, then it moved, then yes
    await phones[1].evaluate(([f, k, t]) => window.FieldSchedule.api.ask(f, k, t, '', '', { name: 'Q' }, 'other'), [F, '2027-05-18/1730', T[1]]); // now Y holds 05-18
    await Y.evaluate(([f, k]) => window.FieldSchedule.api.release(f, k, { name: 'Y' }), [F, '2027-05-18/1730']); const rq = Object.values((await L.db('GET', `fieldSched/requests/${F}`)).v).find(r => r.from === T[1]); step('5. asked, then the holder gives the time up: request is', rq.st); step('was the asking coach told', Object.values((await L.db('GET', `fieldSched/inbox/${T[1]}`)).v || {}).map(n => n.text));
    // 6 withdrawn while the other says yes
    await book(X, '2027-05-20/1730'); await Y.evaluate(([f, k, t]) => window.FieldSchedule.api.ask(f, k, t, '', '', { name: 'Y' }, 'other'), [F, '2027-05-20/1730', Y.team]); const r6 = Object.entries((await L.db('GET', `fieldSched/requests/${F}`)).v).find(([, r]) => r.want === '2027-05-20/1730')[0]; X.toasts.length = Y.toasts.length = 0;
    await Promise.all([X.evaluate(([f, r]) => window.FieldSchedule.api.accept(f, r, { name: 'X' }), [F, r6]), Y.evaluate(([f, r]) => window.FieldSchedule.api.withdraw(f, r, { name: 'Y' }), [F, r6])]); const s6 = await slots(); step('6. yes and withdraw at once: request/holder', [(await L.db('GET', `fieldSched/requests/${F}/${r6}`)).v.st, s6['2027-05-20']['1730'].team === Y.team ? 'moved' : 'stayed']); step('toasts X,Y', [X.toasts.splice(0), Y.toasts.splice(0)]);
    // 7 stale open sheet: coach has "cancel" open, time was swapped away
    step('page errors', phones.concat(B).map(p => p.errs.length));
    // 8 live refresh
    await book(phones[1], '2027-05-21/1730'); const seen = await L.until(async () => (await phones[2].evaluate(() => { const v = window.SimpleSchedule._view(); return v; })) && true, 100); step('8. other open pages get the change', await L.until(async () => phones[2].evaluate(() => document.querySelector('.ssMain') && true), 3000));
  } finally { await br.close(); srv.close(); }
})().catch(e => { console.error('FAILED', String(e.stack).slice(0, 900)); process.exit(1); });
