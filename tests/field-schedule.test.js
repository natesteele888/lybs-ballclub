// Run: node tests/field-schedule.test.js
// Loads the real js/field-schedule.js and functions/field-alerts.js and
// checks the booking logic: which blocks a date has, the practice limit,
// that a taken block can't be booked, and that saying yes to a swap moves
// both blocks (and refuses once either block has changed). Made-up teams.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
// values made inside the vm are a different realm's arrays and objects
const deq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);

const win = { escapeHtml: s => String(s), uid: p => p + Math.random().toString(36).slice(2), todayIso: () => '2099-04-01' };
win.window = win;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/field-schedule.js'), 'utf8'), vm.createContext(Object.assign(win, { console, Date, Promise })));
const FS = win.FieldSchedule, T = FS._test;

// dates
assert.strictEqual(T.mondayOf('2099-04-09'), '2099-04-06', 'Thursday rolls back to Monday');
assert.strictEqual(T.mondayOf('2099-04-12'), '2099-04-06', 'Sunday belongs to the week before');
assert.strictEqual(T.mondayOf('2099-04-06'), '2099-04-06');
deq(T.weekDates('2099-04-06').slice(0, 2), ['2099-04-06', '2099-04-07']);
assert.strictEqual(T.addDays('2099-02-28', 1), '2099-03-01');
assert.strictEqual(T.fmtTime('1730'), '5:30 PM');
assert.strictEqual(T.fmtTime('0900'), '9:00 AM');
assert.strictEqual(T.fmtTime('1200'), '12:00 PM');
assert.strictEqual(T.toHHMM('17:30'), '1730');
assert.strictEqual(T.slug(' 10U Blue! '), '10u-blue');

// blocks: season, blackouts, weekday
const settings = T.mergeSettings({
  seasonStart: '2099-04-06', seasonEnd: '2099-06-20', gameStart: '2099-04-06', gameEnd: '2099-06-20', homeGames: 6, gameEarliest: '1730',
  practiceMin: 60, practiceMax: 90, practiceDoneEarly: '1915', practiceDoneLate: '2000', lateFrom: '2099-05-17',
  practicesPerWeek: 2, blackouts: ['2099-05-29'],
  blocks: { 1: [{ start: '1900', end: '2030' }, { start: '1730', end: '1900' }], 6: [{ start: '0900', end: '1030', kind: 'practice' }, { start: '1730', end: '1930' }] },
});
deq(T.blocksFor(settings, '2099-04-06').map(b => b.start), ['1730', '1900'], 'Monday blocks, earliest first');
deq(T.blocksFor(settings, '2099-04-07'), [], 'a saved settings with no Tuesday blocks has none (not the starter ones)');
deq(T.blocksFor(settings, '2099-04-05'), [], 'before the season');
deq(T.blocksFor(settings, '2099-06-22'), [], 'after the season');
deq(T.blocksFor(settings, '2099-05-29'), [], 'blacked out');
assert.strictEqual(T.blocksFor(settings, '2099-05-29', true).length, 0, 'blackout Friday has no blocks anyway');
assert.ok(FS.DEFAULT_SETTINGS.placeholder, 'the starter settings say the board has not saved them yet');
assert.strictEqual(settings.placeholder, false, 'settings the board saved are not starter settings');
assert.strictEqual(T.mergeSettings(null).placeholder, true, 'no saved settings means starter settings');
assert.ok(FS.DEFAULT_FIELDS['fitz-softball'].live, 'Fitzgerald Softball ships on');
assert.strictEqual(Object.values(FS.DEFAULT_FIELDS).filter(f => f.live).length, 1, 'every other field ships off');

// what a block can hold: practice cutoffs and the game rules
assert.strictEqual(T.practiceDoneBy(settings, '2099-04-06'), '1915', 'early season: practices done by 7:15');
assert.strictEqual(T.practiceDoneBy(settings, '2099-05-17'), '2000', 'late season: done by 8:00');
const mon = d => T.blocksFor(settings, d, true);
deq(T.practiceLengths(settings, '2099-04-06', mon('2099-04-06')[0]), [60, 75, 90], '5:30 block: 60 to 90 minutes, done by 7:00');
deq(mon('2099-04-06')[1].kinds, ['game'], 'early season, a 7:00 start leaves no room for a practice done by 7:15');
deq(mon('2099-05-18')[1].kinds, ['practice', 'game'], 'late season, a 7:00 practice can run 60 minutes');
deq(T.practiceLengths(settings, '2099-05-18', mon('2099-05-18')[1]), [60]);
deq(T.blocksFor(settings, '2099-04-11').map(b => b.kinds), [['practice'], ['practice', 'game']], 'a practice-only block, and a 5:30 block that holds either');

// booking checks
const teams = { a: { name: 'Team A' }, b: { name: 'Team B' } };
const state = {
  settings, teams,
  slots: { '2099-04-06': { 1730: { team: 'a', kind: 'practice', mins: 90 } }, '2099-04-13': { 1730: { team: 'a', kind: 'practice' }, 1900: { team: 'a', kind: 'game' } }, '2099-04-20': { 1730: { team: 'a', kind: 'practice' } } },
  requests: {}, log: {},
};
assert.strictEqual(T.canBook(state, 'b', '2099-04-06/1730', 'practice', '2099-04-01').ok, false, 'a taken block is refused');
assert.match(T.canBook(state, 'b', '2099-04-06/1730', 'practice', '2099-04-01').why, /Team A already has it/);
assert.strictEqual(T.canBook(state, 'b', '2099-04-06/1800', 'practice', '2099-04-01').ok, false, 'not a block time');
assert.strictEqual(T.canBook(state, 'b', '2099-04-06/1900', 'game', '2099-04-07').ok, false, 'in the past');
assert.strictEqual(T.canBook(state, 'zz', '2099-04-06/1900', 'game', '2099-04-01').ok, false, 'team not on the field');
assert.strictEqual(T.canBook(state, 'b', '2099-04-06/1900', 'game', '2099-04-01').ok, true, 'a 7:00 game is fine');
assert.match(T.canBook(state, 'b', '2099-04-06/1900', 'practice', '2099-04-01').why, /done by 7:15 PM/, 'a 7:00 practice in April is refused');
deq(T.canBook(state, 'b', '2099-04-11/1730', 'practice', '2099-04-01'), { ok: true, mins: 90 }, 'the longest practice that fits by default');
assert.strictEqual(T.canBook(state, 'b', '2099-04-11/1730', 'practice', '2099-04-01', 60).mins, 60, 'a shorter practice when asked');
assert.match(T.canBook(state, 'b', '2099-05-18/1900', 'practice', '2099-04-01', 90).why, /run past 8:00 PM/, '90 minutes from 7:00 runs past 8:00');
assert.match(T.canBook(state, 'b', '2099-04-11/0900', 'game', '2099-04-01').why, /practices only/, 'a practice-only block takes no games');
const early = T.mergeSettings(Object.assign({}, settings, { gameStart: '2099-04-26', placeholder: false }));
assert.match(T.canBook(Object.assign({}, state, { settings: early }), 'b', '2099-04-11/1730', 'game', '2099-04-01').why, /Home games are Sun Apr 26/, 'no games before the game dates');
assert.strictEqual(T.practiceCount(state.slots, 'a', '2099-04-13'), 1, 'games do not count as practices');
const capped = JSON.parse(JSON.stringify(state)); capped.slots['2099-04-13']['1900'] = { team: 'a', kind: 'practice' };
assert.match(T.canBook(Object.assign({}, state, { slots: capped.slots }), 'a', '2099-04-18/0900', 'practice', '2099-04-01').why, /already has 2 practices/, 'third practice that week is over the limit');
assert.strictEqual(T.canBook(Object.assign({}, state, { slots: capped.slots }), 'a', '2099-04-18/1730', 'game', '2099-04-01').ok, true, 'a game does not count toward the practice limit');
const six = JSON.parse(JSON.stringify(state));
['2099-04-27', '2099-04-28', '2099-05-04', '2099-05-11', '2099-05-18'].forEach(d => { six.slots[d] = { 1730: { team: 'a', kind: 'game' } }; });
assert.strictEqual(T.gameCount(six.slots, 'a'), 6);
assert.match(T.canBook(six, 'a', '2099-04-11/1730', 'game', '2099-04-01').why, /all 6 home games/, 'a seventh home game is refused');
assert.strictEqual(T.canChange(six, '2099-04-27/1730', 'a', 'game').ok, true, 'changing one of your six games is fine');
assert.match(T.canChange(state, '2099-04-13/1900', 'a', 'practice').why, /done by 7:15/, 'turning a 7:00 April game into a practice is refused');
assert.strictEqual(T.fmtKey('2099-04-06/1730', settings, { kind: 'practice', mins: 60 }), 'Mon Apr 6, 5:30 PM–6:30 PM', 'a practice shows its own length');

// the season check on the league's numbers (5 teams, 6 home games, Apr 26-Jun 4)
const real = T.mergeSettings(null);
const fit = T.seasonFit(real, 5);
assert.strictEqual(fit.gamesNeeded, 30);
assert.strictEqual(fit.gameBlocks, 30, 'one 5:30 block a weeknight from Apr 26 to Jun 4');
assert.strictEqual(fit.spare, 0);
assert.ok(fit.tight, 'no room for rainouts');
deq(fit.short.map(w => [w.monday, w.practice]), [['2027-05-31', 0]], 'only the last week (games every night, no weekend in the season) is short of 5 practices');
assert.ok(fit.weeks.filter(w => w.monday >= '2027-04-26' && w.monday < '2027-05-31').every(w => w.practice === 5), 'game weeks keep the 5 weekend practices');
assert.match(T.seasonFitLines(real, 5).lines[0], /30 home games \(5 teams × 6\) fit in 30 game blocks .* with 0 to spare.*tight/);
assert.match(T.seasonFitLines(real, 6).lines[0], /^Doesn’t fit: 36 home games/);

// accepting a swap
const swap = { from: 'b', to: 'a', want: '2099-04-06/1730', give: '2099-04-13/1900', st: 'pending' };
const s2 = JSON.parse(JSON.stringify(state));
s2.slots['2099-04-13']['1900'] = { team: 'b', kind: 'game', opp: 'Townsend' };
const res = T.acceptUpdates(s2, 'fitz-softball', 'r1', swap, 'Coach A', 5, ['n1', 'l1']);
assert.ok(res.updates, res.error);
const u = res.updates;
deq(u['fieldSched/slots/fitz-softball/2099-04-06/1730'], { team: 'b', kind: 'practice', mins: 90, req: 'r1', at: 5, by: 'Coach A' }, 'the practice keeps its length');
deq(u['fieldSched/slots/fitz-softball/2099-04-13/1900'], { team: 'a', kind: 'game', opp: 'Townsend', req: 'r1', at: 5, by: 'Coach A' });
assert.strictEqual(u['fieldSched/requests/fitz-softball/r1/st'], 'accepted');
assert.strictEqual(u['fieldSched/inbox/b/n1'].from, 'a', 'the message is signed by the team that answered');
assert.match(u['fieldSched/log/fitz-softball/l1'].text, /Team A swapped Mon Apr 6, 5:30 PM.7:00 PM for Mon Apr 13, 7:00 PM.8:30 PM with Team B/);
// a block that changed since the request
const s3 = JSON.parse(JSON.stringify(s2));
s3.slots['2099-04-13']['1900'].team = 'a';
assert.ok(T.acceptUpdates(s3, 'fitz-softball', 'r1', swap, '', 5, ['n', 'l']).error, 'offered block no longer theirs');
const s4 = JSON.parse(JSON.stringify(s2));
delete s4.slots['2099-04-06']['1730'];
assert.ok(T.acceptUpdates(s4, 'fitz-softball', 'r1', swap, '', 5, ['n', 'l']).error, 'wanted block gone');
// a plain "can we have it" moves only one block
const give = T.acceptUpdates(state, 'fitz-softball', 'r2', { from: 'b', to: 'a', want: '2099-04-06/1730', st: 'pending' }, '', 5, ['n', 'l']);
assert.strictEqual(Object.keys(give.updates).filter(k => k.includes('/slots/')).length, 1);

// RTDB hands back a saved block list as an object sometimes
const m = T.mergeSettings({ blocks: { 1: { 0: { start: '1730', end: '1900' } } } });
deq(m.blocks[1], [{ start: '1730', end: '1900' }]);

// division coordination: opponents, away games, one game a night
const div = {
  settings, slots: {}, requests: {}, log: {}, unavail: {},
  teams: { a: { name: 'Team A', division: '10U Softball' }, b: { name: 'Team B', division: '10U Softball' }, c: { name: 'Team C', division: '10U Softball' }, k: { name: 'Kids 8U', division: '8U Softball' } },
};
deq(T.opponentsFor(div, 'a'), ['b', 'c'], 'a home team plays teams in its own division');
deq(T.opponentsFor(div, 'k'), [], 'nobody else in 8U here');
assert.strictEqual(T.canBook(div, 'a', '2099-04-06/1730', 'game', '2099-04-01', 0, 'b').ok, true, 'A hosts B');
assert.match(T.canBook(div, 'a', '2099-04-06/1730', 'game', '2099-04-01', 0, 'a').why, /can’t play itself/);
assert.match(T.canBook(div, 'a', '2099-04-06/1730', 'game', '2099-04-01', 0, 'zz').why, /isn’t on this field/);
div.slots = { '2099-04-06': { 1730: { team: 'a', kind: 'game', oppTeam: 'b' } } };
assert.match(T.canBook(div, 'c', '2099-04-06/1900', 'game', '2099-04-01', 0, 'b').why, /Team B already has a game that night/, 'B is already playing that night');
assert.match(T.canBook(div, 'b', '2099-04-06/1900', 'game', '2099-04-01', 0, 'c').why, /Team B already has a game/, 'B can’t host a second game that night either');
assert.match(T.canBook(Object.assign({}, div, { slots: { '2099-05-18': { 1730: { team: 'a', kind: 'game', oppTeam: 'b' } } } }), 'b', '2099-05-18/1900', 'practice', '2099-04-01', 60).why, /has a game that night/, 'no practice on a game night');
assert.strictEqual(T.gameCount(div.slots, 'b'), 0, 'an away game is not one of B’s home games');
assert.strictEqual(T.gameLabel(div, div.slots['2099-04-06'][1730], 'b'), 'Away at Team A', 'the visitor sees it as away');
assert.strictEqual(T.gameLabel(div, div.slots['2099-04-06'][1730], 'a'), 'Game vs Team B');
const nu = T.nightUpdates('fitz-softball', [['2099-04-06/1730', null, { team: 'a', kind: 'game', oppTeam: 'b' }]]);
deq(nu, { 'fieldSched/nights/2099-04-06/a': { f: 'fitz-softball', t: '1730' }, 'fieldSched/nights/2099-04-06/b': { f: 'fitz-softball', t: '1730' } }, 'a game points both teams at itself');
deq(T.nightUpdates('fitz-softball', [['2099-04-06/1730', { team: 'a', kind: 'game', oppTeam: 'b' }, { team: 'a', kind: 'game', oppTeam: 'c' }]]),
  { 'fieldSched/nights/2099-04-06/a': { f: 'fitz-softball', t: '1730' }, 'fieldSched/nights/2099-04-06/b': null, 'fieldSched/nights/2099-04-06/c': { f: 'fitz-softball', t: '1730' } }, 'changing the visitor frees B');
// B asks for A's home game against B: they trade home and away
const flip = T.acceptUpdates(div, 'fitz-softball', 'r9', { from: 'b', to: 'a', want: '2099-04-06/1730', st: 'pending' }, '', 5, ['n', 'l']);
assert.strictEqual(flip.updates['fieldSched/slots/fitz-softball/2099-04-06/1730'].team, 'b');
assert.strictEqual(flip.updates['fieldSched/slots/fitz-softball/2099-04-06/1730'].oppTeam, 'a', 'A becomes the visitor');
// C takes A's game against B: B is told, nights move from A to C
const third = T.acceptUpdates(div, 'fitz-softball', 'r8', { from: 'c', to: 'a', want: '2099-04-06/1730', st: 'pending' }, '', 5, ['n', 'l', 'v1', 'v2']);
assert.strictEqual(third.updates['fieldSched/nights/2099-04-06/a'], null);
deq(third.updates['fieldSched/nights/2099-04-06/c'], { f: 'fitz-softball', t: '1730' });
assert.match(third.updates['fieldSched/inbox/b/v1'].text, /now at Team C/);

// nights a coach can't do
div.unavail = { c: { days: { 1: true }, note: 'coach works late' }, a: { dates: { '2099-04-20': true } } };
assert.strictEqual(T.isOff(div.unavail, 'c', '2099-04-13'), true, 'C is off Mondays');
assert.strictEqual(T.isOff(div.unavail, 'c', '2099-04-14'), false);
assert.match(T.canBook(div, 'c', '2099-04-13/1730', 'practice', '2099-04-01').why, /Team C can’t do Mondays \(“coach works late”\)/);
assert.match(T.canBook(div, 'b', '2099-04-13/1730', 'game', '2099-04-01', 0, 'c').why, /Team C can’t do Mondays/, 'nobody books C a game on a Monday');
assert.match(T.canBook(div, 'a', '2099-04-20/1730', 'practice', '2099-04-01').why, /Team A can’t do Mon Apr 20/);

// first pick between divisions
const fp = Object.assign({}, div, { unavail: {}, slots: {}, settings: Object.assign({}, settings, { firstPick: '8U Softball', firstPickUntil: '2099-03-15' }) });
assert.match(T.canBook(fp, 'a', '2099-04-06/1730', 'practice', '2099-03-01').why, /8U Softball picks first/, '10U waits during 8U’s first pick');
assert.strictEqual(T.canBook(fp, 'k', '2099-04-06/1730', 'practice', '2099-03-01').ok, true, '8U books during its first pick');
assert.strictEqual(T.canBook(fp, 'a', '2099-04-06/1730', 'practice', '2099-03-15').ok, true, 'everyone books once it opens');

// season export
const seasonState = Object.assign({}, div, { teams: Object.assign({}, div.teams, { a: { name: 'Team A', division: '10U Softball', gcName: 'LYBS 10U A' } }),
  slots: { '2099-04-06': { 1730: { team: 'a', kind: 'game', oppTeam: 'b' }, 1900: { team: 'c', kind: 'game', opp: 'Townsend' } }, '2099-04-11': { '0900': { team: 'b', kind: 'practice', mins: 75, note: 'bring helmets' } } } });
const rows = T.seasonRows([{ fieldId: 'fitz-softball', field: { name: 'Fitzgerald Softball' }, state: seasonState }]);
assert.strictEqual(rows.games.length, 1);
assert.strictEqual(rows.skipped.length, 1, 'a game with no field-team visitor stays out of the GameChanger file');
assert.strictEqual(T.gamesCsv(rows.games), 'date,time,home,away,location,duration\r\n04/06/2099,5:30 PM,LYBS 10U A,Team B,Fitzgerald Softball,90\r\n', 'GameChanger columns, GameChanger names where set');
assert.strictEqual(T.practicesCsv(rows.practices), 'team,date,day,start,end,minutes,field,note\r\nTeam B,2099-04-11,Sat,9:00 AM,10:15 AM,75,Fitzgerald Softball,bring helmets\r\n');

// a rained-out night stays out of every file, and is listed
const wetRows = T.seasonRows([{ fieldId: 'fitz-softball', field: { name: 'Fitzgerald Softball' }, state: Object.assign({}, seasonState, { settings: Object.assign({}, seasonState.settings || settings, { blackouts: ['2099-04-06'] }) }) }]);
deq([wetRows.games.length, wetRows.skipped.length, wetRows.practices.length, wetRows.off.length], [0, 0, 1, 2]);
assert.match(T.offText(wetRows.off), /closed that night: Mon Apr 6 5:30 PM Team A game; Mon Apr 6 7:00 PM Team C game/);
assert.strictEqual(T.forTeam(wetRows, 'b').off.length, 1, 'the visitor is told too');
assert.strictEqual(T.offText([]), '');
assert.match(T.offText([{ kind: 'game', date: '2099-04-06', start: '1730', name: 'Team A' }, { kind: 'practice' }, { kind: 'practice' }]), /Mon Apr 6 5:30 PM Team A game; 2 practices\. Move/, 'games one by one, practices as a number');

// a note that looks like a formula goes in as words
assert.ok(T.practicesCsv([Object.assign({}, rows.practices[0], { note: '=HYPERLINK("http://x.test","tap")' })]).includes(`"'=HYPERLINK(`));

// the LYBS website (Crossbar) export: games and practices in one file, by upload code
seasonState.teams.a.cbCode = 'SB10A'; seasonState.settings = Object.assign({}, seasonState.settings || settings, { cbFacility: 'Fitzgerald Fields', cbSpace: 'Softball' });
const cbRows = T.seasonRows([{ fieldId: 'fitz-softball', field: { name: 'Fitzgerald Softball' }, state: seasonState }]);
const cb = T.crossbarCsv(cbRows.games.concat(cbRows.skipped), cbRows.practices).split('\r\n');
assert.strictEqual(cb[0], 'Facility,Field,Date,Start Time,End Time,Duration in Minutes,Team1,Team2,Opponent,Notes');
assert.strictEqual(cb[1], 'Fitzgerald Fields,Softball,04/06/2099,5:30 PM,7:00 PM,90,SB10A,Team B,Team B,Team A vs Team B', 'a division game: both teams, the visitor as opponent');
assert.ok(/,Townsend,Team C vs Townsend$/.test(cb[2]), 'an outside opponent goes in too');
assert.strictEqual(cb[3], 'Fitzgerald Fields,Softball,04/11/2099,9:00 AM,10:15 AM,75,Team B,,,Team B practice: bring helmets', 'a practice has no opponent');
const forB = T.forTeam(cbRows, 'b');
assert.strictEqual(forB.games.length, 1, 'a team’s file has its away games');
assert.strictEqual(forB.practices.length, 1);

// bringing in a coach's schedule
deq(T.parseCsv('team,date or day\r\n"Team A, the best",Tue\n'), [['team', 'date or day'], ['Team A, the best', 'Tue']]);
assert.strictEqual(T.readTime('5:30'), '1730', 'no am/pm: an evening time');
assert.strictEqual(T.readTime('9', true), '0900', 'a weekend 9 is morning');
assert.strictEqual(T.readTime('9 pm'), '2100');
assert.strictEqual(T.readTime('17:30'), '1730');
const tpl = T.rowsFromTemplate(div, T.parseCsv(T.templateCsv(div)));
deq(tpl.map(r => [r.kind, r.day, r.date, r.start, r.visitor].map(x => x == null ? null : x)), [['practice', 2, null, '1730', null], ['practice', null, '2027-04-10', '0900', null], ['game', null, '2027-05-04', '1730', 'b'], ['off', 3, null, null, null]], 'the fill-in sheet’s examples read back');
assert.match(T.rowsFromTemplate(div, [['team'], ['Nobody', 'Tue', '5:30', 'practice']])[0].problem, /No team called “Nobody”/);
const words = T.rowsFromText(div, 'a', 'Tues and Thurs 5:30, not Wednesdays');
deq(words.map(r => [r.kind, r.day, r.start || '']), [['off', 3, ''], ['practice', 2, '1730'], ['practice', 4, '1730']], 'Tues and Thurs at 5:30, Wednesdays off');
deq(T.rowsFromText(div, 'a', 'Saturdays at 9 for 75 minutes. We can’t do Mondays').map(r => [r.kind, r.day, r.start || '', r.mins || 0]), [['practice', 6, '0900', 75], ['off', 1, '', 0]]);
assert.match(T.rowsFromText(div, 'a', 'Fridays work')[0].problem, /No time given for Fridays/);
const plan = T.planImport(Object.assign({}, div, { settings: Object.assign({}, settings, { gameStart: '2099-04-27' }), slots: {}, unavail: {} }), T.rowsFromText(div, 'a', 'Mondays 5:30, no Wednesdays'), '2099-04-06');
assert.ok(plan.some(p => p.off && p.ok), 'the night off is in the plan');
assert.ok(plan.filter(p => !p.off && p.ok).every(p => p.key.endsWith('/1730')), 'every Monday at 5:30');
assert.ok(plan.filter(p => !p.off && p.ok).length >= 2, 'a booking each Monday it can');
assert.ok(plan.some(p => !p.ok && /Kept for home games/.test(p.why)), 'a weekly practice leaves game nights for home games');
assert.match(T.planImport(Object.assign({}, div, { slots: {}, unavail: {} }), T.rowsFromText(div, 'a', 'Mondays at 6'), '2099-04-06').find(p => !p.off).why, /starts at 5:30 PM, not 6:00 PM/);
deq(T.rowsFromText(div, 'a', 'Mondays no good').map(r => [r.kind, r.day]), [['off', 1]], 'a no after the days is a night off');
assert.ok(!T.rowsFromText(div, 'a', 'weeknights at 5:30 except fri').some(r => r.kind === 'practice' && r.day === 5), 'except Friday leaves Friday out');

// alert wording
const A = require(path.join(__dirname, '../functions/field-alerts.js'));
const field = { name: 'Fitzgerald Softball' };
assert.strictEqual(A.when('2099-04-06/1730'), 'Mon Apr 6, 5:30 PM');
assert.strictEqual(A.requestAlert(swap, teams, field).to, 'a');
assert.match(A.requestAlert(swap, teams, field).payload.body, /^Team B wants to swap their Mon Apr 13, 7:00 PM for your Mon Apr 6, 5:30 PM at Fitzgerald Softball/);
assert.strictEqual(A.requestAlert(Object.assign({}, swap, { st: 'accepted' }), teams, field), null);
assert.strictEqual(A.answerAlert(swap, Object.assign({}, swap, { st: 'accepted' }), teams, field).to, 'b');
assert.strictEqual(A.answerAlert(swap, Object.assign({}, swap, { st: 'cancelled' }), teams, field), null, 'a withdrawn request sends nothing');
deq(A.openedAlert('2099-04-06/1730', { team: 'a' }, teams, field, '2099-04-01').to, ['b'], 'everyone but the team that gave it up');
assert.strictEqual(A.openedAlert('2099-04-06/1730', { team: 'a' }, teams, field, '2099-04-07'), null, 'nothing for a date that passed');

// calendar grid, closed nights, weather
assert.strictEqual(T.shortName(div, 'a'), 'TA', 'Team A -> TA');
assert.strictEqual(T.shortName({ teams: { x: { name: '10U Blue' } } }, 'x'), '10UB');
assert.strictEqual(T.shortName({ teams: { x: { name: '8U White', short: 'WHT' } } }, 'x'), 'WHT', 'a set short name wins');
assert.strictEqual(T.shortTime('1730'), '5:30p');
assert.strictEqual(T.shortTime('0900'), '9a');
assert.strictEqual(T.shortTime('1200'), '12p');
const closed = T.mergeSettings(Object.assign({}, settings, { closedDays: { 0: 1 }, closedNote: 'Town rec' }));
deq(closed.closedDays, [1], 'closed weekdays survive the database round trip');
assert.strictEqual(T.closedWhy(closed, '2099-04-06'), 'Field closed Mondays');
deq(T.blocksFor(closed, '2099-04-06'), [], 'nobody can book a closed night');
assert.ok(!T.canBook(Object.assign({}, div, { settings: closed, slots: {} }), 'a', '2099-04-06/1730', 'practice', '2099-01-01').ok, 'canBook refuses it too');
assert.ok(T.blocksFor(closed, '2099-04-11').length, 'other nights stay open');
assert.strictEqual(T.closedWhy(Object.assign({}, settings, { blackouts: ['2099-04-11'] }), '2099-04-11'), 'Field closed');
assert.ok(T.wetDay({ precip: 70, code: 3 }) && T.wetDay({ precip: 10, code: 95 }) && !T.wetDay({ precip: 30, code: 61 }), 'a rainout heads-up from 60% rain or a storm');

// Team names: the league's slot keeps its division; the coach's name goes on top.
{
  const tm = T.withNicks({ a: { name: '10U Softball team 1', division: '10U Softball', nick: 'Pixies' }, b: { name: '10U Softball team 2', division: '10U Softball', nick: 'Black Angels' }, c: { name: '8U Blue', division: '8U Softball' }, d: { name: 'X', division: '8U', nick: '<script>' } });
  assert.strictEqual(tm.a.name, '10U Softball Pixies');
  assert.strictEqual(tm.a.slotName, '10U Softball team 1');
  assert.strictEqual(tm.a.short, 'PIXIE');
  assert.strictEqual(tm.b.short, 'BA');
  assert.strictEqual(tm.c.name, '8U Blue', 'an unnamed team keeps the league name');
  assert.strictEqual(tm.d.name, 'X', 'a bad name is ignored');
  assert.ok(FS.api.NICK_RE.test('Black Angels') && !FS.api.NICK_RE.test('') && !FS.api.NICK_RE.test('a'.repeat(25)) && !FS.api.NICK_RE.test('<b>'));
}

// T-ball: its own nights and times (the league's Coed T-Ball page), and games count toward the week
{
  const TB = 'passios-tball-1', s = T.mergeSettings(null, TB), soft = T.mergeSettings(null, 'fitz-softball');
  assert.ok(FS.DEFAULT_FIELDS[TB].sport === 'T-Ball' && s.placeholder, 'T-ball field, starter numbers until the board saves');
  deq(T.blocksFor(s, '2027-05-04').map(b => b.start), ['1700', '1750', '1840'], 'three times on a weeknight');
  deq([T.blocksFor(s, '2027-05-08').length, T.blocksFor(s, '2027-04-20').length, T.blocksFor(s, '2027-05-31').length], [0, 0, 0], 'no weekends, April vacation week or Memorial Day');
  assert.strictEqual(T.practiceLimit(s, '2027-05-04', T.blocksFor(s, '2027-05-04')[2]), '1930');
  assert.strictEqual(soft.gamesCount, false, 'softball keeps counting practices only');
  deq(T.blocksFor(soft, '2027-05-04').map(b => b.start), ['1730'], 'softball numbers unchanged');
  const teams = { a: { name: 'T-Ball Green', division: 'Coed T-Ball' }, b: { name: 'T-Ball Gold', division: 'Coed T-Ball' }, c: { name: 'T-Ball Red', division: 'Coed T-Ball' } };
  const st = { settings: s, teams, slots: { '2027-05-04': { 1700: { team: 'a', kind: 'game', oppTeam: 'b' } } }, unavail: {} };
  assert.strictEqual(T.canBook(st, 'b', '2027-05-05/1700', 'practice', '2027-05-01').mins, 45);
  st.slots['2027-05-05'] = { 1700: { team: 'b', kind: 'practice', mins: 45 } };
  assert.ok(/2 times that week/.test(T.canBook(st, 'b', '2027-05-06/1700', 'practice', '2027-05-01').why), 'the away game counted');
  assert.ok(/T-Ball Gold already has 2 times/.test(T.canBook(st, 'c', '2027-05-06/1700', 'game', '2027-05-01', 0, 'b').why), 'nobody books a full team a third time');
  assert.ok(T.canBook(st, 'c', '2027-05-06/1700', 'game', '2027-05-01', 0, 'a').ok);
  const saved = T.mergeSettings({ seasonStart: '2027-04-12', gamesCount: true, blocks: s.blocks }, TB);
  deq(saved.blackouts, [], 'the board cleared the closed dates and they stay cleared');
  // two teams with the same initials show their last word
  deq(['a', 'b', 'c'].map(id => T.shortName(st, id)), ['GREEN', 'GOLD', 'TR']);
  assert.strictEqual(T.shortName({ teams: { x: { name: '8U Green' }, y: { name: '8U Gray' } } }, 'x'), '8UGRE');
}

console.log('field-schedule: all checks passed');
