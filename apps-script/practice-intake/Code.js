/* ============================================================
   LYBS practice requests by spreadsheet and email.

   Not every coach will use the Practice Schedule page. This script lets
   a coach book practice times two other ways, and both land in the same
   schedule (fieldSched/ in the league database) through the same checks
   as the page (Shared.js is the page's own booking code):

   1. The spreadsheet. A coach adds a row to the "Request a practice" tab:
      Your team | Day or date | Start time | Minutes | Note. Within ten
      minutes the Status column says what was booked and what wasn't.
   2. Email. A coach emails the league's practice address, for example
      "Tuesdays at 5:30 for 90 minutes, can't do Fridays, cancel 4/10".
      The script books what fits and replies with what it did.

   3. The open times grid (Grid.js): a tab for each field that looks like
      the calendar, a row per day and a column per start time. A coach
      picks their team in a green Open cell and it's booked within
      seconds; the app's changes show there within a minute.

   It also keeps a "Schedule" tab with the whole season, for people
   who'd rather look at a spreadsheet, and can email a coach the notes
   other coaches send their team ("Email me messages" on the Coaches tab).

   Alerts.js sends phone alerts for the Team Schedule page every five
   minutes: schedule changes and coach updates to families, plus swap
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
     FIREBASE_PROJECT_ID  optional, for phone alerts; read from the
                       database address when it's missing
   ============================================================ */

const TAB_REQUESTS = 'Request a practice';
const TAB_COACHES = 'Coaches';
const TAB_SCHEDULE = 'Schedule';
const REQUEST_HEADERS = ['Your team', 'Day or date', 'Start time', 'Minutes', 'Note', 'Status (filled in for you)', 'Done at'];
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
  sheet_(TAB_REQUESTS, REQUEST_HEADERS);
  sheet_(TAB_COACHES, COACH_HEADERS);
  sheet_(TAB_SCHEDULE, SCHEDULE_HEADERS);
  GmailApp.getUserLabelByName(LABEL_DONE) || GmailApp.createLabel(LABEL_DONE);
  GmailApp.getUserLabelByName(LABEL_REVIEW) || GmailApp.createLabel(LABEL_REVIEW);
  stopIt();
  ScriptApp.newTrigger('run').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('alerts').timeBased().everyMinutes(5).create(); // phone alerts, Alerts.js
  // The open-times grid (Grid.js): a coach's claim books within seconds,
  // and the app's changes reach the Sheet within a minute.
  ScriptApp.newTrigger('onGridEdit').forSpreadsheet(prop_('SHEET_ID')).onEdit().create();
  ScriptApp.newTrigger('gridTick').timeBased().everyMinutes(1).create();
}
function stopIt() {
  ScriptApp.getProjectTriggers().filter(t => ['run', 'alerts', 'onGridEdit', 'gridTick'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
}

/* ---------- Every ten minutes ---------- */
async function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const coaches = readCoaches_();
    await doSheet_();
    await doEmail_(coaches);
    await doMessages_(coaches);
    await writeSchedule_();
  } finally {
    lock.releaseLock();
  }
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

/* ---------- 1. The spreadsheet ---------- */
async function doSheet_() {
  const sh = sheet_(TAB_REQUESTS, REQUEST_HEADERS);
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  // Display values: "4/10/2027" and "5:30 PM" as the coach sees them.
  const rows = sh.getRange(2, 1, n, 7).getDisplayValues();
  const tz = Session.getScriptTimeZone();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0].trim() || !r[1].trim() || r[5].trim()) continue;
    let status;
    try {
      status = (await window.ScheduleIntake.handleSheetRow({ team: r[0], when: r[1], start: r[2], minutes: r[3], note: r[4], line: i + 2 })).status;
    } catch (e) {
      console.error(e); // Status stays empty, so the next run tries again
      sh.getRange(i + 2, 7).setValue('Tried ' + Utilities.formatDate(new Date(), tz, 'M/d h:mm a'));
      continue;
    }
    sh.getRange(i + 2, 6, 1, 2).setValues([[status, Utilities.formatDate(new Date(), tz, 'M/d h:mm a')]]);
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
      ? [`Hi${c.name ? ' ' + c.name.split(' ')[0] : ''},`, '', 'New notes from coaches for the coordinator:', ''].concat(fresh.map(id => `- ${box[id].text}`), ['', 'To answer, use Send a note on the Practice Schedule page.'])
      : [`Hi${c.name ? ' ' + c.name.split(' ')[0] : ''},`, '', `New on the ${S.fields[hit.field].name} schedule for ${c.team}:`, '']
        .concat(fresh.map(id => `- ${box[id].text}`), ['', 'To send every coach on the field a note, email us and start with "Note:". To send the coordinator one, start with "Coordinator:".',
          'To answer a request to swap times, use the Practice Schedule page or ask the field coordinator.']))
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
  const S = await window.ScheduleIntake.loadAll(), T = window.FieldSchedule._test;
  const rows = [];
  Object.keys(S.st).sort((a, b) => (S.fields[a].order || 99) - (S.fields[b].order || 99)).forEach(f => {
    const st = S.st[f], name = id => (st.teams[id] && st.teams[id].name) || id;
    Object.keys(st.slots || {}).forEach(d => {
      Object.keys(st.slots[d] || {}).forEach(t => {
        const x = st.slots[d][t];
        if (!x) return;
        const what = x.kind === 'practice' ? `Practice${x.mins ? ` (${x.mins} min)` : ''}` : x.kind === 'game' ? `Game vs ${name(x.oppTeam) || x.opp || 'TBD'}` : (x.label || x.kind || '');
        rows.push([d, t, S.fields[f].name, name(x.team), what]);
      });
    });
  });
  rows.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  const out = rows.map(r => {
    const [y, m, dd] = r[0].split('-').map(Number), dt = new Date(y, m - 1, dd, 12);
    return [`${m}/${dd}/${y}`, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()], T.fmtTime(r[1]), r[2], r[3], r[4]];
  });
  const sh = sheet_(TAB_SCHEDULE, SCHEDULE_HEADERS);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SCHEDULE_HEADERS.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, SCHEDULE_HEADERS.length).setValues(out);
}
