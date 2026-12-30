// The computer's calendar in LYBS Team (js/desk-calendar.js) on the real page:
// what each person opens on, booking from the week, hours another group has
// the field, times that overlap, and phones left as they were.
// Run: NODE_PATH=<node_modules with jsdom> node tests/desk-calendar.test.js
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page.js');
const F = 'fitz-softball', G = 'mcnally', WHY = 'Brigade has this field Saturdays and Sundays, 8 AM to 4 PM';
const day = (...t) => t.map(([start, end, kind]) => ({ start, end, kind }));
// Two practice times a night with a game across both, a group on the field
// weekend mornings, and a second field that's closed all weekend.
const two = tree => {
  const fs = tree.fieldSched, s = fs.settings[F], nightly = day(['1700', '1830', 'practice'], ['1830', '2000', 'practice'], ['1730', '1945', 'game']);
  s.blocks = { 1: nightly, 2: nightly, 3: nightly, 4: nightly, 5: nightly, 6: day(['1000', '1130', 'practice'], ['1700', '1830', 'practice']) };
  s.holds = [{ day: 6, start: '0800', end: '1600', why: 'Brigade' }];
  fs.fields[G] = { live: true };
  fs.settings[G] = Object.assign(JSON.parse(JSON.stringify(s)), { holds: [], closedDays: [0, 6], closedNote: WHY });
  fs.teams[G] = { 'team-m': { name: 'Minors Red', division: 'Minors' } };
  fs.slots[G] = { '2027-05-05': { 1700: { team: 'team-m', kind: 'practice', mins: 90 } } };
};
const cell = (p, d) => p.text(`[data-dccell="${d}"]`);

checks('desk calendar', [
  ['a coach’s computer opens on their month, a phone on Home', async () => {
    const c = await openPage({ wide: true, db: two }), ph = await openPage({ db: two });
    assert.ok(c.q('.dcMonth'), 'month'); assert.match(c.text('.dcTitle h1'), /May 2027/); assert.ok(!ph.q('.dc') && ph.q('.ssMain-home'), 'phone');
    assert.deepStrictEqual(c.errors.concat(ph.errors), []); c.close(); ph.close();
  }],
  ['the board’s computer opens on every field, with the reason one is closed', async () => {
    const p = await openPage({ wide: true, who: 'board', db: two }); await p.wait(200);
    assert.strictEqual(p.qa('.dcAll tbody tr').length, 2); assert.match(p.text('.dcAll'), /Minors Red/); assert.match(p.text('.dcAll'), new RegExp(WHY)); assert.match(p.text('.dcAll'), /Brigade 8 AM–4 PM/);
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a green time books it, and the game across it goes away', async () => {
    const p = await openPage({ wide: true, db: two }); await p.tap('[data-dcmode="week"]');
    await p.tap(`[data-dcbook="${F}|2027-05-06/1700"]`); await p.tap('.ssSheet [data-do]'); await p.wait(200);
    assert.strictEqual(p.db().fieldSched.slots[F]['2027-05-06']['1700'].team, 'team-a'); assert.ok(p.q(`[data-tev="${F}|2027-05-06/1700"]`), 'drawn as theirs'); assert.ok(!p.q(`[data-dcbook="${F}|2027-05-06/1730"]`), 'no game over it');
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a game takes both practice times', async () => {
    const p = await openPage({ wide: true, db: t => { two(t); t.fieldSched.slots[F]['2027-05-06'] = { 1730: { team: 'team-b', kind: 'game', mins: 135, opp: 'Ashford' } }; } }); await p.tap('[data-dcmode="week"]');
    assert.ok(!p.q(`[data-dcbook^="${F}|2027-05-06/"]`), 'nothing left to book'); assert.ok(p.q(`[data-dcbook="${F}|2027-05-07/1700"]`), 'the next night is open'); p.close();
  }],
  ['hours another group has the field: said, and only those are off', async () => {
    const p = await openPage({ wide: true, db: two }); assert.match(cell(p, '2027-05-08'), /Brigade 8 AM–4 PM/); await p.tap('[data-dcmode="week"]');
    assert.ok(!p.q(`[data-dcbook="${F}|2027-05-08/1000"]`), 'morning'); assert.ok(p.q(`[data-dcbook="${F}|2027-05-08/1700"]`), 'evening'); assert.match(p.text('.dcWeek'), /8 AM–4 PM ?Brigade/); p.close();
  }],
  ['a phone says it too', async () => {
    const p = await openPage({ db: two }); await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-schside="field"]'); await p.tap('.ssWk [data-wkday="2027-05-08"]');
    assert.match(p.text('.ssSheet'), /8:00 AM – 4:00 PM ?Brigade has the field/); assert.ok(!p.q('[data-book="2027-05-08/1000"]') && p.q('[data-book="2027-05-08/1700"]')); p.close();
  }],
  ['someone else’s booking shows without a reload', async () => {
    const p = await openPage({ wide: true, db: two }); await p.tap('[data-dcmode="week"]'); assert.ok(p.q(`[data-dcbook="${F}|2027-05-07/1700"]`));
    await p.write(`fieldSched/slots/${F}/2027-05-07/1700`, { team: 'team-b', kind: 'practice', mins: 90 }); await p.refresh();
    assert.ok(!p.q(`[data-dcbook="${F}|2027-05-07/1700"]`)); assert.ok(p.q('.dcWeek'), 'still on the week'); p.close();
  }],
]);
