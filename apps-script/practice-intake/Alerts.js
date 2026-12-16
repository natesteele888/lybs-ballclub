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
  const names = {}, logs = [];
  for (const f of Object.keys(fields)) {
    const teams = (await window.dbGet(`fieldSched/teams/${f}`)) || {};
    window.FieldSchedule._test.withNicks(teams); // the coach's team name, if they picked one
    Object.keys(teams).forEach(id => { names[id] = (teams[id] && teams[id].name) || names[id] || id; });
    const log = (await window.dbGet(`fieldSched/log/${f}`)) || {};
    Object.keys(log).forEach(id => logs.push(log[id]));
  }
  names._league = 'LYBS board'; // the board's phones: coach bookings, change requests, swaps and notes
  const data = { names, logs, inbox: {}, posts: {}, joins: {} };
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
      if (!rec || !rec.t || (b.who === 'coach' && rec.who !== 'coach')) continue;
      const r = fcmSend_(rec.t, { title: b.title, body: b.body, tag: b.tag, link });
      if (r === 'gone') await window.dbPut(`schedPush/${b.team}/${key}`, null).catch(() => {});
      else if (r === 'ok') sent++;
    }
  }
  props.setProperty('ALERTS_SINCE', String(until));
  return { sent };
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
