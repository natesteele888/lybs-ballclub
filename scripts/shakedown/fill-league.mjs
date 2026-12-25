// Fills the pretend league with one spring of games, practices and swap asks,
// using the app's own booking checks (js/field-schedule.js), for the test copy.
//   node scripts/shakedown/fill-league.mjs [dir]
// reads db-small.json / db-large.json, writes season-small.json / season-large.json.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIR = process.argv[2] || '/mnt/project-files/shakedown';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const win = { escapeHtml: s => String(s), uid: p => p, todayIso: () => '2027-03-01', console, Date, Promise };
win.window = win;
vm.runInContext(fs.readFileSync(path.join(root, 'js/field-schedule.js'), 'utf8'), vm.createContext(win));
const FS = win.FieldSchedule, T = FS._test;
const OUTSIDE = ['Millbrook', 'Ashford', 'Fairview', 'Cedar Hill']; // made-up towns
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

for (const size of ['small', 'large']) {
  const db = JSON.parse(fs.readFileSync(path.join(DIR, `db-${size}.json`), 'utf8')), F = db.fieldSched, AT = Date.UTC(2027, 2, 20);
  const coach = {}; Object.keys(db.access).forEach(t => { coach[t] = db.people[Object.keys(db.access[t])[0]].name; });
  F.slots = {}; F.nights = {}; F.requests = {}; F.inbox = {}; F.log = {};
  const tally = {};
  for (const f of Object.keys(F.fields).sort()) {
    const st = { settings: T.mergeSettings(F.settings[f], f), teams: F.teams[f] || {}, slots: {}, unavail: {} }, s = st.settings;
    const ids = Object.keys(st.teams), put = (key, rec) => { const [d, t] = key.split('/'); (st.slots[d] = st.slots[d] || {})[t] = Object.assign({ at: AT, by: coach[rec.team] || 'League' }, rec); };
    const days = []; for (let d = s.seasonStart; d <= s.seasonEnd; d = T.addDays(d, 1)) days.push(d);
    const add = (team, key, kind, opp) => {
      if (!T.canBook(st, team, key, kind, '2027-03-01', 0, opp && st.teams[opp] ? opp : '').ok) return false;
      const c = T.canBook(st, team, key, kind, '2027-03-01', 0, opp && st.teams[opp] ? opp : '');
      put(key, kind === 'game' ? Object.assign({ team, kind }, opp && st.teams[opp] ? { oppTeam: opp } : { opp }) : { team, kind, mins: c.mins });
      if (kind === 'game') [team, st.teams[opp] ? opp : ''].filter(Boolean).forEach(t => { (F.nights[key.split('/')[0]] = F.nights[key.split('/')[0]] || {})[t] = { f, t: key.split('/')[1] }; });
      return true;
    };
    const open = (from, to, kind) => days.filter(d => d >= from && d <= to).flatMap(d => T.blocksFor(s, d).filter(b => b.kinds.includes(kind) && !(st.slots[d] || {})[b.start]).map(b => `${d}/${b.start}`));
    if (!s.gamesCount && ids.length) { // the league's games: rivals in town, then other towns
      const need = {}; ids.forEach(t => { need[t] = Math.min(s.homeGames, ids.length > 5 ? 4 : s.homeGames); });
      const slots = open(s.gameStart, s.gameEnd, 'game'), total = ids.reduce((n, t) => n + need[t], 0), step = Math.max(1, slots.length / total);
      let i = 0, at = 0;
      for (let guard = 0; guard < 600 && ids.some(t => need[t] > 0) && at < slots.length; guard++, i++) {
        const t = ids[i % ids.length]; if (need[t] <= 0) continue;
        const rivals = T.opponentsFor(st, t), opp = need[t] % 2 && rivals.length ? rivals[need[t] % rivals.length] : OUTSIDE[(i + need[t]) % OUTSIDE.length];
        for (let j = Math.floor(at); j < Math.min(slots.length, Math.floor(at) + 12); j++) if (add(t, slots[j], 'game', opp)) { need[t]--; at += step; break; }
        if (guard % ids.length === ids.length - 1) at += 0.2;
      }
    }
    for (let m = T.mondayOf(s.seasonStart); m <= s.seasonEnd; m = T.addDays(m, 7)) { // then coaches fill in around them
      const end = T.addDays(m, 6);
      for (let round = 0; round < Math.max(1, s.practicesPerWeek); round++) for (const t of shuffle(ids)) {
        if (rnd() < 0.18) continue; // some coaches don't book, so some times stay open
        if (s.gamesCount && round === 1) { const r = shuffle(T.opponentsFor(st, t))[0]; if (r && shuffle(open(m, end, 'game')).some(k => add(t, k, 'game', r))) continue; }
        shuffle(open(m, end, 'practice')).some(k => add(t, k, 'practice'));
      }
    }
    F.slots[f] = st.slots;
    // One swap ask waiting on each busy field, for the middle of the season.
    const later = T.flatSlots(st.slots).filter(x => x.kind === 'practice' && x.date >= '2027-05-10'), a = later[0], b = later.find(x => a && x.team !== a.team && x.date > a.date);
    if (a && b) {
      F.requests[f] = { ask1: { from: b.team, to: a.team, want: a.key, give: b.key, why: 'other', note: 'Any chance we can switch?', st: 'pending', at: AT, by: coach[b.team] || '' } };
      (F.inbox[a.team] = F.inbox[a.team] || {}).n1 = { text: `${st.teams[b.team].name} wants to swap their ${T.fmtKey(b.key, s)} for your ${T.fmtKey(a.key, s)}. “Any chance we can switch?”`, from: b.team, field: f, kind: 'request', at: AT };
    }
    const all = T.flatSlots(st.slots); tally[f] = { teams: ids.length, games: all.filter(x => x.kind === 'game').length, practices: all.filter(x => x.kind === 'practice').length };
  }
  fs.writeFileSync(path.join(DIR, `season-${size}.json`), JSON.stringify(db) + '\n');
  console.log(size, tally);
}
