/* ============================================================
   Phone alerts for the Team Schedule (schedule.html).

   Every five minutes (the "alerts" trigger setUp makes) this looks at
   what changed since the last look and buzzes the phones that turned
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

   Script properties: FIREBASE_DB_URL and SCHEDULE_LINK (same as the
   rest of this script). FIREBASE_PROJECT_ID is optional; it's read from
   the database address. ALERTS_SINCE is this script's own bookmark.
   ============================================================ */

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

  const subs = (await window.dbGet('schedPush')) || {};
  const teamIds = Object.keys(subs).filter(t => subs[t] && Object.keys(subs[t]).length);
  if (!teamIds.length) { props.setProperty('ALERTS_SINCE', String(until)); return { sent: 0 }; }

  const fields = (await window.dbGet('fieldSched/fields')) || {};
  const names = {}, logs = [], onField = {}, fieldNames = {};
  for (const f of Object.keys(fields)) {
    const teams = (await window.dbGet(`fieldSched/teams/${f}`)) || {};
    window.FieldSchedule._test.withNicks(teams); // the coach's team name, if they picked one
    Object.keys(teams).forEach(id => { names[id] = (teams[id] && teams[id].name) || names[id] || id; });
    const log = (await window.dbGet(`fieldSched/log/${f}`)) || {};
    Object.keys(log).forEach(id => { if (log[id]) logs.push(Object.assign({ field: f }, log[id])); });
    Object.keys(teams).forEach(id => { (onField[id] = onField[id] || []).push(f); });
    fieldNames[f] = (fields[f] && fields[f].name) || f;
  }
  names._league = 'LYBS board'; // the board's phones: coach bookings, change requests, swaps and notes
  const data = { names, logs, inbox: {}, posts: {}, joins: {}, onField, fieldNames };
  for (const t of teamIds) {
    data.inbox[t] = (await window.dbGet(`fieldSched/inbox/${t}`)) || {};
    data.posts[t] = (await window.dbGet(`teamFeed/${t}/posts`)) || {};
    data.joins[t] = (await window.dbGet(`joinRequests/${t}`)) || {};
  }
  const batches = alertBatches_(data, teamIds, since, until);

  const link = prop_('SCHEDULE_LINK');
  let sent = 0;
  for (const b of batches) {
    const list = subs[b.team] || {};
    for (const key of Object.keys(list)) {
      const rec = list[key];
      const msg = rec && rec.t ? alertFor_(b, rec) : null;
      if (!msg) continue;
      const r = fcmSend_(rec.t, { title: msg.title, body: msg.body, tag: msg.tag, link });
      if (r === 'gone') await window.dbPut(`schedPush/${b.team}/${key}`, null).catch(() => {});
      else if (r === 'ok') sent++;
    }
  }
  props.setProperty('ALERTS_SINCE', String(until));
  return { sent };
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
function alertFor_(b, rec) {
  const f = rec.f && typeof rec.f === 'object' ? rec.f : null;
  if (b.who === 'family') return f && rec.who === 'coach' ? null : b;
  if (rec.who !== 'coach') return null;
  if (b.who === 'coach') return f && f.me === false ? null : b;
  if (b.who !== 'field' || !f) return null;
  const items = b.items.filter(x => f[x.k] === true);
  if (!items.length) return null;
  const first = items[0].text.slice(0, 180);
  return { title: items.length === 1 ? b.fieldName : `${b.fieldName}: ${items.length} updates`, body: items.length === 1 ? first : `${first} (and ${items.length - 1} more)`, tag: b.tag };
}

// What to say, per team and audience. who 'family' goes to every phone
// on the team (coaches too); who 'coach' only to coaches' phones.
function alertBatches_(data, teamIds, since, until) {
  const inWin = at => typeof at === 'number' && at > since && at <= until;
  const name = t => data.names[t] || t;
  const relWord = r => ({ coach: 'a coach', player: 'a player', parent: 'a parent', family: 'family' })[r] || 'family';
  const out = [];
  teamIds.forEach(t => {
    const fam = [], coach = [];
    (data.logs || []).filter(l => l && l.team === t && inWin(l.at)).sort((a, b) => a.at - b.at).forEach(l => fam.push(String(l.text || '')));
    Object.values(data.posts[t] || {}).filter(p => p && p.text && inWin(p.ok || p.at)).sort((a, b) => (a.ok || a.at) - (b.ok || b.at)).forEach(p => fam.push(`${p.by || 'Coach'}: ${p.text}`));
    Object.values(data.inbox[t] || {}).filter(n => n && n.kind !== 'sent' && inWin(n.at)).sort((a, b) => a.at - b.at).forEach(n => coach.push(String(n.text || '')));
    Object.values(data.joins[t] || {}).filter(r => r && r.st === 'pending' && inWin(r.at)).sort((a, b) => a.at - b.at).forEach(r => coach.push(`${r.name || 'Someone'} asked to join as ${relWord(r.rel)}. Open My team to let them in.`));
    const one = (who, items, tag) => {
      if (!items.length) return;
      const title = items.length === 1 ? name(t) : `${name(t)}: ${items.length} updates`;
      const first = items[0].slice(0, 180);
      out.push({ team: t, who, title, body: items.length === 1 ? first : `${first} (and ${items.length - 1} more)`, tag: `${t}-${tag}` });
    };
    one('family', fam, 'team');
    one('coach', coach, 'coach');
    // Other teams' changes on each field this team uses, one batch per field.
    ((data.onField || {})[t] || []).forEach(f => {
      const items = (data.logs || []).filter(l => l && l.field === f && l.team && l.team !== t && inWin(l.at)).sort((a, b) => a.at - b.at)
        .map(l => ({ k: logKind_(l), text: String(l.text || '') }));
      if (items.length) out.push({ team: t, who: 'field', field: f, fieldName: String((data.fieldNames || {})[f] || f).slice(0, 60), items, tag: `${t}-field-${f}` });
    });
  });
  return out;
}

// One alert to one phone. 'ok', 'gone' (drop this phone) or 'failed'.
function fcmSend_(token, msg) {
  const url = `https://fcm.googleapis.com/v1/projects/${projectId_()}/messages:send`;
  const body = { message: { token, data: { title: msg.title, body: msg.body, tag: msg.tag, link: msg.link || '' }, webpush: { headers: { TTL: '86400', Urgency: 'normal' } } } };
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify(body), muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code >= 200 && code < 300) return 'ok';
  const text = r.getContentText() || '';
  if (code === 404 || /UNREGISTERED|registration-token-not-registered/.test(text) || (code === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text))) return 'gone';
  console.warn('Alert not sent: ' + code + ' ' + text.slice(0, 200));
  return 'failed';
}
