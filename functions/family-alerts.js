/* Family-side phone alerts: the words for each one, kept apart from the
   Firebase triggers in index.js so tests/family.test.js can check them
   with no Firebase at all.

   Every alert says the team, the event and the time, never anything about
   a player. url picks which tab a tap opens (sw.js only allows its own
   list). urgent makes the phone buzz twice and show it again even if an
   older alert with the same tag is still up. */
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GAME_DAYS = 14;   // a game change this far out is worth a buzz
const FIELD_DAYS = 7;   // a dropped Field Time block this far out

const cut = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

function dayText(date) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return `${DAY[dt.getUTCDay()]} ${MON[m - 1]} ${d}`;
}
// "17:30", "1730", "5:30 PM" -> "5:30 PM"; anything else as typed.
function timeText(t) {
  const s = String(t || '').trim();
  const m = s.match(/^(\d{1,2}):?(\d{2})$/);
  if (!m) return s;
  const h = Number(m[1]);
  if (h > 23) return s;
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
function whenText(date, time) {
  const d = dayText(date), t = timeText(time);
  return [d, t].filter(Boolean).join(', ') || 'a date to be set';
}
function daysBetween(a, b) {
  const p = s => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86400000);
}
function soon(date, today, days) {
  if (!date || !today) return false;
  const n = daysBetween(today, date);
  return n >= 0 && n <= days;
}
function asList(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  return Object.values(v || {}).filter(Boolean);
}
function byId(v) {
  const out = {};
  asList(v).forEach(x => { if (x.id != null) out[x.id] = x; });
  return out;
}

/* A coach's "Tell the team" (teams/{teamId}/alerts/{aid}). */
function teamAlert(rec, teamName, aid) {
  if (!rec || !rec.title) return null;
  return {
    title: cut(`${teamName}: ${rec.title}`, 80),
    body: cut(rec.text || rec.title, 200),
    tag: cut('team-alert-' + (aid || rec.at || ''), 60),
    url: '#upnext',
    urgent: rec.kind === 'cancel' || rec.kind === 'weather',
  };
}
/* The board's league alert (leagueAlerts/{aid}): every team, or only one
   field's teams or one division's (rec.to 'field' | 'div', rec.toId = the
   field id or division name, rec.toName = what families read). */
function leagueAlert(rec, aid) {
  if (!rec || !rec.title) return null;
  const who = rec.to === 'field' || rec.to === 'div' ? cut(rec.toName || rec.toId, 40) : '';
  return {
    title: cut(`LYBS${who ? ' ' + who : ''}: ${rec.title}`, 80),
    body: cut(rec.text || rec.title, 200),
    tag: cut('league-alert-' + (aid || rec.at || ''), 60),
    url: '#upnext',
    urgent: rec.kind === 'cancel' || rec.kind === 'weather',
  };
}
/* Which teams a league alert goes to. fsTeams = fieldSched/teams
   ({fieldId: {teamId: {name, division}}}). null = every team. */
function audienceTeams(rec, fsTeams) {
  if (!rec || (rec.to !== 'field' && rec.to !== 'div')) return null;
  const all = fsTeams || {}, out = new Set();
  const want = String(rec.toId || '').trim().toLowerCase();
  if (!want) return [];
  if (rec.to === 'field') Object.keys(all[rec.toId] || {}).forEach(t => out.add(t));
  else Object.keys(all).forEach(f => Object.keys(all[f] || {}).forEach(t => {
    if (String((all[f][t] || {}).division || '').trim().toLowerCase() === want) out.add(t);
  }));
  return Array.from(out);
}

/* The Schedule tab: a game called off, put off or moved, inside two weeks.
   Games are saved as one whole list, so compare the list before and after. */
function gameChanges(before, after, today, teamName) {
  const was = byId(before), now = byId(after), out = [];
  Object.keys(was).forEach(id => {
    const a = was[id], b = now[id];
    const label = g => `${g.homeAway === 'Away' ? '@' : 'vs'} ${cut(g.opponent, 40) || 'TBD'}`;
    if (!b) {
      if (soon(a.date, today, GAME_DAYS) && !(a.ourScore != null && a.oppScore != null)) {
        out.push({ title: cut(`${teamName}: game cancelled`, 80), body: cut(`${label(a)} on ${whenText(a.date, a.gameTime)} is off the schedule.`, 200), tag: 'game-' + id, url: '#upnext', urgent: true });
      }
      return;
    }
    if (!soon(a.date, today, GAME_DAYS) && !soon(b.date, today, GAME_DAYS)) return;
    if (b.status !== a.status && (b.status === 'cancelled' || b.status === 'postponed')) {
      out.push({ title: cut(`${teamName}: game ${b.status}`, 80), body: cut(`${label(b)} on ${whenText(b.date, b.gameTime)} is ${b.status}.`, 200), tag: 'game-' + id, url: '#upnext', urgent: true });
    } else if (b.status !== 'cancelled' && (a.date !== b.date || (a.gameTime || '') !== (b.gameTime || ''))) {
      out.push({ title: cut(`${teamName}: game moved`, 80), body: cut(`${label(b)} is now ${whenText(b.date, b.gameTime)} (was ${whenText(a.date, a.gameTime)}).`, 200), tag: 'game-' + id, url: '#upnext', urgent: true });
    } else if ((a.location || '') !== (b.location || '') && b.location) {
      out.push({ title: cut(`${teamName}: game field changed`, 80), body: cut(`${label(b)} on ${whenText(b.date, b.gameTime)} is now at ${cut(b.location, 60)}.`, 200), tag: 'game-' + id, url: '#upnext', urgent: false });
    }
  });
  return out.slice(0, 3); // a big re-import shouldn't fire a dozen buzzes
}

/* The Practices tab: a practice removed or moved, inside two weeks. */
function practiceChanges(before, after, today, teamName) {
  const was = byId(before), now = byId(after), out = [];
  Object.keys(was).forEach(id => {
    const a = was[id], b = now[id];
    if (!b) {
      if (soon(a.date, today, GAME_DAYS)) out.push({ title: cut(`${teamName}: practice cancelled`, 80), body: cut(`Practice on ${whenText(a.date, a.time)} is off.`, 200), tag: 'practice-' + id, url: '#upnext', urgent: true });
      return;
    }
    if (!soon(a.date, today, GAME_DAYS) && !soon(b.date, today, GAME_DAYS)) return;
    if (a.date !== b.date || (a.time || '') !== (b.time || '')) {
      out.push({ title: cut(`${teamName}: practice moved`, 80), body: cut(`Practice is now ${whenText(b.date, b.time)} (was ${whenText(a.date, a.time)}).`, 200), tag: 'practice-' + id, url: '#upnext', urgent: true });
    } else if ((a.location || '') !== (b.location || '') && b.location) {
      out.push({ title: cut(`${teamName}: practice spot changed`, 80), body: cut(`Practice on ${whenText(b.date, b.time)} is now at ${cut(b.location, 60)}.`, 200), tag: 'practice-' + id, url: '#upnext', urgent: false });
    }
  });
  return out.slice(0, 3);
}

/* Field Time: a team's own booked block dropped inside a week (the coach
   gave it up, traded it away, or the board cleared it). Families of that
   team hear about it; the other coaches already get "opened up". */
function fieldDropped(key, was, teamName, fieldName, today) {
  if (!was || !was.team) return null;
  const [date, t] = String(key || '').split('/');
  if (!soon(date, today, FIELD_DAYS)) return null;
  const what = was.kind === 'game' ? 'Game' : 'Practice';
  return {
    title: cut(`${teamName}: ${what.toLowerCase()} off`, 80),
    body: cut(`${what} on ${whenText(date, t)} at ${cut(fieldName, 40) || 'the field'} is off the schedule. Check Up Next for the latest.`, 200),
    tag: cut(`field-${key}`, 60), url: '#upnext', urgent: true,
  };
}

/* For the coaches: a family asked to join, and a post waiting for a yes.
   Says who's asking (the coach sees that in the app anyway), never the player. */
function joinRequestAlert(req, teamName) {
  if (!req || req.st !== 'pending') return null;
  return { title: 'A family asked to join', body: cut(`${cut(req.name, 60) || 'A family'} wants in to ${teamName}. Tap to let them in.`, 200), tag: 'join-req', url: '#access', urgent: false };
}
function feedQueuedAlert(q, teamName) {
  if (!q || q.st !== 'pending') return null;
  return { title: q.kind === 'photo' ? 'New photo waiting' : 'New post waiting', body: cut(`${cut(q.by, 60) || 'A family'} posted to the ${teamName} feed. Tap to look before the team sees it.`, 200), tag: 'feed-queue', url: '#feed', urgent: false };
}

/* For everyone on the team with alerts on: a post is up on the team feed
   (a coach's own post, or a family's once the coach okays it). Like the
   coach alert, it says who posted and what kind, never the words or the
   photo, so nothing about a player lands on a lock screen. The one who
   posted is skipped (functions/index.js, onFeedPosted). */
function feedPostedAlert(post, teamName) {
  if (!post || !post.ok) return null;
  const photo = post.kind === 'photo' || post.photo === true;
  return {
    title: cut(`${teamName}: new ${photo ? 'photo' : 'post'} on the team feed`, 80),
    body: cut(`${cut(post.by, 60) || 'Someone on the team'} ${photo ? 'shared a photo' : 'posted'}. Tap to see it.`, 200),
    tag: 'feed-post', url: '#feed', urgent: false,
  };
}

module.exports = {
  dayText, timeText, whenText, soon,
  teamAlert, leagueAlert, audienceTeams, gameChanges, practiceChanges, fieldDropped,
  joinRequestAlert, feedQueuedAlert, feedPostedAlert,
};
