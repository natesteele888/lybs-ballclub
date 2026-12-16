/* ============================================================
   The open-times grid in the league Sheet.

   Nathan, Dec 16, 2026: coaches "have no clue what's available", so the
   Sheet has to show each field the way the calendar does, and stay in
   step with the app both ways, as close to right away as we can get
   without paying for anything.

   One tab per field, named for the field. A row per day (weeks marked
   by a blue row), a column per start time. Every cell says what's there:

     Open (green)            a coach picks their team in the cell to book it
     a team name (blue)      a practice
     Game: A vs B (navy)     a game
     Kept for games (grey)   a game night the board is holding
     blank                   no time on the field then, or the day has passed

   Sheet to app: an edit trigger (onGridEdit) books a claimed cell within
   a few seconds, through the app's own checks (ScheduleIntake.claimCell),
   so a cell can't be claimed if the team's weekly limit is used up or
   another coach took it first. Anything else typed into the grid is put
   back, with a note saying to change or cancel in the app.

   App to Sheet: gridTick runs every minute and rewrites only the fields
   that changed, so a booking in the app shows here within about a minute.
   If the league also wants it within seconds, the app can call doPost
   ("something changed, refresh now") each time someone books, moves or
   cancels: deploy this script as a web app and put its link in the
   page's sheetNudgeUrl. The call carries no data; the script reads the
   schedule from the database itself. That link is the board's choice.

   Truly instant both ways needs the database to call the Sheet itself,
   which takes Firebase's paid plan (Cloud Functions). Not used.

   Nothing here runs until setUp() is run in the info@ script, on
   Nathan's yes.
   ============================================================ */

const GRID_WEEKS = 12; // this week and the next eleven
const GRID_LOOK = {
  open: ['#DDF4E4', '#137333'],
  practice: ['#E3ECFB', '#1F3A6E'],
  game: ['#1F2A55', '#FFFFFF'],
  kept: ['#F1F3F4', '#5F6368'],
  none: ['#F8F9FA', '#9AA0A6'],
  past: ['#F8F9FA', '#9AA0A6'],
  closed: ['#FCE8E6', '#A50E0E'],
  week: ['#4A6FA5', '#FFFFFF'],
  head: ['#F1F3F4', '#202124'],
  day: ['#FFFFFF', '#202124']
};
const GRID_SAYS = 'Open times: pick your team in a green Open cell to book it. To change or cancel a time, use the app.';

function gridDates_(s, today) {
  const T = window.FieldSchedule._test;
  let from = T.mondayOf(today);
  if (s.seasonStart && s.seasonStart > today) from = T.mondayOf(s.seasonStart);
  const out = [];
  for (let i = 0; i < GRID_WEEKS * 7; i++) {
    const d = T.addDays(from, i);
    if (s.seasonEnd && d > s.seasonEnd) break;
    out.push(d);
  }
  return out;
}

// The tab for one field, with its values, colors and dropdowns, and a
// map from rows and columns back to dates and start times.
function gridTab_(state, today) {
  const T = window.FieldSchedule._test, I = window.ScheduleIntake;
  const dates = gridDates_(state.settings, today), g = I.grid(state, dates, today);
  const width = 2 + Math.max(1, g.cols.length), pad = row => row.concat(Array(width - row.length).fill(''));
  const teams = Object.keys(state.teams || {}).map(id => state.teams[id].name || id).sort();
  const values = [], looks = [], lists = [], map = { d: {}, c: {} };
  const line = (vals, look, list) => { values.push(pad(vals)); looks.push(Array(width).fill(null).map((_, i) => (Array.isArray(look) ? look[i] : look) || GRID_LOOK.none)); lists.push(pad(list || [])); };
  line([GRID_SAYS], GRID_LOOK.head);
  line(['Date', 'Day'].concat(g.cols.map(T.fmtTime)), GRID_LOOK.head);
  g.cols.forEach((c, i) => { map.c[3 + i] = c; });
  let week = '';
  g.rows.forEach(r => {
    const mon = T.mondayOf(r.date);
    if (mon !== week) {
      week = mon;
      const [y, m, d] = mon.split('-').map(Number);
      line([`Week of ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}`], GRID_LOOK.week);
    }
    const [y, m, d] = r.date.split('-').map(Number), dt = new Date(y, m - 1, d, 12);
    const head = [`${m}/${d}`, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()]];
    if (r.closed) { line(head.concat([r.closed]), [GRID_LOOK.day, GRID_LOOK.day].concat(Array(width).fill(GRID_LOOK.closed))); return; }
    map.d[values.length + 1] = r.date;
    line(head.concat(r.cells.map(c => c.text)), [GRID_LOOK.day, GRID_LOOK.day].concat(r.cells.map(c => GRID_LOOK[c.kind] || GRID_LOOK.none)),
      ['', ''].concat(r.cells.map(c => (c.kind === 'open' ? ['Open'].concat(teams) : null))));
  });
  return { values, looks, lists, map, width };
}

// Writes every field's tab, or just one. Skips a tab that hasn't changed.
async function writeGrid_(onlyField, force) {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID')), props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache(), I = window.ScheduleIntake, A = window.FieldSchedule.api;
  const today = window.todayIso();
  const fields = await A.loadFields();
  const ids = Object.keys(fields || {}).filter(id => fields[id].live && (!onlyField || id === onlyField))
    .sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
  for (const id of ids) {
    const state = await A.loadField(id), tab = gridTab_(state, today);
    const sum = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([tab.values, today])));
    if (!force && cache.get('grid_' + id) === sum) continue;
    const name = String(fields[id].name || id).replace(/[\[\]*?:\/\\]/g, ' ').slice(0, 90);
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const rows = tab.values.length, cols = tab.width;
    if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
    if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
    const all = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
    all.breakApart().clearDataValidations().clearContent().setBackground(null);
    const range = sh.getRange(1, 1, rows, cols);
    range.setValues(tab.values)
      .setBackgrounds(tab.looks.map(r => r.map(l => l[0])))
      .setFontColors(tab.looks.map(r => r.map(l => l[1])))
      .setFontWeight('normal').setHorizontalAlignment('center').setVerticalAlignment('middle');
    range.setDataValidations(tab.lists.map(r => r.map(list => (Array.isArray(list)
      ? SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build() : null))));
    sh.getRange(1, 1, 1, cols).merge().setHorizontalAlignment('left').setFontWeight('bold');
    sh.getRange(2, 1, 1, cols).setFontWeight('bold');
    tab.values.forEach((r, i) => { if (/^Week of /.test(r[0])) sh.getRange(i + 1, 1, 1, cols).merge().setHorizontalAlignment('left').setFontWeight('bold'); });
    sh.getRange(1, 1, rows, 2).setHorizontalAlignment('left');
    sh.setFrozenRows(2); sh.setFrozenColumns(2);
    sh.setColumnWidth(1, 60); sh.setColumnWidth(2, 50);
    if (cols > 2) sh.setColumnWidths(3, cols - 2, 130);
    props.setProperty('GRID_' + sh.getSheetId(), JSON.stringify({ f: id, d: tab.map.d, c: tab.map.c }));
    cache.put('grid_' + id, sum, 21600);
  }
}

/* ---------- Sheet to app: an edit trigger (setUp makes it) ---------- */
async function onGridEdit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet(), m = JSON.parse(prop_('GRID_' + sh.getSheetId()) || 'null');
  if (!m) return; // not a grid tab (the request, coach and schedule tabs)
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return;
  let note = '';
  const row = e.range.getRow(), col = e.range.getColumn();
  try {
    const one = e.range.getNumRows() === 1 && e.range.getNumColumns() === 1;
    const date = one && m.d[row], start = one && m.c[col];
    const was = String(e.oldValue || ''), now = String(e.value == null ? '' : e.value).trim();
    if (date && start && was === 'Open' && now && now !== 'Open') {
      const r = await window.ScheduleIntake.claimCell(m.f, date, start, now, { label: 'league spreadsheet' });
      note = r.ok ? '' : `Not booked: ${r.why}`;
    } else if (was !== now) {
      note = 'To change or cancel a booked time, use the app.';
    }
    await writeGrid_(m.f, true); // shows the booking, or puts the cell back
    if (note && one) sh.getRange(row, col).setNote(note);
  } catch (err) {
    console.error(err);
    if (e.range.getNumRows() === 1 && e.range.getNumColumns() === 1) sh.getRange(row, col).setNote('That didn’t go through. Try again in a minute.');
  } finally {
    lock.releaseLock();
  }
}

/* ---------- App to Sheet ---------- */
// Every minute (setUp makes the timer): rewrites the fields that changed.
async function gridTick() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try { await writeGrid_(); } finally { lock.releaseLock(); }
}
// The app's "something changed" call, if the board deploys this as a web
// app. It reads nothing from the call and answers a few times a minute
// at most, however often it's called.
async function doPost() {
  const cache = CacheService.getScriptCache();
  if (!cache.get('gridNudge')) {
    cache.put('gridNudge', '1', 5);
    const lock = LockService.getScriptLock();
    if (lock.tryLock(5000)) { try { await writeGrid_(); } finally { lock.releaseLock(); } }
  }
  return ContentService.createTextOutput('ok');
}
