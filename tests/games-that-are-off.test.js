// Run: NODE_PATH=<node_modules with jsdom> node tests/games-that-are-off.test.js
// A postponed or cancelled game reads as off everywhere it's listed, and a
// field shows its own diamond, not the park's other one.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { openPage, checks } = require('./helpers/schedule-page');
const db = d => { d.fieldSched.slots['fitz-softball'] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'game', opp: 'Ashford', id: 'g1', st: 'postponed', at: 1 } }, '2027-05-07': { 1730: { team: 'team-a', kind: 'practice', mins: 90, at: 1 } } };
  d.fieldSched.away = { 'team-a': { a1: { date: '2027-05-08', t: '1000', opp: 'Shirley', place: 'Away field', ha: 'away', st: 'cancelled', at: 1 } } }; };
checks('games-that-are-off', [
  ['Home and the list cross them out and say why; a practice stays plain', async () => {
    const p = await openPage({ db });
    const struck = () => p.qa('.ssMain .evOff .evTitle').map(x => x.textContent.trim());
    assert.deepStrictEqual(struck(), ['vs Ashford', '@ Shirley']);
    await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-tmmode="list"]');
    assert.deepStrictEqual(struck(), ['vs Ashford', '@ Shirley']);
    assert.match(p.text('.ssMain'), /Postponed/); assert.match(p.text('.ssMain'), /Cancelled/);
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['each field at a park shows its own diamond', async () => {
    const p = await openPage(), D = p.w.FieldDirections;
    const list = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/league-info.json'), 'utf8')).facilities;
    const at = n => D.diamondsAt(D.facilityFor(list, n), n).join();
    assert.match(at('Marshall Park Softball'), /^Softball diamond/); assert.ok(!/Softball|Chestnut/.test(at('Marshall Park Baseball')));
    ['Powell Field', 'Marshall Park Baseball', 'Marshall Lower'].forEach(n => assert.match(at(n), /^Baseball diamond, bases at 60 & 70$/, n)); assert.match(at('Marshall Softball Field'), /^Softball diamond, bases at 60$/);
    assert.match(at('Fitzgerald Park Baseball'), /^Baseball diamond[^S]*$/); assert.match(at('McNally Park'), /Baseball/); p.close();
  }],
]);
