// Run: node tests/booking-races.test.js
// Two people, one time, a weak signal: js/field-schedule.js and
// js/backend.js's dbCreate against a pretend database. Made-up teams only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8');
const F = 'fitz-softball', K = '2027-04-06/1730', SLOT = `fieldSched/slots/${F}/${K}`, REV = `fieldSched/rev/${F}/2027-04-06`;

function phone(db, o) {
  o = o || {};
  const get = p => p.split('/').reduce((x, k) => (x == null ? undefined : x[k]), db);
  const set = (p, v) => { const ks = p.split('/'), last = ks.pop(), x = ks.reduce((y, k) => (y[k] = y[k] || {}), db); if (v === null) delete x[last]; else x[last] = JSON.parse(JSON.stringify(v)); };
  const toasts = [], calls = []; let n = 0;
  const ctx = vm.createContext({ console, Promise, JSON, Math, Object, Array, String, Number, Set, Map, RegExp, Error, TypeError, Date, URLSearchParams, encodeURIComponent, setTimeout,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, r) => { // the live database's plain address, as js/backend.js talks to it
      r = r || {}; const p = url.replace(/^https:\/\/x\.test\//, '').replace(/\.json.*$/, ''), m = r.method || 'GET', body = r.body && JSON.parse(r.body); calls.push([m, p, r.headers || {}]);
      const reply = (s, v) => ({ ok: s < 300, status: s, json: async () => (v === undefined ? null : JSON.parse(JSON.stringify(v))) });
      if (o.before) await o.before(m, p, set);
      if (o.oldRules && (/^fieldSched\/rev\//.test(p) || (body && Object.keys(body).some(k => /^fieldSched\/rev\//.test(k))))) return reply(401);
      if (m === 'GET') return reply(200, get(p));
      if (m === 'PUT') { if ((r.headers || {})['if-match'] === 'null_etag' && get(p) != null) return reply(412); set(p, body); return reply(200, body); }
      if (Object.keys(body).some(k => /^fieldSched\/rev\//.test(k) && body[k] !== (get(k) || 0) + 1)) return reply(401); // the rule on the day's count
      if (o.refuse && o.refuse(body, get)) return reply(401);
      Object.keys(body).forEach(k => set(k, body[k]));
      if (o.lose && o.lose(body)) throw new TypeError('Failed to fetch');
      return reply(200, body);
    } });
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.FIREBASE_DB_URL = 'https://x.test'; ctx.firebaseAuthed = async u => u + '?auth=t'; ctx.showToast = t => toasts.push(t);
  ctx.uid = p => (p || '') + (++n) + (o.name || ''); ctx.todayIso = () => '2027-04-01'; ctx.escapeHtml = s => String(s);
  vm.runInContext(read('backend.js'), ctx); vm.runInContext(read('field-schedule.js'), ctx);
  return { A: ctx.FieldSchedule.api, ctx, toasts, calls, get, set };
}
const league = () => ({ fieldSched: { teams: { [F]: { reds: { name: 'Reds' }, blues: { name: 'Blues' } } } } });
// What the database rules do to a coach: nothing over a time someone holds.
const coachRules = (u, get) => Object.keys(u).some(k => k === SLOT && u[k] && get(k) && get(k).team !== u[k].team);
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  await ok('a coach who books while the board’s phone is still saving keeps the time', async () => {
    const db = league(); let once = false;
    const board = phone(db, { before: async (m, p, set) => { if (m === 'PATCH' && !once) { once = true; set(SLOT, { team: 'blues', kind: 'practice', at: 5 }); set(REV, 1); } } });
    assert.strictEqual(await board.A.book(F, K, 'reds', 90, '', { isBoard: true, name: 'B' }), false);
    assert.strictEqual(board.get(SLOT).team, 'blues'); assert(board.toasts.includes('Blues booked it first.'), board.toasts.join('|'));
  });
  await ok('the same, before the database rules know the day’s count', async () => {
    const db = league(); let once = false;
    const board = phone(db, { oldRules: true, before: async (m, p, set) => { if (m === 'PUT' && p === SLOT && !once) { once = true; set(SLOT, { team: 'blues', kind: 'practice', at: 5 }); } } });
    assert.strictEqual(await board.A.book(F, K, 'reds', 90, '', { isBoard: true, name: 'B' }), false);
    assert.strictEqual(board.get(SLOT).team, 'blues'); assert(board.toasts.includes('Blues booked it first.'), board.toasts.join('|'));
    const c = phone(league(), { oldRules: true }); assert.strictEqual(await c.A.book(F, K, 'reds', 90, '', { name: 'C', teamId: 'reds' }), true); assert.strictEqual(c.get(SLOT).team, 'reds');
  });
  await ok('if the database turns the empty check away though nothing is there, the board still books', async () => {
    const b = phone(league(), { oldRules: true }), f = b.ctx.fetch; b.ctx.fetch = async (u, r) => (r && r.headers && r.headers['if-match'] ? { ok: false, status: 412, json: async () => null } : f(u, r));
    assert.strictEqual(await b.A.book(F, K, 'reds', 90, '', { isBoard: true, name: 'B' }), true); assert.strictEqual(b.get(SLOT).team, 'reds');
  });
  await ok('the board books an open time', async () => { const b = phone(league()); assert.strictEqual(await b.A.book(F, K, 'reds', 90, '', { isBoard: true, name: 'B' }), true); assert.strictEqual(b.get(SLOT).team, 'reds'); });
  await ok('a booking that landed when the answer got lost reads as booked, once', async () => {
    let lost = 0; const c = phone(league(), { lose: u => SLOT in u && !lost++ });
    assert.strictEqual(await c.A.book(F, K, 'reds', 90, '', { name: 'C', teamId: 'reds' }), true);
    assert.strictEqual(Object.keys(c.get(`fieldSched/log/${F}`)).length, 1); assert(c.toasts.some(t => /^Booked: /.test(t)));
  });
  await ok('the second coach to a time is told who has it, and not to check their connection', async () => {
    const db = league(); let once = false;
    const c = phone(db, { refuse: coachRules, before: async (m, p, set) => { if (m === 'PATCH' && !once) { once = true; set(SLOT, { team: 'blues', kind: 'practice', at: 5 }); } } });
    assert.strictEqual(await c.A.book(F, K, 'reds', 90, '', { name: 'C', teamId: 'reds' }), false);
    assert(c.toasts.includes('Blues booked it first.')); assert(!c.toasts.some(t => /connection/.test(t)), c.toasts.join('|'));
  });
  await ok('canceling a time that moved to another team since clears nothing', async () => {
    const c = phone(league()); c.set(SLOT, { team: 'blues', kind: 'practice', at: 5 });
    assert.strictEqual(await c.A.release(F, K, { isBoard: true }, 'reds'), 'changed'); assert.strictEqual(c.get(SLOT).team, 'blues');
  });
  await ok('giving up a time someone asked for tells them', async () => {
    const c = phone(league()); c.set(SLOT, { team: 'blues', kind: 'practice', at: 5 }); c.set(`fieldSched/requests/${F}/r1`, { from: 'reds', to: 'blues', want: K, st: 'pending', at: 1 });
    await c.A.release(F, K, { teamId: 'blues' }, 'blues');
    assert.strictEqual(c.get(`fieldSched/requests/${F}/r1/st`), 'declined'); assert.match(Object.values(c.get('fieldSched/inbox/reds'))[0].text, /Blues gave up .* your request is closed/);
  });
  await ok('an every-week booking tells the board, and the board’s tells the team', async () => {
    const plan = [{ ok: true, key: K, rec: { team: 'reds', kind: 'practice' } }, { ok: true, key: '2027-04-13/1730', rec: { team: 'reds', kind: 'practice' } }];
    const c = phone(league()); await c.A.savePlan(F, plan, { teamId: 'reds', name: 'C' }, 'from the page');
    assert.match(Object.values(c.get('fieldSched/inbox/_league'))[0].text, /^Reds booked 2 practices, starting Tue Apr 6/); assert(!c.get('fieldSched/inbox/reds'));
    const b = phone(league()); await b.A.savePlan(F, plan, { isBoard: true, name: 'B' }, 'from the page');
    assert.match(Object.values(b.get('fieldSched/inbox/reds'))[0].text, /^The league booked 2 practices for you/); assert(!b.get('fieldSched/inbox/_league'));
  });
  await ok('the team is told the practice’s own end time, not the whole open block’s', async () => {
    const c = phone(league()); await c.A.book(F, K, 'reds', 60, '', { isBoard: true, name: 'B' });
    const note = Object.values(c.get('fieldSched/inbox/reds'))[0].text; assert.match(note, /^The league booked Tue Apr 6, 5:30 PM.6:30 PM for you\.$/);
  });
  console.log(`booking-races: ${n} checks passed`);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
