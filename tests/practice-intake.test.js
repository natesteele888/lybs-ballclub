// Run: node tests/practice-intake.test.js
// Runs the league's Apps Script (apps-script/practice-intake/Shared.js and
// Code.js) against stand-ins for Google Sheets, Gmail and the database,
// with made-up teams and addresses, and checks that a spreadsheet row and
// an email each book, cancel and answer the way the Practice Schedule
// page would. Rebuild Shared.js first if js/field-schedule.js or
// js/schedule-intake.js changed: node scripts/build-practice-intake.cjs
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '../apps-script/practice-intake');
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = d => `${d.getMonth() + 1}/${d.getDate()}`;
const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const m0 = (() => { const d = day(0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const next = dow => { for (let i = 1; i < 8; i++) if (day(i).getDay() === dow) return day(i); };

/* ---------- The database ---------- */
const F = 'test-field';
const db = {
  fieldSched: {
    fields: { [F]: { name: 'Test Field', live: true, order: 1 } },
    settings: { [F]: {
      seasonStart: iso(m0), seasonEnd: iso(plus(m0, 62)), gameStart: iso(plus(m0, 42)), gameEnd: iso(plus(m0, 62)), homeGames: 0, gameEarliest: '1730',
      practiceMin: 60, practiceMax: 90, practiceDoneEarly: '1915', practiceDoneLate: '2000', lateFrom: iso(plus(m0, 42)), practicesPerWeek: 3, blackouts: [], closedDays: [],
      blocks: { 0: [], 1: [{ start: '1730', end: '1930', kind: 'any' }], 2: [{ start: '1730', end: '1930', kind: 'any' }], 3: [{ start: '1730', end: '1930', kind: 'any' }],
        4: [{ start: '1730', end: '1930', kind: 'any' }], 5: [], 6: [{ start: '0900', end: '1030', kind: 'practice' }, { start: '1030', end: '1200', kind: 'practice' }] },
    } },
    teams: { [F]: { 'red-a': { name: '10U Red' }, 'green-a': { name: '10U Green' }, 'gold-a': { name: '8U Gold' } } },
    slots: { [F]: {} }, requests: { [F]: {} }, log: { [F]: {} }, inbox: {}, unavail: {},
  },
};
const satNext = next(6), tueNext = next(2);
db.fieldSched.slots[F][iso(satNext)] = { '0900': { team: 'green-a', kind: 'practice', mins: 90 } };
db.fieldSched.slots[F][iso(tueNext)] = { '1730': { team: 'red-a', kind: 'practice', mins: 90 } };
db.fieldSched.inbox['gold-a'] = { n1: { text: '10U Green: Field is wet, check before you come.', kind: 'note', at: Date.now() - 5000 } };

const get = p => p.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), db);
const set = (p, v) => {
  const ks = p.split('/').filter(Boolean); let o = db;
  ks.slice(0, -1).forEach(k => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
  if (v === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = JSON.parse(JSON.stringify(v));
};
const fetched = [], pushes = [];
const UrlFetchApp = {
  fetch(url, o) {
    if (url.startsWith('https://fcm.googleapis.com/')) {
      assert.strictEqual(url, 'https://fcm.googleapis.com/v1/projects/test-db/messages:send', 'push address from the database address');
      assert.strictEqual(o.headers.Authorization, 'Bearer tok');
      const msg = JSON.parse(o.payload).message;
      pushes.push(msg);
      if (msg.token === 'dead-phone') return { getResponseCode: () => 404, getContentText: () => '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}' };
      return { getResponseCode: () => 200, getContentText: () => '{"name":"x"}' };
    }
    const m = url.match(/^https:\/\/test-db\.firebaseio\.com\/(.*)\.json\?access_token=tok$/);
    assert(m, 'database address and token: ' + url);
    const p = decodeURIComponent(m[1]), method = o.method;
    fetched.push(method + ' ' + p);
    let out = null;
    if (method === 'get') out = get(p) === undefined ? null : get(p);
    else if (method === 'put') { set(p, JSON.parse(o.payload)); out = JSON.parse(o.payload); }
    else if (method === 'patch') { const u = JSON.parse(o.payload); Object.keys(u).forEach(k => set(p ? `${p}/${k}` : k, u[k])); out = u; }
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(out) };
  },
};

/* ---------- The spreadsheet ---------- */
const tabs = {};
function Range(sh, r, c, nr, nc) {
  // Formatting calls (colors, merges, dropdowns) do nothing here and chain.
  const base = {
    getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(((sh.rows[r - 1 + i] || [])[c - 1 + j]) ?? ''))),
    setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; sh.rows[r - 1 + i][c - 1 + j] = x; })); return this; },
    setValue(x) { return this.setValues([[x]]); },
    clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.rows[r - 1 + i]) sh.rows[r - 1 + i][c - 1 + j] = ''; return this; },
    setFontWeight() { return this; },
    getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getSheet: () => sh,
    setNote(t) { (sh.notes = sh.notes || {})[`${r},${c}`] = t; return this; },
  };
  const range = new Proxy(base, { get: (o, k) => (k in o ? o[k] : () => range) });
  return range;
}
function Sheet(name) {
  const sh = { name, rows: [] };
  Object.assign(sh, { getLastRow: () => { let n = sh.rows.length; while (n && !(sh.rows[n - 1] || []).some(x => x !== '' && x != null)) n--; return n; }, getRange: (r, c, nr = 1, nc = 1) => Range(sh, r, c, nr, nc), setFrozenRows() {},
    getMaxRows: () => Math.max(1000, sh.rows.length), getMaxColumns: () => 26, getSheetId: () => 'id-' + name, setFrozenColumns() {}, setColumnWidth() {}, setColumnWidths() {}, insertRowsAfter() {}, insertColumnsAfter() {} });
  return sh;
}
const validation = new Proxy({}, { get: () => () => validation });
const SpreadsheetApp = { newDataValidation: () => validation, openById: id => { assert.strictEqual(id, 'sheet-123', 'opens the Sheet by its id'); return ({ getSheetByName: n => tabs[n] || null, insertSheet: n => (tabs[n] = Sheet(n)) }); } };

/* ---------- Gmail ---------- */
const sent = [], labels = {};
function Msg(from, subject, body) {
  const m = { unread: true, replies: [], from, subject, body };
  Object.assign(m, { getFrom: () => from, getSubject: () => subject, getPlainBody: () => body, isUnread: () => m.unread, markRead() { m.unread = false; }, getHeader: () => '', reply(t) { m.replies.push(t); } });
  return m;
}
function Thread(msg) { const t = { msg, labels: [] }; return Object.assign(t, { getMessages: () => [msg], addLabel(l) { t.labels.push(l.name); } }); }
let threads = [];
const GmailApp = {
  search(q) { assert(/to:practice@example\.org is:unread/.test(q), 'searches the practice address: ' + q); return threads.filter(t => t.msg.unread && !t.labels.length); },
  getUserLabelByName: n => labels[n] || null,
  createLabel: n => (labels[n] = { name: n }),
  sendEmail(to, subject, body, o) { sent.push({ to, subject, body, o }); },
};

/* ---------- Run it ---------- */
const triggers = [], cache = {};
const props = { SHEET_ID: 'sheet-123', FIREBASE_DB_URL: 'https://test-db.firebaseio.com', PRACTICE_ADDRESS: 'practice@example.org', SCHEDULE_LINK: 'https://schedule.example.org' };
const ctx = vm.createContext({
  console, Date, Promise, JSON, Math, Object, Array, String, Number, Set, Map, RegExp, Error, encodeURIComponent, decodeURIComponent,
  UrlFetchApp, SpreadsheetApp, GmailApp, ContentService: { createTextOutput: t => ({ text: t }) },
  ScriptApp: { getOAuthToken: () => 'tok', getProjectTriggers: () => triggers, deleteTrigger() {}, newTrigger: h => ({ timeBased: () => ({ everyMinutes: n => ({ create: () => triggers.push({ h, n, getHandlerFunction: () => h }) }) }),
    forSpreadsheet: id => ({ onEdit: () => ({ create: () => { assert.strictEqual(id, 'sheet-123'); triggers.push({ h, n: 'edit', getHandlerFunction: () => h }); } }) }) }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = String(v); } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Session: { getScriptTimeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone, getEffectiveUser: () => ({ getEmail: () => 'league@example.org' }) },
  Utilities: { DigestAlgorithm: { MD5: 'md5' }, computeDigest: (a, t) => [...require('crypto').createHash('md5').update(t).digest()], base64Encode: b => Buffer.from(b).toString('base64'), getUuid: () => require('crypto').randomUUID(), formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? iso(d) : d.toISOString() },
});
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(dir, 'Shared.js'), 'utf8'), ctx, { filename: 'Shared.js' });
vm.runInContext(fs.readFileSync(path.join(dir, 'Code.js'), 'utf8'), ctx, { filename: 'Code.js' });
vm.runInContext(fs.readFileSync(path.join(dir, 'Alerts.js'), 'utf8'), ctx, { filename: 'Alerts.js' });
vm.runInContext(fs.readFileSync(path.join(dir, 'Grid.js'), 'utf8'), ctx, { filename: 'Grid.js' });

(async () => {
  ctx.setUp();
  assert.deepStrictEqual(tabs['Request a practice'].rows[0].slice(0, 2), ['Your team', 'Day or date']);
  assert.deepStrictEqual(triggers.map(t => t.h + ':' + t.n), ['run:10', 'alerts:5', 'onGridEdit:edit', 'gridTick:1'], 'ten-minute requests, five-minute alerts, the grid on every edit and every minute');
  assert(labels['Practice schedule/Done'] && labels['Practice schedule/For the coordinator'], 'labels made');

  tabs.Coaches.rows.push(['10U Red', 'Pat Sample', 'red@example.com', 'No'], ['8u gold', 'Sam Sample', 'gold@example.com', 'Yes'], ['Softball coordinator', 'Casey Sample', 'coord@example.com', 'Yes']);
  // A weekly row, a dated row that's taken, a team nobody has.
  tabs['Request a practice'].rows.push(
    ['10U Green', 'Wednesdays', '5:30 PM', '90', '', '', ''],
    ['8U Gold', md(satNext), '9:00 AM', '60', '', '', ''],
    ['12U Purple', 'Mon', '5:30', '60', '', '', ''],
  );
  threads = [
    Thread(Msg('Pat Sample <red@example.com>', 'Practice', `Hi, we'd like Thursdays at 5:30 for 90 minutes. Please cancel ${md(tueNext)}. We can't do Fridays.\n\nOn Mon, someone wrote:\n> Tuesdays at 6`)),
    Thread(Msg('Someone <stranger@example.net>', 'Practice', 'Book me Mondays at 5:30')),
    Thread(Msg('Sam Sample <gold@example.com>', 'note', 'Note: Bring rakes Saturday, the infield is soft.')),
    Thread(Msg('Pat Sample <red@example.com>', 'field', 'Coordinator: Can we borrow the batting cage Sunday?')),
  ];
  await ctx.run();

  const req = tabs['Request a practice'].rows;
  assert.match(req[1][5], /^Booked: Wednesdays at 5:30 PM \(90 min\): \d+ weeks/, 'weekly sheet row booked: ' + req[1][5]);
  assert(req[1][6], 'done-at filled');
  assert.match(req[2][5], /Not booked: .*10U Green already has it.*open that day 10:30 AM/, 'taken date says why and what is open: ' + req[2][5]);
  assert.match(req[3][5], /no team called “12U Purple”/, 'unknown team: ' + req[3][5]);
  const wed = next(3);
  assert.strictEqual(db.fieldSched.slots[F][iso(wed)]['1730'].team, 'green-a', 'the Wednesday is in the database');

  const red = threads[0].msg;
  assert.strictEqual(red.replies.length, 1, 'coach gets one reply');
  assert.match(red.replies[0], /^Hi Pat,/);
  assert.match(red.replies[0], /Cancelled for 10U Red:\n- /, 'cancel listed: ' + red.replies[0]);
  assert.match(red.replies[0], /Booked for 10U Red:\n- Thursdays at 5:30 PM \(90 min\)/);
  assert.match(red.replies[0], /Saved as nights you can’t do: Fridays/);
  assert.doesNotMatch(red.replies[0], /Tuesdays at 6/, 'quoted text left out');
  assert.match(red.replies[0], /https:\/\/schedule\.example\.org/);
  assert(!(db.fieldSched.slots[F][iso(tueNext)] || {})['1730'], 'cancelled practice is gone');
  assert.strictEqual(db.fieldSched.slots[F][iso(next(4))]['1730'].team, 'red-a', 'Thursday booked');
  assert(db.fieldSched.unavail['red-a'].days[5], 'Fridays off saved');
  assert(!red.unread && threads[0].labels.includes('Practice schedule/Done'));

  const stranger = threads[1].msg;
  assert.strictEqual(stranger.replies.length, 0, 'no reply to someone not on the Coaches tab');
  assert(threads[1].labels.includes('Practice schedule/For the coordinator'), 'left for the coordinator');

  assert.match(threads[2].msg.replies[0], /Sent your note to every coach/);
  assert(Object.values(db.fieldSched.inbox['red-a'] || {}).some(n => /8U Gold: Bring rakes Saturday/.test(n.text)), 'note reached 10U Red');

  assert.match(threads[3].msg.replies[0], /Sent your note to the coordinator/);
  const toCoord = Object.values(db.fieldSched.inbox._league || {});
  assert(toCoord.some(n => /10U Red: Can we borrow the batting cage Sunday/.test(n.text)), 'note reached the coordinator');
  assert(!Object.values(db.fieldSched.inbox['gold-a'] || {}).some(n => /batting cage/.test(n.text)), 'coordinator note goes to no coach');
  const coordMail = sent.find(s => s.to === 'coord@example.com');
  assert(coordMail && /for the coordinator/.test(coordMail.subject || coordMail.s || JSON.stringify(coordMail)) && /batting cage/.test(coordMail.body), 'coordinator gets the note by email');
  assert(Object.values(db.fieldSched.inbox._league).every(n => n.emailed), 'coordinator notes marked as emailed');

  const mail = sent.find(s => s.to === 'gold@example.com');
  assert(mail && /Field is wet/.test(mail.body), 'Gold coach gets their messages by email');
  assert.strictEqual(mail.o.replyTo, 'practice@example.org');
  assert(db.fieldSched.inbox['gold-a'].n1.emailed, 'marked as emailed');
  assert(!sent.some(s => s.to === 'red@example.com'), 'only coaches who asked get messages');

  const sched = tabs.Schedule.rows;
  assert(sched.length > 5, 'schedule tab filled');
  assert(sched.slice(1).some(r => r[4] === '10U Green' && r[5] === 'Practice (90 min)'), 'schedule lists the new practice');

  // A second run does nothing new.
  const before = JSON.stringify(db), mails = sent.length;
  await ctx.run();
  assert.strictEqual(JSON.stringify(db).replace(/"at":\d+/g, ''), before.replace(/"at":\d+/g, ''), 'second run changes nothing');
  assert.strictEqual(sent.length, mails, 'no second email');

  /* ---------- Phone alerts ---------- */
  db.schedPush = {
    'green-a': { 'u1_d1': { t: 'green-coach', who: 'coach', at: 1 }, 'u2_d1': { t: 'green-mom', who: 'family', at: 1 }, 'u3_d1': { t: 'dead-phone', who: 'family', at: 1 } },
    'gold-a': { 'u4_d1': { t: 'gold-dad', who: 'family', at: 1 } },
  };
  pushes.length = 0;
  await ctx.alerts();
  assert.strictEqual(pushes.length, 0, 'first look sends nothing, no backlog');
  const since = Number(props.ALERTS_SINCE);
  assert(since > 0, 'bookmark saved');
  props.ALERTS_SINCE = String(since - 10 * 60 * 1000); // pretend the last look was ten minutes ago
  const t0 = since - 5 * 60 * 1000;
  db.fieldSched.log[F].a1 = { text: '10U Green booked Monday 5:30 PM', team: 'green-a', at: t0 };
  db.fieldSched.log[F].a2 = { text: '10U Green cancelled Tuesday 5:30 PM', team: 'green-a', at: t0 + 1000 };
  db.fieldSched.log[F].a3 = { text: '10U Red booked Friday', team: 'red-a', at: t0 };
  db.fieldSched.inbox['green-a'] = { s1: { text: '10U Red asks to swap Saturday 9:00 AM', kind: 'swap', at: t0 }, s2: { text: 'mine', kind: 'sent', at: t0 } };
  db.teamFeed = { 'green-a': { posts: { p1: { kind: 'shout', text: 'Bring water', by: 'Coach Pat', at: t0, ok: t0 } } } };
  db.joinRequests = { 'green-a': { u9: { name: 'Riley Sample', rel: 'parent', st: 'pending', at: t0 } } };
  await ctx.alerts();
  const to = tok => pushes.filter(p => p.token === tok).map(p => p.data);
  assert.strictEqual(to('green-mom').length, 1, 'a family phone gets one alert for the batch');
  assert.strictEqual(to('green-mom')[0].title, '10U Green: 3 updates');
  assert.match(to('green-mom')[0].body, /^10U Green booked Monday 5:30 PM \(and 2 more\)$/);
  assert.strictEqual(to('green-mom')[0].link, 'https://schedule.example.org');
  assert.strictEqual(to('green-coach').length, 2, 'the coach gets the team alert and a coach-only alert');
  const coachOnly = to('green-coach').find(d => d.tag === 'green-a-coach');
  assert(coachOnly && /swap Saturday/.test(coachOnly.body) && /\(and 1 more\)/.test(coachOnly.body), 'swap and join request go to the coach: ' + JSON.stringify(coachOnly));
  assert(!pushes.some(p => p.token === 'green-mom' && /swap|join/.test(p.data.body)), 'families never get coach-only alerts');
  assert.strictEqual(to('gold-dad').length, 0, 'nothing changed for 8U Gold');
  assert(!pushes.some(p => /Red booked Friday/.test(p.data.body)), 'nobody on 10U Red signed up, so nothing sent for them');
  assert(!db.schedPush['green-a'].u3_d1, 'a phone that is gone is dropped');
  assert(pushes.every(p => !p.notification), 'data-only messages, the page shows them');
  pushes.length = 0;
  await ctx.alerts();
  assert.strictEqual(pushes.length, 0, 'the next look sends nothing new');

  /* ---------- The open-times grid (Grid.js) ---------- */
  await ctx.gridTick();
  const grid = tabs['Test Field'];
  assert(grid, 'a tab named for the field');
  assert.deepStrictEqual(grid.rows[1].slice(0, 4), ['Date', 'Day', '9:00 AM', '10:30 AM'], 'columns are the start times');
  assert(grid.rows.some(r => /^Week of /.test(r[0])), 'weeks are marked');
  const gmap = JSON.parse(props['GRID_id-Test Field']);
  const satRow = Object.keys(gmap.d).find(k => gmap.d[k] === iso(satNext)), col0900 = Object.keys(gmap.c).find(k => gmap.c[k] === '0900'), col1030 = Object.keys(gmap.c).find(k => gmap.c[k] === '1030');
  assert.strictEqual(grid.rows[satRow - 1][col0900 - 1], '10U Green', 'a booked cell shows the team');
  assert.strictEqual(grid.rows[satRow - 1][col1030 - 1], 'Open', 'an empty time shows Open');
  const edit = (row, col, oldValue, value) => ({ range: Range(grid, Number(row), Number(col), 1, 1), oldValue, value });
  grid.rows[satRow - 1][col1030 - 1] = '8U Gold';
  await ctx.onGridEdit(edit(satRow, col1030, 'Open', '8U Gold'));
  assert.strictEqual(db.fieldSched.slots[F][iso(satNext)]['1030'].team, 'gold-a', 'picking a team in an Open cell books it');
  assert.strictEqual(grid.rows[satRow - 1][col1030 - 1], '8U Gold', 'and the grid shows it');
  grid.rows[satRow - 1][col0900 - 1] = '';
  await ctx.onGridEdit(edit(satRow, col0900, '10U Green', undefined));
  assert.strictEqual(db.fieldSched.slots[F][iso(satNext)]['0900'].team, 'green-a', 'clearing a booked cell cancels nothing');
  assert.strictEqual(grid.rows[satRow - 1][col0900 - 1], '10U Green', 'the cell is put back');
  assert(/use the app/.test(grid.notes[`${satRow},${col0900}`]), 'with a note to change it in the app');
  const tueRow = Object.keys(gmap.d).find(k => gmap.d[k] === iso(tueNext)), col1730 = Object.keys(gmap.c).find(k => gmap.c[k] === '1730');
  (db.fieldSched.slots[F][iso(tueNext)] = db.fieldSched.slots[F][iso(tueNext)] || {})['1730'] = { team: 'red-a', kind: 'practice', mins: 60 };
  await ctx.gridTick();
  assert.strictEqual(grid.rows[tueRow - 1][col1730 - 1], '10U Red', 'a time booked in the app shows on the next tick');
  db.fieldSched.slots[F][iso(tueNext)]['1730'] = null;
  await ctx.gridTick();
  assert.strictEqual(grid.rows[tueRow - 1][col1730 - 1], 'Open', 'a time cancelled in the app shows Open on the next tick');
  assert.strictEqual((await ctx.doPost()).text, 'ok', 'the app can ask for a refresh');

  console.log('practice-intake: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
