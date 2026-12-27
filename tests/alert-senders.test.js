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
  const at = Date.now() - 2 * 60000, sent = [], said = [], reads = [], props = { FIREBASE_DB_URL: 'https://test-db.firebaseio.com', ALERTS_SINCE: String(Date.now() - 10 * 60000), SCHEDULE_LINK: 'https://schedule.example.org' };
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
    UrlFetchApp: { fetchAll(list) { if (o.offline) throw new Error('Address unavailable'); return list.map(({ url }) => {
      const u = new URL(url), p = u.pathname.slice(1).replace(/\.json$/, ''), from = u.searchParams.get('startAt'); reads.push(p + (from ? ' since' : ''));
      if (from && o.noIndex) return { getResponseCode: () => 400, getContentText: () => '{"error":"Index not defined"}' };
      let v = get(p); if (from && v) { assert.strictEqual(u.searchParams.get('orderBy'), '"at"'); v = Object.fromEntries(Object.entries(v).filter(([, x]) => x.at >= Number(from))); }
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(v === undefined ? null : v) }; }); },
      fetch(url, r) { const m = JSON.parse(r.payload).message; if (o.crash && o.crash(m.token, sent)) throw new Error('Address unavailable'); sent.push({ to: m.token, title: m.data.title, body: m.data.body, urgency: m.webpush.headers.Urgency, test: m.data.test }); return { getResponseCode: () => 200, getContentText: () => '{}' }; } } });
  ctx.globalThis = ctx; ctx.window = ctx;
  ctx.prop_ = k => props[k] || '';
  ctx.dbGet = async p => { reads.push(p); const v = get(p); return v === undefined ? null : JSON.parse(JSON.stringify(v)); };
  ctx.dbPut = async (p, v) => set(p, v);
  ctx.FieldSchedule = { _test: { withNicks: t => t } };
  vm.runInContext(fs.readFileSync(path.join(dir, 'Alerts.js'), 'utf8'), ctx, { filename: 'Alerts.js' });
  let n = 0;
  const log = (team, k, text, t) => set(`fieldSched/log/tball/l${++n}`, { team, k, text, at: t || at });
  const note = (team, from, kind, text, t, x) => set(`fieldSched/inbox/${team}/n${++n}`, Object.assign({ from, kind, text, at: t || at }, x));
  return { reads, db, get, set, log, note, at, sent, said, run: () => ctx.alerts(), to: t => sent.filter(s => s.to === t), props, again: () => { props.ALERTS_SINCE = String(Date.now() - 10 * 60000); } };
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
  const minute = 60000, min = (w, looked, since) => { w.props.ALERTS_LOOKED = String(Date.now() - looked * minute); w.props.ALERTS_SINCE = String(Date.now() - since * minute); };
  await ok('a quiet minute is one small read, and anything new waits for the note that it is there', async () => {
    const w = world(); min(w, 3, 4); w.db.alertPulse = Date.now() - 20 * minute;
    await w.run(); assert.deepStrictEqual(w.reads, ['alertPulse']); assert.strictEqual(w.sent.length, 0);
    w.note('aces', 'bees', 'note', 'Bees: hi'); w.db.alertPulse = w.at + 500; await w.run();
    assert.strictEqual(w.to('ann').length, 1); w.reads.length = 0; await new Promise(r => setTimeout(r, 5)); await w.run(); assert.deepStrictEqual(w.reads, ['alertPulse'], 'then quiet again'); assert.strictEqual(w.to('ann').length, 1);
  });
  await ok('something saved in the last minute is looked for again, not lost', async () => {
    const w = world(); min(w, 1, 2); w.note('aces', 'bees', 'note', 'Bees: hi', Date.now() - 5000); w.db.alertPulse = Date.now() - 4900;
    await w.run(); assert.strictEqual(w.sent.length, 0, 'left for the next look'); assert.ok(w.db.alertPulse > Number(w.props.ALERTS_SINCE), 'so the next one looks');
    w.get('fieldSched/inbox/aces').n1.at -= 2 * minute; w.props.ALERTS_SINCE = String(Number(w.props.ALERTS_SINCE) - 3 * minute); await w.run(); assert.strictEqual(w.to('ann').length, 1);
  });
  await ok('with no note at all (an old copy of the app), it still goes out within ten minutes', async () => {
    const w = world(); min(w, 9, 10); w.note('aces', 'bees', 'note', 'Bees: hi'); await w.run(); assert.strictEqual(w.sent.length, 0);
    min(w, 10, 11); await w.run(); assert.strictEqual(w.to('ann').length, 1);
  });
  await ok('a test is sent on the next minute, not after ten', async () => {
    const w = world(); min(w, 1, 2); w.db.schedPush.aces.uA_1.test = Date.now() - 3000; w.db.alertPulse = Date.now() - 2900; await w.run(); assert.strictEqual(w.to('ann').length, 1); assert.strictEqual(w.sent[0].test, '1');
  });
  await ok('only new log lines and notes are read; without the index, or when reading at once fails, it reads them whole', async () => {
    for (const o of [{}, { noIndex: true }, { offline: true }]) {
      const w = world(o); w.log('cubs', 'book', 'Cubs booked long ago.', Date.now() - 90 * minute); w.note('aces', 'bees', 'note', 'Bees: hi'); w.log('cubs', 'book', 'Cubs booked Tue.');
      await w.run(); assert.deepStrictEqual(w.to('ann').map(x => x.body), ['Bees: hi', 'Cubs booked Tue.'], JSON.stringify(o));
      assert.strictEqual(w.reads.includes('fieldSched/log/tball since'), !o.offline); assert.strictEqual(w.reads.includes('fieldSched/log/tball'), !!(o.noIndex || o.offline));
    }
  });
  await ok('a full day in season, 40 teams on 8 fields with 200 changes, fits Google’s 100,000 calls', async () => {
    const w = world(); for (let i = 0; i < 40; i++) { w.db.schedPush['t' + i] = { ['g' + i + '_1']: { t: 'p' + i, who: 'coach', at: 1 } }; } for (let i = 0; i < 7; i++) w.db.fieldSched.fields['f' + i] = { name: 'Field ' + i };
    await w.run(); const look = w.reads.length, quiet = 1, looks = 144 + 200 * 2; assert.ok(1440 * quiet + looks * (look + 1) < 95000, `${1440 + looks * (look + 1)} calls`);
    console.log(`     one full look: ${look} reads; the day: ${1440 + looks * (look + 1)}`);
  });
  console.log(`alert-senders: ${n} checks passed`);
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
