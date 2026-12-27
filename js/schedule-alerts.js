/* ============================================================
   Team Schedule phone alerts (schedule.html).

   A coach taps "Turn on alerts" under More, picks what they want to hear
   about, and the phone says yes. Firebase Cloud Messaging gives the phone
   an address (a token), and the page saves it at
   schedPush/{teamId}/{uid}_{device} = {t, who, at, f}. who is 'coach' or
   'family'; f is what a coach asked for (Nathan, Dec 22: "All coaches
   should say whether or not they want phone notifications for those"):
     me      a coach asks your team to switch, answers you, or sends you a note
     offer   another coach on your field offers a practice for a swap
     open    a time opens up on your field
     book    someone books an open time on your field
     swap    a swap goes through on your field
     change  any other change on your field
   A phone saved before Dec 22 has no f and gets just its own team's news.
   Nobody can read these but the league's own script.

   One phone can have alerts for more than one place: a board member who
   also coaches turns on Board phone alerts (schedPush/_league) and their
   team's alerts, and each is its own record.

   The league's Apps Script (apps-script/practice-intake/Alerts.js, run
   as info@ every minute) sends the buzz through Firebase Cloud
   Messaging, which needs no paid Firebase plan. The words say the team
   and what changed, never anything about a player.

   The phone shows it through schedule-sw.js, a small service worker of
   its own (scope ./schedule-alerts/, so it never takes over the Coaches
   app's sw.js). It shows every alert as a banner, even with the page open.

   iPhone and iPad: web alerts work from iOS 16.4 on, and only once the
   page is saved to the home screen (Share > Add to Home Screen) and
   opened from there. The card says so, step by step.

   Needs window.SCHEDULE_CONFIG.push = {vapidKey, senderId, appId} from
   the Firebase console (Project settings > Cloud Messaging, and the web
   app's config). Until those are filled in, the alerts card says alerts
   are coming soon and nothing is asked of the phone.
   ============================================================ */
(function () {
  const LS = 'lybsScheduleAlerts';     // {teamId: key} on this phone (before Dec 22: {teamId, key})
  const DEVICE = 'lybsScheduleDevice'; // a random id for this phone
  const KINDS = ['me', 'offer', 'open', 'book', 'swap', 'change'];
  // What a coach gets until they change it: everything but "any other change".
  const DEFAULT_PREFS = { me: true, offer: true, open: true, book: true, swap: true, change: false };
  const cfg = () => ((window.SCHEDULE_CONFIG || {}).push) || {};
  const projectId = () => {
    const m = String(window.FIREBASE_DB_URL || '').match(/^https:\/\/([a-z0-9-]+?)(-default-rtdb)?\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)/);
    return cfg().projectId || (m ? m[1] : '');
  };
  // This phone's saved alerts, as {teamId: key}. Reads the older one-team shape too.
  function saved() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    if (!v || typeof v !== 'object') return {};
    if (typeof v.teamId === 'string' && typeof v.key === 'string') return v.teamId ? { [v.teamId]: v.key } : {};
    const out = {};
    Object.keys(v).forEach(t => { if (typeof v[t] === 'string' && v[t]) out[t] = v[t]; });
    return out;
  }
  function keep(map) { try { if (Object.keys(map).length) localStorage.setItem(LS, JSON.stringify(map)); else localStorage.removeItem(LS); } catch (e) {} }
  function device() {
    let d = '';
    try { d = localStorage.getItem(DEVICE) || ''; } catch (e) {}
    if (!d) { d = Math.random().toString(36).slice(2, 12); try { localStorage.setItem(DEVICE, d); } catch (e) {} }
    return d;
  }
  // An iPad asks for the desktop site and says it's a Mac, so look for touch too.
  const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (/Macintosh/.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1);
  // iOS version from the browser's own words ("OS 17_2" / "Version/17.2"), or 0 if it doesn't say.
  function iosVersion() {
    const ua = navigator.userAgent || '';
    const m = ua.match(/OS (\d+)[_.](\d+)/) || ua.match(/Version\/(\d+)\.(\d+)/);
    return m ? Number(m[1]) + Number(m[2]) / 100 : 0;
  }
  const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function configured() { const c = cfg(); return !!(c.vapidKey && c.senderId && c.appId && projectId()); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!(window.firebase && window.firebase.messaging); }

  // 'soon' (league setup not done), 'iphone' (add to home screen first),
  // 'iosold' (iPhone needs iOS 16.4 or newer), 'unsupported',
  // 'blocked' (the phone said no), 'on' or 'off'.
  function state(teamId) {
    if (!configured()) return 'soon';
    if (isIos()) {
      const v = iosVersion();
      if (v && v < 16.04) return 'iosold';
      if (!standalone()) return 'iphone';
      if (!supported()) return 'iosold';
    }
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    return saved()[teamId] && Notification.permission === 'granted' ? 'on' : 'off';
  }

  // What this phone asked for, for a team (the defaults until it's saved).
  const PREFS = 'lybsScheduleAlertPrefs'; // {teamId: {me, offer, ...}} kept on the phone, so the card shows them
  function prefs(teamId) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch (e) {}
    return Object.assign({}, DEFAULT_PREFS, cleanPrefs(all[teamId]));
  }
  function cleanPrefs(p) {
    const out = {};
    if (p && typeof p === 'object') KINDS.forEach(k => { if (typeof p[k] === 'boolean') out[k] = p[k]; });
    return out;
  }
  function keepPrefs(teamId, p) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch (e) {}
    all[teamId] = Object.assign({}, DEFAULT_PREFS, cleanPrefs(p));
    try { localStorage.setItem(PREFS, JSON.stringify(all)); } catch (e) {}
    return all[teamId];
  }

  // The signed-in account's id, from its token (coach-code accounts too).
  async function uid() {
    const tok = window.getFirebaseIdToken ? await window.getFirebaseIdToken() : '';
    try { return JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).user_id || ''; } catch (e) { return ''; }
  }
  let app = null;
  function messaging() {
    const c = cfg();
    if (!app) app = window.firebase.initializeApp({ apiKey: window.FIREBASE_API_KEY, projectId: projectId(), messagingSenderId: c.senderId, appId: c.appId }, 'schedule-alerts');
    return window.firebase.messaging(app);
  }
  async function registration() {
    const c = cfg();
    const q = new URLSearchParams({ k: window.FIREBASE_API_KEY || '', p: projectId(), s: c.senderId, a: c.appId });
    return navigator.serviceWorker.register('schedule-sw.js?' + q.toString(), { scope: './schedule-alerts/' });
  }
  async function token() {
    const reg = await registration();
    return messaging().getToken({ vapidKey: cfg().vapidKey, serviceWorkerRegistration: reg });
  }
  function record(t, who, p) {
    const rec = { t, who: who === 'coach' ? 'coach' : 'family', at: Date.now() };
    if (rec.who === 'coach' && p) rec.f = Object.assign({}, DEFAULT_PREFS, cleanPrefs(p));
    return rec;
  }

  // Saves a phone that's already on the list field by field, so a test it
  // asked for (…/test) and hasn't had yet isn't wiped by opening the page.
  function resave(teamId, key, rec) {
    const u = {}; Object.keys(rec).forEach(k => { u[`schedPush/${teamId}/${key}/${k}`] = rec[k]; });
    return window.dbUpdate(u);
  }

  // teamId is a team, or '_league' for the board's phones. p: what a
  // coach asked for (left off for the board and families).
  async function turnOn(teamId, who, p) {
    const s = state(teamId);
    if (s === 'soon' || s === 'iphone' || s === 'iosold' || !supported()) return { ok: false, why: 'unsupported' };
    // Asked straight from the tap: iPhones only show the question then.
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return { ok: false, why: perm === 'denied' ? 'blocked' : 'no' };
    const t = await token();
    if (!t) return { ok: false, why: 'no-token' };
    const id = await uid();
    if (!id) return { ok: false, why: 'signed-out' };
    const key = `${id}_${device()}`;
    const kept = p ? keepPrefs(teamId, p) : null;
    await window.dbPut(`schedPush/${teamId}/${key}`, record(t, who, kept));
    const map = saved(); map[teamId] = key; keep(map);
    sample(teamId === '_league' ? 'Board phone alerts are on' : 'Phone alerts are on', 'This is what an alert looks like on this phone.');
    return { ok: true };
  }
  // Change what a coach hears about, on a phone that already has alerts on.
  async function setPrefs(teamId, who, p) {
    const kept = keepPrefs(teamId, p);
    const key = saved()[teamId];
    if (!key || state(teamId) !== 'on') return { ok: true, saved: false };
    const t = await token();
    if (!t) return { ok: false, why: 'no-token' };
    await resave(teamId, key, record(t, who, kept));
    return { ok: true, saved: true };
  }
  // teamId: turn off just that one; left out, every alert on this phone.
  async function turnOff(teamId) {
    const map = saved(), ids = teamId ? [teamId] : Object.keys(map);
    for (const t of ids) if (map[t]) { await window.dbPut(`schedPush/${t}/${map[t]}`, null).catch(() => {}); delete map[t]; }
    keep(map);
    if (!Object.keys(map).length) { try { if (supported() && configured()) await messaging().deleteToken(); } catch (e) {} }
    return { ok: true };
  }
  // On sign-out the phone stops getting every alert it had.
  async function forget() { if (Object.keys(saved()).length) await turnOff().catch(() => {}); }

  // Firebase can hand a phone a new address now and then. Each time the
  // page opens with alerts on, check it and save the new one, so alerts
  // don't quietly stop. who(teamId) says 'coach' or 'family' for a team.
  async function refresh(who) {
    const map = saved(), ids = Object.keys(map);
    if (!ids.length || !configured() || !supported() || Notification.permission !== 'granted') return;
    let t = '';
    try { t = await token(); } catch (e) { return; }
    if (!t) return;
    for (const team of ids) {
      const role = typeof who === 'function' ? who(team) : 'coach';
      if (!role) continue;
      await resave(team, map[team], record(t, role, role === 'coach' && team !== '_league' ? prefs(team) : null)).catch(() => {});
    }
  }

  // A banner right now from the phone itself, so the coach sees what an
  // alert looks like (and that their phone shows them) without waiting.
  async function sample(title, body) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('./schedule-alerts/');
      if (reg && reg.showNotification) await reg.showNotification(title, { body, icon: './assets/images/icon-192.png', badge: './assets/images/badge-96.png', tag: 'lybs-sample' });
    } catch (e) {}
  }

  /* ---------- Do alerts really reach this phone? ----------
     The banner above is drawn by the page, so it only proves the phone can
     show one. Nathan's phone (Dec 25) showed it, Google took three real
     alerts for that phone, and none appeared. So: "Send a test alert" goes
     the whole way (the league's script, then Google, then this phone), and
     schedule-sw.js writes down what got here. */
  const LOG = 'lybs-alert-log', ASKED = 'lybsScheduleAlertTest';
  // The last alert that got to this phone: {at, ok, why, test}, or null.
  async function last() {
    try {
      const c = await caches.open(LOG), hit = await c.match(new URL('schedule-alerts/last-alert', location.href).href);
      const v = hit ? await hit.json() : null;
      return v && typeof v.at === 'number' ? v : null;
    } catch (e) { return null; }
  }
  // Which app this is, in words: alerts belong to the browser (or the
  // installed copy) they were turned on in, and a phone can have several.
  function where() {
    const ua = navigator.userAgent || '';
    const b = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'this browser';
    return standalone() ? { app: true, name: b } : { app: false, name: b };
  }
  const asked = () => { try { return Number(localStorage.getItem(ASKED)) || 0; } catch (e) { return 0; } };
  // Asks the league's script for one alert to this phone only.
  async function test(teamId) {
    const key = saved()[teamId];
    if (!key || state(teamId) !== 'on') return { ok: false, why: 'off' };
    const at = Date.now();
    try { await window.dbPut(`schedPush/${teamId}/${key}/test`, at); } catch (e) { return { ok: false, why: 'not-saved' }; }
    try { localStorage.setItem(ASKED, String(at)); } catch (e) {}
    return { ok: true, at };
  }
  // 'none' (no test asked for), 'waiting', 'shown', 'hidden' (it got here
  // but the phone wouldn't show it) or 'lost' (it never got here).
  const TEST_WAIT_MS = 12 * 60000; // the script looks every minute, and ten at the most
  async function testResult(now) {
    const a = asked(), l = await last();
    if (!a) return { st: 'none', last: l };
    if (l && l.test && l.at >= a - 60000) return { st: l.ok ? 'shown' : 'hidden', at: l.at, why: l.why, last: l };
    return { st: (now || Date.now()) - a < TEST_WAIT_MS ? 'waiting' : 'lost', at: a, last: l };
  }
  // Calls back when an alert lands while the page is open.
  function onArrival(fn) { if ('serviceWorker' in navigator && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.lybsAlert) fn(e.data.lybsAlert); }); }

  window.ScheduleAlerts = { state, last, where, test, testResult, onArrival, turnOn, turnOff, setPrefs, prefs, refresh, forget, configured, sample, KINDS, DEFAULT_PREFS, _projectId: projectId, _saved: saved };
})();
