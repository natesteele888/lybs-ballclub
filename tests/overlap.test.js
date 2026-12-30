// Run: node tests/overlap.test.js
// Two bookings on one field can't overlap, whatever time each one starts:
// two practice times (5:00 to 6:30, 6:30 to 8:00) listed beside one game
// time (5:30 to 7:45). The real js/field-schedule.js and js/backend.js
// against a pretend database. Made-up teams only.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8');
const F = 'mcnally', D = '2027-05-05', D2 = '2027-05-07', at = (d, t) => `fieldSched/slots/${F}/${d}/${t}`, copy = v => JSON.parse(JSON.stringify(v));
const P1 = { start: '1700', end: '1830', kind: 'practice' }, P2 = { start: '1830', end: '2000', kind: 'practice' }, G = { start: '1730', end: '1945', kind: 'game' };
const week = [P1, G, P2];
const settings = { seasonStart: '2027-04-01', seasonEnd: '2027-06-18', gameStart: '2027-04-26', gameEnd: '2027-06-18', homeGames: 8, gameEarliest: '1730', practiceMin: 60, practiceMax: 90,
  practiceDoneEarly: '2000', practiceDoneLate: '2000', lateFrom: '2027-05-17', minPractices: 2, practicesPerWeek: 2, blackouts: [], blocks: { 0: [], 1: week, 2: week, 3: week, 4: week, 5: week, 6: [] } };
const league = slots => ({ fieldSched: { fields: { [F]: { name: 'McNally Park', live: true } }, settings: { [F]: copy(settings) }, teams: { [F]: { reds: { name: 'Reds' }, blues: { name: 'Blues' }, greens: { name: 'Greens' } } }, slots: { [F]: slots || {} } } });
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

function phone(db, o) {
  o = o || {}; let c = 0;
  const get = p => p.split('/').reduce((x, k) => (x == null ? undefined : x[k]), db);
  const set = (p, v) => { const ks = p.split('/'), last = ks.pop(), x = ks.reduce((y, k) => (y[k] = y[k] || {}), db); if (v === null) delete x[last]; else x[last] = copy(v); };
  const toasts = [], isRev = k => /^fieldSched\/rev\//.test(k);
  const ctx = vm.createContext({ console, Promise, JSON, Math, Object, Array, String, Number, Set, Map, RegExp, Error, TypeError, Date, URLSearchParams, encodeURIComponent, setTimeout,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, r) => {
      r = r || {}; const p = url.replace(/^https:\/\/x\.test\//, '').replace(/\.json.*$/, ''), m = r.method || 'GET', body = r.body && JSON.parse(r.body);
      const reply = (s, v) => ({ ok: s < 300, status: s, json: async () => (v === undefined ? null : copy(v)) });
      if (o.before) await o.before(m, p, set, body);
      if (o.oldRules && (isRev(p) || (m === 'PATCH' && Object.keys(body).some(isRev)))) return reply(401);
      if (m === 'GET') return reply(200, get(p));
      if (m === 'PUT') { if ((r.headers || {})['if-match'] === 'null_etag' && get(p) != null) return reply(412); set(p, body); return reply(200, body); }
      if (!o.script && Object.keys(body).some(k => isRev(k) && body[k] !== (get(k) || 0) + 1)) return reply(401);
      Object.keys(body).forEach(k => set(k, body[k]));
      return reply(200, body);
    } });
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.FIREBASE_DB_URL = 'https://x.test'; ctx.firebaseAuthed = async u => u + '?auth=t'; ctx.showToast = t => toasts.push(t);
  ctx.uid = p => (p || '') + (++c) + (o.name || ''); ctx.todayIso = () => '2027-04-02'; ctx.escapeHtml = s => String(s);
  vm.runInContext(read('backend.js'), ctx); vm.runInContext(read('field-schedule.js'), ctx);
  if (o.script) ctx.dbWritesAnywhere = true;
  return { A: ctx.FieldSchedule.api, T: ctx.FieldSchedule._test, toasts, get, set };
}
const coach = team => ({ name: 'C', teamId: team }), board = { isBoard: true, name: 'B' };
const prac = (team, mins) => ({ team, kind: 'practice', mins: mins || 90, at: 1 }), game = (team, oppTeam) => ({ team, oppTeam, kind: 'game', at: 1 });

(async () => {
  await ok('a game takes both practice times that night, for coaches and the board', async () => {
    for (const [who, t] of [[coach('greens'), '1700'], [coach('greens'), '1830'], [board, '1700'], [board, '1830']]) {
      const c = phone(league({ [D]: { 1730: game('reds', 'blues') } }));
      assert.strictEqual(await c.A.book(F, `${D}/${t}`, 'greens', 90, '', who), false);
      assert(!c.get(at(D, t))); assert.match(c.toasts.join('|'), /Reds has the field 5:30 PM.7:45 PM that day/);
    }
  });
  await ok('a practice in either time keeps a game out, for coaches and the board', async () => {
    for (const t of ['1700', '1830']) for (const who of [coach('reds'), board]) {
      const c = phone(league({ [D]: { [t]: prac('greens') } }));
      assert.strictEqual(await c.A.bookGame(F, `${D}/1730`, 'reds', 'blues', '', who), false);
      assert(!c.get(at(D, '1730'))); assert(!c.get(`fieldSched/nights/${D}`)); assert.match(c.toasts.join('|'), /Greens has the field/);
    }
  });
  await ok('two practices back to back both fit, and other nights stay open', async () => {
    const c = phone(league({ [D2]: { 1730: game('reds', 'blues') } }));
    assert.strictEqual(await c.A.book(F, `${D}/1700`, 'reds', 90, '', coach('reds')), true);
    assert.strictEqual(await c.A.book(F, `${D}/1830`, 'blues', 90, '', coach('blues')), true);
    assert.strictEqual(c.get(`fieldSched/rev/${F}/${D}`), 2);
  });
  await ok('a game can’t move onto a practice, and can move to a free night', async () => {
    const db = league({ [D]: { 1700: prac('greens') }, [D2]: { 1730: game('reds', 'blues') } });
    for (const who of [coach('reds'), board]) { const c = phone(db); assert.strictEqual(await c.A.moveGame({ field: F, key: `${D2}/1730` }, { field: F, key: `${D}/1730` }, who), false); assert(c.get(at(D2, '1730'))); assert(!c.get(at(D, '1730'))); }
    const c = phone(db), st = await c.A.loadField(F), now = await c.A.gameNow({ field: F, key: `${D2}/1730` }), times = c.A.gameTimes(st, now, { field: F, key: `${D2}/1730` }, F, coach('reds'));
    assert(!times.includes(`${D}/1730`)); assert(times.includes('2027-05-06/1730'));
    assert.strictEqual(await c.A.moveGame({ field: F, key: `${D2}/1730` }, { field: F, key: '2027-05-06/1730' }, coach('reds')), true); assert(c.get(at('2027-05-06', '1730'))); assert(!c.get(at(D2, '1730')));
  });
  await ok('a game that lands on the time while another game is moving there isn’t written over', async () => {
    let once = false; const db = league({ [D2]: { 1730: game('reds', 'blues') } });
    const c = phone(db, { before: async (m, p, set) => { if (m === 'PATCH' && !once) { once = true; set(at(D, '1730'), { team: 'greens', kind: 'game', opp: 'Visitors', at: 7 }); set(`fieldSched/rev/${F}/${D}`, 1); } } });
    assert.strictEqual(await c.A.moveGame({ field: F, key: `${D2}/1730` }, { field: F, key: `${D}/1730` }, board), false);
    assert.strictEqual(c.get(at(D, '1730')).team, 'greens'); assert(c.get(at(D2, '1730')));
  });
  await ok('a swap trades the times and overlaps nothing', async () => {
    const db = league({ [D]: { 1700: prac('greens') }, [D2]: { 1830: prac('reds') } }), c = phone(db);
    db.fieldSched.requests = { [F]: { r1: { from: 'reds', to: 'greens', want: `${D}/1700`, give: `${D2}/1830`, st: 'pending', at: 1 } } };
    await c.A.accept(F, 'r1', coach('greens'));
    assert.strictEqual(c.get(at(D, '1700')).team, 'reds'); assert.strictEqual(c.get(at(D2, '1830')).team, 'greens');
    assert.strictEqual(await c.A.bookGame(F, `${D}/1730`, 'blues', 'greens', '', board), false);
  });
  await ok('a longer practice is caught too, and a shorter one that ends in time is offered', async () => {
    const c = phone(league({ [D]: { 1700: prac('greens', 60) } })), st = await c.A.loadField(F);
    st.settings.blocks[3] = [P1, { start: '1800', end: '1930', kind: 'any' }]; st.settings.gameEarliest = '1800';
    assert.strictEqual(c.T.canBook(st, 'reds', `${D}/1800`, 'practice', '2027-04-02', 90).ok, true, 'ends 6:00, starts 6:00');
    assert.strictEqual(c.T.canChange(st, `${D}/1700`, 'greens', 'practice', 90).ok, true);
    st.slots[D]['1800'] = prac('reds'); assert.match(c.T.canChange(st, `${D}/1700`, 'greens', 'practice', 90).why, /Reds has the field/);
    delete st.slots[D]['1700']; const r = c.T.canBook(st, 'blues', `${D}/1700`, 'practice', '2027-04-02'); assert(r.ok); assert.strictEqual(r.mins, 60);
  });
  await ok('loaded games and every-week practices: overlaps inside one file and with the field are turned down', async () => {
    const c = phone(league({ [D2]: { 1830: prac('greens') } })), st = await c.A.loadField(F);
    const rows = [{ team: 'reds', visitor: 'blues', date: D, kind: 'game', start: '1730' }, { team: 'greens', date: D, kind: 'practice', start: '1700', mins: 90 }, { team: 'blues', visitor: 'reds', date: D2, kind: 'game', start: '1730' }];
    const plan = c.T.planImport(st, rows, '2027-04-02'); assert.strictEqual(plan.map(p => !!p.ok).join(), 'true,false,false');
    const r = await c.A.savePlan(F, plan, board); assert.strictEqual(r.saved, 1); assert(c.get(at(D, '1730'))); assert(!c.get(at(D, '1700'))); assert(!c.get(at(D2, '1730')));
    const wk = c.T.planImport(await c.A.loadField(F), [{ team: 'greens', day: 3, kind: 'practice', start: '1700', mins: 90 }], '2027-04-02');
    assert(wk.filter(p => p.ok).length > 0); assert(wk.filter(p => p.ok).every(p => p.key < '2027-04-26'), 'every-week practices leave the game nights alone once games start');
  });
  await ok('a file checked before someone else booked: that row is turned down when it saves', async () => {
    const db = league(), c = phone(db), plan = c.T.planImport(await c.A.loadField(F), [{ team: 'reds', visitor: 'blues', date: D, kind: 'game', start: '1730' }], '2027-04-02');
    assert(plan[0].ok); c.set(at(D, '1700'), prac('greens')); const r = await c.A.savePlan(F, plan, board); assert.strictEqual(r.saved, 0); assert(!c.get(at(D, '1730')));
  });
  await ok('booked in the same second: the first stays, the second hears who has the field', async () => {
    for (const who of [coach('reds'), board]) {
      let once = false; const c = phone(league(), { before: async (m, p, set, body) => { if (m === 'PATCH' && !once && body[at(D, '1730')]) { once = true; set(at(D, '1700'), prac('greens')); set(`fieldSched/rev/${F}/${D}`, 1); } } });
      assert.strictEqual(await c.A.bookGame(F, `${D}/1730`, 'reds', 'blues', '', who), false);
      assert(!c.get(at(D, '1730'))); assert(!c.get(`fieldSched/nights/${D}`)); assert.match(c.toasts.join('|'), /Greens has the field/); assert(!/connection/.test(c.toasts.join()));
    }
  });
  await ok('booked in the same second with room for both: both go in', async () => {
    let once = false; const c = phone(league(), { before: async (m, p, set) => { if (m === 'PATCH' && !once) { once = true; set(at(D, '1830'), prac('greens')); set(`fieldSched/rev/${F}/${D}`, 1); } } });
    assert.strictEqual(await c.A.book(F, `${D}/1700`, 'reds', 90, '', coach('reds')), true); assert(c.get(at(D, '1700'))); assert(c.get(at(D, '1830'))); assert.strictEqual(c.get(`fieldSched/rev/${F}/${D}`), 2);
  });
  await ok('the league’s script takes its own booking back off when a coach got the field first', async () => {
    let done = false; const c = phone(league(), { script: true, before: async (m, p, set) => { if (!done && m === 'GET' && p === `fieldSched/rev/${F}/${D}` && c.get(at(D, '1700'))) { done = true; set(at(D, '1730'), game('reds', 'blues')); } } });
    const plan = [{ ok: true, key: `${D}/1700`, rec: { team: 'greens', kind: 'practice', mins: 90 }, text: 'x' }], r = await c.A.savePlan(F, plan, board);
    assert.strictEqual(r.saved, 0); assert(!c.get(at(D, '1700'))); assert(c.get(at(D, '1730')));
  });
  await ok('before the database rules know the count, overlaps are still turned down', async () => {
    const c = phone(league({ [D]: { 1700: prac('greens') } }), { oldRules: true });
    assert.strictEqual(await c.A.bookGame(F, `${D}/1730`, 'reds', 'blues', '', coach('reds')), false);
    assert.strictEqual(await c.A.book(F, `${D}/1830`, 'reds', 90, '', coach('reds')), true);
  });
  await ok('and of two at once with no count in the rules, never both', async () => {
    let once = false; const c = phone(league(), { oldRules: true, before: async (m, p, set, body) => { if (m === 'PATCH' && !once && body[at(D, '1730')]) { once = true; set(at(D, '1700'), prac('greens')); } } });
    assert.strictEqual(await c.A.bookGame(F, `${D}/1730`, 'reds', 'blues', '', coach('reds')), false); assert(!c.get(at(D, '1730'))); assert(c.get(at(D, '1700'))); assert(!c.get(`fieldSched/nights/${D}/reds`));
  });
  await ok('a called-off game frees its night, and can’t come back over what was booked since', async () => {
    const c = phone(league({ [D]: { 1730: game('reds', 'blues') } })), g = { field: F, key: `${D}/1730` };
    assert.strictEqual(await c.A.setGameOff(g, 'cancelled', board), true);
    assert.strictEqual(await c.A.book(F, `${D}/1700`, 'greens', 90, '', coach('greens')), true);
    assert.strictEqual(await c.A.setGameOff(g, '', board), false); assert.strictEqual(c.get(at(D, '1730')).st, 'cancelled'); assert.match(c.toasts.join('|'), /Greens has the field .*Move the game to another time/);
    await c.A.release(F, `${D}/1700`, board, 'greens'); assert.strictEqual(await c.A.setGameOff(g, '', board), true); assert(!c.get(at(D, '1730')).st);
  });
  await ok('a called-off game doesn’t come back on through a swap, over what was booked since', async () => {
    const db = league({ [D]: { 1700: prac('greens'), 1730: Object.assign(game('reds'), { opp: 'Visitors', st: 'postponed' }) } }), c = phone(db);
    db.fieldSched.requests = { [F]: { r1: { from: 'blues', to: 'reds', want: `${D}/1730`, st: 'pending', at: 1 } } };
    await c.A.accept(F, 'r1', coach('reds')); assert.strictEqual(c.get(at(D, '1730')).team, 'reds'); assert.strictEqual(c.get(at(D, '1730')).st, 'postponed'); assert.match(c.toasts.join('|'), /Greens has the field/);
    assert.strictEqual(c.get(`fieldSched/requests/${F}/r1/st`), 'declined');
  });
  await ok('a swap said yes to in the same second as a booking there: the booking stays, the swap doesn’t go through', async () => {
    let once = false; const db = league({ [D]: { 1730: Object.assign(game('reds'), { opp: 'Visitors', st: 'postponed' }) } });
    db.fieldSched.requests = { [F]: { r1: { from: 'blues', to: 'reds', want: `${D}/1730`, st: 'pending', at: 1 } } };
    const c = phone(db, { before: async (m, p, set, body) => { if (m === 'PATCH' && !once && body[at(D, '1730')]) { once = true; set(at(D, '1700'), prac('greens')); set(`fieldSched/rev/${F}/${D}`, 1); } } });
    await c.A.accept(F, 'r1', coach('reds')); assert.strictEqual(c.get(at(D, '1730')).st, 'postponed'); assert(c.get(at(D, '1700')));
  });
  await ok('back on in the same second as a booking there: the booking stays, the game stays off', async () => {
    let once = false; const c = phone(league({ [D]: { 1730: Object.assign(game('reds', 'blues'), { st: 'postponed' }) } }), { before: async (m, p, set, body) => { if (m === 'PATCH' && !once && body[at(D, '1730')]) { once = true; set(at(D, '1830'), prac('greens')); set(`fieldSched/rev/${F}/${D}`, 1); } } });
    assert.strictEqual(await c.A.setGameOff({ field: F, key: `${D}/1730` }, '', board), false); assert.strictEqual(c.get(at(D, '1730')).st, 'postponed');
  });
  await ok('a night that was closed and opens again: its bookings kept their place, nothing goes on top', async () => {
    const db = league({ [D]: { 1730: game('reds', 'blues') } }), c = phone(db);
    db.fieldSched.settings[F].blackouts = [D]; assert.strictEqual(await c.A.book(F, `${D}/1700`, 'greens', 90, '', coach('greens')), false); assert.strictEqual(await c.A.book(F, `${D}/1700`, 'greens', 90, '', board), false);
    db.fieldSched.settings[F].blackouts = []; assert.strictEqual(await c.A.book(F, `${D}/1830`, 'greens', 90, '', board), false); assert.deepStrictEqual(Object.keys(c.get(`fieldSched/slots/${F}/${D}`)), ['1730']);
  });
  await ok('new block times that would put two bookings on top of each other are caught', async () => {
    const c = phone(league({ [D]: { 1700: prac('greens', 60), 1830: prac('reds') } })), st = await c.A.loadField(F), next = copy(st.settings);
    st.slots[D] = { 1700: { team: 'reds', kind: 'game', at: 1 }, 1830: prac('greens') }; assert.strictEqual(c.T.newOverlaps(st, next, '2027-04-02').length, 0);
    next.blocks[3] = [{ start: '1700', end: '1915', kind: 'game' }, P2]; assert.strictEqual(c.T.newOverlaps(st, next, '2027-04-02').length, 1);
  });
  await ok('the day’s list shows only what is really left', async () => {
    const c = phone(league({ [D]: { 1730: game('reds', 'blues') }, [D2]: { 1700: prac('greens') } })), st = await c.A.loadField(F), left = d => c.T.leftBlocks(st, d).map(b => b.start).join();
    assert.strictEqual(left(D), '1730'); assert.strictEqual(left(D2), '1700,1830'); assert.strictEqual(left('2027-05-06'), '1700,1730,1830'); assert.strictEqual(left('2027-04-14'), '1700,1830');
  });
  await ok('the season check counts a game as both practice times', async () => {
    const c = phone(league()), st = await c.A.loadField(F), f = c.T.seasonFit(st.settings, 2), w = f.weeks.find(x => x.monday === '2027-05-03');
    assert.strictEqual(w.gameBlocks, 5); assert.strictEqual(w.practice, 10 - 2 * w.games);
  });
  console.log(`overlap: ${n} checks passed`);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
