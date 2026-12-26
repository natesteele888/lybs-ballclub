// Run: NODE_PATH=<node_modules with jsdom> node tests/games-in-coaches.test.js
// The LYBS Team screens for games: add one, add an away one, move,
// postpone, cancel, take off. Made-up teams only.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', slots = p => p.db().fieldSched.slots[F] || {}, away = p => (p.db().fieldSched.away || {})['team-a'] || {};
const game = (d, k, more) => { const f = d.fieldSched, [day, t] = k.split('/'); f.slots[F][day] = { [t]: Object.assign({ team: 'team-a', kind: 'game', oppTeam: 'team-b', at: 1 }, more) }; f.nights = Object.assign(f.nights || {}, { [day]: { 'team-a': { f: F, t }, 'team-b': { f: F, t } } }); };
const wide = p => p.tap('[data-tab="week"]');
const field = async p => { await wide(p); if (p.q('[data-schside="field"]')) await p.tap('[data-schside="field"]'); };

checks('games in LYBS Team', [
  ['a coach adds a home game against a team from somewhere else', async () => {
    const p = await openPage(); await field(p); await p.tap('[data-wkday="2027-05-06"]'); await p.tap('.ssSheet [data-book]');
    assert.match(p.text('.ssSheet'), /Book this time.*Practice, or a game\?/); await p.type('#ssBookVs', '_other');
    assert.ok(!p.q('[data-vsother]').hidden); assert.ok(p.q('[data-lens]').hidden);
    await p.tap('.ssSheet [data-do]'); assert.match(p.toasts.pop(), /Type the other team/); await p.type('#ssBookOpp', 'Ashford'); await p.tap('.ssSheet [data-do]'); await p.wait(80);
    const x = slots(p)['2027-05-06']['1730']; assert.deepStrictEqual([x.team, x.kind, x.opp, !!x.id, !!x.mins], ['team-a', 'game', 'Ashford', true, false]);
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a team at its weekly limit can add a game there, not a third practice, board member or not', async () => {
    for (const who of ['coach', 'two']) {
      const prac = { team: 'team-a', kind: 'practice', mins: 90 }, p = await openPage({ who, db: d => { d.fieldSched.slots[F] = { '2027-05-03': { 1730: prac }, '2027-05-05': { 1730: prac } }; } });
      await field(p); await p.tap('[data-wkday="2027-05-07"]'); assert.match(p.text('.ssSheet'), /at your limit this week.*Add a game/); await p.tap('.ssSheet [data-book]');
      assert.ok(![...p.q('#ssBookVs').options].some(o => /Practice/.test(o.textContent))); await p.tap('.ssSheet [data-do]'); await p.wait(80);
      assert.match(p.toasts.pop(), /Pick who the game is against/); assert.ok(!slots(p)['2027-05-07'], who);
      await p.type('#ssBookVs', 'team-b'); await p.tap('.ssSheet [data-do]'); await p.wait(80); assert.strictEqual(slots(p)['2027-05-07']['1730'].kind, 'game'); p.close();
    }
  }],
  ['the board adds a game in a game-only time for a team it picks', async () => {
    const p = await openPage({ who: 'board', db: d => { d.fieldSched.settings[F].blocks[4] = [{ start: '1730', end: '1930', kind: 'game' }]; } });
    await field(p); await p.tap('[data-wkday="2027-05-06"]'); assert.match(p.text('.ssSheet'), /Kept for games.*Add a game/); await p.tap('.ssSheet [data-book]');
    assert.ok(p.q('[data-lens]').hidden, 'no practice lengths on a night kept for games'); await p.type('#ssBookTeam', 'team-b'); await p.type('#ssBookVs', 'team-a'); await p.tap('.ssSheet [data-do]'); await p.wait(80);
    assert.deepStrictEqual([slots(p)['2027-05-06']['1730'].team, slots(p)['2027-05-06']['1730'].oppTeam], ['team-b', 'team-a']); p.close();
  }],
  ['a coach adds an away game: no field booked, on My team, changed and taken off again', async () => {
    const p = await openPage(); await wide(p); if (p.q('[data-schside="team"]')) await p.tap('[data-schside="team"]'); await p.tap('[data-tmmode="list"]'); await p.tap('[data-addgame]');
    await p.type('#ssAwOpp', 'Ashford'); await p.tap('.ssSheet [data-do]'); assert.match(p.toasts.pop(), /Pick a date and a time/);
    await p.type('#ssAwDate', '2027-05-08'); await p.type('#ssAwTime', '10:00'); await p.type('#ssAwPlace', 'Ashford Common'); await p.tap('.ssSheet [data-do]'); await p.wait(80);
    const id = Object.keys(away(p))[0]; assert.deepStrictEqual([away(p)[id].opp, away(p)[id].t, away(p)[id].ha], ['Ashford', '1000', 'away']); assert.deepStrictEqual(slots(p), {});
    assert.match(p.text('.ssMain'), /@ Ashford.*10:00 AM/);
    await p.tap('[data-tev^="_away"]'); assert.match(p.text('.ssSheet'), /Away game.*@ Ashford.*10:00 AM.*Ashford Common/); await p.tap('[data-aw="change"]'); await p.wait(60);
    await p.tap('[data-gc="move"]'); await p.type('#ssAwDate', '2027-05-15'); await p.tap('[data-gc="save"]'); await p.wait(80); assert.strictEqual(away(p)[id].date, '2027-05-15');
    await p.tap('[data-tev^="_away"]'); await p.tap('[data-aw="change"]'); await p.wait(60); await p.tap('[data-gc="cancelled"]'); await p.wait(80); assert.strictEqual(away(p)[id].st, 'cancelled'); assert.match(p.text('.ssMain'), /Cancelled/);
    await p.tap('[data-tev^="_away"]'); await p.tap('[data-aw="change"]'); await p.wait(60); await p.tap('[data-gc="drop"]'); await p.wait(80); assert.deepStrictEqual(away(p), {});
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a rained-out game: postponed the morning after, then moved to an open time, same id', async () => {
    const p = await openPage({ now: '2027-05-05T08:00:00-04:00', db: d => { game(d, '2027-05-04/1730', { id: 'gx' }); game(d, '2027-05-11/1730', { id: 'gy' }); } });
    await wide(p); await p.tap('[data-tmmode="list"]'); await p.tap('[data-evpast="1"]'); await p.tap('[data-tev]'); await p.tap('[data-ev-change]'); await p.wait(60);
    await p.tap('[data-gc="postponed"]'); await p.wait(80); assert.strictEqual(slots(p)['2027-05-04']['1730'].st, 'postponed'); assert.match(p.text('.ssMain .evOff'), /Postponed/);
    await p.tap('[data-tev]'); assert.match(p.text('.ssSheet'), /Postponed\. No new time yet/); await p.tap('[data-ev-change]'); await p.wait(60); await p.tap('[data-gc="move"]');
    const times = [...p.q('#ssMvTime').options].map(o => o.value); assert.ok(times.includes('2027-05-12/1730') && !times.includes('2027-05-11/1730') && !times.some(k => k.startsWith('2027-05-08')), times.join());
    await p.type('#ssMvTime', '2027-05-12/1730'); await p.tap('[data-gc="save"]'); await p.wait(80);
    const m = slots(p)['2027-05-12']['1730']; assert.deepStrictEqual([m.id, m.oppTeam, m.st], ['gx', 'team-b', undefined]); assert.ok(!(slots(p)['2027-05-04'] || {})['1730']);
    assert.match(Object.values(p.db().fieldSched.inbox['team-b']).map(n => n.text).join('|'), /Your game at 10U Red moved to Wed May 12/); p.close();
  }],
  ['a team with every home game booked can still move one; an away game can’t become one more, and it says why', async () => {
    const more = d => { d.fieldSched.settings[F].homeGames = 1; game(d, '2027-05-06/1730', { id: 'g1' }); game(d, '2027-05-11/1730', { id: 'g2' }); d.fieldSched.away = { 'team-a': { ga: { date: '2027-05-15', t: '1000', opp: 'Ashford', ha: 'away', at: 1 } } }; };
    const p = await openPage({ db: more }); await wide(p); await p.tap('[data-tmmode="list"]'); await p.tap('[data-tev$="2027-05-06/1730"]'); await p.tap('[data-ev-change]'); await p.wait(60); await p.tap('[data-gc="move"]');
    assert.ok([...p.q('#ssMvTime').options].some(o => o.value === '2027-05-12/1730')); await p.tap('.ssSheet [data-close]');
    await p.tap('[data-tev^="_away"]'); await p.tap('[data-aw="change"]'); await p.wait(60); await p.tap('[data-gc="move"]'); await p.type('#ssMvWhere', F);
    assert.strictEqual(p.text('#ssMvTime'), 'All 1 home games here are booked'); assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['the visiting coach sees the game but can’t change it; neither can the home coach once the league locks it', async () => {
    let p = await openPage({ who: 'other', db: d => game(d, '2027-05-06/1730') }); await wide(p); await p.tap('[data-tmmode="list"]'); await p.tap('[data-tev]');
    assert.match(p.text('.ssSheet'), /Away game.*@ 10U Red/); assert.ok(!p.q('[data-ev-change]')); p.close();
    p = await openPage({ db: d => game(d, '2027-05-06/1730', { locked: true }) }); await wide(p); await p.tap('[data-tmmode="list"]'); await p.tap('[data-tev]');
    assert.match(p.text('.ssSheet'), /The league set this game/); assert.ok(!p.q('[data-ev-change]')); p.close();
  }],
  ['a team that isn’t on any field can still put its games in', async () => {
    const p = await openPage({ db: d => { delete d.fieldSched.teams[F]['team-a']; } }); assert.match(p.text('.ssMain'), /isn’t on a field in the app yet.*No games yet/);
    await p.tap('[data-addgame]'); await p.type('#ssAwOpp', 'Ashford'); await p.type('#ssAwDate', '2027-05-08'); await p.type('#ssAwTime', '10:00'); await p.type('#ssAwHa', 'home'); await p.tap('.ssSheet [data-do]'); await p.wait(80);
    assert.match(p.text('.evHero'), /vs Ashford/); await p.tap('[data-tev]'); assert.match(p.text('.ssSheet'), /Move or cancel/); assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['postponed and cancelled games stay out of the GameChanger files and don’t use up home games', async () => {
    const p = await openPage({ who: 'board', db: d => game(d, '2027-05-06/1730', { st: 'cancelled' }) }), T = p.w.FieldSchedule._test, st = await p.w.FieldSchedule.api.loadField(F);
    const r = T.seasonRows([{ fieldId: F, field: { name: 'Fitz' }, state: st }]); assert.strictEqual(r.games.length, 0); assert.match(T.offText(r.off), /postponed or cancelled: Thu May 6/);
    assert.strictEqual(T.gameCount(st.slots, 'team-a'), 0); p.close();
  }],
]);
