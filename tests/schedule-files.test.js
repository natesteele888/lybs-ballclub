// Run: NODE_PATH=<node_modules with jsdom> node tests/schedule-files.test.js
// The season's files: every game is in one of them, once, with the right
// team, place, day and time, home and away. Made-up teams only.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball';
const db = d => {
  const f = d.fieldSched, game = (day, more) => { f.slots[F][day] = { 1730: Object.assign({ team: 'team-a', kind: 'game', at: 1 }, more) }; };
  game('2027-05-04', { oppTeam: 'team-b' }); game('2027-05-05', { opp: 'Ashford', note: 'White shirts' }); game('2027-05-06', { oppTeam: 'team-b', st: 'postponed' });
  f.slots[F]['2027-05-07'] = { 1730: { team: 'team-b', kind: 'practice', mins: 90 } };
  f.away = { 'team-a': { g1: { date: '2027-05-08', t: '1000', opp: 'Ashford', place: 'Ashford Common, field 2', ha: 'away', at: 1 }, g2: { date: '2027-05-09', t: '1300', opp: 'Birchtown', place: '', ha: 'away', st: 'cancelled', at: 1 } },
    'minors-blue': { g3: { date: '2027-05-10', t: '1800', opp: 'Birchtown', place: 'The Common', ha: 'home', at: 1 } } }; // a team on no field here
};
const open = async o => { const p = await openPage(Object.assign({ who: 'board', db }, o)); await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="export"]'); await p.wait(120); return p; };
const file = async (p, sel) => { p.saved.length = 0; await p.tap(sel); await p.wait(120); return { name: p.saved[0].name, rows: p.saved[0].text.trim().split('\r\n') }; };
async function fieldTime(p, sel) { // the Field Time tab's copy, where the league website's file is
  const got = [], w = p.w, el = p.d.createElement('div'); p.d.body.appendChild(el); const B = w.Blob; w.Blob = function (x) { got.push(x.join('')); }; w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {}; const click = w.HTMLAnchorElement.prototype.click; w.HTMLAnchorElement.prototype.click = () => {};
  await w.FieldSchedule.render(el, { isBoard: true, name: 'Board Pretend' }); el.querySelector('[data-panel="export"]').click(); await p.wait(120);
  const text = el.textContent.replace(/\s+/g, ' '); el.querySelector(sel).click(); await p.wait(120); w.Blob = B; w.HTMLAnchorElement.prototype.click = click; el.remove(); return { text, rows: (got[0] || '').trim().split('\r\n') };
}
checks('schedule files', [
  ['games between two of our teams go in GameChanger’s file; the rest go in the other-towns list, away games too', async () => {
    const p = await open();
    assert.deepStrictEqual((await file(p, '[data-gcgames=""]')).rows, ['date,time,home,away,location,duration', '05/04/2027,5:30 PM,10U Red,10U Green,Fitzgerald Park Softball,120']);
    const o = await file(p, '[data-gcother=""]'); assert.strictEqual(o.name, 'other-town-games-all-teams.csv');
    assert.deepStrictEqual(o.rows, ['team,date,day,start,opponent,home or away,place,note', '10U Red,2027-05-05,Wed,5:30 PM,Ashford,home,Fitzgerald Park Softball,White shirts', '10U Red,2027-05-08,Sat,10:00 AM,Ashford,away,"Ashford Common, field 2",', `${p.w.TEAM_REGISTRY.teams['minors-blue'].name},2027-05-10,Mon,6:00 PM,Birchtown,home,The Common,`]);
    assert.strictEqual((await file(p, '[data-gcother="minors-blue"]')).rows.length, 2); assert.ok(p.q('[data-gcother="team-b"]').disabled);
    assert.match(p.text('.ssExport'), /3 games against other towns, here and away, aren’t in the first file/); assert.match(p.text('.ssExport'), /postponed or cancelled: Thu May 6 5:30 PM 10U Red game; Sun May 9 1:00 PM 10U Red game/);
    assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['the league website’s file has every game and practice that’s on', async () => {
    const p = await openPage({ who: 'board', db }), x = await fieldTime(p, '[data-dl-cb=""]');
    assert.strictEqual(x.rows.length, 6); assert.strictEqual(x.rows[4], '"Ashford Common, field 2",,05/08/2027,10:00 AM,11:30 AM,90,10U Red,,Ashford,10U Red at Ashford');
    assert.match(x.rows[5], /^The Common,,05\/10\/2027,6:00 PM,7:30 PM,90,/); assert.match(x.rows[2], /10U Red,,Ashford,10U Red vs Ashford$/);
    assert.match(x.text, /3 games against other towns/); assert.strictEqual((await fieldTime(p, '[data-dl-other=""]')).rows.length, 4);
    assert.strictEqual((await fieldTime(p, '[data-dl-cb="team-b"]')).rows.length, 3); assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['a field that’s switched off: neither page puts its games in a file, and both say so', async () => {
    const M = 'marshall-upper', off = d => { db(d); const f = d.fieldSched; f.fields[M] = { live: false, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = f.teams[F]; f.slots[M] = { '2027-05-03': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } }, '2027-05-12': { 1730: { team: 'team-a', kind: 'game', oppTeam: 'team-b' } }, '2027-05-13': { 1730: { team: 'team-b', kind: 'practice', mins: 90 } } }; };
    const say = /because Marshall Upper Softball is switched off: 1 game and 1 practice still to come\./, p = await open({ db: off });
    assert.match(p.text('.ssExport'), say); assert.strictEqual((await file(p, '[data-gcgames=""]')).rows.length, 2);
    const x = await fieldTime(p, '[data-dl-games=""]'); assert.match(x.text, say); assert.strictEqual(x.rows.length, 2); p.close();
  }],
  ['a file has the schedule as it is at the tap, not when the page was opened', async () => {
    const p = await open(), s = p.db().fieldSched.slots[F]['2027-05-04'][1730];
    await p.write(`fieldSched/slots/${F}/2027-05-04/1730`, null); await p.write(`fieldSched/slots/${F}/2027-05-11/1730`, s);
    assert.match((await file(p, '[data-gcgames=""]')).rows[1], /^05\/11\/2027/); p.close();
  }],
  ['two teams can’t take the same name, on one field or two', async () => {
    const p = await openPage(), A = p.w.FieldSchedule.api, me = { teamId: 'team-a', isCoach: true, name: 'Pat' };
    p.db(); await p.write(`fieldSched/teams/${F}/team-b/nick`, 'Pixies');
    assert.match(await A.renameTeam(F, 'team-a', 'pixies', me), /Another team is already 10U Softball pixies/); assert.ok(!p.db().fieldSched.teams[F]['team-a'].nick);
    assert.strictEqual(await A.renameTeam(F, 'team-a', 'River Cats', me), ''); assert.strictEqual(await A.renameTeam(F, 'team-a', 'River Cats', me), '', 'saving it again is fine');
    await p.write('fieldSched/teams/marshall-upper', { 'team-c': { name: '10U Gold', division: '10U Softball', nick: 'Sparks' } });
    assert.match(await A.renameTeam(F, 'team-a', 'Sparks', me), /Another team is already 10U Softball Sparks/); p.close();
  }],
]);
