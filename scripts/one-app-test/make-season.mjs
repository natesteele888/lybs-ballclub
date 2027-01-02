// The made-up spring the one-app test copy opens on. Every kid, coach, score
// and song in it is invented.
//   node scripts/one-app-test/make-season.mjs SCHEDULER_DEMO_SEASON_JSON
// Starts from the scheduler demo's season (scripts/schedule-demo/season.json on
// branch claude/project-thread-xxlg1d) and adds rosters, songs and scores.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const db = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), F = db.fieldSched, TODAY = '2027-05-18';
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };

// The Minors game moves to the day the copy opens on, so both coaches have one tonight.
const mc = F.slots.mcnally; const game = mc['2027-05-19']['1730'], prac = mc['2027-05-18']['1830'];
mc['2027-05-18'] = { 1730: game }; mc['2027-05-19'] = { 1830: prac };
for (const d of ['2027-05-18', '2027-05-19']) for (const t of ['minors-blue', 'minors-black']) delete (F.nights[d] || {})[t];
Object.assign(F.nights['2027-05-18'], { 'minors-blue': { f: 'mcnally', t: '1730' }, 'minors-black': { f: 'mcnally', t: '1730' } });

const kids = {
  'minors-blue': ['Milo Finch', 'Ozzie Harrow', 'Teddy Marsh', 'Jonah Pike', 'Wes Calloway', 'Arlo Binx', 'Remy Stroud', 'Gus Whitlock', 'Nico Farrow', 'Beck Tansley', 'Otis Lark', 'Cal Dunmore'],
  'majors-blue': ['Rowan Sayer', 'Theo Brandt', 'Silas Cobb', 'Ezra Nash', 'Dex Holloway', 'Jude Mercer', 'Felix Orr', 'Hank Tully', 'Leo Vance', 'Sam Ridley', 'Cruz Pell', 'Max Underhill'],
};
const nums = [3, 5, 7, 8, 11, 12, 14, 17, 21, 22, 24, 27], pos = ['SS', 'CF', 'P', 'C', '2B', '3B', '1B', 'LF', 'RF', 'P', 'CF', '2B'];
const tunes = ['Rally Cap', 'Dugout Stomp', 'Night Game', 'Big League Bounce', 'Dirt Infield', 'Seventh Inning Surf', 'Extra Bases', 'Turbo Slide', 'Bubble Gum Beat', 'Walk-Off Waltz', 'Chalk Line Funk', 'Home Run Trot'];
db.teams = {}; db.gameDay = {};
for (const t of Object.keys(kids)) {
  const roster = kids[t].map((name, i) => ({ id: `${t}-${i + 1}`, name, number: String(nums[i]), position: pos[i] })), songs = {}, asks = {};
  roster.forEach((p, i) => { const k = (i * 5 + (t === 'majors-blue' ? 3 : 0)) % 12, s = { kind: 'demo', tune: k, title: tunes[k], start: 0, secs: 15 }; if (i === 10) asks.r1 = Object.assign({ pid: p.id, st: 'pending', by: 'A parent', at: '2027-05-17T20:00:00Z' }, s); else if (i !== 8) songs[p.id] = s; });
  db.teams[t] = { roster, walkupSongs: songs, songRequests: asks };
  db.gameDay[t] = { how: t === 'majors-blue' ? 'gc' : 'simple', order: roster.map(p => p.id), games: {} };
}
db.walkupLibrary = Object.fromEntries(tunes.map((title, tune) => [`t${tune}`, { title, tune }])); // the league's songs
// One family that's in with a song waiting, one waiting to be let in, and the codes.
db.joinCodesByTeam = { 'minors-blue': 'KNGHT7', 'majors-blue': 'BRANDT' }; db.joinCodes = { KNGHT7: 'minors-blue', BRANDT: 'majors-blue' };
const ask = db.teams['minors-blue'].songRequests.r1; db.teams['minors-blue'].songRequests = {};
db.teamFamilies = { 'minors-blue': { 'demo-family': { name: 'Pat Lark', player: 'Otis', kids: { 'minors-blue-11': { player: 'Otis', num: '24' } } } } };
db.familySongs = { 'minors-blue': { 'demo-family': { r1: Object.assign(ask, { by: 'Pat Lark' }) } } };
db.joinRequests = { 'minors-blue': { 'demo-waiting': { name: 'Sam Pike', email: 'sam@example.com', code: 'KNGHT7', st: 'pending', at: Date.parse('2027-05-18T12:00:00Z'), rel: 'parent', player: 'Jonah', note: '#8' } } };
// Scores for the games already played, and the rest of each division.
const field = { 'minors-blue': 'mcnally', 'majors-blue': 'marshall-lower' }, name = (f, t) => F.teams[f][t].name;
const inns = total => { const l = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < total; i++) l[rnd(6)]++; return l; };
const want = [[7, 3], [4, 5], [9, 6], [6, 2], [3, 3], [8, 5], [5, 7], [10, 4]];
for (const t of Object.keys(field)) {
  const f = field[t]; let n = 0;
  for (const d of Object.keys(F.slots[f]).sort()) for (const [time, x] of Object.entries(F.slots[f][d])) {
    if (x.kind !== 'game' || d >= TODAY || x.st || (x.team !== t && x.oppTeam !== t)) continue;
    const home = x.team === t, opp = home ? (x.oppTeam ? name(f, x.oppTeam) : x.opp) : name(f, x.team), [a, b] = want[n++ % want.length];
    const g = { st: 'final', how: db.gameDay[t].how, us: home ? 'home' : 'away', opp, date: d, t: time, place: F.fields[f].name, inn: 6, half: 'bot', outs: 0, countOuts: true, line: home ? { home: inns(a), away: inns(b) } : { away: inns(a), home: inns(b) }, order: db.gameDay[t].order, at: 0, at2: 1 };
    db.gameDay[t].games[`f-${f}_${d}_${time}`] = g;
  }
  // The latest one has no score yet, so "Add the score" has something to do.
  const ids = Object.keys(db.gameDay[t].games).sort(); delete db.gameDay[t].games[ids[ids.length - 1]];
  console.log(t, ids.length - 1, 'scores');
}
const round = (us, teams) => { const out = []; for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) { const h = 2 + rnd(9), a = 1 + rnd(8); out.push({ h: teams[i], a: teams[j], hs: h, as: a }); } return out; };
db.leagueResults = { minors: round('Minors Blue', ['Minors Black', 'Ashford', 'Millbrook', 'Fairview', 'Cedar Hill']), '12u-majors': round('Majors Blue', ['Majors Black', 'Majors White', 'Ashford', 'Millbrook', 'Fairview']) };
// Two other games already going when the copy opens.
db.gameDayLive = { [TODAY]: {} };
for (const f of Object.keys(F.slots)) for (const [time, x] of Object.entries(F.slots[f][TODAY] || {})) if (x.kind === 'game' && !['mcnally', 'marshall-lower'].includes(f) && Object.keys(db.gameDayLive[TODAY]).length < 2) db.gameDayLive[TODAY][`f-${f}_${TODAY}_${time}`] = { home: name(f, x.team), away: x.oppTeam ? name(f, x.oppTeam) : x.opp, h: 2 + rnd(4), a: 1 + rnd(4), inn: 2 + rnd(2), half: rnd(2) ? 'top' : 'bot', st: 'live', how: 'simple', t: time, place: F.fields[f].name };
fs.writeFileSync(path.join(here, 'season.json'), JSON.stringify(db).replaceAll('Marshall Park Baseball', 'Powell Field').replaceAll('Marshall Park Softball', 'Marshall Softball Field') + '\n'); // what the league calls them
console.log('written', JSON.stringify(db).length, 'bytes; live now', Object.keys(db.gameDayLive[TODAY]).length);
