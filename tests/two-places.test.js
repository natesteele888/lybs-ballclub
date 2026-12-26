// Run: NODE_PATH=<node_modules with jsdom> node tests/two-places.test.js
// A coach of two teams hears it before a time lands on top of another of
// theirs. A warning, not a stop: another coach may have that team.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper', prac = team => ({ team, kind: 'practice', mins: 90 });
const db = d => {
  const f = d.fieldSched;
  f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = { 'team-b': f.teams[F]['team-b'] };
  f.slots[M] = { '2027-05-06': { 1730: prac('team-b') } };
};
const at = (p, d) => ((p.db().fieldSched.slots[F][d] || {})[1730] || {}).team;
const book = async (p, d) => { await p.tap('.ssTabsBottom [data-tab="week"]'); if (p.q('[data-schside="field"]')) await p.tap('[data-schside="field"]'); if (p.q('[data-wkmode="week"]')) await p.tap('[data-wkmode="week"]'); await p.tap(`[data-wkday="${d}"]`); await p.tap('.ssSheet [data-book]'); };
checks('two-places', [
  ['says which team, when and where, and Go back books nothing', async () => {
    const p = await openPage({ who: 'two', db });
    await book(p, '2027-05-06'); await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /10U Green practice, Thu May 6, 5:30 .*7:00 .*at Marshall Upper Softball/);
    await p.tap('.ssClash ~ .ssSheetBtns [data-close]'); await p.wait(100);
    assert.strictEqual(at(p, '2027-05-06'), undefined);
    assert.ok(p.q('.ssSheet [data-do]'), 'the booking pop-up is still there');
    await p.tap('.ssSheet [data-do]'); await p.wait(100); await p.tap('[data-clash-go]'); await p.wait(150);
    assert.strictEqual(at(p, '2027-05-06'), 'team-a');
    p.close();
  }],
  ['a weekly booking checks every week', async () => {
    const p = await openPage({ who: 'two', db: d => { db(d); d.fieldSched.settings[F] = Object.assign({}, d.fieldSched.settings[F], { homeGames: 0 }); } });
    await book(p, '2027-05-06');
    const wk = p.q('[data-weekly]'); assert.ok(wk); wk.checked = true;
    await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /Thu May 6/);
    p.close();
  }],
  ['saying yes to a swap checks the time they’d get', async () => {
    const p = await openPage({ who: 'two', db: d => {
      db(d); d.fieldSched.teams[F]['team-c'] = { name: '10U Blue' };
      d.fieldSched.slots[F] = { '2027-05-06': { 1730: prac('team-c') }, '2027-05-07': { 1730: prac('team-a') } };
      d.fieldSched.requests = { [F]: { r1: { from: 'team-c', to: 'team-a', want: '2027-05-07/1730', give: '2027-05-06/1730', st: 'pending', at: 1 } } };
    } });
    await p.tap('.ssTabsBottom [data-tab="chat"]'); await p.tap('[data-accept]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /10U Green/); assert.strictEqual(at(p, '2027-05-06'), 'team-c');
    assert.ok(p.q('[data-decline]').disabled, 'No waits while Yes is being answered');
    const st = () => p.db().fieldSched.requests[F].r1.st;
    await p.tap('.ssSheet [data-close]'); assert.strictEqual(st(), 'pending'); assert.ok(!p.q('[data-decline]').disabled);
    await p.tap('[data-accept]'); await p.wait(100); await p.tap('[data-clash-go]'); await p.wait(150);
    assert.strictEqual(st(), 'accepted'); assert.strictEqual(at(p, '2027-05-06'), 'team-a');
    p.close();
  }],
  ['a game moved to their other field is checked too', async () => {
    const p = await openPage({ who: 'two', db: d => {
      db(d); const f = d.fieldSched; f.teams[M]['team-a'] = f.teams[F]['team-a']; f.slots[M] = {};
      f.slots[F] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'game', opp: 'Ashford', at: 1 } }, '2027-05-07': { 1730: prac('team-b') } };
    } });
    await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-tmmode="list"]'); await p.tap(`[data-tev="${F}|2027-05-06/1730"]`); await p.tap('[data-ev-change]'); await p.wait(80); await p.tap('[data-gc="move"]');
    await p.type('#ssMvWhere', M); await p.type('#ssMvTime', '2027-05-07/1730'); await p.tap('[data-gc="save"]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /10U Green practice, Fri May 7/); assert.strictEqual(at(p, '2027-05-06'), 'team-a');
    await p.tap('[data-clash-go]'); await p.wait(150); assert.strictEqual(p.db().fieldSched.slots[M]['2027-05-07'][1730].team, 'team-a'); assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a free night, a closed night and a one-team coach get no warning', async () => {
    let p = await openPage({ who: 'two', db });
    await book(p, '2027-05-07'); await p.tap('.ssSheet [data-do]'); await p.wait(150);
    assert.strictEqual(at(p, '2027-05-07'), 'team-a'); p.close();
    p = await openPage({ who: 'two', db: d => { db(d); d.fieldSched.settings[M] = Object.assign({}, d.fieldSched.settings[F], { blackouts: ['2027-05-06'] }); } });
    await book(p, '2027-05-06'); await p.tap('.ssSheet [data-do]'); await p.wait(150);
    assert.strictEqual(at(p, '2027-05-06'), 'team-a'); p.close();
    p = await openPage({ db });
    await book(p, '2027-05-06'); await p.tap('.ssSheet [data-do]'); await p.wait(150);
    assert.strictEqual(at(p, '2027-05-06'), 'team-a'); p.close();
  }],
  ['away games count, both ways round, for a coach of one team too', async () => {
    const away = (d, more) => { d.fieldSched.away = { 'team-a': { ga: Object.assign({ date: '2027-05-06', t: '1800', opp: 'Ashford', place: 'Ashford Common', ha: 'away', at: 1 }, more) } }; };
    let p = await openPage({ db: d => away(d) });
    await book(p, '2027-05-06'); await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /game, Thu May 6, 6:00 .*7:30 .*at Ashford Common/); assert.strictEqual(at(p, '2027-05-06'), undefined); p.close();
    p = await openPage({ db: d => away(d, { st: 'postponed' }) });
    await book(p, '2027-05-06'); await p.tap('.ssSheet [data-do]'); await p.wait(150);
    assert.strictEqual(at(p, '2027-05-06'), 'team-a', 'a postponed game is no clash'); p.close();
    // The other way: a practice is booked, then an away game goes on top of it.
    p = await openPage({ db: d => { d.fieldSched.slots[F] = { '2027-05-06': { 1730: prac('team-a') } }; } });
    const mine = () => (p.db().fieldSched.away || {})['team-a'] || {};
    await p.tap('.ssTabsBottom [data-tab="week"]'); await p.tap('[data-tmmode="list"]'); await p.tap('[data-addgame]');
    await p.type('#ssAwOpp', 'Ashford'); await p.type('#ssAwDate', '2027-05-06'); await p.type('#ssAwTime', '18:00'); await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /10U Red practice, Thu May 6/); assert.deepStrictEqual(mine(), {});
    await p.tap('[data-clash-go]'); await p.wait(150); const id = Object.keys(mine())[0]; assert.ok(id);
    // Its note can change without being asked again; its time can't.
    await p.tap('[data-tev^="_away"]'); await p.tap('[data-aw="edit"]'); await p.type('#ssAwNote', 'White jerseys'); await p.tap('.ssSheet [data-do]'); await p.wait(150);
    assert.strictEqual(mine()[id].note, 'White jerseys'); assert.ok(!p.q('.ssClash'));
    await p.tap('[data-tev^="_away"]'); await p.tap('[data-aw="change"]'); await p.wait(60); await p.tap('[data-gc="move"]'); await p.type('#ssAwTime', '17:45'); await p.tap('[data-gc="save"]'); await p.wait(100);
    assert.match(p.text('.ssClash'), /practice/); assert.ok(!/game/.test(p.text('.ssClash')), 'not a clash with itself'); await p.tap('[data-clash-go]'); await p.wait(150);
    assert.strictEqual(mine()[id].t, '1745'); assert.deepStrictEqual(p.errors, []); p.close();
  }],
]);
