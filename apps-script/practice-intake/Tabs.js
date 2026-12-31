/* ============================================================
   Running the schedule by hand from the league Sheet.

   Nathan, Dec 30, 2026: "there has to be a manual bypass to kind of the
   stuff that's set up so everything can run off Google Scripts and the
   files that are already there. And it can feed the other cooler looking
   structure." So everything the board sets on the app's field settings
   screen can also be set here, and each ten-minute run carries it over:

     Fields        one row per field: on or off, season and game dates, limits
     Field times   the times teams can book each week
     Closed days   nights the field is closed, and hours someone else has it
     Teams         the teams on each field

   How a tab and the app stay the same
   Each row remembers, in a hidden last column, what the Sheet and the app
   both said at the last run ({k: what it is, v: the words}). So the script
   can tell who changed what:
     - changed in the Sheet      -> checked, then saved to the app
     - changed in the app        -> the row is updated
     - changed in both           -> the Sheet wins, and Status says what it replaced

   A slip in the Sheet can't wipe anything
     - A deleted row, a blanked row, a cleared tab or a deleted tab changes
       nothing in the app. The rows come back at the next run.
     - Taking something off is a Yes in the "Take off?" column. Clearing the
       Yes puts it back.
     - A team or a time with something booked can't come off or move until
       those bookings are cancelled. No booking is ever moved or deleted from
       these four tabs.
     - What can't be read (a field, a date, a time) isn't guessed. Status
       says what's wrong, and the app keeps what it had.
     - Closing nights that have bookings, or switching off a field that has
       some, waits for a "yes" typed in Status.
     - A missing heading stops that tab only, and "Start here" says so.

   Nobody gets into the app from here. A team added here gets an id nobody
   has a sign-in for; coaches are let in on the app's Access page, by the
   admin. The Coaches tab is only for email.

   Off until the script property SHEET_SETUP is "on". Off, these tabs are
   never read or written.
   ============================================================ */

const TAB_START = 'Start here';
const MEM_HEADER = 'For the script (leave alone)';
const YES = v => /^\s*(y|yes|ok|okay)\s*\.?\s*$/i.test(String(v || ''));
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const KIND_WORDS = { any: 'Practice or game', practice: 'Practice', game: 'Game' };
const FT = () => window.FieldSchedule._test;

/* ---------- Words in, words out ---------- */
const usDate_ = d => { const [y, m, dd] = d.split('-').map(Number); return `${m}/${dd}/${y}`; };
const plain_ = v => String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// A name someone typed in the app could start with = and run as a formula.
function safe_(v) { const t = String(v == null ? '' : v); return /^[=+\-@']/.test(t) ? `'${t}` : t; }
// That mark is meant to stay out of sight. Where a cell shows it anyway, it isn't part of the word.
const shown_ = t => String(t).trim().replace(/^'(?=[=+\-@'])/, '');
// "4/10", "4/10/27", "Apr 10", "2027-04-10" -> 2027-04-10. '' if it isn't a real date.
function readDate_(v, season) {
  const w = window.ScheduleIntake.whenOf({ settings: { seasonStart: season } }, v);
  return w.date && FT().addDays(w.date, 0) === w.date ? w.date : '';
}
// "5:30 PM" -> 1730. In {why} when it can't be read, or could be morning or night.
function readClock_(v, weekend) {
  const t = String(v || '').trim().toLowerCase().replace(/^(\d{1,2}:\d{2}):\d{2}/, '$1');
  const m = t.match(/^(\d{1,2})(:\d{2})?\s*(a|p)?\.?\s*m?\.?$/);
  if (!m) return { why: `can’t read the time “${v}”. Type it like 5:30 PM` };
  if (!m[3] && Number(m[1]) >= 8 && Number(m[1]) <= 11 && !weekend) return { why: `is “${v}” morning or night? Add AM or PM` };
  const at = FT().readTime(t, weekend);
  return at ? { at } : { why: `can’t read the time “${v}”. Type it like 5:30 PM` };
}
// "Mon to Fri", "Tue, Thu", "weekdays", "Saturdays", "every day" -> [1, 2, ...]
function readDays_(v) {
  let s = String(v || '').toLowerCase().replace(/[–—]/g, '-');
  if (/^(every ?day|daily|all week)$/.test(s.trim())) return WEEK_ORDER.slice();
  const out = [];
  s = s.replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*(?:-|to|through|thru)\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*/g, (all, a, b) => {
    const at = w => WEEK_ORDER.indexOf(DAY_NAMES.findIndex(n => n.toLowerCase() === w));
    for (let i = at(a); i !== at(b); i = (i + 1) % 7) out.push(WEEK_ORDER[i]);
    out.push(WEEK_ORDER[at(b)]); return ' ';
  });
  const words = s.match(/[a-z]+/g) || [], known = FT().daysIn(s);
  if (words.some(w => !/^(and|every)$/.test(w) && !FT().daysIn(w).length)) return [];
  return WEEK_ORDER.filter(d => out.includes(d) || known.includes(d));
}
function dayWords_(days) {
  const d = WEEK_ORDER.filter(x => days.includes(x)), at = d.map(x => WEEK_ORDER.indexOf(x));
  if (d.length === 7) return 'Every day';
  return d.length > 2 && at[at.length - 1] - at[0] === d.length - 1 ? `${DAY_NAMES[d[0]]} to ${DAY_NAMES[d[d.length - 1]]}` : d.map(x => DAY_NAMES[x]).join(', ');
}
// A field by its name, or by enough of it to mean only one ("McNally").
function findField_(S, word) {
  const w = plain_(word), ids = Object.keys(S.fields);
  if (!w) return '';
  const exact = ids.find(id => plain_(S.fields[id].name) === w);
  if (exact) return exact;
  const hits = ids.filter(id => { const n = plain_(S.fields[id].name).split(' '); return w.split(' ').every(x => n.includes(x)); });
  return hits.length === 1 ? hits[0] : '';
}
const fieldIds_ = S => Object.keys(S.fields).sort((a, b) => (S.fields[a].order || 99) - (S.fields[b].order || 99));
const noField_ = v => `there’s no field called “${v}”. Pick one from the list`;
const coming_ = (state, test) => FT().flatSlots(state.slots).filter(x => x.date >= window.todayIso() && test(x));
function fewOf_(state, list) {
  const say = x => `${FT().teamName(state, x.team)} ${usDate_(x.date).replace(/\/\d+$/, '')} ${FT().fmtTime(x.time)}`;
  return `${list.slice(0, 3).map(say).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;
}
const times_ = n => `${n} booked time${n === 1 ? '' : 's'}`;

/* ---------- Reading and saving the app's side ---------- */
// Every field in four reads instead of six for each: this runs all day, and
// Google and Firebase both count. No requests, history or nights off in it;
// fresh_ gets those before anything is changed.
async function loadEverything_() {
  const fields = await window.FieldSchedule.api.loadFields(), st = {};
  const settings = (await window.dbGet('fieldSched/settings')) || {}, teams = (await window.dbGet('fieldSched/teams')) || {}, slots = (await window.dbGet('fieldSched/slots')) || {};
  Object.keys(fields).forEach(f => { st[f] = { settings: FT().mergeSettings(settings[f], f), teams: FT().withNicks(teams[f] || {}), slots: slots[f] || {}, requests: {}, log: {}, unavail: {} }; });
  return { fields, st };
}
const fresh_ = async (S, f) => (S.st[f] = await window.FieldSchedule.api.loadField(f));
const logLine_ = (f, text) => ({ [FT().path.logItem(f, window.uid('l'))]: { text: String(text).slice(0, 240), team: '', at: Date.now() } });
// The field's settings, saved whole like the app's Save settings button does.
async function saveSettings_(S, f, change, more) {
  const next = Object.assign({}, S.st[f].settings, change);
  delete next.placeholder; // set by hand now, so no longer the starter numbers
  await window.dbUpdate(Object.assign({ [FT().path.settings(f)]: next }, logLine_(f, 'The league updated this field’s settings from the spreadsheet.'), more));
  await fresh_(S, f);
}

/* ---------- The four tabs ----------
   items(S)   what the app has now: {key: {v: [the row's words], ...}}
   add, change, remove   {key} when it's done (with say, a line for Status),
              {why} when it isn't, {ask} when it needs a yes
   ok(S, item)  the Status line when all is well */
const no_ = why => ({ why });

const FIELD_COLS = [ // heading, setting, how it's read
  ['First practice', 'seasonStart', 'date'], ['Last day', 'seasonEnd', 'date'], ['Games from', 'gameStart', 'date'], ['Games until', 'gameEnd', 'date'],
  ['No game before', 'gameEarliest', 'time'], ['Home games per team', 'homeGames', 30], ['Practices a week per team', 'practicesPerWeek', 7],
  ['Shortest practice (min)', 'practiceMin', 180], ['Longest practice (min)', 'practiceMax', 180],
  ['Practices done by', 'practiceDoneEarly', 'time'], ['Later finish from', 'lateFrom', 'date'], ['Later finish', 'practiceDoneLate', 'time'],
];
const FIELDS = {
  name: 'Fields', headers: ['Field', 'On?'].concat(FIELD_COLS.map(c => c[0])), fixed: true, need: [0],
  items(S) {
    const out = {}, show = (v, how) => (v == null || v === '' ? '' : how === 'date' ? usDate_(v) : how === 'time' ? FT().fmtTime(v) : String(v));
    fieldIds_(S).forEach(f => { const s = S.st[f].settings; out[f] = { f, v: [S.fields[f].name, S.fields[f].live ? 'Yes' : 'No'].concat(FIELD_COLS.map(c => show(s[c[1]], c[2]))) }; });
    return out;
  },
  ok: (S, x) => { const n = Object.keys(S.st[x.f].teams).length, fit = FT().seasonFitLines(S.st[x.f].settings, n || S.st[x.f].settings.planTeams); return S.fields[x.f].live ? `On. ${n ? '' : 'No teams yet. '}${fit.lines[0] || ''}`.trim() : 'Off: coaches can’t see or book it.'; },
  async add() { return no_('new fields can’t be added here. Only the fields already listed'); },
  async change(S, x, v, o) {
    const f = x.f, s = (await fresh_(S, f)).settings, next = {};
    if (plain_(v[0]) !== plain_(x.v[0])) return no_('a field’s name can’t be changed here');
    const live = /^(y|yes|on)$/i.test(v[1]) ? true : /^(n|no|off)$/i.test(v[1]) ? false : null;
    if (live === null) return no_('“On?” is Yes or No');
    for (let i = 0; i < FIELD_COLS.length; i++) {
      const [head, k, how] = FIELD_COLS[i], t = String(v[i + 2]).trim();
      if (t === x.v[i + 2]) { next[k] = s[k]; continue; }
      if (!t) return no_(`“${head}” can’t be blank${typeof how === 'number' ? '. Type 0 for no limit' : ''}`);
      if (how === 'date') { next[k] = readDate_(t, s.seasonStart); if (!next[k]) return no_(`can’t read “${t}” under ${head}. Type a date like 4/10/2027`); }
      else if (how === 'time') { const c = readClock_(t); if (c.why) return no_(`${head}: ${c.why}`); next[k] = c.at; }
      else { if (!/^\d+$/.test(t) || Number(t) > how) return no_(`${head} is a number up to ${how}`); next[k] = Number(t); }
    }
    if (next.seasonEnd < next.seasonStart) return no_('the last day is before the first practice');
    if (next.gameEnd < next.gameStart) return no_('“Games until” is before “Games from”');
    if (next.practiceMin < 15 || next.practiceMax < next.practiceMin) return no_('check the shortest and longest practice');
    if (!live && S.fields[f].live && !o.yes) { const b = coming_(S.st[f], () => true); if (b.length) return { ask: `Switching this field off hides ${times_(b.length)} from the coaches (${fewOf_(S.st[f], b)}).` }; }
    const more = {};
    if (!!S.fields[f].live !== live) { more[`${FT().path.fields()}/${f}`] = Object.assign({}, S.fields[f], { live }); }
    if (Object.keys(next).some(k => next[k] !== s[k]) || more[`${FT().path.fields()}/${f}`]) { await saveSettings_(S, f, next, more); S.fields[f].live = live; }
    return { key: f };
  },
};

const TIMES = {
  name: 'Field times', headers: ['Field', 'Days', 'Start', 'End', 'For'], need: [0, 1, 2, 3],
  items(S) {
    const out = {};
    fieldIds_(S).forEach(f => WEEK_ORDER.forEach(d => (S.st[f].settings.blocks[d] || []).forEach(b => {
      if (!b || !b.start || !b.end) return;
      const kind = KIND_WORDS[b.kind] ? b.kind : 'any', key = `${f}/${b.start}/${b.end}/${kind}`;
      (out[key] = out[key] || { f, start: b.start, end: b.end, kind, days: [] }).days.push(d);
    })));
    Object.values(out).forEach(x => { x.v = [S.fields[x.f].name, dayWords_(x.days), FT().fmtTime(x.start), FT().fmtTime(x.end), KIND_WORDS[x.kind]]; });
    return out;
  },
  // Listed isn't always bookable: say when a day's time can't be used, and why.
  ok(S, x) {
    const s = S.st[x.f].settings, bad = {};
    x.days.forEach(day => {
      const dates = [];
      for (let d = s.seasonStart; d <= s.seasonEnd; d = FT().addDays(d, 1)) if (new Date(d + 'T12:00').getDay() === day) dates.push(d);
      if (!dates.length || dates.some(d => FT().blocksFor(s, d).some(b => b.start === x.start))) return;
      const d = dates[0], hold = FT().holdsFor(s, d).find(h => x.start < h.end && h.start < x.end);
      const why = dates.every(y => FT().closedWhy(s, y)) ? 'the field is closed (Closed days)' : hold ? `${hold.why || 'someone else'} has the field then (Closed days)`
        : x.kind === 'game' ? 'games can’t start then (Fields)' : `a practice then can’t be done by ${FT().fmtTime(FT().practiceDoneBy(s, dates[dates.length - 1]) || x.end)} (Fields)`;
      (bad[why] = bad[why] || []).push(day);
    });
    const lines = Object.keys(bad).map(why => `nobody can book ${bad[why].length === x.days.length ? 'it' : dayWords_(bad[why])}: ${why}`);
    return lines.length ? `Listed, but ${lines.join('; ')}.` : 'On the schedule.';
  },
  read(S, v) {
    const f = findField_(S, v[0]);
    if (!f) return no_(noField_(v[0]));
    const days = readDays_(v[1]);
    if (!days.length) return no_(`can’t read the days “${v[1]}”. Type them like Mon to Fri, or Tue, Thu`);
    const wk = days.every(d => d === 0 || d === 6), a = readClock_(v[2], wk), b = readClock_(v[3], false);
    if (a.why || b.why) return no_(a.why || b.why);
    if (b.at <= a.at) return no_('the end is before the start');
    const w = plain_(v[4]), kind = !w || w === 'any' || (/pract/.test(w) && /game/.test(w)) ? 'any' : /^pract/.test(w) ? 'practice' : /^game/.test(w) ? 'game' : '';
    if (!kind) return no_('“For” is Practice, Game, or Practice or game');
    return { f, days, start: a.at, end: b.at, kind, key: `${f}/${a.at}/${b.at}/${kind}` };
  },
  // old and next: {f, days, start, end, kind}, either can be missing.
  async save(S, old, next) {
    const f = (old || next).f, state = await fresh_(S, f), blocks = JSON.parse(JSON.stringify(state.settings.blocks));
    if (old) old.days.forEach(d => { blocks[d] = blocks[d].filter(b => !(b.start === old.start && b.end === old.end && (b.kind || 'any') === old.kind)); });
    if (next) for (const d of next.days) {
      if (blocks[d].some(b => b.start === next.start)) return no_(`${DAY_NAMES[d]} already has a time starting at ${FT().fmtTime(next.start)}`);
      blocks[d].push({ start: next.start, end: next.end, kind: next.kind });
      blocks[d].sort((a, b) => a.start.localeCompare(b.start));
    }
    if (!WEEK_ORDER.some(d => blocks[d].length)) return no_('that’s this field’s only time. To stop using the field, put No under “On?” on the Fields tab');
    const lost = old ? coming_(state, x => { const d = new Date(x.date + 'T12:00').getDay(); return old.days.includes(d) && x.time === old.start && !blocks[d].some(b => b.start === x.time); }) : [];
    if (lost.length) return no_(`${times_(lost.length)} would lose ${lost.length === 1 ? 'its' : 'their'} spot (${fewOf_(state, lost)}). Cancel ${lost.length === 1 ? 'it' : 'those'} first`);
    const onTop = FT().newOverlaps(state, Object.assign({}, state.settings, { blocks }), window.todayIso());
    if (onTop.length) return no_(`that would put ${fewOf_(state, onTop[0])} on the field together`);
    await saveSettings_(S, f, { blocks });
    return {};
  },
  async add(S, v, o) {
    const n = TIMES.read(S, v);
    if (n.why) return n;
    if (o.rowOf(n.key)) return no_(`row ${o.rowOf(n.key)} already has this time. Change the days there`);
    const r = await TIMES.save(S, null, n);
    return r.why ? r : { key: n.key };
  },
  async change(S, x, v, o) {
    const n = TIMES.read(S, v);
    if (n.why) return n;
    if (n.key !== o.key && o.rowOf(n.key)) return no_(`row ${o.rowOf(n.key)} already has this time. Change the days there`);
    if (n.f !== x.f) return no_('to use another field, add a new row for it and put Yes under “Take off?” here');
    const r = await TIMES.save(S, x, n);
    return r.why ? r : { key: n.key };
  },
  remove: (S, x) => TIMES.save(S, x, null),
  // The app changed this time's hours: the same row follows it.
  moved: (mem, item) => item.f === mem.k.split('/')[0] && (item.start === mem.k.split('/')[1] || item.end === mem.k.split('/')[2]) && item.v[1] === mem.v[1],
};

const CLOSED = {
  name: 'Closed days', headers: ['Field', 'Day or date', 'From', 'Until', 'Why'], need: [0, 1],
  items(S) {
    const out = {};
    fieldIds_(S).forEach(f => {
      const s = S.st[f].settings, name = S.fields[f].name, note = s.closedNote || '';
      s.closedDays.forEach(d => { out[`${f}/w/${d}`] = { f, day: d, v: [name, `Every ${DAY_NAMES[d]}`, '', '', note] }; });
      s.holds.forEach(h => { out[`${f}/h/${h.day}/${h.start}/${h.end}`] = { f, day: h.day, from: h.start, until: h.end, v: [name, `Every ${DAY_NAMES[h.day]}`, FT().fmtTime(h.start), FT().fmtTime(h.end), h.why || ''] }; });
      s.blackouts.slice().sort().forEach(d => { out[`${f}/d/${d}`] = { f, date: d, v: [name, usDate_(d), '', '', s.closedDays.length ? '' : note] }; });
    });
    return out;
  },
  ok: (S, x) => { const s = S.st[x.f].settings; return x.from ? 'Coaches can’t book those hours.' : x.date && (x.date < s.seasonStart || x.date > s.seasonEnd) ? 'Closed, though it’s outside this field’s season.' : 'Closed.'; },
  read(S, v) {
    const all = /^all( fields)?$/.test(plain_(v[0])), f = all ? '' : findField_(S, v[0]);
    if (!all && !f) return no_(noField_(v[0]));
    const s = S.st[f || fieldIds_(S)[0]].settings, date = readDate_(v[1], s.seasonStart), days = date ? [] : readDays_(String(v[1]).replace(/^\s*(every|each)\s+/i, ''));
    if (!date && days.length !== 1) return no_(days.length ? 'one day to a row' : `can’t read “${v[1]}”. Type a date like 5/12, or a day like Saturdays`);
    if (date && date < window.todayIso()) return no_(`${usDate_(date)} has passed`);
    const why = String(v[4]).trim().slice(0, 80), n = { f, all, why };
    if (!v[2] && !v[3]) return date ? Object.assign(n, { date, id: `d/${date}` }) : Object.assign(n, { day: days[0], id: `w/${days[0]}` });
    if (date) return no_('part of a day can only be closed every week. Leave From and Until blank to close the whole date');
    if (!v[2] || !v[3]) return no_('give both From and Until, or leave both blank for the whole day');
    const a = readClock_(v[2], true), b = readClock_(v[3], false);
    if (a.why || b.why) return no_(a.why || b.why);
    if (b.at <= a.at) return no_('“Until” is before “From”');
    return Object.assign(n, { day: days[0], from: a.at, until: b.at, why: why.slice(0, 40), id: `h/${days[0]}/${a.at}/${b.at}` });
  },
  async save(S, f, old, next, o) {
    const state = await fresh_(S, f), s = state.settings, u = { closedDays: s.closedDays.slice(), blackouts: s.blackouts.slice(), holds: s.holds.slice(), closedNote: s.closedNote };
    let note = '';
    if (old) {
      if (old.from) u.holds = u.holds.filter(h => !(h.day === old.day && h.start === old.from && h.end === old.until));
      else if (old.date) u.blackouts = u.blackouts.filter(d => d !== old.date);
      else u.closedDays = u.closedDays.filter(d => d !== old.day);
    }
    if (next) {
      if (next.from) u.holds.push({ day: next.day, start: next.from, end: next.until, why: next.why });
      else if (next.date) { if (!u.blackouts.includes(next.date)) u.blackouts.push(next.date); } else if (!u.closedDays.includes(next.day)) u.closedDays.push(next.day);
      // The app has one reason for a field's closed days. A single date doesn't take over a weekday's.
      note = !next.from && next.why && next.why !== s.closedNote && next.date && s.closedDays.length ? 'LYBS Team keeps one reason per field, so it shows the weekday’s.' : '';
      if (!next.from && next.why && !note) u.closedNote = next.why;
    }
    u.blackouts.sort(); u.closedDays.sort();
    if (!u.blackouts.length && !u.closedDays.length) u.closedNote = '';
    const to = Object.assign({}, s, u), more = {}, name = S.fields[f].name;
    if (next && next.from) {
      const hit = coming_(state, x => new Date(x.date + 'T12:00').getDay() === next.day && !FT().closedWhy(s, x.date) && x.time < next.until && next.from < FT().runsTo(s, x));
      if (hit.length) return no_(`${times_(hit.length)} in those hours (${fewOf_(state, hit)}). Cancel ${hit.length === 1 ? 'it' : 'those'} first`);
    }
    const off = FT().closingTakes(state, to, window.todayIso());
    if (off.length && !o.yes) return { ask: `${name} has ${times_(off.length)} then (${fewOf_(state, off)}). Closing crosses ${off.length === 1 ? 'it' : 'them'} out and tells the teams they need a new time.` };
    FT().closingNotes(state, off, name, to.closedNote).forEach(m => { more[FT().path.inboxItem(m.team, window.uid('n'))] = { text: m.text, from: m.team, field: f, kind: 'board', at: Date.now() }; });
    await saveSettings_(S, f, u, more);
    return { say: [off.length ? `${times_(off.length)} crossed out, and the teams have a message in LYBS Team.` : '', note].filter(Boolean).join(' ') };
  },
  async add(S, v, o) {
    const n = CLOSED.read(S, v);
    if (n.why && !n.id) return n;
    const on = n.all ? fieldIds_(S).filter(f => S.fields[f].live) : [n.f], have = CLOSED.items(S), todo = on.filter(f => !have[`${f}/${n.id}`]);
    if (!todo.length && o.rowOf(`${on[0]}/${n.id}`)) return no_(`row ${o.rowOf(`${on[0]}/${n.id}`)} already says that`);
    if (n.all && !o.yes) { // one question for the lot, before any field is touched
      const hit = todo.map(f => coming_(S.st[f], x => (n.date ? x.date === n.date : new Date(x.date + 'T12:00').getDay() === n.day) && !FT().closedWhy(S.st[f].settings, x.date))).reduce((a, b) => a + b.length, 0);
      if (hit && !n.from) return { ask: `${times_(hit)} on the fields then. Closing crosses ${hit === 1 ? 'it' : 'them'} out and tells the teams they need a new time.` };
    }
    const says = [], kept = [];
    for (const f of todo) { const r = await CLOSED.save(S, f, null, n, o); if (r.why || r.ask) { if (!n.all) return r; kept.push(`${S.fields[f].name}: ${r.why}`); } else if (r.say) says.push(r.say); }
    const did = on.filter(f => CLOSED.items(S)[`${f}/${n.id}`]);
    if (!did.length) return no_(kept.join('; '));
    // "All fields" becomes a row for each, so one can be opened again on its own.
    return { key: `${(did.find(f => !o.rowOf(`${f}/${n.id}`)) || did[0])}/${n.id}`, say: says.concat(kept.length ? `Not closed at ${kept.join('; ')}.` : []).join(' ') };
  },
  async change(S, x, v, o) {
    const n = CLOSED.read(S, v);
    if (n.why && !n.id) return n;
    if (n.all || n.f !== x.f) return no_('to close another field, add a new row for it');
    const key = `${n.f}/${n.id}`;
    if (key !== o.key && CLOSED.items(S)[key]) return no_('that’s already closed on another row');
    const r = await CLOSED.save(S, x.f, x, n, o);
    return r.why || r.ask ? r : { key, say: r.say };
  },
  remove: (S, x, o) => CLOSED.save(S, x.f, x, null, o),
};

const cleanName_ = v => String(v || '').replace(/\s+/g, ' ').trim();
const slot_ = t => (t.slotName != null ? t.slotName : t.name || '');
const TEAMS = {
  name: 'Teams', headers: ['Team', 'Division', 'Field'], need: [0, 2],
  items(S) {
    const out = {};
    fieldIds_(S).forEach(f => Object.keys(S.st[f].teams).sort((a, b) => slot_(S.st[f].teams[a]).localeCompare(slot_(S.st[f].teams[b]), 'en', { numeric: true })).forEach(id => {
      const t = S.st[f].teams[id];
      out[`${f}/${id}`] = { f, id, v: [slot_(t), t.division || '', S.fields[f].name], keep: { nick: t.nick, color: t.color, gcName: t.gcName, cbCode: t.cbCode } };
    }));
    return out;
  },
  ok: (S, x) => { const t = S.st[x.f].teams[x.id]; return t.slotName != null && t.name !== t.slotName ? `On the schedule. Its coach calls it ${t.name}.` : 'On the schedule.'; },
  // Another team that already goes by this name, on any field.
  namesake(S, name, but) {
    const w = plain_(name);
    for (const f of fieldIds_(S)) for (const id of Object.keys(S.st[f].teams)) { const t = S.st[f].teams[id]; if (id !== but && [slot_(t), t.name].some(x => plain_(x) === w)) return { f, id }; }
    return null;
  },
  read(S, v) {
    const name = cleanName_(v[0]).slice(0, 40), f = findField_(S, v[2]);
    if (!/[a-z0-9]/i.test(name)) return no_('the team needs a name with letters in it');
    if (/coordinator/i.test(name)) return no_('a team can’t be called coordinator. The Coaches tab uses that word');
    if (!f) return no_(noField_(v[2]));
    // "10u softball" is the league's "10U Softball".
    const known = Array.from(new Set([].concat(...fieldIds_(S).map(x => (S.fields[x].divisions || []).concat(Object.values(S.st[x].teams).map(t => t.division || ''))))));
    const typed = cleanName_(v[1]).slice(0, 40), division = known.find(d => d && plain_(d) === plain_(typed)) || typed;
    return { name, f, division, say: division && !known.includes(division) ? `“${division}” is a new division. If that’s a typo, fix it here.` : '' };
  },
  async add(S, v, o) {
    const n = TEAMS.read(S, v);
    if (n.why) return n;
    const same = TEAMS.namesake(S, n.name), back = o.mem && o.mem.off ? o.mem.k.split('/')[1] : '';
    if (same && same.id !== back) {
      const key = `${same.f}/${same.id}`;
      if (same.f === n.f && !o.rowOf(key)) return { key }; // its row was lost, and this is it again
      return no_(`${n.name} is already a team${o.rowOf(key) ? ` (row ${o.rowOf(key)})` : ` at ${S.fields[same.f].name}`}. Give this one its own name`);
    }
    // Four letters nobody could guess: no sign-in anywhere already goes with this id.
    const id = back || `${plain_(n.name).replace(/ /g, '-').slice(0, 34).replace(/-+$/, '')}-${window.uid('').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 4)}`;
    const state = await fresh_(S, n.f), colors = ['#2E52E8', '#E8599E', '#F0C84B', '#5fd989', '#b98af0', '#FF9A5A', '#6ea8c9', '#B4BBBF'];
    const rec = Object.assign({ color: colors[Object.keys(state.teams).length % colors.length] }, back ? o.mem.x : null, { name: n.name, division: n.division || null });
    await window.dbUpdate(Object.assign({ [`${FT().path.teams(n.f)}/${id}`]: JSON.parse(JSON.stringify(rec)) }, logLine_(n.f, `${n.name} is on this field now.`)));
    await fresh_(S, n.f);
    return { key: `${n.f}/${id}`, say: n.say };
  },
  async change(S, x, v) {
    const n = TEAMS.read(S, v);
    if (n.why) return n;
    const same = plain_(n.name) === plain_(x.v[0]) ? null : TEAMS.namesake(S, n.name, x.id);
    if (same) return no_(`${n.name} is already a team at ${S.fields[same.f].name}`);
    const state = await fresh_(S, x.f), rec = state.teams[x.id], u = {};
    if (!rec) return no_('that team just came off in LYBS Team');
    if (n.f !== x.f) {
      const b = coming_(state, y => y.team === x.id || y.oppTeam === x.id);
      if (b.length) return no_(`it has ${times_(b.length)} at ${S.fields[x.f].name} (${fewOf_(state, b)}). Cancel ${b.length === 1 ? 'it' : 'those'} first, then change the field`);
      if (S.st[n.f].teams[x.id]) return no_(`it’s already at ${S.fields[n.f].name}`);
      const { slotName, short, ...raw } = rec;
      u[`${FT().path.teams(x.f)}/${x.id}`] = null;
      u[`${FT().path.teams(n.f)}/${x.id}`] = JSON.parse(JSON.stringify(Object.assign(raw, { name: n.name, division: n.division || null })));
      Object.assign(u, logLine_(x.f, `${n.name} moved to ${S.fields[n.f].name}.`), logLine_(n.f, `${n.name} is on this field now.`));
    } else {
      // A team on two fields keeps one name.
      fieldIds_(S).filter(f => S.st[f].teams[x.id]).forEach(f => { u[`${FT().path.teams(f)}/${x.id}/name`] = n.name; u[`${FT().path.teams(f)}/${x.id}/division`] = n.division || null; });
      if (n.name !== slot_(rec)) Object.assign(u, logLine_(x.f, `${slot_(rec)} is now ${n.name}.`));
    }
    await window.dbUpdate(u);
    for (const f of fieldIds_(S)) if (f === n.f || f === x.f || S.st[f].teams[x.id]) await fresh_(S, f);
    return { key: `${n.f}/${x.id}`, say: n.say };
  },
  async remove(S, x) {
    const state = await fresh_(S, x.f), b = coming_(state, y => y.team === x.id || y.oppTeam === x.id);
    if (b.length) return no_(`it has ${times_(b.length)} (${fewOf_(state, b)}). Cancel ${b.length === 1 ? 'it' : 'those'} first`);
    await window.dbUpdate(Object.assign({ [`${FT().path.teams(x.f)}/${x.id}`]: null }, logLine_(x.f, `${x.v[0]} is off this field.`)));
    await fresh_(S, x.f);
    return {};
  },
};
const SETUP_TABS = [TEAMS, FIELDS, TIMES, CLOSED];

/* ---------- One tab, both ways ---------- */
const same_ = (a, b) => a.length === b.length && a.every((x, i) => String(x).trim() === String(b[i]).trim());
function headsOf_(spec) { return spec.headers.concat(spec.fixed ? [] : ['Take off?'], ['Status', MEM_HEADER]); }

function openTab_(spec) {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID')), sh = ss.getSheetByName(spec.name) || makeTab_(ss, spec);
  const width = sh.getLastColumn(), n = sh.getLastRow(), heads = n ? sh.getRange(1, 1, 1, width).getDisplayValues()[0].map(plain_) : [];
  const col = {};
  headsOf_(spec).forEach(h => {
    col[h] = heads.indexOf(plain_(h));
    if (col[h] < 0) throw Object.assign(new Error(`${spec.name}: the heading “${h}” is missing from row 1. Put it back and this tab starts working again.`), { plain: true });
  });
  const raw = n > 1 ? sh.getRange(2, 1, n - 1, width).getDisplayValues() : [];
  const rows = raw.map((r, i) => {
    let mem = null;
    try { mem = JSON.parse(r[col[MEM_HEADER]] || 'null'); } catch (e) {}
    if (!mem || typeof mem.k !== 'string' || !Array.isArray(mem.v)) mem = null;
    return { r: i + 2, raw: r, v: spec.headers.map(h => shown_(r[col[h]])), off: spec.fixed ? '' : r[col['Take off?']].trim(), status: r[col.Status].trim(), mem };
  });
  return { sh, width, col, rows };
}

// All is well, so there's nothing to add after "Added 4/1."
const PLAIN_OK = ['On the schedule.', 'Closed.', 'Coaches can’t book those hours.'];

async function syncTab_(spec, S) {
  const t = openTab_(spec), today = usDate_(window.todayIso()).replace(/\/\d+$/, '');
  const blank = row => row.v.every(x => !x);
  // Rows by what they stand for. A copied row carries its hidden cell along:
  // the one still saying what it said keeps it, the copy is a new row.
  const holds = {};
  t.rows.filter(r => r.mem).forEach(r => { (holds[r.mem.k] = holds[r.mem.k] || []).push(r); });
  Object.keys(holds).forEach(k => {
    const own = holds[k].find(r => same_(r.v, r.mem.v)) || holds[k].find(r => !blank(r)) || holds[k][0];
    holds[k].forEach(r => { if (r !== own) { r.mem = null; r.copy = true; } });
    holds[k] = own;
  });
  const rowOf = but => k => (holds[k] && holds[k] !== but && !(holds[k].mem || {}).off ? holds[k].r : 0);
  // Changed in the app so that it's no longer what the row stood for (a time's hours).
  if (spec.moved) {
    const items = spec.items(S), loose = Object.keys(items).filter(k => !holds[k]);
    t.rows.filter(r => r.mem && !r.mem.off && !items[r.mem.k] && same_(r.v, r.mem.v)).forEach(r => {
      const to = loose.findIndex(k => spec.moved(r.mem, items[k]));
      if (to >= 0) { delete holds[r.mem.k]; r.mem.k = loose.splice(to, 1)[0]; holds[r.mem.k] = r; }
    });
  }

  for (const row of t.rows) {
    const yes = YES(row.status), o = { yes, key: row.mem && row.mem.k, mem: row.mem, rowOf: rowOf(row) };
    const now = () => { const x = row.mem && spec.items(S)[row.mem.k]; return x || null; };
    const settle = (key, say) => { // the row and the app agree
      if (row.mem && holds[row.mem.k] === row) delete holds[row.mem.k];
      const x = spec.items(S)[key];
      row.v = x.v.slice(); row.off = '';
      row.mem = { k: key, v: x.v, x: x.keep, o: spec.ok(S, x) }; holds[key] = row;
      row.status = [say, PLAIN_OK.includes(row.mem.o) && say ? '' : row.mem.o].filter(Boolean).join(' ');
    };
    const answer = (r, bad) => { row.status = r.ask ? `${r.ask} Type yes in this cell to go ahead.` : `${bad}: ${r.why}.`; };
    if (!row.mem) {
      if (blank(row)) { if (row.copy) { row.status = ''; row.off = ''; } continue; }
      if (YES(row.off)) continue;
      const missing = spec.need.find(i => !row.v[i]);
      if (missing != null) { row.status = `Waiting for “${spec.headers[missing]}”.`; continue; }
      const r = await spec.add(S, row.v, o);
      if (r.key) settle(r.key, [`Added ${today}.`, r.say].filter(Boolean).join(' ')); else answer(r, 'Not added');
      continue;
    }
    const item = now(), off = YES(row.off);
    if (!item) {
      if (off || spec.fixed) { row.mem.off = true; if (!/off/i.test(row.status)) row.status = 'Taken off. Clear the Yes to put it back.'; continue; }
      if (row.mem.off && !blank(row)) {
        const r = await spec.add(S, row.v, o);
        if (r.key) settle(r.key, [`Put back ${today}.`, r.say].filter(Boolean).join(' ')); else answer(r, 'Not put back');
        continue;
      }
      row.v = row.mem.v.slice(); row.off = 'Yes'; row.mem.off = true;
      row.status = 'Taken off in LYBS Team. Clear the Yes to put it back.';
      continue;
    }
    if (off && !row.mem.off) {
      const r = await spec.remove(S, item, o);
      if (r.why || r.ask) { answer(r, 'Not taken off'); continue; }
      row.mem.off = true; row.mem.x = item.keep; if (blank(row)) row.v = row.mem.v.slice();
      row.status = `Taken off ${today}. Clear the Yes to put it back.`;
      continue;
    }
    if (off) { settle(row.mem.k, 'Put back in LYBS Team.'); continue; } // it was off here, and someone put it back there
    row.mem.off = undefined;
    const typed = !same_(row.v, row.mem.v), appMoved = !same_(item.v, row.mem.v);
    if (!typed || same_(row.v, item.v)) {
      if (appMoved) { settle(row.mem.k, `Updated ${today} from LYBS Team.`); continue; }
      const okNow = spec.ok(S, item);
      if (!row.status || yes || /^not |type yes in this cell/i.test(row.status) || okNow !== row.mem.o) { row.status = okNow; row.mem.o = okNow; }
      continue;
    }
    if (spec.need.some(i => !row.v[i])) { settle(row.mem.k, blank(row) ? '' : `A blank doesn’t change anything, so it’s back. ${spec.fixed ? '' : 'To take this off, put Yes under “Take off?”.'}`.trim()); continue; }
    const r = await spec.change(S, item, row.v, o);
    if (r.key) settle(r.key, [`Changed ${today}.`, appMoved ? `LYBS Team had “${item.v.filter(Boolean).join(', ')}”.` : '', r.say].filter(Boolean).join(' '));
    else answer(r, 'Not changed');
  }

  // Whatever the app has that no row stands for: a new row (the first run, a
  // deleted row, something added in the app).
  const items = spec.items(S), more = Object.keys(items).filter(k => !holds[k]).map(k => ({ v: items[k].v, off: '', status: spec.ok(S, items[k]), mem: { k, v: items[k].v, x: items[k].keep, o: spec.ok(S, items[k]) } }));
  writeRows_(spec, t, more);
}

function writeRows_(spec, t, more) {
  const { sh, width, col } = t, cells = row => {
    const out = {};
    spec.headers.forEach((h, i) => { out[col[h]] = row.v[i]; });
    if (!spec.fixed) out[col['Take off?']] = row.off;
    out[col.Status] = row.status; out[col[MEM_HEADER]] = row.mem ? JSON.stringify(row.mem) : '';
    return out;
  };
  t.rows.forEach(row => {
    const want = cells(row), diff = Object.keys(want).filter(c => String(want[c]) !== shown_(row.raw[c]));
    if (!diff.length) return;
    // Someone sorting or typing right now: leave the row, the next run sees it as it is then.
    if (!same_(sh.getRange(row.r, 1, 1, width).getDisplayValues()[0], row.raw)) return;
    diff.forEach(c => sh.getRange(row.r, Number(c) + 1).setValue(safe_(want[c])));
  });
  if (!more.length) return;
  const at = sh.getLastRow() + 1, need = at + more.length - 1;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  sh.getRange(at, 1, more.length, width).setValues(more.map(row => { const want = cells(row); return Array.from({ length: width }, (_, c) => safe_(want[c] == null ? '' : want[c])); }));
}

/* ---------- Every ten minutes, from run() ---------- */
// Returns what's wrong, tab by tab, for "Start here". One tab in trouble
// doesn't stop the others.
async function syncSetup_() {
  if (prop_('SHEET_SETUP') !== 'on') return [];
  const S = await loadEverything_(), wrong = [];
  for (const spec of SETUP_TABS) {
    try { await syncTab_(spec, S); } catch (e) {
      console.error(e);
      wrong.push(e.plain ? e.message : `${spec.name}: something went wrong and it will try again in ten minutes.`);
    }
  }
  return wrong;
}

/* ---------- Making the tabs ---------- */
const START_LINES = [
  ['LYBS field schedule', ''],
  ['What you type in this Sheet goes into LYBS Team, and changes made there come back here. It checks every ten minutes.', ''],
  ['', ''],
  ['Book or cancel', 'Practices, games and cancelling, one row each. Status says what happened.'],
  ['Schedule', 'Everything that’s booked. For reading only.'],
  ['Teams', 'The teams on each field. Add one on the first empty row.'],
  ['Fields', 'Season dates and limits for each field.'],
  ['Field times', 'The times teams can book each week.'],
  ['Closed days', 'Days a field is closed, or hours someone else has it.'],
  ['Coaches', 'Coaches who book by email. It doesn’t let anyone into LYBS Team.'],
  ['', ''],
  ['To take something off, put Yes under “Take off?”. Deleting a row does nothing: it comes back.', ''],
  ['', ''],
];
function writeStart_(wrong) {
  if (prop_('SHEET_SETUP') !== 'on') return;
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID')), sh = ss.getSheetByName(TAB_START) || ss.insertSheet(TAB_START, 0);
  const rows = START_LINES.concat([['Last checked', Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'EEE M/d h:mm a')], ['Needs fixing', wrong.length ? wrong.join('\n') : 'Nothing']]);
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}

const WIDE = { Team: 190, Field: 200, Division: 130, Status: 420, Days: 120, 'Day or date': 110, Why: 190, For: 130, Note: 180, Playing: 150, 'Your team': 190, What: 130 };
function dressTab_(sh, headers, statusHead) {
  const all = sh.getRange(1, 1, sh.getMaxRows(), headers.length);
  all.setNumberFormat('@').setVerticalAlignment('middle'); // words stay as typed: "4/10" isn't turned into a date
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#2E52E8').setFontColor('#FFFFFF').setWrap(true);
  sh.setFrozenRows(1);
  headers.forEach((h, i) => {
    sh.setColumnWidth(i + 1, WIDE[h] || (h === statusHead ? 420 : 100));
    if (h === statusHead) {
      const col = sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setWrap(true);
      const paint = (rule, color) => rule.setFontColor(color).setRanges([col]).build(), made = () => SpreadsheetApp.newConditionalFormatRule();
      sh.setConditionalFormatRules([paint(made().whenTextContains('Type yes in this cell'), '#B06000'), paint(made().whenTextStartsWith('Not '), '#A50E0E'), paint(made().whenTextStartsWith('Waiting'), '#B06000'), paint(made().whenTextContains('nobody can book'), '#B06000')]);
    }
    if (h === MEM_HEADER) sh.hideColumns(i + 1);
  });
}
function pick_(sh, headers, head, list, strict) {
  const rule = SpreadsheetApp.newDataValidation();
  (Array.isArray(list) ? rule.requireValueInList(list, true) : rule.requireValueInRange(list, true)).setAllowInvalid(!strict);
  sh.getRange(2, headers.indexOf(head) + 1, sh.getMaxRows() - 1, 1).setDataValidation(rule.build());
}
// Only info@ can type here until the league adds someone (Data > Protect sheets and ranges).
function lockTab_(sh) {
  if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return; // keep whoever's been let in since
  const p = sh.protect().setDescription('League only');
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
}
function makeTab_(ss, spec) {
  const sh = ss.insertSheet(spec.name), heads = headsOf_(spec), A = window.FieldSchedule, names = Object.keys(A.DEFAULT_FIELDS).map(f => A.DEFAULT_FIELDS[f].name);
  dressTab_(sh, heads, 'Status');
  // Lists help; what's typed is checked by the script anyway, so they don't block.
  if (!spec.fixed) { pick_(sh, heads, 'Field', spec === CLOSED ? names.concat('All fields') : names); pick_(sh, heads, 'Take off?', ['Yes']); }
  if (spec === FIELDS) pick_(sh, heads, 'On?', ['Yes', 'No']);
  if (spec === TIMES) pick_(sh, heads, 'For', Object.values(KIND_WORDS));
  if (spec === TEAMS) pick_(sh, heads, 'Division', Array.from(new Set([].concat(...Object.values(A.DEFAULT_FIELDS).map(f => f.divisions)))));
  lockTab_(sh);
  return sh;
}
// Run once from the editor, as info@, when going live. Makes what's missing,
// changes nothing that's there, and touches no timer.
function setUpTabs() {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  SETUP_TABS.forEach(spec => { if (!ss.getSheetByName(spec.name)) makeTab_(ss, spec); });
  makeRequests_(ss);
  [TAB_COACHES, TAB_SCHEDULE].forEach(n => { const sh = ss.getSheetByName(n); if (sh) lockTab_(sh); });
  let start = ss.getSheetByName(TAB_START);
  if (!start) {
    start = ss.insertSheet(TAB_START, 0);
    start.setColumnWidth(1, 200).setColumnWidth(2, 560);
    start.getRange(1, 1).setFontWeight('bold').setFontSize(16);
    start.getRange(4, 1, 7, 1).setFontWeight('bold');
    start.getRange(START_LINES.length + 1, 1, 2, 1).setFontWeight('bold');
    lockTab_(start);
  }
}
