// Run: node tests/alert-senders.test.js
// Who gets a phone alert, and how many. Runs the league's alert script
// (apps-script/practice-intake/Alerts.js) with a pretend database and a
// pretend sender, so nothing leaves this computer. Made-up teams only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const dir = path.join(__dirname, '../apps-script/practice-intake');

function world(o) {
  o = o || {};
  const at = Date.now() - 2 * 60000, sent = [], said = [], props = { FIREBASE_DB_URL: 'https://test-db.firebaseio.com', ALERTS_SINCE: String(Date.now() - 10 * 60000), SCHEDULE_LINK: 'https://schedule.example.org' };
  const all = { me: true, offer: true, open: true, book: true, swap: true, change: false };
  const phone = (t, f) => ({ t, who: 'coach', at: 1, f: Object.assign({}, all, f) });
  const db = {
    fieldSched: { fields: { tball: { name: 'T-Ball Field' } }, teams: { tball: { aces: { name: 'Aces' }, bees: { name: 'Bees' }, cubs: { name: 'Cubs' } } }, log: { tball: {} }, inbox: {} },
    schedPush: { aces: { uA_1: phone('ann') }, bees: { uB_1: phone('ben') }, cubs: { uC_1: phone('cam') }, _league: { uC_1: phone('cam'), uD_1: { t: 'dot', who: 'coach', at: 1 } } },
    access: { aces: { uA: 'coach' }, bees: { uB: 'coach' }, cubs: { uC: 'coach' } }, boardMembers: { uC: true, uD: true },
    people: { uA: { name: 'Ann' }, uB: { name: 'Ben' }, uC: { name: 'Cam' }, uD: { name: 'Dot' } },
  };
  const get = p => p.split('/').reduce((x, k) => (x == null ? undefined : x[k]), db);
  const set = (p, v) => { const ks = p.split('/'), last = ks.pop(); const x = ks.reduce((y, k) => (y[k] = y[k] || {}), db); if (v === null) delete x[last]; else x[last] = v; };
  const ctx = vm.createContext({ console: { warn() {}, error() {}, log(x) { said.push(x); } }, Date, Promise, JSON, Math, Object, Array, String, Number, Set, Map, RegExp, Error,
    ScriptApp: { getOAuthToken: () => 'tok' }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = String(v); } }) },
    UrlFetchApp: { fetch(url, r) { const m = JSON.parse(r.payload).message; if (o.crash && o.crash(m.token, sent)) throw new Error('Address unavailable'); sent.push({ to: m.token, title: m.data.title, body: m.data.body, urgency: m.webpush.headers.Urgency, test: m.data.test }); return { getResponseCode: () => 200, getContentText: () => '{}' }; } } });
  ctx.globalThis = ctx; ctx.window = ctx;
  ctx.prop_ = k => props[k] || '';
  ctx.dbGet = async p => { const v = get(p); return v === undefined ? null : JSON.parse(JSON.stringify(v)); };
  ctx.dbPut = async (p, v) => set(p, v);
  ctx.FieldSchedule = { _test: { withNicks: t => t } };
  vm.runInContext(fs.readFileSync(path.join(dir, 'Alerts.js'), 'utf8'), ctx, { filename: 'Alerts.js' });
  let n = 0;
  const log = (team, k, text, t) => set(`fieldSched/log/tball/l${++n}`, { team, k, text, at: t || at });
  const note = (team, from, kind, text, t, x) => set(`fieldSched/inbox/${team}/n${++n}`, Object.assign({ from, kind, text, at: t || at }, x));
  return { db, get, set, log, note, at, sent, said, run: () => ctx.alerts(), to: t => sent.filter(s => s.to === t), props, again: () => { props.ALERTS_SINCE = String(Date.now() - 10 * 60000); } };
}
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  await ok('a swap tells the coach who asked once, not once as a message and again as field news', async () => {
    const w = world(); w.log('bees', 'swap', 'Bees swapped Tue for Thu with Aces.'); w.note('aces', 'bees', 'answer', 'Yes: Bees swapped Tue for Thu with Aces.'); w.note('bees', 'bees', 'answer', 'You said yes: Bees swapped Tue for Thu with Aces.', 0, { read: true }); w.note('_league', 'bees', 'swap', 'Bees swapped Tue for Thu with Aces on T-Ball Field.');
    await w.run();
    assert.strictEqual(w.to('ann').length, 1, JSON.stringify(w.to('ann')));
    assert.strictEqual(w.to('dot').length, 1, 'the board hears once');
    assert.strictEqual(w.to('cam').length, 1, 'a board member who also coaches on the field hears once: ' + JSON.stringify(w.to('cam')));
  });
  await ok('a coach with messages off still hears about their swap as field news', async () => {
    const w = world(); w.db.schedPush.aces.uA_1.f.me = false; w.log('bees', 'swap', 'Bees swapped Tue for Thu with Aces.'); w.note('aces', 'bees', 'answer', 'Yes: Bees swapped.');
    await w.run(); assert.strictEqual(w.to('ann').length, 1);
  });
  await ok('a removed coach gets nothing, and their phone comes off the list', async () => {
    const w = world(); delete w.db.access.aces.uA; w.note('aces', 'bees', 'note', 'Bees: field is wet'); w.log('bees', 'book', 'Bees booked Tue.');
    await w.run(); assert.strictEqual(w.to('ann').length, 0); assert(!w.get('schedPush/aces/uA_1')); assert(w.get('schedPush/bees/uB_1'), 'other phones stay');
  });
  await ok('someone who left the board stops getting the board’s alerts but keeps their team’s', async () => {
    const w = world(); w.db.boardMembers = { uD: true }; w.note('_league', 'bees', 'note', 'Bees: question for the board'); w.note('cubs', 'bees', 'request', 'Bees asks for your Tue.');
    await w.run(); assert.deepStrictEqual(w.to('cam').map(x => x.body), ['Bees asks for your Tue.']); assert(!w.get('schedPush/_league/uC_1')); assert(w.get('schedPush/cubs/uC_1'));
  });
  await ok('a phone signed in with a team’s coach code (no person on file) keeps its alerts', async () => {
    const w = world(); w.db.schedPush.aces.gateU_1 = { t: 'gate', who: 'coach', at: 1, f: { me: true } }; w.note('aces', 'bees', 'note', 'Bees: hi'); await w.run(); assert.strictEqual(w.to('gate').length, 1);
  });
  await ok('turned-off kinds stay off', async () => {
    const w = world(); Object.assign(w.db.schedPush.aces.uA_1.f, { me: false, book: false, open: true }); w.note('aces', 'bees', 'note', 'Bees: hi'); w.log('bees', 'book', 'Bees booked Tue.'); w.log('cubs', 'open', 'Cubs gave up Wed. It’s open.');
    await w.run(); assert.deepStrictEqual(w.to('ann').map(x => x.body), ['Cubs gave up Wed. It’s open.']);
  });
  await ok('one phone that can’t be reached doesn’t stop the rest or repeat them', async () => {
    const w = world({ crash: t => t === 'ben' }); ['aces', 'bees', 'cubs'].forEach(t => w.note(t, '_league', 'board', 'League board: rain, fields closed.'));
    await w.run().catch(() => {}); await w.run().catch(() => {}); await w.run().catch(() => {});
    assert.strictEqual(w.to('ann').length, 1, 'once: ' + w.to('ann').length); assert.strictEqual(w.to('cam').length, 1);
  });
  await ok('a second look right after sends nothing twice', async () => { const w = world(); w.note('aces', 'bees', 'note', 'Bees: hi'); await w.run(); await w.run(); assert.strictEqual(w.to('ann').length, 1); });
  await ok('coaching two teams on a field: another team’s booking buzzes once', async () => {
    const w = world(); w.db.access.bees.uA = 'coach'; w.db.schedPush.bees.uA_1 = Object.assign({}, w.db.schedPush.aces.uA_1); w.log('cubs', 'book', 'Cubs booked Tue.'); w.log('bees', 'book', 'Bees booked Wed.');
    await w.run(); assert.deepStrictEqual(w.to('ann').map(x => x.body), ['Cubs booked Tue.'], 'and not for their own other team');
  });
  await ok('alerts go out as urgent, and the run says how many Google took, with no names or words', async () => {
    const w = world(); w.note('aces', 'aces', 'board', 'The league booked Wed Apr 21, 5:30 PM–7:00 PM for you.'); await w.run();
    assert.strictEqual(w.to('ann')[0].urgency, 'high'); assert.deepStrictEqual(w.said, ['Alerts: 1 to send, Google took 1.']);
    const q = world(); await q.run(); assert.deepStrictEqual(q.said, [], 'a quiet run says nothing');
  });
  await ok('a test goes to the one phone that asked, once, and an old one is dropped', async () => {
    const w = world(); w.db.schedPush.aces.uA_1.test = Date.now() - 1000; w.db.schedPush.bees.uB_1.test = Date.now() - 45 * 60000;
    await w.run(); await w.run();
    assert.deepStrictEqual(w.sent.map(x => [x.to, x.title, x.test]), [['ann', 'Test alert', '1']]);
    assert(!('test' in w.db.schedPush.aces.uA_1) && !('test' in w.db.schedPush.bees.uB_1)); assert.strictEqual(w.db.schedPush.aces.uA_1.t, 'ann', 'the phone stays on the list');
    assert.deepStrictEqual(w.said, ['Test alerts: 1 asked for, Google took 1.']);
  });
  await ok('a removed coach can’t send themselves one', async () => { const w = world(); delete w.db.access.aces.uA; w.db.schedPush.aces.uA_1.test = Date.now(); await w.run(); assert.strictEqual(w.sent.length, 0); });
  console.log(`alert-senders: ${n} checks passed`);
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
