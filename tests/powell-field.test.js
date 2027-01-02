// Run: NODE_PATH=<node_modules with jsdom> node tests/powell-field.test.js
// The baseball field at Marshall Park is Powell Field, the softball one is
// Marshall Softball Field (Jan 2 2027). A place typed the old way still finds
// the right one. Made-up teams only.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { openPage, checks } = require('./helpers/schedule-page');
const { phone, league, coach, F: LOW, T1 } = require('./helpers/pretend-phones');
const list = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/league-info.json'), 'utf8')).facilities;
const PLACES = { 'Powell Field': LOW, 'Powell Field, Marshall Park': LOW, 'powell': LOW, 'Marshall Park Baseball': LOW, 'Marshall Baseball': LOW, 'Marshall Park Baseball, Lunenburg': LOW,
  'Marshall Softball Field': 'marshall-upper', 'Marshall Softball Field, Marshall Park': 'marshall-upper', 'Marshall Park Softball': 'marshall-upper', 'Marshall Softball': 'marshall-upper',
  'Marshall Park': null, 'Marshall': null, 'McNally Park': 'mcnally', 'McNally': 'mcnally', 'Fitzgerald Park Softball': 'fitz-softball', 'Fitzgerald Park Baseball': 'fitz-baseball', 'Fitzgerald Field': null, 'Away field': null };
checks('powell-field', [
  ['the names, and every way a place is typed finds its own field', async () => {
    const p = await openPage(), D = p.w.FieldDirections, all = p.w.FieldSchedule.DEFAULT_FIELDS;
    assert.deepStrictEqual([all[LOW].name, all['marshall-upper'].name], ['Powell Field', 'Marshall Softball Field']);
    // As the league's database holds them: new names saved, and old names still saved.
    const as = (low, up) => Object.fromEntries(Object.keys(all).map(id => [id, { name: id === LOW ? low : id === 'marshall-upper' ? up : all[id].name, site: all[id].site }]));
    for (const fields of [as('Powell Field', 'Marshall Softball Field'), as('Marshall Park Baseball', 'Marshall Park Softball')]) {
      Object.keys(PLACES).filter(t => /Powell/i.test(fields[LOW].name) || !/powell/i.test(t)).forEach(t => assert.strictEqual(D._test.fieldFor(fields, t), PLACES[t], `${t} with ${fields[LOW].name}`));
    }
    p.close();
  }],
  ['each one shows its own address and diamond', async () => {
    const p = await openPage(), D = p.w.FieldDirections, at = (place, name) => { const f = D.facilityFor(list, place); return [f.name, D.diamondsAt(f, name || place).join()]; };
    for (const t of ['Powell Field', 'Powell Field, Marshall Park']) assert.deepStrictEqual(at(t), ['Powell Field', 'Baseball diamond, bases at 60 & 70']);
    for (const t of ['Marshall Softball Field', 'Marshall Softball Field, Marshall Park']) assert.deepStrictEqual(at(t), ['Marshall Park', 'Softball diamond, bases at 60']);
    p.close();
  }],
  ['a practice typed the old way and booked on Powell shows once', async () => {
    const D = '2027-05-04', same = ['Marshall Park Baseball', 'Marshall Park', 'marshall', 'Powell', 'Powell Field', 'Marshall lower', 'Marshall baseball field'], not = ['Marshall Park Softball', 'Marshall Softball Field', 'Marshall upper', 'McNally Park'];
    for (const [places, count] of [[same, 1], [not, 2]]) for (const location of places) {
      const db = league(); delete db.fieldSched.fields[LOW].name; // the app's own name for it
      const c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
      assert.strictEqual(await c.A.book(LOW, `${D}/1730`, T1, 90, '', coach), true); await s.practices();
      await s.P.saveItem(T1, { type: 'practice', date: D, time: '17:30', location });
      const x = await s.practices(); assert.strictEqual(x.cards.length, count, location);
      if (count === 1) assert.strictEqual(x.cards[0].place, 'Powell Field, Marshall Park');
    }
  }],
]);
