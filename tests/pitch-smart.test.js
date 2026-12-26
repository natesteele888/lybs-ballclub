// Run: node tests/pitch-smart.test.js
// Who may pitch, checked against data/pitch-smart-rules.json with the real
// js/pitch-smart.js and js/util.js. A wrong "eligible" here puts a tired kid
// on the mound, so every case below was wrong or unknown before Dec 2026.
// Made-up names only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const RULES = JSON.parse(read('data/pitch-smart-rules.json'));

function load(fetchOk = true) {
  const win = { BUILD_V: 1, addEventListener() {} };
  const doc = { createElement: () => ({ set textContent(v) { this.innerHTML = String(v); } }), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
  const ctx = { window: win, document: doc, console, setTimeout, clearTimeout, Date, Intl, navigator: {}, location: { search: '', hash: '' }, localStorage: { getItem: () => null, setItem() {} }, fetch: async () => { if (!fetchOk) throw new Error('offline'); return { json: async () => RULES }; } };
  vm.createContext(ctx);
  // Page scripts read these as globals.
  vm.runInContext(read('js/util.js'), ctx); Object.assign(ctx, win);
  vm.runInContext(read('js/pitch-smart.js'), ctx);
  return win;
}
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('PASS ', name); };
const out = (d, p) => ({ date: d, pitches: p });

(async () => {
  const w = load(), P = w.PitchSmart; await P.ensureLoaded();
  const st = (days, on, div = 'Majors') => P.computeStatus(days, div, on);

  await test('every tier edge: days off, then back', () => {
    for (const div of Object.keys(RULES.divisions)) for (const t of RULES.divisions[div].tiers) for (const p of [t.min, Math.min(t.max, 120)]) {
      const back = `2027-05-${String(11 + t.restDays).padStart(2, '0')}`; // threw on the 10th
      assert.ok(st([out('2027-05-10', p)], back, div).eligible, `${div} ${p} back on ${back}`);
      for (let d = 10; d < 11 + t.restDays; d++) {
        const s = st([out('2027-05-10', p)], `2027-05-${d}`, div);
        assert.ok(!s.eligible && s.eligibleOn === back, `${div} ${p} out on the ${d}th, back ${s.eligibleOn}`);
      }
    }
  });
  await test('a doubleheader counts as one day: 15 and 15 is 30 and a day off', () => {
    const s = st([out('2027-05-10', 15), out('2027-05-10', 15)], '2027-05-11');
    assert.strictEqual(s.eligible, false); assert.strictEqual(s.eligibleOn, '2027-05-12'); assert.strictEqual(s.lastPitches, 30);
  });
  await test('two days running: the third day is out and the date given is a day he can really pitch', () => {
    const days = [out('2027-05-10', 10), out('2027-05-11', 10)], s = st(days, '2027-05-12');
    assert.strictEqual(s.eligibleOn, '2027-05-13'); assert.ok(st(days, '2027-05-13').eligible);
  });
  await test('an older big outing still counts after a small one', () => {
    assert.strictEqual(st([out('2027-05-10', 70), out('2027-05-12', 5)], '2027-05-13').eligibleOn, '2027-05-15');
  });
  await test('over the daily maximum is flagged', () => {
    assert.ok(st([out('2027-05-10', 86)], '2027-05-20').overMax); assert.ok(!st([out('2027-05-10', 85)], '2027-05-20').overMax);
  });
  await test('no table (Rookies, T-ball, softball): says it can\u2019t tell, never "eligible"', () => {
    ['Rookies', 'T-Ball', '10U Softball', undefined].forEach(d => { const s = P.computeStatus([out('2027-05-10', 60)], d, '2027-05-11'); assert.strictEqual(s.eligible, null); assert.ok(s.unknown && s.reason); });
  });
  await test('rules that didn\u2019t load: can\u2019t tell, and tried again next time', async () => {
    const off = load(false); await off.PitchSmart.ensureLoaded();
    assert.strictEqual(off.PitchSmart.computeStatus([out('2027-05-10', 80)], 'Majors', '2027-05-11').eligible, null);
  });
  await test('one kid typed three ways is one pitcher', () => {
    const games = [{ date: '2027-05-10', pitchCounts: [{ name: 'Jake T', pitches: 20 }] }, { date: '2027-05-11', pitchCounts: [{ name: 'jake t.', pitches: 20 }, { name: 'Jake Thornbury', pitches: 5 }] }];
    const by = P.appearancesByPitcher(games, [{ name: 'Jake T' }, { name: 'Ada A' }]);
    assert.deepStrictEqual(Object.keys(by), ['Jake T']); assert.strictEqual(by['Jake T'].length, 3);
  });
  await test('two kids who share a first name and initial stay two pitchers', () => {
    const games = [{ date: '2027-05-10', pitchCounts: [{ name: 'Jake Thornbury', pitches: 20 }, { name: 'Jake Tilden', pitches: 30 }] }];
    assert.strictEqual(Object.keys(P.appearancesByPitcher(games, [{ name: 'Jake Thornbury' }, { name: 'Jake Tilden' }])).length, 2);
  });
  await test('pitches from a rained-out start stay on the day they were thrown', () => {
    const by = P.appearancesByPitcher([{ date: '2027-05-20', pitchCounts: [{ name: 'Ada A', pitches: 40, on: '2027-05-10' }] }], []);
    assert.strictEqual(by['Ada A'][0].date, '2027-05-10');
  });
  await test('a recent game with no counts is called out; a rainout or an old one isn\u2019t', () => {
    const miss = P.gamesMissingCounts([{ date: '2027-05-10', opponent: 'A', ourScore: 1, oppScore: 2 }, { date: '2027-05-09', opponent: 'B' }, { date: '2027-05-09', opponent: 'C', status: 'postponed' }, { date: '2027-05-01', opponent: 'D', ourScore: 1, oppScore: 2 }, { date: '2027-05-10', opponent: 'E', ourScore: 1, oppScore: 1, pitchCounts: [{ name: 'Ada A', pitches: 9 }] }], '2027-05-11');
    assert.deepStrictEqual(miss.map(g => g.opponent), ['A', 'B']);
  });
  await test('times and days read the way people say them', () => {
    [['17:30', '5:30 PM'], ['5:30 PM', '5:30 PM'], ['5:30', '5:30 PM'], ['09:00', '9:00 AM'], ['9:00', '9:00 AM'], ['12:15 am', '12:15 AM'], ['6pm', '6:00 PM'], ['TBD', 'TBD'], ['', ''], ['25:00', '25:00']].forEach(([a, b]) => assert.strictEqual(w.fmtTime(a), b, a));
    [['5:30 PM', '17:30'], ['05:30', '05:30'], ['TBD', ''], ['12:00 PM', '12:00']].forEach(([a, b]) => assert.strictEqual(w.timeForInput(a), b, a));
    assert.ok(/^Tue, May 4/.test(w.fmtDay('2027-05-04'))); assert.strictEqual(w.fmtDay('soon'), 'soon');
  });
  await test('no signal: the list says how old its counts are, before anyone reads "Eligible"', async () => {
    const box = { innerHTML: '' }, games = [{ date: '2027-05-04', pitchCounts: [{ name: 'Ada A', pitches: 60 }] }];
    Object.assign(w, { dbGet: async () => { throw new Error('offline'); }, teamPath: (t, p2) => `teams/${t}/${p2}`, Schedule: { oldSince: () => 0 } });
    await P.renderOurEligibility(box, games, 'Majors', '2027-05-12', 'x'); assert.match(box.innerHTML, /Eligible/); assert.doesNotMatch(box.innerHTML, /No signal/);
    w.Schedule.oldSince = () => new Date('2027-05-04T21:00:00').getTime();
    await P.renderOurEligibility(box, games, 'Majors', '2027-05-12', 'x'); assert.match(box.innerHTML, /No signal\. These counts are from Tue, May 4, 9:00 PM[\s\S]*Eligible/);
  });
  console.log(`${n} passed`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
