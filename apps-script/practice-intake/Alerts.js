/* ============================================================
   Phone alerts for the Team Schedule (schedule.html).

   Every minute (the "alerts" trigger setUp makes) this checks whether
   anything changed since the last look and buzzes the phones that turned
   alerts on (schedPush/{teamId}/{key} = {t, who, at}, saved by the page,
   js/schedule-alerts.js):

     coaches   another coach's swap request or note (fieldSched/inbox),
               someone asking to join (joinRequests), and everything
               families get
     families  the team's schedule changes (fieldSched/log) and the
               coach's updates (teamFeed/{teamId}/posts)
     board     phones saved under schedPush/_league: every coach booking,
               change request, swap and note to the board (fieldSched/inbox/_league)
     field     a coach phone that says what it wants (f, saved by the page
               since Dec 22) also hears about other teams on the same
               field (fieldSched/log/{fieldId}, by its k): a practice
               offered for a swap (offer), a time that opens up (open), an
               open time booked (book), a swap that went through (swap),
               any other change (change). f.me false turns off the coach's
               own requests and notes. Nathan, Dec 22: "If you coach at
               Marshall park at the softball field, you should have the
               options to get updates if a coach makes a practice date
               available for switch, asks you to switch a date, someone
               books an open date, etc."

   Several changes for one team in one look make one alert ("10U Blue:
   3 updates"), so booking a whole season doesn't buzz a phone nine times.
   The words say the team and what changed, never anything about a player.

   Sends through Firebase Cloud Messaging's HTTP v1 API as info@ (the
   account must be a member of the Firebase project), which works on the
   free Firebase plan. A phone that's gone (uninstalled, alerts turned
   off) is dropped from the list.

   Staying free: a quiet minute is one tiny read, alertPulse, the time of
   the last save that could buzz a phone (the app notes it, js/backend.js).
   Only when that moved, or ten minutes after the last full look, does it
   read the rest: at once, and only the log lines and notes written since
   (the ".indexOn": "at" lines in database.rules.json). Without that, 40
   teams would pass Google's 100,000 calls a day, and a season's log
   Firebase's 10 GB a month.

   Script properties: FIREBASE_DB_URL and SCHEDULE_LINK (same as the
   rest of this script). FIREBASE_PROJECT_ID is optional; it's read from
   the database address. ALERTS_SINCE
   and ALERTS_LOOKED are this script's own bookmarks.
   ============================================================ */

const FULL_LOOK_MS = 10 * 60 * 1000; // look at everything this often even if nothing was noted (an old copy of the app doesn't)
const ALERT_LAG_MS = 60 * 1000; // leave the last minute for the next look, so nothing in flight is missed

function alerts() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return Promise.resolve();
  return sendAlerts_().finally(() => lock.releaseLock());
}

function projectId_() {
  const own = prop_('FIREBASE_PROJECT_ID');
  if (own) return own;
  const m = prop_('FIREBASE_DB_URL').match(/^https:\/\/([a-z0-9-]+?)(-default-rtdb)?\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)/);
  return m ? m[1] : '';
}

async function sendAlerts_() {
  const props = PropertiesService.getScriptProperties();
  const until = Date.now() - ALERT_LAG_MS;
  const since = Number(props.getProperty('ALERTS_SINCE') || 0);
  // First run: start from now, no backlog.
  if (!since) { props.setProperty('ALERTS_SINCE', String(until)); return { sent: 0 }; }
  if (until <= since) return { sent: 0 };

  const looked = Date.now();
  if (looked - Number(props.getProperty('ALERTS_LOOKED') || 0) < FULL_LOOK_MS) {
    let pulse = looked;
    try { pulse = await window.dbGet('alertPulse'); } catch (e) {} // can't tell, so look
    if (!(typeof pulse === 'number' && pulse > since)) return { sent: 0 };
  }
  // Marked done: until when, and when it last looked at everything.
  const mark = () => { props.setProperty('ALERTS_SINCE', String(until)); props.setProperty('ALERTS_LOOKED', String(looked)); };

  const [push, access, board, people, allFields] = await readAll_(['schedPush', 'access', 'boardMembers', 'people', 'fieldSched/fields']);
  const subs = push || {};
  await dropGone_(subs, access || {}, board || {}, people || {});
  await sendTests_(subs);
  const teamIds = Object.keys(subs).filter(t => subs[t] && Object.keys(subs[t]).length);
  if (!teamIds.length) { mark(); return { sent: 0 }; }

  const fields = allFields || {}, fieldIds = Object.keys(fields);
  const names = {}, logs = [], onField = {}, fieldNames = {};
  const byField = await readAll_([].concat(...fieldIds.map(f => [`fieldSched/teams/${f}`, { p: `fieldSched/log/${f}`, since }])));
  fieldIds.forEach((f, i) => {
    const teams = byField[2 * i] || {}, log = byField[2 * i + 1] || {};
    window.FieldSchedule._test.withNicks(teams); // the coach's team name, if they picked one
    Object.keys(teams).forEach(id => { names[id] = (teams[id] && teams[id].name) || names[id] || id; });
    Object.keys(log).forEach(id => { if (log[id]) logs.push(Object.assign({ field: f }, log[id])); });
    Object.keys(teams).forEach(id => { (onField[id] = onField[id] || []).push(f); });
    fieldNames[f] = (fields[f] && fields[f].name) || f;
  });
  names._league = 'LYBS board'; // the board's phones: coach bookings, change requests, swaps and notes
  const data = { names, logs, inbox: {}, posts: {}, joins: {}, onField, fieldNames };
  const byTeam = await readAll_([].concat(...teamIds.map(t => [{ p: `fieldSched/inbox/${t}`, since }, `teamFeed/${t}/posts`, `joinRequests/${t}`])));
  teamIds.forEach((t, i) => { data.inbox[t] = byTeam[3 * i] || {}; data.posts[t] = byTeam[3 * i + 1] || {}; data.joins[t] = byTeam[3 * i + 2] || {}; });
  const batches = alertBatches_(data, teamIds, since, until);

  const link = prop_('SCHEDULE_LINK');
  // Marked done before anything goes out: if this run dies partway, a phone
  // misses one buzz (it's all in the app) instead of getting the same ones
  // again every minute.
  mark();
  // One phone can be on several lists (a coach of two teams, a board member
  // who coaches). told: what each phone has heard this time, by the moment
  // it happened and the words, so the same swap doesn't buzz as a message and again as
  // field news. own: the teams that phone is on.
  const told = {}, own = {};
  teamIds.forEach(t => Object.keys(subs[t]).forEach(key => { const k = (subs[t][key] || {}).t; if (k) (own[k] = own[k] || {})[t] = true; }));
  const order = { coach: 0, family: 1, field: 2 };
  let sent = 0, tried = 0;
  for (const b of batches.slice().sort((x, y) => order[x.who] - order[y.who])) {
    const list = subs[b.team] || {};
    for (const key of Object.keys(list)) {
      const rec = list[key], heard = rec && rec.t ? (told[rec.t] = told[rec.t] || {}) : null;
      const msg = heard ? alertFor_(b, rec, heard, own[rec.t]) : null;
      if (!msg) continue;
      let r = 'failed'; tried++;
      try { r = fcmSend_(rec.t, { title: msg.title, body: msg.body, tag: msg.tag, link }); } catch (e) { console.warn('Alert not sent: ' + e); }
      if (r === 'gone') await window.dbPut(`schedPush/${b.team}/${key}`, null).catch(() => {});
      else if (r === 'ok') { sent++; (msg.said || []).forEach(x => { heard[x.at] = (heard[x.at] || '') + '\n' + x.text; }); }
    }
  }
  // Shows in the script's run log, so a quiet phone can be traced: did a run
  // find anything, and did Google take it? Counts only, never who or what.
  if (tried) console.log(`Alerts: ${tried} to send, Google took ${sent}.`);
  return { sent };
}

// Several reads at once, answers in the order asked. An entry is a path, or
// {p, since} for only the records with a later `at`. Anything that doesn't
// come back that way (the rules file with the index isn't live yet, a slip on
// the network) is read whole and on its own, as before.
async function readAll_(list) {
  const base = prop_('FIREBASE_DB_URL').replace(/\/$/, ''), key = encodeURIComponent(ScriptApp.getOAuthToken());
  const asks = list.map(x => (typeof x === 'string' ? { p: x } : x));
  let got = [];
  try {
    got = UrlFetchApp.fetchAll(asks.map(a => ({ url: `${base}/${a.p}.json?access_token=${key}${a.since ? `&orderBy=${encodeURIComponent('"at"')}&startAt=${a.since}` : ''}`, muteHttpExceptions: true })));
  } catch (e) { got = []; }
  const out = [];
  for (let i = 0; i < asks.length; i++) {
    const r = got[i];
    out.push(r && r.getResponseCode() === 200 ? JSON.parse(r.getContentText() || 'null') : await window.dbGet(asks[i].p));
  }
  return out;
}

// Takes phones off the list when the person lost their access: a coach
// taken off a team, or someone who left the board. Their phone only does
// that itself the next time they open the app. A phone signed in with a
// team's coach code has no person on file (people/) and stays.
async function dropGone_(subs, access, board, people) {
  for (const t of Object.keys(subs)) for (const key of Object.keys(subs[t] || {})) {
    const uid = key.slice(0, key.lastIndexOf('_'));
    if (!uid || !people[uid] || board[uid] === true || (t !== '_league' && (access[t] || {})[uid])) continue;
    delete subs[t][key];
    await window.dbPut(`schedPush/${t}/${key}`, null).catch(() => {});
  }
}

// "Send a test alert" on the Phone alerts card: {test: when} on that phone's
// record. One alert to that phone alone, by the same road as every other one.
// Taken off before it's sent, so a run that dies never repeats it.
const TEST_OLD_MS = 30 * 60000;
async function sendTests_(subs) {
  let tried = 0, sent = 0;
  for (const t of Object.keys(subs)) for (const key of Object.keys(subs[t] || {})) {
    const rec = subs[t][key];
    if (!rec || !rec.t || typeof rec.test !== 'number') continue;
    const fresh = Date.now() - rec.test < TEST_OLD_MS;
    delete rec.test;
    try { await window.dbPut(`schedPush/${t}/${key}/test`, null); } catch (e) { continue; }
    if (!fresh) continue;
    tried++;
    let r = 'failed';
    try { r = fcmSend_(rec.t, { title: 'Test alert', body: 'This one came the whole way. Alerts reach this phone.', tag: 'lybs-test', test: '1', link: prop_('SCHEDULE_LINK') }); } catch (e) { console.warn('Test not sent: ' + e); }
    if (r === 'ok') sent++;
    else if (r === 'gone') { delete subs[t][key]; await window.dbPut(`schedPush/${t}/${key}`, null).catch(() => {}); }
  }
  if (tried) console.log(`Test alerts: ${tried} asked for, Google took ${sent}.`);
}

// Which kind of field change a log entry is. Entries written before Dec 22
// have no k, so read it from the words.
function logKind_(l) {
  const k = l && l.k;
  if (/^(book|open|offer|swap|change)$/.test(k || '')) return k;
  const t = String((l && l.text) || '');
  if (/gave up .*open/i.test(t)) return 'open';
  if (/offered .* for a swap/i.test(t)) return 'offer';
  if (/ swapped | gave .* to /i.test(t)) return 'swap';
  if (/ booked | brought in /i.test(t)) return 'book';
  return 'change';
}

// One batch for one phone, or null when this phone didn't ask for it.
//   family  every phone on the team, except a coach phone that picked
//           what it wants (it hears its own team's news as 'coach')
//   coach   coach phones; f.me false turns it off
//   field   coach phones that picked kinds; only those kinds
function alertFor_(b, rec, heard, own) {
  const f = rec.f && typeof rec.f === 'object' ? rec.f : null;
  if (b.who === 'family') return f && rec.who === 'coach' ? null : b;
  if (rec.who !== 'coach') return null;
  if (b.who === 'coach') return f && f.me === false ? null : b;
  if (b.who !== 'field' || !f) return null;
  const items = b.items.filter(x => f[x.k] === true && !String((heard || {})[x.at] || '').includes(x.text.replace(/\.$/, '')) && !(own || {})[x.team]);
  if (!items.length) return null;
  const first = items[0].text.slice(0, 180);
  return { title: items.length === 1 ? b.fieldName : `${b.fieldName}: ${items.length} updates`, body: items.length === 1 ? first : `${first} (and ${items.length - 1} more)`, tag: b.tag, said: items };
}

// What to say, per team and audience. who 'family' goes to every phone
// on the team (coaches too); who 'coach' only to coaches' phones.
function alertBatches_(data, teamIds, since, until) {
  const inWin = at => typeof at === 'number' && at > since && at <= until;
  const name = t => data.names[t] || t;
  const relWord = r => ({ coach: 'a coach', player: 'a player', parent: 'a parent', family: 'family' })[r] || 'family';
  const out = [];
  teamIds.forEach(t => {
    const fam = [], coach = [], famSaid = [], coachSaid = [];
    (data.logs || []).filter(l => l && l.team === t && inWin(l.at)).sort((a, b) => a.at - b.at).forEach(l => { fam.push(String(l.text || '')); famSaid.push({ at: l.at, text: String(l.text || '') }); });
    Object.values(data.posts[t] || {}).filter(p => p && p.text && inWin(p.ok || p.at)).sort((a, b) => (a.ok || a.at) - (b.ok || b.at)).forEach(p => fam.push(`${p.by || 'Coach'}: ${p.text}`));
    Object.values(data.inbox[t] || {}).filter(n => n && n.kind !== 'sent' && inWin(n.at)).sort((a, b) => a.at - b.at).forEach(n => { coach.push(String(n.text || '')); coachSaid.push({ at: n.at, text: String(n.text || '') }); });
    Object.values(data.joins[t] || {}).filter(r => r && r.st === 'pending' && inWin(r.at)).sort((a, b) => a.at - b.at).forEach(r => coach.push(`${r.name || 'Someone'} asked to join as ${relWord(r.rel)}. Open My team to let them in.`));
    const one = (who, items, tag, said) => {
      if (!items.length) return;
      const title = items.length === 1 ? name(t) : `${name(t)}: ${items.length} updates`;
      const first = items[0].slice(0, 180);
      out.push({ team: t, who, title, body: items.length === 1 ? first : `${first} (and ${items.length - 1} more)`, tag: `${t}-${tag}`, said });
    };
    one('family', fam, 'team', famSaid);
    one('coach', coach, 'coach', coachSaid);
    // Other teams' changes on each field this team uses, one batch per field.
    ((data.onField || {})[t] || []).forEach(f => {
      const items = (data.logs || []).filter(l => l && l.field === f && l.team && l.team !== t && inWin(l.at)).sort((a, b) => a.at - b.at)
        .map(l => ({ k: logKind_(l), text: String(l.text || ''), at: l.at, team: l.team }));
      if (items.length) out.push({ team: t, who: 'field', field: f, fieldName: String((data.fieldNames || {})[f] || f).slice(0, 60), items, tag: `${t}-field-${f}` });
    });
  });
  return out;
}

// One alert to one phone. 'ok', 'gone' (drop this phone) or 'failed'.
// High urgency, because Android can hold a normal one back while the phone
// is asleep, and each of these is something a coach should see now. 'ok'
// means Google took it, not that the phone showed it.
function fcmSend_(token, msg) {
  const url = `https://fcm.googleapis.com/v1/projects/${projectId_()}/messages:send`;
  const body = { message: { token, data: Object.assign({ title: msg.title, body: msg.body, tag: msg.tag, link: msg.link || '' }, msg.test ? { test: msg.test } : {}), webpush: { headers: { TTL: '86400', Urgency: 'high' } } } };
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify(body), muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code >= 200 && code < 300) return 'ok';
  const text = r.getContentText() || '';
  if (code === 404 || /UNREGISTERED|registration-token-not-registered/.test(text) || (code === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text))) return 'gone';
  console.warn('Alert not sent: ' + code + ' ' + text.slice(0, 200));
  return 'failed';
}
