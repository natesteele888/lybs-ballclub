/* ============================================================
   Practice Schedule -- the simple page for coaches (schedule.html).

   The board asked (Dec 8, 2026) for scheduling only: a handful of coaches
   booking practice time on a shared field and talking to each other,
   usable by anyone, whatever their comfort with apps. Then (Dec 9) the
   whole team: players and families see the same schedule. So:
     Team      -- the team's home: its name and crest, the roster, what's
                  up next, anything waiting on the coach, the latest update.
     Events    -- the team's practices and games by month (Upcoming/Past),
                  or every team's on the field with "All teams".
     Field     -- the field's week on one row, Monday to Sunday. A coach
                  taps Open to book. Below it, field use over the weeks.
     Requests  -- change requests (a swap, or just asking for a time),
                  and notes to the other coaches on the field.
     More      -- team name, team code, phone alerts, nights off, calendar,
                  other ways to send in times, sign out.
   A change anyone makes shows up on everyone's open page (see Live).

   It is the same schedule as the Coaches app's Field Time tab (the
   fieldSched/ data, js/field-schedule.js's checks and writes, the same
   database rules), just without the rest of the app. A coach who'd
   rather email or use the league's spreadsheet lands in the same place
   (js/schedule-intake.js and apps-script/practice-intake/).

   Sign-in: a team code from the coach plus an emailed sign-in link or
   Google, choosing Coach, Player, Parent or Family; the coach lets them
   in (joinCodes/, joinRequests/, access/, the same records as
   js/family-join.js). Coaches can still use their team's coach code,
   and the board signs in with Google.

   window.SCHEDULE_CONFIG (optional, set in schedule.html):
     email     -- the address coaches can email practice requests to
     sheetUrl  -- the league's Google Sheet for practice requests
     appUrl    -- the full Coaches app, for board settings
   ============================================================ */
(function () {
  const FS = window.FieldSchedule, A = FS.api, T = FS._test;
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const CFG = () => window.SCHEDULE_CONFIG || {};

  /* ---------- Save to your phone ----------
     A small bar at the bottom offering to add the schedule to the home
     screen (Nathan, Dec 15: "the pop up at the bottom to save app to your
     phone"). Android Chrome gives an Install prompt we can open from a
     button; an iPhone has none, so it says how (Share, then Add to Home
     Screen). It shows only once signed in, never inside the installed
     app, tucks itself away after a while, and "Not now" hides it for two
     weeks on that phone. */
  const INSTALL_HIDE_KEY = 'lybsScheduleInstallHide';
  const INSTALL_HIDE_MS = 14 * 24 * 3600 * 1000;
  let installEvt = null, installShown = false;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; installNudge(); });
  window.addEventListener('appinstalled', () => { installEvt = null; installHide(true); });
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installReady = false;
  /* ---------- First-time walk-through (Nathan, Dec 15) ----------
     "at start up the first time, I need a walk through wizard to show how
     to use the app". A few short steps after sign-in, one set for coaches
     and one for the board. Skip or finish, and it never shows again on this
     phone; More > How it works plays it again. */
  const TOUR_KEY = 'lybsScheduleTourDone';
  let tourChecked = false, tourAt = -1;
  function tourSteps() {
    if (who && who.isBoard) return [
      { tab: 'week', title: 'Welcome to the LYBS Practice Schedule', text: 'Every field’s practices and games in one place. Here’s the board’s side in four quick steps.' },
      { tab: 'week', title: 'Schedule: each field’s week', text: 'Pick a field at the top to see every team’s times on it. Tap a time to book it for a team or change it. Switch to Month to see the whole month.' },
      { tab: 'chat', title: 'Requests: swaps and messages', text: 'When a coach books an open time, asks to change one or swaps with another coach, it shows here. You don’t need to OK anything. Use Message coaches to reach every team, a program, a division, a field’s teams or one team.' },
      { tab: 'more', title: 'More: the board’s tools', text: 'Turn on Board phone alerts here to hear about bookings and change requests. Field use by week, the GameChanger export and your settings are here too. Tap How it works to see this walk-through again.' }
    ];
    return [
      { tab: 'week', title: 'Welcome to the LYBS Practice Schedule', text: 'Book your team’s practice times on your field. Here’s how it works in four quick steps.' },
      { tab: 'week', title: 'Schedule: book a practice', text: 'This is your field’s week. Tap an Open + time to book it for your team. Use the arrows to change weeks, or Month to see the whole month.' },
      { tab: 'chat', title: 'Requests: swaps and notes', text: 'Ask another coach to swap a time, answer their asks and read notes from the league board. When the other coach says yes, the times move right away.' },
      { tab: 'more', title: 'More: your team’s settings', text: `Set the nights you can’t coach${CFG().sheetUrl ? ', add your schedule to your phone’s calendar, or use the league spreadsheet' : ' and add your schedule to your phone’s calendar'}. Tap How it works to see this again.` }
    ];
  }
  function tourKey() { return TOUR_KEY + (who && who.isBoard ? 'Board' : 'Coach'); }
  function tourMaybe() {
    if (tourChecked || !who || !(who.isCoach || who.isBoard)) return;
    tourChecked = true;
    let done = ''; try { done = localStorage.getItem(tourKey()) || ''; } catch (e) {}
    if (!done) tourShow(0);
  }
  function tourEnd() {
    try { localStorage.setItem(tourKey(), String(Date.now())); } catch (e) {}
    tourAt = -1;
    const el = document.querySelector('.ssTour'); if (el) el.remove();
    view.tab = 'week'; view.morePage = ''; draw(); window.scrollTo(0, 0);
  }
  function tourShow(i) {
    const steps = tourSteps(), step = steps[i];
    if (!step) return tourEnd();
    tourAt = i;
    installHide(false);
    if (view.tab !== step.tab) { view.tab = step.tab; view.morePage = ''; draw(); window.scrollTo(0, 0); }
    let el = document.querySelector('.ssTour');
    if (!el) { el = document.createElement('div'); el.className = 'ssSheetBack ssTour'; document.body.appendChild(el); }
    const last = i === steps.length - 1;
    el.innerHTML = `<div class="ssSheet ssTourCard" role="dialog" aria-modal="true" aria-labelledby="ssTourH">
      <div class="ssTourTop"><span class="ssTourDots" aria-label="Step ${i + 1} of ${steps.length}">${steps.map((x, n) => `<i class="${n === i ? 'ssTourDotOn' : ''}"></i>`).join('')}</span>${last ? '' : '<button class="ssLink" data-tour-skip>Skip</button>'}</div>
      <h2 id="ssTourH">${esc(step.title)}</h2>
      <p class="ssTourText">${esc(step.text)}</p>
      <div class="ssTourBtns">${i ? '<button class="ssBtn ssBtnGhost" data-tour-back>Back</button>' : ''}<button class="ssBtn" data-tour-next>${last ? 'Got it' : 'Next'}</button></div>
    </div>`;
    el.querySelector('[data-tour-next]').addEventListener('click', () => tourShow(i + 1));
    const back = el.querySelector('[data-tour-back]'); if (back) back.addEventListener('click', () => tourShow(i - 1));
    const skip = el.querySelector('[data-tour-skip]'); if (skip) skip.addEventListener('click', tourEnd);
    el.querySelector('[data-tour-next]').focus();
  }

  function installNudge(ready) {
    if (ready !== undefined) installReady = ready;
    if (!installReady || installShown || standalone() || tourAt >= 0) return;
    let hidden = 0; try { hidden = +localStorage.getItem(INSTALL_HIDE_KEY) || 0; } catch (e) {}
    if (hidden && Date.now() - hidden < INSTALL_HIDE_MS) return;
    const ios = !installEvt && isIos();
    if (!installEvt && !ios) return;
    installShown = true;
    const bar = document.createElement('div');
    bar.className = 'ssInstall';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Save this app to your phone');
    bar.innerHTML = `<span class="ssBrandMark"><img src="assets/images/lybs-icon.png" alt="" width="30" height="30"></span>
      <div class="ssInstallText"><b>Save this app to your phone</b><span>${ios ? 'Tap Share, then Add to Home Screen.' : 'One tap, and it opens like any other app.'}</span></div>
      ${ios ? '' : '<button class="ssBtn ssInstallGo" data-install-go>Save</button>'}
      <button class="ssInstallX" data-install-x aria-label="Not now">×</button>`;
    document.body.appendChild(bar);
    requestAnimationFrame(() => bar.classList.add('ssInstallOn'));
    bar.querySelector('[data-install-x]').onclick = () => installHide(true);
    const go = bar.querySelector('[data-install-go]');
    if (go) go.onclick = async () => {
      const evt = installEvt; if (!evt) return installHide(false);
      installEvt = null;
      try { evt.prompt(); const r = await evt.userChoice; installHide(r && r.outcome === 'dismissed'); } catch (e) { installHide(false); }
    };
    // Don't sit over the week for long: tuck away after 20 seconds
    // (it comes back next visit unless they said Not now).
    setTimeout(() => installHide(false), 20000);
  }
  function installHide(remember) {
    if (remember) { try { localStorage.setItem(INSTALL_HIDE_KEY, String(Date.now())); } catch (e) {} }
    const bar = document.querySelector('.ssInstall');
    if (!bar) return;
    bar.classList.remove('ssInstallOn');
    setTimeout(() => bar.remove(), 300);
  }
  // Nathan, Dec 9: start with just the coaches. GameChanger is the families'
  // app, so team codes, rosters, family sign-ins and the team feed stay off
  // until SCHEDULE_CONFIG.families is set to true.
  const familiesOn = () => !!CFG().families;
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Light or dark: the person's own pick, kept on this phone, or the phone's setting.
  const THEME_KEY = 'lybsScheduleTheme';
  const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  // Light unless the person picks otherwise in More (Nathan, Dec 9 and 15:
  // light mode, not the phone's setting).
  const themePick = () => { try { const t = localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'auto' ? t : 'light'; } catch (e) { return 'light'; } };
  const themeNow = () => { const t = themePick(); return t === 'auto' ? (darkMq && darkMq.matches ? 'dark' : 'light') : t; };
  function applyTheme() {
    const t = themeNow();
    document.documentElement.setAttribute('data-ss-theme', t);
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.setAttribute('content', t === 'dark' ? '#05071C' : '#F3F5FA');
    return t;
  }
  applyTheme();
  if (darkMq) { const f = () => { if (themePick() === 'auto') applyTheme(); }; if (darkMq.addEventListener) darkMq.addEventListener('change', f); else if (darkMq.addListener) darkMq.addListener(f); }
  const SUN = '<svg class="ssThemeIcon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/></svg>';
  const MOON = '<svg class="ssThemeIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  const themeBtn = () => { const t = themeNow(); return `<button class="ssThemeBtn" data-theme-toggle aria-label="${t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}" title="${t === 'dark' ? 'Light mode' : 'Dark mode'}">${t === 'dark' ? SUN : MOON}</button>`; };
  const SESSION_KEY = 'lybsScheduleWho'; // {kind: 'coach'|'google', teamId}

  let app = document.getElementById('app');
  let who = null;   // {teamId, isCoach, isBoard, name, kind}
  let view = { tab: 'home', monday: null, fieldId: '', actAs: '' };
  let fields = {}, st = null, inbox = {}, leagueBox = {};  // leagueBox: notes to the coordinator, for the board
  let joins = [], teamCode = '', posts = {}, roster = []; // the coach's join requests and team code; the team's updates
  let feed = { likes: {}, comments: {}, queue: {}, mine: [] }, boardFeed = null, draft = { text: '', photo: null };
  // Nathan, Dec 9: the team feed is off until he turns it on (More > Team feed,
  // board only), so the app starts out as just the scheduling app.
  let features = {};
  const FEATURES = 'fieldSched/features';
  const feedOn = () => familiesOn() && !!features.teamFeed;

  // On a phone the Schedule opens on one day at a time (a strip of the
  // week's days on top), with a Week button for the whole grid. The
  // choice is kept on the phone.
  const MODE_KEY = 'lybsScheduleMode';
  const savedMode = () => { try { return localStorage.getItem(MODE_KEY) === 'week' ? 'week' : 'day'; } catch (e) { return 'day'; } };
  const ICONS = {
    home: '<path d="M12 3l8 3v5c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
    events: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 13h3M8 16.5h6"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    field: '<path d="M12 3l9 9-9 9-9-9 9-9z"/><path d="M12 8l4 4-4 4-4-4 4-4z"/>',
    week: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
    mine: '<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8"/>',
    news: '<path d="M4 11v2a1 1 0 0 0 1 1h2l5 4V6L7 10H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    msgs: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  };
  const today = () => window.todayIso();
  const parse = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, 12); };
  const dayLong = d => { const x = parse(d); return `${DAY_LONG[x.getDay()]}, ${MONTHS[x.getMonth()]} ${x.getDate()}`; };
  const dayShort = d => { const x = parse(d); return `${DAY_SHORT[x.getDay()]} ${MONTHS[x.getMonth()]} ${x.getDate()}`; };
  const addMins = (t, m) => { const n = Number(t.slice(0, 2)) * 60 + Number(t.slice(2)) + Number(m); return String(Math.floor(n / 60)).padStart(2, '0') + String(n % 60).padStart(2, '0'); };
  const range = (a, b) => { const x = T.fmtTime(a), y = T.fmtTime(b); return `${(a < '1200') === (b < '1200') ? x.replace(/ (AM|PM)$/, '') : x} – ${y}`; };
  const lenWords = m => (m % 60 ? (m > 60 ? `1 hr ${m - 60} min` : `${m} min`) : (m === 60 ? '1 hour' : `${m / 60} hours`)).replace('1.5 hours', '1½ hours');
  const tname = id => (st && st.teams[id] && st.teams[id].name) || id || 'Unknown team';
  const opts = () => ({ name: who.name || '', isBoard: who.isBoard, teamId: who.teamId });
  // The team this person books for: their own, or the one the board picked.
  const me = () => (who.isBoard && view.actAs && st.teams[view.actAs]) ? view.actAs : (who.isCoach && st && st.teams[who.teamId] ? who.teamId : '');
  // The team whose times are highlighted: the coach's, or a player's or family's.
  const myTeam = () => me() || (who.isFamily && st && st.teams[who.teamId] ? who.teamId : '');

  /* ---------- Sign in ----------
     Players and families join the way SportsYou does it: the coach hands
     out a six-letter team code, you enter it here, sign in with your email
     (a link we email you, no password) or Google, say who you are to the
     team (Coach, Player, Parent or Family), and the team's coach lets you
     in. Coaches can still use their team's coach code. */
  const JOIN_KEY = 'lybsScheduleJoin';
  const CODE_OK = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
  const RELS = [['coach', 'Coach'], ['player', 'Player'], ['parent', 'Parent'], ['family', 'Family']];
  const relWord = r => (RELS.find(x => x[0] === r) || [0, 'Family'])[1];
  const cleanCode = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pendingCode = () => { try { return localStorage.getItem(JOIN_KEY) || ''; } catch (e) { return ''; } };
  const keepCode = c => { try { if (c) localStorage.setItem(JOIN_KEY, c); else localStorage.removeItem(JOIN_KEY); } catch (e) {} };
  let waitTimer = null;
  function screen(html) { clearTimeout(waitTimer); installReady = false; app.classList.remove('ssFill'); app.innerHTML = `<main class="ssSignIn"><img src="assets/images/lybs-icon.png" alt="" class="ssCrest" width="72" height="72">${html}</main>`; }
  function signInScreen(msg) {
    if (!familiesOn()) return coachSignIn(msg);
    screen(`
        <h1>Team Schedule</h1>
        <p class="ssLead">Practices, games and team updates for LYBS teams.</p>
        <label class="ssLabel" for="ssJoin">Team code</label>
        <input id="ssJoin" class="ssInput ssCodeInput" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC234" value="${esc(pendingCode())}">
        <p class="ssMuted ssSmall">Your coach gives every player and family this six-letter code.</p>
        <button class="ssBtn ssBtnBig" data-go-join>Continue</button>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <button class="ssLink" data-go-account>Already on a team? Sign in</button>
        <details class="ssMore"><summary>Coaches and the league board</summary>
          <label class="ssLabel" for="ssCode">Your team’s coach code</label>
          <input id="ssCode" class="ssInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Coach code">
          <button class="ssBtn ssWide" data-go-code>Open my team’s schedule</button>
          <button class="ssLink" data-go-google>League board: sign in with Google</button>
          ${otherWaysBlock()}
        </details>`);
    const join = app.querySelector('#ssJoin'), code = app.querySelector('#ssCode');
    const goJoin = () => {
      const c = cleanCode(join.value);
      if (!CODE_OK.test(c)) return signInScreen(c ? 'That doesn’t look like a team code. It’s six letters and numbers, like ABC234.' : 'Type your team code.');
      keepCode(c); accountScreen(c);
    };
    app.querySelector('[data-go-join]').addEventListener('click', goJoin);
    join.addEventListener('keydown', e => { if (e.key === 'Enter') goJoin(); });
    app.querySelector('[data-go-account]').addEventListener('click', () => { keepCode(''); accountScreen(''); });
    app.querySelector('[data-go-code]').addEventListener('click', () => tryCode(code.value));
    code.addEventListener('keydown', e => { if (e.key === 'Enter') tryCode(code.value); });
    app.querySelector('[data-go-google]').addEventListener('click', tryGoogle);
  }
  // Coaches only: each team's coach signs in with their own email (a link or
  // Google), or the team's coach code; the board with Google.
  function coachSignIn(msg) {
    keepCode('');
    screen(`
        <h1>Practice Schedule</h1>
        <p class="ssLead">Book practice times on the LYBS fields. For coaches and the league board.</p>
        <button class="ssBtn ssBtnBig" data-go-account>Sign in with your email</button>
        <button class="ssBtn ssBtnGhost ssWide" data-go-google>Continue with Google</button>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <details class="ssMore"><summary>Have a coach code instead?</summary>
          <label class="ssLabel" for="ssCode">Your team’s coach code</label>
          <input id="ssCode" class="ssInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Coach code">
          <button class="ssBtn ssWide" data-go-code>Open my team’s schedule</button>
        </details>
        ${otherWaysBlock()}`);
    const code = app.querySelector('#ssCode');
    app.querySelector('[data-go-account]').addEventListener('click', () => accountScreen(''));
    app.querySelector('[data-go-code]').addEventListener('click', () => tryCode(code.value));
    code.addEventListener('keydown', e => { if (e.key === 'Enter') tryCode(code.value); });
    app.querySelector('[data-go-google]').addEventListener('click', tryGoogle);
  }
  function coachesOnlyScreen(user) {
    screen(`
        <h1>This is for coaches</h1>
        <p class="ssLead">${user && (user.email || user.name) ? `You’re signed in as <b>${esc(user.email || user.name)}</b>, which isn’t set up as a coach yet.` : 'This account isn’t set up as a coach yet.'}</p>
        <p class="ssMuted">Team schedules for players and families are in GameChanger. Coaches: ask the league to add you to your team.</p>
        <button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button>`);
    app.querySelector('[data-signout]').addEventListener('click', signOut);
  }
  // Step 2: sign in, by an emailed link or Google.
  function accountScreen(c, msg) {
    screen(`
        <h1>${c ? 'Sign in to join' : 'Sign in'}</h1>
        ${c ? `<p class="ssLead">Team code <b class="ssCodeShow">${esc(c)}</b></p>` : `<p class="ssLead">${familiesOn() ? 'Use the email you joined your team with.' : 'Use the email the league has for you as a coach.'}</p>`}
        <label class="ssLabel" for="ssEmail">Your email</label>
        <input id="ssEmail" class="ssInput" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com">
        <button class="ssBtn ssBtnBig" data-email-link>Email me a sign-in link</button>
        <p class="ssMuted ssSmall">No password. Open the link we send on this phone and you’re in.</p>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <div class="ssOr"><span>or</span></div>
        <button class="ssBtn ssBtnGhost ssWide" data-go-google>Continue with Google</button>
        <button class="ssLink" data-back>Back</button>`);
    const email = app.querySelector('#ssEmail');
    const send = async () => {
      const e = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return accountScreen(c, 'Type your email address.');
      if (!window.googleAuth || !window.googleAuth.sendEmailLink) return accountScreen(c, 'Email sign-in isn’t available here. Try Google.');
      const btn = app.querySelector('[data-email-link]'); btn.disabled = true; btn.textContent = 'Sending…';
      const back = location.origin + location.pathname + (c ? `?join=${c}` : '');
      try { await window.googleAuth.sendEmailLink(e, back); } catch (err) { return accountScreen(c, err && err.code === 'auth/operation-not-allowed' ? 'Email sign-in isn’t turned on yet. Use Continue with Google for now.' : 'That didn’t send. Check the address and try again.'); }
      sentScreen(c, e);
    };
    app.querySelector('[data-email-link]').addEventListener('click', send);
    email.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    app.querySelector('[data-go-google]').addEventListener('click', tryGoogle);
    app.querySelector('[data-back]').addEventListener('click', () => signInScreen());
    email.focus();
  }
  function sentScreen(c, email) {
    screen(`
        <h1>Check your email</h1>
        <p class="ssLead">We sent a sign-in link to <b>${esc(email)}</b>. Open it on this phone to finish.</p>
        <p class="ssMuted ssSmall">Don’t see it in a minute? Look in spam, or send it again.</p>
        <button class="ssBtn ssBtnGhost ssWide" data-again>Send it again</button>
        <button class="ssLink" data-back>Use a different email</button>`);
    app.querySelector('[data-again]').addEventListener('click', async () => { try { await window.googleAuth.sendEmailLink(email, location.origin + location.pathname + (c ? `?join=${c}` : '')); window.showToast('Sent again.', 'info'); } catch (e) { window.showToast('That didn’t send.'); } });
    app.querySelector('[data-back]').addEventListener('click', () => accountScreen(c));
  }
  // The emailed link brings them back here.
  async function finishEmailLink(typed) {
    const href = location.href;
    const fromUrl = cleanCode(new URLSearchParams(location.search).get('join'));
    if (CODE_OK.test(fromUrl)) keepCode(fromUrl);
    const email = typed || window.googleAuth.savedEmail();
    if (!email) {
      screen(`<h1>One more step</h1><p class="ssLead">Type the email you asked for the link with.</p>
        <label class="ssLabel" for="ssEmail">Your email</label><input id="ssEmail" class="ssInput" type="email" autocomplete="email">
        <button class="ssBtn ssBtnBig" data-finish>Sign in</button>`);
      const go = () => finishEmailLink(app.querySelector('#ssEmail').value.trim());
      app.querySelector('[data-finish]').addEventListener('click', go);
      return;
    }
    let user;
    try { user = await window.googleAuth.finishEmailLink(href, email); }
    catch (e) { return accountScreen(pendingCode(), 'That sign-in link didn’t work. It may be old or already used. Send a new one.'); }
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    await fromAccount(user);
  }
  // No email way in (Nathan, Dec 15: "i dont want an email option").
  // The spreadsheet way shows only once the league Sheet is shared and its
  // link is in SCHEDULE_CONFIG.sheetUrl; until then there's nothing to send.
  function otherWaysBlock() {
    return CFG().sheetUrl ? `<div class="ssOther"><h2>Not an app person?</h2><p>Coaches can send practice times another way. They land in the same schedule.</p>${otherWaysHtml(CFG())}</div>` : '';
  }
  function otherWaysHtml(c) {
    return `<ul class="ssWays">
      <li><b>Spreadsheet</b> ${c.sheetUrl ? `<a href="${esc(c.sheetUrl)}" target="_blank" rel="noopener">League practice sheet</a>:` : 'The league practice sheet:'} add a row with your team, the day or date, the start time and how long. The Status column says what got booked.</li>
      <li><b>Computer</b> This same page works in any web browser.</li>
    </ul>`;
  }
  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function tryCode(typed) {
    if (!typed) return signInScreen('Type your coach code.');
    if (!window.crypto || !window.crypto.subtle) return signInScreen('This browser can’t check the code. Try another browser.');
    const match = window.TEAM_REGISTRY.codeHashes[await sha256Hex(typed)];
    if (!match || match.role !== 'coach') return signInScreen(match ? 'That’s a family code. Families use the team code from the coach.' : 'That coach code didn’t work. Check it and try again.');
    try { await window.signInWithGate(match.teamId, 'coach', typed); } catch (e) { return signInScreen('Couldn’t check that code right now. Check your connection and try again.'); }
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'coach', teamId: match.teamId })); } catch (e) {}
    who = { teamId: match.teamId, isCoach: true, isBoard: false, name: 'Coach', kind: 'coach' };
    start();
  }
  async function tryGoogle() {
    if (!window.googleAuth) return signInScreen('Google sign-in isn’t available here.');
    try {
      const user = await window.googleAuth.signIn();
      if (user) await fromAccount(user);
    } catch (e) { signInScreen('Google sign-in didn’t finish.'); }
  }
  // Every team on any field, with its name, plus the Coaches app's teams.
  // The teams on the fields, by id: what the board's Add a coach picks from.
  let fieldTeams = {};
  async function allTeams(token) {
    const out = {}, onFields = {};
    Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {}).forEach(id => { out[id] = window.TEAM_REGISTRY.teams[id].name || id; });
    try {
      const fs = await A.loadFields();
      const lists = await Promise.all(Object.keys(fs || {}).map(f => window.dbGet(T.path.teams(f), token).catch(() => null)));
      lists.forEach(l => Object.keys(l || {}).forEach(id => { out[id] = (l[id] && l[id].name) || out[id] || id; onFields[id] = out[id]; }));
    } catch (e) {}
    fieldTeams = onFields;
    return out;
  }
  // A coach the board added by email (Add a coach, or the full Coaches
  // app's invites) gets their team the first time they sign in here with
  // that email. Same invites/{emailKey}/{teamId|board} records and rules
  // as js/access-control.js's redeemInvites, which this page doesn't load.
  const emailKey = e => String(e || '').trim().toLowerCase().replace(/\./g, ',');
  async function redeemInvites(user, ids, token) {
    if (!user || !user.uid || !user.email) return;
    const key = emailKey(user.email), list = ids.concat('board');
    const got = await Promise.all(list.map(id => window.dbGet(window.invitePath(key, id), token).catch(() => null)));
    for (let i = 0; i < list.length; i++) {
      const inv = got[i], id = list[i];
      if (!inv || !inv.role) continue;
      try {
        if (id === 'board') await window.dbPut(window.boardMemberPath(user.uid), true, token);
        else await window.dbPut(window.accessPath(id, user.uid), inv.role, token);
      } catch (e) { continue; } // left in place, tried again next sign-in
      window.dbUpdate({ [window.invitePath(key, id)]: null, [window.inviteByTeamPath(id, key)]: null }, token).catch(() => {});
    }
  }
  // Signed in with an account (emailed link or Google): who are they here?
  async function fromAccount(user) {
    window.__activeAuthMode = 'google';
    // Remember the sign-in, so someone waiting to be let in comes straight back.
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'account' })); } catch (e) {}
    app.innerHTML = '<div class="ssLoading">Signing you in…</div>';
    const token = await window.googleAuth.getIdToken();
    const teams = await allTeams(token), ids = Object.keys(teams);
    await redeemInvites(user, ids, token);
    const [isBoard, ...roles] = await Promise.all([window.dbGet(window.boardMemberPath(user.uid), token).catch(() => null)].concat(ids.map(id => window.dbGet(window.accessPath(id, user.uid), token).catch(() => null))));
    const coachOf = ids.filter((id, i) => roles[i] === 'coach'), famOf = familiesOn() ? ids.filter((id, i) => roles[i] === 'parent') : [];
    if (!familiesOn()) { keepCode(''); if (!isBoard && !coachOf.length) return coachesOnlyScreen(user); }
    const code = pendingCode();
    let joinTeam = '';
    if (code) {
      joinTeam = await window.dbGet(`joinCodes/${code}`, token).catch(() => null) || '';
      if (!joinTeam) { keepCode(''); if (!isBoard && !coachOf.length && !famOf.length) return codeAgainScreen(user, 'That team code didn’t work. Check it with your coach.'); }
      else if (coachOf.includes(joinTeam) || famOf.includes(joinTeam)) { keepCode(''); joinTeam = ''; }
    }
    if (joinTeam) return joinFlow(user, token, joinTeam, code, teams[joinTeam] || joinTeam);
    if (!isBoard && !coachOf.length && !famOf.length) {
      // Asked to join already? Show where that stands.
      const reqs = await Promise.all(ids.map(id => window.dbGet(`joinRequests/${id}/${user.uid}`, token).catch(() => null)));
      const i = reqs.findIndex(r => r && r.st);
      if (i >= 0) return reqs[i].st === 'pending' ? waitScreen(user, ids[i], teams[ids[i]], reqs[i]) : declinedScreen(user, teams[ids[i]], reqs[i]);
      return codeAgainScreen(user, '');
    }
    const teamId = coachOf[0] || famOf[0] || '';
    who = { teamId, isCoach: !!coachOf.length, isFamily: !coachOf.length && !!famOf.length, isBoard: !!isBoard, name: user.name || '', email: user.email || '', uid: user.uid, kind: 'account', teams: coachOf.concat(famOf) };
    start();
  }
  function codeAgainScreen(user, msg) {
    screen(`
        <h1>Enter your team code</h1>
        <p class="ssLead">You’re signed in as <b>${esc(user.email || user.name || '')}</b>. Type the code your coach gave you to join the team.</p>
        <label class="ssLabel" for="ssJoin">Team code</label>
        <input id="ssJoin" class="ssInput ssCodeInput" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC234">
        <button class="ssBtn ssBtnBig" data-go-join>Continue</button>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <button class="ssLink" data-signout>Sign out</button>`);
    const join = app.querySelector('#ssJoin');
    const go = () => { const c = cleanCode(join.value); if (!CODE_OK.test(c)) return codeAgainScreen(user, 'It’s six letters and numbers, like ABC234.'); keepCode(c); fromAccount(user); };
    app.querySelector('[data-go-join]').addEventListener('click', go);
    join.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    app.querySelector('[data-signout]').addEventListener('click', signOut);
  }
  // Step 3: who are you to the team?
  async function joinFlow(user, token, teamId, code, teamName) {
    const mine = await window.dbGet(`joinRequests/${teamId}/${user.uid}`, token).catch(() => null);
    if (mine && mine.st === 'pending') return waitScreen(user, teamId, teamName, mine);
    if (mine && mine.st === 'declined') return declinedScreen(user, teamName, mine);
    let rel = '';
    screen(`
        <h1>Join ${esc(teamName)}</h1>
        <p class="ssLead">Signed in as <b>${esc(user.email || '')}</b></p>
        <p class="ssLabel">I’m on the team as a</p>
        <div class="ssRels" role="radiogroup">${RELS.map(([k, w]) => `<button class="ssRel" role="radio" aria-checked="false" data-rel="${k}">${w}</button>`).join('')}</div>
        <label class="ssLabel" for="ssName">Your name</label>
        <input id="ssName" class="ssInput" autocomplete="name" maxlength="60" value="${esc(user.name && user.name !== user.email ? user.name : '')}">
        <div data-player-wrap hidden><label class="ssLabel" for="ssPlayer">Player’s first name</label>
        <input id="ssPlayer" class="ssInput" autocomplete="off" maxlength="60" placeholder="So the coach knows who you’re with"></div>
        <button class="ssBtn ssBtnBig" data-join-send>Ask to join</button>
        <p class="ssErr" role="alert"></p>
        <p class="ssMuted ssSmall">The team’s coach lets you in. Then you’ll see the schedule, the team’s calendar and updates.</p>
        <button class="ssLink" data-signout>Not you? Sign out</button>`);
    app.querySelectorAll('[data-rel]').forEach(b => b.addEventListener('click', () => {
      rel = b.dataset.rel;
      app.querySelectorAll('[data-rel]').forEach(x => { x.classList.toggle('ssRelOn', x === b); x.setAttribute('aria-checked', x === b); });
      app.querySelector('[data-player-wrap]').hidden = !(rel === 'parent' || rel === 'family');
    }));
    app.querySelector('[data-signout]').addEventListener('click', signOut);
    app.querySelector('[data-join-send]').addEventListener('click', async e => {
      const err = app.querySelector('.ssErr'), name = app.querySelector('#ssName').value.trim(), player = app.querySelector('#ssPlayer').value.trim();
      if (!rel) { err.textContent = 'Tap Coach, Player, Parent or Family.'; return; }
      if (!name) { err.textContent = 'Type your name so the coach knows who’s asking.'; return; }
      const rec = { name: name.slice(0, 60), email: String(user.email || '').slice(0, 120), code, st: 'pending', at: Date.now(), rel };
      if (player && (rel === 'parent' || rel === 'family')) rec.player = player.slice(0, 60);
      e.target.disabled = true;
      try { await window.dbPut(`joinRequests/${teamId}/${user.uid}`, rec, token); }
      catch (x) { e.target.disabled = false; err.textContent = 'That didn’t go through. Check your connection and try again.'; return; }
      keepCode('');
      waitScreen(user, teamId, teamName, rec);
    });
  }
  function waitScreen(user, teamId, teamName, rec) {
    screen(`
        <h1>Almost in</h1>
        <p class="ssLead">You asked to join <b>${esc(teamName || teamId)}</b> as a ${esc(relWord(rec.rel).toLowerCase())}. The coach lets you in, and this page opens your team’s schedule as soon as they do.</p>
        <button class="ssBtn ssBtnBig" data-again>Check again</button>
        <button class="ssLink" data-signout>Sign out</button>`);
    app.querySelector('[data-again]').addEventListener('click', () => fromAccount(user));
    app.querySelector('[data-signout]').addEventListener('click', signOut);
    // Look every 20 seconds while this screen is up.
    const look = async () => {
      if (!app.querySelector('[data-again]')) return;
      const got = await window.dbGet(window.accessPath(teamId, user.uid)).catch(() => null);
      if (got) return fromAccount(user);
      waitTimer = setTimeout(look, 20000);
    };
    clearTimeout(waitTimer); waitTimer = setTimeout(look, 20000);
  }
  function declinedScreen(user, teamName, rec) {
    screen(`
        <h1>Not let in yet</h1>
        <p class="ssLead">The coach of ${esc(teamName || 'the team')} didn’t let this account in${rec.why ? `: “${esc(rec.why)}”` : '.'} Talk to the coach, or try a different email.</p>
        <button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button>`);
    app.querySelector('[data-signout]').addEventListener('click', signOut);
  }
  async function signOut() {
    liveStop();
    if (window.ScheduleAlerts) await window.ScheduleAlerts.forget();
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    if (who && who.kind !== 'coach' && window.googleAuth) window.googleAuth.signOut();
    else if (!who && window.googleAuth) { try { window.googleAuth.signOut(); } catch (e) {} }
    if (window.signOutOfGate) window.signOutOfGate();
    who = null; st = null; tourChecked = false; view = { tab: 'home', monday: null, fieldId: '', actAs: '' };
    signInScreen();
  }

  /* ---------- Load and draw ---------- */
  async function start() {
    app.innerHTML = '<div class="ssLoading">Loading the schedule…</div>';
    try {
      fields = await A.loadFields();
      const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
      if (!view.fieldId || !live.includes(view.fieldId)) {
        // A coach opens on their own team's field.
        let home = '';
        if (who.teamId) {
          const teamsOn = await Promise.all(live.map(id => window.dbGet(T.path.teams(id)).catch(() => null)));
          home = live.find((id, i) => teamsOn[i] && teamsOn[i][who.teamId]) || '';
        }
        view.fieldId = home || live[0] || 'fitz-softball';
      }
      await reload();
    } catch (e) {
      app.innerHTML = `<div class="ssLoading">Couldn’t load the schedule. <button class="ssBtn" data-retry>Try again</button></div>`;
      app.querySelector('[data-retry]').addEventListener('click', start);
    }
  }
  async function reload() {
    st = await A.loadField(view.fieldId);
    features = (await window.dbGet(FEATURES).catch(() => null)) || {};
    const m = me(), mt = myTeam();
    const got = await Promise.all([
      m ? A.loadInbox(m) : {},
      m && familiesOn() ? window.dbGet(`joinRequests/${m}`).catch(() => null) : null,
      m && familiesOn() ? window.dbGet(`joinCodesByTeam/${m}`).catch(() => null) : null,
      mt && feedOn() ? window.dbGet(`teamFeed/${mt}/posts`).catch(() => null) : null,
      who.isBoard ? A.loadInbox(A.LEAGUE_INBOX) : {},
      mt && familiesOn() ? window.dbGet(window.teamPath ? window.teamPath(mt, 'roster') : `teams/${mt}/roster`).catch(() => null) : null,
    ]);
    roster = (Array.isArray(got[5]) ? got[5] : Object.values(got[5] || {})).filter(x => x && x.name);
    leagueBox = got[4] || {};
    inbox = got[0] || {};
    joins = Object.keys(got[1] || {}).map(uid => Object.assign({ uid }, got[1][uid])).filter(r => r.st === 'pending').sort((a, b) => (a.at || 0) - (b.at || 0));
    teamCode = got[2] || '';
    posts = got[3] || {};
    boardFeed = null;
    if (mt && feedOn()) await loadFeed(mt, !!(m === mt || who.isBoard)); else feed = { likes: {}, comments: {}, queue: {}, mine: [] };
    if (!view.monday) {
      const s = st.settings, t = today();
      view.monday = T.mondayOf(t < s.seasonStart ? s.seasonStart : (t > s.seasonEnd ? s.seasonEnd : t));
    }
    if (!['home', 'events', 'week', 'chat', 'more'].includes(view.tab) || (view.tab === 'chat' && !chatOn())) view.tab = 'home';
    draw();
    liveStart();
  }

  function draw() {
    const m = me(), mt = myTeam();
    const reqs = Object.entries(st.requests || {});
    const toAnswer = m ? reqs.filter(([, r]) => r && r.st === 'pending' && r.to === m) : [];
    const toOk = who.isBoard ? reqs.filter(([, r]) => r && r.st === 'agreed') : [];
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length + (who.isBoard ? Object.values(leagueBox).filter(n => n && !n.read && n.kind !== 'sent').length : 0);
    const badge = toAnswer.length + toOk.length + unread;
    const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const teamIds = Object.keys(st.teams);
    // A coach sees three tabs (Nathan, Dec 15: like the Sponsors app's
    // Callouts): Schedule, a month calendar of their field, Requests and
    // More. The team page and events list return when families are on.
    // Coaches and the board see three tabs (Nathan, Dec 15): Schedule (the
    // field's week, with its Open + times), Requests and More. The team
    // page and events list come back when families are switched on.
    const slim = !familiesOn() && (!!m || who.isBoard);
    if (slim && !['week', 'chat', 'more'].includes(view.tab)) view.tab = 'week';
    const tabs = slim ? `${tabBtn('week', 'Schedule')}${tabBtn('chat', 'Requests', badge)}${tabBtn('more', 'More')}`
      : `${tabBtn('home', mt ? 'Team' : 'Home', m ? joins.length : 0)}${tabBtn('events', 'Events')}${tabBtn('week', 'Field')}${chatOn() ? tabBtn('chat', 'Requests', badge) : ''}${tabBtn('more', 'More')}`;
    const main = { home: homeHtml, events: eventsHtml, week: slim ? slimWeekHtml : weekHtml, chat: chatHtml, more: moreHtml }[view.tab] || homeHtml;
    // No team bar at the top (Nathan, Dec 9: he didn't like it stuck up
    // there while scrolling): the team's name is in the home banner. The
    // header keeps only the board's field and team pickers, and the tabs
    // on a wide screen. The board moves field to field with the field
    // chips and has no team picker here (Nathan, Dec 9: the board goes
    // from field to field and sees what's on each one's calendar; it
    // picks a team only when it books an open time for one). A coach or
    // family with a team sees only that
    // team's field; the field chips are for the board and someone with
    // no team yet.
    const extras = (live.length > 1 && (who.isBoard || !mt)) || who.isBoard;
    // A computer gets its own layout (Nathan, Dec 16: "a lot of people
    // who do this on their computer ... big calendar windows ... and side
    // panels"): the tabs and field picker down the left, the week or month
    // filling the middle, and the picked day's times on the right. The
    // phone layout below is untouched.
    watchWidth();
    deskOn = slim && wideNow();
    app.classList.toggle('ssDesk', deskOn);
    // The Schedule screen fills the phone, so the tabs sit at the bottom.
    app.classList.toggle('ssFill', !deskOn && slim && view.tab === 'week');
    const fieldSel = live.length > 1 && (who.isBoard || !mt) ? `<label class="ssFieldSel"><span class="ssSr">Field</span><select data-fieldsel aria-label="Field">${live.map(id => `<option value="${esc(id)}" ${id === view.fieldId ? 'selected' : ''}>${esc(fields[id].name)}</option>`).join('')}</select></label>` : '';
    const brand = '<div class="ssBrand"><span class="ssBrandMark"><img src="assets/images/lybs-icon.png" alt="" width="30" height="30"></span><b>LYBS Practice Schedule</b></div>';
    if (deskOn) {
      if (view.tab === 'week') deskDay();
      const mainHtml = main(m, toAnswer, toOk), panel = view.tab === 'week';
      app.innerHTML = `${brand}
        <div class="ssDeskGrid ${panel ? '' : 'ssDeskNoPanel'}">
          <aside class="ssSide" aria-label="Sections">${fieldSel}<nav class="ssTabs ssTabsSide" role="tablist">${tabs}</nav>${keyHtml(m)}</aside>
          <main class="ssMain ssMain-${esc(view.tab)}">${mainHtml}</main>
          ${panel ? `<aside class="ssPanel" aria-label="This week">${wkModeNow() === 'month' ? `<section class="ssPanelDay">${dayPanelHtml()}</section>` : ''}${sideHtml(m, toAnswer.length + toOk.length)}</aside>` : ''}
        </div>`;
      wire();
      installNudge(true);
      tourMaybe();
      return;
    }
    // Brand strip with the knight helmet and the app's name (Nathan,
    // Dec 15: "it needs a header bar with the knight helmet and the app
    // title at the top strip"). Not sticky: it scrolls away with the page.
    app.innerHTML = `
      ${brand}
      <header class="ssTop ${extras ? '' : 'ssTopBare'}">
        ${fieldSel}
        <nav class="ssTabs ssTabsTop" role="tablist">${tabs}</nav>
      </header>
      <main class="ssMain ssMain-${esc(view.tab)}">${main(m, toAnswer, toOk)}</main>
      <nav class="ssTabs ssTabsBottom" aria-label="Sections">${tabs}</nav>`;
    wire();
    installNudge(true);
    tourMaybe();
  }
  /* ---------- Computer layout (Dec 16) ---------- */
  const wideMq = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
  // Wide window, and the page itself wide too (a page squeezed into a
  // phone-sized box stays the phone layout).
  const wideNow = () => !!(wideMq && wideMq.matches) && !(app.clientWidth && app.clientWidth < 1000);
  let deskOn = false;
  {
    const redraw = () => { if (who && st && app.querySelector('.ssMain') && wideNow() !== deskOn) draw(); };
    if (wideMq) { if (wideMq.addEventListener) wideMq.addEventListener('change', redraw); else if (wideMq.addListener) wideMq.addListener(redraw); }
    const ro = window.ResizeObserver ? new ResizeObserver(redraw) : null;
    var watchWidth = () => { if (ro && app && app.__ssRo !== ro) { app.__ssRo = ro; try { ro.observe(app); } catch (e) {} } };
  }
  function wkModeNow() {
    if (!view.wkMode) { try { view.wkMode = localStorage.getItem('lybsScheduleWkMode') === 'month' ? 'month' : 'week'; } catch (e) { view.wkMode = 'week'; } }
    if (view.wkMode === 'month' && !view.month) view.month = ymOf(view.monday);
    return view.wkMode;
  }
  // The day shown in the right panel: the one picked, else today when it's
  // on screen, else the first day on screen.
  function deskDay() {
    const month = wkModeNow() === 'month';
    if (!month) return;
    const shown = d => d && (month ? ymOf(d) === view.month : T.weekDates(view.monday).includes(d));
    if (!shown(view.day)) view.day = shown(today()) ? today() : (month ? `${view.month}-01` : view.monday);
  }
  function dayPanelHtml() {
    const d = view.day;
    return `<div class="ssPanelTop"><button class="ssArrow ssArrowSm" data-pstep="-1" aria-label="Previous day">‹</button><h2>${esc(dayLong(d))}</h2><button class="ssArrow ssArrowSm" data-pstep="1" aria-label="Next day">›</button></div>${dayBodyHtml(d)}`;
  }
  // Left side under the tabs: a key, then what's next (a coach: their
  // team; the board: the whole field), each a click to its details.
  // The right side: how the week stands, what needs them, what's next.
  function sideHtml(m, waiting) {
    if (opensCache && opensCache.f !== view.fieldId) { opensCache = null; view.opensOpen = false; }
    const t = today(), cap = Number(st.settings.practicesPerWeek) || 0, s = st.settings;
    const mon = view.monday || T.mondayOf(t), days = T.weekDates(mon);
    let open = 0, booked = 0;
    days.forEach(d => {
      const p = dayParts(d);
      if (d < t || p.closed || d < s.seasonStart || d > s.seasonEnd) return;
      p.blocks.forEach(b => { const x = T.slotAt(st.slots, `${d}/${b.start}`); if (x) booked++; else if ((b.kinds || []).includes('practice')) open++; });
    });
    const label = view.wkMode === 'month' ? 'This week' : (mon === T.mondayOf(t) ? 'This week' : `Week of ${MONTHS[parse(mon).getMonth()]} ${parse(mon).getDate()}`);
    const n = m ? T.practiceCount(st.slots, m, mon) : 0;
    const head = m && cap
      ? `<p class="ssSumBig"><b>${n}</b> of ${cap} practices booked</p><div class="ssMeter" role="img" aria-label="${n} of ${cap}"><i style="width:${Math.min(100, Math.round(100 * n / cap))}%"></i></div><button class="ssSumOpen ${view.opensOpen ? 'ssSumOpenOn' : ''}" data-opens aria-expanded="${!!view.opensOpen}"><span>${open ? `<b>${open}</b> open ${open === 1 ? 'time' : 'times'} on this field` : 'No open times left on this field'}</span><span class="ssSumGo">${view.opensOpen ? 'Hide open times' : (open ? 'See all open times' : 'Open times on other fields')} <i aria-hidden="true">${view.opensOpen ? '▴' : '▾'}</i></span></button>${opensHtml()}`
      : `<div class="ssSumNums"><span><b>${booked}</b>booked</span><button data-opens aria-expanded="${!!view.opensOpen}" class="${view.opensOpen ? 'ssSumOpenOn' : ''}"><b>${open}</b>open ${view.opensOpen ? '▴' : '▾'}</button></div>${opensHtml()}`;
    const up = [];
    Object.keys(st.slots || {}).filter(d => d >= t).sort().some(d => {
      T.flatSlots({ [d]: st.slots[d] || {} }).filter(e => !m || T.involves(e, m)).sort((a2, b2) => a2.time.localeCompare(b2.time)).forEach(e => up.push(e));
      return up.length >= 5;
    });
    const line = e => {
      const game = e.kind === 'game', x = parse(e.date), opp = e.oppTeam ? short(e.oppTeam) : (e.opp || 'TBD');
      const what = game ? (m ? `Game ${e.team === m ? 'vs' : '@'} ${e.team === m ? opp : short(e.team)}` : `${short(e.team)} v ${opp}`) : (m ? 'Practice' : `${short(e.team)} practice`);
      return `<li><button class="${game ? 'ssUpG' : 'ssUpP'}" data-ev="${esc(e.key)}"><span class="ssUpDate"><small>${DAY_SHORT[x.getDay()]}</small><b>${x.getDate()}</b></span><span class="ssUpText"><b>${esc(what)}</b><small>${MONTHS[x.getMonth()]} ${x.getDate()} · ${esc(T.shortTime(e.time))}</small></span></button></li>`;
    };
    return `<section class="ssSum"><h3>${esc(label)}${m ? ` · ${esc(tname(m))}` : ''}</h3>${head}</section>
      ${waiting ? `<button class="ssSumAsk" data-tab="chat"><b>${waiting}</b> ${waiting === 1 ? 'request needs' : 'requests need'} you <span aria-hidden="true">›</span></button>` : ''}
      <section class="ssSum"><h3>Coming up</h3>${up.length ? `<ul class="ssUp">${up.slice(0, 5).map(line).join('')}</ul>` : '<p class="ssMuted">Nothing booked yet.</p>'}</section>`;
  }
  function keyHtml(m) {
    return `<div class="ssDKey" aria-label="Key"><span><i class="ssDKeyP"></i>${m ? 'Your practice' : 'Practice'}</span>${m ? '<span><i class="ssDKeyX"></i>Other team</span>' : ''}<span><i class="ssDKeyG"></i>Game</span><span><i class="ssDKeyO"></i>Open to book</span></div>`;
  }
  /* Every open practice time this week, field by field (Nathan, Dec 16:
     "press it and see those openings, like what times they are, what
     fields they are"). A coach sees the fields their team plays on. */
  function openTimesIn(state, days) {
    const s = state.settings, t = today(), out = [];
    days.forEach(d => {
      if (d < t || d < s.seasonStart || d > s.seasonEnd || T.closedWhy(s, d)) return;
      T.blocksFor(s, d).forEach(b => {
        if (!(b.kinds || []).includes('practice') || T.slotAt(state.slots, `${d}/${b.start}`)) return;
        out.push({ date: d, start: b.start, end: b.end });
      });
    });
    return out;
  }
  // Nathan, Dec 16: no pop-up; tap the count and the list opens right
  // there in the column, tap again and it folds away.
  let opensCache = null; // { states: {fieldId: state}, at }
  async function toggleOpens() {
    view.opensOpen = !view.opensOpen;
    if (view.opensOpen && !opensCache) {
      draw();
      const ids = Object.keys(fields).filter(id => fields[id].live && id !== view.fieldId);
      try { const got = await Promise.all(ids.map(id => A.loadField(id))); opensCache = { f: view.fieldId, states: {} }; ids.forEach((id, i) => { opensCache.states[id] = got[i]; }); }
      catch (e) { view.opensOpen = false; window.showToast('The fields didn’t load. Try again.'); }
    }
    draw();
  }
  function opensHtml() {
    if (!view.opensOpen) return '';
    if (!opensCache) return '<div class="ssOpens"><p class="ssMuted">Getting every field’s open times…</p></div>';
    const m = me(), t = today(), mon = view.monday || T.mondayOf(t), days = T.weekDates(mon);
    const order = id => (id === view.fieldId ? -1 : (fields[id].order || 99));
    const groups = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => order(a) - order(b))
      .map(id => ({ id, name: fields[id].name, state: id === view.fieldId ? st : opensCache.states[id] }))
      .filter(g => g.state && (!m || (g.state.teams || {})[m]))
      .map(g => Object.assign(g, { list: openTimesIn(g.state, days) }))
      .filter(g => g.list.length);
    if (!groups.length) return `<div class="ssOpens"><p class="ssMuted">Nothing is open this week${m ? ` on the fields ${esc(tname(m))} plays on` : ''}.</p></div>`;
    const row = (g, o) => { const x = parse(o.date); return `<li><button class="ssOpenRow" data-opengo="${esc(g.id)}|${esc(o.date)}"><span class="ssUpDate"><small>${DAY_SHORT[x.getDay()]}</small><b>${x.getDate()}</b></span><span class="ssOpenWhen"><b>${esc(o.end !== o.start ? range(o.start, o.end) : T.fmtTime(o.start))}</b><small>${esc(g.name)}</small></span></button></li>`; };
    return `<div class="ssOpens">${groups.map(g => `<h4>${esc(g.name)} <span>${g.list.length} open</span></h4><ul class="ssUp">${g.list.map(o => row(g, o)).join('')}</ul>`).join('')}</div>`;
  }
  async function goToOpen(fid, d) {
    view.tab = 'week'; view.day = d; view.monday = T.mondayOf(d); view.month = ymOf(d);
    if (fid !== view.fieldId) { view.fieldId = fid; view.actAs = ''; opensCache = null; view.opensOpen = false; await reload(); view.day = d; view.monday = T.mondayOf(d); view.month = ymOf(d); }
    draw();
    const r = app.querySelector(`[data-dday="${d}"]`); if (r) r.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function tabBtn(id, label, n) {
    return `<button role="tab" class="ssTab ${view.tab === id ? 'ssTabOn' : ''}" aria-selected="${view.tab === id}" data-tab="${id}"><svg class="ssTabIcon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id === 'week' ? 'field' : id]}</svg><span class="ssTabLabel">${label}${n ? ` <span class="ssBadge">${n}</span>` : ''}</span></button>`;
  }

  /* ---------- Schedule: the whole week on one row ----------
     Seven columns, Monday to Sunday, one row per start time, so the
     field's week reads at a glance (and on a phone too). Tap a time to
     book it, change it or ask for it; tap a day for its details below. */
  function dayParts(d) {
    const s = st.settings;
    const closed = d >= s.seasonStart && d <= s.seasonEnd ? T.closedWhy(s, d) : '';
    const blocks = closed ? T.blocksFor(Object.assign({}, s, { blackouts: [], closedDays: [] }), d) : T.blocksFor(s, d);
    const extra = T.flatSlots({ [d]: st.slots[d] || {} }).filter(x => !blocks.some(b => b.start === x.time));
    return { closed, blocks, extra };
  }
  const short = id => T.shortName(st, id);
  const teamColor = id => (st.teams[id] && st.teams[id].color) || '#7E8284';
  /* ---------- The Schedule screen, one phone screen (Nathan, Dec 15) ----------
     "its way too busy you shouldn't scroll down through 3 sections." So
     the screen is the week and nothing else: week arrows, then seven day
     rows. Each row shows the times that matter to the person (a coach:
     their own team; the board: every team) and "Open + n" for the field's
     free practice times. Everything else is one tap away in the day's
     sheet: the open times to book, other teams' times to ask about, and
     the weekly limit. No key, no totals, no helper text. */
  // Week | Month (Nathan, Dec 15: "I need the month view as well"). The
  // month is a small calendar: per day, a dot per booked time (feather
  // blue practices, navy games) and how many spots are open; tap a day
  // for the same sheet as the week.
  const ymOf = d => d.slice(0, 7);
  const ymAdd = (ym, n) => { const x = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + n, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  function dayLook(d, m) {
    const s = st.settings, t = today(), p = dayParts(d), past = d < t, inSeason = d >= s.seasonStart && d <= s.seasonEnd;
    const list = T.flatSlots({ [d]: st.slots[d] || {} }).filter(e => !m || T.involves(e, m)).sort((a, b) => a.time.localeCompare(b.time));
    const open = inSeason && !past && !p.closed ? p.blocks.filter(b => (b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)).length : 0;
    return { p, past, inSeason, list, open };
  }
  const wkToggle = mode => `<div class="ssWkSeg" role="group" aria-label="Show"><button data-wkmode="week" class="${mode === 'week' ? 'ssWkSegOn' : ''}" aria-pressed="${mode === 'week'}">Week</button><button data-wkmode="month" class="${mode === 'month' ? 'ssWkSegOn' : ''}" aria-pressed="${mode === 'month'}">Month</button></div>`;
  function slimMonthHtml(m) {
    const t = today();
    if (!view.month) view.month = ymOf(view.monday);
    const first = parse(`${view.month}-01`), lead = (first.getDay() + 6) % 7;
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span class="ssMoCell ssMoOut"></span>';
    for (let i = 1; i <= n; i++) {
      const d = `${view.month}-${String(i).padStart(2, '0')}`, x = dayLook(d, m);
      // Like a phone calendar (Nathan, Dec 15): a small bar per booked
      // time with its start and team, two at most, then "+n more". A
      // coach sees their own team by name and anyone else's as Booked.
      const all = T.flatSlots({ [d]: st.slots[d] || {} }).sort((a, b) => (m ? (T.involves(b, m) - T.involves(a, m)) : 0) || a.time.localeCompare(b.time));
      const bar = e => {
        const game = e.kind === 'game', own = !m || T.involves(e, m), opp = e.oppTeam ? short(e.oppTeam) : (e.opp || 'TBD');
        const who2 = !own ? 'Booked' : game ? (m ? `${e.team === m ? 'vs' : '@'} ${e.team === m ? opp : short(e.team)}` : `${short(e.team)} v ${opp}`) : (m ? 'Practice' : short(e.team));
        return `<i class="ssMoBar ${!own ? 'ssMoX' : game ? 'ssMoG' : 'ssMoP'}"><b>${esc(T.shortTime(e.time).replace(/p$/, ''))}</b>${esc(who2)}</i>`;
      };
      const fit = deskOn ? 4 : 2;
      const dots = all.slice(0, fit).map(bar).join('') + (all.length > fit ? `<i class="ssMoMore">+${all.length - fit} more</i>` : '');
      const tap = x.inSeason && (x.p.blocks.length || all.length);
      const dim = !all.length && (!x.inSeason || !x.p.blocks.length || x.p.closed);
      const say = `${dayLong(d)}${all.length ? `, ${all.length} booked` : ''}${x.open ? `, ${x.open} open` : ''}${x.p.closed && x.inSeason ? ', closed' : ''}`;
      cells += `<${tap ? `button data-wkday="${d}"` : 'span'} class="ssMoCell ${d === t ? 'ssMoToday' : ''} ${deskOn && d === view.day ? 'ssMoSel' : ''} ${x.past ? 'ssMoPast' : ''} ${dim ? 'ssMoDim' : ''}" aria-label="${esc(say)}"><b>${i}</b><span class="ssMoBars">${dots}</span>${x.open ? `<em>${x.open} open</em>` : ''}</${tap ? 'button' : 'span'}>`;
    }
    return `<div class="ssWkNav">
        <button class="ssArrow" data-wkmonth="-1" aria-label="Previous month">‹</button>
        <div class="ssWkLabel">${esc(MONTHS_LONG[first.getMonth()])}${view.month !== ymOf(t) ? ' <button class="ssLink" data-wktoday>Today</button>' : ''}</div>
        <button class="ssArrow" data-wkmonth="1" aria-label="Next month">›</button>
        ${wkToggle('month')}
      </div>
      <div class="ssMo" style="--weeks:${Math.ceil((lead + n) / 7)}">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="ssMoDow">${w}</span>`).join('')}${cells}</div>`;
  }
  function slimWeekHtml(m) {
    if (wkModeNow() === 'month') return slimMonthHtml(m);
    if (deskOn) return deskWeekHtml(m);
    const s = st.settings, t = today(), days = T.weekDates(view.monday), end = T.addDays(view.monday, 6);
    const rows = days.map(d => {
      const x = parse(d), p = dayParts(d), past = d < t, inSeason = d >= s.seasonStart && d <= s.seasonEnd;
      const list = T.flatSlots({ [d]: st.slots[d] || {} }).filter(e => !m || T.involves(e, m)).sort((a, b) => a.time.localeCompare(b.time));
      const open = inSeason && !past && !p.closed ? p.blocks.filter(b => (b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)).length : 0;
      const chips = list.map(e => {
        const game = e.kind === 'game', opp = e.oppTeam ? short(e.oppTeam) : (e.opp || 'TBD');
        const text = game ? (m ? `Game ${e.team === m ? 'vs' : '@'} ${e.team === m ? opp : short(e.team)}` : `${short(e.team)} v ${opp}`) : (m ? 'Practice' : short(e.team));
        const act = m ? `data-ev="${esc(e.key)}"` : (game ? `data-ev="${esc(e.key)}"` : (past ? `data-ev="${esc(e.key)}"` : `data-mine="${esc(e.key)}"`));
        return `<button class="ssWkChip ${game ? 'ssWkGame' : (m ? 'ssWkMine' : 'ssWkPrac')}" ${act}><b>${esc(T.shortTime(e.time))}</b> ${esc(text)}</button>`;
      }).join('');
      const tail = p.closed && inSeason ? `<span class="ssWkNote">${esc(p.closed)}</span>`
        : !inSeason ? (list.length ? '' : '<span class="ssWkNote">No field time</span>')
        : open ? `<button class="ssWkOpen" data-wkday="${d}">Open + ${open}</button>`
        : (!list.length && !past && p.blocks.length ? '<span class="ssWkNote">Full</span>' : '');
      const tap = inSeason && (p.blocks.length || list.length);
      return `<div class="ssWkRow ${d === t ? 'ssWkToday' : ''} ${deskOn && d === view.day ? 'ssWkSel' : ''} ${past ? 'ssWkPast' : ''} ${!list.length && (!inSeason || !p.blocks.length || p.closed) ? 'ssWkDim' : ''}">
        <${tap ? `button data-wkday="${d}"` : 'div'} class="ssWkDay" aria-label="${esc(dayLong(d))}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b></${tap ? 'button' : 'div'}>
        <div class="ssWkItems">${chips}${tail}</div></div>`;
    }).join('');
    return `<div class="ssWkNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWkLabel">${esc(MONTHS[parse(view.monday).getMonth()])} ${parse(view.monday).getDate()} – ${parse(end).getMonth() !== parse(view.monday).getMonth() ? esc(MONTHS[parse(end).getMonth()]) + ' ' : ''}${parse(end).getDate()}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>Today</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
        ${wkToggle('week')}
      </div>
      <div class="ssWk">${rows}</div>`;
  }
  // On a computer the week runs top to bottom (Nathan, Dec 16: "would
  // have the dates listed top to bottom to provide space to view
  // details"): one row per day with every time on the field as a card,
  // its button right on it, so nothing hides behind a tap.
  function deskWeekHtml(m) {
    const s = st.settings, t = today(), days = T.weekDates(view.monday), end = T.addDays(view.monday, 6);
    const rows = days.map(d => {
      const x = parse(d), p = dayParts(d), past = d < t, inSeason = d >= s.seasonStart && d <= s.seasonEnd;
      const cards = inSeason ? p.blocks.map(b => rowHtml(d, b, T.slotAt(st.slots, `${d}/${b.start}`), p.closed, m, t))
        .concat(p.extra.map(e => rowHtml(d, { start: e.time, end: e.time, kinds: [] }, e, '', m, t))) : [];
      const note = !inSeason ? 'No field time this week' : p.closed ? (p.blocks.length ? '' : p.closed) : (!p.blocks.length && !p.extra.length ? 'No field time' : '');
      return `<section data-dday="${d}" class="ssDRow ${d === t ? 'ssDToday' : ''} ${d === view.day ? 'ssDPick' : ''} ${past ? 'ssDPast' : ''} ${!cards.length ? 'ssDEmpty' : ''}">
        <div class="ssDDate"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b>${d === t ? '<em>Today</em>' : ''}</div>
        <div class="ssDCards">${p.closed && inSeason && p.blocks.length ? `<p class="ssDNote ssDClosed">${esc(p.closed)}</p>` : ''}${cards.join('')}${note ? `<p class="ssDNote">${esc(note)}</p>` : ''}</div>
      </section>`;
    }).join('');
    return `<div class="ssWkNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWkLabel">${esc(MONTHS_LONG[parse(view.monday).getMonth()])} ${parse(view.monday).getDate()} – ${parse(end).getMonth() !== parse(view.monday).getMonth() ? esc(MONTHS_LONG[parse(end).getMonth()]) + ' ' : ''}${parse(end).getDate()}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>Today</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
        ${wkToggle('week')}
      </div>
      <div class="ssDWeek">${rows}</div>`;
  }
  // The day's sheet: every time on the field that day, with its button.
  function dayBodyHtml(d) {
    const m = me(), t = today(), p = dayParts(d), cap = Number(st.settings.practicesPerWeek) || 0;
    const n = m ? T.practiceCount(st.slots, m, T.mondayOf(d)) : 0;
    const rows = p.blocks.map(b => rowHtml(d, b, T.slotAt(st.slots, `${d}/${b.start}`), p.closed, m, t))
      .concat(p.extra.map(e => rowHtml(d, { start: e.time, end: e.time, kinds: [] }, e, '', m, t))).join('');
    return `<p class="ssMuted">${esc(fields[view.fieldId] ? fields[view.fieldId].name : '')}${m && cap ? ` · ${esc(tname(m))}: ${n} of ${cap} practices that week` : ''}</p>
      ${p.closed ? `<p class="ssWkWarn">${esc(p.closed)}</p>` : ''}
      <div class="ssWkRows">${rows || '<p class="ssMuted">No field time this day.</p>'}</div>`;
  }
  function openWeekDay(d) {
    sheet(`<div class="ssSheetTop"><h2>${esc(dayLong(d))}</h2><button class="ssX" data-close aria-label="Close">×</button></div>${dayBodyHtml(d)}`,
    (el, close) => {
      const go = (attr, fn) => el.querySelectorAll(`[${attr}]`).forEach(b => b.addEventListener('click', () => { const v = b.getAttribute(attr); close(); fn(v); }));
      go('data-book', openBook); go('data-ask', openAsk); go('data-ev', openEvent); go('data-mine', openMine);
    });
  }
  function weekHtml(m, toAnswer) {
    const s = st.settings, t = today(), days = T.weekDates(view.monday), mt = myTeam();
    const cap = Number(s.practicesPerWeek) || 0, mine = mt ? T.practiceCount(st.slots, mt, view.monday) : 0;
    const parts = days.map(dayParts);
    const times = Array.from(new Set(parts.flatMap(p => p.blocks.map(b => b.start).concat(p.extra.map(x => x.time))))).sort();
    if (!view.day || !days.includes(view.day)) view.day = days.includes(t) ? t : (days.find((d, i) => parts[i].blocks.length) || days[0]);
    // How many times each day the person could book (Nathan, Dec 15: "say
    // a number with it on how many available spots").
    const openN = days.map((d, i) => { const p = parts[i]; if (p.closed || d < t) return 0; return p.blocks.filter(b => (b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`) && (!m || T.canBook(st, m, `${d}/${b.start}`, 'practice', t).ok)).length; });
    const weekOpen = openN.reduce((a, n) => a + n, 0);
    const head = days.map((d, i) => { const x = parse(d); return `<button class="ssGD ${d === t ? 'ssGToday' : ''} ${d === view.day ? 'ssGSel' : ''}" data-day="${d}" aria-label="${esc(dayLong(d))}, ${openN[i]} open"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b><em class="ssGOpenN ${openN[i] ? '' : 'ssGOpen0'}">${openN[i] ? `${openN[i]} open` : '–'}</em></button>`; }).join('');
    const rows = times.map(time => `<div class="ssGT">${esc(T.shortTime(time))}</div>` + days.map((d, i) => cellHtml(d, time, parts[i], m, t)).join('')).join('');
    const end = T.addDays(view.monday, 6);
    const mode = view.mode || (view.mode = savedMode());
    const strip = days.map((d, i) => {
      const x = parse(d), p = parts[i];
      let open = 0, mineN = 0, game = false;
      p.blocks.map(b => b.start).concat(p.extra.map(e => e.time)).forEach(time => {
        const sl = T.slotAt(st.slots, `${d}/${time}`), b = p.blocks.find(z => z.start === time);
        if (sl) { if (mt && T.involves(sl, mt)) mineN++; if (sl.kind === 'game') game = true; }
        else if (b && !p.closed && d >= t && (b.kinds || []).includes('practice')) open++;
      });
      const say = [dayLong(d), p.closed ? 'field closed' : `${open} open`, mineN ? (m ? 'your team is on' : `${tname(mt)} is on`) : '', game ? 'a game' : ''].filter(Boolean).join(', ');
      return `<button class="ssSD ${d === t ? 'ssSDToday' : ''} ${d === view.day ? 'ssSDSel' : ''} ${d < t ? 'ssSDPast' : ''} ${p.closed ? 'ssSDClosed' : ''}" data-day="${d}" aria-label="${esc(say)}" aria-pressed="${d === view.day}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b><i class="ssDots">${mineN ? '<em class="ssDotMine"></em>' : ''}${game ? '<em class="ssDotGame"></em>' : ''}</i>${openN[i] ? `<em class="ssSDOpenN">${openN[i]} open</em>` : ''}</button>`;
    }).join('');
    const dp = parts[days.indexOf(view.day)];
    const detail = dp.blocks.map(b => rowHtml(view.day, b, T.slotAt(st.slots, `${view.day}/${b.start}`), dp.closed, m, t))
      .concat(dp.extra.map(x => rowHtml(view.day, { start: x.time, end: x.time, kinds: [] }, x, '', m, t)));
    return `
      ${toAnswer.length ? `<button class="ssAlert" data-chatgo="coaches">${esc(tname(toAnswer[0][1].from))} asked for one of your times. Tap to answer.</button>` : ''}
      ${who.isBoard && !m ? '<p class="ssHint">Tap an open time to book it for a team.</p>' : ''}
      <div class="ssPlace"><b>${esc(fields[view.fieldId] ? fields[view.fieldId].name : 'Field')}</b> <span class="ssLiveDot" title="Changes show up here as they happen">Live</span></div>
      <div class="ssWeekNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWeekLabel">${esc(dayShort(view.monday).replace(/^\w+ /, ''))} – ${esc(dayShort(end).replace(/^\w+ /, ''))}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>This week</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
      </div>
      <p class="ssCount"><b class="ssOpenTotal">${weekOpen} open spot${weekOpen === 1 ? '' : 's'}</b> this week${mt ? ` · ${esc(tname(mt))}: ${mine}${cap && m ? ` of ${cap}` : ''} practice${mine === 1 && !(cap && m) ? '' : 's'}` : ''}${m && cap && mine >= cap ? ' (your limit)' : ''}</p>
      <div class="ssSeg" role="group" aria-label="Show"><button data-mode="day" class="${mode === 'day' ? 'ssSegOn' : ''}" aria-pressed="${mode === 'day'}">Day</button><button data-mode="week" class="${mode === 'week' ? 'ssSegOn' : ''}" aria-pressed="${mode === 'week'}">Week</button></div>
      <div class="ssSched ${mode === 'week' ? 'ssModeWeek' : 'ssModeDay'}">
      <div class="ssStrip">${strip}</div>
      <div class="ssKey ssKeyStrip"><span class="ssKDOpen">Open time</span>${mt ? '<span class="ssKDMine">Your team</span>' : ''}<span class="ssKDGame">Game</span></div>
      ${times.length ? `<div class="ssGrid" role="grid"><div class="ssGCorner"></div>${head}${rows}</div>` : '<p class="ssHint">No field time this week.</p>'}
      <div class="ssKey ssKeyGrid"><span class="ssKOpen">Open</span>${mt ? '<span class="ssKMine">Your team</span>' : ''}<span class="ssKTaken">Booked</span><span class="ssKGame">Game</span><span class="ssKX">Not available</span></div>
      <section class="ssDay" id="ssDayDetail"><h3><button class="ssDStep" data-dstep="-1" aria-label="Day before">‹</button><span class="ssDayName">${esc(dayLong(view.day))}${view.day === t ? ' <span class="ssNow">Today</span>' : ''}${dp.closed ? ` <span class="ssClosedTag">${esc(dp.closed)}</span>` : ''}</span><button class="ssDStep" data-dstep="1" aria-label="Day after">›</button></h3>
        ${detail.length ? detail.join('') : `<p class="ssMuted">${view.day < s.seasonStart || view.day > s.seasonEnd ? 'Outside the season.' : 'No field time this day.'}</p>`}</section>
      </div>
      ${spreadHtml(m, t)}
      ${who.isBoard ? usageHtml() : ''}`;
  }
  // The field over the next weeks (Nathan, Dec 9: "look at the calendar
  // view over the spread of time to see when the field is available"):
  // one square a day with how many practice times are still open, and the
  // days with none, or closed, marked out. Tap a day to open its week.
  function spreadHtml(m, t) {
    const s = st.settings, start = T.mondayOf(t < s.seasonStart ? s.seasonStart : t), weeks = [];
    for (let i = 0; i < 6; i++) { const mo = T.addDays(start, 7 * i); if (mo > s.seasonEnd) break; weeks.push(mo); }
    if (!weeks.length) return '';
    const cells = weeks.map(mo => T.weekDates(mo).map(d => {
      const x = parse(d), out = d < t || d < s.seasonStart || d > s.seasonEnd;
      const why = out ? '' : T.closedWhy(s, d);
      let open = 0;
      if (!out && !why) T.blocksFor(s, d).forEach(b => { const k = `${d}/${b.start}`; if ((b.kinds || []).includes('practice') && !T.slotAt(st.slots, k) && (!m || T.canBook(st, m, k, 'practice', t).ok)) open++; });
      const mine = myTeam() && T.flatSlots({ [d]: st.slots[d] || {} }).some(z => T.involves(z, myTeam()));
      const say = `${dayLong(d)}: ${out ? 'past or outside the season' : why ? why : `${open} open`}${mine ? ', your team is on' : ''}`;
      return `<button class="ssSpDay ${open ? 'ssSpOpen' : 'ssCellX'} ${d === view.day ? 'ssSpSel' : ''} ${mine ? 'ssSpMine' : ''}" data-spday="${d}" aria-label="${esc(say)}"><span>${x.getDate() === 1 || d === T.weekDates(weeks[0])[0] ? MONTHS[x.getMonth()] + ' ' : ''}${x.getDate()}</span>${open ? `<b>${open}</b>` : ''}</button>`;
    }).join('')).join('');
    return `<section class="ssCard ssSpread"><h2>Open times, next ${weeks.length} weeks</h2>
      <p class="ssMuted ssSmall">${m ? 'How many times you could book each day.' : 'How many practice times are open each day.'} Marked out: nothing open, closed or past.</p>
      <div class="ssSpHead">${[1, 2, 3, 4, 5, 6, 0].map(i => `<span>${DAY_SHORT[i]}</span>`).join('')}</div>
      <div class="ssSpGrid">${cells}</div></section>`;
  }
  // One square of the week: who has it, or Open.
  function cellHtml(d, time, p, m, t) {
    const key = `${d}/${time}`, past = d < t, slot = T.slotAt(st.slots, key), mt = myTeam();
    const b = p.blocks.find(x => x.start === time);
    if (slot) {
      const isMine = mt && T.involves(slot, mt);
      const game = slot.kind === 'game';
      // A coach sees their own team by name and everyone else's time as
      // just Booked; the board sees every team (Nathan, Dec 15).
      const named = isMine || !m;
      const label = game ? (named ? `${short(slot.team)}<i>v</i>${esc(slot.oppTeam ? short(slot.oppTeam) : (slot.opp || 'TBD').slice(0, 5))}` : 'Game') : (named ? esc(short(slot.team)) : 'Booked');
      let act = `data-day="${d}"`;
      if (isMine) act = `data-ev="${esc(key)}"`;
      else if (!past && m && !isMine && !game && !slot.locked) act = `data-ask="${esc(key)}"`;
      else if (!past && who.isBoard && !m) act = `data-mine="${esc(key)}"`;
      const tip = named ? `${tname(slot.team)} ${game ? T.gameLabel(st, slot, slot.team) : 'practice'}, ${dayShort(d)} ${T.fmtTime(time)}` : `${game ? 'Game' : 'Booked'}, ${dayShort(d)} ${T.fmtTime(time)}${!game && !past ? ', tap to request a change' : ''}`;
      return `<button class="ssCell ${game ? 'ssCellGame' : 'ssCellTaken'} ${isMine ? 'ssCellMine' : ''} ${past ? 'ssCellPast' : ''}" ${named ? `style="--team:${esc(teamColor(slot.team))}"` : ''} ${act} aria-label="${esc(tip)}"><span>${label}</span>${!game && slot.mins ? `<small>${slot.mins}m</small>` : ''}</button>`;
    }
    if (!b) return '<div class="ssCell ssCellNone ssCellX" aria-hidden="true"></div>';
    if (p.closed) return `<button class="ssCell ssCellClosed ssCellX" data-day="${d}" aria-label="Field closed ${esc(dayShort(d))}"><span>Closed</span></button>`;
    if (past) return `<div class="ssCell ssCellPast ssCellOpenPast ssCellX" aria-hidden="true"></div>`;
    if (!(b.kinds || []).includes('practice')) return `<button class="ssCell ssCellGameOnly ssCellX" data-day="${d}" aria-label="Kept for games"><span>Games</span></button>`;
    if ((m && T.canBook(st, m, key, 'practice', today()).ok) || (who.isBoard && !m)) return `<button class="ssCell ssCellOpen" data-book="${esc(key)}" aria-label="Open ${esc(dayShort(d))} ${esc(T.fmtTime(time))}, tap to book"><span>Open</span><small>+</small></button>`;
    // A coach who can't take it (their week is full, a night off, first
    // pick): marked out like the rest of what isn't open to them.
    if (m) return `<button class="ssCell ssCellNo ssCellX" data-day="${d}" aria-label="${esc(dayShort(d))} ${esc(T.fmtTime(time))}: ${esc(T.canBook(st, m, key, 'practice', today()).why || 'not open to you')}"><span>${esc(T.canBook(st, m, key, 'practice', today()).why.indexOf('practice') >= 0 ? 'Max' : '–')}</span></button>`;
    return `<button class="ssCell ssCellOpen ssCellNo" data-day="${d}" aria-label="Open ${esc(dayShort(d))} ${esc(T.fmtTime(time))}"><span>Open</span></button>`;
  }
  // Field use over the next weeks: each team's practices and games, and
  // how many practice times are still open. The board's view only
  // (Nathan, Dec 9: a coach doesn't need the weekly spread; the weekly
  // practice limit is checked when they book).
  function usageHtml() {
    const s = st.settings, t = today(), teams = Object.keys(st.teams).sort((a, b) => tname(a).localeCompare(tname(b)));
    const weeks = [];
    for (let i = 0; i < 6; i++) { const mo = T.addDays(view.monday, 7 * i); if (mo > s.seasonEnd) break; weeks.push(mo); }
    if (!weeks.length || !teams.length) return '';
    const rows = weeks.map(mo => {
      const days = T.weekDates(mo), set = new Set(days);
      const list = T.flatSlots(st.slots).filter(x => set.has(x.date));
      let open = 0;
      days.forEach(d => { if (d < t || d < s.seasonStart || d > s.seasonEnd || T.closedWhy(s, d)) return; T.blocksFor(s, d).forEach(b => { if ((b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)) open++; }); });
      const cells = teams.map(id => { const n = list.filter(x => x.team === id || x.oppTeam === id).length; return `<td class="${id === myTeam() ? 'ssUseMe' : ''}">${n || '–'}</td>`; }).join('');
      return `<tr class="${mo === view.monday ? 'ssUseOn' : ''}"><th scope="row"><button class="ssLink" data-gotoweek="${mo}">${esc(dayShort(mo).replace(/^\w+ /, ''))}</button></th>${cells}<td class="ssUseOpen">${open}</td></tr>`;
    }).join('');
    return `<section class="ssCard ssUse"><h2>Field use by week</h2>
      <p class="ssMuted">Practices and games each team has on ${esc(fields[view.fieldId] ? fields[view.fieldId].name : 'the field')}, and practice times still open.</p>
      <div class="ssUseWrap"><table><thead><tr><th>Week of</th>${teams.map(id => `<th style="--team:${esc(teamColor(id))}" title="${esc(tname(id))}">${esc(short(id))}</th>`).join('')}<th>Open</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  function rowHtml(d, b, slot, closed, m, t) {
    const key = `${d}/${b.start}`, past = d < t, mt = myTeam();
    if (slot) {
      const end = slot.kind === 'practice' && slot.mins ? addMins(b.start, slot.mins) : (b.end !== b.start ? b.end : '');
      const when = end ? range(b.start, end) : T.fmtTime(b.start);
      const isMine = mt && T.involves(slot, mt);
      const color = teamColor(slot.team);
      const what = slot.kind === 'game' ? (isMine ? T.gameLabel(st, slot, mt) : `Game: ${tname(slot.team)} vs ${T.oppName(st, slot) || 'TBD'}`) : 'Practice';
      const who2 = slot.kind === 'game' ? '' : tname(slot.team);
      if (m && !isMine) return `<div class="ssRow ssRowTaken"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${slot.kind === 'game' ? 'Game' : 'Booked'}</b></div>${!past && slot.kind === 'practice' && !slot.locked ? `<button class="ssBtn ssBtnGhost" data-ask="${esc(key)}">Request a change</button>` : ''}</div>`;
      let btn = '';
      if (isMine) btn = `<button class="ssBtn ssBtnGhost" data-ev="${esc(key)}">Open</button>`;
      else if (!past && m && !isMine && slot.kind === 'practice' && !slot.locked) btn = `<button class="ssBtn ssBtnGhost" data-ask="${esc(key)}">Ask</button>`;
      else if (!past && who.isBoard && !m) btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      return `<div class="ssRow ${isMine ? 'ssRowMine' : 'ssRowTaken'}" style="--team:${esc(color)}"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${esc(isMine && slot.kind === 'practice' ? `${m ? 'Your' : tname(mt)} practice` : (who2 || what))}</b>${who2 && !(isMine && slot.kind === 'practice') ? ` <span class="ssMuted">${esc(what)}</span>` : ''}${slot.note && isMine ? ` <span class="ssMuted">· ${esc(slot.note)}</span>` : ''}${slot.locked ? ' <span class="ssMuted">· league</span>' : ''}</div>${btn}</div>`;
    }
    const when = b.end !== b.start ? range(b.start, b.end) : T.fmtTime(b.start);
    if (closed) return `<div class="ssRow ssRowClosed"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Field closed</div></div>`;
    if (past) return `<div class="ssRow ssRowPast"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">Open</div></div>`;
    const practiceOK = (b.kinds || []).includes('practice');
    if (!practiceOK) return `<div class="ssRow ssRowGameOnly"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">Kept for games</div></div>`;
    if (!m && who.isBoard) return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div><button class="ssBtn" data-book="${esc(key)}">${deskOn ? 'Book' : 'Book for a team'}</button></div>`;
    if (!m) return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div></div>`;
    const check = T.canBook(st, m, key, 'practice', today());
    if (!check.ok) return `<div class="ssRow ssRowOpen ssRowNo"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open <span class="ssMuted">· ${esc(shortWhy(check.why))}</span></div></div>`;
    return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div><button class="ssBtn" data-book="${esc(key)}">Book</button></div>`;
  }
  function shortWhy(why) {
    if (/practices? that week/.test(why)) return 'you’re at your limit this week';
    if (/can’t do|can't do|off/.test(why)) return 'you marked this night off';
    if (/game that night/.test(why)) return 'you have a game that night';
    if (/picks first/.test(why)) return why.replace(/\.$/, '');
    return why.replace(/\.$/, '');
  }

  /* ---------- My team ----------
     A coach: who's waiting to join, the team code to hand out, what's
     booked, nights off. A player or family: the team's calendar. */
  // The league makes the team (its sport and age, like "10U Softball");
  // the coach picks the team's own name, like "Pixies".
  function teamNameHtml(m) {
    const t = st.teams[m] || {}, div = t.division || '';
    return `<section class="ssCard ${t.nick ? '' : 'ssCardHot'}">
      <h2>${t.nick ? 'Team name' : 'Name your team'}</h2>
      ${div ? `<p class="ssMuted ssSmall">Division: <b>${esc(div)}</b> (set by the league)</p>` : ''}
      <label class="ssLabel" for="ssNick">Your team’s name</label>
      <input id="ssNick" class="ssInput" maxlength="24" autocomplete="off" placeholder="Pixies" value="${esc(t.nick || '')}">
      <p class="ssMuted ssSmall">Everyone sees it as “${esc(div ? div + ' ' : '')}<span data-nickshow>${esc(t.nick || 'Pixies')}</span>”. Letters, numbers and spaces.</p>
      <button class="ssBtn ssWide" data-savenick>Save the name</button>
    </section>`;
  }
  // Who's waiting to join, for the coach (on Team).
  function joinsHtml() {
    return joins.length ? `<section class="ssCard ssCardHot"><h2>Waiting to join</h2>
        ${joins.map(r => `<div class="ssReq"><div><b>${esc(r.name)}</b> · ${esc(relWord(r.rel))}${r.player ? ` <span class="ssMuted">(${esc(r.player)})</span>` : ''}<div class="ssMuted">${esc(r.email)}</div></div>
          <div class="ssReqBtns"><button class="ssBtn" data-letin="${esc(r.uid)}">Let in</button><button class="ssBtn ssBtnGhost" data-notnow="${esc(r.uid)}">Not now</button></div></div>`).join('')}
        <p class="ssMuted ssSmall">Only let in people you know are on the team.</p></section>` : '';
  }

  /* ---------- Events: practices and games as a list ----------
     The team's (or, with "All teams", every team's on the field), with
     the time each ends. Practices have a blue bar, games a navy one. */
  function eventsFor(team) {
    return T.flatSlots(st.slots).filter(x => !team || T.involves(x, team))
      .map(x => Object.assign({}, x, { end: x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : '' }));
  }
  function evTitle(x, team) {
    if (x.kind === 'game') return team ? T.gameLabel(st, x, team) : `${tname(x.team)} vs ${T.oppName(st, x) || 'TBD'}`;
    return team ? 'Practice' : `${tname(x.team)} practice`;
  }
  // Tapping an event opens its own page (openEvent).
  function evAct(x) { return `data-ev="${esc(x.key)}"`; }
  function soonWord(d, t) {
    const n = Math.round((parse(d) - parse(t)) / 864e5);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 && n < 7 ? `In ${n} days` : '';
  }
  function evRow(x, team, t) {
    const dt = parse(x.date), soon = x.date === t;
    const place = fields[view.fieldId] ? fields[view.fieldId].name : '';
    return `<button class="ssEv ${x.kind === 'game' ? 'ssEvGame' : 'ssEvPractice'} ${x.date < t ? 'ssEvPast' : ''}" ${evAct(x)}>
      <span class="ssEvDate"><span>${DAY_SHORT[dt.getDay()]}</span><b>${dt.getDate()}</b>${soon ? '<em>Today</em>' : ''}</span>
      <span class="ssEvBody"><span class="ssEvTop"><b class="ssEvTitle">${esc(evTitle(x, team))}</b><span class="ssEvTime">${esc(x.end ? range(x.time, x.end) : T.fmtTime(x.time))}</span></span>
        <span class="ssEvPlace">${esc(place)}${x.note && team ? ` · ${esc(x.note)}` : ''}</span></span></button>`;
  }
  function eventsHtml() {
    const mt = myTeam(), t = today(), all = !mt;
    const evs = eventsFor(all ? '' : mt);
    const up = evs.filter(x => x.date >= t), old = evs.filter(x => x.date < t).reverse();
    const list = (view.evPast ? old : up).slice(0, 80);
    const yr = parse(t).getFullYear();
    let month = '', rows = '';
    list.forEach(x => {
      const dt = parse(x.date), mo = x.date.slice(0, 7);
      if (mo !== month) { month = mo; rows += `<h3 class="ssMonth">${esc(MONTHS_LONG[dt.getMonth()])}${dt.getFullYear() !== yr ? ` ${dt.getFullYear()}` : ''}</h3>`; }
      rows += evRow(x, all ? '' : mt, t);
    });
    return `
      ${mt ? `<p class="ssMuted ssSmall ssEvHint">${esc(tname(mt))}’s practices and games. <button class="ssLink ssSmall" data-tab="week">See the field calendar</button></p>` : ''}
      <div class="ssPills" role="group" aria-label="Show"><button class="ssPill ${view.evPast ? '' : 'ssPillOn'}" data-evpast="0" aria-pressed="${!view.evPast}">Upcoming</button><button class="ssPill ${view.evPast ? 'ssPillOn' : ''}" data-evpast="1" aria-pressed="${!!view.evPast}">Past${old.length ? ` <span class="ssPillN">${old.length}</span>` : ''}</button></div>
      <div class="ssEvList">${rows || `<p class="ssEmpty">${view.evPast ? 'Nothing yet.' : (me() && !all ? 'Nothing booked yet. Open the Field and tap Open on a time to book it.' : 'Nothing on the calendar yet.')}</p>`}</div>
      ${mt && !all && up.length && !view.evPast ? '<button class="ssBtn ssBtnGhost ssWide" data-ics>Add these to my phone’s calendar</button>' : ''}`;
  }

  /* ---------- Team: the home page ----------
     The team's banner and crest, its name (the coach's, with the league's
     division under it), the roster, what's up next and anything waiting
     on the coach. The board without a team sees the field's. */
  function homeHtml(m, toAnswer, toOk) {
    const mt = myTeam(), t = today(), f = fields[view.fieldId] || {};
    const team = mt ? (st.teams[mt] || {}) : null;
    const up = eventsFor(mt).filter(x => x.date >= t);
    const next = up[0], later = up.slice(1, 4);
    const title = mt ? (team.nick || tname(mt)) : (f.name || 'Field schedule');
    const sub = mt ? [team.nick ? team.division : '', f.name].filter(Boolean).join(' · ') : 'League board';
    const firsts = roster.map(r => String(r.name).trim().split(/\s+/)[0]).filter(Boolean);
    const people = roster.length ? `<button class="ssPeople" data-roster><span class="ssFaces">${roster.slice(0, 4).map(r => `<i>${esc(r.number || String(r.name).trim()[0] || '?')}</i>`).join('')}</span>
        <span class="ssPeopleText"><b>${esc(firsts.slice(0, 2).join(', '))}${firsts.length > 2 ? ` and ${firsts.length - 2} other${firsts.length - 2 === 1 ? '' : 's'}` : ''}</b><span>View the roster</span></span><span class="ssChev" aria-hidden="true">›</span></button>`
      : (m && familiesOn() ? `<button class="ssPeople" data-roster><span class="ssFaces"><i>+</i></span><span class="ssPeopleText"><b>Invite your team</b><span>Share the team code</span></span><span class="ssChev" aria-hidden="true">›</span></button>` : '');
    const chips = m ? `<button class="ssChipBtn ssChipBtnOn" data-tab="week">Book a time</button>${familiesOn() ? '<button class="ssChipBtn" data-roster>Invite</button>' : ''}${feedOn() ? '<button class="ssChipBtn" data-chatgo="team">Post an update</button>' : ''}<button class="ssChipBtn" data-chatgo="coaches">Message coaches</button>`
      : mt ? `<button class="ssChipBtn ssChipBtnOn" data-ics>Add to my calendar</button>${feedOn() ? '<button class="ssChipBtn" data-chatgo="team">Team updates</button>' : ''}<button class="ssChipBtn" data-tab="week">Field</button>`
      : `<button class="ssChipBtn ssChipBtnOn" data-tab="week">Field</button><button class="ssChipBtn" data-chatgo="coaches">Requests</button>${who.isBoard ? '<button class="ssChipBtn" data-gomore="export">GameChanger export</button>' : ''}`;
    const post = mt && feedOn() ? Object.keys(posts || {}).map(id => posts[id]).filter(p => p && p.ok && (p.text || p.photo)).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0))[0] : null;
    const nextCard = next ? (() => {
      const dt = parse(next.date), when = soonWord(next.date, t);
      return `<button class="ssNext ${next.kind === 'game' ? 'ssEvGame' : 'ssEvPractice'}" ${evAct(next)}>
        <span class="ssEvDate"><span>${MONTHS[dt.getMonth()]}</span><b>${dt.getDate()}</b><em>${esc(when || DAY_SHORT[dt.getDay()])}</em></span>
        <span class="ssEvBody"><span class="ssEvTop"><b class="ssEvTitle">${esc(evTitle(next, mt))}</b><span class="ssEvTime">${esc(next.end ? range(next.time, next.end) : T.fmtTime(next.time))}</span></span>
          <span class="ssEvPlace">${esc(f.name || '')}</span>${next.note && mt ? `<span class="ssEvNote">${esc(next.note)}</span>` : ''}</span></button>`;
    })() : `<div class="ssEmpty">${m ? 'Nothing booked yet.<br><button class="ssBtn" data-tab="week">Book a practice time</button>' : 'Nothing on the calendar yet.'}</div>`;
    return `
      <section class="ssHero" style="--team:${esc(mt ? teamColor(mt) : '#2E52E8')}">
        <div class="ssBanner" aria-hidden="true"></div>
        ${themeBtn()}
        <div class="ssCrestRing"><img src="assets/images/lybs-icon.png" alt="LYBS"></div>
        <h1 class="ssTeamName">${esc(title)}</h1>
        <p class="ssTeamSub">${esc(sub)}${sub ? ' · ' : ''}<span class="ssLiveDot" title="Changes show up here as they happen">Live</span></p>
        <div class="ssHeroBtns"><button class="ssPill" data-tab="events">Schedule</button>${mt && familiesOn() ? '<button class="ssPill ssPillOn" data-roster>View roster</button>' : '<button class="ssPill ssPillOn" data-tab="week">Field</button>'}</div>
        ${people}
      </section>
      <div class="ssChipRow">${chips}</div>
      ${m ? joinsHtml() : ''}
      ${toAnswer.length ? `<button class="ssAlert" data-chatgo="coaches">${esc(tname(toAnswer[0][1].from))} asked for one of your times. Tap to answer.</button>` : ''}
      ${toOk.length ? `<button class="ssAlert" data-chatgo="coaches">${toOk.length} change request${toOk.length === 1 ? '' : 's'} waiting for your OK. Tap to see.</button>` : ''}
      <div class="ssSecHead"><h2>Up next</h2><button class="ssLink" data-tab="events">See all</button></div>
      ${nextCard}
      ${later.length ? `<div class="ssEvList ssLater">${later.map(x => evRow(x, mt, t)).join('')}</div>` : ''}
      ${post ? `<div class="ssSecHead"><h2>On the team feed</h2><button class="ssLink" data-chatgo="team">See the feed</button></div>
        <button class="ssPost" data-chatgo="team"><span>${esc(post.text || 'Posted a photo')}</span><span class="ssMuted ssSmall">${esc(post.by || 'Coach')} · ${esc(ago(post.ok || post.at))}</span></button>` : ''}`;
  }

  /* ---------- Chat: the team's updates, and notes between coaches ---------- */
  // Families have nothing in Chat but the team feed; coaches and the board keep their messages.
  const chatOn = () => feedOn() || !!(me() || who.isBoard);
  function chatWhich() {
    const mt = myTeam(), coachSide = !!(me() || who.isBoard);
    if (!feedOn()) return 'coaches';
    if (who.isBoard && view.chat === 'feeds') return 'feeds';
    if (!mt) return 'coaches';
    if (!coachSide) return 'team';
    return view.chat === 'coaches' ? 'coaches' : 'team';
  }
  function chatHtml(m, toAnswer, toOk) {
    const mt = myTeam(), which = chatWhich();
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length + toAnswer.length + toOk.length;
    const pill = (id, label, n) => `<button class="ssPill ${which === id ? 'ssPillOn' : ''}" data-chatgo="${id}" aria-pressed="${which === id}">${label}${n ? ` <span class="ssBadge">${n}</span>` : ''}</button>`;
    const waiting = m ? newest(feed.queue).filter(q => q.st === 'pending').length : 0;
    const seg = feedOn() && (mt && (m || who.isBoard) || who.isBoard) ? `<div class="ssPills" role="group" aria-label="Show">${mt ? pill('team', 'Team feed', waiting) : ''}${pill('coaches', 'Coaches', unread)}${who.isBoard ? pill('feeds', 'All teams') : ''}</div>` : '';
    return seg + (which === 'feeds' ? boardFeedHtml() : which === 'team' ? newsHtml(mt, !!m) : msgsHtml(m, toAnswer, toOk));
  }

  /* ---------- GameChanger export (board) ----------
     Nathan, Dec 9: coaches build the schedule here, then it goes into
     GameChanger once it's final. GameChanger's importer takes head-to-head
     games only (org admins, web.gc.com); practices go in by hand or once
     through the league's own browser, so they get their own list. Same
     files as the Coaches app's Season export (js/field-schedule.js). */
  let exportData = null;
  async function loadExport() {
    const ids = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const states = await Promise.all(ids.map(id => id === view.fieldId ? st : A.loadField(id)));
    const seasons = ids.map((id, i) => ({ fieldId: id, field: fields[id], state: states[i] }));
    const teams = [];
    seasons.forEach(({ state }) => Object.keys(state.teams || {}).forEach(id => { if (!teams.some(t => t.id === id)) teams.push({ id, name: (state.teams[id] || {}).name || id }); }));
    const sync = await window.dbGet(GC_SYNC).catch(() => null);
    let base = null;
    try { base = sync && sync.rows ? JSON.parse(sync.rows) : null; } catch (e) { base = null; }
    exportData = { rows: T.seasonRows(seasons), teams, fieldNames: seasons.map(x => x.field.name), sync: sync && base ? { at: sync.at, by: sync.by || '', base } : null };
  }
  /* What changed since GameChanger was last brought up to date (Nathan,
     Dec 16: "it has to be something that it would update the schedule in
     Game Changer as well"). The board marks the moment GameChanger matched;
     each game and practice is kept as one line, so adds, moves and cancels
     since then show here, ready to apply in GameChanger in one sitting. */
  const GC_SYNC = 'fieldSched/gcSync';
  const gcPlus = (t, n) => { const m = Math.min(Number(t.slice(0, 2)) * 60 + Number(t.slice(2)) + (Number(n) || 0), 23 * 60 + 59); return String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0'); };
  function gcLines(r) {
    const g = r.games.map(x => ({ k: `G|${x.fieldId}|${x.date}|${x.start}|${x.homeId}|${x.awayId}`, kind: 'game', who: `${x.homeName} vs ${x.awayName}`, ids: `${x.homeId}|${x.awayId}`, date: x.date, start: x.start, end: gcPlus(x.start, x.duration), field: x.location }));
    const p = r.practices.map(x => ({ k: `P|${x.fieldId}|${x.date}|${x.start}|${x.end}|${x.teamId}`, kind: 'practice', who: `${x.team} practice`, ids: x.teamId, date: x.date, start: x.start, end: x.end, field: x.field }));
    return g.concat(p).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  }
  function gcChanges(now, base) {
    const had = new Set(base.map(x => x.k)), has = new Set(now.map(x => x.k));
    const added = now.filter(x => !had.has(x.k)), gone = base.filter(x => !has.has(x.k)), moved = [];
    gone.slice().forEach(old => {
      const i = added.findIndex(x => x.kind === old.kind && x.ids === old.ids);
      if (i < 0) return;
      moved.push({ from: old, to: added[i] });
      added.splice(i, 1); gone.splice(gone.indexOf(old), 1);
    });
    return { added, moved, gone };
  }
  const gcWhen = x => `${dayShort(x.date)} ${x.end && x.end !== x.start ? range(x.start, x.end) : T.fmtTime(x.start)}`;
  function gcChangesCsv(c) {
    const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = [['change', 'kind', 'who', 'old date', 'old start', 'old end', 'old field', 'new date', 'new start', 'new end', 'new field']];
    c.added.forEach(x => rows.push(['add', x.kind, x.who, '', '', '', '', x.date, T.fmtTime(x.start), x.end ? T.fmtTime(x.end) : '', x.field]));
    c.moved.forEach(({ from: a, to: b }) => rows.push(['move', b.kind, b.who, a.date, T.fmtTime(a.start), a.end ? T.fmtTime(a.end) : '', a.field, b.date, T.fmtTime(b.start), b.end ? T.fmtTime(b.end) : '', b.field]));
    c.gone.forEach(x => rows.push(['cancel', x.kind, x.who, x.date, T.fmtTime(x.start), x.end ? T.fmtTime(x.end) : '', x.field, '', '', '', '']));
    return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
  }
  function gcChangesHtml() {
    const now = gcLines(exportData.rows), sync = exportData.sync;
    if (!sync) return `<h3 class="ssExpH">Keep GameChanger matched</h3>
      <p class="ssMuted ssSmall">Once GameChanger has this schedule, tap the button below. From then on, every add, move and cancel shows here until GameChanger is brought up to date again.</p>
      <div class="ssExpBtns"><button class="ssBtn" data-gcsynced>GameChanger matches now</button></div>`;
    const c = gcChanges(now, sync.base), n = c.added.length + c.moved.length + c.gone.length;
    const d = new Date(sync.at), since = `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const li = (cls, label, text) => `<li class="ssGcRow ${cls}"><span class="ssGcTag">${label}</span><span>${text}</span></li>`;
    const list = c.moved.map(({ from: a, to: b }) => li('ssGcMove', 'Moved', `<b>${esc(b.who)}</b> ${esc(gcWhen(a))}${a.field !== b.field ? ` at ${esc(a.field)}` : ''} → <b>${esc(gcWhen(b))}</b> at ${esc(b.field)}`))
      .concat(c.added.map(x => li('ssGcAdd', 'Added', `<b>${esc(x.who)}</b> ${esc(gcWhen(x))} at ${esc(x.field)}`)))
      .concat(c.gone.map(x => li('ssGcGone', 'Cancelled', `<b>${esc(x.who)}</b> ${esc(gcWhen(x))} at ${esc(x.field)}`)));
    return `<h3 class="ssExpH">Changes since GameChanger was last updated</h3>
      <p class="ssMuted ssSmall">Last matched ${esc(since)}${sync.by ? ` by ${esc(sync.by)}` : ''}. ${n ? `${n} ${n === 1 ? 'change' : 'changes'} to make in GameChanger:` : 'Nothing has changed since, so GameChanger is up to date.'}</p>
      ${n ? `<ul class="ssGcList">${list.join('')}</ul>
      <div class="ssExpBtns"><button class="ssBtn" data-gcsynced>GameChanger is updated</button><button class="ssBtn ssBtnGhost" data-gcchanges>Download these changes</button></div>` : ''}`;
  }
  function exportHtml() {
    if (!exportData) return '<section class="ssCard"><h2>GameChanger export</h2><p class="ssMuted">Getting every field’s schedule…</p></section>';
    const r = exportData.rows, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const row = (attr, has) => `<div class="ssExpBtns"><button class="ssBtn" ${attr}="" ${has('') ? '' : 'disabled'}>All teams</button>${exportData.teams.map(t => `<button class="ssBtn ssBtnGhost" ${attr}="${esc(t.id)}" ${has(t.id) ? '' : 'disabled'}>${esc(t.name)}</button>`).join('')}</div>`;
    const part = (id, k) => (id ? T.forTeam(r, id) : r)[k];
    return `<section class="ssCard ssExport"><h2>GameChanger export</h2>
      <p class="ssMuted">When the coaches’ schedule is final, download it here and bring it into GameChanger. It has every swap and change as it stands now: ${pl(r.games.length, 'game')} and ${pl(r.practices.length, 'practice')} on ${esc(exportData.fieldNames.join(', ') || 'no fields')}.</p>
      <div class="ssGc">${gcChangesHtml()}</div>
      <h3 class="ssExpH">1. Games</h3>
      <p class="ssMuted ssSmall">On web.gc.com, open the Organization’s schedule, then Add Games and Import Teams’ Schedule from Spreadsheet. Org admins only, and every team has to be in the Organization first. Use the All teams file once, so no game goes in twice.</p>
      ${row('data-gcgames', id => part(id, 'games').length > 0)}
      ${r.skipped.length ? `<p class="ssMuted ssSmall">Left out because GameChanger won’t take a game with no opponent team: ${r.skipped.map(g => esc(`${dayShort(g.date)} ${T.fmtTime(g.start)} ${g.homeName}`)).join('; ')}.</p>` : ''}
      <h3 class="ssExpH">2. Practices</h3>
      <p class="ssMuted ssSmall">GameChanger’s import takes games only, so practices go onto each team’s schedule from this list: team, date, start, end and field.</p>
      ${row('data-gcprac', id => part(id, 'practices').length > 0)}
      <p class="ssMuted ssSmall">Check the first file against GameChanger’s own sample spreadsheet before the first import, since its date format isn’t on its help pages.</p></section>`;
  }
  function saveCsv(name, text) {
    name = String(name).replace(/[^\w.-]+/g, '-');
    if (window.__ssSaveFile) return window.__ssSaveFile(name, text);
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Game days (board) ----------
     Nathan, Dec 16: each division's usual game nights, from the league
     website's Programs pages, kept for games so practices go around them.
     Before games start those times are practice times; the real dates come
     from the league later, so every night and time here can be changed. */
  const SITE_GAMES = {
    'fitz-softball': { says: ['8U Softball (Farm): two games a week, any day. Usually 6:00 PM on weekdays, 9:00 AM or 5:00 PM on weekends.', '10U Softball (Minors): two to three a week. Tuesday 6:00 PM, Thursday 6:00 PM or Saturday 12:00 PM.'], hold: { 2: '1800', 4: '1800', 6: '1200' } },
    'marshall-upper': { says: ['12U Softball (Majors): two to three a week. Monday 6:00 PM, Wednesday 6:00 PM or Saturday 2:00 PM.', '16U Softball (Seniors): Saturday and/or Sunday at 4:00 or 6:00 PM, often doubleheaders. Fridays too after the first week of June.'], hold: { 1: '1800', 3: '1800', 6: '1400', 0: '1600' } },
    'marshall-lower': { says: ['12U Baseball (Majors): 12 games, two to three a week. Weekday games at 5:45 PM; the coaches set weekend times.'], hold: { 1: '1745', 3: '1745' } },
    mcnally: { says: ['10U Baseball (Minors): 12 games, two to three a week. Weekday games at 5:45 PM; the coaches set weekend times.'], hold: { 2: '1745', 4: '1745' } },
    'fitz-baseball': { says: ['8U Baseball (Rookies): 16 games, two a week. Weekday games at 5:45 PM; weekends at 3:00 or 6:00 PM.'], hold: { 1: '1745', 3: '1745', 6: '1500' } },
    'passios-tball-1': { says: ['Coed T-Ball: two practices or games a week, Monday to Thursday between 5:00 and 7:30 PM, about 45 minutes each. No weekends.'], hold: {} },
    'passios-tball-2': { says: ['Coed T-Ball: two practices or games a week, Monday to Thursday between 5:00 and 7:30 PM, about 45 minutes each. No weekends.'], hold: {} },
  };
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const hm = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
  const hhmm = n => String(Math.floor(n / 60)).padStart(2, '0') + String(n % 60).padStart(2, '0');
  let gdData = null;
  async function loadGameDays() {
    const ids = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const states = await Promise.all(ids.map(id => id === view.fieldId ? st : A.loadField(id)));
    gdData = { ids, states: {} }; ids.forEach((id, i) => { gdData.states[id] = states[i]; });
  }
  // The held times a field has now, by weekday ({} if none yet).
  function heldNow(settings) {
    const out = {};
    Object.keys(settings.blocks || {}).forEach(d => ((settings.blocks || {})[d] || []).forEach(b => { if (b && b.kind === 'held' && !out[d]) out[d] = b.start; }));
    return out;
  }
  // Put the held times into a field's weekly blocks: a held time takes the
  // block it falls in (or a new 90-minute one) and remembers what it
  // replaced, so changing the nights later puts the old times back.
  function applyHolds(blocks, holds) {
    const out = {};
    for (let d = 0; d < 7; d++) {
      let list = [];
      ((blocks || {})[d] || []).forEach(b => {
        if (!b) return;
        if (b.kind !== 'held') { list.push(Object.assign({}, b)); return; }
        if (b.was) list.push(Object.assign({}, b.was));
        (b.cut || []).forEach(c => list.push(Object.assign({}, c)));
      });
      const t = holds[d];
      if (t) {
        const inside = list.find(b => b.start <= t && t < b.end);
        const end = inside && hm(inside.end) - hm(t) >= 60 ? inside.end : hhmm(Math.min(hm(t) + 90, 23 * 60 + 59));
        const held = { start: t, end, kind: 'held' };
        if (inside) held.was = Object.assign({}, inside);
        const cut = list.filter(b => b !== inside && b.start < end && t < b.end);
        if (cut.length) held.cut = cut.map(b => Object.assign({}, b));
        list = list.filter(b => b !== inside && !cut.includes(b)).concat(held);
      }
      list.sort((a, b) => a.start.localeCompare(b.start));
      if (list.length) out[d] = list;
    }
    return out;
  }
  function gameDaysHtml() {
    if (!gdData) return '<section class="ssCard"><h2>Game days</h2><p class="ssMuted">Getting every field…</p></section>';
    const card = id => {
      const state = gdData.states[id], s = state.settings, site = SITE_GAMES[id] || { says: [], hold: {} };
      const now = heldNow(s), saved = Object.keys(now).length > 0, pick = saved ? now : site.hold;
      const gs = s.gameStart ? dayShort(s.gameStart) : '';
      return `<section class="ssCard ssGd" data-gdfield="${esc(id)}">
        <h3>${esc(fields[id].name)} ${saved ? '<span class="ssGdOn">Game nights kept</span>' : ''}</h3>
        ${site.says.length ? `<p class="ssGdSays"><b>League website:</b> ${site.says.map(esc).join('<br>')}</p>` : ''}
        <div class="ssGdDays">${DAY_ORDER.map(d => `<label class="ssGdDay ${pick[d] ? 'ssGdDayOn' : ''}"><input type="checkbox" data-gdday="${d}" ${pick[d] ? 'checked' : ''}><b>${DAY_SHORT[d]}</b><input type="time" data-gdtime="${d}" value="${pick[d] ? `${pick[d].slice(0, 2)}:${pick[d].slice(2)}` : '18:00'}" aria-label="${DAY_SHORT[d]} game time"></label>`).join('')}</div>
        <p class="ssMuted ssSmall">${saved ? 'These times are kept for games' : 'Ticked nights are the website’s usual game times. Save to keep them for games'}${gs ? ` from ${esc(gs)}` : ' once games start'}. Before that, coaches can book them for practice.</p>
        <div class="ssExpBtns"><button class="ssBtn" data-gdsave="${esc(id)}">${saved ? 'Save changes' : 'Keep these for games'}</button>${saved ? `<button class="ssBtn ssBtnGhost" data-gdclear="${esc(id)}">Stop keeping game nights</button>` : ''}</div>
      </section>`;
    };
    return `<section class="ssCard"><h2>Game days</h2><p class="ssMuted">Each division’s usual game nights, from the league website’s Programs pages. Keep them for games and practices fill in around them. The real game dates come later, so change any night or time here.</p></section>${gdData.ids.map(card).join('')}`;
  }
  async function saveGameDays(id, holds) {
    const state = gdData.states[id], settings = Object.assign({}, state.settings, { blocks: applyHolds(state.settings.blocks, holds) });
    delete settings.placeholder;
    try { await window.dbPut(T.path.settings(id), settings); }
    catch (e) { window.showToast('That didn’t save. Try again.'); return false; }
    state.settings = Object.assign({}, state.settings, { blocks: settings.blocks });
    if (id === view.fieldId) await reload(); else draw();
    return true;
  }

  /* ---------- More: the team's settings ---------- */
  // Nathan, Dec 9: not every setting open and stacked; a tile for each
  // ("bento cards"), and a tap opens that one on its own page.
  const MORE_ICONS = {
    name: '<path d="M4 20h4l10-10-4-4L4 16v4zM14 6l4 4"/>',
    code: '<path d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h2v-2h2l1.1-1.1A4 4 0 0 1 15 7z"/><circle cx="16" cy="10" r="1"/>',
    alerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/>',
    coaches: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M18 8v6M15 11h6"/>',
    balerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/><path d="M19 4l2-2M5 4L3 2"/>',
    cal: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 12v5M9.5 14.5h5"/>',
    off: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
    ways: '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
    feed: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="M20 15l-5-5L5 20"/>',
    you: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    export: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    gamedays: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="2.4"/>',
    tour: '<circle cx="12" cy="12" r="8"/><path d="M10 9.5a2.2 2.2 0 1 1 3 2c-.7.3-1 .8-1 1.5M12 16.5v.5"/>',
    look: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  };
  function moreHtml(m) {
    const mt = myTeam(), coach = !!m, off = coach ? ((st.unavail || {})[m] || {}) : {};
    const offDays = Object.keys(off.days || {}).filter(k => off.days[k]).map(Number);
    const team = coach ? (st.teams[m] || {}) : {};
    const pages = [
      who.isBoard && !familiesOn() && { id: 'use', title: 'Field use by week', sub: 'Each team’s times, six weeks out', html: () => usageHtml() || '<p class="ssMuted">No teams on this field yet.</p>' },
      who.isBoard && { id: 'coaches', title: 'Add a coach', sub: 'Let a coach in by email', html: coachInviteHtml },
      who.isBoard && { id: 'export', title: 'GameChanger export', sub: 'Once the schedule is final', hot: true, html: exportHtml },
      who.isBoard && { id: 'gamedays', title: 'Game days', sub: 'Keep each division’s game nights', html: gameDaysHtml },
      coach && { id: 'name', title: team.nick ? 'Team name' : 'Name your team', sub: team.nick || 'Not named yet', hot: !team.nick, html: () => teamNameHtml(m) },
      coach && familiesOn() && { id: 'code', title: 'Team code', sub: teamCode || 'None yet', html: () => `<section class="ssCard">
        <h2>Team code</h2>
        ${teamCode ? `<div class="ssBigCode">${esc(teamCode)}</div>
          <p class="ssMuted">Players and families type this on this page, sign in with their email and say who they are. You let them in on the Team page.</p>
          <div class="ssBtnRow"><button class="ssBtn" data-copyinvite>Copy an invite</button><button class="ssBtn ssBtnGhost" data-newcode>Make a new code</button></div>`
        : `<p class="ssMuted">Make a code to hand out to your players and families. They use it to join and see the schedule.</p><button class="ssBtn ssWide" data-newcode>Make a team code</button>`}
      </section>` },
      who.isBoard && window.ScheduleAlerts && { id: 'balerts', title: 'Board phone alerts', sub: 'Bookings and change requests', hot: window.ScheduleAlerts.state(A.LEAGUE_INBOX) === 'off', html: () => alertsHtml(A.LEAGUE_INBOX, true, true) },
      mt && window.ScheduleAlerts && { id: 'alerts', title: 'Phone alerts', sub: 'Changes and messages', html: () => alertsHtml(mt, coach) },
      mt && { id: 'cal', title: 'Phone calendar', sub: 'Add the schedule', html: () => `<section class="ssCard"><h2>Phone calendar</h2><p class="ssMuted">Put ${esc(tname(mt))}’s practices and games on your phone’s calendar.</p><button class="ssBtn ssBtnGhost ssWide" data-ics>Add to my phone’s calendar</button></section>` },
      coach && { id: 'off', title: 'Nights off', sub: offDays.length ? offDays.sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map(d => DAY_SHORT[d]).join(', ') : 'None set', html: () => `<section class="ssCard">
        <h2>Nights you can’t coach</h2>
        <p class="ssMuted">Tap the nights that never work. Other coaches see those nights are more likely open.</p>
        <div class="ssDays">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="ssDayBtn ${offDays.includes(d) ? 'ssDayOff' : ''}" data-offday="${d}" aria-pressed="${offDays.includes(d)}">${DAY_SHORT[d]}</button>`).join('')}</div>
        <button class="ssBtn ssWide" data-saveoff>Save</button>
      </section>` },
      coach && CFG().sheetUrl && { id: 'ways', title: 'Other ways in', sub: 'The league spreadsheet', html: () => `<section class="ssCard ssOther"><h2>Other ways to send in times</h2>${otherWaysHtml(CFG())}</section>` },
      { id: 'tour', title: 'How it works', sub: 'See the walk-through', html: () => `<section class="ssCard"><h2>How it works</h2><p class="ssMuted">A quick walk-through of the Schedule, Requests and More.</p><button class="ssBtn ssWide" data-tour-start>Show me</button></section>` },
      { id: 'look', title: 'Light or dark', sub: { light: 'Light', dark: 'Dark', auto: 'Match my phone' }[themePick()], html: () => `<section class="ssCard"><h2>Light or dark</h2><p class="ssMuted">Pick how this page looks on this phone.</p>
        <div class="ssLookBtns">${[['light', 'Light', SUN], ['dark', 'Dark', MOON], ['auto', 'Match my phone', MORE_ICONS.look ? `<svg class="ssThemeIcon" viewBox="0 0 24 24" aria-hidden="true">${MORE_ICONS.look}</svg>` : '']].map(([v, l, ic]) => `<button class="ssLookBtn ${themePick() === v ? 'ssLookOn' : ''}" data-theme-set="${v}" aria-pressed="${themePick() === v}">${ic}<span>${l}</span></button>`).join('')}</div></section>` },
      who.isBoard && familiesOn() && { id: 'feed', title: 'Team feed', sub: feedOn() ? 'On' : 'Off', html: () => `<section class="ssCard"><h2>Team feed</h2>
        <p class="ssMuted">Posts with photos, likes and comments for each team. Coaches OK what families post. While it’s off, this is just the scheduling app.</p>
        <div class="ssSwitchRow"><span>Team feed for every team</span><button class="ssSwitch ${feedOn() ? 'ssSwitchOn' : ''}" role="switch" aria-checked="${feedOn()}" aria-label="Team feed" data-feedswitch></button></div>
        <p class="ssMuted ssSmall">${feedOn() ? 'On. Every team sees its feed in Chat.' : 'Off. Nobody sees a feed, and nothing already posted is deleted.'}</p></section>` },
      { id: 'you', title: 'Signed in', sub: who.name || (coach ? 'Coach' : 'Team member'), html: () => `<section class="ssCard"><h2>Signed in</h2><p class="ssMuted">${esc(who.name || (coach ? 'Coach' : 'Team member'))}${mt ? ` · ${esc(tname(mt))}` : (who.isBoard ? ' · League board' : '')}</p><button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button></section>` },
    ].filter(Boolean);
    const page = pages.find(x => x.id === view.morePage);
    if (page) return `<button class="ssBack" data-morepage="">‹ More</button>${page.html()}`;
    return `<h1 class="ssPageH">More</h1>
      <div class="ssBento">${pages.map(x => `<button class="ssTile ${x.hot ? 'ssTileHot' : ''}" data-morepage="${x.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${MORE_ICONS[x.id]}</svg><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></button>`).join('')}</div>`;
  }

  // The roster: the team's players first (Nathan, Dec 9: "you should be
  // seeing the roster, and then down below ... the invite code"). Who's
  // waiting to join and the team code are the coach's alone, under it.
  function openRoster() {
    const m = me(), mt = myTeam(); if (!mt) return;
    const rows = roster.map(r => `<div class="ssRosterRow"><i class="ssFace">${esc(r.number || String(r.name).trim()[0] || '?')}</i><div><b>${esc(r.name)}</b>${r.number || r.position ? `<div class="ssMuted ssSmall">${r.number ? `#${esc(r.number)}` : ''}${r.number && r.position ? ' ' : ''}${esc(r.position || '')}</div>` : ''}</div></div>`).join('');
    sheet(`
      <div class="ssSheetTop"><h2>Roster</h2><button class="ssX" data-close aria-label="Close">×</button></div>
      <h3 class="ssMonth">Players${roster.length ? ` <span class="ssMuted">${roster.length}</span>` : ''}</h3>
      ${rows || `<p class="ssMuted">${m ? 'No players listed yet.' : 'The coach hasn’t listed players yet.'}</p>`}
      ${m && joins.length ? `<button class="ssAlert ssRosterJoins" data-gojoins>${joins.length} waiting to join. Tap to let them in.</button>` : ''}
      ${m ? `<div class="ssInvite"><b>Invite people</b>
        ${teamCode ? `<p class="ssMuted ssSmall">Players and families type this code, sign in with their email, and you let them in.</p><div class="ssBigCode">${esc(teamCode)}</div><button class="ssBtn ssWide" data-copyinvite>Share the team code</button>`
          : '<p class="ssMuted ssSmall">Make a code to hand out. People sign in with their email and you let them in.</p><button class="ssBtn ssWide" data-newcode>Make a team code</button>'}</div>` : ''}`,
    (el, close) => {
      const c = el.querySelector('[data-copyinvite]'); if (c) c.addEventListener('click', () => copyInvite());
      const n = el.querySelector('[data-newcode]'); if (n) n.addEventListener('click', async () => { close(); await newCode(); });
      const j = el.querySelector('[data-gojoins]'); if (j) j.addEventListener('click', () => { close(); view.tab = 'home'; draw(); const box = app.querySelector('.ssCardHot'); if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start' }); });
    });
  }

  // Phone alerts (js/schedule-alerts.js).
  function alertsHtml(m, coach, board) {
    const SA = window.ScheduleAlerts; if (!SA) return '';
    const s = SA.state(m);
    const on = board ? ' data-alerts-on="board"' : ' data-alerts-on';
    const what = board ? 'a coach books an open time, asks another coach to change a practice, swaps a time or sends the board a note. You don’t need to OK anything' : coach ? 'another coach sends a change request or a note, someone asks to join, or your team’s schedule changes' : 'the coach posts an update or the team’s schedule changes';
    const body = {
      on: `<p class="ssMuted">This phone gets a buzz when ${esc(what)}.</p><button class="ssBtn ssBtnGhost ssWide" data-alerts-off>Turn off alerts</button>`,
      off: `<p class="ssMuted">Get a buzz on this phone when ${esc(what)}.</p><button class="ssBtn ssWide" ${on}>Turn on alerts</button>`,
      blocked: '<p class="ssMuted">This phone has alerts blocked for this page. Allow notifications for this site in your browser’s settings, then come back here.</p>',
      iphone: '<p class="ssMuted">On an iPhone, tap Share, then Add to Home Screen. Open the Team Schedule from your home screen and turn alerts on there.</p>',
      unsupported: '<p class="ssMuted">This browser can’t show alerts. Chrome on Android works, and so does an iPhone once the page is on its home screen.</p>',
      soon: '<p class="ssMuted">Phone alerts are coming soon.</p>',
    }[s] || '';
    return `<section class="ssCard ssAlerts"><h2>${s === 'on' ? (board ? 'Board phone alerts are on' : 'Phone alerts are on') : (board ? 'Board phone alerts' : 'Phone alerts')}</h2>${body}</section>`;
  }

  /* ---------- Team feed ----------
     Nathan, Dec 9: like SportsYou's, "somebody can post something with
     pictures ... and people can like it and comment on it". Same data as
     the family side's Team Feed (js/team-feed.js): the coach posts
     straight up; a family's post waits for the coach's OK
     (teamFeed/{team}/queue). New here:
       teamFeed/{team}/likes/{pid}/{name}    {n, at}
       teamFeed/{team}/comments/{pid}/{cid}  {n, text, at, uid}
     Only the team (and the board) can see any of it. A photo is redrawn
     at 1280px at most before it leaves the phone, which also drops its
     location. The board sees every team's posts and can pull one out
     (photo and words) to share on the league's Facebook themselves;
     nothing is posted anywhere from here. */
  const fkey = n => String(n || '').trim().slice(0, 60).replace(/[.#$\[\]\/]/g, '_') || '_';
  const photoCache = {};
  function loadPhoto(team, pid) {
    const k = team + '/' + pid;
    if (!photoCache[k]) photoCache[k] = window.dbGet(`teamFeed/${team}/photos/${pid}`).catch(() => null);
    return photoCache[k];
  }
  async function loadFeed(mt, coachSide) {
    const [likes, comments, queue, mine] = await Promise.all([
      window.dbGet(`teamFeed/${mt}/likes`).catch(() => null),
      window.dbGet(`teamFeed/${mt}/comments`).catch(() => null),
      coachSide ? window.dbGet(`teamFeed/${mt}/queue`).catch(() => null) : null,
      !coachSide && who.uid ? window.dbGet(`teamFeed/${mt}/mine/${who.uid}`).catch(() => null) : null,
    ]);
    let myQ = [];
    if (mine) myQ = (await Promise.all(Object.keys(mine).map(pid => window.dbGet(`teamFeed/${mt}/queue/${pid}`).catch(() => null).then(q => q && Object.assign({ id: pid }, q))))).filter(Boolean);
    feed = { likes: likes || {}, comments: comments || {}, queue: queue || {}, mine: myQ };
  }
  const newest = o => Object.keys(o || {}).map(id => Object.assign({ id }, o[id])).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0));
  const myName = () => String(who.name || (me() ? 'Coach' : '')).trim().slice(0, 60);
  const cssEsc = v => (window.CSS && CSS.escape) ? CSS.escape(v) : String(v).replace(/[^\w-]/g, c => '\\' + c);
  const canPost = coach => coach || !!(who.uid && who.kind !== 'coach');
  function postHtml(team, p, coach, opts) {
    opts = opts || {};
    const likes = Object.values((feed.likes || {})[p.id] || {}).filter(Boolean);
    const liked = !!((feed.likes || {})[p.id] || {})[fkey(myName())];
    const cm = newest((feed.comments || {})[p.id]).reverse();
    const open = !!(view.cmOpen || {})[p.id];
    const cmWord = `${cm.length} comment${cm.length === 1 ? '' : 's'}`;
    const likeWord = !likes.length ? '' : likes.length === 1 ? likes[0].n : `${likes[0].n} and ${likes.length - 1} other${likes.length === 2 ? '' : 's'}`;
    return `<article class="ssPostCard" data-pid="${esc(p.id)}">
      <header class="ssPostHead"><i class="ssFace">${esc(String(p.by || '?').trim()[0] || '?')}</i><div><b>${esc(p.by || 'Coach')}</b><span class="ssMuted ssSmall">${opts.team ? `${esc(tname(team))} · ` : ''}${esc(ago(p.ok || p.at))}</span></div>
        ${coach && !opts.board ? `<button class="ssLink ssSmall" data-feed-del="${esc(p.id)}">Take down</button>` : ''}</header>
      ${p.text ? `<p class="ssPostText">${esc(p.text)}</p>` : ''}
      ${p.photo ? `<div class="ssPostPhoto" data-feed-photo="${esc(p.id)}" data-feed-team="${esc(team)}"><span class="ssMuted ssSmall">Loading photo…</span></div>` : ''}
      ${opts.board ? `<div class="ssPostBar"><span class="ssMuted ssSmall">${likes.length} like${likes.length === 1 ? '' : 's'} · ${cm.length} comment${cm.length === 1 ? '' : 's'}</span><button class="ssBtn ssBtnGhost ssFbBtn" data-fbget="${esc(team)}|${esc(p.id)}">Get for Facebook</button></div>` : `
      ${likes.length || cm.length ? `<div class="ssPostStats">${likes.length ? `<span class="ssLikers"><i class="ssHeart" aria-hidden="true">♥</i> ${esc(likeWord)}</span>` : '<span></span>'}${cm.length ? `<button class="ssLink ssSmall" data-cmtoggle="${esc(p.id)}" aria-expanded="${open}">${cmWord}</button>` : ''}</div>` : ''}
      <div class="ssPostBar">
        <button class="ssLikeBtn ${liked ? 'ssLiked' : ''}" data-like="${esc(p.id)}" aria-pressed="${liked}" ${myName() ? '' : 'disabled'}><span aria-hidden="true">${liked ? '♥' : '♡'}</span> Like</button>
        <button class="ssLikeBtn" data-cmfocus="${esc(p.id)}"><span aria-hidden="true">💬</span> Comment</button>
      </div>
      ${open ? `<div class="ssCmts">${cm.map(c => `<div class="ssCmt"><b>${esc(c.n)}</b> ${esc(c.text)}<span class="ssMuted ssSmall"> · ${esc(ago(c.at))}</span>${coach || (who.uid && c.uid === who.uid) ? ` <button class="ssLink ssSmall" data-cmdel="${esc(p.id)}|${esc(c.id)}" aria-label="Delete comment">Delete</button>` : ''}</div>`).join('')}
      ${myName() ? `<div class="ssCmtRow"><input class="ssInput" data-cmin="${esc(p.id)}" maxlength="300" placeholder="Add a comment…" aria-label="Add a comment"><button class="ssBtn" data-cmsend="${esc(p.id)}">Send</button></div>` : ''}</div>` : ''}`}
    </article>`;
  }
  function newsHtml(m, coach) {
    const mt = myTeam();
    const list = newest(posts).filter(p => p.ok && (p.text || p.photo)).slice(0, 40);
    const waiting = coach ? newest(feed.queue).filter(q => q.st === 'pending').reverse() : [];
    const changes = Object.values(st.log || {}).filter(l => l && l.team === mt).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 15);
    const compose = canPost(coach) ? `<section class="ssCard ssCompose">
        <textarea id="ssPost" class="ssInput" rows="2" maxlength="500" placeholder="${coach ? 'Practice moves to 6 tonight. Bring water.' : 'Great catch today! Team dinner Friday…'}">${esc(draft.text)}</textarea>
        <div id="ssPreview">${draft.photo ? `<div class="ssPreview"><img src="${esc(draft.photo.data)}" alt="Your photo"><button class="ssX" data-unpick aria-label="Remove the photo">×</button></div>` : ''}</div>
        <div class="ssComposeRow"><label class="ssBtn ssBtnGhost ssPick">Add a photo<input id="ssFile" type="file" accept="image/*" hidden></label><button class="ssBtn" data-post>${coach ? 'Post' : 'Send to the coach'}</button></div>
        <p class="ssMuted ssSmall">${coach ? `Everyone on ${esc(tname(mt))} sees it right away.` : 'Only the team sees posts. The coach okays each one first.'}</p></section>`
      : '<p class="ssMuted ssSmall">To post, sign in with your own email.</p>';
    return `
      ${compose}
      ${waiting.length ? `<section class="ssCard ssCardHot"><h2>Waiting for your OK</h2>${waiting.map(q => `<div class="ssReq ssWait">${q.data ? `<img class="ssWaitImg" src="${esc(q.data)}" alt="Photo waiting for your OK">` : ''}<div>${q.text ? esc(q.text) : ''}<div class="ssMuted ssSmall">From ${esc(q.by)} · ${esc(ago(q.at))}</div></div>
        <div class="ssReqBtns"><button class="ssBtn" data-feed-ok="${esc(q.id)}">Post it</button><button class="ssBtn ssBtnGhost" data-feed-no="${esc(q.id)}">Not now</button></div></div>`).join('')}</section>` : ''}
      ${feed.mine.length ? `<section class="ssCard"><h2>Your posts</h2>${feed.mine.map(q => `<div class="ssReq">${q.data ? `<img class="ssWaitImg" src="${esc(q.data)}" alt="Your photo">` : ''}<div>${esc(q.text || '')}<div class="ssMuted ssSmall">${q.st === 'declined' ? 'Not posted' : 'Waiting for the coach'} · ${esc(ago(q.at))}</div></div><div class="ssReqBtns"><button class="ssBtn ssBtnGhost" data-feed-cancel="${esc(q.id)}">${q.st === 'declined' ? 'Clear' : 'Take it back'}</button></div></div>`).join('')}</section>` : ''}
      <div class="ssFeed">${list.length ? list.map(p => postHtml(mt, p, coach)).join('') : '<p class="ssEmpty">Nothing posted yet. Be the first.</p>'}</div>
      <details class="ssCard ssChanges"><summary><h2>Schedule changes</h2></summary>
        ${changes.length ? changes.map(l => `<div class="ssMsg"><div>${esc(l.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(l.at))}</div></div>`).join('') : '<p class="ssMuted">No changes yet.</p>'}</details>`;
  }
  // The board: every team's posts on this field, newest first, each one
  // ready to pull out for the league's Facebook.
  async function loadBoardFeed() {
    const ids = Object.keys(st.teams);
    const got = await Promise.all(ids.map(id => Promise.all([window.dbGet(`teamFeed/${id}/posts`).catch(() => null), window.dbGet(`teamFeed/${id}/likes`).catch(() => null), window.dbGet(`teamFeed/${id}/comments`).catch(() => null)])));
    boardFeed = { field: view.fieldId, list: [] };
    ids.forEach((id, i) => {
      newest(got[i][0]).filter(p => p.ok && (p.text || p.photo)).forEach(p => boardFeed.list.push({ team: id, p }));
      Object.keys(got[i][1] || {}).forEach(pid => { feed.likes[pid] = feed.likes[pid] || got[i][1][pid]; });
      Object.keys(got[i][2] || {}).forEach(pid => { feed.comments[pid] = feed.comments[pid] || got[i][2][pid]; });
    });
    boardFeed.list.sort((a, b) => (b.p.ok || b.p.at || 0) - (a.p.ok || a.p.at || 0));
  }
  function boardFeedHtml() {
    if (!boardFeed || boardFeed.field !== view.fieldId) {
      loadBoardFeed().then(() => { if (view.tab === 'chat' && view.chat === 'feeds') draw(); });
      return '<p class="ssLoading">Loading every team’s posts…</p>';
    }
    const team = view.feedTeam || '';
    const list = boardFeed.list.filter(x => !team || x.team === team).slice(0, 60);
    return `<p class="ssMuted ssSmall">Every team’s posts on ${esc(fields[view.fieldId] ? fields[view.fieldId].name : 'the field')}. Tap Get for Facebook to save the photo and copy the words. Nothing is posted from here.</p>
      <div class="ssPills ssPillsWrap"><button class="ssPill ${team ? '' : 'ssPillOn'}" data-feedteam="">All teams</button>${Object.keys(st.teams).map(id => `<button class="ssPill ${team === id ? 'ssPillOn' : ''}" data-feedteam="${esc(id)}">${esc(tname(id))}</button>`).join('')}</div>
      <div class="ssFeed">${list.length ? list.map(x => postHtml(x.team, Object.assign({ id: x.p.id }, x.p), false, { board: true, team: true })).join('') : '<p class="ssEmpty">No posts yet.</p>'}</div>`;
  }
  async function openFbPull(team, pid) {
    const p = (boardFeed && boardFeed.list.find(x => x.team === team && x.p.id === pid) || {}).p; if (!p) return;
    const ph = p.photo ? await loadPhoto(team, pid) : null;
    const caption = `${p.text ? p.text.trim() + '\n\n' : ''}${tname(team)} · Lunenburg Youth Baseball & Softball`;
    const ext = ph && /image\/png/.test(ph.type || ph.data || '') ? 'png' : 'jpg';
    const file = `${tname(team).replace(/\W+/g, '-')}-${new Date(p.ok || p.at).toISOString().slice(0, 10)}.${ext}`;
    sheet(`<div class="ssSheetTop"><h2>For Facebook</h2><button class="ssX" data-close aria-label="Close">×</button></div>
      ${ph && ph.data ? `<img class="ssFbImg" src="${esc(ph.data)}" alt="The post’s photo"><a class="ssBtn ssWide ssDl" href="${esc(ph.data)}" download="${esc(file)}" data-fbsave>Save the photo</a>` : ''}
      <label class="ssLabel" for="ssFbText">Words to go with it</label>
      <textarea id="ssFbText" class="ssInput" rows="4">${esc(caption)}</textarea>
      <button class="ssBtn ssWide" data-fbcopy>Copy the words</button>
      <p class="ssMuted ssSmall">Then post it on the league’s Facebook yourself. Nothing is posted from here.</p>`,
    el => {
      el.querySelector('[data-fbcopy]').addEventListener('click', async () => {
        const ta = el.querySelector('#ssFbText');
        try { await navigator.clipboard.writeText(ta.value); window.showToast('Copied.', 'info'); } catch (e) { ta.focus(); ta.select(); window.showToast('Press and hold to copy.', 'info'); }
      });
      const dl = el.querySelector('[data-fbsave]');
      if (dl && window.__ssSaveFile) dl.addEventListener('click', e => { e.preventDefault(); window.__ssSaveFile(file, ph.data, true); });
    });
  }
  function shrinkPhoto(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res({ data: c.toDataURL('image/jpeg', 0.82), w: c.width, h: c.height });
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not a photo')); };
      img.src = url;
    });
  }
  function paintPhotos() {
    app.querySelectorAll('[data-feed-photo]').forEach(box => loadPhoto(box.dataset.feedTeam, box.dataset.feedPhoto).then(ph => {
      box.innerHTML = ph && ph.data && /^data:image\//.test(ph.data) ? `<img src="${esc(ph.data)}" alt="Team photo" loading="lazy">` : '<span class="ssMuted ssSmall">Photo not available</span>';
    }));
  }
  function wireFeed(on) {
    const mt = myTeam(), base = `teamFeed/${mt}`;
    const ta = app.querySelector('#ssPost');
    if (ta) ta.addEventListener('input', () => { draft.text = ta.value; });
    const file = app.querySelector('#ssFile');
    if (file) file.addEventListener('change', async () => {
      const f = file.files && file.files[0]; if (!f) return;
      if (!/^image\//.test(f.type)) { window.showToast('Pick a photo.'); return; }
      try { draft.photo = await shrinkPhoto(f); } catch (e) { window.showToast('That photo didn’t load. Try another.'); return; }
      draw();
    });
    on('[data-unpick]', () => { draft.photo = null; draw(); });
    on('[data-post]', b => busy(b, async () => {
      const ta = app.querySelector('#ssPost'); if (ta) draft.text = ta.value;
      const m = me(), coach = !!(m === mt || who.isBoard), text = String(draft.text || '').trim().slice(0, 500), photo = draft.photo;
      if (!text && !photo) { window.showToast('Add a photo or a few words.'); return; }
      if (photo && photo.data.length > 1900000) { window.showToast('That photo is too big. Try another.'); return; }
      const now = Date.now(), pid = now.toString(36) + Math.random().toString(36).slice(2, 8), by = myName() || 'Coach';
      const u = {};
      if (coach) {
        u[`${base}/posts/${pid}`] = { kind: photo ? 'photo' : 'shout', text, by, uid: who.uid || 'coach', at: now, ok: now, okBy: by, photo: !!photo };
        if (photo) u[`${base}/photos/${pid}`] = { type: 'image/jpeg', data: photo.data, w: photo.w, h: photo.h };
      } else {
        u[`${base}/queue/${pid}`] = Object.assign({ uid: who.uid, by, kind: photo ? 'photo' : 'shout', text, st: 'pending', at: now }, photo ? { type: 'image/jpeg', data: photo.data, w: photo.w, h: photo.h } : {});
        u[`${base}/mine/${who.uid}/${pid}`] = true;
      }
      try { await window.dbUpdate(u); } catch (e) { window.showToast('That didn’t post. Try again.'); return; }
      draft = { text: '', photo: null };
      window.showToast(coach ? 'Posted to the team.' : 'Sent. It shows up once the coach okays it.', 'info'); await reload();
    }));
    on('[data-feed-ok]', b => busy(b, async () => {
      const q = Object.assign({ id: b.dataset.feedOk }, feed.queue[b.dataset.feedOk]), now = Date.now(), by = myName() || 'Coach';
      const u = { [`${base}/posts/${q.id}`]: { kind: q.kind, text: q.text || '', by: q.by, uid: q.uid, at: q.at, ok: now, okBy: by, photo: !!q.data }, [`${base}/queue/${q.id}`]: null, [`${base}/mine/${q.uid}/${q.id}`]: null };
      if (q.data) u[`${base}/photos/${q.id}`] = { type: q.type || 'image/jpeg', data: q.data, w: q.w || 0, h: q.h || 0 };
      try { await window.dbUpdate(u); } catch (e) { window.showToast('That didn’t go through. Try again.'); return; }
      await reload();
    }));
    on('[data-feed-no]', b => busy(b, async () => {
      const id = b.dataset.feedNo, rec = Object.assign({}, feed.queue[id], { st: 'declined' });
      try { await window.dbPut(`${base}/queue/${id}`, rec); } catch (e) { return; }
      await reload();
    }));
    on('[data-feed-cancel]', b => busy(b, async () => { const id = b.dataset.feedCancel; await window.dbUpdate({ [`${base}/queue/${id}`]: null, [`${base}/mine/${who.uid}/${id}`]: null }).catch(() => {}); await reload(); }));
    on('[data-feed-del]', b => busy(b, async () => {
      const id = b.dataset.feedDel;
      await window.dbUpdate({ [`${base}/posts/${id}`]: null, [`${base}/photos/${id}`]: null, [`${base}/likes/${id}`]: null, [`${base}/comments/${id}`]: null }).catch(() => {});
      delete photoCache[mt + '/' + id]; await reload();
    }));
    on('[data-like]', async b => {
      const id = b.dataset.like, k = fkey(myName()), had = !!((feed.likes[id] || {})[k]);
      const rec = had ? null : { n: myName(), at: Date.now() };
      feed.likes[id] = Object.assign({}, feed.likes[id]); if (rec) feed.likes[id][k] = rec; else delete feed.likes[id][k];
      draw();
      try { await window.dbPut(`${base}/likes/${id}/${k}`, rec); } catch (e) { window.showToast('That didn’t save.'); }
    });
    const cmOpen = (id, v) => { view.cmOpen = Object.assign({}, view.cmOpen, { [id]: v }); draw(); };
    on('[data-cmtoggle]', b => cmOpen(b.dataset.cmtoggle, !(view.cmOpen || {})[b.dataset.cmtoggle]));
    on('[data-cmfocus]', b => { const id = b.dataset.cmfocus; if (!(view.cmOpen || {})[id]) cmOpen(id, true); const i = app.querySelector(`[data-cmin="${cssEsc(id)}"]`); if (i) i.focus(); });
    const send = async id => {
      const i = app.querySelector(`[data-cmin="${cssEsc(id)}"]`), text = String(i ? i.value : '').trim().slice(0, 300);
      if (!text) return;
      const now = Date.now(), cid = now.toString(36) + Math.random().toString(36).slice(2, 6), rec = { n: myName(), text, at: now, uid: who.uid || 'coach' };
      try { await window.dbPut(`${base}/comments/${id}/${cid}`, rec); } catch (e) { window.showToast('That didn’t send. Try again.'); return; }
      feed.comments[id] = Object.assign({}, feed.comments[id], { [cid]: rec });
      draw();
    };
    on('[data-cmsend]', b => send(b.dataset.cmsend));
    app.querySelectorAll('[data-cmin]').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(i.dataset.cmin); } }));
    on('[data-cmdel]', async b => {
      const [pid, cid] = b.dataset.cmdel.split('|');
      try { await window.dbPut(`${base}/comments/${pid}/${cid}`, null); } catch (e) { return; }
      feed.comments[pid] = Object.assign({}, feed.comments[pid]); delete feed.comments[pid][cid]; draw();
    });
    on('[data-feedteam]', b => { view.feedTeam = b.dataset.feedteam; draw(); });
    on('[data-fbget]', b => { const [t, id] = b.dataset.fbget.split('|'); openFbPull(t, id); });
    paintPhotos();
  }

  /* ---------- Messages ---------- */
  /* ---------- Board messages (Nathan, Dec 15) ----------
     "as league board, if all fields are doing this, you should be able to
     message: teams, teams using a field, divisions or programs". In the app
     only: the note lands in each picked team's Requests. No texts, no email. */
  let boardDir = null, boardDirBusy = false;
  async function loadBoardDir() {
    const ids = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const states = await Promise.all(ids.map(id => id === view.fieldId ? st : A.loadField(id)));
    const byId = {};
    ids.forEach((fid, i) => Object.entries((states[i] || {}).teams || {}).forEach(([tid, t]) => {
      t = t || {};
      const x = byId[tid] || (byId[tid] = { id: tid, name: t.name || tid, division: '', fields: [], program: '' });
      x.fields.push(fid);
      if (!x.division && t.division) x.division = t.division;
    }));
    const teams = Object.values(byId);
    teams.forEach(t => {
      const sport = (fields[t.fields[0]] || {}).sport || '';
      t.program = /softball/i.test(t.division) ? 'Softball' : /baseball|t-?ball|minors|majors|rookies/i.test(t.division) ? 'Baseball' : sport || 'Other';
      if (!t.division) t.division = 'No division';
    });
    teams.sort((a, b) => a.program.localeCompare(b.program) || a.division.localeCompare(b.division, undefined, { numeric: true }) || a.name.localeCompare(b.name));
    boardDir = { fieldIds: ids, teams };
  }
  // Who a board message can go to, as one short dropdown (Nathan, Dec 15:
  // a wall of every team's chip "isn't going to work"). Each choice is
  // [key, label, team ids]; picks show as small chips that can be taken off.
  function bmOptions() {
    const ts = boardDir ? boardDir.teams : [], groups = [];
    const by = keyOf => { const out = []; ts.forEach(t => { const k = keyOf(t); let g = out.find(x => x[1] === k); if (!g) out.push(g = ['', k, []]); g[2].push(t.id); }); return out; };
    groups.push(['Everyone', [['all', 'Every team in the league', ts.map(t => t.id)]]]);
    groups.push(['Programs', by(t => t.program).map(g => ['p:' + g[1], 'All ' + g[1].toLowerCase(), g[2]])]);
    groups.push(['Divisions', by(t => t.division).map(g => ['d:' + g[1], g[1], g[2]])]);
    groups.push(['Fields', (boardDir ? boardDir.fieldIds : []).map(fid => ['f:' + fid, 'Teams on ' + ((fields[fid] || {}).name || fid), ts.filter(t => t.fields.includes(fid)).map(t => t.id)]).filter(g => g[2].length)]);
    groups.push(['One team', ts.map(t => ['t:' + t.id, t.name + (t.division && t.division !== 'No division' ? ` (${t.division})` : ''), [t.id]])]);
    return groups.filter(g => g[1].length);
  }
  function bmFind(key) { for (const [, opts] of bmOptions()) { const o = opts.find(x => x[0] === key); if (o) return o; } return null; }
  function bmTargets() {
    const ids = [];
    (view.bmPick || []).forEach(k => { const o = bmFind(k); if (o) o[2].forEach(id => { if (!ids.includes(id)) ids.push(id); }); });
    return ids;
  }
  function bmTeam(id) { return (boardDir ? boardDir.teams : []).find(t => t.id === id) || { id, name: id, fields: [view.fieldId] }; }
  function boardMsgHtml() {
    if (!boardDir) {
      if (!boardDirBusy) { boardDirBusy = true; loadBoardDir().then(() => { boardDirBusy = false; draw(); }, () => { boardDirBusy = false; boardDir = { fieldIds: [], teams: [] }; draw(); }); }
      return '<section class="ssCard ssBm"><h2>Message coaches</h2><p class="ssMuted">Getting every field’s teams…</p></section>';
    }
    const pick = view.bmPick || [], to = bmTargets(), opts = bmOptions();
    const pl = n => `${n} team${n === 1 ? '' : 's'}`;
    const names = to.map(id => bmTeam(id).name);
    const chips = pick.map(k => { const o = bmFind(k); return o ? `<button class="ssBmChip ssBmChipOn" data-bmdrop="${esc(k)}" aria-label="Take off ${esc(o[1])}">${esc(o[1])} <span aria-hidden="true">×</span></button>` : ''; }).join('');
    const sent = Object.values(leagueBox).filter(n => n && n.kind === 'sent').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 5);
    return `<section class="ssCard ssBm"><h2>Message coaches</h2>
      <p class="ssMuted ssSmall">It shows in their Requests in this app.</p>
      <label class="ssLabel" for="ssBmTo">To</label>
      <select id="ssBmTo" class="ssInput"><option value="">${pick.length ? 'Add more…' : 'Pick who it goes to…'}</option>${opts.map(([g, list]) => `<optgroup label="${esc(g)}">${list.filter(o => !pick.includes(o[0])).map(([k, label, tids]) => `<option value="${esc(k)}">${esc(label)}${k.startsWith('t:') ? '' : ` · ${pl(tids.length)}`}</option>`).join('')}</optgroup>`).join('')}</select>
      ${chips ? `<div class="ssBmChips">${chips}</div>` : ''}
      ${to.length ? `<p class="ssBmTo">Goes to ${pl(to.length)}: ${esc(names.slice(0, 5).join(', '))}${names.length > 5 ? ` and ${names.length - 5} more` : ''}.</p>` : ''}
      <label class="ssLabel" for="ssBmText">Message</label>
      <textarea id="ssBmText" class="ssInput" rows="3" maxlength="200" placeholder="Fields are closed tonight because of rain. Practices pick back up tomorrow.">${esc(view.bmText || '')}</textarea>
      <button class="ssBtn ssWide" data-bmsend ${to.length ? '' : 'disabled'}>${to.length ? `Send to ${pl(to.length)}` : 'Send'}</button>
      ${sent.length ? `<h3 class="ssExpH">Sent</h3>${sent.map(n => `<div class="ssMsg"><div>${esc(n.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(n.at))}</div></div>`).join('')}` : ''}
    </section>`;
  }
  function bmLabel(to) {
    const named = (view.bmPick || []).map(k => { const o = bmFind(k); return o ? (k === 'all' ? 'every team' : o[1].replace(/^Teams on/, 'teams on').replace(/^All /, 'all ')) : ''; }).filter(Boolean);
    return named.length > 3 ? `${named.slice(0, 3).join(', ')} and ${named.length - 3} more` : named.join(', ');
  }

  function msgsHtml(m, toAnswer, toOk) {
    const s = st.settings;
    const when = key => { const sl = T.slotAt(st.slots, key); return key ? T.fmtKey(key, s, sl) : ''; };
    // Every change request reads the same way: one row for each side, not
    // a sentence. A swap is one kind; a coach can also just ask for a time
    // (Nathan, Dec 9: "it doesn't have to be a trade"). The tab is called
    // Requests (Nathan, Dec 9: "Chat can be changed to requests").
    const trade = (top, rows, note, foot, btns) => `<div class="ssTrade">
          <p class="ssTradeFrom">${top}</p>
          <div class="ssTradeRows">${rows.filter(Boolean).map(([lbl, key, get]) => `<div class="ssTradeRow ${get ? 'ssTradeGet' : 'ssTradeGive'}"><span class="ssTradeLbl">${esc(lbl)}</span><span>${two(key)}</span></div>`).join('')}</div>
          ${note ? `<p class="ssTradeNote">“${esc(note)}”</p>` : ''}${foot ? `<p class="ssMuted ssSmall ssTradeFoot">${foot}</p>` : ''}${btns ? `<div class="ssReqBtns">${btns}</div>` : ''}</div>`;
    const two = key => { const w = when(key), i = w.indexOf(', '); return i > 0 ? `<b>${esc(w.slice(0, i))}</b><br>${esc(w.slice(i + 2))}` : `<b>${esc(w)}</b>`; };
    const reqs = Object.entries(st.requests || {});
    const asked = m ? reqs.filter(([, r]) => r && (r.st === 'pending' || r.st === 'agreed') && r.from === m) : [];
    const waitingOk = m ? reqs.filter(([, r]) => r && r.st === 'agreed' && r.to === m) : [];
    const items = Object.entries(inbox).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30);
    const others = Object.keys(st.teams).filter(id => id !== m);
    const coord = coordName();
    const toBoard = who.isBoard ? Object.entries(leagueBox).filter(([, n]) => n && n.kind !== 'sent').sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30) : [];
    return `
      ${toOk.length ? `<section class="ssCard ssCardHot"><h2>Waiting for your OK</h2><p class="ssMuted">Both coaches said yes. Nothing moves until you OK it.</p>
        ${toOk.map(([rid, r]) => trade(`<b>${esc(tname(r.from))}</b> and <b>${esc(tname(r.to))}</b> agreed to a change`,
          [r.give && [`${tname(r.from)} gives`, r.give, false], [`${tname(r.to)} gives`, r.want, !r.give]], r.note, '',
          `<button class="ssBtn" data-approve="${esc(rid)}">OK it</button><button class="ssBtn ssBtnGhost" data-turndown="${esc(rid)}">Turn down</button>`)).join('')}</section>` : ''}
      ${toAnswer.length ? `<section class="ssCard ssCardHot"><h2>${toAnswer.length > 1 ? 'Change requests for you' : 'Change request for you'}</h2>
        ${toAnswer.map(([rid, r]) => `<div class="ssTrade">
          <p class="ssTradeFrom"><b>${esc(tname(r.from))}</b> ${r.give ? 'asks to swap times' : 'asks for your time'}</p>
          <div class="ssTradeRows">
            <div class="ssTradeRow ssTradeGive"><span class="ssTradeLbl">You give</span><span>${two(r.want)}</span></div>
            ${r.give ? `<div class="ssTradeRow ssTradeGet"><span class="ssTradeLbl">You get</span><span>${two(r.give)}</span></div>` : ''}
          </div>
          ${r.note ? `<p class="ssTradeNote">“${esc(r.note)}”</p>` : ''}
          <div class="ssReqBtns"><button class="ssBtn" data-accept="${esc(rid)}">Say yes</button><button class="ssBtn ssBtnGhost" data-decline="${esc(rid)}">No thanks</button></div></div>`).join('')}
        <p class="ssMuted ssSmall">Say yes and the times move right away. The league board gets told.</p></section>` : ''}
      ${asked.length || waitingOk.length ? `<section class="ssCard"><h2>Waiting</h2>
        ${asked.map(([rid, r]) => trade(`Your change request to <b>${esc(tname(r.to))}</b>`,
          [r.give && ['You give', r.give, false], ['You get', r.want, true]], r.note,
          r.st === 'agreed' ? `${esc(tname(r.to))} said yes. The coordinator OKs it next.` : `Waiting on ${esc(tname(r.to))}.`,
          `<button class="ssBtn ssBtnGhost" data-withdraw="${esc(rid)}">Cancel</button>`)).join('')}
        ${waitingOk.map(([, r]) => trade(`Change request from <b>${esc(tname(r.from))}</b>`,
          [['You give', r.want, false], r.give && ['You get', r.give, true]], r.note, 'You said yes. The coordinator OKs it next.', '')).join('')}</section>` : ''}
      ${who.isBoard ? boardMsgHtml() : ''}
      ${m || !who.isBoard ? `<section class="ssCard">
        <h2>Send a note</h2>
        <label class="ssLabel" for="ssTo">To</label>
        <select id="ssTo" class="ssInput"><option value="*">Every coach on ${esc(fields[view.fieldId].name)}</option>${m ? `<option value="${A.LEAGUE_INBOX}">${esc(coord)}</option>` : ''}${others.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>
        <label class="ssLabel" for="ssNote">Message</label>
        <textarea id="ssNote" class="ssInput" rows="3" maxlength="200" placeholder="Running 10 minutes late Tuesday, we’ll be off by 7:10."></textarea>
        <button class="ssBtn ssWide" data-send>Send</button>
      </section>` : ''}
      ${who.isBoard ? `<section class="ssCard"><h2>Bookings, swaps and notes</h2>
        ${toBoard.length ? toBoard.map(([, n]) => `<div class="ssMsg ${n.read ? '' : 'ssMsgNew'}"><div>${esc(n.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(n.at))}</div></div>`).join('') : '<p class="ssMuted">Nothing yet. Coach bookings, change requests and notes show here.</p>'}</section>` : ''}
      ${m ? `<section class="ssCard"><h2>Messages</h2>
        ${items.length ? items.map(([id, n]) => `<div class="ssMsg ${n.read || n.kind === 'sent' ? '' : 'ssMsgNew'}${n.from === A.LEAGUE_INBOX ? ' ssMsgBoard' : ''}"><div>${esc(n.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(n.at))}</div></div>`).join('') : '<p class="ssMuted">No messages yet.</p>'}</section>` : ''}`;
  }
  function ago(at) {
    if (!at) return '';
    const mins = Math.round((Date.now() - at) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    if (mins < 60 * 24) return `${Math.round(mins / 60)} hr ago`;
    const d = new Date(at);
    return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  }

  /* ---------- Sheets (pop-ups) ---------- */
  // js/rsvp.js and js/field-directions.js open their lists in the app's
  // info pop-up; on this page that's a sheet.
  if (!window.openInfoModal) {
    window.openInfoModal = (title, html) => sheet(`<div class="ssSheetTop"><h2>${esc(title)}</h2><button class="ssX" data-close aria-label="Close">×</button></div><div id="infoModalBody">${html}</div>`, () => {});
  }
  function sheet(html, onWire) {
    const back = document.createElement('div');
    back.className = 'ssSheetBack';
    back.innerHTML = `<div class="ssSheet" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(back);
    const close = () => { back.remove(); if (live.dirty) liveKick(); };
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    onWire(back.querySelector('.ssSheet'), close);
    const first = back.querySelector('button:not([data-close]), input, select, textarea');
    if (first) first.focus();
  }
  // The board lets a coach in: their email and team. They sign in here
  // with that email (link or Google) and land on their team.
  function coachInviteHtml() {
    const teams = Object.assign({}, fieldTeams);
    Object.keys(st.teams || {}).forEach(id => { if (!teams[id]) teams[id] = tname(id); });
    const ids = Object.keys(teams).sort((a, b) => String(teams[a]).localeCompare(String(teams[b])));
    if (!ids.length) return '<section class="ssCard"><h2>Add a coach</h2><p class="ssMuted">No teams on the fields yet. Add teams to a field first.</p></section>';
    return `<section class="ssCard"><h2>Add a coach</h2>
      <p class="ssMuted">Type the coach’s email and pick their team. When they sign in here with that email, by the emailed link or Google, they’re in. Nothing is sent to them, so tell them yourself.</p>
      <label class="ssLabel" for="ssInvTeam">Team</label>
      <select id="ssInvTeam" class="ssInput"><option value="">Pick a team</option>${ids.map(id => `<option value="${esc(id)}">${esc(teams[id])}</option>`).join('')}</select>
      <label class="ssLabel" for="ssInvEmail">Coach’s email</label>
      <input id="ssInvEmail" class="ssInput" type="email" autocomplete="off" inputmode="email" maxlength="120" placeholder="coach@example.com">
      <button class="ssBtn ssWide" data-sendinvite>Add coach</button>
      <h3 class="ssSubH">Waiting to sign in</h3>
      <div data-invites data-teams="${esc(ids.join(' '))}"><p class="ssMuted ssSmall">Looking…</p></div></section>`;
  }
  async function loadInvites(box) {
    const ids = (box.dataset.teams || '').split(' ').filter(Boolean);
    const lists = await Promise.all(ids.map(id => window.dbGet(window.inviteByTeamPath(id)).catch(() => null)));
    const rows = [];
    lists.forEach((l, i) => Object.keys(l || {}).forEach(k => { const v = l[k]; if (v && v.role === 'coach') rows.push({ team: ids[i], key: k, email: v.email || k.replace(/,/g, '.'), at: v.createdAt || 0 }); }));
    rows.sort((a, b) => b.at - a.at);
    box.innerHTML = rows.length
      ? `<ul class="ssInvList">${rows.map(r => `<li><span><b>${esc(r.email)}</b> · ${esc(fieldTeams[r.team] || tname(r.team))}</span><button class="ssLink" data-uninvite="${esc(r.team + '|' + r.key)}">Remove</button></li>`).join('')}</ul>`
      : '<p class="ssMuted ssSmall">Nobody waiting. Coaches drop off this list once they sign in.</p>';
    box.querySelectorAll('[data-uninvite]').forEach(b => b.addEventListener('click', () => busy(b, async () => {
      const [team, key] = b.dataset.uninvite.split('|');
      try { await window.dbUpdate({ [window.invitePath(key, team)]: null, [window.inviteByTeamPath(team, key)]: null }); }
      catch (e) { window.showToast('That didn’t save.'); return; }
      loadInvites(box);
    })));
  }
  function busy(btn, fn) {
    if (btn.disabled) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    return Promise.resolve(fn()).finally(() => { btn.disabled = false; btn.textContent = label; });
  }

  function openBook(key) {
    const s = st.settings, [d, t] = key.split('/');
    const b = T.blocksFor(s, d).find(x => x.start === t);
    if (!b) return;
    // The board books for a team it picks here, not from the page's top.
    const forTeam = who.isBoard && !me();
    const teamIds = Object.keys(st.teams).sort((a, x) => tname(a).localeCompare(tname(x)));
    let m = forTeam ? '' : me();
    if (forTeam && !teamIds.length) { window.showToast('No teams on this field yet.', 'info'); return; }
    const lens = T.practiceLengths(s, d, b);
    const weeklyFor = team => team ? T.planImport(st, [{ team, day: parse(d).getDay(), start: t, kind: 'practice', mins: lens[lens.length - 1] }], d).filter(p => p.ok).length : 0;
    const weekly = forTeam ? 2 : weeklyFor(m);
    sheet(`
      <h2>Book a practice</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))} · ${esc(fields[view.fieldId].name)}</p>
      ${forTeam ? `<label class="ssLabel" for="ssBookTeam">For which team?</label>
      <select id="ssBookTeam" class="ssInput"><option value="">Pick a team</option>${teamIds.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>` : ''}
      <p class="ssLabel">How long?</p>
      <div class="ssLens">${lens.map((l, i) => `<button class="ssLen ${i === lens.length - 1 ? 'ssLenOn' : ''}" data-len="${l}">${esc(lenWords(l))}<span class="ssMuted"> to ${esc(T.fmtTime(addMins(t, l)))}</span></button>`).join('')}</div>
      ${weekly > 1 ? `<label class="ssCheck"><input type="checkbox" data-weekly> Every ${esc(DAY_LONG[parse(d).getDay()])} at ${esc(T.fmtTime(t))} while it’s open${forTeam ? '' : ` <span class="ssMuted">(about ${weekly} weeks)</span>`}</label>` : ''}
      <label class="ssLabel" for="ssBookNote">Note <span class="ssMuted">(optional)</span></label>
      <input id="ssBookNote" class="ssInput" maxlength="120" placeholder="Pitchers only, bring helmets">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Book it</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => {
      let len = lens[lens.length - 1];
      el.querySelectorAll('[data-len]').forEach(x => x.addEventListener('click', () => { len = Number(x.dataset.len); el.querySelectorAll('[data-len]').forEach(y => y.classList.toggle('ssLenOn', y === x)); }));
      const teamSel = el.querySelector('#ssBookTeam');
      if (teamSel) teamSel.addEventListener('change', () => { m = teamSel.value; });
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        if (forTeam && !m) { window.showToast('Pick the team first.', 'info'); return; }
        if (forTeam) { const c = T.canBook(st, m, key, 'practice', today()); if (!c.ok && !/practices? that week/.test(c.why || '')) { window.showToast(c.why || 'That time can’t be booked for them.', 'info'); return; } }
        const note = el.querySelector('#ssBookNote').value.trim();
        const wk = el.querySelector('[data-weekly]');
        if (wk && wk.checked) {
          const fresh = await A.loadField(view.fieldId);
          const plan = T.planImport(fresh, [{ team: m, day: parse(d).getDay(), start: t, kind: 'practice', mins: len, note }], d);
          const res = await A.savePlan(view.fieldId, plan, opts(), 'from the Practice Schedule');
          close();
          const skipped = plan.filter(p => !p.ok).length;
          window.showToast(`Booked ${res.saved} ${DAY_LONG[parse(d).getDay()]}${res.saved === 1 ? '' : 's'}.${skipped || res.failed.length ? ` ${skipped + res.failed.length} couldn’t be booked (taken, your weekly limit, or kept for games).` : ''}`, 'info');
        } else {
          const ok = await A.book(view.fieldId, key, m, len, note, opts());
          if (ok !== true) return;
          close();
        }
        await reload();
      }));
    });
  }

  function openMine(key) {
    const slot = T.slotAt(st.slots, key), [d, t] = key.split('/');
    if (!slot) return;
    const end = slot.mins ? addMins(t, slot.mins) : '';
    sheet(`
      <h2>${slot.team === me() ? 'Your practice' : esc(tname(slot.team))}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(end ? range(t, end) : T.fmtTime(t))}</p>
      ${slot.note ? `<p class="ssMuted">“${esc(slot.note)}”</p>` : ''}
      <p class="ssMuted">Need a different time? Cancel this one, then book an open time.</p>
      <div class="ssSheetBtns"><button class="ssBtn ssBtnDanger" data-do>Cancel this practice</button><button class="ssBtn ssBtnGhost" data-close>Keep it</button></div>`,
    (el, close) => {
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        const ok = await A.release(view.fieldId, key, opts());
        if (ok === false) { window.showToast('That didn’t save. Try again.'); return; }
        close(); await reload();
      }));
    });
  }

  /* ---------- An event's own page ----------
     Nathan, Dec 9: "when I click on the event, I expect to see the event
     info, the location, the information to say yes or no, I'm going to
     attend or not". The same as the family side's cards: what and when,
     the field's banner with what's there and Directions (the drive's
     miles and minutes, js/field-directions.js), and Going / Not going /
     Need a ride with rides and seats (js/rsvp.js), saved on the team as
     teams/{team}/rsvp/f-{field}_{date}_{time}. The coach's own practice
     keeps Change; anything else can open its day on the Field. */
  const FACT = {
    when: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
    where: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    vs: '<path d="M4 5l7 7M4 19l7-7M20 5l-7 7M20 19l-7-7"/>',
    note: '<path d="M5 4h14v12l-4 4H5zM15 20v-4h4"/>',
  };
  const fact = (icon, b, sub) => `<div class="ssFact"><svg viewBox="0 0 24 24" aria-hidden="true">${FACT[icon]}</svg><div><b>${esc(b)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div></div>`;
  // The league's list of fields (data/league-info.json): addresses and map pins.
  let facilitiesP = null;
  function facilities() {
    if (!facilitiesP) facilitiesP = (window.LeagueInfo && window.LeagueInfo.ensureLoaded ? window.LeagueInfo.ensureLoaded()
      : fetch('data/league-info.json?v=' + (window.BUILD_V || '')).then(r => r.json())).then(i => (i && i.facilities) || []).catch(() => []);
    return facilitiesP;
  }
  function openEvent(key) {
    const slot = T.slotAt(st.slots, key); if (!slot) return;
    const [d, time] = key.split('/'), t = today(), past = d < t, m = me(), mt = myTeam(), f = fields[view.fieldId] || {};
    const x = Object.assign({ key, date: d, time }, slot), game = x.kind === 'game';
    const ours = !!(mt && T.involves(x, mt)), team = ours ? mt : '';
    const end = !game && x.mins ? addMins(time, x.mins) : '';
    const when = end ? `${range(time, end)} · ${lenWords(Number(x.mins))}` : T.fmtTime(time);
    const away = game && ours && x.oppTeam === mt;
    const opp = game ? (away ? tname(x.team) : T.oppName(st, x) || 'Opponent to be set') : '';
    const kind = game ? `Game${ours ? (away ? ' · Away' : ' · Home') : ''}` : 'Practice';
    const title = game ? (ours ? T.gameLabel(st, x, mt) : `${tname(x.team)} vs ${T.oppName(st, x) || 'TBD'}`) : (ours ? `${tname(mt)} practice` : `${tname(x.team)} practice`);
    const canChange = !past && ((m && x.team === m && !game) || (who.isBoard && !m));
    const viewer = String(who.name || '').trim();
    const rsvpOn = !!(team && window.Rsvp);
    const evKey = rsvpOn ? window.Rsvp.fieldKey(view.fieldId, d, time) : '';
    sheet(`
      <div class="ssEvSheet ${game ? 'ssEvGame' : 'ssEvPractice'}">
      <div class="ssSheetTop"><span class="ssKind">${esc(kind)}</span><button class="ssX" data-close aria-label="Close">×</button></div>
      <h2 class="ssEvH">${esc(title)}</h2>
      <div class="ssFacts">
        ${fact('when', dayLong(d) + (soonWord(d, t) ? ` · ${soonWord(d, t)}` : ''), when)}
        ${fact('where', f.name || 'The field', '')}
        ${game ? fact('vs', away ? `At ${opp}’s home field` : `Opponent: ${opp}`, '') : ''}
        ${x.note && (ours || who.isBoard) ? fact('note', x.note, '') : ''}
      </div>
      <div class="ssEvWhere" data-ev-where>${window.FieldPhotos ? window.FieldPhotos.bannerHtml(f.name || 'The field', '') : ''}</div>
      <div class="ssEvBtns"><button class="ssBtn" data-ev-dir>Directions</button>${team ? '<button class="ssBtn ssBtnGhost" data-ev-ics>Add to calendar</button>' : ''}</div>
      ${rsvpOn ? `<div class="ssEvRsvp" data-ev-rsvp><p class="ssMuted">Loading who’s going…</p></div>` : ''}
      <div class="ssEvMore">${canChange ? `<button class="ssBtn ssBtnGhost" data-ev-change>${m ? 'Change or cancel' : 'Change'}</button>` : ''}<button class="ssLink" data-ev-day>See this day on the field</button></div>
      </div>`,
    (el, close) => {
      const where = el.querySelector('[data-ev-where]');
      let place = { name: f.name || '', dest: f.name ? `${f.name}, Lunenburg, MA` : '' };
      // The field's address, what's there, and its photo.
      Promise.all([facilities(), window.dbGet(`fieldSched/amenities/${view.fieldId}`).catch(() => null),
        window.FieldPhotos ? window.FieldPhotos.all().catch(() => ({})) : {}]).then(([facs, rec, photos]) => {
        const FD = window.FieldDirections;
        const fac = FD ? FD.facilityFor(facs, f.name) : null;
        if (fac) place = { name: f.name || fac.name, dest: fac.lat != null ? `${fac.lat},${fac.lng}` : fac.address, address: fac.address };
        if (rec && rec.pin) place.dest = `${rec.pin.lat},${rec.pin.lng}`;
        if (!document.body.contains(where)) return;
        if (window.FieldPhotos) where.innerHTML = window.FieldPhotos.bannerHtml(f.name || (fac && fac.name) || 'The field', place.address || '');
        if (FD) where.insertAdjacentHTML('beforeend', FD.pillsHtml(FD.haveFor(fac, rec), fac && fac.diamonds).replace('helpText fdNoInfo', 'helpText fdNoInfo ssEvNoInfo'));
        const k = window.FieldPhotos ? window.FieldPhotos.pick(photos, view.fieldId, fac) : '';
        if (k) window.FieldPhotos.apply(where.querySelector('.fieldBanner'), photos[k]);
        const fl = el.querySelectorAll('.ssFact')[1];
        if (fl && place.address) fl.querySelector('div').insertAdjacentHTML('beforeend', `<span>${esc(place.address)}</span>`);
        if (!where.innerHTML.trim()) where.remove();
      });
      el.querySelector('[data-ev-dir]').addEventListener('click', () => {
        const whenText = `${dayShort(d)} · ${end ? range(time, end) : T.fmtTime(time)}`;
        if (window.FieldDirections && window.FieldDirections.open({ title, whenText, place: place.name, dest: place.dest, fieldId: view.fieldId })) return;
        window.open(window.directionsLink ? window.directionsLink(place.dest) : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(place.dest), '_blank', 'noopener');
      });
      const ics = el.querySelector('[data-ev-ics]');
      if (ics) ics.addEventListener('click', () => saveIcs(team, [x], `${title}.ics`));
      const ch = el.querySelector('[data-ev-change]');
      if (ch) ch.addEventListener('click', () => { close(); openMine(key); });
      el.querySelector('[data-ev-day]').addEventListener('click', () => { close(); view.tab = 'week'; view.day = d; view.monday = T.mondayOf(d); draw(); window.scrollTo(0, 0); });
      const box = el.querySelector('[data-ev-rsvp]');
      if (box) {
        const R = window.Rsvp, canEdit = !!(m && T.involves(x, m)), name = past ? '' : viewer;
        const paint = () => {
          if (!document.body.contains(box)) return;
          box.innerHTML = R.detailHtml(team, evKey, name, canEdit, null, null).replace('style="margin-top:16px;"', '');
          R.wireDetail(box, team, evKey, name, null, null, paint);
        };
        R.ensureLoaded(team, true).then(paint, () => { box.innerHTML = '<p class="ssMuted">Couldn’t load who’s going. Close and try again.</p>'; });
      }
    });
  }

  function openAsk(key) {
    const m = me(), slot = T.slotAt(st.slots, key), [d, t] = key.split('/');
    if (!slot) return;
    const mineUp = T.flatSlots(st.slots).filter(x => x.date >= today() && x.team === m && x.kind === 'practice' && !x.locked).sort((a, b) => a.key.localeCompare(b.key));
    sheet(`
      <h2>Change request to ${esc(tname(slot.team))}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))}</p>
      <p class="ssMuted">They get your request in Messages. If they say yes, the time moves to you right away, and the league board gets told.</p>
      ${mineUp.length ? `<label class="ssLabel" for="ssGive">Offer one of your times in return? <span class="ssMuted">(optional)</span></label>
      <select id="ssGive" class="ssInput"><option value="">Nothing in return, just ask</option>${mineUp.map(x => `<option value="${esc(x.key)}">${esc(T.fmtKey(x.key, st.settings, x))}</option>`).join('')}</select>` : ''}
      <label class="ssLabel" for="ssWhy">Note <span class="ssMuted">(optional)</span></label>
      <input id="ssWhy" class="ssInput" maxlength="120" placeholder="Our game got moved to that Thursday">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Send request</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => {
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        const give = (el.querySelector('#ssGive') || {}).value || '';
        const ok = await A.ask(view.fieldId, key, m, give, el.querySelector('#ssWhy').value.trim(), opts(), 'other');
        if (ok === false) { window.showToast('That didn’t send. Try again.'); return; }
        close(); await reload();
      }));
    });
  }

  /* ---------- Calendar file ---------- */
  function icsFor(m, only) {
    const t = today(), f = fields[view.fieldId];
    const list = only || T.flatSlots(st.slots).filter(x => x.date >= t && T.involves(x, m));
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const ev = list.map(x => {
      const end = x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : addMins(x.time, 90);
      const d = x.date.replace(/-/g, '');
      return ['BEGIN:VEVENT', `UID:${x.key.replace(/\W/g, '')}-${m}@lybs-practice`, `DTSTAMP:${stamp}`, `DTSTART;TZID=America/New_York:${d}T${x.time}00`, `DTEND;TZID=America/New_York:${d}T${end}00`,
        `SUMMARY:${(x.kind === 'practice' ? `${tname(m)} practice` : T.gameLabel(st, x, m)).replace(/[,;]/g, ' ')}`, `LOCATION:${String(f ? f.name : '').replace(/[,;]/g, ' ')}`, 'END:VEVENT'].join('\r\n');
    });
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LYBS//Practice Schedule//EN'].concat(ev, ['END:VCALENDAR']).join('\r\n') + '\r\n';
  }

  // A page that can't start downloads itself (the test copy) hands the file over.
  function saveIcs(team, only, name) {
    name = String(name).replace(/[^\w.-]+/g, '-');
    const text = icsFor(team, only);
    if (window.__ssSaveFile) return window.__ssSaveFile(name, text);
    const blob = new Blob([text], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Wiring ---------- */
  function wire() {
    const on = (sel, fn) => app.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => fn(b, e)));
    on('[data-signout]', signOut);
    on('[data-theme-toggle]', () => { try { localStorage.setItem(THEME_KEY, themeNow() === 'dark' ? 'light' : 'dark'); } catch (e) {} applyTheme(); draw(); });
    on('[data-theme-set]', b => { try { if (b.dataset.themeSet === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, b.dataset.themeSet); } catch (e) {} applyTheme(); draw(); });
    on('[data-feedswitch]', b => busy(b, async () => {
      if (!who.isBoard) return;
      const on = !feedOn();
      try { await window.dbPut(`${FEATURES}/teamFeed`, on ? true : null); } catch (e) { window.showToast('That didn’t save. Try again.'); return; }
      window.showToast(on ? 'Team feed is on for every team.' : 'Team feed is off.');
      await reload();
    }));
    const openMore = id => { view.morePage = id; if (id === 'export') { exportData = null; loadExport().then(draw, () => { window.showToast('The schedule didn’t load. Try again.'); }); } if (id === 'gamedays') { gdData = null; loadGameDays().then(draw, () => { window.showToast('The fields didn’t load. Try again.'); }); } draw(); window.scrollTo(0, 0); };
    on('[data-morepage]', b => openMore(b.dataset.morepage));
    on('[data-gomore]', b => { view.tab = 'more'; openMore(b.dataset.gomore); });
    const expName = id => id ? (exportData.teams.find(t => t.id === id) || {}).name || id : 'all-teams';
    on('[data-gcgames]', b => { const id = b.dataset.gcgames, r = exportData.rows; saveCsv(`gamechanger-games-${expName(id)}.csv`, T.gamesCsv(id ? T.forTeam(r, id).games : r.games)); });
    on('[data-gdsave]', async b => {
      const id = b.dataset.gdsave, card = app.querySelector(`[data-gdfield="${id}"]`), holds = {};
      card.querySelectorAll('[data-gdday]').forEach(c => { const d = c.dataset.gdday, t = T.toHHMM(card.querySelector(`[data-gdtime="${d}"]`).value); if (c.checked && t) holds[d] = t; });
      b.disabled = true;
      if (await saveGameDays(id, holds)) window.showToast(Object.keys(holds).length ? `Kept ${Object.keys(holds).length} game ${Object.keys(holds).length === 1 ? 'night' : 'nights'} on ${fields[id].name}.` : `No game nights kept on ${fields[id].name}.`, 'info');
      else b.disabled = false;
    });
    on('[data-gdclear]', async b => { const id = b.dataset.gdclear; b.disabled = true; if (await saveGameDays(id, {})) window.showToast(`${fields[id].name} has no game nights kept now.`, 'info'); });
    app.querySelectorAll('[data-gdday]').forEach(c => c.addEventListener('change', () => c.closest('.ssGdDay').classList.toggle('ssGdDayOn', c.checked)));
    on('[data-gcsynced]', async b => {
      const rows = JSON.stringify(gcLines(exportData.rows));
      b.disabled = true;
      try { await window.dbPut(GC_SYNC, { at: Date.now(), by: (who && who.name) || '', rows }); }
      catch (e) { b.disabled = false; window.showToast('That didn’t save. Try again.'); return; }
      exportData.sync = { at: Date.now(), by: (who && who.name) || '', base: JSON.parse(rows) };
      window.showToast('Marked. New changes will show here.', 'info'); draw();
    });
    on('[data-gcchanges]', () => { const c = gcChanges(gcLines(exportData.rows), exportData.sync.base); saveCsv(`gamechanger-changes-${today()}.csv`, gcChangesCsv(c)); });
    on('[data-gcprac]', b => { const id = b.dataset.gcprac, r = exportData.rows; saveCsv(`practices-${expName(id)}.csv`, T.practicesCsv(id ? T.forTeam(r, id).practices : r.practices)); });
    on('[data-tab]', b => { view.tab = b.dataset.tab; view.morePage = ''; draw(); window.scrollTo(0, 0); if (view.tab === 'chat' && chatWhich() === 'coaches') markRead(); });
    on('[data-chatgo]', b => { view.tab = 'chat'; view.chat = b.dataset.chatgo; draw(); window.scrollTo(0, 0); if (chatWhich() === 'coaches') markRead(); });
    on('[data-goday]', b => { const d = b.dataset.goday; view.tab = 'week'; view.day = d; view.monday = T.mondayOf(d); draw(); window.scrollTo(0, 0); });
    on('[data-evpast]', b => { view.evPast = b.dataset.evpast === '1'; draw(); });
    on('[data-roster]', () => openRoster());
    on('[data-field]', async b => { view.fieldId = b.dataset.field; view.monday = null; view.actAs = ''; await reload(); });
    app.querySelectorAll('[data-fieldsel]').forEach(sel => sel.addEventListener('change', async () => { view.fieldId = sel.value; view.monday = null; view.actAs = ''; await reload(); }));
    on('[data-wkday]', b => { if (deskOn) { view.day = b.dataset.wkday; draw(); } else openWeekDay(b.dataset.wkday); });
    on('[data-opens]', () => toggleOpens());
    on('[data-opengo]', b => { const [fid, d] = b.dataset.opengo.split('|'); goToOpen(fid, d); });
    on('[data-pstep]', b => {
      view.day = T.addDays(view.day, Number(b.dataset.pstep));
      if (wkModeNow() === 'month') view.month = ymOf(view.day); else view.monday = T.mondayOf(view.day);
      draw();
    });
    on('[data-wkmode]', b => {
      const to = b.dataset.wkmode;
      if (to === 'month') view.month = ymOf(view.monday >= T.mondayOf(today()) && ymOf(today()) === ymOf(view.monday) ? today() : view.monday);
      else if (view.month && ymOf(view.monday) !== view.month && ymOf(T.addDays(view.monday, 6)) !== view.month) view.monday = T.mondayOf(view.month === ymOf(today()) ? today() : `${view.month}-01`);
      view.wkMode = to; try { localStorage.setItem('lybsScheduleWkMode', to); } catch (e) {} draw();
    });
    on('[data-wkmonth]', b => { view.month = ymAdd(view.month, Number(b.dataset.wkmonth)); draw(); });
    on('[data-wktoday]', () => { view.month = ymOf(today()); draw(); });
    on('[data-week]', b => { view.monday = T.addDays(view.monday, 7 * Number(b.dataset.week)); draw(); });
    on('[data-thisweek]', () => { view.monday = T.mondayOf(today()); draw(); });
    on('[data-spday]', b => { const d = b.dataset.spday; view.day = d; view.monday = T.mondayOf(d); draw(); const g = app.querySelector('.ssWeekNav'); if (g && g.scrollIntoView) g.scrollIntoView({ block: 'start' }); });
    on('[data-gotoweek]', b => { view.monday = b.dataset.gotoweek; draw(); window.scrollTo(0, 0); });
    const stepDay = n => { view.day = T.addDays(view.day, n); if (!T.weekDates(view.monday).includes(view.day)) view.monday = T.mondayOf(view.day); draw(); };
    on('[data-dstep]', b => stepDay(Number(b.dataset.dstep)));
    on('[data-mode]', b => { view.mode = b.dataset.mode === 'week' ? 'week' : 'day'; try { localStorage.setItem(MODE_KEY, view.mode); } catch (e) {} draw(); });
    // Swipe the day left or right on a phone for the next or previous day.
    const dayBox = app.querySelector('.ssModeDay #ssDayDetail');
    if (dayBox) {
      let sx = 0, sy = 0;
      dayBox.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      dayBox.addEventListener('touchend', e => {
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 60 && Math.abs(dy) < 40) stepDay(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
    on('[data-day]', b => { view.day = b.dataset.day; draw(); const el = app.querySelector('#ssDayDetail'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
    on('[data-book]', b => openBook(b.dataset.book));
    on('[data-mine]', b => openMine(b.dataset.mine));
    on('[data-ev]', b => openEvent(b.dataset.ev));
    on('[data-ask]', b => openAsk(b.dataset.ask));
    on('[data-accept]', b => busy(b, async () => { await A.accept(view.fieldId, b.dataset.accept, opts()); await reload(); }));
    on('[data-decline]', b => busy(b, async () => { await A.decline(view.fieldId, b.dataset.decline, opts()); await reload(); }));
    on('[data-withdraw]', b => busy(b, async () => { await A.withdraw(view.fieldId, b.dataset.withdraw, opts()); await reload(); }));
    on('[data-approve]', b => busy(b, async () => { await A.approve(view.fieldId, b.dataset.approve, opts()); await reload(); }));
    on('[data-turndown]', b => busy(b, async () => { await A.turnDown(view.fieldId, b.dataset.turndown, opts()); await reload(); }));
    on('[data-offday]', b => { b.classList.toggle('ssDayOff'); b.setAttribute('aria-pressed', b.classList.contains('ssDayOff')); });
    const nickIn = app.querySelector('#ssNick');
    if (nickIn) nickIn.addEventListener('input', () => { const sh = app.querySelector('[data-nickshow]'); if (sh) sh.textContent = nickIn.value.trim() || 'Pixies'; });
    on('[data-savenick]', b => busy(b, async () => {
      const m = me(); if (!m) return;
      const why = await A.renameTeam(view.fieldId, m, nickIn ? nickIn.value : '', opts());
      if (why) { window.showToast(why); return; }
      await reload();
      window.showToast(`Saved. Your team is ${tname(m)}.`, 'info');
    }));
    on('[data-saveoff]', b => busy(b, async () => {
      const m = me(), days = {};
      app.querySelectorAll('.ssDayOff[data-offday]').forEach(x => { days[x.dataset.offday] = true; });
      const rec = Object.assign({}, (st.unavail || {})[m] || {}, { days: Object.keys(days).length ? days : null, confirmed: true });
      if (!rec.days) delete rec.days;
      try { await A.saveOff(m, rec); window.showToast('Saved.', 'info'); } catch (e) { window.showToast('That didn’t save.'); return; }
      await reload();
    }));
    on('[data-tour-start]', () => tourShow(0));
    on('[data-sendinvite]', b => busy(b, async () => {
      const team = (app.querySelector('#ssInvTeam') || {}).value || '';
      const email = ((app.querySelector('#ssInvEmail') || {}).value || '').trim();
      if (!team) { window.showToast('Pick the coach’s team.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) { window.showToast('That email doesn’t look right.'); return; }
      const key = emailKey(email);
      const invite = { teamId: team, role: 'coach', email, invitedByName: who.name || who.email || '', createdAt: Date.now() };
      try { await window.dbUpdate({ [window.invitePath(key, team)]: invite, [window.inviteByTeamPath(team, key)]: invite }); }
      catch (e) { window.showToast('That didn’t save.'); return; }
      window.showToast(`Added. When ${email} signs in here, they’re a coach of ${fieldTeams[team] || tname(team)}.`, 'info');
      const em = app.querySelector('#ssInvEmail'); if (em) em.value = '';
      const box = app.querySelector('[data-invites]'); if (box) loadInvites(box);
    }));
    { const box = app.querySelector('[data-invites]'); if (box) loadInvites(box); }
    on('[data-bmdrop]', b => { view.bmPick = (view.bmPick || []).filter(k => k !== b.dataset.bmdrop); draw(); });
    const bmTo = app.querySelector('#ssBmTo'); if (bmTo) bmTo.addEventListener('change', () => { const k = bmTo.value; if (k && !(view.bmPick || []).includes(k)) { view.bmPick = (view.bmPick || []).concat(k); draw(); } });
    const bmText = app.querySelector('#ssBmText'); if (bmText) bmText.addEventListener('input', () => { view.bmText = bmText.value; });
    on('[data-bmsend]', b => busy(b, async () => {
      const text = (view.bmText || '').trim(), to = bmTargets();
      if (!to.length) { window.showToast('Pick who it goes to first.'); return; }
      if (!text) { window.showToast('Type a message first.'); return; }
      const now = Date.now(), u = {};
      to.forEach(id => { u[T.path.inboxItem(id, window.uid('n'))] = { text: `League board: ${text}`.slice(0, 240), from: A.LEAGUE_INBOX, field: bmTeam(id).fields[0] || view.fieldId, kind: 'board', at: now }; });
      u[T.path.inboxItem(A.LEAGUE_INBOX, window.uid('n'))] = { text: `To ${bmLabel(to)}: ${text}`.slice(0, 240), from: A.LEAGUE_INBOX, field: view.fieldId, kind: 'sent', at: now, read: true };
      try { await window.dbUpdate(u); } catch (e) { window.showToast('That didn’t send. Try again.'); return; }
      window.showToast(`Sent to ${to.length} team${to.length === 1 ? '' : 's'}.`, 'info');
      view.bmText = ''; view.bmPick = [];
      await reload();
    }));
    on('[data-send]', b => busy(b, async () => {
      const text = app.querySelector('#ssNote').value.trim(), to = app.querySelector('#ssTo').value;
      if (!text) { window.showToast('Type a message first.'); return; }
      const ok = await A.sendNote(view.fieldId, me(), to, text, opts());
      if (!ok) { window.showToast('That didn’t send. Try again.'); return; }
      window.showToast(to === '*' ? 'Sent to every coach on the field.' : to === A.LEAGUE_INBOX ? `Sent to ${coordName().replace(/^The/, 'the')}.` : `Sent to ${tname(to)}.`, 'info');
      await reload();
    }));
    on('[data-ics]', () => { const mt = myTeam(); saveIcs(mt, null, `${tname(mt).replace(/\W+/g, '-')}-schedule.ics`); });
    on('[data-letin]', b => busy(b, async () => {
      const m = me(), r = joins.find(x => x.uid === b.dataset.letin); if (!m || !r) return;
      try { await window.dbUpdate({ [window.accessPath(m, r.uid)]: r.rel === 'coach' ? 'coach' : 'parent', [`joinRequests/${m}/${r.uid}`]: null }); }
      catch (e) { window.showToast('That didn’t go through. Try again.'); return; }
      window.showToast(`${r.name} is in.`, 'info'); await reload();
    }));
    on('[data-notnow]', b => busy(b, async () => {
      const m = me(), r = joins.find(x => x.uid === b.dataset.notnow); if (!m || !r) return;
      const rec = Object.assign({}, r, { st: 'declined', by: String(who.name || 'Coach').slice(0, 60) }); delete rec.uid;
      try { await window.dbPut(`joinRequests/${m}/${r.uid}`, rec); } catch (e) { window.showToast('That didn’t go through. Try again.'); return; }
      await reload();
    }));
    on('[data-newcode]', b => {
      if (!teamCode) return busy(b, newCode);
      sheet(`<h2>Make a new code?</h2><p>${esc(teamCode)} stops working. Everyone already on the team stays on.</p><div class="ssBtnRow"><button class="ssBtn" data-do>Make a new code</button><button class="ssBtn ssBtnGhost" data-close>Keep this one</button></div>`,
        (el, close) => el.querySelector('[data-do]').addEventListener('click', () => { close(); newCode(); }));
    });
    on('[data-copyinvite]', () => copyInvite());
    wireFeed(on);
    on('[data-alerts-on]', b => busy(b, async () => {
      let r;
      try { r = b.dataset.alertsOn === 'board' ? await window.ScheduleAlerts.turnOn(A.LEAGUE_INBOX, 'coach') : await window.ScheduleAlerts.turnOn(myTeam(), me() ? 'coach' : 'family'); } catch (e) { r = { ok: false }; }
      if (r.ok) window.showToast('Alerts are on for this phone.', 'info');
      else if (r.why === 'blocked') window.showToast('This phone said no to alerts. You can allow them in the browser’s settings.');
      else if (r.why !== 'no') window.showToast('Alerts didn’t turn on. Try again in a minute.');
      draw();
    }));
    on('[data-alerts-off]', b => busy(b, async () => { await window.ScheduleAlerts.turnOff(); window.showToast('Alerts are off for this phone.', 'info'); draw(); }));
    const actAs = app.querySelector('[data-act-as]');
    if (actAs) actAs.addEventListener('change', async () => { view.actAs = actAs.value; await reload(); });
  }
  // A new team code (the old one stops working).
  async function newCode() {
    const m = me(); if (!m) return;
    let fresh = '';
    for (let i = 0; i < 8 && !fresh; i++) { const c = makeCode(); if (!(await window.dbGet(`joinCodes/${c}`).catch(() => null))) fresh = c; }
    if (!fresh) { window.showToast('Couldn’t make a code. Try again.'); return; }
    const u = { [`joinCodes/${fresh}`]: m, [`joinCodesByTeam/${m}`]: fresh };
    if (teamCode) u[`joinCodes/${teamCode}`] = null;
    try { await window.dbUpdate(u); } catch (e) { window.showToast('That didn’t save. Try again.'); return; }
    window.showToast(`Your team code is ${fresh}.`, 'info'); await reload();
  }
  async function copyInvite() {
    const text = `Join ${tname(me())} on the LYBS Team Schedule. Open ${location.origin}${location.pathname}, enter team code ${teamCode}, and sign in with your email.`;
    try { await navigator.clipboard.writeText(text); window.showToast('Invite copied. Paste it in a text or email.', 'info'); }
    catch (e) { sheet(`<h2>Your invite</h2><textarea class="ssInput" rows="4" readonly>${esc(text)}</textarea><button class="ssBtn ssWide" data-close>Done</button>`, el => { const x = el.querySelector('textarea'); x.focus(); x.select(); }); }
  }
  // Who OKs swaps and reads notes for this field: the softball coordinator
  // on a softball field, otherwise the league coordinator.
  const coordName = () => /softball/i.test((fields[view.fieldId] || {}).name || '') ? 'The softball coordinator' : 'The league coordinator';
  async function markRead() {
    const m = me();
    const lids = who.isBoard ? Object.keys(leagueBox).filter(id => leagueBox[id] && !leagueBox[id].read) : [];
    if (lids.length) { await A.markRead(A.LEAGUE_INBOX, lids); lids.forEach(id => { leagueBox[id].read = true; }); }
    if (!m) return;
    const ids = Object.keys(inbox).filter(id => inbox[id] && !inbox[id].read);
    if (!ids.length) return;
    await A.markRead(m, ids);
    ids.forEach(id => { inbox[id].read = true; });
  }

  function makeCode() {
    const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint32Array(6);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (let i = 0; i < 6; i++) r[i] = Math.floor(Math.random() * 1e9);
    return Array.from(r, n => ABC[n % ABC.length]).join('');
  }

  /* ---------- Live: a change anyone makes shows up for everyone ----------
     On the real database each open page listens to the field's bookings,
     swaps and log, the coach's messages and join requests, and the team's
     updates (Firebase's streaming REST API), and redraws when one changes.
     A one-minute check and a check when the phone comes back to the page
     cover a dropped connection. While a pop-up is open or someone is
     typing, the redraw waits until they're done. */
  const live = { srcs: [], key: '', poll: null, timer: null, dirty: false, quietUntil: 0 };
  function livePaths() {
    const f = view.fieldId, m = me(), mt = myTeam();
    return [T.path.slots(f), T.path.requests(f), T.path.log(f)].concat(m ? [T.path.inbox(m), `joinRequests/${m}`] : [], mt ? [`teamFeed/${mt}/posts`] : [], who.isBoard ? [T.path.inbox(A.LEAGUE_INBOX)] : []);
  }
  function liveStart() {
    live.quietUntil = Date.now() + 1500;
    const key = livePaths().join('|');
    if (live.key === key) return;
    liveStop(); live.key = key;
    live.poll = setInterval(liveKick, 60000);
    const mock = window.__isMockBackend ? window.__isMockBackend() : true;
    if (mock || !window.EventSource || !window.firebaseAuthed) return;
    livePaths().forEach(async p => {
      try {
        const es = new EventSource(await window.firebaseAuthed(`${window.FIREBASE_DB_URL}/${p}.json`));
        let first = true;
        es.addEventListener('put', () => { if (first) { first = false; return; } liveKick(); });
        es.addEventListener('patch', liveKick);
        const redo = () => { es.close(); live.key = ''; setTimeout(() => { if (who && st) liveStart(); }, 3000); };
        es.addEventListener('auth_revoked', redo);
        es.addEventListener('cancel', () => es.close());
        live.srcs.push(es);
      } catch (e) {}
    });
  }
  function liveStop() {
    live.srcs.forEach(es => { try { es.close(); } catch (e) {} });
    live.srcs = []; live.key = ''; clearInterval(live.poll); live.poll = null; clearTimeout(live.timer);
  }
  function liveKick() {
    if (Date.now() < live.quietUntil) return;
    clearTimeout(live.timer);
    live.timer = setTimeout(liveRefresh, 400);
  }
  async function liveRefresh() {
    if (!who || !st || !app.querySelector('.ssMain')) return;
    const typing = document.activeElement && /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName) && (document.activeElement.value || '').trim();
    if (document.querySelector('.ssSheetBack') || typing) { live.dirty = true; return; }
    live.dirty = false;
    const y = window.scrollY || 0;
    try { await reload(); } catch (e) { return; }
    window.scrollTo(0, y);
  }
  // The test copy (no database) hears another tab's change this way.
  window.addEventListener('storage', e => { if (e.key === 'lybsBallclubMockDb') liveKick(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') liveKick(); });
  document.addEventListener('focusout', () => { if (live.dirty) setTimeout(liveKick, 50); });

  /* ---------- Start ---------- */
  window.SimpleSchedule = { start: () => { liveStop(); tourChecked = false; view = { tab: 'home', monday: null, fieldId: '', actAs: '' }; return boot(); }, reload: () => reload(), liveRefresh: () => liveRefresh(), _view: () => view, _who: () => who };
  async function boot() {
    app = document.getElementById('app');
    // The test copy sets who itself (window.__ssTestWho).
    if (window.__ssTestWho) { const w = window.__ssTestWho(); if (w) { who = w; if (!familiesOn() && !w.isCoach && !w.isBoard) return coachesOnlyScreen({ name: w.name }); return start(); } }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    if (saved && saved.kind === 'coach' && saved.teamId && window.hasGateSession && window.hasGateSession()) {
      who = { teamId: saved.teamId, isCoach: true, isBoard: false, name: 'Coach', kind: 'coach' };
      return start();
    }
    if (window.googleAuth && window.googleAuth.isEmailLink && window.googleAuth.isEmailLink(location.href)) return finishEmailLink();
    const fromUrl = cleanCode(new URLSearchParams(location.search).get('join'));
    if (CODE_OK.test(fromUrl)) keepCode(fromUrl);
    if (saved && (saved.kind === 'google' || saved.kind === 'account') && window.googleAuth) {
      window.googleAuth.onReady(user => { if (user) fromAccount(user).catch(() => signInScreen()); else signInScreen(); });
      return;
    }
    if (CODE_OK.test(fromUrl)) return accountScreen(fromUrl);
    signInScreen();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
