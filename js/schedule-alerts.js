/* ============================================================
   Team Schedule phone alerts (schedule.html).

   A coach or a family taps "Turn on alerts" in My team. The phone says
   yes, Firebase Cloud Messaging gives it an address (a token), and the
   page saves it at schedPush/{teamId}/{uid}_{device} = {t, who, at}.
   who is 'coach' or 'family'. Nobody can read these but the league's
   own script.

   The league's Apps Script (apps-script/practice-intake/Alerts.js, run
   as info@ every five minutes) sends the buzz through Firebase Cloud
   Messaging, which needs no paid Firebase plan:
     coaches   -- a swap request or note from another coach, someone
                  asking to join, the team's schedule changes, updates
     families  -- the coach's updates and the team's schedule changes
   The words say the team and what changed, never anything about a player.

   The phone shows it through schedule-sw.js, a small service worker of
   its own (scope ./schedule-alerts/, so it never takes over the Coaches
   app's sw.js).

   Needs window.SCHEDULE_CONFIG.push = {vapidKey, senderId, appId} from
   the Firebase console (Project settings > Cloud Messaging, and the web
   app's config). Until those are filled in, the alerts card says alerts
   are coming soon and nothing is asked of the phone.
   ============================================================ */
(function () {
  const LS = 'lybsScheduleAlerts';     // {teamId, key} on this phone
  const DEVICE = 'lybsScheduleDevice'; // a random id for this phone
  const cfg = () => ((window.SCHEDULE_CONFIG || {}).push) || {};
  const projectId = () => {
    const m = String(window.FIREBASE_DB_URL || '').match(/^https:\/\/([a-z0-9-]+?)(-default-rtdb)?\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)/);
    return cfg().projectId || (m ? m[1] : '');
  };
  const local = () => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } };
  function device() {
    let d = '';
    try { d = localStorage.getItem(DEVICE) || ''; } catch (e) {}
    if (!d) { d = Math.random().toString(36).slice(2, 12); try { localStorage.setItem(DEVICE, d); } catch (e) {} }
    return d;
  }
  const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '');
  const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function configured() { const c = cfg(); return !!(c.vapidKey && c.senderId && c.appId && projectId()); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!(window.firebase && window.firebase.messaging); }

  // 'soon' (league setup not done), 'iphone' (add to home screen first),
  // 'unsupported', 'blocked' (the phone said no), 'on' or 'off'.
  function state(teamId) {
    if (!configured()) return 'soon';
    if (isIos() && !standalone()) return 'iphone';
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    const l = local();
    return l && l.teamId === teamId && Notification.permission === 'granted' ? 'on' : 'off';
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

  async function turnOn(teamId, who) {
    if (state(teamId) === 'soon' || !supported()) return { ok: false, why: 'unsupported' };
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return { ok: false, why: perm === 'denied' ? 'blocked' : 'no' };
    const reg = await registration();
    const token = await messaging().getToken({ vapidKey: cfg().vapidKey, serviceWorkerRegistration: reg });
    if (!token) return { ok: false, why: 'no-token' };
    const id = await uid();
    if (!id) return { ok: false, why: 'signed-out' };
    const old = local();
    if (old && old.teamId && old.key && old.teamId !== teamId) await window.dbPut(`schedPush/${old.teamId}/${old.key}`, null).catch(() => {});
    const key = `${id}_${device()}`;
    await window.dbPut(`schedPush/${teamId}/${key}`, { t: token, who: who === 'coach' ? 'coach' : 'family', at: Date.now() });
    try { localStorage.setItem(LS, JSON.stringify({ teamId, key })); } catch (e) {}
    return { ok: true };
  }
  async function turnOff() {
    const l = local();
    if (l && l.teamId && l.key) await window.dbPut(`schedPush/${l.teamId}/${l.key}`, null).catch(() => {});
    try { if (supported() && configured()) await messaging().deleteToken(); } catch (e) {}
    try { localStorage.removeItem(LS); } catch (e) {}
    return { ok: true };
  }
  // On sign-out the phone stops getting this team's alerts.
  async function forget() { if (local()) await turnOff().catch(() => {}); }

  window.ScheduleAlerts = { state, turnOn, turnOff, forget, configured, _projectId: projectId };
})();
