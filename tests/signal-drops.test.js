// Run: NODE_PATH=<node_modules with jsdom> node tests/signal-drops.test.js
// The signal drops while a coach or the board is saving. The page says what
// really happened: booked, not booked, or it may have saved; it never sits on
// "Saving…" for good, and tapping again never books or tells anyone twice.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', SLOTS = `fieldSched/slots/${F}`;
const n = o => Object.keys(o || {}).length;
// how: what happens to each write once the signal goes; after: and to every call after that one.
async function booking(who, how, o) {
  o = o || {}; let on = false, dead = false, writes = 0;
  const p = await openPage({ who, now: o.now, net: m => {
    if (!on) return ''; if (dead) return 'gone'; if (m === 'GET') return o.reads || '';
    if (++writes <= (o.skip || 0)) return ''; if (o.after) dead = true; return how; } });
  await p.tap('.ssTabsBottom [data-tab="week"]'); if (p.q('[data-schside="field"]')) await p.tap('[data-schside="field"]');
  await p.tap('.ssWkOpen'); await p.tap('.ssSheet [data-book]');
  const t = p.q('#ssBookTeam'); if (t) { t.value = 'team-a'; t.dispatchEvent(new p.w.Event('change')); }
  if (o.game) { const v = p.q('#ssBookVs'); v.value = '_other'; v.dispatchEvent(new p.w.Event('change')); p.q('#ssBookOpp').value = 'Ashford'; }
  if (o.weekly) p.q('[data-weekly]').checked = true;
  p.toasts.length = 0; on = true;
  p.again = async () => { on = dead = false; p.toasts.length = 0; await p.tap('.ssSheet [data-do]'); await p.wait(400); };
  await p.tap('.ssSheet [data-do]');
  for (let i = 0; i < 40 && p.q('.ssSheet [data-do]') && p.q('.ssSheet [data-do]').disabled; i++) await p.wait(50);
  await p.wait(100); p.booked = () => n(p.net.get(SLOTS));
  assert.deepStrictEqual(p.errors, []); return p;
}
const list = [];
for (const who of ['coach', 'board']) for (const game of [false, true]) {
  const as = `${who}, ${game ? 'game' : 'practice'}`;
  list.push([`${as}: it never arrives, so it isn't booked, and the next tap books it`, async () => {
    const p = await booking(who, 'gone', { game }); assert.strictEqual(p.booked(), 0);
    assert.strictEqual(p.toasts.length, 1); assert.match(p.toasts[0], /Couldn.t save/); assert.ok(p.q('.ssSheet'));
    await p.again(); assert.strictEqual(p.booked(), 1); assert.match(p.toasts[0], /^Booked/); p.close();
  }]);
  list.push([`${as}: it lands but the answer is lost: "Booked", and nothing about it not saving`, async () => {
    const p = await booking(who, 'lost', { game }); assert.strictEqual(p.booked(), 1);
    assert.strictEqual(p.toasts.length, 1); assert.match(p.toasts[0], /^Booked/); assert.ok(!p.q('.ssSheet')); p.close();
  }]);
  list.push([`${as}: it lands and the signal goes for good: "may have saved", then the next tap finds it`, async () => {
    const p = await booking(who, 'lost', { game, after: true }); assert.strictEqual(p.booked(), 1);
    assert.strictEqual(p.toasts.length, 1); assert.match(p.toasts[0], /may have saved/);
    await p.again(); assert.strictEqual(p.booked(), 1); assert.match(p.toasts[0], /already has this time. It’s booked/); assert.ok(!p.q('.ssSheet'));
    if (who === 'coach') assert.strictEqual(n(p.net.get('fieldSched/inbox/_league')), 1, 'the board hears once');
    p.close();
  }]);
  list.push([`${as}: one bar, no answer at all: gives up and says so`, async () => {
    const p = await booking(who, 'hang', { game }); assert.strictEqual(p.booked(), 0);
    assert.strictEqual(p.text('.ssSheet [data-do]'), 'Book it'); assert.match(p.toasts[0], /Couldn.t save/); p.close();
    const q = await booking(who, '', { game, reads: 'hang' });
    assert.strictEqual(q.text('.ssSheet [data-do]'), 'Book it'); assert.ok(q.toasts.length); q.close();
  }]);
}
list.push(['every week: says how many went in before the signal dropped', async () => {
  for (const how of ['gone', 'hang']) {
    const p = await booking('coach', how, { weekly: true, now: '2027-04-05T09:00:00-04:00', skip: 2 });
    assert.strictEqual(p.booked(), 2); assert.strictEqual(p.toasts.length, 1); assert.match(p.toasts[0], /dropped partway. Booked 2 so far/); p.close();
  }
}]);
list.push(['cancelling a practice when the answer is lost', async () => {
  let on = false;
  const p = await openPage({ db: d => { d.fieldSched.slots[F] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'practice', mins: 90, at: 1 } } }; }, net: m => (on && m !== 'GET' ? 'lost' : '') });
  await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-schside="field"]'); await p.tap('.ssWkMine'); if (p.q('[data-ev-change]')) await p.tap('[data-ev-change]');
  on = true; await p.tap('.ssSheet [data-do]'); await p.wait(200);
  assert.strictEqual(n(p.net.get(`${SLOTS}/2027-05-06`)), 0);
  assert.strictEqual(p.toasts.length, 1); assert.match(p.toasts[0], /open/); p.close();
}]);
list.push(['opening the app with no answer offers Try again', async () => {
  const p = await openPage({ net: () => 'hang' }); for (let i = 0; i < 40 && !p.q('[data-retry]'); i++) await p.wait(50);
  assert.ok(p.q('[data-retry]')); p.close();
}]);
checks('signal-drops', list);
