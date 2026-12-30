// The made-up mid-season spring the scheduler demo shows (invented teams and coaches only).
//   node scripts/schedule-demo/make-season.mjs   -> scripts/schedule-demo/season.json
// Starts from the shakedown's pretend league, adds a third Majors team, fills the
// spring with the app's own booking checks, then sets the week of May 17 up to look at.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const SRC = process.argv[2] || '/mnt/project-files/shakedown';
const db0 = JSON.parse(fs.readFileSync(path.join(SRC, 'db-large.json'), 'utf8'));
db0.fieldSched.teams['marshall-lower']['majors-white'] = { name: 'Majors White', division: '12U / Majors', color: '#8A93A6' };
db0.fieldSched.settings['marshall-lower'].planTeams = 3;
// The times Matt set on Dec 30: two practices a night, 5:00 and 6:30, a game from 5:30
// takes both, and Brigade (travel club) has both fields Saturdays and Sundays until 4.
const two = [{ start: '1700', end: '1830', kind: 'practice' }, { start: '1830', end: '2000', kind: 'practice' }], night = [two[0], { start: '1730', end: '1945', kind: 'game' }, two[1]];
for (const f of ['marshall-lower', 'mcnally']) {
  const s = db0.fieldSched.settings[f], end = f === 'mcnally' ? [] : two;
  s.blocks = { 0: end, 1: night, 2: night, 3: night, 4: night, 5: night, 6: end };
  s.holds = [6, 0].map(day => ({ day, start: '0800', end: '1600', why: 'Brigade' })); s.practiceDoneEarly = '2000';
}
db0.people['pl-hugo-larch'] = { name: 'Hugo Larch' };
db0.access['majors-white'] = { 'pl-hugo-larch': 'coach' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-'));
for (const s of ['small', 'large']) fs.writeFileSync(path.join(tmp, `db-${s}.json`), JSON.stringify(db0));
execFileSync('node', [path.join(root, 'scripts/shakedown/fill-league.mjs'), tmp], { stdio: 'inherit' });
const db = JSON.parse(fs.readFileSync(path.join(tmp, 'season-large.json'), 'utf8')), F = db.fieldSched;

const win = { escapeHtml: s => String(s), uid: p => p, todayIso: () => '2027-05-18', console, Date, Promise }; win.window = win;
vm.runInContext(fs.readFileSync(path.join(root, 'js/field-schedule.js'), 'utf8'), vm.createContext(win));
const T = win.FieldSchedule._test, TODAY = '2027-05-18', NOW = Date.UTC(2027, 4, 18, 13), H = 3600e3;
const coach = t => db.people[Object.keys(db.access[t])[0]].name;
const flat = f => T.flatSlots(F.slots[f]).sort((a, b) => a.key.localeCompare(b.key));
const drop = (f, key) => { const [d, t] = key.split('/'); delete F.slots[f][d][t]; if (!Object.keys(F.slots[f][d]).length) delete F.slots[f][d]; };
F.requests = {}; F.inbox = {}; F.log = {};
// Twice in one day for one team: the later practice goes (nobody would book that).
for (const f of Object.keys(F.slots)) { const day = {}; for (const x of flat(f).sort((a, b) => (a.kind === 'game' ? 0 : 1) - (b.kind === 'game' ? 0 : 1) || a.key.localeCompare(b.key))) {
  const ks = [x.team, x.oppTeam].filter(Boolean).map(t => `${t} ${x.date}`);
  if (x.kind === 'practice' && ks.some(k => day[k])) drop(f, x.key); else ks.forEach(k => { day[k] = 1; });
} }

// The opening week on the two fields people look at first: game nights that take both
// practice times, nights with one practice in, and one practice left to book for each coach.
const week = {
  'marshall-lower': { me: 'majors-blue', other: 'majors-black', want: '2027-05-19/1700', give: '2027-05-22/1830', set: [
    ['17/1730', 'majors-black', 'majors-white'], ['18/1730', 'majors-blue', 'majors-white'], ['19/1700', 'majors-blue'], ['19/1830', 'majors-white'], ['20/1730', 'majors-white', 'majors-blue'], ['21/1700', 'majors-black'], ['22/1830', 'majors-black']] },
  mcnally: { me: 'minors-blue', other: 'minors-black', want: '2027-05-21/1700', give: '2027-05-20/1700', set: [
    ['17/1730', 'minors-black', 'minors-blue'], ['18/1830', 'minors-black'], ['19/1730', 'minors-blue', 'minors-black'], ['20/1700', 'minors-black'], ['21/1700', 'minors-blue']] }
};
for (const [f, { me, other, want, give, set }] of Object.entries(week)) {
  for (const d of T.weekDates('2027-05-17')) { delete F.slots[f][d]; Object.keys(F.teams[f]).forEach(t => { if (F.nights[d]) delete F.nights[d][t]; }); }
  for (const [k, team, oppTeam] of set) {
    const [day, t] = k.split('/'), d = `2027-05-${day}`, rec = { at: Date.UTC(2027, 2, 20), by: coach(team), team };
    (F.slots[f][d] = F.slots[f][d] || {})[t] = Object.assign(rec, oppTeam ? { kind: 'game', oppTeam } : { kind: 'practice', mins: 90 });
    if (oppTeam) for (const x of [team, oppTeam]) (F.nights[d] = F.nights[d] || {})[x] = { f, t };
  }
  const a = { key: want }, b = { key: give };
  const s = T.mergeSettings(F.settings[f], f), name = t => F.teams[f][t].name;
  F.requests[f] = { ask1: { from: other, to: me, want: a.key, give: b.key, why: 'other', note: 'We have a school concert that day. Any chance we can switch?', st: 'pending', at: NOW - 15 * H, by: coach(other) } };
  F.inbox[me] = {
    n1: { text: `${name(other)} wants to swap their ${T.fmtKey(b.key, s)} for your ${T.fmtKey(a.key, s)}. “We have a school concert that day. Any chance we can switch?”`, from: other, field: f, kind: 'request', at: NOW - 15 * H },
    n2: { text: 'League board: Please rake the infield and lock the shed when you finish.', from: 'board', field: f, kind: 'note', at: NOW - 40 * H, read: true }
  };
}
// One game rained out yesterday, and one field closed for work on Saturday.
const rain = flat('mcnally').filter(x => x.kind === 'game' && x.date < TODAY).pop();
F.slots.mcnally[rain.date][rain.time].st = 'postponed';
F.settings['marshall-upper'].blackouts.push('2027-05-22'); F.settings['marshall-upper'].closedNote = 'Closed for field work';
delete F.slots['marshall-upper']['2027-05-22']; delete (F.nights['2027-05-22'] || {})['sb12-navy']; delete (F.nights['2027-05-22'] || {})['sb12-red']; delete (F.nights['2027-05-22'] || {})['sb16-gold'];
// What the board has been told lately.
const book = [['fitz-baseball', 'rookies-gold'], ['marshall-lower', 'majors-white'], ['passios-tball-1', 'tb-red']].map(([f, t], i) => {
  const x = flat(f).find(y => y.team === t && y.kind === 'practice' && y.date > TODAY), s = T.mergeSettings(F.settings[f], f);
  return { text: `${F.teams[f][t].name} booked ${T.fmtKey(x.key, s)} at ${F.fields[f].name}.`, from: t, field: f, kind: 'book', at: NOW - (3 + i * 9) * H, read: i > 0 };
});
F.inbox._league = { b1: book[0], b2: book[1], b3: book[2] };
for (const id of ['teams']) for (const t of Object.keys(db[id] || {})) delete db[id][t].roster; // scheduling only

// Checks: nobody in two places, every booking inside a time the field has, nothing on a closed day.
let bad = 0; const seen = {}, plus = (t, n) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(2)) + n; return String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0'); };
for (const f of Object.keys(F.slots)) for (const x of flat(f)) {
  const s = T.mergeSettings(F.settings[f], f), b = T.blocksFor(s, x.date).find(y => y.start === x.time);
  if (!b || T.closedWhy(s, x.date)) { bad++; console.log('NOT ON THE FIELD', f, x.key, x.team); }
  const over = !x.st && T.runsInto({ settings: s, slots: F.slots[f] }, x.key, x.kind === 'practice' ? plus(x.time, x.mins) : b.end); if (over) { bad++; console.log('OVERLAP', f, x.key, over.key); }
  for (const t of [x.team, x.oppTeam].filter(Boolean)) { const k = `${t} ${x.date}`; if (seen[k]) { bad++; console.log('CLASH', k, seen[k], f); } seen[k] = f; }
}
if (bad) { console.error(bad, 'problems'); process.exit(1); }
fs.writeFileSync(path.join(here, 'season.json'), JSON.stringify({ fieldSched: F }) + '\n');
console.log('season.json written, no clashes,', Object.keys(seen).length, 'team days');
