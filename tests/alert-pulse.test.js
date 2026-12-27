// Run: node tests/alert-pulse.test.js
// Saving something a phone could buzz about also notes the time at alertPulse
// (js/backend.js), so the league's script knows to look. A made-up league.
const assert = require('assert');
const { phone, league, coach, F, T1, SLOTS } = require('./helpers/pretend-phones');
const { load, checker, gateCoach, gatePlayer } = require('./helpers/rules-check');
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
const pulses = p => p.writes.filter(w => w.join() === 'alertPulse').length, soon = () => new Promise(r => setTimeout(r, 30));

(async () => {
  await ok('booking a game notes the time once; a save no phone hears about notes nothing', async () => {
    const p = phone(league(), { name: 'c' }); await p.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach); await soon();
    assert.strictEqual(pulses(p), 1); assert.deepStrictEqual(p.get('alertPulse'), { '.sv': 'timestamp' }, 'the database fills in its own clock');
    await p.ctx.dbPut('people/u1', { name: 'Pat' }); await p.ctx.dbUpdate({ [`${SLOTS}/2027-05-05/1730`]: { team: T1, kind: 'practice', at: 1 } }); await soon(); assert.strictEqual(pulses(p), 1);
  });
  await ok('a test alert and a request to join note it; turning a phone off does not', async () => {
    const p = phone(league(), { name: 'c' }); await p.ctx.dbPut('schedPush/aces/u_1/test', 5); await p.ctx.dbPut('joinRequests/aces/u2', { st: 'pending', at: 1 }); await soon(); assert.strictEqual(pulses(p), 2);
    await p.ctx.dbPut('schedPush/aces/u_1', null); await p.ctx.dbPut('joinRequests/aces/u2', null); await soon(); assert.strictEqual(pulses(p), 2);
  });
  await ok('when the database refuses the note (its rule isn’t live yet), the booking still saves and nobody sees a message', async () => {
    const p = phone(league(), { name: 'c', refuse: u => 'alertPulse' in u }); const good = await p.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach); await soon();
    assert.notStrictEqual(good, false); assert.ok(p.get(`${SLOTS}/2027-05-04/1730/id`)); assert.strictEqual(pulses(p), 0); assert.ok(!p.toasts.some(t => /save|access|connection/i.test(t)), p.toasts.join());
  });
  await ok('anyone signed in can note the time, only the real time, and nobody reads or clears it', async () => {
    const R = checker(load()), w = (v, auth) => R.write({}, { alertPulse: v }, auth), stamp = { '.sv': 'timestamp' };
    [gateCoach(T1), gatePlayer(T1)].forEach(a => assert.strictEqual(w(stamp, a), '')); [null, { uid: 'x', provider: 'anonymous', token: {} }].forEach(a => assert.match(w(stamp, a), /not allowed/));
    [5, Date.now() + 9e9, 'now', { a: 1 }].forEach(v => assert.match(w(v, gateCoach(T1)), /not valid/)); assert.match(R.write({ alertPulse: 5 }, { alertPulse: null }, gateCoach(T1)), /not allowed/);
    assert.ok(!R.read({ alertPulse: 5 }, 'alertPulse', gateCoach(T1)));
  });
  console.log(`alert-pulse: ${n} checks passed`);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
