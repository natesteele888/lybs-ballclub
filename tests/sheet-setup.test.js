// Run: node tests/sheet-setup.test.js
// Running the schedule by hand from the league Sheet (apps-script/
// practice-intake/Tabs.js): teams, fields, times and closed days typed in the
// Sheet reach the app, changes in the app reach the Sheet, and a slip in the
// Sheet never wipes a team or a booking. Made-up teams throughout.
const assert = require('assert');
const { sheetScript } = require('./helpers/sheet-script');

const copy = v => JSON.parse(JSON.stringify(v));
const nights = b => ({ 1: b, 2: b, 3: b, 4: b, 5: b });
function seed() {
  const base = { seasonStart: '2027-04-05', seasonEnd: '2027-06-04', gameStart: '2027-04-26', gameEnd: '2027-06-04', homeGames: 6, gameEarliest: '1730', practiceMin: 60, practiceMax: 90,
    practiceDoneEarly: '1915', practiceDoneLate: '2000', lateFrom: '2027-05-17', minPractices: 5, practicesPerWeek: 2, planTeams: 5 };
  return {
    fieldSched: {
      fields: { 'fitz-softball': { live: true }, mcnally: { live: true }, 'marshall-lower': { live: true } },
      settings: {
        'fitz-softball': Object.assign({}, base, { blocks: nights([{ start: '1730', end: '1930', kind: 'any' }]) }),
        // Two practices a night and a game that takes both.
        mcnally: Object.assign({}, base, { practiceDoneEarly: '2000', closedDays: [0, 6], closedNote: 'Brigade', blocks: nights([{ start: '1700', end: '1830', kind: 'practice' }, { start: '1730', end: '1945', kind: 'game' }, { start: '1830', end: '2000', kind: 'practice' }]) }),
        'marshall-lower': Object.assign({}, base, { blocks: { 6: [{ start: '0900', end: '1030', kind: 'practice' }, { start: '1630', end: '1800', kind: 'practice' }] }, holds: [{ day: 6, start: '0800', end: '1600', why: 'Brigade' }] }),
      },
      teams: {
        'fitz-softball': { red: { name: '10U Red', division: '10U Softball', color: '#111111', gcName: 'LYBS 10U Red' }, gold: { name: '8U team 1', division: '8U Softball', nick: 'Pixies', color: '#222222' } },
        mcnally: { blue: { name: 'Minors Blue', division: 'Minors', color: '#0000ff' }, black: { name: 'Minors Black', division: 'Minors', color: '#000000' } },
      },
      slots: { mcnally: { '2027-04-06': { 1700: { team: 'blue', kind: 'practice', mins: 90, at: 1 } } } },
    },
    access: { blue: { someone: 'coach' } },
  };
}
async function start(db, props) {
  const x = sheetScript({ db: db || seed(), today: '2027-04-01', props: Object.assign({ SHEET_SETUP: 'on' }, props) });
  x.ctx.setUpTabs();
  await x.run();
  return x;
}
// Nothing about the schedule changed in the app (its history may have).
const app = x => { const f = copy(x.db.fieldSched); delete f.log; delete f.inbox; delete f.rev; return f; };
const status = (x, tab, h, v) => (x.tab(tab).find(h, v) || {}).Status;

const tests = {
  async 'the first run only fills the Sheet in'() {
    const db = seed(), before = copy(db), x = await start(db);
    assert.deepStrictEqual(x.db, before, 'the database is untouched');
    assert(!x.calls.some(c => !c.startsWith('get')), 'reads only');
    assert.deepStrictEqual(x.ctx.errors, []);
    assert.deepStrictEqual(x.ss.getSheets().map(s => s.name).sort(), ['Book or cancel', 'Closed days', 'Coaches', 'Field times', 'Fields', 'Schedule', 'Start here', 'Teams']);
    assert.deepStrictEqual(x.tab('Teams').rows().map(r => [r.Team, r.Division, r.Field].join(' | ')), ['8U team 1 | 8U Softball | Fitzgerald Park Softball', '10U Red | 10U Softball | Fitzgerald Park Softball', 'Minors Black | Minors | McNally Park', 'Minors Blue | Minors | McNally Park']);
    assert.match(status(x, 'Teams', 'Team', '8U team 1'), /Its coach calls it 8U Softball Pixies/);
    const mc = x.tab('Field times').rows().filter(r => r.Field === 'McNally Park').map(r => [r.Days, r.Start, r.End, r.For].join(' | '));
    assert.deepStrictEqual(mc, ['Mon to Fri | 5:00 PM | 6:30 PM | Practice', 'Mon to Fri | 5:30 PM | 7:45 PM | Game', 'Mon to Fri | 6:30 PM | 8:00 PM | Practice']);
    assert(x.tab('Closed days').rows().some(r => r.Field === 'Marshall Park Baseball' && r.From === '8:00 AM' && r.Until === '4:00 PM' && r.Why === 'Brigade'));
    assert.strictEqual(x.tab('Fields').rows().length, 7, 'every league field');
    assert(x.tab('Schedule').rows().some(r => r.Team === 'Minors Blue' && r.Time === '5:00 PM'));
    // And the next run finds nothing to do.
    const writes = x.ss.getSheets().filter(s => s.name !== 'Start here').map(s => s.writes);
    await x.run();
    assert.deepStrictEqual(x.ss.getSheets().filter(s => s.name !== 'Start here').map(s => s.writes), writes, 'a quiet run writes nothing');
    assert(x.calls.filter(c => c === 'get fieldSched/slots').length <= 4, 'few reads');
  },
  async 'a listed time nobody can use says why'() {
    const x = await start();
    assert.match(x.tab('Field times').rows().find(r => r.Start === '9:00 AM' && r.Field === 'Marshall Park Baseball').Status, /nobody can book it: Brigade has the field then/);
    x.tab('Field times').add({ Field: 'Fitzgerald Park Softball', Days: 'Sat', Start: '6:00 PM', End: '9:00 PM', For: 'Game' });
    x.tab('Field times').add({ Field: 'mcnally', Days: 'Sat', Start: '9am', End: '10:30am', For: 'practice' });
    await x.run(); await x.run();
    assert.match(x.tab('Field times').rows().find(r => r.Start === '9:00 AM' && r.Field === 'McNally Park').Status, /the field is closed/);
    assert.match(x.tab('Field times').rows().find(r => r.Start === '6:00 PM').Status, /On the schedule|Added/);
  },
  async 'a new team reaches the app, and can book'() {
    const x = await start();
    x.tab('Teams').add({ Team: 'Minors Green', Division: 'minors', Field: 'McNally' });
    x.tab('Book or cancel').add({ 'Your team': 'Minors Green', 'Day or date': '4/6', 'Start time': '6:30 PM', Minutes: '90' });
    await x.run();
    const id = Object.keys(x.get('fieldSched/teams/mcnally')).find(k => /^minors-green-[a-z0-9]{4}$/.test(k));
    assert(id, 'an id of its own that no sign-in knows');
    assert.strictEqual(x.get(`fieldSched/teams/mcnally/${id}`).division, 'Minors', 'the league’s spelling');
    const row = x.tab('Teams').find('Team', 'Minors Green');
    assert.match(row.Status, /^Added 4\/1/); assert.strictEqual(row.Field, 'McNally Park');
    assert.strictEqual(x.get('fieldSched/slots/mcnally/2027-04-06/1830').team, id, 'booked in the same run');
    assert.deepStrictEqual(x.db.access, seed().access, 'nobody was let in');
    await x.run();
    assert.strictEqual(Object.keys(x.get('fieldSched/teams/mcnally')).length, 3, 'added once');
  },
  async 'a team row that isn’t right changes nothing and says why'() {
    const x = await start(), before = app(x), t = x.tab('Teams');
    t.add({ Team: 'Minors Red', Field: 'Mcnaly' }); t.add({ Team: 'minors blue', Field: 'McNally Park' }); t.add({ Team: 'Rookies 1' }); t.add({ Team: '???', Field: 'McNally Park' }); t.add({ Team: 'Marshall one', Field: 'Marshall' });
    await x.run();
    assert.deepStrictEqual(app(x), before);
    assert.match(status(x, 'Teams', 'Team', 'Minors Red'), /^Not added: there’s no field called “Mcnaly”/);
    assert.match(status(x, 'Teams', 'Team', 'minors blue'), /^Not added: minors blue is already a team \(row 5\)/);
    assert.strictEqual(status(x, 'Teams', 'Team', 'Rookies 1'), 'Waiting for “Field”.');
    assert.match(status(x, 'Teams', 'Team', '???'), /needs a name/);
    assert.match(status(x, 'Teams', 'Team', 'Marshall one'), /no field called “Marshall”/, 'two fields could be meant');
    t.type(t.find('Team', 'Minors Red').r, { Field: 'McNally Park' });
    await x.run();
    assert.match(status(x, 'Teams', 'Team', 'Minors Red'), /^Added/, 'fixed, it goes in');
  },
  async 'a new spelling of a division goes in, with a word about it'() {
    const x = await start();
    x.tab('Teams').add({ Team: 'Minors Gray', Division: 'Minros', Field: 'McNally Park' });
    await x.run();
    assert.match(status(x, 'Teams', 'Team', 'Minors Gray'), /“Minros” is a new division\. If that’s a typo, fix it here/);
    x.tab('Teams').type(x.tab('Teams').find('Team', 'Minors Gray').r, { Division: 'Minors' });
    await x.run();
    assert.match(status(x, 'Teams', 'Team', 'Minors Gray'), /^Changed/);
  },
  async 'renaming keeps the team, its bookings and its other details'() {
    const x = await start(), t = x.tab('Teams');
    t.type(t.find('Team', 'Minors Blue').r, { Team: 'Minors Royal' });
    t.type(t.find('Team', '10U Red').r, { Team: '10U Scarlet' });
    await x.run();
    assert.strictEqual(x.get('fieldSched/teams/mcnally/blue').name, 'Minors Royal');
    assert.strictEqual(x.get('fieldSched/slots/mcnally/2027-04-06/1700').team, 'blue');
    assert.strictEqual(x.get('fieldSched/teams/fitz-softball/red').gcName, 'LYBS 10U Red');
    assert(x.tab('Schedule').rows().some(r => r.Team === 'Minors Royal'), 'the hard copy says so too');
    t.type(t.find('Team', 'Minors Royal').r, { Team: 'Minors Black' });
    await x.run();
    assert.match(t.rows().find(r => r.Team === 'Minors Black' && /Not changed/.test(r.Status)).Status, /already a team at McNally Park/);
    assert.strictEqual(x.get('fieldSched/teams/mcnally/blue').name, 'Minors Royal');
  },
  async 'deleted rows, blanked rows, a cleared tab and a deleted tab wipe nothing'() {
    const x = await start(), before = app(x), names = () => x.tab('Teams').rows().map(r => r.Team).filter(Boolean).sort(), all = names();
    x.tab('Teams').sh.del(3);
    await x.run(); assert.deepStrictEqual(app(x), before); assert.deepStrictEqual(names(), all, 'the deleted row is back');
    x.tab('Teams').type(2, { Team: '', Division: '', Field: '' });
    await x.run(); assert.deepStrictEqual(app(x), before); assert.deepStrictEqual(names(), all, 'so is the blanked one');
    x.tab('Teams').type(3, { Team: '' });
    await x.run(); assert.deepStrictEqual(app(x), before); assert.deepStrictEqual(names(), all); assert.match(x.tab('Teams').rows()[1].Status, /A blank doesn’t change anything/);
    for (const n of ['Teams', 'Fields', 'Field times', 'Closed days']) {
      const kept = x.tab(n).rows().length; x.tab(n).sh.rows.splice(1);
      await x.run(); assert.deepStrictEqual(app(x), before, n); assert.strictEqual(x.tab(n).rows().length, kept, `${n} filled in again`);
      x.ss.drop(n);
      await x.run(); assert.deepStrictEqual(app(x), before, n); assert.strictEqual(x.tab(n).rows().length, kept, `${n} made again`);
    }
    assert.deepStrictEqual(x.ctx.errors, []);
  },
  async 'a missing heading stops that tab only'() {
    const x = await start(), before = app(x);
    x.tab('Teams').sh.rows[0][1] = 'Div';
    x.tab('Closed days').add({ Field: 'McNally Park', 'Day or date': '5/12', Why: 'Town event' });
    await x.run();
    const heres = x.ss.getSheetByName('Start here').rows.map(r => r.join(' ')).join('\n');
    assert.match(heres, /Teams: the heading “Division” is missing from row 1/);
    assert.deepStrictEqual(x.db.fieldSched.teams, before.teams);
    assert.deepStrictEqual(Object.values(x.get('fieldSched/settings/mcnally/blackouts')), ['2027-05-12'], 'the other tab still worked');
    x.tab('Teams').sh.rows[0][1] = 'Division';
    await x.run();
    assert.match(x.ss.getSheetByName('Start here').rows.map(r => r.join(' ')).join('\n'), /Needs fixing Nothing/);
  },
  async 'sorting and extra columns are fine; a copied row is a new team'() {
    const x = await start(), before = app(x), t = x.tab('Teams');
    const body = t.sh.rows.splice(1).reverse(); t.sh.rows.push(...body);
    t.sh.rows[0].push('My notes'); t.sh.rows[1][6] = 'call Sunday';
    await x.run();
    assert.deepStrictEqual(app(x), before); assert.strictEqual(t.rows()[0]['My notes'], 'call Sunday');
    const r = t.copyRow(t.find('Team', 'Minors Blue').r); t.type(r, { Team: 'Minors White' });
    await x.run();
    assert.strictEqual(x.get('fieldSched/teams/mcnally/blue').name, 'Minors Blue', 'the one it was copied from is itself');
    assert(Object.values(x.get('fieldSched/teams/mcnally')).some(z => z.name === 'Minors White'));
    const c = t.copyRow(t.find('Team', 'Minors Black').r);
    await x.run();
    assert.match(t.rows().find(z => z.r === c).Status, /already a team/);
    assert.strictEqual(Object.keys(x.get('fieldSched/teams/mcnally')).length, 3);
  },
  async 'a team comes off only on a Yes, never with something booked, and goes back whole'() {
    const x = await start(), t = x.tab('Teams');
    t.rows().forEach(r => t.type(r.r, { 'Take off?': 'Yes' })); // a Yes dragged down the whole column
    await x.run();
    assert(x.get('fieldSched/teams/mcnally/blue'), 'booked, so it stays');
    assert.match(status(x, 'Teams', 'Team', 'Minors Blue'), /^Not taken off: it has 1 booked time \(Minors Blue 4\/6 5:00 PM\)\. Cancel it first/);
    assert.deepStrictEqual(x.db.fieldSched.slots, seed().fieldSched.slots);
    assert(!x.get('fieldSched/teams/fitz-softball/red'));
    assert.match(status(x, 'Teams', 'Team', '10U Red'), /^Taken off 4\/1\. Clear the Yes to put it back/);
    await x.run();
    t.rows().forEach(r => t.type(r.r, { 'Take off?': '' }));
    await x.run();
    const want = seed().fieldSched.teams;
    assert.deepStrictEqual(app(x).teams, want, 'every one back, same id, coach’s name and GameChanger name too');
    await x.run(); assert.strictEqual(status(x, 'Teams', 'Team', 'Minors Blue'), 'On the schedule.');
  },
  async 'moving a team to another field waits for its bookings'() {
    const x = await start(), t = x.tab('Teams');
    t.type(t.find('Team', 'Minors Blue').r, { Field: 'Marshall Park Baseball' }); t.type(t.find('Team', 'Minors Black').r, { Field: 'Marshall Park Baseball' });
    await x.run();
    assert.match(status(x, 'Teams', 'Team', 'Minors Blue'), /^Not changed: it has 1 booked time at McNally Park/);
    assert(x.get('fieldSched/teams/marshall-lower/black') && !x.get('fieldSched/teams/mcnally/black'));
  },
  async 'changes made in the app come to the Sheet; changed in both, the Sheet wins and says so'() {
    const x = await start();
    x.set('fieldSched/teams/mcnally/black/name', 'Minors Onyx'); x.set('fieldSched/teams/mcnally/new1', { name: 'Minors 3', division: 'Minors' }); x.set('fieldSched/teams/fitz-softball/red', null);
    x.set('fieldSched/teams/mcnally/blue/name', 'Minors Navy'); x.tab('Teams').type(x.tab('Teams').find('Team', 'Minors Blue').r, { Team: 'Minors Royal' });
    x.set('fieldSched/settings/mcnally/blocks/1', [{ start: '1700', end: '1830', kind: 'practice' }]);
    await x.run();
    assert.match(status(x, 'Teams', 'Team', 'Minors Onyx'), /Updated 4\/1 from LYBS Team/);
    assert(x.tab('Teams').find('Team', 'Minors 3'));
    const red = x.tab('Teams').find('Team', '10U Red');
    assert.strictEqual(red['Take off?'], 'Yes'); assert.match(red.Status, /Taken off in LYBS Team/);
    assert.strictEqual(x.get('fieldSched/teams/mcnally/blue').name, 'Minors Royal');
    assert.match(status(x, 'Teams', 'Team', 'Minors Royal'), /Changed 4\/1\. LYBS Team had “Minors Navy, Minors, McNally Park”/);
    assert.strictEqual(x.tab('Field times').rows().find(r => r.Field === 'McNally Park' && r.For === 'Game').Days, 'Tue to Fri');
    x.set('fieldSched/teams/fitz-softball/red', { name: '10U Red', division: '10U Softball' });
    await x.run();
    assert.strictEqual(x.tab('Teams').find('Team', '10U Red')['Take off?'], '', 'put back in the app');
  },
  async 'field times: added, changed, and never out from under a booking'() {
    const x = await start(), t = x.tab('Field times'), days = f => x.get(`fieldSched/settings/${f}/blocks`), row = (f, s) => t.rows().find(r => r.Field === f && r.Start === s);
    t.add({ Field: 'Fitzgerald Park Softball', Days: 'Sat, Sun', Start: '9:00 AM', End: '10:30 AM', For: 'Practice' });
    t.type(row('McNally Park', '5:00 PM').r, { Start: '4:30 PM' });
    t.type(row('McNally Park', '6:30 PM').r, { 'Take off?': 'Yes' });
    await x.run();
    assert.deepStrictEqual(copy(Object.values(days('fitz-softball')[6])), [{ start: '0900', end: '1030', kind: 'practice' }]);
    assert.match(row('McNally Park', '4:30 PM').Status, /^Not changed: 1 booked time would lose its spot \(Minors Blue 4\/6 5:00 PM\)/);
    assert(Object.values(days('mcnally')[2]).some(b => b.start === '1700'));
    assert(!Object.values(days('mcnally')[2]).some(b => b.start === '1830'));
    assert.match(row('McNally Park', '6:30 PM').Status, /^Taken off/);
    t.type(row('McNally Park', '6:30 PM').r, { 'Take off?': '' });
    await x.run();
    assert(Object.values(days('mcnally')[2]).some(b => b.start === '1830'), 'and back on');
    // Wrong ones
    const before = app(x), bad = { a: ['Moonday', '5:00 PM', '6:00 PM', /can’t read the days/], b: ['Mon', '9:30', '11 AM', /morning or night/], c: ['Mon', '7:00 PM', '6:00 PM', /end is before the start/], d: ['Mon', '5:30 PM', '6:30 PM', /already has a time starting at 5:30 PM/], e: ['Tue', 'soon', '6:00 PM', /can’t read the time/] };
    const at = Object.keys(bad).map(k => t.add({ Field: 'McNally Park', Days: bad[k][0], Start: bad[k][1], End: bad[k][2], For: 'Practice' }));
    await x.run();
    Object.keys(bad).forEach((k, i) => assert.match(t.rows().find(r => r.r === at[i]).Status, bad[k][3]));
    assert.deepStrictEqual(app(x), before);
  },
  async 'the last time on a field can’t be taken off'() {
    const x = await start(), t = x.tab('Field times');
    t.rows().filter(r => r.Field === 'Fitzgerald Park Softball').forEach(r => t.type(r.r, { 'Take off?': 'Yes' }));
    await x.run();
    assert.match(t.rows().find(r => r.Field === 'Fitzgerald Park Softball').Status, /only time.*“On\?” on the Fields tab/);
    assert(x.get('fieldSched/settings/fitz-softball/blocks/1'));
  },
  async 'closing a night with bookings waits for a yes, then tells the teams; the booking stays'() {
    const x = await start(), c = x.tab('Closed days');
    const r = c.add({ Field: 'All fields', 'Day or date': '4/6', Why: 'Rain' });
    await x.run();
    assert.match(c.rows().find(z => z.r === r).Status, /^1 booked time on the fields then.*Type yes in this cell to go ahead/);
    assert(!x.get('fieldSched/settings/mcnally/blackouts') && !x.get('fieldSched/settings/fitz-softball/blackouts'), 'nothing closed yet');
    await x.run(); assert(!x.get('fieldSched/settings/mcnally/blackouts'), 'still waiting');
    c.type(r, { Status: 'yes' });
    await x.run();
    ['mcnally', 'fitz-softball', 'marshall-lower'].forEach(f => assert.deepStrictEqual(Object.values(x.get(`fieldSched/settings/${f}/blackouts`)), ['2027-04-06']));
    assert.strictEqual(c.rows().filter(z => z['Day or date'] === '4/6/2027').length, 3, 'a row for each field');
    assert(x.get('fieldSched/slots/mcnally/2027-04-06/1700'), 'the booking is still there');
    assert(Object.values(x.get('fieldSched/inbox/blue')).some(n => /McNally Park is closed.*needs a new time/.test(n.text)));
    assert.strictEqual(x.get('fieldSched/settings/mcnally/closedNote'), 'Brigade', 'the weekend’s reason isn’t taken over');
    assert(x.tab('Schedule').rows().some(z => /field closed, needs a new time/.test(z.What)));
    c.type(c.rows().find(z => z.Field === 'McNally Park' && z['Day or date'] === '4/6/2027').r, { 'Take off?': 'Yes' });
    await x.run();
    assert(!x.get('fieldSched/settings/mcnally/blackouts') && x.get('fieldSched/settings/fitz-softball/blackouts'), 'one opened again on its own');
  },
  async 'closed days that can’t be read, and hours someone else has'() {
    const x = await start(), before = app(x), c = x.tab('Closed days');
    const at = [['McNally Park', '4/31', '', ''], ['McNally Park', '3/1', '', ''], ['McNally Park', '5/12', '5 PM', '6 PM'], ['McNally Park', 'Tue', '4 PM', '6 PM'], ['McNally Park', 'Mon to Fri', '', '']].map(v => c.add({ Field: v[0], 'Day or date': v[1], From: v[2], Until: v[3] }));
    await x.run();
    const st = at.map(r => c.rows().find(z => z.r === r).Status);
    assert.match(st[0], /can’t read “4\/31”/); assert.match(st[1], /has passed/); assert.match(st[2], /only be closed every week/); assert.match(st[3], /1 booked time in those hours/); assert.match(st[4], /one day to a row/);
    assert.deepStrictEqual(app(x), before);
    c.add({ Field: 'Fitzgerald Park Softball', 'Day or date': 'Tuesdays', From: '5:30 PM', Until: '6:30 PM', Why: 'Town rec' });
    await x.run();
    assert.deepStrictEqual(copy(Object.values(x.get('fieldSched/settings/fitz-softball/holds'))), [{ day: 2, start: '1730', end: '1830', why: 'Town rec' }]);
    assert.match(x.tab('Field times').rows().find(r => r.Field === 'Fitzgerald Park Softball').Status, /On the schedule|nobody can book Tue/);
    await x.run();
    assert.match(x.tab('Field times').rows().find(r => r.Field === 'Fitzgerald Park Softball').Status, /nobody can book Tue: Town rec has the field then/);
  },
  async 'season dates and limits; a field with bookings goes off only on a yes'() {
    const x = await start(), t = x.tab('Fields'), r = t.find('Field', 'McNally Park').r;
    t.type(r, { 'Last day': '6/18', 'Practices a week per team': '3' });
    t.type(t.find('Field', 'Fitzgerald Park Softball').r, { 'First practice': 'soon' });
    await x.run();
    assert.strictEqual(x.get('fieldSched/settings/mcnally/seasonEnd'), '2027-06-18'); assert.strictEqual(x.get('fieldSched/settings/mcnally/practicesPerWeek'), 3);
    assert.strictEqual(t.find('Field', 'McNally Park')['Last day'], '6/18/2027');
    assert.match(status(x, 'Fields', 'Field', 'Fitzgerald Park Softball'), /^Not changed: can’t read “soon” under First practice/);
    assert.strictEqual(x.get('fieldSched/settings/fitz-softball/seasonStart'), '2027-04-05');
    t.type(r, { 'On?': 'No' });
    await x.run();
    assert.match(status(x, 'Fields', 'Field', 'McNally Park'), /hides 1 booked time.*Type yes/); assert.strictEqual(x.get('fieldSched/fields/mcnally/live'), true);
    t.type(r, { Status: 'Yes' });
    await x.run();
    assert.strictEqual(x.get('fieldSched/fields/mcnally/live'), false); assert(x.get('fieldSched/slots/mcnally/2027-04-06/1700'));
    assert(x.get('fieldSched/settings/mcnally/blocks/1'), 'its times are kept');
  },
  async 'games and cancelling from the Sheet'() {
    const x = await start(), b = x.tab('Book or cancel'), st = r => b.rows().find(z => z.r === r)['Status (filled in for you)'];
    const g = b.add({ 'Your team': 'Minors Black', What: 'Game', 'Day or date': '5/4', 'Start time': '5:30 PM', Playing: 'Minors Blue' });
    const o = b.add({ 'Your team': 'Minors Blue', What: 'game', 'Day or date': 'May 5', 'Start time': '5:30', Playing: 'Townsend' });
    const w = b.add({ 'Your team': 'Minors Blue', What: 'Game', 'Day or date': '5/11', 'Start time': '5:30 PM' });
    const e = b.add({ 'Your team': 'Minors Blue', What: 'Game', 'Day or date': '4/7', 'Start time': '5:30 PM', Playing: 'Townsend' });
    const y = b.add({ 'Your team': 'Minors Blue', 'Day or date': '4/31', 'Start time': '5:00 PM' });
    const z = b.add({ 'Your team': 'Minors Blue', What: 'Swap', 'Day or date': '4/13', 'Start time': '5:00 PM' });
    await x.run();
    assert.match(st(g), /^Booked: Tue May 4 at 5:30 PM, Minors Black vs Minors Blue\./);
    assert.deepStrictEqual(copy(x.get('fieldSched/nights/2027-05-04')), { black: { f: 'mcnally', t: '1730' }, blue: { f: 'mcnally', t: '1730' } });
    assert.match(st(o), /Minors Blue vs Townsend \(not one of our teams on this field\)/);
    assert.strictEqual(st(w), 'Waiting for who they’re playing.');
    assert.match(st(e), /^Not booked: Wed Apr 7 at 5:30 PM \(Home games are|^Not booked: Wed Apr 7/);
    assert.match(st(y), /isn’t a real date/); assert.match(st(z), /isn’t one of the choices/);
    b.type(w, { Playing: 'Shirley' });
    await x.run(); assert.match(st(w), /^Booked/, 'finished, it books');
    // The overlap fix: a practice can't go in during a game, nor a game over a practice.
    const p = b.add({ 'Your team': 'Minors Black', 'Day or date': '5/5', 'Start time': '5:00 PM', Minutes: '90' }), q = b.add({ 'Your team': 'Minors Black', 'Day or date': '5/5', 'Start time': '6:30 PM' });
    const c = b.add({ 'Your team': 'Minors Black', What: 'Cancel', 'Day or date': '5/4' });
    await x.run();
    assert.match(st(p), /^Not booked: .*has the field 5:30 PM–7:45 PM that day/); assert.match(st(q), /^Not booked/);
    assert(!x.get('fieldSched/slots/mcnally/2027-05-05/1700') && !x.get('fieldSched/slots/mcnally/2027-05-05/1830'));
    assert.match(st(c), /^Cancelled: Tue May 4 at 5:30 PM/); assert(!x.get('fieldSched/slots/mcnally/2027-05-04') && !x.get('fieldSched/nights/2027-05-04'));
    assert(Object.values(x.get('fieldSched/inbox/black')).some(n => /The league cleared your/.test(n.text)), 'the team hears');
  },
  async 'two people at the same second can’t both have the field'() {
    const x = await start(), b = x.tab('Book or cancel');
    const r = b.add({ 'Your team': 'Minors Black', 'Day or date': '5/5', 'Start time': '5:00 PM', Minutes: '90' });
    // The app books a game over those hours just as the script saves.
    x.hooks.before = (m, p) => { if (m === 'put' && p === 'fieldSched/slots/mcnally/2027-05-05/1700') { x.set('fieldSched/slots/mcnally/2027-05-05/1730', { team: 'blue', kind: 'game', opp: 'Townsend', at: 5 }); x.set('fieldSched/rev/mcnally/2027-05-05', 1); } };
    await x.run(); x.hooks.before = null;
    assert.deepStrictEqual(Object.keys(x.get('fieldSched/slots/mcnally/2027-05-05')), ['1730'], 'the game keeps it');
    assert.match(b.rows().find(z => z.r === r)['Status (filled in for you)'], /^Not booked/, 'and the row doesn’t say booked');
  },
  async 'a slip on the booking tab'() {
    const x = await start(), b = x.tab('Book or cancel'), S = 'Status (filled in for you)', st = r => b.rows().find(z => z.r === r)[S];
    const r = b.add({ 'Your team': 'Minors Black', 'Day or date': 'Thursdays', 'Start time': '5:00 PM', Minutes: '90' });
    await x.run(); assert.match(st(r), /^Booked: Thursdays at 5:00 PM/);
    const booked = copy(x.db.fieldSched.slots);
    b.type(r, { 'Day or date': 'Fridays' }); await x.run();
    assert.match(st(r), /This row was done before it was changed.*add a Cancel row/); assert.deepStrictEqual(x.db.fieldSched.slots, booked);
    b.sh.del(r); await x.run(); assert.deepStrictEqual(x.db.fieldSched.slots, booked, 'deleting a row cancels nothing');
    const c = b.add({ 'Your team': 'Minors Black', What: 'Cancel', 'Day or date': 'Thursdays' });
    await x.run(); assert.match(st(c), /^That’s \d+ times.*Type yes in this cell to cancel them all/); assert.deepStrictEqual(x.db.fieldSched.slots, booked);
    await x.run(); assert.deepStrictEqual(x.db.fieldSched.slots, booked, 'waits');
    b.type(c, { [S]: 'yes' }); await x.run();
    assert.match(st(c), /^Cancelled/); assert.deepStrictEqual(app(x).slots, seed().fieldSched.slots);
    // A finished row copied whole and edited is a new row.
    const a = b.add({ 'Your team': 'Minors Black', 'Day or date': '4/8', 'Start time': '5:00 PM', Minutes: '90' }); await x.run();
    const d = b.copyRow(a); b.type(d, { 'Day or date': '4/9' }); await x.run();
    assert.match(st(d), /^Booked: Fri Apr 9/); assert.match(st(a), /^Booked: Thu Apr 8/);
    x.set('fieldSched/slots/mcnally/2027-04-08/1700/locked', true);
    const l = b.add({ 'Your team': 'Minors Black', What: 'Cancel', 'Day or date': '4/8' }); await x.run();
    assert.match(st(l), /^Not cancelled: .*locked/); assert(x.get('fieldSched/slots/mcnally/2027-04-08/1700'));
  },
  async 'nights a team can’t do, and can again'() {
    const x = await start(), b = x.tab('Book or cancel');
    b.add({ 'Your team': 'Minors Blue', What: 'Can’t do', 'Day or date': 'Wednesdays' }); await x.run();
    assert.strictEqual(x.get('fieldSched/unavail/blue/days/3'), true);
    b.add({ 'Your team': 'Minors Blue', What: 'Can do', 'Day or date': 'Wed' }); await x.run();
    assert(!x.get('fieldSched/unavail/blue/days'));
  },
  async 'the database being down changes nothing in the Sheet or the app'() {
    const x = await start(), before = app(x), rows = copy(x.tab('Teams').sh.rows);
    x.tab('Teams').add({ Team: 'Minors Green', Field: 'McNally Park' });
    x.hooks.down = true;
    await assert.rejects(x.run()); x.hooks.down = false;
    assert.deepStrictEqual(app(x), before); assert.deepStrictEqual(x.tab('Teams').sh.rows.slice(0, rows.length), rows);
    assert.match(x.ss.getSheetByName('Start here').rows.map(r => r.join(' ')).join('\n'), /tried again|try again/);
    await x.run(); assert.match(status(x, 'Teams', 'Team', 'Minors Green'), /^Added/);
  },
  async 'switched off, the new tabs are never touched'() {
    const x = await start(seed(), { SHEET_SETUP: '' }), before = app(x);
    assert.strictEqual(x.tab('Teams').rows().length, 0);
    x.tab('Teams').add({ Team: 'Minors Green', Field: 'McNally Park' });
    await x.run(); assert.deepStrictEqual(app(x), before); assert.strictEqual(x.tab('Teams').rows()[0].Status, '');
  },
  async 'the league’s tabs are locked, the booking tab is open, and the old empty tab becomes it'() {
    const x = sheetScript({ db: seed(), today: '2027-04-01', props: { SHEET_SETUP: 'on' } });
    x.ss.insertSheet('Request a practice').rows.push(['Your team', 'Day or date', 'Start time', 'Minutes', 'Note', 'Status (filled in for you)', 'Done at']);
    ['Coaches', 'Schedule'].forEach(n => x.ss.insertSheet(n).rows.push([n]));
    x.ctx.setUpTabs(); x.ctx.setUpTabs();
    assert(!x.ss.getSheetByName('Request a practice'));
    ['Teams', 'Fields', 'Field times', 'Closed days', 'Coaches', 'Schedule', 'Start here'].forEach(n => { const l = x.ss.getSheetByName(n).locks; assert.strictEqual(l.length, 1, n); assert.deepStrictEqual(l[0].who, ['info'], n); });
    assert.strictEqual(x.ss.getSheetByName('Book or cancel').locks.length, 0);
  },
  // Random slips of every kind, a few hundred of them. Whatever is typed: no
  // booking moves or goes, no booked team leaves its field, two bookings never
  // meet, and once the typing stops the Sheet and the app settle.
  async 'three hundred random slips'() {
    let seedN = 7; const rnd = n => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return Math.floor(seedN / 65536) % n; }, pick = a => a[rnd(a.length)];
    const words = ['', 'Yes', 'No', 'yes', 'McNally Park', 'McNally', 'All fields', 'Fitzgerald Park Softball', 'Marshall Park Baseball', 'Minors Blue', 'Minors Black', '10U Red', 'x', '=1+1', 'Mon to Fri', 'Tue', 'Saturdays', '5:00 PM', '5:30 PM', '6:30 PM', '9', '10:30 AM', '4/6', '5/12', '4/31', 'Practice', 'Game', 'Practice or game', '0', '90', '999', 'Minors'];
    for (let round = 0; round < 6; round++) {
      const x = await start(), slots = copy(x.db.fieldSched.slots);
      for (let i = 0; i < 25; i++) {
        for (let k = 0; k < 2; k++) {
          const t = x.tab(pick(['Teams', 'Fields', 'Field times', 'Closed days'])), heads = t.sh.rows[0].slice(0, -1), last = t.sh.getLastRow();
          const r = 2 + rnd(last), how = rnd(10);
          if (how === 0 && r <= last) t.sh.del(r); else if (how === 1 && r <= last) t.copyRow(r); else if (how === 2) t.type(r, Object.fromEntries(heads.map(h => [h, '']))); else t.type(r, { [pick(heads)]: pick(words) });
        }
        await x.run();
        assert.deepStrictEqual(x.db.fieldSched.slots, slots, 'bookings as they were');
        assert(x.get('fieldSched/teams/mcnally/blue'), 'the booked team is still on its field');
        assert(Object.values(x.get('fieldSched/settings/mcnally/blocks/2')).some(b => b.start === '1700'), 'and its time still exists');
        assert.deepStrictEqual(x.ctx.errors, []);
      }
      await x.run(); await x.run();
      const quiet = JSON.stringify([app(x), x.ss.getSheets().filter(s => s.name !== 'Start here').map(s => s.rows)]);
      await x.run();
      assert.strictEqual(JSON.stringify([app(x), x.ss.getSheets().filter(s => s.name !== 'Start here').map(s => s.rows)]), quiet, 'settled');
    }
  },
};

(async () => {
  let bad = 0;
  for (const name of Object.keys(tests)) {
    try { await tests[name](); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n' + (e.stack || e).split('\n').slice(0, 14).join('\n')); }
  }
  if (bad) { console.log(`${bad} failed`); process.exit(1); }
  console.log('sheet-setup: all checks passed');
})();
