// The pretend league for the shakedown: made-up teams, coaches and players
// for the test copy and the season simulations. Nothing in it is real, and
// nothing in it goes near the live database.
//   node scripts/shakedown/make-league.mjs [out dir]
// writes league.json (people and teams, both sizes), db-small.json and
// db-large.json (the same thing as a database tree the app can read).
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2] || '/mnt/project-files/shakedown';
const YEAR = 2027;

/* ---------- Fields: the seven the app already has (js/field-schedule.js) ---------- */
const FIELDS = {
  'fitz-softball': { name: 'Fitzgerald Park Softball', site: 'Fitzgerald Park', sport: 'Softball', divisions: ['8U Softball', '10U Softball'], live: true, order: 1 },
  'marshall-upper': { name: 'Marshall Park Softball', site: 'Marshall Park', sport: 'Softball', divisions: ['12U Softball', '16U Softball'], live: true, order: 2 },
  'marshall-lower': { name: 'Marshall Park Baseball', site: 'Marshall Park', sport: 'Baseball', divisions: ['12U / Majors'], live: true, order: 3 },
  mcnally: { name: 'McNally Park', site: 'McNally Park', sport: 'Baseball', divisions: ['Minors'], live: true, order: 4 },
  'fitz-baseball': { name: 'Fitzgerald Park Baseball', site: 'Fitzgerald Park', sport: 'Baseball', divisions: ['Rookies'], live: true, order: 5 },
  'passios-tball-1': { name: 'TC Passios Field 1', site: 'TC Passios Fields', sport: 'T-Ball', divisions: ['Coed T-Ball'], live: true, order: 6 },
  'passios-tball-2': { name: 'TC Passios Field 2', site: 'TC Passios Fields', sport: 'T-Ball', divisions: ['Coed T-Ball'], live: true, order: 7 },
};

/* ---------- Teams: [id, name, division, field, color, kids, sizes] ----------
   Baseball ids are the app's own (js/team-registry.js). Softball and T-ball
   teams aren't in that registry yet, so theirs follow the test copy's style. */
const S = 'small', L = 'large', B = [S, L];
const TEAMS = [
  ['tb-red', 'T-Ball Red', 'Coed T-Ball', 'passios-tball-1', '#E8599E', 8, B],
  ['tb-blue', 'T-Ball Blue', 'Coed T-Ball', 'passios-tball-1', '#2E52E8', 8, B],
  ['tb-orange', 'T-Ball Orange', 'Coed T-Ball', 'passios-tball-1', '#FF9A5A', 8, B],
  ['tb-purple', 'T-Ball Purple', 'Coed T-Ball', 'passios-tball-1', '#b98af0', 7, [L]],
  ['tb-green', 'T-Ball Green', 'Coed T-Ball', 'passios-tball-2', '#5fd989', 8, B],
  ['tb-gold', 'T-Ball Gold', 'Coed T-Ball', 'passios-tball-2', '#C9A227', 8, B],
  ['tb-teal', 'T-Ball Teal', 'Coed T-Ball', 'passios-tball-2', '#6ea8c9', 7, B],
  ['tb-gray', 'T-Ball Gray', 'Coed T-Ball', 'passios-tball-2', '#7E8284', 7, [L]],
  ['rookies-black', 'Rookies Black', 'Rookies', 'fitz-baseball', '#2B2B2E', 11, B],
  ['rookies-blue', 'Rookies Blue', 'Rookies', 'fitz-baseball', '#2563EB', 11, B],
  ['rookies-white', 'Rookies White', 'Rookies', 'fitz-baseball', '#C9CED6', 10, [L]],
  ['rookies-gold', 'Rookies Gold', 'Rookies', 'fitz-baseball', '#C9A227', 10, [L]],
  ['minors-black', 'Minors Black', 'Minors', 'mcnally', '#2B2B2E', 12, B],
  ['minors-blue', 'Minors Blue', 'Minors', 'mcnally', '#2563EB', 12, B],
  ['majors-black', 'Majors Black', '12U / Majors', 'marshall-lower', '#2B2B2E', 12, B],
  ['majors-blue', 'Majors Blue', '12U / Majors', 'marshall-lower', '#2563EB', 12, B],
  ['sb8-blue', '8U Blue', '8U Softball', 'fitz-softball', '#6ea8c9', 10, B],
  ['sb8-gray', '8U Gray', '8U Softball', 'fitz-softball', '#7E8284', 10, B],
  ['sb8-pink', '8U Pink', '8U Softball', 'fitz-softball', '#E8599E', 9, [L]],
  ['sb8-green', '8U Green', '8U Softball', 'fitz-softball', '#5fd989', 9, [L]],
  ['sb10-blue', '10U Blue', '10U Softball', 'fitz-softball', '#2E52E8', 11, B],
  ['sb10-gray', '10U Gray', '10U Softball', 'fitz-softball', '#8e5bd6', 11, B],
  ['sb12-navy', '12U Navy', '12U Softball', 'marshall-upper', '#1A2CBD', 12, B],
  ['sb12-red', '12U Red', '12U Softball', 'marshall-upper', '#E8599E', 12, B],
  ['sb16-gold', '16U Gold', '16U Softball', 'marshall-upper', '#C9A227', 12, [L]],
];

/* ---------- Field rules ----------
   src: 'nathan' his own numbers, 'website' the LYBS program pages (read Dec 25 2026),
   'placeholder' my pick until the league says. */
const pr = (...x) => x.map(([start, end, kind]) => ({ start, end, kind: kind || 'any' }));
const WEEKEND_SAT = pr(['0900', '1030', 'practice'], ['1030', '1200', 'practice'], ['1200', '1330', 'practice']);
const WEEKEND_SUN = pr(['1300', '1430', 'practice'], ['1430', '1600', 'practice']);
const base = {
  seasonStart: `${YEAR}-04-01`, seasonEnd: `${YEAR}-06-18`, gameStart: `${YEAR}-04-26`, gameEnd: `${YEAR}-06-18`, homeGames: 8, gameEarliest: '1730',
  practiceMin: 60, practiceMax: 90, practiceDoneEarly: '1915', practiceDoneLate: '2000', lateFrom: `${YEAR}-05-17`, minPractices: 2, practicesPerWeek: 2,
  planTeams: 2, blackouts: [`${YEAR}-05-31`], closedDays: [], closedNote: '', firstPick: '', firstPickUntil: '',
};
const wk = (a, sat, sun) => ({ 0: sun, 1: a, 2: a, 3: a, 4: a, 5: a, 6: sat });
const ANY = pr(['1730', '1930']);
const SETTINGS = {
  // Nathan's softball numbers (Nov 19): 5 teams, 6 home games each Apr 26 - Jun 4,
  // games 5:30 or later, practices 60 to 90 min, done by 7:15 then 8:00.
  'fitz-softball': Object.assign({}, base, { seasonStart: `${YEAR}-04-05`, seasonEnd: `${YEAR}-06-04`, gameEnd: `${YEAR}-06-04`, homeGames: 6, minPractices: 5, blackouts: [], blocks: wk(ANY, WEEKEND_SAT, WEEKEND_SUN) }),
  'marshall-upper': Object.assign({}, base, { blocks: wk(ANY, pr(['1000', '1130', 'practice'], ['1400', '1600']), pr(['1300', '1430', 'practice'], ['1600', '1800'])) }),
  'marshall-lower': Object.assign({}, base, { blocks: wk(pr(['1730', '1945']), WEEKEND_SAT, WEEKEND_SUN) }),
  mcnally: Object.assign({}, base, { blocks: wk(pr(['1730', '1945']), WEEKEND_SAT, WEEKEND_SUN) }),
  'fitz-baseball': Object.assign({}, base, { homeGames: 6, blocks: wk(pr(['1730', '1930']), pr(['0900', '1030', 'practice'], ['1030', '1200', 'practice'], ['1500', '1700']), WEEKEND_SUN) }),
};
const TBALL = {
  seasonStart: `${YEAR}-04-12`, seasonEnd: `${YEAR}-06-04`, gameStart: `${YEAR}-04-12`, gameEnd: `${YEAR}-06-04`, homeGames: 0, gameEarliest: '1700',
  practiceMin: 45, practiceMax: 45, practiceDoneEarly: '1930', practiceDoneLate: '1930', lateFrom: `${YEAR}-04-12`, minPractices: 8, practicesPerWeek: 2, gamesCount: true,
  planTeams: 4, blackouts: [19, 20, 21, 22, 23].map(d => `${YEAR}-04-${d}`).concat(`${YEAR}-05-31`), closedDays: [], closedNote: '', firstPick: '', firstPickUntil: '',
  blocks: wk(pr(['1700', '1750'], ['1750', '1840'], ['1840', '1930']), [], []),
};
SETTINGS['passios-tball-1'] = TBALL; SETTINGS['passios-tball-2'] = TBALL;
const SETTINGS_SOURCE = {
  'fitz-softball': 'Nathan’s own numbers (Nov 19). Weekend blocks and the late-season date are the app’s starter picks.',
  'marshall-upper': 'Game nights and times from the league’s softball page (12U Mon/Wed 6 PM or Sat 2 PM, 16U weekends at 4 or 6 PM). Everything else placeholder.',
  'marshall-lower': 'Placeholder. Baseball games start Apr 26 (league).', mcnally: 'Placeholder. Baseball games start Apr 26 (league).', 'fitz-baseball': 'Placeholder. Baseball games start Apr 26 (league).',
  'passios-tball': 'League’s Coed T-Ball page: weeknights 5:00 to 7:30 PM, 40 to 50 minutes, two practices or games a week per team, about 8 teams, mid-April to early June, none in April vacation week or on weekends, no makeups. Placeholder: the exact first and last day, the three 50-minute slots a night, and which four teams use which field.',
};

/* ---------- Skill levels ---------- */
const SKILLS = {
  lost: { what: 'Barely uses apps. Opens it only when someone tells them to.', opensPerWeek: 0.5, mistakeRate: 0.35, habits: ['skips the walk-through', 'taps the wrong day or field', 'never opens More', 'asks another coach in person instead of the app', 'leaves a swap ask unanswered for days', 'forgets which email they signed up with'] },
  shaky: { what: 'Can book when the steps are in front of them. Gets stuck on anything new.', opensPerWeek: 1.5, mistakeRate: 0.2, habits: ['double-taps Book', 'uses the back button mid-booking', 'books then forgets', 'can’t find a booking once it’s made', 'reads the first line of a message only'] },
  steady: { what: 'Average parent-coach. Texts and calendars daily.', opensPerWeek: 3, mistakeRate: 0.08, habits: ['books a week or two ahead', 'answers asks in a day', 'turns on phone alerts if asked', 'checks on the way to the field'] },
  handy: { what: 'Picks up any app in a minute.', opensPerWeek: 5, mistakeRate: 0.03, habits: ['books several weeks at once', 'offers and asks for swaps', 'uses the Coaching tab for plans', 'adds the schedule to their calendar'] },
  savvy: { what: 'Pushes every button. Finds the edges.', opensPerWeek: 8, mistakeRate: 0.02, habits: ['uses phone and laptop at once', 'grabs prime times the minute they open', 'tries the season export and every setting', 'reports bugs'] },
  builder: { what: 'Made the thing. Coaches, sits on the board and is the admin.', opensPerWeek: 12, mistakeRate: 0.01, habits: ['switches between Coach and Board all day', 'changes settings mid-season', 'fixes other coaches’ bookings', 'tests on the live phone app'] },
};

/* ---------- Coaches: [first, last, skill, device, {small teams}, {large teams}, extras] ----------
   27 people. Every name is made up. */
const C = (first, last, skill, device, small, large, x) => Object.assign({ first, last, skill, device, small, large }, x || {});
const COACHES = [
  C('Robin', 'Tinker', 'builder', 'android', ['majors-blue'], ['majors-blue'], { board: true, admin: true, role: 'head' }),
  C('Marlow', 'Quill', 'savvy', 'iphone', ['sb12-navy'], ['sb12-navy'], { board: true, dev: true }),
  C('Tansy', 'Brook', 'handy', 'android', ['sb10-blue'], ['sb10-blue'], { board: true }),
  C('Ellery', 'Moss', 'steady', 'iphone', ['tb-red'], ['tb-red'], { board: true }),
  C('Juniper', 'Vale', 'steady', 'iphone', ['tb-blue', 'sb8-blue'], ['tb-blue', 'sb8-blue']),
  C('Corin', 'Ashby', 'handy', 'android', ['tb-orange', 'rookies-black'], ['tb-orange', 'rookies-black']),
  C('Wren', 'Holloway', 'savvy', 'laptop', ['minors-black', 'sb8-gray'], ['minors-black', 'sb8-gray']),
  C('Dorian', 'Pike', 'shaky', 'android', ['tb-green', 'rookies-blue'], ['tb-green', 'rookies-blue']),
  C('Otis', 'Fennimore', 'lost', 'android', ['tb-gold'], ['tb-gold']),
  C('Petra', 'Lindgrove', 'lost', 'iphone', ['tb-teal'], ['tb-teal']),
  C('Barnaby', 'Crisp', 'lost', 'laptop', ['majors-black'], ['majors-black']),
  C('Imogen', 'Starling', 'shaky', 'iphone', ['sb10-gray'], ['sb10-gray']),
  C('Fenn', 'Castleton', 'steady', 'android', ['minors-blue'], ['minors-blue']),
  C('Odessa', 'Wick', 'steady', 'iphone', ['sb12-red'], ['sb12-red']),
  C('Percy', 'Thistle', 'shaky', 'android', ['tb-red'], ['tb-purple'], { small: ['tb-red'], smallRole: 'assistant' }),
  C('Saffron', 'Dell', 'steady', 'iphone', ['tb-gold'], ['tb-gray'], { smallRole: 'assistant' }),
  C('Linus', 'Oakhart', 'handy', 'iphone', ['rookies-black'], ['rookies-white'], { smallRole: 'assistant' }),
  C('Beatrix', 'Rowe', 'shaky', 'laptop', ['rookies-blue'], ['rookies-gold'], { smallRole: 'assistant' }),
  C('Hollis', 'Greenbank', 'steady', 'android', ['sb8-blue'], ['sb8-pink'], { smallRole: 'assistant' }),
  C('Clementine', 'Marsh', 'lost', 'iphone', ['sb8-gray'], ['sb8-green'], { smallRole: 'assistant' }),
  C('Jasper', 'Underhill', 'handy', 'android', ['sb12-navy'], ['sb16-gold'], { smallRole: 'assistant' }),
  C('Mabel', 'Fairweather', 'steady', 'iphone', [], ['tb-gold'], { role: 'assistant' }),
  C('Rufus', 'Penhale', 'shaky', 'android', [], ['majors-black'], { role: 'assistant' }),
  C('Ottilie', 'Brandt', 'savvy', 'android', [], ['majors-blue'], { role: 'assistant' }),
  C('Gideon', 'Larkspur', 'steady', 'laptop', [], ['minors-black'], { role: 'assistant' }),
  C('Florence', 'Tidewell', 'shaky', 'laptop', [], [], { board: true }),
  C('Angus', 'Merriweather', 'handy', 'laptop', [], [], { board: true }),
];
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const accounts = COACHES.map(c => {
  const id = `${slug(c.first)}-${slug(c.last)}`;
  return {
    uid: `pl-${id}`, name: `${c.first} ${c.last}`, email: `${id.replace('-', '.')}@example.com`, skill: c.skill, device: c.device,
    teams: { small: c.small, large: c.large },
    role: { small: c.small.length ? (c.smallRole || c.role || 'head') : (c.board ? 'board' : 'not in the small league'), large: c.large.length ? (c.role || 'head') : 'board' },
    board: !!c.board, admin: !!c.admin, devDirector: !!c.dev,
  };
});

/* ---------- Made-up rosters ---------- */
const KID = ['Ada', 'Ben', 'Cleo', 'Dash', 'Edie', 'Finn', 'Gus', 'Hattie', 'Ike', 'Joss', 'Kit', 'Lola', 'Milo', 'Nell', 'Otto', 'Pip', 'Quinn', 'Remy', 'Sage', 'Theo', 'Uma', 'Vic', 'Willa', 'Xan', 'Yara', 'Zeke'];
const roster = (ti, n) => Array.from({ length: n }, (_, i) => ({ name: `${KID[(ti * 5 + i * 3) % KID.length]} ${'ABCDEFGHJKLMNPRSTW'[(ti + i) % 18]}.`, number: String(i + 1) }));
const teams = TEAMS.map(([id, name, division, field, color, kids, sizes], i) => ({
  id, name, division, sport: /softball/i.test(division) ? 'Softball' : /t-ball/i.test(division) ? 'T-Ball' : 'Baseball', field, color, sizes, kids, roster: roster(i, kids), inRegistry: field === 'mcnally' || field === 'marshall-lower' || ['rookies-black', 'rookies-blue', 'rookies-white'].includes(id),
}));

function db(size) {
  const on = teams.filter(t => t.sizes.includes(size)), out = {
    boardMembers: {}, accessAdmins: {}, coachingDirectors: {}, people: {}, access: {}, teams: {},
    fieldSched: { fields: FIELDS, settings: {}, teams: {} },
  };
  accounts.forEach(a => {
    const mine = a.teams[size];
    if (!mine.length && !a.board) return;
    out.people[a.uid] = { name: a.name, email: a.email };
    if (a.board) out.boardMembers[a.uid] = true;
    if (a.admin) out.accessAdmins[a.email.replace(/\./g, ',')] = true;
    if (a.devDirector) out.coachingDirectors[a.uid] = true;
    mine.forEach(t => { (out.access[t] = out.access[t] || {})[a.uid] = 'coach'; });
  });
  on.forEach(t => {
    (out.fieldSched.teams[t.field] = out.fieldSched.teams[t.field] || {})[t.id] = { name: t.name, division: t.division, color: t.color };
    out.teams[t.id] = { roster: t.roster };
  });
  Object.keys(FIELDS).forEach(f => { out.fieldSched.settings[f] = Object.assign({}, SETTINGS[f], { planTeams: Object.keys(out.fieldSched.teams[f] || {}).length }); });
  return out;
}

/* ---------- Check, then write ---------- */
const ids = new Set(teams.map(t => t.id));
for (const size of B) {
  const on = new Set(teams.filter(t => t.sizes.includes(size)).map(t => t.id)), heads = {};
  accounts.forEach(a => a.teams[size].forEach(t => {
    if (!ids.has(t) || !on.has(t)) throw new Error(`${a.name}: ${t} isn't in the ${size} league`);
    if (a.role[size] === 'head') heads[t] = (heads[t] || 0) + 1;
  }));
  on.forEach(t => { if (heads[t] !== 1) throw new Error(`${size}: ${t} has ${heads[t] || 0} head coaches`); });
}
const count = size => {
  const by = {}; teams.filter(t => t.sizes.includes(size)).forEach(t => { by[t.division] = (by[t.division] || 0) + 1; });
  const people = accounts.filter(a => a.teams[size].length || a.board);
  return { teams: Object.values(by).reduce((a, b) => a + b, 0), byDivision: by, accounts: people.length, coaches: people.filter(a => a.teams[size].length).length };
};
const league = {
  about: 'Pretend league for the LYBS Coaches app shakedown. Every person, email and player is made up. Test copy and local simulations only, never the live database.',
  season: YEAR, sizes: { small: count(S), large: count(L) },
  skills: SKILLS, fields: FIELDS, settings: SETTINGS, settingsSource: SETTINGS_SOURCE, teams, accounts,
};
fs.mkdirSync(OUT, { recursive: true });
const put = (n, o) => fs.writeFileSync(path.join(OUT, n), JSON.stringify(o, null, 1) + '\n');
put('league.json', league); put('db-small.json', db(S)); put('db-large.json', db(L));
console.log(JSON.stringify(league.sizes, null, 1));
