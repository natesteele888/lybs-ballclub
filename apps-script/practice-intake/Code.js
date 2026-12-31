/* ============================================================
   LYBS practice requests by spreadsheet and email.

   Not every coach will use the Practice Schedule page. This script lets
   a coach book practice times two other ways, and both land in the same
   schedule (fieldSched/ in the league database) through the same checks
   as the page (Shared.js is the page's own booking code):

   1. The spreadsheet. Someone adds a row to the "Book or cancel" tab:
      Your team | What | Day or date | Start time | Minutes | Playing | Note.
      Within ten minutes the Status column says what was booked and what
      wasn't. Practices, games, cancelling and nights a team can't do.
   2. Email. A coach emails the league's practice address, for example
      "Tuesdays at 5:30 for 90 minutes, can't do Fridays, cancel 4/10".
      The script books what fits and replies with what it did.

   It also keeps a "Schedule" tab with the whole season, for people
   who'd rather look at a spreadsheet, and can email a coach the notes
   other coaches send their team ("Email me messages" on the Coaches tab).

   Tabs.js lets the league set the whole schedule up by hand in the same
   Sheet (teams, fields, times, closed days), so nothing depends on the
   app's screens. Off until SHEET_SETUP is "on".

   Alerts.js sends phone alerts for the Team Schedule page every
   minute: schedule changes and coach updates to families, plus swap
   requests and join requests to coaches.

   Runs in the league's own Google account (info@) every ten minutes, as a
   script of its own that nobody else can open or edit. It is NOT inside
   the Sheet: anyone who can edit a Sheet can change the script inside it,
   and this script runs with info@'s mail and the league database. It
   opens the Sheet by its id (SHEET_ID). Setup steps are in README.md.

   Coaches tab: Team | Coach name | Email | Email me messages (Yes/No).
   Coaches' names and addresses live only in that Sheet, never in this
   repository.

   Script properties (Project Settings > Script properties):
     SHEET_ID          the coaches' Sheet (the long id in its address)
     FIREBASE_DB_URL   the league database address
     PRACTICE_ADDRESS  the address coaches email (an alias of info@ is fine)
     SCHEDULE_LINK     the Team Schedule page, on the league's own link
     SHEET_SETUP       "on" to run the Teams, Fields, Field times and
                       Closed days tabs (Tabs.js); anything else is off
     FIREBASE_PROJECT_ID  optional, for phone alerts; read from the
                       database address when it's missing
   ============================================================ */

const TAB_REQUESTS = 'Book or cancel';
const OLD_REQUESTS = 'Request a practice'; // what this tab was called until Dec 2026
const TAB_COACHES = 'Coaches';
const TAB_SCHEDULE = 'Schedule';
const STATUS_HEAD = 'Status (filled in for you)';
const REQUEST_HEADERS = ['Your team', 'What', 'Day or date', 'Start time', 'Minutes', 'Playing', 'Note', STATUS_HEAD, 'Done at', 'For the script (leave alone)'];
const REQUEST_KINDS = ['Practice', 'Game', 'Cancel', 'Can’t do', 'Can do'];
const COACH_HEADERS = ['Team', 'Coach name', 'Email', 'Email me messages'];
const SCHEDULE_HEADERS = ['Date', 'Day', 'Time', 'Field', 'Team', 'What'];
const LABEL_DONE = 'Practice schedule/Done';
const LABEL_REVIEW = 'Practice schedule/For the coordinator';
const SIGNATURE = 'LYBS Field Schedule';

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function sheet_(name, headers) {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (headers && sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* ---------- Setup: run once from the editor, as info@ ---------- */
function setUp() {
  makeRequests_(SpreadsheetApp.openById(prop_('SHEET_ID')));
  sheet_(TAB_COACHES, COACH_HEADERS);
  sheet_(TAB_SCHEDULE, SCHEDULE_HEADERS);
  GmailApp.getUserLabelByName(LABEL_DONE) || GmailApp.createLabel(LABEL_DONE);
  GmailApp.getUserLabelByName(LABEL_REVIEW) || GmailApp.createLabel(LABEL_REVIEW);
  stopIt();
  ScriptApp.newTrigger('run').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('alerts').timeBased().everyMinutes(1).create(); // phone alerts, Alerts.js
}
function stopIt() {
  ScriptApp.getProjectTriggers().filter(t => ['run', 'alerts'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
}

// The booking tab: made new, or the empty old one with its new columns.
function makeRequests_(ss) {
  if (ss.getSheetByName(TAB_REQUESTS)) return;
  const old = ss.getSheetByName(OLD_REQUESTS), sh = old && old.getLastRow() <= 1 ? old.setName(TAB_REQUESTS) : ss.insertSheet(TAB_REQUESTS);
  dressTab_(sh, REQUEST_HEADERS, STATUS_HEAD);
  pick_(sh, REQUEST_HEADERS, 'What', REQUEST_KINDS, true);
  const teams = ss.getSheetByName(TEAMS.name);
  if (teams) pick_(sh, REQUEST_HEADERS, 'Your team', teams.getRange(2, 1, teams.getMaxRows() - 1, 1));
}

/* ---------- Every ten minutes ---------- */
// Each part on its own, so a slip in one tab doesn't stop the others. What
// failed is thrown at the end, so Google's failure mail still goes to info@.
async function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const bad = [], wrong = [];
  const part = async fn => { try { return await fn(); } catch (e) { console.error(e); bad.push(e); return null; } };
  try {
    wrong.push(...((await part(syncSetup_)) || []));
    const coaches = (await part(readCoaches_)) || [];
    await part(doSheet_);
    await part(() => doEmail_(coaches));
    await part(() => doMessages_(coaches));
    await part(writeSchedule_);
    if (bad.length) wrong.push('Something didn’t go through and will be tried again in ten minutes.');
    await part(() => writeStart_(wrong));
  } finally {
    lock.releaseLock();
  }
  if (bad.length) throw bad[0];
}

/* ---------- Coaches tab ---------- */
function readCoaches_() {
  const sh = sheet_(TAB_COACHES, COACH_HEADERS);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 4).getDisplayValues()
    .map(r => ({ team: r[0].trim(), name: r[1].trim(), email: r[2].trim().toLowerCase(), messages: /^y/i.test(r[3]) }))
    .filter(c => c.team && /@/.test(c.email));
}
// The team id for a name typed in the Coaches tab or a request.
function teamIdFor_(S, word) {
  const I = window.ScheduleIntake;
  for (const f of Object.keys(S.st)) { const t = I.findTeam(S.st[f], word); if (t) return { team: t, field: f }; }
  return null;
}

/* ---------- 1. The spreadsheet ----------
   A row is done once. The last column keeps what the row said then, so a
   row that didn't go in is tried again when someone fixes it, and changing
   a row that did go in moves nothing (its Status says what to do). */
async function doSheet_() {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  if (!ss.getSheetByName(TAB_REQUESTS)) makeRequests_(ss);
  const sh = ss.getSheetByName(TAB_REQUESTS), n = sh.getLastRow() - 1;
  if (n < 1) return;
  const heads = sh.getRange(1, 1, 1, REQUEST_HEADERS.length).getDisplayValues()[0].map(x => x.trim());
  const off = REQUEST_HEADERS.find((h, i) => heads[i] !== h);
  if (off) throw new Error(`${TAB_REQUESTS}: row 1 should say “${off}” in column ${REQUEST_HEADERS.indexOf(off) + 1}.`);
  const all = sh.getRange(2, 1, n, REQUEST_HEADERS.length), tz = Session.getScriptTimeZone();
  // Display values: "4/10/2027" and "5:30 PM" as the coach sees them.
  const rows = all.getDisplayValues().map(r => r.map(x => x.trim()));
  // A finished row copied whole brings its Status and hidden cell along: once
  // it's edited, it's a new row, not the old one changed.
  const twins = {}, mark = r => r.slice(7).join('|');
  rows.forEach(r => { twins[mark(r)] = (twins[mark(r)] || 0) + 1; });
  const began = Date.now();
  let S = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], [team, what, when, start, minutes, playing, note, status, , was] = r, said = r.slice(0, 7).join('|');
    if (!team || !r.slice(1, 7).some(Boolean)) continue;
    if (Date.now() - began > 4 * 60 * 1000) break; // Google stops a run at six minutes; the rest go in the next one
    const yes = /^(y|yes|ok|okay)\.?$/i.test(status), asked = /^ask\|/.test(was), waits = /^Waiting for/.test(status);
    const put = (s, mem) => {
      // Sorted, or typed in again, while this ran: the next run takes it as it is then.
      const now = sh.getRange(i + 2, 1, 1, REQUEST_HEADERS.length).getDisplayValues()[0].slice(0, 7).map(x => x.trim()).join('|');
      if (now !== said) return false;
      sh.getRange(i + 2, 8, 1, 3).setValues([[s, Utilities.formatDate(new Date(), tz, 'M/d h:mm a'), mem]]);
      return true;
    };
    if (status && !waits && !(yes && asked)) {
      const done = /^(Booked|Cancelled|Saved|Nights off saved|This row was)/.test(status);
      if (!was || was.replace(/^ask\|/, '') === said) continue;
      if (done && twins[mark(r)] < 2) { if (!/^This row was/.test(status)) put(`This row was done before it was changed (${status.replace(/\.$/, '')}). Changing it moves nothing: add a Cancel row and a new one.`, said); continue; }
    }
    let res;
    try {
      if (!S) { S = await loadEverything_(); Object.keys(S.st).forEach(f => { if (!S.fields[f].live) delete S.st[f]; }); }
      res = await window.ScheduleIntake.handleSheetRow({ team, what, when, start, minutes, playing, note, line: i + 2, yes: yes && asked && was.slice(4) === said }, { S });
    } catch (e) {
      console.error(e); // Status stays empty, so the next run tries again
      sh.getRange(i + 2, 9).setValue('Tried ' + Utilities.formatDate(new Date(), tz, 'M/d h:mm a'));
      continue;
    }
    if (res.status === status) continue;
    if (!put(safe_(res.status), (res.ask ? 'ask|' : '') + safe_(said))) console.warn(`Row ${i + 2} moved or changed while it was being done: ${res.status}`);
  }
}

/* ---------- 2. Email ---------- */
async function doEmail_(coaches) {
  const addr = prop_('PRACTICE_ADDRESS').trim().toLowerCase();
  if (!addr) return;
  const done = GmailApp.getUserLabelByName(LABEL_DONE) || GmailApp.createLabel(LABEL_DONE);
  const review = GmailApp.getUserLabelByName(LABEL_REVIEW) || GmailApp.createLabel(LABEL_REVIEW);
  // When coaches write to the league's main address rather than an alias
  // of it, only mail about practice is read, so other league mail is left alone.
  const own = String(Session.getEffectiveUser().getEmail() || '').toLowerCase() === addr;
  const threads = GmailApp.search(`to:${addr} is:unread newer_than:7d${own ? ' subject:practice' : ''} -label:"${LABEL_DONE}" -label:"${LABEL_REVIEW}"`, 0, 30);
  if (!threads.length) return;
  const S = await window.ScheduleIntake.loadAll();
  for (const thread of threads) {
    for (const msg of thread.getMessages().filter(m => m.isUnread())) {
      const from = (String(msg.getFrom()).match(/<([^>]+)>/) || [0, msg.getFrom()])[1].trim().toLowerCase();
      if (from === addr || /mailer-daemon|no-?reply/i.test(from) || msg.getHeader('Auto-Submitted') && !/^no$/i.test(msg.getHeader('Auto-Submitted'))) { msg.markRead(); continue; }
      const mine = coaches.filter(c => c.email === from);
      const text = String(msg.getPlainBody() || '');
      if (!mine.length) { thread.addLabel(review); continue; } // the coordinator reads it
      // A coach of two teams says which team.
      let pick = mine;
      if (mine.length > 1) {
        const said = (msg.getSubject() + ' ' + text).toLowerCase();
        pick = mine.filter(c => said.includes(c.team.toLowerCase()));
      }
      if (pick.length !== 1) {
        msg.reply(`Hi${mine[0].name ? ' ' + mine[0].name.split(' ')[0] : ''},\n\nWhich team is this for: ${mine.map(c => c.team).join(' or ')}? Reply with the team name and the times, and I'll book them.\n\n${SIGNATURE}`);
        msg.markRead(); thread.addLabel(done); continue;
      }
      const coach = pick[0], hit = teamIdFor_(S, coach.team);
      if (!hit) { thread.addLabel(review); continue; }
      const first = coach.name ? coach.name.split(' ')[0] : '';
      try {
        // "Note: ..." goes to every coach on the field, like Send a note on the page.
        // "Coordinator: ..." (or "Note to the coordinator: ...") goes to the coordinator.
        const toCoord = text.match(/^\s*(?:note\s+(?:to|for)\s+(?:the\s+)?(?:softball\s+|league\s+)?coordinator|(?:softball\s+|league\s+)?coordinator)\s*:\s*([\s\S]*?)(?:\n\s*\n|$)/i);
        const note = text.match(/^\s*note\s*:\s*([\s\S]*?)(?:\n\s*\n|$)/i);
        if (toCoord && toCoord[1].trim()) {
          const ok = await window.FieldSchedule.api.sendNote(hit.field, hit.team, window.FieldSchedule.api.LEAGUE_INBOX, toCoord[1].trim().slice(0, 200), { name: coach.name });
          msg.reply(`Hi${first ? ' ' + first : ''},\n\n${ok ? 'Sent your note to the coordinator.' : 'That note didn’t go through. Try again in a few minutes.'}\n\n${SIGNATURE}`);
        } else if (note && note[1].trim()) {
          const ok = await window.FieldSchedule.api.sendNote(hit.field, hit.team, '*', note[1].trim().slice(0, 200), { name: coach.name });
          msg.reply(`Hi${first ? ' ' + first : ''},\n\n${ok ? 'Sent your note to every coach on the field.' : 'That note didn’t go through. Try again in a few minutes.'}\n\n${SIGNATURE}`);
        } else {
          const res = await window.ScheduleIntake.handleEmail(hit.team, text, { coach: first, link: prop_('SCHEDULE_LINK'), label: `${coach.name || coach.team} by email`, signature: SIGNATURE });
          if (!res.field) { thread.addLabel(review); continue; }
          msg.reply(res.text);
        }
        msg.markRead(); thread.addLabel(done);
      } catch (e) {
        console.error(e); // left unread, so the next run tries again
      }
    }
  }
}

/* ---------- Notes from other coaches, by email ---------- */
async function doMessages_(coaches) {
  const want = coaches.filter(c => c.messages);
  if (!want.length) return;
  const S = await window.ScheduleIntake.loadAll();
  const link = prop_('SCHEDULE_LINK');
  for (const c of want) {
    // A row whose Team says "Coordinator" gets the notes coaches send the coordinator.
    const coord = /coordinator/i.test(c.team);
    const hit = coord ? null : teamIdFor_(S, c.team);
    if (!coord && !hit) continue;
    const boxId = coord ? window.FieldSchedule.api.LEAGUE_INBOX : hit.team;
    const box = (await window.dbGet(`fieldSched/inbox/${boxId}`)) || {};
    const fresh = Object.keys(box).filter(id => box[id] && !box[id].read && !box[id].emailed && box[id].kind !== 'sent').sort((a, b) => (box[a].at || 0) - (box[b].at || 0));
    if (!fresh.length) continue;
    const body = (coord
      ? [`Hi${c.name ? ' ' + c.name.split(' ')[0] : ''},`, '', 'New notes from coaches for the coordinator:', ''].concat(fresh.map(id => `- ${box[id].text}`), ['', 'To answer, use Send a note in the LYBS Team app.'])
      : [`Hi${c.name ? ' ' + c.name.split(' ')[0] : ''},`, '', `New on the ${S.fields[hit.field].name} schedule for ${c.team}:`, '']
        .concat(fresh.map(id => `- ${box[id].text}`), ['', 'To send every coach on the field a note, email us and start with "Note:". To send the coordinator one, start with "Coordinator:".',
          'To answer a request to swap times, use the LYBS Team app or ask the field coordinator.']))
      .concat(link ? [`The schedule: ${link}`] : [], ['', SIGNATURE]).join('\n');
    GmailApp.sendEmail(c.email, coord ? `Field schedule: ${fresh.length} new for the coordinator` : `Field schedule: ${fresh.length} new for ${c.team}`, body, prop_('PRACTICE_ADDRESS') ? { replyTo: prop_('PRACTICE_ADDRESS') } : {});
    const u = {};
    fresh.forEach(id => { u[`fieldSched/inbox/${boxId}/${id}/emailed`] = true; });
    await window.dbUpdate(u);
  }
}

/* ---------- Schedule tab: the whole season ----------
   Nathan, Dec 9: the Sheet is the league's hard copy of the one shared
   schedule, next to the app and the web page. So it holds every booking
   on every field, past and coming, with each swap as it stands. */
async function writeSchedule_() {
  const S = await loadEverything_(), T = window.FieldSchedule._test;
  const rows = [];
  Object.keys(S.st).filter(f => S.fields[f].live).sort((a, b) => (S.fields[a].order || 99) - (S.fields[b].order || 99)).forEach(f => {
    const st = S.st[f], name = id => (st.teams[id] && st.teams[id].name) || id;
    Object.keys(st.slots || {}).forEach(d => {
      Object.keys(st.slots[d] || {}).forEach(t => {
        const x = st.slots[d][t];
        if (!x) return;
        const what = x.kind === 'practice' ? `Practice${x.mins ? ` (${x.mins} min)` : ''}` : x.kind === 'game' ? `Game vs ${name(x.oppTeam) || x.opp || 'TBD'}` : (x.label || x.kind || '');
        const off = x.st ? x.st : T.closedWhy(st.settings, d) ? 'field closed, needs a new time' : '';
        rows.push([d, t, S.fields[f].name, name(x.team), what + (off ? ` (${off})` : '')]);
      });
    });
  });
  rows.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  const out = rows.map(r => {
    const [y, m, dd] = r[0].split('-').map(Number), dt = new Date(y, m - 1, dd, 12);
    return [`${m}/${dd}/${y}`, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()], T.fmtTime(r[1]), r[2], r[3], r[4]];
  });
  const sh = sheet_(TAB_SCHEDULE, SCHEDULE_HEADERS), w = SCHEDULE_HEADERS.length, have = sh.getLastRow() - 1;
  // Nothing changed: leave it, so the Sheet's own history shows real changes.
  const sum = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(out), Utilities.Charset.UTF_8));
  if (have === out.length && prop_('SCHEDULE_SUM') === sum) return;
  if (sh.getMaxRows() < out.length + 1) sh.insertRowsAfter(sh.getMaxRows(), out.length + 1 - sh.getMaxRows());
  if (out.length) sh.getRange(2, 1, out.length, w).setValues(out.map(r => r.map(safe_)));
  if (have > out.length) sh.getRange(out.length + 2, 1, have - out.length, w).clearContent();
  PropertiesService.getScriptProperties().setProperty('SCHEDULE_SUM', sum);
}
