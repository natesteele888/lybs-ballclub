// Run: node tests/list-sync.test.js
// Two coaches on one team, each with their own copy: what js/list-sync.js
// keeps when both save. Made-up names only.
const assert = require('assert');
const win = {};
global.window = win;
const LS = require('../js/list-sync.js');
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('PASS ', name); };
const g = (id, more) => Object.assign({ id, opponent: 'Team ' + id }, more);

(async () => {
  await test('two phones each add a game: both stay', () => {
    const base = [g('a')], out = LS.merge(base, [g('a'), g('b')], [g('a'), g('c')]);
    assert.deepStrictEqual(out.map(x => x.id).sort(), ['a', 'b', 'c']);
  });
  await test('two coaches log different pitchers in the same game: both counts stay', () => {
    const base = [g('a')];
    const mine = [g('a', { pitchCounts: [{ id: 'p1', name: 'Ada A', pitches: 40 }] })];
    const theirs = [g('a', { pitchCounts: [{ id: 'p2', name: 'Gus C', pitches: 22 }], ourScore: 4 })];
    const out = LS.merge(base, mine, theirs)[0];
    assert.deepStrictEqual(out.pitchCounts.map(p => p.name).sort(), ['Ada A', 'Gus C']);
    assert.strictEqual(out.ourScore, 4);
  });
  await test('a stale phone saving one field leaves the rest of the game as it is now', () => {
    const out = LS.merge([g('a', { date: '2027-05-01' })], [g('a', { date: '2027-05-01', notes: 'white jerseys' })], [g('a', { date: '2027-05-09', status: 'postponed' })]);
    assert.deepStrictEqual(out, [g('a', { date: '2027-05-09', notes: 'white jerseys', status: 'postponed' })]);
  });
  await test('both changed the same field: the save being made now wins', () => {
    assert.strictEqual(LS.merge([g('a', { s: 1 })], [g('a', { s: 2 })], [g('a', { s: 3 })])[0].s, 2);
  });
  await test('a delete sticks; my own edit of something they deleted brings it back', () => {
    assert.deepStrictEqual(LS.merge([g('a'), g('b')], [g('a')], [g('a'), g('b')]).map(x => x.id), ['a']);
    assert.deepStrictEqual(LS.merge([g('a'), g('b')], [g('a'), g('b')], [g('a')]).map(x => x.id), ['a']);
    assert.deepStrictEqual(LS.merge([g('a'), g('b')], [g('a'), g('b', { ourScore: 5 })], [g('a')]).map(x => x.id), ['a', 'b']);
  });
  await test('the database dropping an empty list or a null is not a change', () => {
    assert.ok(LS.eq([{ id: 'a', slots: [], x: null }], [{ id: 'a' }]));
    assert.ok(LS.eq(null, []));
  });
  await test('only shared lists are merged; settings and RSVPs are left alone', () => {
    ['teams/majors-blue/schedule', 'teams/majors-blue/drills/ath', 'leagueEvents'].forEach(p => assert.ok(LS.SHARED_LIST.test(p), p));
    ['teams/majors-blue/rsvp/x', 'fieldSched/bookings', 'teams/majors-blue/scheduleX', 'shared/macLeagueStandings'].forEach(p => assert.ok(!LS.SHARED_LIST.test(p), p));
  });
  await test('a merge changes the screen\u2019s own list in place', () => {
    const mine = [g('a'), g('b')], first = mine[0];
    LS.applyInto(mine, [g('a', { ourScore: 3 }), g('c')]);
    assert.strictEqual(mine[0], first);
    assert.strictEqual(first.ourScore, 3);
    assert.deepStrictEqual(mine.map(x => x.id), ['a', 'c']);
  });
  await test('a save that fails takes the new item back out', async () => {
    const list = [g('a')];
    await assert.rejects(LS.addAndSave(list, g('b'), async () => { throw new Error('no signal'); }));
    assert.deepStrictEqual(list.map(x => x.id), ['a']);
  });
  await test('a phone left open reads again after 20 seconds, and keeps its copy with no signal', async () => {
    const real = Date.now; let t = 1e12, reads = 0, down = false;
    Date.now = () => t;
    win.dbGet = async () => { if (down) throw new Error('offline'); reads++; return [g('r' + reads)]; };
    const load = LS.loader({}, id => 'teams/' + id + '/schedule', LS.cleanList);
    assert.strictEqual((await load('x'))[0].id, 'r1');
    t += 5000; assert.strictEqual((await load('x'))[0].id, 'r1');
    t += 20000; assert.strictEqual((await load('x'))[0].id, 'r2');
    assert.strictEqual(load.oldSince('x'), 0, 'current');
    const got = t; down = true; t += 60000; assert.strictEqual((await load('x'))[0].id, 'r2');
    assert.strictEqual(load.oldSince('x'), got, 'says how old the copy is');
    down = false; t -= 3600e3; assert.strictEqual((await load('x'))[0].id, 'r3'); // clock set back
    assert.strictEqual(load.oldSince('x'), 0);
    Date.now = real;
  });
  console.log(`${n} passed`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
