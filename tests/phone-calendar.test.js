// Run: NODE_PATH=<node_modules with jsdom> node tests/phone-calendar.test.js
// "Add to my phone's calendar" has the team's times on all its fields, each
// at its own field, and leaves out a night the field is closed.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const T = { 'team-a': { name: '10U Red', division: '10U Softball' }, 'team-b': { name: '10U Green', division: '10U Softball' } };
checks('phone-calendar', [['both fields, no closed night', async () => {
  const p = await openPage({ db: d => {
    const f = d.fieldSched;
    f.fields['marshall-upper'] = { live: true, name: 'Marshall Upper Softball' };
    f.settings['marshall-upper'] = Object.assign({}, f.settings['fitz-softball']); f.teams['marshall-upper'] = T;
    f.settings['fitz-softball'] = Object.assign({}, f.settings['fitz-softball'], { blackouts: ['2027-05-05'] });
    f.slots['fitz-softball'] = { '2027-05-05': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } }, '2027-05-06': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } } };
    f.slots['marshall-upper'] = { '2027-05-07': { 1730: { team: 'team-b', kind: 'game', oppTeam: 'team-a' } } };
  } });
  await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="cal"]'); await p.tap('[data-ics]');
  const ev = p.saved[0].text.split('BEGIN:VEVENT').slice(1).map(e => ['DTSTART', 'SUMMARY', 'LOCATION'].map(k => (e.match(new RegExp(`${k}[^:]*:(.*)`)) || [])[1].trim()));
  const place = ev.map(e => e[2]);
  assert.deepStrictEqual(ev.map(e => e[0]), ['20270506T173000', '20270507T173000']);
  assert.ok(/Fitz/.test(place[0]) && /Marshall/.test(place[1]), place.join());
  assert.match(ev[1][1], /10U Green/);
}], ['a game that moved keeps its name in the file, so the phone moves it', async () => {
  const F = 'fitz-softball', p = await openPage({ db: d => { d.fieldSched.slots[F] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'game', opp: 'Ashford', at: 1 } } }; } });
  const uid = async () => { p.saved.length = 0; await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="cal"]'); await p.tap('[data-ics]'); const t = p.saved[0].text; return [t.match(/UID:(.*)/)[1].trim(), t.match(/DTSTART[^:]*:(.*)/)[1].trim()]; };
  const was = await uid();
  await p.w.FieldSchedule.api.moveGame({ field: F, key: '2027-05-06/1730' }, { field: F, key: '2027-05-11/1730' }, { teamId: 'team-a', isCoach: true, name: 'Pat' }, 'team-a'); await p.w.SimpleSchedule.reload(); await p.wait(80);
  const now = await uid(); assert.strictEqual(now[0], was[0]); assert.deepStrictEqual([was[1], now[1]], ['20270506T173000', '20270511T173000']); p.close();
}]]);
