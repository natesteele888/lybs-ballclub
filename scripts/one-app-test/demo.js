/* The one-app test copy: LYBS Team's own pages on a made-up spring, kept in
   this browser only (js/backend.js MOCK store). Nothing here reaches the
   league's database, email, phones or GameChanger. The bar at the top switches
   between two coaches and the board. */
(function () {
  const S = window.DEMO_SEASON, DAY = '2027-05-18', MOCK_KEY = 'lybsBallclubMockDb', Real = Date;
  window.__TEST_COPY__ = true;
  // A page shown in a locked-down frame has no storage: keep it in memory there.
  ['localStorage', 'sessionStorage'].forEach(n => { try { window[n].setItem('oaTry', '1'); window[n].removeItem('oaTry'); } catch (e) {
    const m = new Map(), mem = { getItem: k => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(String(k)); }, clear: () => m.clear(), key: i => [...m.keys()][i] || null, get length() { return m.size; } };
    try { Object.defineProperty(window, n, { configurable: true, value: mem }); } catch (x) {}
  } });
  const off = new Real(DAY + 'T17:05:00').getTime() - Real.now();
  window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } };
  window.fetch = () => Promise.reject(new TypeError('Test copy: no live services'));
  window.SCHEDULE_CONFIG = { email: '', sheetUrl: '', oneApp: true, familySongs: true };
  const ls = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lset = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} };
  const VIEWS = {
    minors: { label: 'Minors coach', who: { teamId: 'minors-blue', coachTeams: ['minors-blue'], isCoach: true, isBoard: false, name: 'Coach Fenn Castleton (made up)', uid: 'demo-minors', teamNames: { 'minors-blue': 'Minors Blue' } } },
    majors: { label: 'Majors coach', who: { teamId: 'majors-blue', coachTeams: ['majors-blue'], isCoach: true, isBoard: false, name: 'Coach Ottilie Brandt (made up)', uid: 'demo-majors', teamNames: { 'majors-blue': 'Majors Blue' } } },
    // Families go through the app's own sign-in, with a made-up Google account.
    family: { label: 'A family, signed in', user: { uid: 'demo-family', name: 'Pat Lark', realName: 'Pat Lark', email: 'pat@example.com' } },
    newfam: { label: 'A new family', user: { uid: 'demo-new', name: 'Robin Harrow', realName: 'Robin Harrow', email: 'robin@example.com' }, link: 'KNGHT7' },
    board: { label: 'Board member', who: { teamId: '', coachTeams: [], isCoach: false, isBoard: true, isAdmin: false, name: 'Board member (made up)', uid: 'demo-board', teamNames: {} } },
  };
  let role = VIEWS[ls('oaView')] ? ls('oaView') : 'minors';
  window.__ssTestWho = () => VIEWS[role].user ? null : Object.assign({ kind: 'demo', isFamily: false, isDev: false }, VIEWS[role].who);
  const signedIn = () => (VIEWS[role].user && (!VIEWS[role].link || ls('oaNewIn')) ? VIEWS[role].user : null);
  // The new family starts as if they tapped the coach's link.
  const enter = () => { const v = VIEWS[role]; if (!v.user) return; lset('lybsScheduleWho', signedIn() ? '{"kind":"account"}' : ''); lset('lybsScheduleJoin', signedIn() ? '' : v.link); };
  const stub = { onReady: fn => fn(signedIn()), signIn: () => { lset('oaNewIn', '1'); window.showToast('Signed in with a made-up Google account.', 'info'); return Promise.resolve(VIEWS[role].user); }, onSignedOut() {}, isSignedIn: () => true, hasSession: () => true, currentUser: () => signedIn(), getIdToken: () => Promise.resolve('demo'), isEmailLink: () => false, savedEmail: () => '', signOut: () => { if (VIEWS[role].link) { lset('oaNewIn', ''); enter(); return Promise.resolve(); } window.showToast('Signing out is switched off in the test copy.', 'info'); return Promise.resolve(); } };
  try { Object.defineProperty(window, 'googleAuth', { configurable: true, get: () => stub, set() {} }); } catch (e) {}
  window.__ssSaveFile = async () => { window.showToast('Saving a file is switched off in the test copy.', 'info'); };
  window.LeagueInfo = { ensureLoaded: () => Promise.resolve({ facilities: window.DEMO_PLACES || [] }) };
  function seed(force) {
    if (!force && ls('oaSeed') === window.DEMO_V) return;
    try { localStorage.clear(); localStorage.setItem(MOCK_KEY, JSON.stringify(S)); } catch (e) {}
    lset('oaSeed', window.DEMO_V); lset('oaView', role);
    ['lybsScheduleTourDoneCoach', 'lybsScheduleTourDoneBoard'].forEach(k => lset(k, '1')); lset('lybsScheduleInstallHide', String(Date.now() + 9e11));
  }
  seed(false); enter();
  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div'); bar.id = 'oaBar';
    bar.innerHTML = `<b>Test copy</b><label><span class="ssSr">See it as</span><select aria-label="See it as">${Object.keys(VIEWS).map(k => `<option value="${k}" ${k === role ? 'selected' : ''}>${VIEWS[k].label}</option>`).join('')}</select></label><button type="button">Start over</button>`;
    document.body.prepend(bar);
    const go = () => { document.querySelectorAll('.ssSheetBack').forEach(x => x.remove()); window.GameDay.stopSong(true); window.OneApp.side('roster'); document.getElementById('app').className = ''; return window.SimpleSchedule.start(); };
    bar.querySelector('select').addEventListener('change', e => { role = e.target.value; lset('oaView', role); enter(); go(); });
    bar.querySelector('button').addEventListener('click', () => { seed(true); enter(); go().then(() => window.showToast('Back to the start. Everyone and everything here is made up.', 'info')); });
  });
})();
