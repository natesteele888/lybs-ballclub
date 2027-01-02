// Run: node tests/family.test.js
// Loads the real family-side files (js/family-join.js, js/rsvp.js,
// js/team-feed.js, js/team-alerts.js, js/up-next.js, js/field-photos.js,
// js/family-gear.js and
// functions/family-alerts.js) and checks their small pure pieces: team
// codes, join requests, RSVP records, feed approvals, alert words, the
// Up Next list, and the phone alert words for each kind of change.
// Made-up teams and families only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const deq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);

const win = { escapeHtml: s => String(s), todayIso: () => '2099-04-06', TYPE_LABEL: { batting: 'Batting practice' } };
win.window = win;
const ctx = vm.createContext(Object.assign(win, { console, Date, Promise, Math }));
['rsvp', 'family-join', 'team-feed', 'team-alerts', 'up-next', 'field-photos', 'family-gear', 'fan-view', 'field-directions'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(__dirname, `../js/${f}.js`), 'utf8'), ctx, { filename: f }));

/* ---- team codes and join requests ---- */
const J = win.FamilyJoin._test;
let n = 0;
const code = J.makeCode(() => (n++ % 10) / 10);
assert.strictEqual(code.length, 6);
assert.ok(J.validCode(code), 'a made code is valid');
assert.ok(!/[01ILO]/.test(J.ALPHABET), 'no look-alike letters or digits');
assert.ok(!J.validCode('ABC12'), 'too short');
assert.ok(!J.validCode('abcdef'), 'lower case is not a code (the form upper-cases first)');
assert.ok(/^[A-Z0-9]{6}$/.test(code), 'matches what the database rules accept');

const req = J.requestRecord({ name: ' Pat Example ', email: 'pat@example.com' }, 'K7PQ3M', ' Sam ', '', 1000);
deq(req, { name: 'Pat Example', email: 'pat@example.com', code: 'K7PQ3M', st: 'pending', at: 1000, player: 'Sam' }, 'trimmed, no empty note');
assert.strictEqual(J.requestRecord({}, 'K7PQ3M', '', '', 1).name, 'A family', 'a name is always there');
assert.strictEqual(J.requestRecord({ name: 'x'.repeat(90) }, 'K7PQ3M', 'y'.repeat(90), 'z'.repeat(300), 1).note.length, 160, 'note capped to the rule limit');
deq(J.approveUpdates('sb10-blue', 'u1'), { 'access/sb10-blue/u1': 'parent', 'joinRequests/sb10-blue/u1': null }, 'let in = grant + request gone, one update');
deq(J.pendingList({ u2: { st: 'pending', at: 5 }, u1: { st: 'pending', at: 2 }, u3: { st: 'declined', at: 1 } }).map(r => r.uid), ['u1', 'u2'], 'waiting list oldest first, no declined');

/* ---- RSVP ---- */
const R = win.Rsvp._test;
assert.strictEqual(R.gameKey('abc'), 'g-abc');
assert.strictEqual(R.practiceKey('p1'), 'p-p1');
assert.strictEqual(R.fieldKey('fitz', '2099-04-07', '1730'), 'f-fitz_2099-04-07_1730');
assert.ok(R.fieldKey('a/b.c', '2099-04-07', '17:30').match(/^[A-Za-z0-9_-]+$/), 'no characters the database refuses in a key');
assert.strictEqual(R.whoKey('Pat O.Example'), 'Pat O_Example');
const merged = R.merge({ 'Pat Example': 'in', 'Lee Sample': 'out' }, { 'Lee Sample': { a: 'in', n: 'Lee Sample', at: 2 } });
deq(merged, { 'Pat Example': 'in', 'Lee Sample': 'in' }, 'a new answer beats the old one saved on the game');
deq(R.counts(merged), { inN: ['Lee Sample', 'Pat Example'], outN: [], rideN: [] });
const m2 = R.merge({}, { a: { a: 'ride', n: 'Ann', at: 1 }, b: { a: 'out', n: 'Bo', at: 1 }, c: { a: 'maybe', n: 'Cy', at: 1 } });
deq(R.counts(m2), { inN: ['Ann'], outN: ['Bo'], rideN: ['Ann'] }, 'need a ride counts as going; unknown answers dropped');
/* ---- ride offers ---- */
{
  const st = R.rideState(['Ann', 'Bo', 'Cy'], { Ann: { n: 'Ann', by: 'Dee', at: 1, ok: true }, Bo: { n: 'Bo', by: 'Eve', at: 1 } });
  deq(st, { set: ['Ann'], offered: ['Bo'], open: ['Cy'] }, 'a confirmed ride is set, an offer waits on the family, the rest are open');
  deq(R.rideState([], {}), { set: [], offered: [], open: [] });
}
/* ---- drivers and seats ---- */
{
  const rides = { Ann: { n: 'Ann', by: 'Dee', at: 1, ok: true }, Bo: { n: 'Bo', by: 'Dee', at: 1 }, Cy: { n: 'Cy', by: 'Eve', at: 1 } };
  const dl = R.driverState({ Old: 3, Eve: 1 }, { Dee: { n: 'Dee', seats: 2, at: 1 }, Fay: { n: 'Fay', seats: 4, at: 1 }, Eve: { n: 'Eve', seats: 3, at: 1 } }, rides);
  deq(dl.map(d => [d.n, d.seats, d.used, d.open, d.full, d.legacy]), [
    ['Dee', 2, 2, 0, true, false],
    ['Eve', 3, 1, 2, false, false],
    ['Fay', 4, 0, null, false, false],
    ['Old', 3, 0, 3, false, true],
  ], 'offered and confirmed rides both take a seat; full at none left; 4+ never fills; a new record beats old Carpool seats');
  assert.strictEqual(R.openSeats(dl), null, '4+ means seats are open without a count');
  const two = dl.filter(d => d.n !== 'Fay');
  assert.strictEqual(R.openSeats(two), 5);
  assert.strictEqual(R.seatsLine(two), '3 driving, 5 seats open');
  assert.strictEqual(R.seatsLine(dl), '4 driving, seats open');
  assert.strictEqual(R.seatsLine(dl.filter(d => d.n === 'Dee')), '1 driving, full');
  assert.strictEqual(R.seatsLine([]), '');
  deq(R.driverState({ Zed: 0 }, { x: { n: 'X', seats: 0, at: 1 } }, {}), [], 'zero seats is not driving');
  assert.strictEqual(R.driverState({}, { x: { n: 'X', seats: 9, at: 1 } }, {})[0].seats, 4, 'more than 4 reads as 4+');
}
/* ---- field photos: which field an event is at ---- */
{
  const FP = win.FieldPhotos._test, F = {
    'fitz-softball': { name: 'Fitzgerald Softball', site: 'Fitzgerald' }, 'fitz-baseball': { name: 'Fitzgerald Baseball', site: 'Fitzgerald' },
    'marshall-upper': { name: 'Marshall Upper', site: 'Marshall Park' }, mcnally: { name: 'McNally', site: 'McNally' } };
  assert.strictEqual(FP.matchField(F, 'Fitzgerald Softball, Fitzgerald'), 'fitz-softball', 'by field name');
  assert.strictEqual(FP.matchField(F, 'Marshall Park'), 'marshall-upper', 'by site when one field there');
  assert.strictEqual(FP.matchField(F, 'Fitzgerald Field'), null, 'two fields at Fitzgerald: no guess');
  assert.strictEqual(FP.matchField(F, 'Fitzgerald Field', ['fitz-softball']), 'fitz-softball', 'two fields: the one the team is on');
  assert.strictEqual(FP.matchField(F, 'mcnally field'), 'mcnally', 'case does not matter');
  assert.strictEqual(FP.matchField(F, 'Sample City Park'), null, 'an away field has no photo');
  assert.strictEqual(FP.matchField(F, ''), null);
  assert.strictEqual(FP.matchField(F, 'McNallyville Park'), null, 'whole words only');
  // The names Marshall Park's diamonds go by, new and old.
  const M = { 'marshall-upper': { name: 'Marshall Softball Field', site: 'Marshall Park' }, 'marshall-lower': { name: 'Powell Field', site: 'Marshall Park' } };
  ['Powell Field', 'Powell', 'Marshall Park Baseball', 'Marshall Lower', 'marshall baseball field'].forEach(n => assert.strictEqual(FP.matchField(M, n), 'marshall-lower', n));
  ['Marshall Softball Field', 'Marshall Park Softball', 'Marshall Upper', 'marshall softball'].forEach(n => assert.strictEqual(FP.matchField(M, n), 'marshall-upper', n));
  assert.strictEqual(FP.matchField(M, 'Marshall Park'), null, 'two fields there: no guess');
  // Which photo a card takes: its Field Time field's, else its league field's.
  assert.strictEqual(FP.facKey('Craven Field'), 'fac-craven-field');
  assert.strictEqual(FP.facKey("St. Mary's Park"), 'fac-st-mary-s-park');
  const ph = { 'fitz-softball': 'a', 'fac-fitzgerald-field': 'b', 'fac-craven-field': 'c' };
  assert.strictEqual(FP.pick(ph, 'fitz-softball', { name: 'Fitzgerald Field' }), 'fitz-softball', 'the field\'s own photo first');
  assert.strictEqual(FP.pick(ph, 'fitz-baseball', { name: 'Fitzgerald Field' }), 'fac-fitzgerald-field', 'then the facility\'s');
  assert.strictEqual(FP.pick(ph, null, { name: 'Craven Field' }), 'fac-craven-field', 'away fields get one too');
  assert.strictEqual(FP.pick(ph, null, { name: 'Powell Field' }), '', 'no photo yet: the plain banner');
  assert.strictEqual(FP.pick(null, null, null), '');
}
/* ---- family gear search ---- */
{
  const G = win.FamilyGear._test;
  const glove = { name: 'Glove', kid: 'Sam', note: 'Blue Rawlings, 11 inch' };
  assert.ok(G.matches(glove, 'Pat Example', 'blue glove'));
  assert.ok(G.matches(glove, 'Pat Example', 'pat'));
  assert.ok(!G.matches(glove, 'Pat Example', 'red glove'));
  assert.ok(G.matches(glove, 'Pat Example', ''));
}

/* ---- Team Feed ---- */
const F = win.TeamFeed._test;
assert.strictEqual(F.cleanText('  hi  \n there '), 'hi\n there');
assert.strictEqual(F.cleanText('x'.repeat(900)).length, 500);
const q = F.queueRecord({ uid: 'u1', by: 'Pat Example', text: 'Great game!', photo: { data: 'data:image/jpeg;base64,AA', w: 10, h: 8 }, now: 50 });
deq(q, { uid: 'u1', by: 'Pat Example', kind: 'photo', text: 'Great game!', st: 'pending', at: 50, type: 'image/jpeg', data: 'data:image/jpeg;base64,AA', w: 10, h: 8 });
const ok = F.approveUpdates('sb10-blue', 'p1', q, 'Coach Lee', 99);
deq(Object.keys(ok).sort(), ['teamFeed/sb10-blue/mine/u1/p1', 'teamFeed/sb10-blue/photos/p1', 'teamFeed/sb10-blue/posts/p1', 'teamFeed/sb10-blue/queue/p1'], 'approve moves post + photo, clears the waiting copy');
assert.strictEqual(ok['teamFeed/sb10-blue/queue/p1'], null);
assert.strictEqual(ok['teamFeed/sb10-blue/posts/p1'].photo, true);
assert.strictEqual(ok['teamFeed/sb10-blue/posts/p1'].data, undefined, 'the post list never carries the photo itself');
const shout = F.coachPostUpdates('sb10-blue', 'p2', { text: 'Practice moved inside', by: 'Coach Lee', uid: 'c1', now: 7 });
deq(Object.keys(shout), ['teamFeed/sb10-blue/posts/p2'], 'a coach shout-out needs no photo record');
deq(F.newestFirst({ a: { at: 1, ok: 5 }, b: { at: 3, ok: 9 }, c: { at: 2 } }).map(p => p.id), ['b', 'a', 'c']);
assert.strictEqual(F.ago(0, 30 * 1000), 'just now');
assert.strictEqual(F.ago(0, 5 * 60000), '5 min ago');
assert.strictEqual(F.ago(0, 3 * 3600000), '3 hr ago');

/* ---- team alerts ---- */
const A = win.TeamAlerts._test;
const ar = A.alertRecord({ kind: 'nope', title: '', text: ' hi ', by: 'Coach Lee', now: 10 });
deq(ar, { kind: 'note', title: 'Team news', text: 'hi', at: 10, by: 'Coach Lee' }, 'unknown kind becomes team news');
const ev = { title: 'Practice', whenText: 'Tue Apr 7, 5:30 PM', kindLabel: 'Practice' };
deq(A.preset('cancel', ev), { title: 'Practice cancelled', text: 'Practice Tue Apr 7, 5:30 PM is cancelled.' });
assert.ok(!/\d:\d\d/.test(A.preset('weather', null).text), 'the weather preset invents no time');
deq(A.recent([{ at: 100 }, { at: 1 }, null, { at: 50 }], 100 + 3600000).map(a => a.at), [100, 50, 1], 'newest first');
assert.strictEqual(A.recent([{ at: 1 }], 1 + 49 * 3600000).length, 0, 'gone after two days');
deq(A.alertRecord({ kind: 'weather', title: 'Closed', by: 'Board', now: 5, to: 'div', toId: '10U Softball', toName: '10U Softball' }), { kind: 'weather', title: 'Closed', text: '', at: 5, by: 'Board', to: 'div', toId: '10U Softball', toName: '10U Softball' });
assert.ok(!('to' in A.alertRecord({ kind: 'note', title: 'x', now: 1, to: 'all', toId: '' })), 'every team saves no to');
const fsT2 = { f1: { t1: { division: '10U Softball' } }, f2: { t2: { division: '12U' } } };
assert.ok(A.forTeam({ title: 'x' }, 't2', fsT2), 'league-wide shows everywhere');
assert.ok(A.forTeam({ to: 'field', toId: 'f1' }, 't1', fsT2) && !A.forTeam({ to: 'field', toId: 'f1' }, 't2', fsT2));
assert.ok(A.forTeam({ to: 'div', toId: '10u softball' }, 't1', fsT2) && !A.forTeam({ to: 'div', toId: '10U Softball' }, 't2', fsT2));

/* ---- Up Next ---- */
const U = win.UpNext._test;
assert.strictEqual(U.toMins('5:30 PM'), 17 * 60 + 30);
assert.strictEqual(U.toMins('17:30'), 17 * 60 + 30);
assert.strictEqual(U.toMins('1730'), 17 * 60 + 30);
assert.strictEqual(U.toMins('12:15 am'), 15);
assert.strictEqual(U.toMins('6pm'), 18 * 60);
assert.strictEqual(U.toMins('TBD'), null);
assert.strictEqual(U.fmtMins(17 * 60 + 30), '5:30 PM');
assert.strictEqual(U.dayText('2099-04-06', '2099-04-06'), 'Today, Mon Apr 6');
assert.strictEqual(U.dayText('2099-04-07', '2099-04-06'), 'Tomorrow, Tue Apr 7');
assert.strictEqual(U.dayText('2099-04-10', '2099-04-06'), 'Fri Apr 10');
const events = U.buildEvents({
  games: [
    { id: 'g1', date: '2099-04-08', gameTime: '5:30 PM', opponent: 'Made-up Town', homeAway: 'Away' },
    { id: 'g0', date: '2099-04-01', gameTime: '5:30 PM', opponent: 'Old' },
    { id: 'g2', date: '2099-04-09', ourScore: 3, oppScore: 1 },
  ],
  practices: [{ id: 'p1', date: '2099-04-07', time: '18:00', type: 'batting' }],
  field: [{ key: 'fitz/2099-04-06/1730', fieldId: 'fitz', date: '2099-04-06', t: '1730', what: 'Practice', field: 'Fitzgerald', kind: 'practice', when: 'Mon' }],
}, '2099-04-06', win.Rsvp);
deq(events.map(e => e.id), ['fitz/2099-04-06/1730', 'p1', 'g1'], 'soonest first; past and played games left out; Field Time included');
assert.strictEqual(events[0].key, 'f-fitz_2099-04-06_1730');
assert.strictEqual(events[1].kindLabel, 'Batting practice');
assert.strictEqual(events[2].title, '@ Made-up Town');
assert.strictEqual(events[0].whenText, 'Today, Mon Apr 6, 5:30 PM');
const closedEv = U.buildEvents({ field: [{ key: 'fitz/2099-04-06/1730', fieldId: 'fitz', date: '2099-04-06', t: '1730', what: 'Practice', field: 'Fitzgerald', kind: 'practice', when: 'Mon', closed: 'Field closed' }] }, '2099-04-06', win.Rsvp);
assert.strictEqual(closedEv[0].status, 'field closed', 'a booking on a night the league closed shows as Field closed');
deq(U.divisionRows({ divisions: { d1: { name: '10U', rows: [{ team: 'A' }] } }, scrapedAt: 5 }, 'd1'), { name: '10U', rows: [{ team: 'A' }], at: 5 });
assert.strictEqual(U.divisionRows(null, 'd1'), null);
/* ---- the simple cards: one badge and Directions ---- */
{
  const leg = { 'Pat Example': 'in', 'Ann Sample': 'ride', 'Bo Demo': 'out' };
  deq(R.summary('tX', 'g-zz', 'Ann Sample', leg), { mine: 'ride', going: 2, out: 1, needRide: 1, ride: 'open' }, 'a closed card knows your answer and who still needs a ride');
  deq(R.summary('tX', 'g-zz', 'Cy Nobody', leg), { mine: null, going: 2, out: 1, needRide: 1, ride: null }, 'no answer yet, no badge');
  const fac = [
    { name: 'Fitzgerald Field', home: true, lat: 42.6, lng: -71.7 },
    { name: 'Powell Field', home: false, address: '1 Made-up Rd, Elsewhere' },
    { name: 'McNally Park', home: true },
  ];
  assert.strictEqual(U.directionsTo('Fitzgerald Field', fac), '42.6,-71.7', 'a league field goes by its exact spot');
  assert.strictEqual(U.directionsTo('Fitzgerald (softball)', fac), '42.6,-71.7', 'its first word is enough');
  assert.strictEqual(U.directionsTo('Powell Field', fac), '1 Made-up Rd, Elsewhere', 'no spot, then its address');
  assert.strictEqual(U.directionsTo('McNally Park', fac), 'McNally Park', 'nothing else known, the place as written');
  assert.strictEqual(U.directionsTo('Some Away Park', fac), 'Some Away Park', 'an away field the league does not list');
  assert.strictEqual(U.directionsTo('', fac), '', 'no place, no Directions button');
}

/* ---- phone alert words (functions/family-alerts.js) ---- */
const FA = require(path.join(__dirname, '../functions/family-alerts.js'));
assert.strictEqual(FA.timeText('17:30'), '5:30 PM');
assert.strictEqual(FA.timeText('5:30 PM'), '5:30 PM');
assert.strictEqual(FA.whenText('2099-04-07', '1800'), 'Tue Apr 7, 6:00 PM');
const ta = FA.teamAlert({ kind: 'cancel', title: 'Practice cancelled', text: 'Field is flooded.', at: 1 }, '10U Blue', 'a1');
deq(ta, { title: '10U Blue: Practice cancelled', body: 'Field is flooded.', tag: 'team-alert-a1', url: '#upnext', urgent: true });
assert.strictEqual(FA.leagueAlert({ kind: 'note', title: 'Picture day' }, 'l1').urgent, false);
assert.strictEqual(FA.teamAlert(null, 'x'), null);
// League alerts: every team, one field, or one division.
const fsT = { 'fitz-softball': { 'sb8-red': { division: '8U Softball' }, 'sb10-blue': { division: '10U Softball' } }, 'marshall-upper': { 'sb12-navy': { division: '12U Softball' }, 'sb10-gray': { division: '10U softball ' } } };
assert.strictEqual(FA.audienceTeams({ title: 'x' }, fsT), null, 'no to = every team');
deq(FA.audienceTeams({ to: 'field', toId: 'fitz-softball' }, fsT).sort(), ['sb10-blue', 'sb8-red']);
deq(FA.audienceTeams({ to: 'div', toId: '10U Softball' }, fsT).sort(), ['sb10-blue', 'sb10-gray'], 'division match ignores case and spaces');
deq(FA.audienceTeams({ to: 'field', toId: 'nowhere' }, fsT), []);
assert.strictEqual(FA.leagueAlert({ kind: 'weather', title: 'Fields closed', to: 'field', toId: 'fitz-softball', toName: 'Fitzgerald Softball' }, 'l2').title, 'LYBS Fitzgerald Softball: Fields closed');
assert.strictEqual(FA.leagueAlert({ kind: 'weather', title: 'Fields closed' }, 'l3').title, 'LYBS: Fields closed');

const games = [
  { id: 'g1', date: '2099-04-08', gameTime: '5:30 PM', opponent: 'Made-up Town', homeAway: 'Home' },
  { id: 'g2', date: '2099-06-01', gameTime: '5:30 PM', opponent: 'Far Off' },
  { id: 'g3', date: '2099-04-09', gameTime: '6:00 PM', opponent: 'Sample City', location: 'Field A' },
];
deq(FA.gameChanges(games, games, '2099-04-06', 'T'), [], 'no change, no buzz');
const moved = JSON.parse(JSON.stringify(games));
moved[0].gameTime = '6:30 PM';
moved[1].status = 'cancelled';      // two months out: no buzz
moved[2].location = 'Field B';
const gc = FA.gameChanges(games, moved, '2099-04-06', '10U Blue');
deq(gc.map(x => x.title), ['10U Blue: game moved', '10U Blue: game field changed']);
assert.ok(gc[0].body.includes('Wed Apr 8, 6:30 PM') && gc[0].body.includes('was Wed Apr 8, 5:30 PM'));
const called = JSON.parse(JSON.stringify(games));
called[0].status = 'postponed';
deq(FA.gameChanges(games, called, '2099-04-06', 'T').map(x => x.title), ['T: game postponed']);
deq(FA.gameChanges(games, games.slice(1), '2099-04-06', 'T').map(x => x.title), ['T: game cancelled'], 'a soon game removed');
assert.strictEqual(FA.gameChanges({ a: games[0] }, { a: games[0] }, '2099-04-06', 'T').length, 0, 'object-shaped lists work too');
const pr = [{ id: 'p1', date: '2099-04-07', time: '18:00' }];
deq(FA.practiceChanges(pr, [], '2099-04-06', 'T').map(x => x.body), ['Practice on Tue Apr 7, 6:00 PM is off.']);
deq(FA.practiceChanges(pr, [{ id: 'p1', date: '2099-04-08', time: '18:00' }], '2099-04-06', 'T').map(x => x.title), ['T: practice moved']);
assert.strictEqual(FA.practiceChanges(pr, [], '2099-05-30', 'T').length, 0, 'a past practice removed is not news');
const fd = FA.fieldDropped('2099-04-07/1730', { team: 'sb10-blue', kind: 'practice' }, '10U Blue', 'Fitzgerald', '2099-04-06');
assert.strictEqual(fd.title, '10U Blue: practice off');
assert.ok(fd.body.startsWith('Practice on Tue Apr 7, 5:30 PM at Fitzgerald'));
assert.strictEqual(FA.fieldDropped('2099-04-20/1730', { team: 'x' }, 'T', 'F', '2099-04-06'), null, 'more than a week out');
assert.strictEqual(FA.joinRequestAlert({ st: 'pending', name: 'Pat Example', player: 'Sam' }, '10U Blue').url, '#access');
assert.ok(!FA.joinRequestAlert({ st: 'pending', name: 'Pat Example', player: 'Sam' }, '10U Blue').body.includes('Sam'), 'the coach alert never names the player');
assert.strictEqual(FA.feedQueuedAlert({ st: 'pending', kind: 'photo', by: 'Pat', text: 'secret' }, 'T').body.includes('secret'), false, 'the post itself stays in the app');
const fp = FA.feedPostedAlert({ kind: 'photo', by: 'Jordan Sample', text: 'secret words', ok: 1, uid: 'u1', photo: true }, '10U Blue');
assert.strictEqual(fp.title, '10U Blue: new photo on the team feed');
assert.strictEqual(fp.body, 'Jordan Sample shared a photo. Tap to see it.');
assert.ok(!fp.body.includes('secret') && !fp.title.includes('secret'), 'the words stay in the app');
assert.strictEqual(FA.feedPostedAlert({ kind: 'shout', by: 'Pat', ok: 1 }, 'T').title, 'T: new post on the team feed');
assert.strictEqual(FA.feedPostedAlert({ kind: 'shout', by: 'Pat' }, 'T'), null, 'nothing until the coach okays it');
{ const idx = fs.readFileSync(path.join(__dirname, '../functions/index.js'), 'utf8');
  assert.ok(/ref: '\/teamFeed\/\{teamId\}\/posts\/\{pid\}'/.test(idx), 'fires on posts/, not the waiting queue');
  assert.ok(/feedPostedAlert\(post, await teamName\(teamId\)\), \['family', 'coach'\], post && post\.uid\)/.test(idx), 'skips the one who posted');
  assert.ok(/if \(skipUid && rec\.uid === skipUid\) return;/.test(idx)); }

// Every alert url is one sw.js lets a tap open.
const sw = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
const tabs = JSON.parse(sw.match(/const ALERT_TABS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
[ta, gc[0], fd, FA.joinRequestAlert({ st: 'pending' }, 'T'), FA.feedQueuedAlert({ st: 'pending' }, 'T'), fp].forEach(p => assert.ok(tabs.includes(p.url), p.url));
const fieldAlerts = fs.readFileSync(path.join(__dirname, '../functions/field-alerts.js'), 'utf8');
(fieldAlerts.match(/url: '([^']+)'/g) || []).forEach(u => assert.ok(tabs.includes(u.slice(6, -1)), u));
assert.ok(/badge: '\.\/assets\/images\/badge-96\.png'/.test(sw), 'branded status-bar badge');
assert.ok(fs.existsSync(path.join(__dirname, '../assets/images/badge-96.png')));

/* ---- fans (js/fan-view.js, Dec 3) ---- */
{
  const F = win.FanView._test;
  let k = 0;
  const fc = F.makeFanCode(() => (k++ % 10) / 10);
  assert.ok(F.isFanCode(fc) && fc.length === 8 && /^[A-Z0-9]{8}$/.test(fc), 'an 8-letter code the rules accept');
  assert.ok(!F.isFanCode('K7PQ3M'), 'a 6-letter team code is not a fan code');
  assert.ok(!win.FamilyJoin._test.validCode(fc), 'and a fan code is not a team code');
  const iv = F.inviteRecord({ team: 'sb10-blue', pid: ' Sam ', forName: '', by: 'u1', byName: 'Pat Example', feed: 0, now: 5 });
  deq(iv, { team: 'sb10-blue', pid: 'Sam', forName: 'A fan', by: 'u1', byName: 'Pat Example', feed: false, at: 5 }, 'trimmed, feed off unless ticked');
  deq(F.joinUpdates('ABCDEFGH', iv, { uid: 'f1', name: 'Sue Example' }, 9), {
    'fans/sb10-blue/f1': { code: 'ABCDEFGH', pid: 'Sam', forName: 'A fan', by: 'u1', feed: false, name: 'Sue Example', at: 9 },
    'fanInvites/ABCDEFGH/used': { uid: 'f1', name: 'Sue Example', at: 9 },
  }, 'joining copies what the family allowed and marks the invite used, in one update');
  assert.ok(F.validRecapUrl('https://web.gc.com/teams/abc/schedule/xyz/recap'));
  assert.ok(F.validRecapUrl(' https://gc.com/game-123 '));
  assert.ok(!F.validRecapUrl('http://web.gc.com/x'), 'https only');
  assert.ok(!F.validRecapUrl('https://evil-gc.com/x') && !F.validRecapUrl('https://gc.com.evil.io/x'), 'gc.com only');
  assert.ok(!F.validRecapUrl('javascript:alert(1)') && !F.validRecapUrl('https://web.gc.com/"><img>'), 'nothing that breaks out of the link');
  const gs = [{ id: 'a', date: '2099-04-01', ourScore: 9, oppScore: 4 }, { id: 'b', date: '2099-04-20', gameTime: '6:00 PM' }, { id: 'c', date: '2099-04-08' }, { id: 'd', date: '2099-04-07', ourScore: 2, oppScore: 3 }, { id: 'e', date: '2099-04-02' }];
  deq(F.upcoming(gs, '2099-04-06').map(g => g.id), ['c', 'b'], 'upcoming: still to play, soonest first');
  deq(F.results(gs).map(g => g.id), ['d', 'a'], 'results: newest first');
  const ls = F.lineScoreHtml({ us: { scores: [0, 3, 1], totals: [4, 7, 1] }, them: { scores: [2, 0], totals: [2, 5, 0] } }, 'Groton');
  assert.ok(/<th>3<\/th><th>R<\/th>/.test(ls) && />x<\/td>/.test(ls) && /Groton/.test(ls), 'line score: innings, R H E, x for the inning not batted');
  assert.strictEqual(F.lineScoreHtml(null), '');
  const sched = fs.readFileSync(path.join(__dirname, '../js/schedule.js'), 'utf8');
  assert.ok(/recapUrl: validRecapUrl\(g\.recapUrl\)/.test(sched), 'the public schedule carries only a checked recap link');
  assert.ok(/root\.child\('fans'\)\.child\(\$teamId\)\.child\(auth\.uid\)\.child\('feed'\)\.val\(\) == true/.test(fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8')), 'the feed opens to a fan only with feed allowed');
}

/* ---- Directions pop-up (js/field-directions.js, Dec 3) ---- */
{
  const D = ctx.FieldDirections._test;
  deq(D.parsePin('42.5548, -71.6923'), { lat: 42.5548, lng: -71.6923 }, 'a pin from the card');
  assert.strictEqual(D.parsePin('690 Reservoir Rd'), null, 'an address is not a pin');
  assert.strictEqual(D.parsePin('142, -71'), null, 'out of range');
  const e = D.estimate({ lat: 42.5946, lng: -71.7246 }, { lat: 42.554832, lng: -71.6923313 });
  assert.ok(e.mi > 3 && e.mi < 5 && e.min >= 6 && e.min <= 10, 'about 3-5 miles, under ten minutes: ' + JSON.stringify(e));
  assert.strictEqual(D.fmtMiles(3.456), '3.5 mi'); assert.strictEqual(D.fmtMiles(0.1), 'under 0.2 mi'); assert.strictEqual(D.fmtMiles(14.6), '15 mi');
  assert.strictEqual(D.fmtMins(7.4), '7 min'); assert.strictEqual(D.fmtMins(75), '1 hr 15 min'); assert.strictEqual(D.fmtMins(120), '2 hr');
  const fr = D.frame([{ lat: 42.5946, lng: -71.7246 }, { lat: 42.554832, lng: -71.6923313 }]);
  assert.ok(fr.z >= 11 && fr.z <= 14, 'a town-sized zoom for a town-sized drive: ' + fr.z);
  // Field info comes from the app's Facilities list.
  const info = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/league-info.json'), 'utf8'));
  const fac = n => info.facilities.find(f => f.name === n);
  assert.strictEqual(D.facilityFor(info.facilities, 'Marshall Upper, Marshall Park').name, 'Marshall Park', 'a practice at Marshall finds Marshall Park');
  assert.strictEqual(D.facilityFor(info.facilities, 'Marshall Upper').name, 'Marshall Park', 'the Field Time field name finds it too');
  assert.strictEqual(D.facilityFor(info.facilities, 'Fitzgerald Field').name, 'Fitzgerald Field');
  assert.strictEqual(D.facilityFor(info.facilities, 'Made-up Town Park'), null);
  // Both pins were once two miles off, past the wrong side of town.
  ['Marshall Park', 'Powell Field'].forEach(n => { const m = D.estimate({ lat: 42.5946, lng: -71.7246 }, fac(n)).mi; assert.ok(m < 1, `${n} is pinned near the middle of town: ${m} mi`); });
  deq(fac('Marshall Park').amenities, ['restrooms', 'snack'], 'Marshall: restrooms and the snack shack, from Facilities');
  deq(fac('Fitzgerald Field').amenities, ['restrooms'], 'Fitzgerald: restrooms, no concession listed');
  deq(fac('McNally Park').amenities, ['restrooms', 'snack', 'seating']);
  deq(fac('Powell Field').amenities, ['restrooms', 'snack']);
  deq(Object.keys(D.haveFor(fac('Marshall Park'), null)), ['restrooms', 'snack']);
  deq(Object.keys(D.haveFor(fac('Marshall Park'), { snack: false, lights: true })), ['restrooms', 'lights'], 'an admin can take one off and add one');
  const pills = D.pillsHtml(D.haveFor(fac('Marshall Park'), null), fac('Marshall Park').diamonds);
  assert.ok(/Restrooms/.test(pills) && /Snack Shack/.test(pills) && /bases at 60/.test(pills) && !/Sample/.test(pills), 'pills and diamonds, nothing made up');
  assert.ok(/Nothing listed/.test(D.pillsHtml({}, [])), 'nothing in Facilities says so');
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8')).rules.fieldSched.amenities;
  deq(Object.keys(rules.$fieldId).filter(k => !/^[.$]/.test(k) && k !== 'pin').sort(), Array.from(ctx.FieldDirections.AMENITIES, a => a.k).sort(), 'every pill has a rule, and no more');
}

console.log('family tests passed');
