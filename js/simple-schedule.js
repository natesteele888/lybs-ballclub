/* ============================================================
   LYBS Team -- the page for coaches (schedule.html).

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
  const ES = window.EventSheet; // the rows, the header's next event and the event sheet (js/event-sheet.js)
  const CFG = () => window.SCHEDULE_CONFIG || {};
  // The one coaches app (Nathan, Jan 1 2027): Home, Schedule, Game day, My
  // team and More in the older LYBS Select look. Off unless the page asks for
  // it. js/one-app.js, js/game-day.js, css/one-app.css.
  const oneApp = () => !!(CFG().oneApp && window.OneApp && window.GameDay);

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
      { tab: 'home', title: 'Welcome to LYBS Team', text: 'Every field’s practices and games in one place. Home shows what’s next and anything waiting on you. Here’s the board’s side in four quick steps.' },
      wideNow() ? { tab: 'week', title: 'Schedule: every field at once', text: 'Each row is a field, each column a day. Press any time for its details, or a green one to book it for a team. Press a field’s name to see it on its own, and Month for the whole month.' }
        : { tab: 'week', title: 'Schedule: each field’s week', text: 'Pick a field at the top to see every team’s times on it. Tap a time to book it for a team or change it. Switch to Month to see the whole month.' },
      { tab: 'chat', title: 'Requests: swaps and messages', text: 'When a coach books an open time, asks to change one or swaps with another coach, it shows here. You don’t need to OK anything. Use Message coaches to reach every team, a program, a division, a field’s teams or one team.' },
      { tab: 'more', title: 'More: the board’s tools', text: 'Turn on Board phone alerts here to hear about bookings and change requests. Field use by week, the GameChanger export and your settings are here too. Tap How it works to see this walk-through again.' }
    ];
    if (oneApp()) return [
      { tab: 'home', title: 'Welcome to LYBS Team', text: 'Your next game, anything waiting on you and your record, all on one page.' },
      { tab: 'week', title: 'Schedule', text: 'Your practices and games by month or week. Tap Field to see what’s open and book it.' },
      { tab: 'game', title: 'Game day', text: 'Three big buttons keep the score, and each kid’s walk-up song is one tap. Use GameChanger? Pick that, and the songs still run from here.' },
      { tab: 'team', title: 'My team', text: 'Your roster, every result and where you stand. Scores land here when a game is final.' }
    ];
    return [
      { tab: 'home', title: 'Welcome to LYBS Team', text: 'Home shows the team you’re scheduling for, what’s next and anything waiting on you. Coach more than one team? Switch teams in the box at the top. Here’s how it works in four quick steps.' },
      wideNow() ? { tab: 'week', title: 'Schedule: your month, then your week', text: 'The month shows your practices and games. Press one for all its details, or press a day to see that week on the field. Green times are open: press Book it. List has your whole season.' }
        : { tab: 'week', title: 'Schedule: your team and the field', text: 'My team shows only your practices and games, by month, week or as a list. Tap a day to see what’s on it. Tap Field to see the shared field and book an Open + time for your team.' },
      { tab: 'chat', title: 'Requests: swaps and notes', text: 'Ask another coach to swap a time, answer their asks and read notes from the league board. When the other coach says yes, the times move right away.' },
      { tab: 'more', title: 'More: your team’s settings', text: `Turn on Phone alerts and pick what buzzes your phone: swap asks, times that open up or get booked on your field. Set the nights you can’t coach${CFG().sheetUrl ? ', add your schedule to your phone’s calendar, or use the league spreadsheet' : ' and add your schedule to your phone’s calendar'}. Tap How it works to see this again.` }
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
    view.tab = slimNow() && wideNow() ? 'week' : 'home'; view.morePage = ''; draw(); window.scrollTo(0, 0);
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
  // The one coaches app only: a family signs in for their own kid's walk-up
  // song and nothing else (js/family-songs.js). Separate from familiesOn.
  const famSongs = () => oneApp() && !!CFG().familySongs && !familiesOn();
  const famUi = () => ({ app: () => app, screen, clear: () => clearTimeout(waitTimer), cleanCode, codeOk: c => CODE_OK.test(c), keepCode, signOut, google: tryGoogle, coach: () => coachSignIn(),
    on: (q, fn) => app.querySelectorAll(q).forEach(b => b.addEventListener('click', () => fn(b))) });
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
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.setAttribute('content', t === 'dark' ? '#0B1120' : '#F4F6FA');
    return t;
  }
  applyTheme();
  if (darkMq) { const f = () => { if (themePick() === 'auto') applyTheme(); }; if (darkMq.addEventListener) darkMq.addEventListener('change', f); else if (darkMq.addListener) darkMq.addListener(f); }
  const SUN = '<svg class="evIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/></svg>';
  const MOON = '<svg class="evIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  const themeBtn = () => { const t = themeNow(); return `<button type="button" class="ssHeadBtn" data-theme-toggle aria-label="${t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}" title="${t === 'dark' ? 'Light mode' : 'Dark mode'}">${t === 'dark' ? SUN : MOON}</button>`; };
  const SESSION_KEY = 'lybsScheduleWho'; // {kind: 'coach'|'google', teamId}

  let app = document.getElementById('app');
  let who = null;   // {teamId, isCoach, isBoard, name, kind}
  let view = { tab: 'home', first: true, monday: null, fieldId: '', actAs: '', side: 'team' };
  let fields = {}, st = null, inbox = {}, leagueBox = {};  // leagueBox: notes to the coordinator, for the board
  let joins = [], teamCode = '', posts = {}, roster = []; // the coach's join requests and team code; the team's updates
  let feed = { likes: {}, comments: {}, queue: {}, mine: [] }, boardFeed = null, draft = { text: '', photo: null };
  // Nathan, Dec 9: the team feed is off until he turns it on (More > Team feed,
  // board only), so the app starts out as just the scheduling app.
  let features = {};
  const FEATURES = 'fieldSched/features';
  const feedOn = () => familiesOn() && !!features.teamFeed;

  /* ---------- Coaching (Nathan, Dec 23: "a one-stop shop") ----------
     The Coaching tab holds the league's drills, practice plans, a coach
     guide, home practice for a player, and kid quizzes and booklets
     (js/coaching.js). Each coach picks what shows (More > Coaching), and the
     whole tab goes away when every section is off. The board and the
     development director post a coaching focus (More > Coaching focus): it
     shows on coaches' Home pages and buzzes phones through the team
     inboxes, and the board sees who has opened it. */
  const CZ_KEY = 'lybsCoachingShow';
  const CZ_SECTIONS = [['level', 'Level and skills', 'What the next level asks for, and what the rules add'], ['drills', 'Drills', 'Every drill, with a diagram and its source'], ['plans', 'Practices', 'Season plans, the practice builder and your saved practices'], ['players', 'Home practice', 'Drills to send home for one of your players'], ['guide', 'Coach guide', 'Running a practice, how long is too long'], ['families', 'Kids and families', 'Quizzes and the family booklet']];
  const czPrefs = () => { try { return Object.assign({ focus: true }, JSON.parse(localStorage.getItem(CZ_KEY) || '{}')); } catch (e) { return { focus: true }; } };
  const czOnList = () => { const p = czPrefs(); return CZ_SECTIONS.map(x => x[0]).filter(k => p[k] !== false); };
  const coachOn = () => !oneApp() && !!(me() || who.isBoard) && czOnList().length > 0;
  const canPostFocus = () => !!(who.isBoard || who.isAdmin || who.isDev);
  const FOCUS = 'coachingFocus', FOCUS_READS = 'coachingFocusReads';
  // Home practice a coach sends to a player's family (Nathan, Dec 23): the
  // sheet lands on that family's Home. teamFamilies/{team}/{uid} says which
  // player a parent is with, set when the coach lets the parent in.
  const HOMEP = 'homePractice', TFAM = 'teamFamilies', FAMH = 'familyHome';
  const ukey = u => String(u || '').replace(/[.#$\[\]\/]/g, '_');
  let homeP = {}, famLink = null;
  let otherFields = []; // [{id, st}]: the coach's team on its other fields, for My team
  // Games that aren't on a league field (away, mostly): {id: game} for one
  // team. A coach whose team isn't on any field here still has these.
  let awayGames = {};
  const AWAY = '_away'; // stands in for a field's id on these
  const gamesTeam = () => (st && me()) || (who && who.isCoach && who.teamId && !(who.isBoard && view.asBoard) && !view.actAs ? who.teamId : '') || (st && myTeam()) || '';

  let focus = {}, focusReads = null, czReady = false, czRoster = []; // czRoster: the coach's players, for home practice only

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
    coach: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><circle cx="9.5" cy="10" r="1.3"/><path d="M13 9l2.5 2.5M15.5 9L13 11.5M9 16.5c1.5-2.5 4-3 6-2"/><path d="M14 13.5l1 1-1.3.6"/>',
  };
  const today = () => window.todayIso();
  const parse = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, 12); };
  const dayLong = d => { const x = parse(d); return `${DAY_LONG[x.getDay()]}, ${MONTHS[x.getMonth()]} ${x.getDate()}`; };
  const dayShort = d => { const x = parse(d); return `${DAY_SHORT[x.getDay()]} ${MONTHS[x.getMonth()]} ${x.getDate()}`; };
  const addMins = (t, m) => { const n = Number(t.slice(0, 2)) * 60 + Number(t.slice(2)) + Number(m); return String(Math.floor(n / 60)).padStart(2, '0') + String(n % 60).padStart(2, '0'); };
  const range = (a, b) => { const x = T.fmtTime(a), y = T.fmtTime(b); return `${(a < '1200') === (b < '1200') ? x.replace(/ (AM|PM)$/, '') : x} – ${y}`; };
  const rangeTo = (a, b) => range(a, b).replace(" – ", " to "); // in the rows and the event sheet
  const lenWords = m => (m % 60 ? (m > 60 ? `1 hr ${m - 60} min` : `${m} min`) : (m === 60 ? '1 hour' : `${m / 60} hours`)).replace('1.5 hours', '1½ hours');
  const tname = id => (st && st.teams[id] && st.teams[id].name) || id || 'Unknown team';
  // 60 characters is the most the database takes for a name on a booking.
  const opts = () => ({ name: String(who.name || '').slice(0, 60), isBoard: who.isBoard, teamId: who.teamId });
  // The team this person books for: their own, or the one the board picked.
  // A board member who also coaches (Nathan, Dec 22: "Nearly all board
  // members are also coaches") picks Board view at the top to run every
  // team's times; otherwise they book as their own team.
  const me = () => (who.isBoard && view.actAs && st.teams[view.actAs]) ? view.actAs : (who.isCoach && !(who.isBoard && view.asBoard) && st && st.teams[who.teamId] ? who.teamId : '');
  // The team whose times are highlighted: the coach's, or a player's or family's.
  const myTeam = () => me() || (who.isFamily && st && st.teams[who.teamId] ? who.teamId : '');
  // Which hat a board member who coaches, or a coach of two teams, last
  // wore on this phone: a team id, or HAT_BOARD for Board view.
  const HAT_KEY = 'lybsScheduleHat', HAT_BOARD = '_board';
  const savedHat = () => { try { return localStorage.getItem(HAT_KEY) || ''; } catch (e) { return ''; } };
  const keepHat = v => { try { if (v) localStorage.setItem(HAT_KEY, v); else localStorage.removeItem(HAT_KEY); } catch (e) {} };
  const coachTeams = () => (who && who.coachTeams) || (who && who.isCoach && who.teamId ? [who.teamId] : []);
  // The picker at the top, only for someone with more than one hat.
  function hatHtml() {
    const ct = coachTeams();
    if (!(ct.length > 1 || (who.isBoard && ct.length))) return '';
    const nm = id => (who.teamNames && who.teamNames[id]) || (st && st.teams[id] && st.teams[id].name) || id;
    const cur = who.isBoard && view.asBoard ? HAT_BOARD : who.teamId;
    const optsH = ct.map(id => `<option value="${esc(id)}" ${cur === id ? 'selected' : ''}>${esc(nm(id))}</option>`).join('')
      + (who.isBoard ? `<option value="${HAT_BOARD}" ${cur === HAT_BOARD ? 'selected' : ''}>Board view</option>` : '');
    return `<label class="ssHatSel"><span class="ssSr">You’re using the schedule as</span><select data-hat aria-label="You’re using the schedule as">${optsH}</select></label>`;
  }

  // Change requests waiting on this coach that the page isn't showing: for
  // another of their teams, for their team's other field, or for any of
  // their teams while they're in Board view.
  let elsewhere = [];
  async function loadElsewhere() {
    const ct = coachTeams(), here = me();
    if (!ct.length || (ct.length < 2 && here && (view.teamFields || []).length < 2)) return [];
    const ids = Object.keys(fields).filter(id => fields[id].live), out = {};
    const got = await Promise.all(ids.map(id => window.dbGet(T.path.requests(id)).catch(() => null)));
    ids.forEach((id, i) => Object.values(got[i] || {}).forEach(r => {
      if (!T.reqOpen(r) || r.st !== 'pending' || !ct.includes(r.to) || (r.to === here && id === view.fieldId)) return;
      const k = `${r.to}|${id}`; out[k] = out[k] || { team: r.to, fieldId: id, n: 0 }; out[k].n++;
    }));
    return Object.values(out);
  }
  const elsewhereHtml = () => elsewhere.map(x => `<button class="ssAlert" data-goreq="${esc(x.team)}|${esc(x.fieldId)}">${esc((who.teamNames && who.teamNames[x.team]) || tname(x.team))} has ${x.n === 1 ? 'a change request' : `${x.n} change requests`} waiting${x.team === me() ? ` on ${esc((fields[x.fieldId] || {}).name || 'another field')}` : ''}. Tap to answer.</button>`).join('');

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
  const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const pendingCode = () => { try { return localStorage.getItem(JOIN_KEY) || ''; } catch (e) { return ''; } };
  const keepCode = c => { try { if (c) localStorage.setItem(JOIN_KEY, c); else localStorage.removeItem(JOIN_KEY); } catch (e) {} };
  let waitTimer = null;
  function screen(html) { clearTimeout(waitTimer); installReady = false; app.classList.remove('ssFill', 'ssDesk'); app.innerHTML = `<main class="ssSignIn"><img src="assets/images/lybs-icon.png" alt="" class="ssCrest" width="72" height="72">${html}</main>`; }
  function signInScreen(msg) {
    if (famSongs() && pendingCode()) return window.FamilySongs.signIn(famUi(), pendingCode(), msg);
    if (!familiesOn()) return coachSignIn(msg);
    screen(`
        <h1>LYBS Team</h1>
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
        <h1>LYBS Team</h1>
        <p class="ssLead">Practice times, games and coaching help. For coaches and the league board.</p>
        <button class="ssBtn ssBtnBig" data-go-google>Continue with Google</button>
        <div class="ssOr"><span>or</span></div>
        <button class="ssBtn ssBtnGhost ssWide" data-go-account>Email me a sign-in link</button>
        <p class="ssMuted ssSignHint">Use the email address the league added for you.</p>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <details class="ssMore"><summary>Have a coach code instead?</summary>
          <label class="ssLabel" for="ssCode">Your team’s coach code</label>
          <input id="ssCode" class="ssInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Coach code">
          <button class="ssBtn ssWide" data-go-code>Open my team’s schedule</button>
        </details>
        ${famSongs() ? '<button class="ssLink" data-go-family>Family? Pick a walk-up song</button>' : ''}
        ${otherWaysBlock()}`);
    const code = app.querySelector('#ssCode'), famBtn = app.querySelector('[data-go-family]');
    if (famBtn) famBtn.addEventListener('click', () => window.FamilySongs.signIn(famUi(), ''));
    app.querySelector('[data-go-account]').addEventListener('click', () => accountScreen(''));
    app.querySelector('[data-go-code]').addEventListener('click', () => tryCode(code.value));
    code.addEventListener('keydown', e => { if (e.key === 'Enter') tryCode(code.value); });
    app.querySelector('[data-go-google]').addEventListener('click', tryGoogle);
  }
  function coachesOnlyScreen(user, isAdmin) {
    screen(`
        <h1>This is for coaches</h1>
        <p class="ssLead">${user && (user.email || user.name) ? `You’re signed in as <b>${esc(user.email || user.name)}</b>, which isn’t set up as a coach yet.` : 'This account isn’t set up as a coach yet.'}</p>
        <p class="ssMuted">Team schedules for players and families are in GameChanger. Coaches: ask the league to add ${user && user.email ? 'this email' : 'you'} to your team, then open this page again.${user && user.email ? ' If they already added a different email, sign out and use that one.' : ''}</p>
        ${isAdmin ? '<a class="ssBtn ssWide" href="access.html">Open the Access page</a>' : ''}
        <button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button>`);
    app.querySelector('[data-signout]').addEventListener('click', signOut);
  }
  // Step 2: sign in, by an emailed link or Google.
  // Google's free plan sends only a few sign-in emails a day for the whole
  // league (5, Dec 2026). Past that nobody's address is wrong, so say so.
  const linkErr = err => {
    const code = (err && err.code) || '';
    if (code === 'auth/operation-not-allowed') return 'Email sign-in isn’t turned on yet. Use Continue with Google for now.';
    if (/quota|too-many-requests/i.test(`${code} ${(err && err.message) || ''}`)) return 'The league’s sign-in emails are used up for today. Use Continue with Google, or try again tomorrow.';
    return 'That didn’t send. Check the address and try again.';
  };
  function accountScreen(c, msg, typed) {
    screen(`
        <h1>${c ? 'Sign in to join' : 'Sign in'}</h1>
        ${c ? `<p class="ssLead">Team code <b class="ssCodeShow">${esc(c)}</b></p>` : `<p class="ssLead">${familiesOn() ? 'Use the email you joined your team with.' : 'Use the email the league has for you as a coach.'}</p>`}
        <label class="ssLabel" for="ssEmail">Your email</label>
        <input id="ssEmail" class="ssInput" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" value="${esc(typed || '')}">
        <button class="ssBtn ssBtnBig" data-email-link>Email me a sign-in link</button>
        <p class="ssMuted ssSmall">No password. Open the link we send on this phone and you’re in.</p>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <div class="ssOr"><span>or</span></div>
        <button class="ssBtn ssBtnGhost ssWide" data-go-google>Continue with Google</button>
        <button class="ssLink" data-back>Back</button>`);
    const email = app.querySelector('#ssEmail');
    const send = async () => {
      const e = email.value.trim();
      if (!EMAIL_OK.test(e)) return accountScreen(c, e ? 'That doesn’t look like a whole email address.' : 'Type your email address.', e);
      if (!window.googleAuth || !window.googleAuth.sendEmailLink) return accountScreen(c, 'Email sign-in isn’t available here. Try Google.');
      const btn = app.querySelector('[data-email-link]'); btn.disabled = true; btn.textContent = 'Sending…';
      const back = location.origin + location.pathname + (c ? `?join=${c}` : '');
      try { await window.googleAuth.sendEmailLink(e, back); } catch (err) { return accountScreen(c, linkErr(err), e); }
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
        ${isIos() && standalone() ? pasteLinkHtml() : ''}
        <button class="ssBtn ssBtnGhost ssWide" data-again>Send it again</button>
        <button class="ssLink" data-back>Use a different email</button>`);
    app.querySelector('[data-again]').addEventListener('click', async () => { try { await window.googleAuth.sendEmailLink(email, location.origin + location.pathname + (c ? `?join=${c}` : '')); window.showToast('Sent again.', 'info'); } catch (e) { window.showToast(linkErr(e)); } });
    app.querySelector('[data-back]').addEventListener('click', () => accountScreen(c));
    const paste = app.querySelector('[data-paste-go]');
    if (paste) paste.addEventListener('click', () => {
      const href = emailedLink(app.querySelector('#ssPaste').value);
      if (!href) { app.querySelector('.ssErr').textContent = 'That doesn’t look like the sign-in link. Press and hold it in the email, then tap Copy Link.'; return; }
      finishEmailLink(email, href);
    });
  }
  // On an iPhone, a tapped link always opens in Safari, and an app saved to
  // the home screen doesn't share Safari's sign-in. Without this a coach who
  // signs in by email could never get into the home screen app, the only
  // place an iPhone allows phone alerts.
  function pasteLinkHtml() {
    return `<div class="ssOther"><p><b>Using the app from your home screen?</b> In the email, press and hold the link, tap Copy Link, and paste it here. Don’t open it first, it works once.</p>
        <label class="ssLabel" for="ssPaste">Sign-in link</label>
        <input id="ssPaste" class="ssInput" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the link">
        <button class="ssBtn ssWide" data-paste-go>Sign in with this link</button>
        <p class="ssErr" role="alert"></p></div>`;
  }
  // The sign-in link from what was pasted, or ''. Some mail apps wrap links in one of their own.
  function emailedLink(text) {
    const m = String(text || '').match(/https?:\/\/\S+/); if (!m) return '';
    const tries = [m[0]];
    try { new URL(m[0]).searchParams.forEach(v => { if (/^https?:\/\//.test(v)) tries.push(v); }); } catch (e) {}
    return tries.find(h => { try { return window.googleAuth.isEmailLink(h); } catch (e) { return false; } }) || '';
  }
  // The emailed link brings them back here.
  // href: the link itself, when it was pasted in (pasteLinkHtml) rather than opened.
  async function finishEmailLink(typed, href, msg) {
    const pasted = !!href; href = href || location.href;
    const fromUrl = cleanCode(new URLSearchParams(location.search).get('join'));
    if (CODE_OK.test(fromUrl)) keepCode(fromUrl);
    const email = typed || (msg ? '' : window.googleAuth.savedEmail());
    if (!email) {
      screen(`<h1>One more step</h1><p class="ssLead">Type the email you asked for the link with.</p>
        <label class="ssLabel" for="ssEmail">Your email</label><input id="ssEmail" class="ssInput" type="email" autocomplete="email" inputmode="email">
        <button class="ssBtn ssBtnBig" data-finish>Sign in</button>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>`);
      const box = app.querySelector('#ssEmail');
      const go = () => { const v = box.value.trim(); return finishEmailLink(EMAIL_OK.test(v) ? v : '', pasted ? href : '', EMAIL_OK.test(v) ? '' : 'Type your email address.'); };
      app.querySelector('[data-finish]').addEventListener('click', go);
      box.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      return;
    }
    let user;
    app.innerHTML = '<div class="ssLoading">Signing you in…</div>';
    try { user = await window.googleAuth.finishEmailLink(href, email); }
    catch (e) {
      const code = (e && e.code) || '';
      // The link is still good for these two, so don't send them back for a new one.
      if (code === 'auth/invalid-email') return finishEmailLink('', pasted ? href : '', `That link wasn’t sent to ${email}. Type the email it came to.`);
      if (code === 'auth/network-request-failed') return noSignalScreen(() => finishEmailLink(email, pasted ? href : ''));
      try { history.replaceState(null, '', location.pathname); } catch (x) {}
      return accountScreen(pendingCode(), 'That sign-in link didn’t work. It may be old or already used. Send a new one.');
    }
    // An older sign-in with a team's coach code would win on the next visit.
    if (window.hasGateSession && window.hasGateSession() && window.signOutOfGate) window.signOutOfGate();
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    await fromAccount(user);
  }
  // No signal while signing in or opening the app: say so, keep them signed
  // in, and try again, rather than telling a coach they aren't one.
  function noSignalScreen(again) {
    screen(`
        <h1>Can’t reach the schedule</h1>
        <p class="ssLead">Your signal may be weak here. You’re not signed out, and nothing is lost.</p>
        <button class="ssBtn ssBtnBig" data-again>Try again</button>`);
    let going = false;
    const go = () => { if (going) return; going = true; window.removeEventListener('online', go); app.innerHTML = '<div class="ssLoading">Trying again…</div>'; Promise.resolve().then(again).catch(() => noSignalScreen(again)); };
    app.querySelector('[data-again]').addEventListener('click', go);
    window.addEventListener('online', go);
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
  // Reads for working out who someone is. A refusal is an answer (null);
  // no signal is not, so it's counted, and a coach on a weak signal is never
  // told they aren't a coach because a read got lost.
  const lookups = token => {
    const q = { lost: 0, get: p => window.dbGet(p, token, { quiet: true }).catch(e => { if (!(e && (e.status === 401 || e.status === 403))) q.lost++; return null; }) };
    return q;
  };
  // Every team on any field, with its name, plus the Coaches app's teams.
  async function allTeams(q) {
    const out = {};
    Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {}).forEach(id => { out[id] = window.TEAM_REGISTRY.teams[id].name || id; });
    const fids = Object.keys(Object.assign({}, window.FieldSchedule.DEFAULT_FIELDS, (await q.get(T.path.fields())) || {}));
    const lists = await Promise.all(fids.map(f => q.get(T.path.teams(f))));
    lists.forEach(l => Object.keys(l || {}).forEach(id => { out[id] = (l[id] && l[id].name) || out[id] || id; }));
    return out;
  }
  // A coach the board added by email (Add a coach, or the full Coaches
  // app's invites) gets their team the first time they sign in here with
  // that email. Same invites/{emailKey}/{teamId|board} records and rules
  // as js/access-control.js's redeemInvites, which this page doesn't load.
  const emailKey = e => String(e || '').trim().toLowerCase().replace(/\./g, ',');
  async function redeemInvites(user, ids, token, q) {
    if (!user || !user.uid || !user.email) return;
    const key = emailKey(user.email), list = ids.concat('board');
    const got = await Promise.all(list.map(id => q.get(window.invitePath(key, id))));
    let typedName = '';
    for (let i = 0; i < list.length; i++) {
      const inv = got[i], id = list[i];
      if (!inv || !inv.role) continue;
      try {
        if (id === 'board') await window.dbPut(window.boardMemberPath(user.uid), true, token);
        else await window.dbPut(window.accessPath(id, user.uid), inv.role, token);
      } catch (e) { continue; } // left in place, tried again next sign-in
      if (inv.name && !typedName) typedName = String(inv.name);
      window.dbUpdate({ [window.invitePath(key, id)]: null, [window.inviteByTeamPath(id, key)]: null }, token).catch(() => {});
    }
    return typedName;
  }
  // What other coaches see. An emailed-link sign-in comes with no name, and
  // their email address is not one: the name the league typed when adding
  // them is used, or they're asked once.
  const realName = u => { const n = String((u && (u.realName !== undefined ? u.realName : u.name)) || '').trim(); return /@/.test(n) ? '' : n.slice(0, 60); };
  const NAME_SKIP = 'lybsScheduleNameSkip';
  async function saveName(name) {
    const u = await window.googleAuth.setName(name);
    if (u && u.email) window.dbPut(window.personPath(u.uid), { name: realName(u), email: u.email }, undefined, { quiet: true }).catch(() => {});
    return u;
  }
  // done(name) goes on; '' when they skipped.
  function nameScreen(now, done, first) {
    screen(`
        <h1>What’s your name?</h1>
        <p class="ssLead">Other coaches see it on your bookings and requests, instead of your email address.</p>
        <label class="ssLabel" for="ssName">Your name</label>
        <input id="ssName" class="ssInput" autocomplete="name" maxlength="60" placeholder="First and last name" value="${esc(now)}">
        <button class="ssBtn ssBtnBig" data-name-go>Save</button>
        <p class="ssErr" role="alert"></p>
        <button class="ssLink" data-name-skip>${first ? 'Skip for now' : 'Never mind'}</button>`);
    const box = app.querySelector('#ssName'), err = app.querySelector('.ssErr'), btn = app.querySelector('[data-name-go]');
    const go = async () => {
      const v = box.value.trim().replace(/\s+/g, ' ');
      if (!v || /@/.test(v)) { err.textContent = 'Type your name, not an email.'; return; }
      btn.disabled = true;
      try { await saveName(v); } catch (e) { btn.disabled = false; err.textContent = 'That didn’t save. Check your connection and try again.'; return; }
      done(v);
    };
    btn.addEventListener('click', go);
    box.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    app.querySelector('[data-name-skip]').addEventListener('click', () => { if (first) { try { localStorage.setItem(NAME_SKIP, '1'); } catch (e) {} } done(''); });
    box.focus();
  }
  // Signed in with an account (emailed link or Google): who are they here?
  // full: look through every team again, not just the ones this phone knows.
  async function fromAccount(user, full) {
    window.__activeAuthMode = 'google';
    let known = null;
    try { const v = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); known = v && v.known && v.known.uid === user.uid ? v.known : null; } catch (e) {}
    // Remember the sign-in, so someone waiting to be let in comes straight back.
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(known ? { kind: 'account', known } : { kind: 'account' })); } catch (e) {}
    app.innerHTML = '<div class="ssLoading">Signing you in…</div>';
    let token;
    try { token = await window.googleAuth.getIdToken(); }
    catch (e) { if (e && e.code === 'auth/network-request-failed') return noSignalScreen(() => fromAccount(user)); throw e; }
    const q = lookups(token);
    // A coach who's been here before: check only the teams they had (a few
    // reads), open the schedule, then look for anything new behind it. The
    // full look takes two reads for every team in the league, which is a
    // long wait on a weak signal at the field.
    const quick = !full && !pendingCode() && !!known && !!(known.isBoard || (known.teams || []).length);
    const teams = quick ? known.names || {} : await allTeams(q), ids = quick ? known.teams || [] : Object.keys(teams);
    const typedName = quick ? '' : await redeemInvites(user, ids, token, q);
    // Access admins (a short list of board emails) get one tile under More
    // that opens access.html. Nobody else sees anything about access.
    // Development directors (set on the Access page) post the weekly coaching focus.
    const [isBoard, admin, dev, ...roles] = await Promise.all([q.get(window.boardMemberPath(user.uid)), user.email && window.accessAdminPath ? q.get(window.accessAdminPath(emailKey(user.email))) : null, q.get(`coachingDirectors/${user.uid}`)]
      .concat(ids.map(id => q.get(window.accessPath(id, user.uid)))));
    const isAdmin = admin === true, isDev = dev === true;
    if (q.lost && !isBoard && !roles.some(Boolean)) return noSignalScreen(() => fromAccount(user, full));
    // Something this phone knew is gone: look properly before saying so.
    if (quick && !q.lost && (!!isBoard !== !!known.isBoard || !roles.every(Boolean))) return fromAccount(user, true);
    // Name and email for the access page's lists (only access admins can read them).
    if (!realName(user) && typedName && window.googleAuth.setName) { try { user = await window.googleAuth.setName(typedName); } catch (e) { user = Object.assign({}, user, { realName: typedName }); } }
    if (user.email) window.dbPut(window.personPath(user.uid), { name: realName(user), email: user.email }, token, { quiet: true }).catch(() => {});
    const coachOf = ids.filter((id, i) => roles[i] === 'coach'), famOf = familiesOn() ? ids.filter((id, i) => roles[i] === 'parent') : [];
    if (famSongs() && !isBoard && !coachOf.length) {
      who = { kind: 'account', isFamily: true, songsOnly: true, isCoach: false, isBoard: false, teamId: '', teams: [], coachTeams: [], name: realName(user) || '', email: user.email || '', uid: user.uid, teamNames: {} };
      return window.FamilySongs.open(famUi(), user, { ids, teams, code: pendingCode() });
    }
    if (!familiesOn()) { keepCode(''); if (!isBoard && !coachOf.length) { who = null; await dropOldAlerts(); return coachesOnlyScreen(user, isAdmin); } }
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
    rolesAt = Date.now();
    const pick = savedHat();
    const teamId = (pick && coachOf.includes(pick) && pick) || coachOf[0] || famOf[0] || '';
    who = { teamId, isCoach: !!coachOf.length, isFamily: !coachOf.length && !!famOf.length, isBoard: !!isBoard, isAdmin: !!isAdmin, isDev, name: realName(user) || 'Coach', named: !!realName(user), email: user.email || '', uid: user.uid, kind: 'account', teams: coachOf.concat(famOf), coachTeams: coachOf, teamNames: teams };
    view.asBoard = !!isBoard && (!coachOf.length || pick === HAT_BOARD);
    // Lets the database rules see this person is on a team, before anything
    // of the schedule is read (js/backend.js, noteHomeTeam).
    let home = quick && who.teams.includes(known.home) ? known.home : '';
    if (!home && who.teams.length && window.noteHomeTeam) {
      try { if (await window.noteHomeTeam(user.uid, teamId, token)) home = teamId; }
      catch (e) { who = null; return noSignalScreen(() => fromAccount(user, full)); }
    }
    if (!q.lost) { const names = {}; who.teams.forEach(id => { names[id] = teams[id] || id; }); try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'account', known: { uid: user.uid, isBoard: !!isBoard, teams: who.teams, names, home } })); } catch (e) {} }
    if (!q.lost) dropOldAlerts();
    let skipped = ''; try { skipped = localStorage.getItem(NAME_SKIP) || ''; } catch (e) {}
    if (!who.named && !skipped && window.googleAuth.setName) return nameScreen('', v => { if (v && who) { who.name = v; who.named = true; } start(); }, true);
    await start();
    if (quick && who && who.uid === user.uid) { clearTimeout(newTimer); newTimer = setTimeout(() => findNew(user).catch(() => {}), 5000); }
  }
  // Alerts this phone turned on for a team it no longer coaches, or for the
  // board after leaving it, come off (who null: every one of them).
  async function dropOldAlerts() {
    const SA = window.ScheduleAlerts; if (!SA || !SA._saved) return;
    const w = who, mine = w ? (w.teams || []).concat(w.isBoard ? [A.LEAGUE_INBOX] : []) : [];
    for (const id of Object.keys(SA._saved())) if (!mine.includes(id)) await SA.turnOff(id).catch(() => {});
  }
  // Behind the open page: a new team or a board spot added since last time.
  let newTimer = null;
  async function findNew(user) {
    const w = who; if (!w || w.uid !== user.uid) return;
    const q = lookups(), teams = await allTeams(q), others = Object.keys(teams).filter(id => !(w.teams || []).includes(id));
    const key = emailKey(user.email);
    const got = await Promise.all((user.email ? others.concat(w.isBoard ? [] : 'board').map(id => q.get(window.invitePath(key, id))) : []).concat(others.map(id => q.get(window.accessPath(id, w.uid)))));
    if (who !== w || !got.some(Boolean)) { if (who === w) w.teamNames = Object.assign({}, teams, w.teamNames); return; }
    if (document.querySelector('.ssSheetBack')) { newTimer = setTimeout(() => findNew(user).catch(() => {}), 15000); return; }
    window.showToast('You’ve been added to something new. Opening it now.', 'info');
    await fromAccount(user, true);
  }
  // Someone's access can change while their page is open (a coach leaves
  // midseason, a board member steps down). Looked at again when the database
  // refuses something, and when the page has been open a while. Their page
  // catches up without waiting for them to close the app.
  const ROLES_EVERY_MS = 15 * 60000;
  let rolesAt = 0, deniedAt = 0, rolesBusy = false;
  async function checkRoles(min) {
    if (rolesBusy || !who || who.kind !== 'account' || !who.uid || Date.now() - rolesAt < min) return;
    rolesBusy = true; rolesAt = Date.now();
    try {
      const w = who, had = (w.teams || []).slice(), q = lookups();
      const [isBoard, dev, ...roles] = await Promise.all([q.get(window.boardMemberPath(w.uid)), q.get(`coachingDirectors/${w.uid}`)].concat(had.map(id => q.get(window.accessPath(id, w.uid)))));
      if (q.lost || who !== w) return;
      const gone = had.filter((id, i) => !roles[i]);
      if (!gone.length && !!isBoard === w.isBoard && (dev === true) === !!w.isDev) return;
      const user = window.googleAuth && window.googleAuth.currentUser();
      if (!user) return;
      liveStop(); document.querySelectorAll('.ssSheetBack').forEach(x => x.remove());
      if (gone.length || (w.isBoard && !isBoard)) window.showToast('Your access to the schedule changed.', 'info');
      view = { tab: 'home', monday: null, fieldId: '', actAs: '', side: 'team' };
      await fromAccount(user, true);
    } finally { rolesBusy = false; }
  }
  window.onDbDenied = () => { if (Date.now() - deniedAt < 10000) return; deniedAt = Date.now(); checkRoles(0).catch(() => {}); };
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
    app.querySelector('[data-again]').addEventListener('click', () => fromAccount(user, true));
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
    liveStop(); clearTimeout(newTimer);
    if (window.ScheduleAlerts) await window.ScheduleAlerts.forget();
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    if (who && who.kind !== 'coach' && window.googleAuth) window.googleAuth.signOut();
    else if (!who && window.googleAuth) { try { window.googleAuth.signOut(); } catch (e) {} }
    if (window.signOutOfGate) window.signOutOfGate();
    who = null; st = null; tourChecked = false; alertsRefreshed = false; view = { tab: 'home', monday: null, fieldId: '', actAs: '' };
    signInScreen();
  }

  /* ---------- Load and draw ---------- */
  async function start() {
    switching = true;
    app.innerHTML = '<div class="ssLoading">Loading the schedule…</div>';
    try {
      fields = await A.loadFields();
      const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
      // The fields the coach's team is on (Nathan, Dec 22: "as a coach
      // ... only see the fields that are relevant to me"): the field
      // dropdown lists these in coach view, every field in Board view.
      view.teamFields = [];
      if (who.teamId) {
        const teamsOn = await Promise.all(live.map(id => window.dbGet(T.path.teams(id)).catch(() => undefined)));
        view.teamFields = live.filter((id, i) => teamsOn[i] && teamsOn[i][who.teamId]);
        // A list that didn't arrive isn't "your team is on no field": try again instead.
        if (!view.teamFields.length && teamsOn.includes(undefined)) throw new Error('teams didn’t load');
      }
      const coachSide = who.teamId && !(who.isBoard && view.asBoard);
      if (!view.fieldId || !live.includes(view.fieldId) || (coachSide && view.teamFields.length && !view.teamFields.includes(view.fieldId))) {
        // A coach opens on their own team's field.
        view.fieldId = (coachSide && view.teamFields[0]) || live[0] || 'fitz-softball';
      }
      await reload();
      refreshAlerts();
    } catch (e) {
      app.innerHTML = `<div class="ssLoading"><p>Couldn’t load the schedule.<br>Check your internet connection, then try again.</p><button class="ssBtn" data-retry>Try again</button></div>`;
      app.querySelector('[data-retry]').addEventListener('click', start);
    }
  }
  // Keeps this phone's alert address current (js/schedule-alerts.js), once a visit.
  let alertsRefreshed = false;
  function refreshAlerts() {
    const SA = window.ScheduleAlerts;
    if (alertsRefreshed || !SA || !SA.refresh || !who) return;
    alertsRefreshed = true;
    const ct = coachTeams();
    SA.refresh(team => team === A.LEAGUE_INBOX ? (who.isBoard ? 'coach' : '') : ct.includes(team) ? 'coach' : (who.teams || []).includes(team) ? 'family' : '').catch(() => {});
  }
  // Two loads can overlap (pick another team while the last change is still
  // coming in). Only the newest one counts, or the old field's times land
  // under the new team's name.
  // `switching`: the page is moving to another team or field. Until that
  // one's times are in, nothing draws, so no tap can land on a mix of both.
  let loadNo = 0, loading = false, switching = false, shown = null;
  async function reload(live1) {
    const n = ++loadNo; loading = true;
    try { await loadAndDraw(live1, () => n !== loadNo); } finally { if (n === loadNo) loading = false; }
    liveCatchUp();
  }
  async function loadAndDraw(live1, old) {
    live.dirty = false;
    const [field, now, feat, foc] = await Promise.all([A.loadField(view.fieldId), A.loadFields().catch(() => null), window.dbGet(FEATURES).catch(() => null), window.dbGet(FOCUS).catch(() => null)]);
    if (old()) return;
    st = field; features = feat || {}; focus = foc || {};
    // The board can switch a field off while a page sits open for days. Then
    // this page moves to a field that's on, so nobody books a closed one.
    if (now) {
      fields = now;
      if (!(now[view.fieldId] || {}).live && Object.values(now).some(f => f.live)) { view.fieldId = ''; view.monday = null; return start(); }
    }
    const m = me(), mt = myTeam();
    const got = await Promise.all([
      m ? A.loadInbox(m) : {},
      m && (familiesOn() || famSongs()) ? window.dbGet(`joinRequests/${m}`).catch(() => null) : null,
      m && (familiesOn() || famSongs()) ? window.dbGet(`joinCodesByTeam/${m}`).catch(() => null) : null,
      mt && feedOn() ? window.dbGet(`teamFeed/${mt}/posts`).catch(() => null) : null,
      who.isBoard ? A.loadInbox(A.LEAGUE_INBOX) : {},
      mt && familiesOn() ? window.dbGet(window.teamPath ? window.teamPath(mt, 'roster') : `teams/${mt}/roster`).catch(() => null) : null,
      loadElsewhere(),
      A.loadAway(gamesTeam()).catch(() => awayGames), // no signal: what was there
    ]);
    if (old()) return;
    elsewhere = got[6]; awayGames = got[7] || {};
    roster = (Array.isArray(got[5]) ? got[5] : Object.values(got[5] || {})).filter(x => x && x.name);
    const fm = who.isFamily ? mt : '';
    homeP = !familiesOn() ? {} : m ? ((await window.dbGet(`${HOMEP}/${m}`).catch(() => null)) || {})
      : fm ? ((await window.dbGet(`${FAMH}/${fm}/${ukey(who.uid)}`).catch(() => null)) || {}) : {};
    famLink = fm ? await window.dbGet(`${TFAM}/${fm}/${ukey(who.uid)}`).catch(() => null) : null;
    // The coaching sections need the roster for home practice, even with families off.
    czRoster = roster;
    if (mt && m && !roster.length) { const r = await window.dbGet(window.teamPath ? window.teamPath(mt, 'roster') : `teams/${mt}/roster`).catch(() => null); czRoster = (Array.isArray(r) ? r : Object.values(r || {})).filter(x => x && x.name); }
    // My team shows every field the team plays on, not just the one picked.
    otherFields = m && m === who.teamId ? (await Promise.all((view.teamFields || []).filter(id => id !== view.fieldId)
      .map(id => A.loadField(id).then(s => ({ id, st: s }), () => null)))).filter(Boolean) : [];
    if (!czReady && window.LYBSCoaching) window.LYBSCoaching.loadData().then(() => { czReady = true; if (view.tab === 'home') draw(); }, () => {});
    leagueBox = got[4] || {};
    inbox = got[0] || {};
    joins = Object.keys(got[1] || {}).map(uid => Object.assign({ uid }, got[1][uid])).filter(r => r.st === 'pending').sort((a, b) => (a.at || 0) - (b.at || 0));
    teamCode = got[2] || '';
    posts = got[3] || {};
    boardFeed = null;
    if (mt && feedOn()) await loadFeed(mt, !!(m === mt || who.isBoard)); else feed = { likes: {}, comments: {}, queue: {}, mine: [] };
    if (oneApp()) { const g = gamesTeam(), d = g && st.teams[g] ? st.teams[g].division : ''; await Promise.all([window.GameDay.load(m || '', today()), famSongs() ? window.FamilySongs.load(m || '') : null, d ? window.OneApp.load(d) : null, loadToday()]); if (old()) return; }
    if (!view.monday) {
      const s = st.settings, t = today();
      view.monday = T.mondayOf(t < s.seasonStart ? s.seasonStart : (t > s.seasonEnd ? s.seasonEnd : t));
    }
    // A computer opens on the calendar: a team's month, the board's every field.
    if (view.first) { view.first = false; if (view.tab === 'home' && slimNow() && wideNow()) view.tab = 'week'; }
    if (window.LYBSCoaching && window.LYBSCoaching.hasShared() && coachOn()) view.tab = 'coach';
    if (!['home', 'team', 'events', 'week', 'chat', 'coach', 'more'].concat(oneApp() ? 'game' : []).includes(view.tab) || (view.tab === 'chat' && !chatOn()) || (view.tab === 'coach' && !coachOn())) view.tab = 'home';
    if (old()) return;
    switching = false; shown = { fieldId: view.fieldId, monday: view.monday, st, fields };
    if (live1 && halfDone()) { live.dirty = true; return; } // they started typing while it loaded
    draw();
    liveStart();
    deskLoadRest();
  }

  const slimNow = () => !!me() || !!who.isBoard;
  function draw() {
    if (who && who.songsOnly) return; // a family's song page (js/family-songs.js) is up
    if (switching) return;
    const m = me(), mt = myTeam();
    const reqs = Object.entries(st.requests || {});
    const toAnswer = m ? reqs.filter(([, r]) => T.reqOpen(r) && r.st === 'pending' && r.to === m) : [];
    const toOk = who.isBoard ? reqs.filter(([, r]) => T.reqOpen(r) && r.st === 'agreed') : [];
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length + (who.isBoard ? Object.values(leagueBox).filter(n => n && !n.read && n.kind !== 'sent').length : 0);
    const badge = toAnswer.length + toOk.length + unread + elsewhere.reduce((n, x) => n + x.n, 0);
    const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const teamIds = Object.keys(st.teams);
    // A coach sees three tabs (Nathan, Dec 15: like the Sponsors app's
    // Callouts): Schedule, a month calendar of their field, Requests and
    // More. The team page and events list return when families are on.
    // Coaches and the board see three tabs (Nathan, Dec 15): Schedule (the
    // field's week, with its Open + times), Requests and More. The team
    // page and events list come back when families are switched on.
    // Home is back as the first tab (Nathan, Dec 22: "reinstating the
    // ... team page or like the home page"): which team you're scheduling
    // for, what's next and anything waiting on you.
    // Coaches and the board get these same tabs with families on too
    // (Nathan, Dec 23), so there is one layout to learn; a parent keeps
    // Team, Events and Field.
    const slim = slimNow();
    if (slim && view.tab === 'events') { view.tab = 'week'; if (m) { view.side = 'team'; view.tmMode = 'list'; } }
    if (slim && !['home', 'team', 'week', 'chat', 'coach', 'more'].concat(oneApp() ? 'game' : []).includes(view.tab)) view.tab = 'home';
    if (view.tab === 'team' && !m) view.tab = 'home';
    const teamSide = slim && !!m && view.tab === 'week' && view.side !== 'field';
    if (view.tab === 'coach' && !coachOn()) view.tab = 'home';
    const czTab = coachOn() ? tabBtn('coach', 'Coaching') : '';
    const one = slim && oneApp();
    const tabs = one ? `${tabBtn('home', 'Home', badge)}${tabBtn('week', 'Schedule')}${tabBtn('game', 'Game day')}${m ? tabBtn('team', 'My team') : ''}${tabBtn('more', 'More')}`
      : slim ? `${tabBtn('home', 'Home', familiesOn() && m ? joins.length : 0)}${tabBtn('week', 'Schedule')}${tabBtn('chat', 'Requests', badge)}${czTab}${tabBtn('more', 'More')}`
      : `${tabBtn('home', mt ? 'Team' : 'Home', m ? joins.length : 0)}${tabBtn('events', 'Events')}${tabBtn('week', 'Field')}${chatOn() ? tabBtn('chat', 'Requests', badge) : ''}${czTab}${tabBtn('more', 'More')}`;
    const x1 = one ? oneData(m, badge, toAnswer, toOk) : null;
    const main = { home: one ? () => window.OneApp.home(x1) : homeHtml, team: one ? () => window.OneApp.team(x1) : teamPageHtml, game: () => '<div id="gdHost"></div>', events: eventsHtml, week: slim ? scheduleHtml : weekHtml, chat: chatHtml, coach: () => '<div id="czHost"><div class="ssLoading">Loading the coaching sections…</div></div>', more: moreHtml }[view.tab] || homeHtml;
    // No bar of teams at the top (Nathan, Dec 9: he didn't like it stuck up
    // there while scrolling): the team's name is in the home banner. The
    // header keeps only the board's field and team pickers, and the tabs
    // on a wide screen. The board moves field to field with the field
    // chips and has no team picker here (Nathan, Dec 9: the board goes
    // from field to field and sees what's on each one's calendar; it
    // picks a team only when it books an open time for one). A coach or
    // family with a team sees only that
    // team's field; the field chips are for the board and someone with
    // no team yet.
    // Field dropdown (Nathan, Dec 22): every field for the board, only
    // the team's own fields for a coach. Team dropdown beside it for
    // anyone with more than one team, or a board member who coaches.
    const coachFields = !!m && !view.actAs;
    const pick = coachFields ? live.filter(id => (view.teamFields || []).includes(id)) : (who.isBoard || !mt ? live : []);
    if (coachFields && !pick.length && fields[view.fieldId]) pick.push(view.fieldId);
    // My team covers every field the team is on, so there's no field to pick there.
    const fieldPick = teamSide ? '' : pick.length > 1 ? `<label class="ssFieldSel"><span class="ssSr">Field</span><select data-fieldsel aria-label="Field">${pick.map(id => `<option value="${esc(id)}" ${id === view.fieldId ? 'selected' : ''}>${esc(fields[id].name)}</option>`).join('')}</select></label>`
      : pick.length === 1 && slim ? `<div class="ssFieldSel ssFieldOne${oneApp() ? ' fpCard' : ''}" title="Your team's field">${fieldPic(pick[0], 'wide')}${esc((fields[pick[0]] || {}).name || '')}</div>` : '';
    const hat = hatHtml();
    // A computer gets its own layout (Nathan, Dec 16: "big calendar windows
    // ... and side panels"; Dec 30: the demo's): the sections as pills in the
    // header, and the Schedule as a big colored month or week with what's
    // next beside it (deskHtml).
    watchWidth();
    deskOn = slim && wideNow();
    app.classList.toggle('ssDesk', deskOn);
    // The Schedule screen fills the phone, so the tabs sit at the bottom.
    app.classList.toggle('ssFill', !deskOn && slim && view.tab === 'week' && !(teamSide && tmModeNow() !== 'week'));
    // The header card (the look Nathan picked, Dec 26): the knight, the
    // team's name (or the picker, for someone with more than one hat), the
    // phone's alerts and light or dark; the sections as pills on a computer;
    // and on Home the next event. Not sticky: it scrolls away with the page.
    const SA = window.ScheduleAlerts, box = !SA ? '' : mt || (who.isBoard ? A.LEAGUE_INBOX : ''), ringing = box && SA.state(box) === 'on';
    const bell = box ? `<button type="button" class="ssHeadBtn ${ringing ? 'ssHeadOn' : ''}" data-gomore="${mt ? 'alerts' : 'balerts'}" aria-label="${mt ? 'Phone alerts' : 'Board phone alerts'}${ringing ? ', on' : ''}">${ES.icon('bell')}</button>` : '';
    const brand = `<div class="ssBrand"><span class="ssBrandMark"><img src="assets/images/${one ? 'lybs-wordmark' : 'lybs-icon'}.png" alt="" width="30" height="30"></span>
      <div class="ssBrandName">${hat || `<b class="ssTeamName ${teamTitle(mt).length > 17 ? 'ssLongName' : ''}">${esc(teamTitle(mt))}</b>`}<span class="ssLiveDot" title="Changes show up here as they happen"><span class="ssSr">Live</span></span></div>
      <nav class="ssTabs ssTabsTop" role="tablist" aria-label="Sections">${tabs}</nav><div class="ssHeadBtns">${bell}${themeBtn()}</div>${view.tab === 'home' && !one ? homeHero(m) : ''}</div>`;
    // The field's name, or the pick of fields, sits with the field's calendar
    // and wherever the pick changes what's shown: a note to a field's coaches,
    // and the board's Home and More.
    const showPick = fieldPick && ((view.tab === 'week' && !deskOn) || (pick.length > 1 && (view.tab === 'chat' || (!m && ['home', 'more'].includes(view.tab)))));
    const picks = showPick ? `<div class="ssPicks">${fieldPick}</div>` : '';
    view.picksHtml = view.tab === 'week' && m ? picks : ''; // under My team | Field, not over it
    const over = view.picksHtml ? '' : picks;
    if (deskOn) {
      const cal = view.tab === 'week';
      app.innerHTML = `${brand}
        <div class="ssDeskPage ${cal ? 'ssDeskCal' : ''}"><main class="ssMain ssMain-${esc(view.tab)}">${over}${cal ? deskHtml(m) : main(m, toAnswer, toOk)}</main></div>`;
      wire();
      if (one) oneWire(x1);
      installNudge(true);
      tourMaybe();
      if (view.tab === 'coach') mountCoaching();
      return;
    }
    app.innerHTML = `
      ${brand}${one ? `<nav class="ssTabs oaTabs" aria-label="Sections">${tabs}</nav>` : ''}
      <main class="ssMain ssMain-${esc(view.tab)}">${over}${main(m, toAnswer, toOk)}</main>
      ${one ? '' : `<nav class="ssTabs ssTabsBottom" aria-label="Sections">${tabs}</nav>`}`;
    wire();
    if (one) oneWire(x1);
    installNudge(true);
    tourMaybe();
    if (view.tab === 'coach') mountCoaching();
    liveCatchUp();
  }
  /* ---------- Computer layout (Nathan, Dec 16) ---------- */
  const wideMq = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
  // Wide window, and the page itself wide too (a page squeezed into a
  // phone-sized box stays the phone layout).
  // COMPUTER_LAYOUT = false goes back to the phone layout on every screen.
  const COMPUTER_LAYOUT = true;
  const wideNow = () => COMPUTER_LAYOUT && !!(wideMq && wideMq.matches) && !(app.clientWidth && app.clientWidth < 1000);
  let deskOn = false, widthRo = null;
  const wideRedraw = () => { if (who && st && app.querySelector('.ssMain') && (slimNow() && wideNow()) !== deskOn) draw(); };
  if (wideMq) { if (wideMq.addEventListener) wideMq.addEventListener('change', wideRedraw); else if (wideMq.addListener) wideMq.addListener(wideRedraw); }
  function watchWidth() {
    if (widthRo || !window.ResizeObserver) return;
    widthRo = new ResizeObserver(wideRedraw);
    widthRo.observe(app);
  }
  function wkModeNow() {
    if (!view.wkMode) { try { view.wkMode = localStorage.getItem('lybsScheduleWkMode') === 'month' ? 'month' : 'week'; } catch (e) { view.wkMode = 'week'; } }
    if (view.wkMode === 'month' && !view.month) view.month = ymOf(view.monday);
    return view.wkMode;
  }
  /* The computer's Schedule (Dec 30: this page was "lagging behind
     the demo", and of the demo, "very visual first thing where you have
     like the month view and then the week view"). js/desk-calendar.js draws
     it from this page's own data; every press lands in the same pop-ups and
     saves as on a phone. view.deskMode: month, week or list. view.deskAll:
     the board on every field. */
  const beforeSeason = () => today() < st.settings.seasonStart;
  // Today, or the season's first day until it starts.
  const homeDay = () => { const s = st.settings, t = today(); return t < s.seasonStart ? s.seasonStart : t > s.seasonEnd ? s.seasonEnd : t; };
  const desk = window.DeskCalendar({
    T, ES, esc, today, view: () => view, fields: () => fields, teamEvents, shortWhy, beforeSeason, placeOf: e => placeOf(e), timesWord: n => timesWord(n),
    state: id => deskState(id), failed: () => deskFailed, isBoard: () => !!who.isBoard,
    fieldIds: m => { const ids = Object.keys(fields).filter(id => fields[id].live && (!m || id === view.fieldId || otherFields.some(f => f.id === id))); return ids.sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99)); },
    sport: () => { const m = me(); return m && st.teams[m] ? teamSport(Object.assign({ fields: [view.fieldId] }, st.teams[m])) : ''; },
    addGame: () => addGameBtn(), listHtml: m => teamListBody(m), notice: () => elsewhereHtml(),
    railExtra: m => { const n = who.isBoard ? Object.values(st.requests || {}).filter(r => T.reqOpen(r) && r.st === 'agreed').length : 0; return ES.list([n ? ES.link({ label: `${n} change request${n === 1 ? '' : 's'} waiting for your OK`, hot: true, attrs: 'data-chatgo="coaches"' }) : '', m ? focusRow() : '']); },
  });
  function deskHtml(m) {
    if (!['month', 'week', 'list'].includes(view.deskMode) || (!m && view.deskMode === 'list')) view.deskMode = m ? 'month' : 'week';
    if (view.deskAll === undefined || Object.values(fields).filter(f => f.live).length < 2) view.deskAll = Object.values(fields).filter(f => f.live).length > 1;
    if (!view.month) view.month = T.weekDates(view.monday).includes(homeDay()) ? ymOf(homeDay()) : ymOf(view.monday);
    return desk.html(m);
  }
  // Every field's bookings, for the board's one screen: {id: {st, at}} beside
  // the picked field's own (st). They load after the first look, and again
  // when a booking lands on one or after five minutes.
  let deskStates = {}, deskFailed = false, deskLoading = false;
  const DESK_KEEP_MS = 5 * 60000;
  const deskState = id => id === view.fieldId ? st : (otherFields.find(f => f.id === id) || {}).st || (deskStates[id] || {}).st;
  const deskAllOn = () => !!(who && st && slimNow() && wideNow() && !me() && view.tab === 'week' && view.deskAll !== false);
  const deskStale = id => Object.keys(deskStates).forEach(k => { if (!id || k === id) deskStates[k].at = 0; });
  async function deskLoadRest() {
    if (!deskAllOn() || deskLoading) return;
    const ids = Object.keys(fields).filter(id => fields[id].live && id !== view.fieldId && !((deskStates[id] || {}).at > Date.now() - DESK_KEEP_MS));
    if (!ids.length) return;
    deskLoading = true; deskFailed = false;
    const at = Date.now(), got = await Promise.all(ids.map(id => A.loadField(id).catch(() => null)));
    deskLoading = false;
    ids.forEach((id, i) => { if (got[i]) deskStates[id] = { st: got[i], at }; else deskFailed = true; });
    if (!deskAllOn() || switching) return;
    if (document.querySelector('.ssSheetBack')) { live.dirty = true; return; } // shows once the pop-up closes
    const y = window.scrollY || 0; draw(); window.scrollTo(0, y);
  }
  // Another field that's already here: no wait, no blank page.
  async function deskField(id) {
    if (id === view.fieldId) return true;
    const next = deskOn && !loading && deskState(id);
    if (!next) return goField(id);
    const was = view.fieldId, m = me();
    if (otherFields.some(f => f.id === id)) otherFields = otherFields.filter(f => f.id !== id).concat({ id: was, st }); else { deskStates[was] = { st, at: Date.now() }; delete deskStates[id]; }
    if (m) { // the ask on the field they're leaving still needs them, the one on this field shows by itself
      const n = Object.values(st.requests || {}).filter(r => T.reqOpen(r) && r.st === 'pending' && r.to === m).length;
      elsewhere = elsewhere.filter(e => !(e.team === m && e.fieldId === id)).concat(n ? { team: m, fieldId: was, n } : []);
    }
    view.fieldId = id; st = next; shown = { fieldId: id, monday: view.monday, st, fields };
    draw(); liveStart();
    return true;
  }
  const deskPress = attr => { const [f, k] = attr.split('|'); return deskField(f).then(ok => ok && k); };
  // Redraws, and the keyboard stays on the button that was pressed.
  function deskDraw(sel, top) {
    const y = window.scrollY || 0; draw(); window.scrollTo(0, top ? 0 : y);
    const b = sel && app.querySelector(sel); if (b) b.focus({ preventScroll: true });
    deskLoadRest();
  }
  function deskWeek(d) { view.deskMode = 'week'; view.monday = T.mondayOf(d); }
  const dayRows = (d, m, t) => { const p = dayParts(d); return p.blocks.map(b => rowHtml(d, b, T.slotAt(st.slots, `${d}/${b.start}`), p.closed, m, t)).concat(p.extra.map(e => rowHtml(d, { start: e.time, end: e.time, kinds: [] }, e, '', m, t))); };
  function coachLevel() {
    const mt = myTeam(), t = mt ? (st.teams[mt] || {}) : {};
    return window.LYBSCoaching ? window.LYBSCoaching.levelFor(t.division || tname(mt)) : '';
  }
  function coachSport() {
    const mt = myTeam(), tm = mt ? (st.teams[mt] || {}) : {};
    return /softball/i.test(`${tm.division || ''} ${tname(mt)} ${(fields[view.fieldId] || {}).sport || ''}`) ? 'softball' : 'baseball';
  }
  function mountCoaching(extra) {
    const host = app.querySelector('#czHost'); if (!host || !window.LYBSCoaching) return;
    const mt = myTeam();
    window.LYBSCoaching.mount(host, Object.assign({ sections: czOnList, level: coachLevel(), sport: coachSport(), teamId: mt || '', teamName: mt ? tname(mt) : 'LYBS', roster: () => (me() ? czRoster : []), planNotes: canPostFocus() }, familiesOn() && me() ? { assign: assignHome, homeStatus: id => { const r = homeP[id]; return r ? { done: !!(r.done && Object.keys(r.done).length) } : null; } } : {}, extra || {}));
  }
  // Send a home practice sheet to the family of one player. Full name first;
  // a first name alone only when one player on the roster has it.
  async function assignHome(h) {
    const m = me(); if (!m || !h) return { ok: false };
    const fams = (await window.dbGet(`${TFAM}/${m}`).catch(() => null)) || {};
    const low = x => String(x || '').trim().toLowerCase(), first = x => low(x).split(/\s+/)[0];
    const full = low(h.rosterName), fn = first(h.player || h.rosterName);
    const oneFirst = czRoster.filter(r => first(r.name) === fn).length <= 1;
    const to = {};
    Object.keys(fams).forEach(u => { const p = low((fams[u] || {}).player); if (p && (p === full || (oneFirst && first(p) === fn))) to[u] = true; });
    if (!Object.keys(to).length) return { ok: false, reason: 'none' };
    const base = { id: h.id, player: String(h.player || '').split(/\s+/)[0].slice(0, 40), skill: h.skill, level: h.level, sport: h.sport || coachSport(), drills: (h.drills || []).slice(0, 8), note: String(h.note || '').slice(0, 400), team: tname(m).slice(0, 80), by: String(who.name || 'Coach').slice(0, 60), at: Date.now() };
    const rec = Object.assign({ to }, base), up = { [`${HOMEP}/${m}/${h.id}`]: rec };
    // Each family gets its own copy, the only place a parent can read.
    Object.keys(to).forEach(u => { up[`${FAMH}/${m}/${u}/${h.id}`] = base; });
    try { await window.dbUpdate(up); } catch (e) { return { ok: false }; }
    homeP[h.id] = rec;
    return { ok: true, families: Object.keys(to).length };
  }
  function homePracticeHtml() {
    if (!who.isFamily || !famLink || !czReady) return '';
    const uk = ukey(who.uid), mt = myTeam();
    const mine = Object.keys(homeP).map(id => Object.assign({ id }, homeP[id])).filter(r => r && r.player).sort((a, b) => (b.at || 0) - (a.at || 0));
    if (!mine.length) return '';
    const kid = String(famLink.player || 'your player').trim().split(/\s+/)[0];
    const seen = id => { try { return !!localStorage.getItem('lybsHpSeen:' + id); } catch (e) { return true; } };
    const sk = id => skillLabel(id, coachSport());
    return `<div class="ssSecHead"><h2>Home practice for ${esc(kid)}</h2></div>
      <div class="ssEvList">${mine.slice(0, 5).map(r => { const done = !!r.done; return `<button class="ssHpRow" data-hpopen="${esc(r.id)}">
        <span><b>${esc(sk(r.skill))}</b><span class="ssMuted ssSmall">${(r.drills || []).length} drill${(r.drills || []).length === 1 ? '' : 's'} · ${esc(r.by || 'Coach')} · ${esc(ago(r.at))}</span></span>
        ${done ? '<span class="ssHpTag ssHpDone">Done</span>' : !seen(r.id) ? '<span class="ssHpTag">New</span>' : '<span class="ssChev" aria-hidden="true">›</span>'}</button>`; }).join('')}</div>`;
  }
  // Whose app this is right now: the team, else the board's, else the app's own name.
  function teamTitle(mt) {
    if (mt) return (st.teams[mt] || {}).nick || tname(mt);
    if (who.isBoard) return 'League board';
    return (who.teamNames && who.teamNames[who.teamId]) || (who.isCoach && who.teamId ? 'Your team' : 'LYBS Team');
  }
  const tabOn = id => view.tab === id || (id === 'home' && (view.tab === 'team' ? !oneApp() : oneApp() && view.tab === 'chat')); // Team opens from Home
  function tabBtn(id, label, n) {
    return `<button role="tab" class="ssTab ${tabOn(id) ? 'ssTabOn' : ''}" aria-selected="${tabOn(id)}" data-tab="${id}"><svg class="ssTabIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">${ICONS[id === 'events' ? 'week' : id] || ICONS.field}</svg><span class="ssTabLabel">${label}${n ? ` <span class="ssBadge">${n}</span>` : ''}</span></button>`;
  }

  /* ---------- Schedule: the whole week on one row ----------
     Seven columns, Monday to Sunday, one row per start time, so the
     field's week reads at a glance (and on a phone too). Tap a time to
     book it, change it or ask for it; tap a day for its details below. */
  function dayParts(d) {
    const s = st.settings;
    const closed = d >= s.seasonStart && d <= s.seasonEnd ? T.closedWhy(s, d) : '';
    const blocks = closed ? T.blocksFor(Object.assign({}, s, { blackouts: [], closedDays: [] }), d) : T.leftBlocks(st, d);
    const extra = T.flatSlots({ [d]: st.slots[d] || {} }).filter(x => !blocks.some(b => b.start === x.time));
    return { closed, blocks, extra };
  }
  // Why the field is closed that day, or who has it for part of the day, in
  // the board's own words (Dec 30: Brigade has two fields on weekends).
  const closedSay = d => { const c = T.closedWhy(st.settings, d), n = c ? T.closedNoteFor(st.settings, d) : ''; return n ? `${c}. ${n}.` : c ? `${c}.` : ''; };
  const holdRow = h => `<div class="ssRow ssRowHeld"><div class="ssWhen">${esc(range(h.start, h.end))}</div><div class="ssWhat"><b>${esc(h.why || 'Someone else')}</b> has the field</div></div>`;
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
        return `<i class="ssMoBar ${!own ? 'ssMoX' : game ? 'ssMoG' : 'ssMoP'} ${e.st ? 'ssTmStruck' : ''}"><b>${esc(T.shortTime(e.time).replace(/p$/, ''))}</b>${esc(who2)}</i>`;
      };
      const dots = all.slice(0, 2).map(bar).join('') + (all.length > 2 ? `<i class="ssMoMore">+${all.length - 2} more</i>` : '');
      const tap = x.inSeason && (x.p.blocks.length || all.length);
      const dim = !all.length && (!x.inSeason || !x.p.blocks.length || x.p.closed);
      const say = `${dayLong(d)}${all.length ? `, ${all.length} booked` : ''}${x.open ? `, ${x.open} open` : ''}${x.p.closed && x.inSeason ? ', closed' : ''}`;
      cells += `<${tap ? `button data-wkday="${d}"` : 'span'} class="ssMoCell ${d === t ? 'ssMoToday' : ''} ${x.past ? 'ssMoPast' : ''} ${dim ? 'ssMoDim' : ''}" aria-label="${esc(say)}"><b>${i}</b><span class="ssMoBars">${dots}</span>${x.open ? `<em>${x.open} open</em>` : ''}</${tap ? 'button' : 'span'}>`;
    }
    return `<div class="ssWkNav">
        <button class="ssArrow" data-wkmonth="-1" aria-label="Previous month">‹</button>
        <div class="ssWkLabel">${esc(MONTHS_LONG[first.getMonth()])}${view.month !== ymOf(t) ? ' <button class="ssLink" data-wktoday>Today</button>' : ''}</div>
        <button class="ssArrow" data-wkmonth="1" aria-label="Next month">›</button>
        ${wkToggle('month')}
      </div>
      <div class="ssMo" style="--weeks:${Math.ceil((lead + n) / 7)}">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="ssMoDow">${w}</span>`).join('')}${cells}</div>`;
  }
  /* ---------- Schedule: My team | Field (Nathan, Dec 23) ----------
     He liked the calendar and the framework of the first app, LYBS Select,
     better ("a little bit more intuitive with like the calendar"). So a
     coach's Schedule has two sides. My team is only their own practices and
     games, on every field they play on: a month where a tapped day opens
     right under it, a week, and the whole season as a list. Field is the
     shared field's calendar, where times are booked. The board, with no
     team of its own, only has the field. */
  const TM_KEY = 'lybsTeamCalMode';
  const tmModeNow = () => {
    if (!view.tmMode) { try { view.tmMode = localStorage.getItem(TM_KEY) || ''; } catch (e) {} }
    if (!['month', 'week', 'list'].includes(view.tmMode)) view.tmMode = 'month';
    return view.tmMode;
  };
  function scheduleHtml(m) {
    if (!m) return slimWeekHtml(m);
    const team = view.side !== 'field';
    const side = (id, label, on) => `<button class="ssSide ${on ? 'ssSideOn' : ''}" data-schside="${id}" aria-pressed="${on}">${label}</button>`;
    return `<div class="ssSides" role="group" aria-label="Whose schedule">${side('team', 'My team', team)}${side('field', 'Field', !team)}</div>${view.picksHtml || ''}${
      team ? { month: teamMonthHtml, week: teamWeekHtml, list: teamListHtml }[tmModeNow()](m) : slimWeekHtml(m)}`;
  }
  // Rained out or closed: a booking still on that night is off.
  const offNote = why => (why === 'Postponed' ? 'Postponed. No new time yet' : why === 'Cancelled' ? why : `${why}, so this is off`);
  const slotOff = (s, x) => T.offWord(x.st) || offWhy(s, x.date);
  const placeOf = x => (x.fieldId === AWAY ? x.place || (x.ha === 'home' ? 'Home' : 'Away') : (fields[x.fieldId || view.fieldId] || {}).name || '');
  // The team's games off the league's fields, in the same shape as the rest.
  const awayEvents = () => Object.keys(awayGames).map(id => Object.assign({}, awayGames[id], { id, key: id, time: awayGames[id].t, kind: 'game', fieldId: AWAY,
    title: `${awayGames[id].ha === 'home' ? 'vs' : '@'} ${awayGames[id].opp}`, tag: `${awayGames[id].ha === 'home' ? 'vs' : '@'} ${awayGames[id].opp}`, off: T.offWord(awayGames[id].st) }));
  const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
  const offWhy = (s, date) => (date >= s.settings.seasonStart && date <= s.settings.seasonEnd ? T.closedWhy(s.settings, date) : '');
  // This team's times on every field it's on, oldest first.
  function teamEvents(m) {
    const on = (id, s) => T.flatSlots(s.slots).filter(x => T.involves(x, m)).map(x => Object.assign({}, x, {
      fieldId: id, end: x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : '',
      title: x.kind !== 'game' ? 'Practice' : x.oppTeam === m ? `@ ${T.teamName(s, x.team)}` : `vs ${T.oppName(s, x) || 'TBD'}`,
      tag: x.kind === 'game' ? `${x.oppTeam === m ? '@' : 'vs'} ${x.oppTeam === m ? T.shortName(s, x.team) : x.oppTeam ? T.shortName(s, x.oppTeam) : (x.opp || 'TBD')}` : 'Practice',
      off: slotOff(s, x) }));
    return otherFields.reduce((a, f) => a.concat(on(f.id, f.st)), on(view.fieldId, st)).concat(m === gamesTeam() ? awayEvents() : []).sort(byTime);
  }
  const tevAct = x => `data-tev="${esc(x.fieldId)}|${esc(x.key)}"`;
  const tmToggle = () => `<div class="ssWkSeg ssTmSeg" role="group" aria-label="Show">${[['month', 'Month'], ['week', 'Week'], ['list', 'List']].map(([k, l]) => `<button data-tmmode="${k}" class="${tmModeNow() === k ? 'ssWkSegOn' : ''}" aria-pressed="${tmModeNow() === k}">${l}</button>`).join('')}</div>`;
  // One of the times as a row: the day, what it is and when. Everything else is in its sheet.
  const offShort = why => (!why || why === 'Postponed' || why === 'Cancelled' ? why || '' : 'Field closed');
  // o.months: name another month before the time, for a list with no month names over it.
  const fieldPic = (id, shape) => (oneApp() && window.FieldParks ? window.FieldParks.html(id, shape) : '');
  const eventRow = (x, team, o) => ES.row({ pic: fieldPic(x.fieldId || view.fieldId, 'row'), date: x.date, today: today(), title: evTitle(x, team), time: x.end ? rangeTo(x.time, x.end) : T.fmtTime(x.time), game: x.kind === 'game', off: offShort(x.off), past: x.date < today(), months: !!(o && o.months), attrs: evAct(x) });
  // Rows under each month's name. right: what goes beside the first one.
  function monthRows(evs, team, right) {
    let html = '', month = '', rows = [];
    const yr = today().slice(0, 4), flush = () => { if (rows.length) html += ES.list(rows); rows = []; };
    evs.forEach(x => {
      if (ymOf(x.date) !== month) { flush(); html += ES.label(MONTHS_LONG[parse(x.date).getMonth()] + (x.date.slice(0, 4) !== yr ? ` ${x.date.slice(0, 4)}` : ''), month ? '' : right); month = ymOf(x.date); }
      rows.push(eventRow(x, team));
    });
    flush();
    return html;
  }
  function teamMonthHtml(m) {
    const t = today(), evs = teamEvents(m);
    if (!view.month) view.month = ymOf(view.monday <= t && t <= T.addDays(view.monday, 6) ? t : view.monday);
    const first = parse(`${view.month}-01`), lead = (first.getDay() + 6) % 7;
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), by = {};
    evs.forEach(x => { if (ymOf(x.date) === view.month) (by[x.date] = by[x.date] || []).push(x); });
    // Opens on today, or on the month's next date with something on it.
    if (!view.tmDay || ymOf(view.tmDay) !== view.month) { const ds = Object.keys(by).sort(); view.tmDay = ymOf(t) === view.month ? t : (ds.find(d => d >= t) || ds[0] || ''); }
    // A first or last week with nothing on it takes less room.
    const weeks = Math.ceil((lead + n) / 7), slimWeek = w => (w === 0 || w === weeks - 1) && !Object.keys(by).some(d => Math.floor((lead + Number(d.slice(8)) - 1) / 7) === w);
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span class="ssMoCell ssMoOut"></span>';
    for (let i = 1; i <= n; i++) {
      const d = `${view.month}-${String(i).padStart(2, '0')}`, list = by[d] || [];
      cells += `<button data-tmday="${d}" aria-pressed="${d === view.tmDay}" class="ssMoCell ssTmCell ${slimWeek(Math.floor((lead + i - 1) / 7)) ? 'ssMoSlim' : ''} ${d === t ? 'ssMoToday' : ''} ${d < t ? 'ssMoPast' : ''} ${d === view.tmDay ? 'ssTmSel' : ''}" aria-label="${esc(`${dayLong(d)}, ${list.length ? list.map(x => `${x.title} at ${T.fmtTime(x.time)}`).join(', ') : 'nothing on'}`)}"><b>${i}</b><span class="ssMoBars">${
        list.slice(0, 2).map(x => `<i class="ssMoBar ${x.kind === 'game' ? 'ssMoG' : 'ssMoP'} ${x.off ? 'ssTmStruck' : ''}"><b>${esc(T.shortTime(x.time).replace(/p$/, ''))}</b></i>`).join('')}${list.length > 2 ? `<i class="ssMoMore">+${list.length - 2} more</i>` : ''}</span></button>`;
    }
    return `<div class="ssWkNav ssTmHead ssTmNav">
        <button class="ssArrow" data-wkmonth="-1" aria-label="Previous month">‹</button>
        <div class="ssWkLabel">${esc(MONTHS_LONG[first.getMonth()])}${view.month !== ymOf(t) ? ' <button class="ssLink" data-wktoday>Today</button>' : ''}</div>
        <button class="ssArrow" data-wkmonth="1" aria-label="Next month">›</button>
        ${tmToggle()}
      </div>
      <div class="ssMo ssTmMo" style="--weeks:${weeks}">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="ssMoDow">${w}</span>`).join('')}${cells}</div>
      <section class="ssTmDay" aria-live="polite">${teamDayHtml(m)}</section>`;
  }
  const addGameBtn = d => `<button type="button" class="evPill" data-addgame="${d || ''}" aria-label="Add an away game">+ Away game</button>`;
  // The picked day's times, then what's left of the month, under the month.
  function teamDayHtml(m) {
    const t = today(), sel = view.tmDay, evs = teamEvents(m), day = sel ? evs.filter(x => x.date === sel) : [], open = sel ? dayLook(sel, m).open : 0;
    if (!sel) return `<div class="ssDayHead"><h2>Nothing this month</h2>${addGameBtn()}</div>`;
    const rest = evs.filter(x => ymOf(x.date) === ymOf(sel) && x.date > sel && x.date >= t);
    return `<div class="ssDayHead"><h2>${esc(dayLong(sel))}</h2>${addGameBtn(sel >= t ? sel : '')}</div>
        ${ES.list(day.map(x => eventRow(x, m)).concat(open ? ES.link({ label: 'Book a time', value: `${open} open`, attrs: `data-wkday="${sel}"` }) : [])) || `<p class="ssMuted">Nothing on for ${esc(tname(m))}.</p>`}
        ${rest.length ? ES.label(`Rest of ${MONTHS_LONG[parse(sel).getMonth()]}`) + ES.list(rest.map(x => eventRow(x, m))) : ''}`;
  }
  // The same one-screen week as the Field side, with only this team on it.
  function teamWeekHtml(m) {
    const t = today(), days = T.weekDates(view.monday), end = days[6], a = parse(view.monday), b = parse(end), evs = teamEvents(m);
    const rows = days.map(d => {
      const x = parse(d), list = evs.filter(e => e.date === d);
      return `<div class="ssWkRow ${d === t ? 'ssWkToday' : ''} ${d < t ? 'ssWkPast' : ''} ${list.length ? '' : 'ssWkDim'}">
        <button class="ssWkDay" data-tmgo="${d}" aria-label="${esc(dayLong(d))}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b></button>
        <div class="ssWkItems">${list.map(e => `<button class="ssWkChip ssTmChip ${e.kind === 'game' ? 'ssWkGame' : 'ssWkMine'} ${e.off ? 'ssTmStruck' : ''}" ${tevAct(e)}><b>${esc(T.fmtTime(e.time))}</b> ${esc(e.title)}</button>`).join('')}</div></div>`;
    }).join('');
    return `<div class="ssWkNav ssTmHead">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWkLabel">${esc(MONTHS[a.getMonth()])} ${a.getDate()} – ${b.getMonth() !== a.getMonth() ? `${esc(MONTHS[b.getMonth()])} ` : ''}${b.getDate()}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>Today</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
        ${tmToggle()}
      </div>
      <div class="ssWk">${rows}</div>`;
  }
  // Every date this season, under each month; the past ones behind a pill.
  const pastPill = n => (n || view.evPast ? `<button type="button" class="evPill" data-evpast="${view.evPast ? 0 : 1}" aria-expanded="${!!view.evPast}">${view.evPast ? 'Hide past' : `${n} past`}</button>` : '');
  const teamPast = m => teamEvents(m).filter(x => x.date < today()).reverse();
  const teamListHtml = m => `<div class="ssWkNav ssTmHead ssTmNav">${tmToggle()}<span class="evLabelBtns">${pastPill(teamPast(m).length)}${view.evPast ? '' : addGameBtn()}</span></div>
      ${teamListBody(m)}`;
  function teamListBody(m) {
    const t = today(), up = teamEvents(m).filter(x => x.date >= t), old = teamPast(m);
    return `${deskOn ? `<div class="ssRowEnd">${pastPill(old.length)}</div>` : ''}${monthRows(view.evPast ? old : up, m) || `<p class="ssEmpty">${view.evPast ? 'Nothing yet.' : 'Nothing booked yet.<br><button class="ssBtn" data-schside="field">Book a practice time</button>'}</p>`}
      ${up.length && !view.evPast ? ES.list([ES.link({ label: 'Add these to my phone’s calendar', attrs: 'data-ics' })], 'evGap') : ''}`;
  }
  /* ---------- Team: the roster and the team's own things (Nathan, Dec 23) ----------
     Opens from Home and More. A coach sees only their own team's players
     (teams/{team}/roster, behind sign-in). Read-only here. */
  function teamPageHtml(m) {
    const team = st.teams[m] || {}, where = [...new Set([view.fieldId].concat(otherFields.map(f => f.id)))].map(id => (fields[id] || {}).name).filter(Boolean);
    const list = czRoster.slice().sort((a, b) => (Number(a.number) || 999) - (Number(b.number) || 999) || String(a.name).localeCompare(String(b.name)));
    const next = teamEvents(m).find(x => x.date >= today());
    return `<button class="ssBack" data-tab="home">‹ Home</button>
      <p class="ssMuted ssTeamWhere">${esc([team.nick ? tname(m) : '', team.division, where.join(', ')].filter(Boolean).join(' · '))}</p>
      ${next ? ES.label('Next up', '<button class="ssLink" data-tab="week" data-side="team" data-tmset="list">Whole season</button>') + ES.list([eventRow(next, m, { months: true })]) : ''}
      ${ES.label('Roster', list.length ? `<span class="evRight">${list.length} player${list.length === 1 ? '' : 's'}</span>` : '')}
      <section class="ssCard ssTeamRoster">${list.map(r => `<div class="ssRosterRow"><i class="ssFace">${esc(r.number || String(r.name).trim()[0] || '?')}</i><b>${esc(r.name)}</b><span class="ssMuted">${esc(r.position || '')}</span></div>`).join('')
        || '<p class="ssMuted">No players listed yet. The league board can load your roster.</p>'}</section>
      ${ES.list([familiesOn() ? ES.link({ label: 'Invite players and families', attrs: 'data-roster' }) : '', ES.link({ label: team.nick ? 'Change the team name' : 'Name your team', attrs: 'data-gomore="name"' })], 'evGap')}`;
  }
  function slimWeekHtml(m) {
    if (wkModeNow() === 'month') return slimMonthHtml(m);
    const s = st.settings, t = today(), days = T.weekDates(view.monday), end = T.addDays(view.monday, 6);
    const rows = days.map(d => {
      const x = parse(d), p = dayParts(d), past = d < t, inSeason = d >= s.seasonStart && d <= s.seasonEnd;
      const list = T.flatSlots({ [d]: st.slots[d] || {} }).filter(e => !m || T.involves(e, m)).sort((a, b) => a.time.localeCompare(b.time));
      const open = inSeason && !past && !p.closed ? p.blocks.filter(b => (b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)).length : 0;
      // Other teams' practices up for swap that day: a coach can open the day and ask.
      const swaps = m && !past ? T.flatSlots({ [d]: st.slots[d] || {} }).filter(e => e.swap && e.kind === 'practice' && e.team !== m && !e.locked).length : 0;
      const chips = list.map(e => {
        const game = e.kind === 'game', opp = e.oppTeam ? short(e.oppTeam) : (e.opp || 'TBD');
        const text = game ? (m ? `Game ${e.team === m ? 'vs' : '@'} ${e.team === m ? opp : short(e.team)}` : `${short(e.team)} v ${opp}`) : (m ? (e.swap ? 'Practice · swap?' : 'Practice') : short(e.team));
        const act = m ? `data-ev="${esc(e.key)}"` : (game ? `data-ev="${esc(e.key)}"` : (past ? `data-ev="${esc(e.key)}"` : `data-mine="${esc(e.key)}"`));
        return `<button class="ssWkChip ${game ? 'ssWkGame' : (m ? 'ssWkMine' : 'ssWkPrac')} ${e.st ? 'ssTmStruck' : ''}" ${act}><b>${esc(T.shortTime(e.time))}</b> ${esc(text)}</button>`;
      }).join('');
      const held = T.holdsFor(s, d).map(h => `<span class="ssWkNote ssWkHeld">${esc(h.why || 'Someone else')} ${esc(T.shortTime(h.start))} to ${esc(T.shortTime(h.end))}</span>`).join('');
      const tail = p.closed && inSeason ? `<span class="ssWkNote">${esc(T.closedNoteFor(s, d) || p.closed)}</span>`
        : !inSeason ? (list.length ? '' : '<span class="ssWkNote">No field time</span>')
        : (open ? `<button class="ssWkOpen" data-wkday="${d}">Open + ${open}</button>` : '') + (swaps ? `<button class="ssWkOpen ssWkSwap" data-wkday="${d}" aria-label="${swaps} up for swap">Swap ${swaps}</button>` : '')
          || (!list.length && !past && p.blocks.length ? `<span class="ssWkNote">${p.blocks.some(b => (b.kinds || []).includes('game') && !T.slotAt(st.slots, `${d}/${b.start}`)) ? 'Kept for games' : 'Full'}</span>` : '');
      const tap = inSeason && (p.blocks.length || list.length);
      return `<div class="ssWkRow ${d === t ? 'ssWkToday' : ''} ${past ? 'ssWkPast' : ''} ${!list.length && (!inSeason || !p.blocks.length || p.closed) ? 'ssWkDim' : ''}">
        <${tap ? `button data-wkday="${d}"` : 'div'} class="ssWkDay" aria-label="${esc(dayLong(d))}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b></${tap ? 'button' : 'div'}>
        <div class="ssWkItems">${chips}${held}${tail}</div></div>`;
    }).join('');
    return `<div class="ssWkNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWkLabel">${esc(MONTHS[parse(view.monday).getMonth()])} ${parse(view.monday).getDate()} – ${parse(end).getMonth() !== parse(view.monday).getMonth() ? esc(MONTHS[parse(end).getMonth()]) + ' ' : ''}${parse(end).getDate()}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>Today</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
        ${wkToggle('week')}
      </div>
      <div class="ssWk">${rows}</div>`;
  }
  // The day's sheet: every time on the field that day, with its button.
  function dayBodyHtml(d) {
    const m = me(), p = dayParts(d), cap = Number(st.settings.practicesPerWeek) || 0;
    const n = m ? T.weekUse(st, m, T.mondayOf(d)) : 0, rows = dayRows(d, m, today()).join('');
    return `<p class="ssMuted">${esc(fields[view.fieldId] ? fields[view.fieldId].name : '')}${m && cap ? ` · ${esc(tname(m))}: ${n} of ${cap} ${timesWord(cap)} that week` : ''}</p>
      ${p.closed ? `<p class="ssWkWarn">${esc(closedSay(d))}</p>` : ''}
      <div class="ssWkRows">${T.holdsFor(st.settings, d).map(holdRow).join('')}${rows || '<p class="ssMuted">No field time this day.</p>'}</div>`;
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
        ${T.closedNoteFor(s, view.day) ? `<p class="ssMuted">${esc(T.closedNoteFor(s, view.day))}.</p>` : ''}${T.holdsFor(s, view.day).map(holdRow).join('')}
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
      if (!out && !why) T.leftBlocks(st, d).forEach(b => { const k = `${d}/${b.start}`; if ((b.kinds || []).includes('practice') && !T.slotAt(st.slots, k) && (!m || T.canBook(st, m, k, 'practice', t).ok)) open++; });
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
      days.forEach(d => { if (d < t || d < s.seasonStart || d > s.seasonEnd || T.closedWhy(s, d)) return; T.leftBlocks(st, d).forEach(b => { if ((b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)) open++; }); });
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
      const what = slot.kind === 'game' ? (isMine ? T.gameLabel(st, slot, mt) : `Game: ${tname(slot.team)} vs ${T.oppName(st, slot) || 'TBD'}${slot.st ? ` (${T.offWord(slot.st).toLowerCase()})` : ''}`) : 'Practice';
      const who2 = slot.kind === 'game' ? '' : tname(slot.team);
      const up = slot.swap && slot.kind === 'practice' && !past;
      if (m && !isMine) return `<div class="ssRow ssRowTaken ${up ? 'ssRowSwap' : ''}"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${slot.kind === 'game' ? 'Game' : 'Booked'}</b>${up ? ' <span class="ssSwapTag">Up for swap</span>' : ''}</div>${!past && slot.kind === 'practice' && !slot.locked ? `<button class="ssBtn ${up ? '' : 'ssBtnGhost'}" data-ask="${esc(key)}">${up ? 'Ask to swap' : 'Request a change'}</button>` : ''}</div>`;
      let btn = '';
      if (isMine) btn = `<button class="ssBtn ssBtnGhost" data-ev="${esc(key)}">Open</button>`;
      else if (!past && m && !isMine && slot.kind === 'practice' && !slot.locked) btn = `<button class="ssBtn ssBtnGhost" data-ask="${esc(key)}">Ask</button>`;
      else if (!past && who.isBoard && !m) btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      return `<div class="ssRow ${isMine ? 'ssRowMine' : 'ssRowTaken'}" style="--team:${esc(color)}"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${esc(isMine && slot.kind === 'practice' ? `${m ? 'Your' : tname(mt)} practice` : (who2 || what))}</b>${who2 && !(isMine && slot.kind === 'practice') ? ` <span class="ssMuted">${esc(what)}</span>` : ''}${slot.note && isMine ? ` <span class="ssMuted">· ${esc(slot.note)}</span>` : ''}${slot.locked ? ' <span class="ssMuted">· league</span>' : ''}${up ? ' <span class="ssSwapTag">Up for swap</span>' : ''}</div>${btn}</div>`;
    }
    const when = b.end !== b.start ? range(b.start, b.end) : T.fmtTime(b.start);
    if (closed) return `<div class="ssRow ssRowClosed"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Field closed</div></div>`;
    if (past) return `<div class="ssRow ssRowPast"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">Open</div></div>`;
    const practiceOK = (b.kinds || []).includes('practice');
    if (!practiceOK) {
      const mayAdd = (b.kinds || []).includes('game') && (m ? T.canBook(st, m, key, 'game', today()).ok : who.isBoard);
      return `<div class="ssRow ssRowGameOnly"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">${T.takesToo(st.settings, d, b).length ? 'Or a game' : 'Kept for games'}</div>${mayAdd ? `<button class="ssBtn ssBtnGhost" data-book="${esc(key)}">Add a game</button>` : ''}</div>`;
    }
    if (!m && who.isBoard) return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div><button class="ssBtn" data-book="${esc(key)}">Book</button></div>`;
    if (!m) return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div></div>`;
    const check = T.canBook(st, m, key, 'practice', today());
    // At the practice limit, or a night kept from practices: a game can still go in.
    if (!check.ok && (b.kinds || []).includes('game') && T.canBook(st, m, key, 'game', today()).ok) return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open <span class="ssMuted">· ${esc(shortWhy(check.why))}</span></div><button class="ssBtn ssBtnGhost" data-book="${esc(key)}">Add a game</button></div>`;
    if (!check.ok) return `<div class="ssRow ssRowOpen ssRowNo"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open <span class="ssMuted">· ${esc(shortWhy(check.why))}</span></div></div>`;
    return `<div class="ssRow ssRowOpen"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Open</div><button class="ssBtn" data-book="${esc(key)}">Book</button></div>`;
  }
  function shortWhy(why) {
    if (/(practice|time)s? that week/.test(why)) return 'you’re at your limit this week';
    if (/can’t do|can't do|off/.test(why)) return 'you marked this night off';
    if (/game that night/.test(why)) return 'you have a game that day';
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
      .map(x => Object.assign({}, x, { end: x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : '', off: slotOff(st, x) }));
  }
  function evTitle(x, team) {
    if (x.title) return x.title; // from teamEvents, already named on its own field
    if (x.kind === 'game') return team ? (x.oppTeam === team ? `@ ${tname(x.team)}` : `vs ${T.oppName(st, x) || 'TBD'}`) : `${tname(x.team)} vs ${T.oppName(st, x) || 'TBD'}`;
    return team ? 'Practice' : `${tname(x.team)} practice`;
  }
  // Tapping an event opens its own page (openEvent).
  function evAct(x) { return x.fieldId ? tevAct(x) : `data-ev="${esc(x.key)}"`; }
  function eventsHtml() {
    const mt = myTeam(), t = today(), all = !mt;
    const evs = eventsFor(all ? '' : mt);
    const up = evs.filter(x => x.date >= t), old = evs.filter(x => x.date < t).reverse();
    const list = (view.evPast ? old : up).slice(0, 80);
    return `
      <div class="evLabel">${mt ? `<p class="ssMuted ssSmall ssEvHint">${esc(tname(mt))}’s practices and games. <button class="ssLink ssSmall" data-tab="week">See the field calendar</button></p>` : '<h2>Coming up</h2>'}${pastPill(old.length)}</div>
      ${monthRows(list, all ? '' : mt) || `<p class="ssEmpty">${view.evPast ? 'Nothing yet.' : (me() && !all ? 'Nothing booked yet. Open the Field and tap Open on a time to book it.' : 'Nothing on the calendar yet.')}</p>`}
      ${mt && !all && up.length && !view.evPast ? ES.list([ES.link({ label: 'Add these to my phone’s calendar', attrs: 'data-ics' })], 'evGap') : ''}`;
  }

  /* ---------- Home ----------
     The look Nathan picked, Dec 26: the next event in the header card with
     its two buttons, anything waiting on them, what's coming up as one-line
     rows, then the week's own things. The board without a team sees the
     field's. */
  // This week's practices against the league's weekly limit, on the home page.
  // On a T-ball field games count toward the week too, so it says "times".
  const timesWord = n => `${st.settings.gamesCount ? 'time' : 'practice'}${n === 1 ? '' : 's'}`;
  function weekRow(m) {
    const n = T.weekUse(st, m, T.mondayOf(today())), cap = Number(st.settings.practicesPerWeek) || 0;
    return ES.link({ label: st.settings.gamesCount ? 'Times booked' : 'Practices booked', value: cap ? `${n} of ${cap}` : String(n), attrs: 'data-tab="week" data-side="field"' });
  }
  const noField = mt => !mt && who.isCoach && who.teamId && !(who.isBoard && view.asBoard);
  const homeEvents = m => { const mt = myTeam(), t = today(); return (noField(mt) ? awayEvents().sort(byTime) : m ? teamEvents(m) : eventsFor(mt)).filter(x => x.date >= t); };
  // The first thing still on; one that's off keeps its place in the list.
  const homeNext = m => homeEvents(m).find(x => !x.off) || null;
  function homeHero(m) {
    const mt = myTeam(), x = homeNext(m), slim = slimNow();
    const book = noField(mt) ? '' : m ? '<button type="button" class="evBtn evBtnMain" data-tab="week" data-side="field">Book a time</button>'
      : mt ? '<button type="button" class="evBtn evBtnMain" data-ics>Add to my calendar</button>' : `<button type="button" class="evBtn evBtnMain" data-tab="week">${slim ? 'Field calendar' : 'Field'}</button>`;
    if (!x) return book ? `<div class="evHero"><div class="evHeroBtns">${book}</div></div>` : '';
    return ES.hero({ when: `${ES.dayWord(x.date, today())}, ${x.end ? rangeTo(x.time, x.end) : T.fmtTime(x.time)}`, title: evTitle(x, mt || (noField(mt) ? who.teamId : '')), place: placeOf(x) || (fields[view.fieldId] || {}).name || '', attrs: evAct(x),
      buttons: [book, `<button type="button" class="evBtn" data-dir="${esc(x.fieldId || view.fieldId)}|${esc(x.key)}">Directions</button>`] });
  }
  function homeHtml(m, toAnswer, toOk) {
    const mt = myTeam(), t = today(), f = fields[view.fieldId] || {}, next = homeNext(m), up = homeEvents(m).filter(x => !next || x.key !== next.key || x.fieldId !== next.fieldId);
    // A coach whose team isn't on any field yet (or whose field was switched
    // off): what's missing and their own games, not some other field's
    // schedule under "League board".
    if (noField(mt)) {
      return `<section class="ssCard"><p class="ssLead">Your team isn’t on a field in the app yet.</p>
        <p class="ssMuted">There’s nothing to book until the league board puts it on one. Then its practices and games show here.</p></section>
        ${ES.label(next ? 'Coming up' : 'Your games', addGameBtn())}
        ${up.length ? ES.list(up.map(x => eventRow(x, who.teamId, { months: true }))) : next ? '<p class="ssMuted">No other games yet.</p>' : '<p class="ssMuted">No games yet. A game that isn’t on a league field, home or away, goes in here.</p>'}
        ${elsewhereHtml()}${(r => r ? ES.label('This week') + ES.list([r]) : '')(focusRow())}`;
    }
    const slim = slimNow(), shown = up.slice(0, 5), post = mt && feedOn() ? Object.keys(posts || {}).map(id => posts[id]).filter(p => p && p.ok && (p.text || p.photo)).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0))[0] : null;
    const see = `<button class="ssLink" data-tab="${slim ? 'week' : 'events'}" data-side="team">${slim ? 'See the calendar' : 'See all'}</button>`;
    const asks = [
      toAnswer.length ? ES.link({ label: `${tname(toAnswer[0][1].from)} asked for one of your times`, hot: true, attrs: 'data-chatgo="coaches"' }) : '',
      toOk.length ? ES.link({ label: `${toOk.length} change request${toOk.length === 1 ? '' : 's'} waiting for your OK`, hot: true, attrs: 'data-chatgo="coaches"' }) : ''];
    const things = [
      m ? weekRow(m) : '',
      focusRow(),
      m ? ES.link({ label: 'Team roster', value: czRoster.length ? String(czRoster.length) : 'None listed', attrs: 'data-teampage' }) : mt && roster.length ? ES.link({ label: 'Team roster', value: String(roster.length), attrs: 'data-roster' }) : '',
      m && familiesOn() ? ES.link({ label: 'Invite players and families', attrs: 'data-roster' }) : '',
      mt && feedOn() ? ES.link({ label: m ? 'Post an update' : 'Team updates', attrs: 'data-chatgo="team"' }) : '',
      m && familiesOn() ? ES.link({ label: 'Message coaches', attrs: 'data-chatgo="coaches"' }) : '',
      !mt && who.isBoard ? ES.link({ label: 'GameChanger export', attrs: 'data-gomore="export"' }) : ''];
    return `
      ${ES.list(asks, 'evFirst')}
      ${m ? joinsHtml() : ''}
      ${elsewhereHtml()}
      ${next || up.length ? ES.label('Coming up', see) + (shown.length ? ES.list(shown.map(x => eventRow(x, mt, { months: true }))) : '<p class="ssMuted">Nothing else booked yet.</p>')
        : `<div class="ssEmpty">${m ? 'Nothing booked yet.<br><button class="ssBtn" data-tab="week" data-side="field">Book a practice time</button>' : 'Nothing on the calendar yet.'}</div>`}
      ${homePracticeHtml()}
      ${things.some(Boolean) ? ES.label('This week') + ES.list(things) : ''}
      ${post ? `${ES.label('On the team feed', '<button class="ssLink" data-chatgo="team">See the feed</button>')}
        <button class="ssPost" data-chatgo="team"><span>${esc(post.text || 'Posted a photo')}</span><span class="ssMuted ssSmall">${esc(post.by || 'Coach')} · ${esc(ago(post.ok || post.at))}</span></button>` : ''}`;
  }

  /* ---------- The one coaches app: what its screens are given ---------- */
  let todayGames = []; // every field's games today, for tonight's scoreboard
  async function loadToday() {
    const ids = Object.keys(fields).filter(id => fields[id].live), t = today();
    const got = await Promise.all(ids.map(id => deskState(id) || A.loadField(id).catch(() => null)));
    todayGames = got.flatMap((s, i) => (s ? T.flatSlots({ [t]: s.slots[t] || {} }).filter(x => x.kind === 'game').map(x => ({ id: T.gameId(ids[i], x.key, x), time: x.time, home: T.teamName(s, x.team), away: T.oppName(s, x) || 'TBD', place: fields[ids[i]].name, field: ids[i], off: T.offWord(x.st) })) : [])).sort((a, b) => a.time.localeCompare(b.time));
  }
  function oneData(m, badge, toAnswer, toOk) {
    const mt = myTeam(), t = today(), team = (m && st.teams[m]) || {}, f = fields[view.fieldId] || {};
    const games = m ? teamEvents(m).filter(e => e.kind === 'game').map(e => ({ id: e.fieldId === AWAY ? e.id : T.gameId(e.fieldId, e.key, e), date: e.date, time: e.time, title: e.title, opp: e.title.replace(/^(vs|@) /, ''), home: !/^@ /.test(e.title), off: e.off, place: placeOf(e), field: e.fieldId, dir: `${e.fieldId}|${e.key}` })) : [];
    const evs = (m ? teamEvents(m) : eventsFor('')).filter(e => e.date >= t && !(e.kind === 'game' && e.date === t)).slice(0, 4);
    const days = T.weekDates(T.mondayOf(t)), openN = days.reduce((n, d) => n + dayLook(d, m).open, 0), cap = Number(st.settings.practicesPerWeek) || 0;
    return { team: m || '', name: teamTitle(mt), division: team.division || '', color: team.color || '#2E52E8', sub: m ? [team.division, f.name].filter(Boolean).join(' · ') : 'Every field and team', today: t, games, all: todayGames, roster: czRoster, fieldName: f.name || '',
      time: T.fmtTime, dayWord: d => ES.dayWord(d, t), badge, openN, openWords: openN ? `${openN} open this week` : 'See the field', week: m ? `${T.weekUse(st, m, T.mondayOf(t))}${cap ? `/${cap}` : ''}` : '',
      icon: k => ES.icon(k, 'oaI'), sheet, pic: fieldPic, joins: famSongs() && m ? joins : [], teamCode, newCode, reload: () => reload(),
      // change: the newest list in, the new one out. Read again first, so another coach's change stays.
      saveRoster: async change => { const p = window.teamPath ? window.teamPath(m, 'roster') : `teams/${m}/roster`, now = await window.dbGet(p), next = await change((Array.isArray(now) ? now : Object.values(now || {})).filter(r => r && r.name)); await window.dbPut(p, next); czRoster = next; },
      asks: (toAnswer.length ? `<section class="oaAlert"><h2>Needs your answer</h2><p><b>${esc(tname(toAnswer[0][1].from))}</b> ${toAnswer[0][1].give ? 'asks to swap times' : 'asks for your time'}</p><div class="oaSwap">${toAnswer[0][1].give ? `<span><small>You get</small>${esc(T.fmtKey(toAnswer[0][1].give, st.settings))}</span>` : ''}<span><small>You give</small>${esc(T.fmtKey(toAnswer[0][1].want, st.settings))}</span></div><button type="button" class="ssBtn" data-chatgo="coaches">Answer it</button></section>` : '')
        + (toOk.length ? ES.list([ES.link({ label: `${toOk.length} change request${toOk.length === 1 ? '' : 's'} waiting for your OK`, hot: true, attrs: 'data-chatgo="coaches"' })]) : '') + elsewhereHtml(),
      coming: evs.length ? ES.label(m ? 'Coming up' : `Coming up at ${f.name || 'the field'}`, '<button class="ssLink" data-tab="week" data-side="team">See the calendar</button>') + ES.list(evs.map(e => eventRow(e, mt, { months: true }))) : '',
      directions: k => { const [fid, key] = k.split('|'), e = teamEvents(m).find(z => z.fieldId === fid && z.key === key); if (e) goDirections(e); },
      go: (tab, side) => { if (side) window.OneApp.side(side); view.tab = tab; view.morePage = ''; draw(); window.scrollTo(0, 0); } };
  }
  function oneWire(x) {
    const again = () => { const y = window.scrollY || 0; if (who && st) draw(); window.scrollTo(0, y); };
    if (view.tab === 'game') window.GameDay.mount(app.querySelector('#gdHost'), x); else window.GameDay.use(x, view.tab === 'team' ? again : () => {});
    window.OneApp.wire(app, x, again);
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
    const ids = Object.keys(fields).sort((a, b) => !!fields[b].live - !!fields[a].live || (fields[a].order || 99) - (fields[b].order || 99));
    const states = await Promise.all(ids.map(id => A.loadField(id)));
    const seasons = ids.map((id, i) => ({ fieldId: id, field: fields[id], state: states[i] })).filter(x => x.field.live || T.flatSlots(x.state.slots).length), rows = T.seasonRows(seasons, await A.loadAllAway(seasons));
    exportData = { rows, teams: T.exportTeams(seasons, rows), fieldNames: seasons.filter(x => x.field.live).map(x => x.field.name) };
  }
  // Read again at the tap: a game can move while this page sits open.
  const exportFile = (attr, file, text) => app.querySelectorAll(`[${attr}]`).forEach(b => b.addEventListener('click', () => busy(b, async () => {
    const id = b.getAttribute(attr);
    try { await loadExport(); } catch (e) { window.showToast('The schedule didn’t load. Try again.'); return; }
    const r = exportData.rows, t = exportData.teams.find(x => x.id === id);
    saveCsv(`${file}-${id ? (t && t.name) || id : 'all-teams'}.csv`, text(id ? T.forTeam(r, id) : r));
    draw();
  })));
  function exportHtml() {
    if (!exportData) return '<section class="ssCard"><h2>GameChanger export</h2><p class="ssMuted">Getting every field’s schedule…</p></section>';
    const r = exportData.rows, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const row = (attr, has) => `<div class="ssExpBtns"><button class="ssBtn" ${attr}="" ${has('') ? '' : 'disabled'}>All teams</button>${exportData.teams.map(t => `<button class="ssBtn ssBtnGhost" ${attr}="${esc(t.id)}" ${has(t.id) ? '' : 'disabled'}>${esc(t.name)}</button>`).join('')}</div>`;
    const part = (id, k) => (id ? T.forTeam(r, id) : r)[k];
    return `<section class="ssCard ssExport"><h2>GameChanger export</h2>
      <p class="ssMuted">When the coaches’ schedule is final, download it here and bring it into GameChanger. It has every swap and change as it stands now: ${pl(r.games.length, 'game')} and ${pl(r.practices.length, 'practice')} on ${esc(exportData.fieldNames.join(', ') || 'no fields')}.</p>
      ${r.off.length ? `<p class="ssMuted ssSmall">${esc(T.offText(r.off))}</p>` : ''}
      <h3 class="ssExpH">1. Games</h3>
      <p class="ssMuted ssSmall">On web.gc.com, open the Organization’s schedule, then Add Games and Import Teams’ Schedule from Spreadsheet. Org admins only, and every team has to be in the Organization first. Use the All teams file once, so no game goes in twice.</p>
      ${row('data-gcgames', id => part(id, 'games').length > 0)}
      <h3 class="ssExpH">2. Games against other towns</h3>
      <p class="ssMuted ssSmall">GameChanger’s import needs both teams to be ours, so ${pl(T.otherGames(r).length, 'game')} against other towns, here and away, ${T.otherGames(r).length === 1 ? 'isn’t' : 'aren’t'} in the first file. Each team adds its own from this list.</p>
      ${row('data-gcother', id => T.otherGames(id ? T.forTeam(r, id) : r).length > 0)}
      <h3 class="ssExpH">3. Practices</h3>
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

  /* ---------- More: the team's settings ---------- */
  // Nathan, Dec 9: not every setting open and stacked; a tile for each
  // ("bento cards"), and a tap opens that one on its own page.
  const MORE_ICONS = {
    use: '<path d="M4 4v16h16M8.5 16v-4M13 16V8M17.5 16v-6"/>',
    team: ICONS.mine,
    name: '<path d="M4 20h4l10-10-4-4L4 16v4zM14 6l4 4"/>',
    code: '<path d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h2v-2h2l1.1-1.1A4 4 0 0 1 15 7z"/><circle cx="16" cy="10" r="1"/>',
    alerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/>',
    access: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    balerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0"/><path d="M19 4l2-2M5 4L3 2"/>',
    cal: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 12v5M9.5 14.5h5"/>',
    off: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
    ways: '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
    feed: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="M20 15l-5-5L5 20"/>',
    you: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    export: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    tour: '<circle cx="12" cy="12" r="8"/><path d="M10 9.5a2.2 2.2 0 1 1 3 2c-.7.3-1 .8-1 1.5M12 16.5v.5"/>',
    look: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
    coaching: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    focus: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  };
  function moreHtml(m) {
    const mt = myTeam(), coach = !!m, off = coach ? ((st.unavail || {})[m] || {}) : {};
    const offDays = Object.keys(off.days || {}).filter(k => off.days[k]).map(Number);
    const team = coach ? (st.teams[m] || {}) : {};
    const onOff = box => { const x = window.ScheduleAlerts.state(box); return x === 'on' ? 'On' : x === 'off' ? 'Off' : ''; };
    const pages = [
      who.isBoard && { id: 'use', title: 'Field use by week', html: () => usageHtml() || '<p class="ssMuted">No teams on this field yet.</p>' },
      who.isBoard && { id: 'export', title: 'GameChanger export', html: exportHtml },
      coach && !oneApp() && { id: 'team', go: 'team', title: 'Team roster', val: czRoster.length ? String(czRoster.length) : '' },
      coach && { id: 'name', title: 'Team name', val: team.nick || 'Add', html: () => teamNameHtml(m) },
      coach && familiesOn() && { id: 'code', title: 'Team code', val: teamCode || 'None yet', html: () => `<section class="ssCard">
        <h2>Team code</h2>
        ${teamCode ? `<div class="ssBigCode">${esc(teamCode)}</div>
          <p class="ssMuted">Players and families type this on this page, sign in with their email and say who they are. You let them in on the Team page.</p>
          <div class="ssBtnRow"><button class="ssBtn" data-copyinvite>Copy an invite</button><button class="ssBtn ssBtnGhost" data-newcode>Make a new code</button></div>`
        : `<p class="ssMuted">Make a code to hand out to your players and families. They use it to join and see the schedule.</p><button class="ssBtn ssWide" data-newcode>Make a team code</button>`}
      </section>` },
      who.isBoard && window.ScheduleAlerts && { id: 'balerts', title: 'Board phone alerts', val: onOff(A.LEAGUE_INBOX), html: () => alertsHtml(A.LEAGUE_INBOX, true, true) },
      mt && window.ScheduleAlerts && { id: 'alerts', title: 'Phone alerts', val: onOff(mt), html: () => alertsHtml(mt, coach) },
      mt && { id: 'cal', title: 'Phone calendar', html: () => `<section class="ssCard"><h2>Phone calendar</h2><p class="ssMuted">Put ${esc(tname(mt))}’s practices and games on your phone’s calendar.</p><button class="ssBtn ssBtnGhost ssWide" data-ics>Add to my phone’s calendar</button></section>` },
      coach && { id: 'off', title: 'Nights off', val: offDays.length ? offDays.sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map(d => DAY_SHORT[d]).join(', ') : 'None', html: () => `<section class="ssCard">
        <h2>Nights you can’t coach</h2>
        <p class="ssMuted">Tap the nights that never work. Other coaches see those nights are more likely open.</p>
        <div class="ssDays">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="ssDayBtn ${offDays.includes(d) ? 'ssDayOff' : ''}" data-offday="${d}" aria-pressed="${offDays.includes(d)}">${DAY_SHORT[d]}</button>`).join('')}</div>
        <button class="ssBtn ssWide" data-saveoff>Save</button>
      </section>` },
      coach && CFG().sheetUrl && { id: 'ways', title: 'Other ways in', html: () => `<section class="ssCard ssOther"><h2>Other ways to send in times</h2>${otherWaysHtml(CFG())}</section>` },
      // Nathan, Dec 17: settings are just on and off switches; who has
      // access, people's emails and permissions live on their own page,
      // for the access admins only (enforced in database.rules.json too).
      who.isAdmin && { id: 'access', title: 'Access', html: () => `<section class="ssCard"><h2>Access</h2><p class="ssMuted">Who can sign in, coaches, board members and admins are on their own page, for the league’s access admins only.</p><a class="ssBtn ssWide" href="access.html">Open the access page</a></section>` },
      (coach || who.isBoard) && !oneApp() && { id: 'coaching', title: 'Coaching', val: czOnList().length === CZ_SECTIONS.length ? '' : `${czOnList().length} of ${CZ_SECTIONS.length}`, html: coachingSwitchesHtml },
      canPostFocus() && !oneApp() && { id: 'focus', title: 'Coaching focus', html: focusAdminHtml },
      { id: 'tour', title: 'How it works', html: () => `<section class="ssCard"><h2>How it works</h2><p class="ssMuted">A quick walk-through of the Schedule, Requests and More.</p><button class="ssBtn ssWide" data-tour-start>Show me</button></section>` },
      { id: 'look', title: 'Light or dark', val: { light: 'Light', dark: 'Dark', auto: 'Match my phone' }[themePick()], html: () => `<section class="ssCard"><h2>Light or dark</h2><p class="ssMuted">Pick how this page looks on this phone.</p>
        <div class="ssLookBtns">${[['light', 'Light', SUN], ['dark', 'Dark', MOON], ['auto', 'Match my phone', MORE_ICONS.look ? `<svg class="evIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">${MORE_ICONS.look}</svg>` : '']].map(([v, l, ic]) => `<button class="ssLookBtn ${themePick() === v ? 'ssLookOn' : ''}" data-theme-set="${v}" aria-pressed="${themePick() === v}">${ic}<span>${l}</span></button>`).join('')}</div></section>` },
      who.isBoard && familiesOn() && { id: 'feed', title: 'Team feed', val: feedOn() ? 'On' : 'Off', html: () => `<section class="ssCard"><h2>Team feed</h2>
        <p class="ssMuted">Posts with photos, likes and comments for each team. Coaches OK what families post. While it’s off, this is just the scheduling app.</p>
        <div class="ssSwitchRow"><span>Team feed for every team</span><button class="ssSwitch ${feedOn() ? 'ssSwitchOn' : ''}" role="switch" aria-checked="${feedOn()}" aria-label="Team feed" data-feedswitch></button></div>
        <p class="ssMuted ssSmall">${feedOn() ? 'On. Every team sees its feed in Chat.' : 'Off. Nobody sees a feed, and nothing already posted is deleted.'}</p></section>` },
      { id: 'you', title: 'Signed in', val: who.name || (coach ? 'Coach' : 'Team member'), html: () => `<section class="ssCard"><h2>Signed in</h2><p class="ssMuted">${esc(who.name || (coach ? 'Coach' : 'Team member'))}${mt ? ` · ${esc(tname(mt))}` : (who.isBoard ? ' · League board' : '')}</p>${who.email ? `<p class="ssMuted ssSmall">${esc(who.email)}</p>` : ''}${who.kind === 'account' && window.googleAuth && window.googleAuth.setName ? `<button class="ssBtn ssBtnGhost ssWide" data-myname>${who.named ? 'Change my name' : 'Add my name'}</button>` : ''}<button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button></section>` },
    ].filter(Boolean);
    const page = pages.find(x => x.id === view.morePage);
    if (page) return `<button class="ssBack" data-morepage="">‹ More</button>${page.html()}`;
    const group = (name, ids) => { const l = ids.map(id => pages.find(x => x.id === id)).filter(Boolean); return l.length ? ES.label(name) + ES.list(l.map(x => ES.link({ label: x.title, value: x.val, hot: x.hot, attrs: x.go ? 'data-teampage' : `data-morepage="${x.id}"` }))) : ''; };
    return `${mt ? group('Team', ['team', 'name', 'code', 'off', 'coaching']) : ''}
      ${group('League board', [mt ? '' : 'coaching', 'use', 'export', 'focus', 'balerts', 'feed', 'access'])}
      ${group('This phone', ['alerts', 'cal', 'look', 'tour', 'ways', 'you'])}`;
  }

  // More > Coaching: on and off switches only (Nathan, Dec 17).
  function coachingSwitchesHtml() {
    const p = czPrefs();
    const row = (k, label, sub) => `<div class="ssSwitchRow"><span>${esc(label)}<span class="ssMuted ssSmall" style="display:block">${esc(sub)}</span></span><button class="ssSwitch ${p[k] !== false ? 'ssSwitchOn' : ''}" role="switch" aria-checked="${p[k] !== false}" aria-label="${esc(label)}" data-czsw="${k}"></button></div>`;
    return `<section class="ssCard"><h2>Coaching</h2>
      <p class="ssMuted">Pick what shows in your Coaching tab. Switch everything off and the tab goes away.</p>
      ${CZ_SECTIONS.map(([k, l, sub]) => row(k, l, sub)).join('')}
      ${row('focus', 'Coaching focus on Home', 'The league\u2019s focus for the week, on your Home page')}
      <p class="ssMuted ssSmall">Saved on this phone.</p></section>`;
  }
  const focusList = () => Object.entries(focus || {}).filter(([, f]) => f && f.skill).map(([id, f]) => Object.assign({ id }, f)).sort((a, b) => (b.at || 0) - (a.at || 0));
  // The newest focus for this coach's team (or any, for the board).
  function myFocus() {
    const mt = myTeam(), l = focusList();
    return l.find(f => !mt || !f.to || !f.to.length || f.to.includes(mt)) || null;
  }
  // sp: the reader's sport. Left out, the words serve both sports (the board's own pages).
  const skillLabel = (id, sp) => { const s = window.LYBSCoaching ? window.LYBSCoaching.skills(sp).find(x => x.id === id) : null; return s ? s.label : id; };
  // A focus with no headline of its own takes the skill's name in each reader's sport. Older posts saved
  // that name as their headline, so a headline that only repeats it counts as none.
  const focusTitle = (f, sp) => { const own = (f.title || '').trim(); return own && !(window.LYBSCoaching && window.LYBSCoaching.skillNames(f.skill).includes(own)) ? own : skillLabel(f.skill, sp); };
  const teamSport = t => /softball/i.test(`${t.division || ''} ${t.name || ''} ${t.program || ''} ${((fields[(t.fields || [])[0]] || {}).sport) || ''}`) ? 'softball' : 'baseball';
  const focusShows = () => (czPrefs().focus === false || !czReady || who.isFamily ? null : myFocus());
  function focusRow() { const f = focusShows(); return f ? ES.link({ label: 'Focus', value: focusTitle(f, coachSport()).replace(/^this week:\s*(.)/i, (a, c) => c.toUpperCase()), attrs: 'data-focusopen' }) : ''; }
  // The league's focus for the week: opening it is what tells the board it was read.
  function openFocus() {
    const f = focusShows(); if (!f) return;
    const drills = window.LYBSCoaching.drillsForSkill(f.skill, coachLevel() || 'rookies', coachSport()).slice(0, 3);
    markFocusRead(f);
    sheet(ES.html({ kind: 'This week’s focus', title: focusTitle(f, coachSport()),
      lines: [f.text ? { icon: 'note', main: f.text, sub: `${f.by || 'League'} · ${ago(f.at)}` } : { icon: 'note', main: f.by || 'League', sub: ago(f.at) }],
      extra: drills.length && coachOn() ? `<h3 class="evAsk">Drills for it</h3>${ES.list(drills.map(d => ES.link({ label: d.title, attrs: `data-focusdrill="${esc(d.id)}"` })))}` : '',
      buttons: coachOn() ? ['<button type="button" class="evBtn evBtnMain" data-focustab>Open Coaching</button>'] : [] }),
    (el, close) => {
      el.querySelectorAll('[data-focusdrill]').forEach(b => b.addEventListener('click', () => { close(); view.tab = 'coach'; draw(); window.scrollTo(0, 0); mountCoaching({ section: 'drills', openDrill: b.dataset.focusdrill }); }));
      const tab = el.querySelector('[data-focustab]'); if (tab) tab.addEventListener('click', () => { close(); view.tab = 'coach'; draw(); window.scrollTo(0, 0); });
    }, null, true);
  }
  function markFocusRead(f) {
    if (!who || !who.uid || !f) return;
    const k = 'lybsFocusRead:' + f.id;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) {}
    const mt = myTeam();
    window.dbPut(`${FOCUS_READS}/${f.id}/${String(who.uid).replace(/[.#$\[\]\/]/g, '_')}`, { name: who.name || 'Coach', team: mt ? tname(mt) : (who.isBoard ? 'League board' : ''), teamId: mt || '', at: Date.now() }).catch(() => { try { localStorage.removeItem(k); } catch (e) {} });
  }
  function focusAdminHtml() {
    if (!boardDir) {
      if (!boardDirBusy) { boardDirBusy = true; loadBoardDir().then(() => { boardDirBusy = false; draw(); }, () => { boardDirBusy = false; boardDir = { fieldIds: [], teams: [] }; draw(); }); }
      return '<section class="ssCard"><h2>Coaching focus</h2><p class="ssMuted">Getting every field\u2019s teams…</p></section>';
    }
    // One read for each focus: the rules open coachingFocusReads one focus at a time, not as a whole.
    if (focusReads === null) {
      const fids = focusList().slice(0, 8).map(f => f.id), into = focusReads = {};
      Promise.all(fids.map(id => window.dbGet(`${FOCUS_READS}/${id}`, undefined, { quiet: true }).catch(() => null))).then(got => { fids.forEach((id, i) => { into[id] = got[i] || {}; }); if (view.morePage === 'focus') draw(); });
    }
    const skills = window.LYBSCoaching ? window.LYBSCoaching.skills() : [];
    const opts = bmOptions().filter(([g]) => ['Everyone', 'Programs', 'Divisions'].includes(g));
    const pick = view.fcSkill || (skills[0] || {}).id || '';
    const drillsAt = pick && window.LYBSCoaching ? ['tball', 'rookies', 'minors', 'majors'].map(l => window.LYBSCoaching.drillsForSkill(pick, l, 'baseball').length + '/' + window.LYBSCoaching.drillsForSkill(pick, l, 'softball').length) : [];
    const list = focusList().slice(0, 8);
    const seeReads = canPostFocus(); // the Access page tells a development director they can see this
    return `<section class="ssCard"><h2>Coaching focus</h2>
      <p class="ssMuted">Post the league\u2019s focus for the week. It shows on each coach\u2019s Home page with the drills for their level, and buzzes their phone if they have alerts on.</p>
      <label class="ssLabel" for="ssFcSkill">Focus</label>
      <select id="ssFcSkill" class="ssInput">${skills.map(x => `<option value="${esc(x.id)}" ${x.id === pick ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
      ${drillsAt.length ? `<p class="ssMuted ssSmall">Drills for it, baseball/softball: ${drillsAt.map((n, i) => `${['T-Ball', 'Rookies or 8U', 'Minors or 10U', 'Majors or 12U'][i]} ${n}`).join(' · ')}</p>` : ''}
      <label class="ssLabel" for="ssFcTitle">Headline</label>
      <input id="ssFcTitle" class="ssInput" maxlength="80" placeholder="This week: ground balls" value="${esc(view.fcTitle || '')}">
      <label class="ssLabel" for="ssFcText">Note to coaches (optional)</label>
      <textarea id="ssFcText" class="ssInput" rows="3" maxlength="240" placeholder="We\u2019re seeing a lot of kids miss grounders. Spend 10 minutes on it at every practice this week.">${esc(view.fcText || '')}</textarea>
      <label class="ssLabel" for="ssFcTo">Goes to</label>
      <select id="ssFcTo" class="ssInput">${opts.map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(([k, label, tids]) => `<option value="${esc(k)}" ${k === (view.fcTo || 'all') ? 'selected' : ''}>${esc(label)} · ${tids.length} team${tids.length === 1 ? '' : 's'}</option>`).join('')}</optgroup>`).join('')}</select>
      <button class="ssBtn ssWide" data-focuspost>Post the focus</button>
    </section>
    ${list.length ? `<section class="ssCard"><h2>Posted</h2>${list.map(f => {
      const reads = Object.values((focusReads || {})[f.id] || {}), readTeams = new Set(reads.map(r => r.teamId).filter(Boolean));
      const notYet = (f.to || []).filter(t => !readTeams.has(t)).map(t => bmTeam(t).name);
      return `<div class="ssFocusRow"><b>${esc(focusTitle(f))}</b><div class="ssMuted ssSmall">${esc(ago(f.at))} · ${esc(f.toLabel || '')}</div>
        ${seeReads ? `<details><summary>Opened by ${reads.length}${f.to && f.to.length ? ` · ${readTeams.size} of ${f.to.length} teams` : ''}</summary>
          ${reads.length ? `<ul class="ssReadList">${reads.sort((a, b) => (a.at || 0) - (b.at || 0)).map(r => `<li>${esc(r.name)}${r.team ? ` · ${esc(r.team)}` : ''} <span class="ssMuted">${esc(ago(r.at))}</span></li>`).join('')}</ul>` : '<p class="ssMuted ssSmall">Nobody has opened it yet.</p>'}
          ${notYet.length ? `<p class="ssMuted ssSmall"><b>Not opened yet:</b> ${esc(notYet.join(', '))}</p>` : ''}</details>` : ''}
        <button class="ssLink ssSmall" data-focusdel="${esc(f.id)}">Take it down</button></div>`;
    }).join('')}</section>` : ''}`;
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

  // Phone alerts (js/schedule-alerts.js). A coach picks what they hear
  // about (Nathan, Dec 22: "All coaches should say whether or not they
  // want phone notifications for those"); the board card stays as it was.
  const ALERT_KINDS = [
    ['me', 'A coach asks your team to switch a time, answers your request or sends you a note'],
    ['offer', 'A coach on your field offers a practice for a swap'],
    ['open', 'A time opens up on your field'],
    ['book', 'Someone books an open time on your field'],
    ['swap', 'A swap goes through on your field'],
    ['change', 'Any other change to another team’s times on your field'],
  ];
  function alertPicks() {
    const out = {};
    app.querySelectorAll('[data-alert-kind]').forEach(x => { out[x.dataset.alertKind] = !!x.checked; });
    return out;
  }
  // "Send a test alert": goes through the league's script and Google like a
  // real one, and says whether it got here (js/schedule-alerts.js, testResult).
  function alertAppWords() {
    const w = window.ScheduleAlerts.where();
    return { short: w.app ? 'the LYBS Team app' : w.name, set: w.app ? 'LYBS Team' : w.name === 'this browser' ? 'your browser' : w.name };
  }
  const alertAt = t => { const d = new Date(t), day = d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return `${day} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`; };
  async function fillAlertTest() {
    const box = app.querySelector('[data-alert-test]'); if (!box) return;
    const team = box.dataset.alertTest, SA = window.ScheduleAlerts, r = await SA.testResult(), w = alertAppWords();
    if (!box.isConnected) return;
    const name = esc(w.short), set = esc(w.set), ios = isIos();
    const words = {
      none: `<p class="ssMuted">Alerts on this phone come to <b>${name}</b>.${r.last ? ` The last one got here ${esc(alertAt(r.last.at))}.` : ''} Not sure they work? Send yourself one.</p>`,
      waiting: `<p>Test asked for ${esc(alertAt(r.at || 0))}. It should reach <b>${name}</b> within about 5 minutes. You can close this and put the phone down.</p>`,
      shown: `<p><b>Alerts work here.</b> The test got to ${name} ${esc(alertAt(r.at || 0))}.</p><p class="ssMuted ssSmall">Didn’t see it? Pull down from the top of the screen and look for LYBS Team or ${set}.</p>`,
      hidden: `<p><b>The test got here ${esc(alertAt(r.at || 0))}, but the phone wouldn’t show it.</b> ${ios ? `Open Settings › Notifications › ${set} and allow them` : `Open Settings › Apps › ${set} › Notifications and allow them`}, then send another.</p>`,
      lost: `<p><b>The test from ${esc(alertAt(r.at || 0))} didn’t reach this phone.</b> It was sent to ${name}. ${ios ? 'Check that the phone is online, turn alerts off and on again here, then send another.' : `Open Settings › Apps › ${set}. Allow notifications, and under Battery pick Unrestricted. Then send another.`}</p>`,
    }[r.st];
    box.innerHTML = `<div class="ssAlertTest" role="status">${words}</div>${r.st === 'waiting' ? '' : '<button class="ssBtn ssBtnGhost ssWide" data-alert-send>Send a test alert</button>'}`;
    const b = box.querySelector('[data-alert-send]');
    if (b) b.addEventListener('click', () => busy(b, async () => {
      const t = await SA.test(team).catch(() => ({ ok: false }));
      if (!t.ok) window.showToast(t.why === 'off' ? 'Turn alerts on first.' : 'That didn’t go through. Try again.');
      await fillAlertTest();
    }));
  }
  if (window.ScheduleAlerts && window.ScheduleAlerts.onArrival) window.ScheduleAlerts.onArrival(() => fillAlertTest().catch(() => {}));
  function alertsHtml(m, coach, board) {
    const SA = window.ScheduleAlerts; if (!SA) return '';
    const s = SA.state(m), fieldWord = esc(fields[view.fieldId] ? fields[view.fieldId].name : 'your field');
    const pick = !!(coach && !board && SA.prefs);
    const on = board ? ' data-alerts-on="board"' : ' data-alerts-on';
    const offBtn = board ? ' data-alerts-off="board"' : ' data-alerts-off';
    const what = board ? 'a coach books an open time, asks another coach to change a practice, swaps a time or sends the board a note. You don’t need to OK anything' : coach ? 'another coach sends a change request or a note, someone asks to join, or your team’s schedule changes' : 'the coach posts an update or the team’s schedule changes';
    const p = pick ? SA.prefs(m) : null;
    const kinds = pick ? `<fieldset class="ssKinds"><legend>Buzz this phone when</legend>${ALERT_KINDS.map(([k, label]) => `<label class="ssCheck"><input type="checkbox" data-alert-kind="${k}" ${p[k] ? 'checked' : ''}><span>${esc(label).replace('your field', fieldWord)}</span></label>`).join('')}</fieldset>` : '';
    const how = isIos()
      ? '<p class="ssMuted ssSmall">Alerts show as a banner at the top of your screen. To keep a banner up until you swipe it away, open Settings › Notifications › LYBS Team and set Banner Style to Persistent.</p>'
      : '<p class="ssMuted ssSmall">Alerts show as a banner at the top of your screen. If one only lands in the pull-down list, press and hold it, tap Settings, and turn on Pop on screen.</p>';
    // Nathan's Samsung phone, Dec 27: tests Google accepted never reached what
    // looks like a Samsung Internet copy. Not proven for every Samsung phone.
    const samsung = SA.where && SA.where().name === 'Samsung Internet' && (s === 'on' || s === 'off')
      ? '<p data-alert-samsung><b>Use Chrome for alerts.</b> They may not arrive from Samsung Internet. Open this page in Chrome, sign in and turn them on there.</p>' : '';
    const body = {
      on: `<p class="ssMuted">This phone is set to buzz${pick ? '' : ` when ${esc(what)}`}.</p>${kinds}${pick ? '<p class="ssMuted ssSmall">Changes save as you tap.</p>' : ''}${how}<div data-alert-test="${esc(m)}"></div><button class="ssBtn ssBtnGhost ssWide"${offBtn}>Turn off alerts</button>`,
      off: `<p class="ssMuted">${pick ? 'Pick what you want to hear about, then turn alerts on.' : `Get a buzz on this phone when ${esc(what)}.`}</p>${kinds}<button class="ssBtn ssWide"${on}>Turn on alerts</button>`,
      blocked: '<p class="ssMuted">This phone has alerts blocked for this page. Allow notifications for this site in your phone’s settings, then come back here. If you saved LYBS Team to your phone, that copy has its own switch: press and hold its icon, tap the i, then Notifications.</p>',
      iphone: `<p class="ssMuted">On an iPhone or iPad, alerts only work once this page is on your home screen (iOS 16.4 or newer):</p>
        <ol class="ssSteps"><li>In Safari, tap the Share button (the square with the arrow).</li><li>Tap Add to Home Screen, then Add.</li><li>Open LYBS Team from your home screen and sign in there. It doesn’t share Safari’s sign-in.</li><li>Come back to More › ${board ? 'Board phone alerts' : 'Phone alerts'} and turn them on.</li></ol>`,
      iosold: '<p class="ssMuted">Alerts on an iPhone or iPad need iOS 16.4 or newer. Update it in Settings › General › Software Update, then open LYBS Team from your home screen and come back here.</p>',
      unsupported: '<p class="ssMuted">This browser can’t show alerts. Chrome on Android works, and so does an iPhone once the page is on its home screen.</p>',
      soon: '<p class="ssMuted">Phone alerts are coming soon.</p>',
    }[s] || '';
    return `<section class="ssCard ssAlerts"><h2>${s === 'on' ? (board ? 'Board phone alerts are on' : 'Phone alerts are on') : (board ? 'Board phone alerts' : 'Phone alerts')}</h2>${samsung}${body}</section>`;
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
      try { await window.dbPut(`${base}/comments/${id}/${cid}`, rec); } catch (e) { return; }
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
      t.program = /\bt(ee)?[\s-]*ball\b/i.test(t.division) ? 'T-Ball' : /softball/i.test(t.division) ? 'Softball' : /baseball|minors|majors|rookies/i.test(t.division) ? 'Baseball' : sport || 'Other';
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
    groups.push(['Programs', by(t => t.program).map(g => ['p:' + g[1], 'All ' + (g[1] === 'T-Ball' ? 'T-Ball' : g[1].toLowerCase()), g[2]])]);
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
      return '<section class="ssCard ssBm" id="ssWrite"' + (view.noteOpen === 'ssWrite' ? '' : ' hidden') + '><h2>Message coaches</h2><p class="ssMuted">Getting every field’s teams…</p></section>';
    }
    const pick = view.bmPick || [], to = bmTargets(), opts = bmOptions();
    const pl = n => `${n} team${n === 1 ? '' : 's'}`;
    const names = to.map(id => bmTeam(id).name);
    const chips = pick.map(k => { const o = bmFind(k); return o ? `<button class="ssBmChip ssBmChipOn" data-bmdrop="${esc(k)}" aria-label="Take off ${esc(o[1])}">${esc(o[1])} <span aria-hidden="true">×</span></button>` : ''; }).join('');
    const sent = Object.values(leagueBox).filter(n => n && n.kind === 'sent').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 5);
    return `<section class="ssCard ssBm" id="ssWrite" ${view.noteOpen === 'ssWrite' ? '' : 'hidden'}><h2>Message coaches</h2>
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

  // A request nobody has answered: how long it's been, and after a day the
  // coach can hand it to the board. Their own copy of that note says it went.
  function waited(at) {
    const h = Math.floor((Date.now() - (at || Date.now())) / 36e5), d = Math.floor(h / 24);
    return h < 1 ? 'just now' : h < 24 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${d} day${d === 1 ? '' : 's'} ago`;
  }
  const isoOf = ms => { const x = new Date(ms); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const passText = r => `No answer yet from ${tname(r.to)} about ${T.fmtKey(r.want, st.settings, T.slotAt(st.slots, r.want))}, asked ${dayShort(isoOf(r.at))}. Can you help?`;
  const passed = r => Object.values(inbox).some(n => n && n.kind === 'sent' && (n.at || 0) >= (r.at || 0) && String(n.text || '').includes(passText(r)));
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
    const asked = m ? reqs.filter(([, r]) => T.reqOpen(r) && r.from === m) : [];
    const waitingOk = m ? reqs.filter(([, r]) => T.reqOpen(r) && r.st === 'agreed' && r.to === m) : [];
    const items = Object.entries(inbox).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30);
    const others = Object.keys(st.teams).filter(id => id !== m);
    const coord = coordName();
    const toBoard = who.isBoard ? Object.entries(leagueBox).filter(([, n]) => n && n.kind !== 'sent').sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30) : [];
    return `
      ${elsewhereHtml()}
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
          r.st === 'agreed' ? `${esc(tname(r.to))} said yes. The coordinator OKs it next.` : `Asked ${esc(waited(r.at))}. ${passed(r) ? `Passed to ${esc(coordName().replace(/^The/, 'the'))}.` : `Waiting on ${esc(tname(r.to))}.`}`,
          `${r.st === 'pending' && !passed(r) && Date.now() - (r.at || 0) >= 864e5 ? `<button class="ssBtn" data-passon="${esc(rid)}">Pass it to the board</button>` : ''}<button class="ssBtn ssBtnGhost" data-withdraw="${esc(rid)}">Cancel</button>`)).join('')}
        ${waitingOk.map(([, r]) => trade(`Change request from <b>${esc(tname(r.from))}</b>`,
          [['You give', r.want, false], r.give && ['You get', r.give, true]], r.note, 'You said yes. The coordinator OKs it next.', '')).join('')}</section>` : ''}
      ${who.isBoard ? writeLabel('Bookings, swaps and notes', 'Message coaches', 'ssWrite') + boardMsgHtml() + msgList(toBoard, 'Nothing yet. Coach bookings, change requests and notes show here.') : ''}
      ${m || !who.isBoard ? `${writeLabel('Messages', 'Send a note', 'ssNoteCard')}<section class="ssCard" id="ssNoteCard" ${view.noteOpen === 'ssNoteCard' ? '' : 'hidden'}>
        <h2>Send a note</h2>
        <label class="ssLabel" for="ssTo">To</label>
        <select id="ssTo" class="ssInput"><option value="*">Every coach on ${esc(fields[view.fieldId].name)}</option>${m ? `<option value="${A.LEAGUE_INBOX}">${esc(coord)}</option>` : ''}${others.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>
        <label class="ssLabel" for="ssNote">Message</label>
        <textarea id="ssNote" class="ssInput" rows="3" maxlength="200" placeholder="Running 10 minutes late Tuesday, we’ll be off by 7:10."></textarea>
        <button class="ssBtn ssWide" data-send>Send</button>
      </section>` : ''}
      ${m ? msgList(items, 'No messages yet.') : ''}`;
  }
  // The name over a list, with the button that opens the form to write one.
  const writeLabel = (name, label, id) => ES.label(name, `<button type="button" class="evPill evPillMain" data-write="${id}" aria-expanded="${view.noteOpen === id}" aria-controls="${id}">${label}</button>`);
  // Messages, newest first: what it says, then how long ago in the same breath.
  const msgList = (list, none) => (list.length ? `<div class="evList ssMsgs">${list.map(([, n]) => `<div class="ssMsg ${n.read || n.kind === 'sent' ? '' : 'ssMsgNew'}${n.from === A.LEAGUE_INBOX && n.kind !== 'sent' ? ' ssMsgBoard' : ''}">${esc(n.text)} <span class="ssMuted ssMsgWhen">${esc(ago(n.at))}</span></div>`).join('')}</div>` : `<p class="ssMuted">${none}</p>`);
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
  // The phone's Back closes a pop-up. With the app saved to the home screen
  // there's no page behind it, so Back used to close the whole app instead.
  let backArmed = false;
  window.ssBackCloses = () => { if (backArmed) return; try { history.pushState({ ssPop: 1 }, ''); backArmed = true; } catch (e) {} };
  window.addEventListener('popstate', () => {
    if (!backArmed) return;
    backArmed = false;
    const open = [...document.querySelectorAll('.ssSheetBack, .czScrim')].pop();
    if (!open) { history.back(); return; } // the pop-up was already closed with a button: Back means leave
    open.click(); // the same as a tap beside it
    if (document.querySelector('.ssSheetBack, .czScrim')) window.ssBackCloses();
  });
  // event: laid out as the event sheet (js/event-sheet.js html()).
  function sheet(html, onWire, onClose, event) {
    const back = document.createElement('div'), born = Date.now();
    back.className = `ssSheetBack${event ? ' evBack' : ''}`;
    back.innerHTML = `<div class="ssSheet${event ? ' evSheet' : ''}" role="dialog" aria-modal="true"${event ? ' aria-labelledby="evName" tabindex="-1"' : ''}>${html}</div>`;
    document.body.appendChild(back);
    window.ssBackCloses();
    // Escape closes the top pop-up, and the keyboard goes back to where it was.
    const from = document.activeElement;
    const onKey = e => { const all = document.querySelectorAll('.ssSheetBack'); if (e.key === 'Escape' && all[all.length - 1] === back) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    const close = () => { document.removeEventListener('keydown', onKey); back.remove(); ES.shut(); if (from && document.contains(from)) from.focus({ preventScroll: true }); if (live.dirty) liveKick(); if (onClose) onClose(); };
    document.addEventListener('keydown', onKey);
    // A double tap that opened this doesn't also press what came up under it.
    back.addEventListener('click', e => { if (ES.early(born, e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    ES.wire(back.firstElementChild, close); // a swipe down closes it
    onWire(back.querySelector('.ssSheet'), close);
    // data-calm: no field is picked for them, so a phone's keyboard stays down.
    if (back.querySelector('[data-calm]')) { event = true; back.firstElementChild.tabIndex = -1; }
    const first = event ? back.firstElementChild : back.querySelector('button:not([data-close]), input, select, textarea');
    if (first) first.focus({ preventScroll: true });
  }
  function busy(btn, fn) {
    if (btn.disabled) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    // Yes and No on one request: the other one waits too.
    const beside = [...(btn.closest('.ssReqBtns') || btn).querySelectorAll('button')].filter(x => x !== btn && !x.disabled);
    beside.forEach(x => { x.disabled = true; });
    // e.told: js/backend.js already said what went wrong.
    return Promise.resolve(fn()).catch(e => { if (!e || !e.told) throw e; }).finally(() => { btn.disabled = false; btn.textContent = label; beside.forEach(x => { x.disabled = false; }); });
  }

  /* ---------- One coach, two places ----------
     A coach of two teams (or with a team on two fields) hears it before a
     time lands on top of another of theirs. It's a warning, not a stop:
     another coach may have that team that night. Away games count too, for
     every coach. spans = [{date, start, end}]; skipKeys: the time on this
     field, or the away game, that's being changed. Resolves true to go ahead. */
  const awaySpan = g => ({ date: g.date, start: g.t, end: addMins(g.t, 90) });
  async function clashOk(spans, skipKeys, isAway) {
    const mine = coachTeams(), ids = Object.keys(fields).filter(id => fields[id].live);
    if (!me() || (!isAway && !Object.keys(awayGames).length && mine.length < 2 && (view.teamFields || []).length < 2)) return true;
    const got = await Promise.all(ids.map(async id => {
      const [set, slots] = await Promise.all([window.dbGet(T.path.settings(id)), window.dbGet(T.path.slots(id))]).catch(() => []);
      const s = T.mergeSettings(set, id);
      return T.flatSlots(slots || {}).filter(x => mine.some(t => T.involves(x, t)) && !x.st && !T.closedWhy(s, x.date) && !(id === view.fieldId && (skipKeys || []).includes(x.key))).map(x => {
        const b = x.kind === 'practice' && x.mins ? null : T.blocksFor(s, x.date, true).find(k => k.start === x.time);
        return { team: mine.find(t => T.involves(x, t)), kind: x.kind, date: x.date, start: x.time, end: b ? b.end : addMins(x.time, Number(x.mins) || 90), field: id };
      });
    }).concat(mine.map(async t => {
      const own = t === gamesTeam() ? awayGames : await A.loadAway(t).catch(() => ({}));
      return Object.keys(own).filter(id => !own[id].st && !(skipKeys || []).includes(id)).map(id => Object.assign(awaySpan(own[id]), { team: t, kind: 'game', place: own[id].place || (own[id].ha === 'home' ? 'Home' : 'Away') }));
    })));
    const hits = got.flat().filter(x => spans.some(s => s.date === x.date && s.start < x.end && x.start < s.end)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    if (!hits.length) return true;
    const nm = id => (who.teamNames && who.teamNames[id]) || tname(id);
    return new Promise(done => {
      let ok = false;
      sheet(`<h2>You’d be in two places at once</h2>
        <p class="ssMuted">You already have:</p>
        <ul class="ssClash">${hits.slice(0, 5).map(x => `<li><b>${esc(nm(x.team))}</b> ${esc(x.kind)}, ${esc(dayShort(x.date))}, ${esc(range(x.start, x.end))} at ${esc(x.place || (fields[x.field] || {}).name || '')}</li>`).join('')}${hits.length > 5 ? `<li>and ${hits.length - 5} more</li>` : ''}</ul>
        <p class="ssMuted">That’s fine if another coach has one of them.</p>
        <div class="ssSheetBtns"><button class="ssBtn" data-clash-go>Go ahead anyway</button><button class="ssBtn ssBtnGhost" data-close>Go back</button></div>`,
      (el, close) => { el.querySelector('[data-clash-go]').addEventListener('click', () => { ok = true; close(); }); }, () => done(ok));
    });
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
    const kinds = b.kinds || [], canGame = kinds.includes('game');
    // A team at its weekly limit gets here to add a game, so practice isn't a choice.
    const canPrac = kinds.includes('practice') && lens.length > 0 && (!canGame || forTeam || T.canBook(st, m, key, 'practice', today()).ok);
    const weeklyFor = team => team && canPrac ? T.planImport(st, [{ team, day: parse(d).getDay(), start: t, kind: 'practice', mins: lens[lens.length - 1] }], d).filter(p => p.ok).length : 0;
    const weekly = !canPrac ? 0 : forTeam ? 2 : weeklyFor(m);
    // A game goes in here too: against a team on this field, or one from
    // somewhere else, typed in. LYBS Select shows it from here.
    const VS_OTHER = '_other';
    const vsHtml = team => {
      const rivals = (team ? T.opponentsFor(st, team) : []).map(id => ({ id, why: T.canBook(st, team, key, 'game', today(), 0, id) })).sort((x, y) => tname(x.id).localeCompare(tname(y.id)));
      const out = team ? T.canBook(st, team, key, 'game', today()) : { ok: false };
      return `${canPrac ? '<option value="">Practice</option>' : '<option value="">Pick who you’re playing</option>'}${rivals.map(r => `<option value="${esc(r.id)}" ${r.why.ok ? '' : 'disabled'}>Play ${esc(tname(r.id))}${r.why.ok ? '' : /that week/.test(r.why.why) ? ' (full that week)' : ' (busy)'}</option>`).join('')}${s.gamesCount ? '' : `<option value="${VS_OTHER}" ${out.ok || forTeam ? '' : 'disabled'}>Play a team from somewhere else</option>`}`;
    };
    sheet(`
      <h2>${canGame ? (canPrac ? 'Book this time' : 'Add a game') : 'Book a practice'}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))} · ${esc(fields[view.fieldId].name)}</p>
      ${forTeam ? `<label class="ssLabel" for="ssBookTeam">For which team?</label>
      <select id="ssBookTeam" class="ssInput"><option value="">Pick a team</option>${teamIds.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>` : ''}
      ${canGame ? `<label class="ssLabel" for="ssBookVs">${canPrac ? 'Practice, or a game?' : 'Who are you playing?'}</label>
      <select id="ssBookVs" class="ssInput">${vsHtml(m)}</select>
      <div data-vsother hidden><label class="ssLabel" for="ssBookOpp">Their team’s name</label><input id="ssBookOpp" class="ssInput" maxlength="60" autocomplete="off" placeholder="Ashford"></div>` : ''}
      <p class="ssLabel" data-len-label ${canPrac ? '' : 'hidden'}>How long?</p>
      <div class="ssLens" data-lens ${canPrac ? '' : 'hidden'}>${lens.map((l, i) => `<button class="ssLen ${i === lens.length - 1 ? 'ssLenOn' : ''}" data-len="${l}">${esc(lenWords(l))}<span class="ssMuted"> to ${esc(T.fmtTime(addMins(t, l)))}</span></button>`).join('')}</div>
      ${weekly > 1 ? `<label class="ssCheck"><input type="checkbox" data-weekly><span>Every ${esc(DAY_LONG[parse(d).getDay()])} at ${esc(T.fmtTime(t))} while it’s open${forTeam ? '' : ` <span class="ssMuted">(about ${weekly} weeks)</span>`}</span></label>` : ''}
      <label class="ssLabel" for="ssBookNote">Note <span class="ssMuted">(optional)</span></label>
      <input id="ssBookNote" class="ssInput" maxlength="120" placeholder="${s.gamesCount ? 'Bring helmets' : 'Pitchers only, bring helmets'}">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Book it</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => {
      let len = lens[lens.length - 1];
      el.querySelectorAll('[data-len]').forEach(x => x.addEventListener('click', () => { len = Number(x.dataset.len); el.querySelectorAll('[data-len]').forEach(y => y.classList.toggle('ssLenOn', y === x)); }));
      const vsSel = el.querySelector('#ssBookVs');
      if (vsSel) vsSel.addEventListener('change', () => {
        const play = !!vsSel.value || !canPrac, wkRow = el.querySelector('[data-weekly]');
        el.querySelector('[data-vsother]').hidden = vsSel.value !== VS_OTHER;
        [el.querySelector('[data-len-label]'), el.querySelector('[data-lens]'), wkRow && wkRow.closest('label')].forEach(x => { if (x) x.hidden = play; });
        if (play && wkRow) wkRow.checked = false;
      });
      const teamSel = el.querySelector('#ssBookTeam');
      if (teamSel) teamSel.addEventListener('change', () => { m = teamSel.value; if (vsSel) { vsSel.innerHTML = vsHtml(m); vsSel.dispatchEvent(new Event('change')); } });
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        if (forTeam && !m) { window.showToast('Pick the team first.', 'info'); return; }
        const vs = vsSel ? vsSel.value : '', opp = vs === VS_OTHER ? el.querySelector('#ssBookOpp').value.trim() : '';
        if (!canPrac && !vs) { window.showToast('Pick who the game is against.', 'info'); return; }
        if (vs === VS_OTHER && !opp) { window.showToast('Type the other team’s name.', 'info'); return; }
        if (forTeam && !vs) { const c = T.canBook(st, m, key, 'practice', today()); if (!c.ok && !/(practice|time)s? that week/.test(c.why || '')) { window.showToast(c.why || 'That time can’t be booked for them.', 'info'); return; } }
        const note = el.querySelector('#ssBookNote').value.trim();
        const wk = el.querySelector('[data-weekly]');
        if (!forTeam && !(wk && wk.checked) && !(await clashOk([{ date: d, start: t, end: vsSel && vsSel.value ? b.end : addMins(t, len) }]))) return;
        if (vs) {
          if (await A.bookGameVs(view.fieldId, key, m, opp ? { opp } : { oppTeam: vs }, note, opts()) !== true) return;
          close();
        } else if (wk && wk.checked) {
          const fresh = await A.loadField(view.fieldId);
          const plan = T.planImport(fresh, [{ team: m, day: parse(d).getDay(), start: t, kind: 'practice', mins: len, note }], d);
          if (!forTeam && !(await clashOk(plan.filter(p => p.ok).map(p => ({ date: p.key.split('/')[0], start: t, end: addMins(t, len) }))))) return;
          const res = await A.savePlan(view.fieldId, plan, opts(), 'from LYBS Team');
          close();
          if (res.lost) { window.showToast(`The signal dropped partway. ${res.saved ? `Booked ${res.saved} so far` : 'None are booked for sure'}, so check the schedule once you have signal and book the rest.`); await reload(); return; }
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
    if (slot.kind === 'game') { openGameChange({ field: view.fieldId, key }, slot.team); return; }
    const end = slot.mins ? addMins(t, slot.mins) : '';
    const canOffer = !!(A.offerSwap && slot.kind === 'practice' && !slot.locked && d >= today() && (slot.team === me() || (who.isBoard && !me())));
    sheet(`
      <h2>${slot.kind === 'game' ? esc(`${tname(slot.team)} vs ${T.oppName(st, slot) || 'TBD'}`) : slot.team === me() ? 'Your practice' : esc(tname(slot.team))}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(end ? range(t, end) : T.fmtTime(t))}</p>
      ${slot.note ? `<p class="ssMuted">“${esc(slot.note)}”</p>` : ''}
      ${canOffer ? (slot.swap
        ? '<p class="ssMuted">You’re offering this time for a swap. Other coaches on the field see it and can ask to trade one of theirs. It stays yours until you say yes.</p><button class="ssBtn ssBtnGhost ssWide" data-offer="0">Stop offering it for a swap</button>'
        : `<p class="ssMuted">${slot.team === me() ? 'Can’t make it but want a different time?' : 'They can’t make it but want a different time?'} Offer it for a swap. It stays ${slot.team === me() ? 'yours' : 'theirs'}, and other coaches on the field can ask to trade.</p><button class="ssBtn ssBtnGhost ssWide" data-offer="1">Offer this time for a swap</button>`) : ''}
      <p class="ssMuted">Need a different time? Cancel this one, then book an open time.</p>
      <div class="ssSheetBtns"><button class="ssBtn ssBtnDanger" data-do>Cancel this ${slot.kind === 'game' ? 'game' : 'practice'}</button><button class="ssBtn ssBtnGhost" data-close>Keep it</button></div>`,
    (el, close) => {
      const off = el.querySelector('[data-offer]');
      if (off) off.addEventListener('click', e => busy(e.target, async () => {
        const ok = await A.offerSwap(view.fieldId, key, off.dataset.offer === '1', opts(), slot.team);
        if (ok === false) return; // js/backend.js said why
        if (ok !== 'changed') window.showToast(off.dataset.offer === '1' ? 'Offered. Coaches on the field can ask to swap.' : 'Not offered for a swap anymore.', 'info');
        close(); await reload();
      }));
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        const ok = await A.release(view.fieldId, key, opts(), slot.team);
        if (ok === false) return; // js/backend.js said why
        close(); await reload();
      }));
    });
  }

  /* ---------- Changing a game ----------
     The one place a game's day, time and place change. LYBS Select shows
     whatever is here, with that team's pitch counts, notes and who's going
     still on it. at: {field, key} or {away: team, id} (js/field-schedule.js). */
  async function openGameChange(at, team) {
    const isAway = !!at.away;
    let now = null;
    try { now = await A.gameNow(at); } catch (e) { return; }
    if (!now) { window.showToast('That game changed a moment ago. Have another look.', 'info'); await reload(); return; }
    const x = now.slot, whoFor = isAway ? team : x.team, vs = x.oppTeam ? T.teamName(now.state, x.oppTeam) : x.opp || 'TBD';
    // The league fields this game can go to: ones its team (and the other team, when it's one of ours) is on.
    const ids = Object.keys(fields).filter(id => fields[id].live && (id === at.field || !me() || id === view.fieldId || (view.teamFields || []).includes(id)));
    const states = {};
    try { await Promise.all(ids.map(async id => { const s = id === at.field ? now.state : await A.loadField(id); if (s.teams[whoFor] && (!x.oppTeam || s.teams[x.oppTeam])) states[id] = s; })); } catch (e) { return; }
    const places = Object.keys(states).sort((a, b) => (a === at.field ? -1 : b === at.field ? 1 : (fields[a].order || 99) - (fields[b].order || 99)));
    const canElse = !x.oppTeam, g = now.g || {};
    sheet(`
      <h2>${esc(`${isAway && g.ha !== 'home' ? 'Away at' : isAway ? 'Game vs' : `${tname(x.team)} vs`} ${vs}`)}</h2>
      <p class="ssBig">${esc(now.was)}</p>
      ${x.st ? `<p class="ssTmOff">${esc(offNote(T.offWord(x.st)))}.</p>` : ''}
      <button class="ssBtn ssWide" data-gc="move">Move it to a new time</button>
      <div data-gcmove hidden>
        ${places.length + (canElse ? 1 : 0) > 1 ? `<label class="ssLabel" for="ssMvWhere">Where</label><select id="ssMvWhere" class="ssInput">${places.map(id => `<option value="${esc(id)}">${esc(fields[id].name)}</option>`).join('')}${canElse ? `<option value="${AWAY}" ${isAway ? 'selected' : ''}>Somewhere else</option>` : ''}</select>` : ''}
        <div data-mvfield><label class="ssLabel" for="ssMvTime">New time</label><select id="ssMvTime" class="ssInput"></select></div>
        ${canElse ? `<div data-mvelse>${awayFields(g)}</div>` : ''}
        <button class="ssBtn ssWide" data-gc="save">Move the game</button>
      </div>
      ${x.st ? '<button class="ssBtn ssBtnGhost ssWide" data-gc="on">It’s back on at this time</button>' : ''}
      ${x.st !== 'postponed' ? '<button class="ssBtn ssBtnGhost ssWide" data-gc="postponed">Postponed, no new time yet</button>' : ''}
      ${x.st !== 'cancelled' ? '<button class="ssBtn ssBtnGhost ssWide" data-gc="cancelled">Cancelled</button>' : ''}
      <p class="ssMuted ssSmall">Postponed and cancelled games stay on the schedule, crossed out${isAway ? '' : ', and the field stays held'}. Entered by mistake${isAway ? '' : ', or want the field time open again'}? Take it off.</p>
      <div class="ssSheetBtns"><button class="ssBtn ssBtnDanger" data-gc="drop">Take it off the schedule</button><button class="ssBtn ssBtnGhost" data-close>Close</button></div>`,
    (el, close) => {
      const q = k => el.querySelector(k), where = q('#ssMvWhere'), fid = () => (where ? where.value : places[0] || AWAY);
      const times = () => {
        const f = fid(), field = f !== AWAY;
        if (q('[data-mvfield]')) q('[data-mvfield]').hidden = !field;
        if (q('[data-mvelse]')) q('[data-mvelse]').hidden = field;
        if (!field) return;
        const list = A.gameTimes(states[f], now, at, f, opts()), cap = Number(states[f].settings.homeGames) || 0;
        const none = cap && f !== at.field && T.gameCount(states[f].slots, whoFor) >= cap ? `All ${cap} home games here are booked` : 'No open game times left';
        q('#ssMvTime').innerHTML = list.length ? `<option value="">Pick a time</option>${list.map(k => `<option value="${esc(k)}">${esc(T.fmtKey(k, states[f].settings))}</option>`).join('')}` : `<option value="">${none}</option>`;
      };
      if (where) where.addEventListener('change', times);
      times();
      const finish = async ok => { if (ok === false) return; close(); await reload(); };
      const act = {
        move: async () => { q('[data-gcmove]').hidden = false; q('[data-gc="move"]').hidden = true; const f = q('#ssMvWhere, #ssMvTime'); if (f) f.focus(); },
        save: async () => {
          let to;
          if (fid() === AWAY) { to = readAway(el); if (!to.date || !to.t) { window.showToast('Pick the new date and time.', 'info'); return; } if (!(await clashOk([awaySpan(to)], [at.key || at.id], true))) return; }
          else { const k = q('#ssMvTime').value; if (!k) { window.showToast('Pick the new time.', 'info'); return; } to = { field: fid(), key: k }; }
          if (to.field && !(await clashOk([spanOf(to.key, { kind: 'game' }, states[to.field].settings)], [at.key || at.id], isAway))) return;
          await finish(await A.moveGame(at, to, opts(), whoFor));
        },
        on: async () => finish(await A.setGameOff(at, '', opts(), whoFor)),
        postponed: async () => finish(await A.setGameOff(at, 'postponed', opts(), whoFor)),
        cancelled: async () => finish(await A.setGameOff(at, 'cancelled', opts(), whoFor)),
        drop: async () => finish(isAway ? await A.dropAwayGame(at.away, at.id) : await A.release(at.field, at.key, opts(), x.team)),
      };
      el.querySelectorAll('[data-gc]').forEach(b => b.addEventListener('click', () => busy(b, act[b.dataset.gc])));
    });
  }
  const awayFields = g => `
      <div class="ssTwo"><div><label class="ssLabel" for="ssAwDate">Date</label><input id="ssAwDate" class="ssInput" type="date" value="${esc(g.date || '')}"></div>
      <div><label class="ssLabel" for="ssAwTime">Time</label><input id="ssAwTime" class="ssInput" type="time" value="${esc(g.t ? `${g.t.slice(0, 2)}:${g.t.slice(2)}` : '')}"></div></div>
      <label class="ssLabel" for="ssAwPlace">Place</label><input id="ssAwPlace" class="ssInput" maxlength="100" autocomplete="off" placeholder="Field and town" value="${esc(g.place || '')}">
      <label class="ssLabel" for="ssAwHa">Home or away</label><select id="ssAwHa" class="ssInput"><option value="away">Away</option><option value="home" ${g.ha === 'home' ? 'selected' : ''}>Home</option></select>`;
  const readAway = el => { const v = k => (el.querySelector(k) || {}).value || ''; return { date: v('#ssAwDate'), t: T.toHHMM(v('#ssAwTime')), place: v('#ssAwPlace').trim(), ha: v('#ssAwHa') }; };
  // A game that isn't on a league field: no field time is booked for it.
  function openAwayForm(id, date) {
    const m = gamesTeam(), g = (id && awayGames[id]) || (date ? { date } : {});
    if (!m) return;
    sheet(`<h2>${id ? 'Change the details' : 'Add an away game'}</h2>
      ${id ? '' : '<p class="ssMuted">No field time is booked for it. A home game goes in from the Field calendar. If your home field isn’t in this app, put the game in here and pick Home.</p>'}
      <label class="ssLabel" for="ssAwOpp">Who are you playing?</label><input id="ssAwOpp" class="ssInput" maxlength="60" autocomplete="off" placeholder="Ashford" value="${esc(g.opp || '')}">
      ${awayFields(g)}
      <label class="ssLabel" for="ssAwNote">Note <span class="ssMuted">(optional)</span></label><input id="ssAwNote" class="ssInput" maxlength="120" autocomplete="off" value="${esc(g.note || '')}">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Save</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
      const rec = Object.assign({ st: g.st }, readAway(el), { opp: el.querySelector('#ssAwOpp').value, note: el.querySelector('#ssAwNote').value });
      const moved = rec.date !== g.date || rec.t !== g.t; // a new note on a time they said was fine isn't asked about again
      if (moved && rec.date && rec.t && !rec.st && !(await clashOk([awaySpan(rec)], [id], true))) return;
      if (await A.saveAwayGame(m, id, rec, opts()) === false) return;
      close(); await reload();
    })));
  }
  function openAway(id) {
    const x = awayEvents().find(y => y.id === id), m = gamesTeam(), t = today();
    if (!x || !m) return;
    const mine = !!(who.isBoard || (who.isCoach && coachTeams().includes(m))), R = window.Rsvp, key = R ? R.gameKey(id) : '', name = x.date < t ? '' : String(who.name || '').trim();
    const wait = x.off === 'Postponed' && mine, b = (k, label, main) => `<button type="button" class="evBtn${main ? ' evBtnMain' : ''}" data-aw="${k}">${label}</button>`;
    sheet(ES.html({ kind: x.ha === 'home' ? 'Home game' : 'Away game', title: x.title, off: x.off ? `${offNote(x.off)}.` : '',
      lines: [{ icon: 'when', main: x.off ? `Was ${dayLong(x.date)}` : ES.dayLong(x.date, t), sub: T.fmtTime(x.time) }, x.place ? { icon: 'where', main: x.place } : null, x.note ? { icon: 'note', main: x.note, sub: 'Coach’s note' } : null],
      rsvp: R && !x.off,
      buttons: [wait ? b('change', 'Set a new time', true) : '', x.place ? b('dir', 'Directions', !wait) : '', x.off ? '' : b('ics', 'Add to calendar'), mine && !wait ? b('change', 'Move or cancel') : '', mine ? b('edit', 'Opponent, place or note') : ''] }),
    (el, close) => {
      const act = {
        dir: () => goDirections(x),
        ics: () => saveIcs(m, [x], `${x.title}.ics`),
        change: () => { close(); openGameChange({ away: m, id }, m); },
        edit: () => { close(); openAwayForm(id); },
      };
      el.querySelectorAll('[data-aw]').forEach(b => b.addEventListener('click', () => act[b.dataset.aw]()));
      const box = el.querySelector('[data-ev-rsvp]');
      if (box) {
        R.ensureLoaded(m, true).then(() => R.wireSheet(box, m, key, name, null, null), () => { box.innerHTML = '<p class="evQuiet">Couldn’t load who’s going. Close and try again.</p>'; });
      }
    }, null, true);
  }

  /* ---------- An event's sheet ----------
     Nathan, Dec 9: "when I click on the event, I expect to see the event
     info, the location, the information to say yes or no, I'm going to
     attend or not"; Dec 26: "A click should provide all the info". What and
     when, the field, its address and what's there, the note, Going / Not
     going / Need a ride with rides and seats (js/rsvp.js), saved on the team
     as teams/{team}/rsvp/f-{field}_{date}_{time}, and the buttons. The
     field's picture is in Directions. */
  // The league's list of fields (data/league-info.json): addresses and map pins.
  let facilitiesP = null;
  function facilities() {
    if (!facilitiesP) facilitiesP = (window.LeagueInfo && window.LeagueInfo.ensureLoaded ? window.LeagueInfo.ensureLoaded()
      : fetch('data/league-info.json?v=' + (window.BUILD_V || '')).then(r => r.json())).then(i => (i && i.facilities) || []).catch(() => []);
    return facilitiesP;
  }
  // Where a field is and what's there: its league entry, then what an admin set.
  async function placeInfo(fieldId) {
    const f = fields[fieldId] || {}, FD = window.FieldDirections, name = f.name || '';
    const [facs, rec] = await Promise.all([facilities(), window.dbGet(`fieldSched/amenities/${fieldId}`).catch(() => null)]);
    const fac = FD ? FD.facilityFor(facs, name) : null;
    const out = { name: name || (fac && fac.name) || '', dest: name ? `${name}, Lunenburg, MA` : '', address: '', facts: '' };
    if (fac) { out.dest = fac.lat != null ? `${fac.lat},${fac.lng}` : fac.address; out.address = fac.address || ''; }
    if (rec && rec.pin) out.dest = `${rec.pin.lat},${rec.pin.lng}`;
    if (FD) { const have = FD.haveFor(fac, rec); out.facts = FD.AMENITIES.filter(a => have[a.k]).map(a => a.label).concat(FD.diamondsAt(fac, name)).join(' · '); }
    return out;
  }
  // The drive, the field's picture and Open in Maps (js/field-directions.js).
  async function goDirections(x) {
    const fid = x.fieldId || view.fieldId, maps = d => window.open('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(d), '_blank', 'noopener');
    if (fid === AWAY) { if (x.place) maps(x.place); else window.showToast('No place set for this game yet.'); return; }
    const whenText = `${dayShort(x.date)} · ${x.end ? range(x.time, x.end) : T.fmtTime(x.time)}`, name = (fields[fid] || {}).name || '';
    const p = await placeInfo(fid);
    if (window.FieldDirections && window.FieldDirections.open({ title: evTitle(x, myTeam()), whenText, place: p.name || name, dest: p.dest, fieldId: fid })) return;
    if (window.directionsLink) window.open(window.directionsLink(p.dest), '_blank', 'noopener'); else maps(p.dest);
  }
  // My team can show a time on the team's other field: go to that field first.
  // Shows another field. When it can't load (no signal) the page stays whole
  // on the field it had: its name must never sit over another field's times.
  async function goField(id, set) {
    const main = app.querySelector('.ssMain');
    Object.assign(view, { fieldId: id }, set); switching = true;
    if (main) main.innerHTML = '<div class="ssLoading">Loading the schedule…</div>';
    try { await reload(); return view.fieldId === id; } catch (e) {
      if (loading || !shown) return false; // they've already picked another one
      Object.assign(view, { fieldId: shown.fieldId, monday: shown.monday }); st = shown.st; fields = shown.fields; switching = false;
      draw(); return false;
    }
  }
  async function openTeamEvent(fieldId, key) {
    if (fieldId === AWAY) { openAway(key); return; }
    if (fieldId !== view.fieldId && !(await deskField(fieldId))) return;
    openEvent(key);
  }
  function openEvent(key) {
    const slot = T.slotAt(st.slots, key); if (!slot) return;
    const [d, time] = key.split('/'), t = today(), past = d < t, m = me(), mt = myTeam(), f = fields[view.fieldId] || {};
    const x = Object.assign({ key, date: d, time }, slot), game = x.kind === 'game';
    const ours = !!(mt && T.involves(x, mt)), team = ours ? mt : '';
    const end = !game && x.mins ? addMins(time, x.mins) : '';
    const when = end ? `${rangeTo(time, end)} · ${lenWords(Number(x.mins))}` : T.fmtTime(time);
    const away = game && ours && x.oppTeam === mt;
    const kind = game ? (ours ? (away ? 'Away game' : 'Home game') : 'Game') : 'Practice', off = slotOff(st, x);
    const title = game ? evTitle(x, team) : `${tname(ours ? mt : x.team)} practice`;
    // A game can be postponed or moved the morning after it rained out.
    const canChange = (!past || game) && ((m && x.team === m && (!game || !x.locked)) || (who.isBoard && !m));
    const viewer = String(who.name || '').trim();
    const rsvpOn = !!(team && window.Rsvp);
    const evKey = !rsvpOn ? '' : game ? window.Rsvp.gameKey(T.gameId(view.fieldId, key, slot)) : window.Rsvp.fieldKey(view.fieldId, d, time);
    const b = (attr, label, main) => `<button type="button" class="evBtn${main ? ' evBtnMain' : ''}" ${attr}>${label}</button>`;
    const wait = canChange && game && off && off !== 'Cancelled'; // it can still get a new day or time
    sheet(ES.html({ pic: fieldPic(view.fieldId, 'wide'), kind, title, off: off ? `${offNote(off)}.` : '',
      lines: [
        { icon: 'when', main: off ? `Was ${dayLong(d)}` : ES.dayLong(d, t), sub: when },
        { icon: 'where', main: f.name || 'The field', html: '<span data-ev-address></span><span data-ev-facts></span>' },
        x.note && (ours || who.isBoard) ? { icon: 'note', main: x.note, sub: 'Coach’s note' } : null,
        game && ours && m === x.team && x.locked && !who.isBoard ? { icon: 'vs', main: 'The league set this game.', sub: 'Ask the board to change it.' } : null],
      rsvp: rsvpOn && !off,
      buttons: [wait ? b('data-ev-change', 'Set a new time', true) : '', b('data-ev-dir', 'Directions', !wait), team && !off ? b('data-ev-ics', 'Add to calendar') : '',
        canChange && !wait ? b('data-ev-change', game ? 'Move or cancel' : m ? 'Change or cancel' : 'Change') : '', b('data-ev-day', 'Field that day')] }),
    (el, close) => {
      placeInfo(view.fieldId).then(p => { if (!el.isConnected) return; el.querySelector('[data-ev-address]').textContent = p.address; el.querySelector('[data-ev-facts]').textContent = p.facts; }).catch(() => {});
      el.querySelector('[data-ev-dir]').addEventListener('click', () => goDirections(Object.assign({}, x, { end, title })));
      const ics = el.querySelector('[data-ev-ics]');
      if (ics) ics.addEventListener('click', () => saveIcs(team, [x], `${title}.ics`));
      const ch = el.querySelector('[data-ev-change]');
      if (ch) ch.addEventListener('click', () => { close(); openMine(key); });
      el.querySelector('[data-ev-day]').addEventListener('click', () => { close(); view.tab = 'week'; view.side = 'field'; view.wkMode = 'week'; view.day = d; view.monday = T.mondayOf(d); view.deskMode = 'week'; view.deskAll = false; draw(); window.scrollTo(0, 0); });
      const box = el.querySelector('[data-ev-rsvp]');
      if (box) {
        const R = window.Rsvp, name = past ? '' : viewer;
        R.ensureLoaded(team, true).then(() => R.wireSheet(box, team, evKey, name, null, null), () => { box.innerHTML = '<p class="evQuiet">Couldn’t load who’s going. Close and try again.</p>'; });
      }
    }, null, true);
  }

  // When a booked time on this field (or with other settings, on another) runs, for clashOk.
  function spanOf(key, slot, settings) {
    const [date, start] = key.split('/'), b = T.blocksFor(settings || st.settings, date, true).find(x => x.start === start);
    return { date, start, end: slot.kind === 'practice' && slot.mins ? addMins(start, Number(slot.mins)) : b ? b.end : addMins(start, 90) };
  }
  function openAsk(key) {
    const m = me(), slot = T.slotAt(st.slots, key), [d, t] = key.split('/');
    if (!slot) return;
    const mineUp = T.flatSlots(st.slots).filter(x => x.date >= today() && x.team === m && x.kind === 'practice' && !x.locked).sort((a, b) => a.key.localeCompare(b.key));
    sheet(`
      <h2>Change request to ${esc(tname(slot.team))}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))}</p>
      <p class="ssMuted">They see it under Requests. If they say yes, the time moves to you right away, and the league board gets told.</p>
      ${mineUp.length ? `<label class="ssLabel" for="ssGive">Offer one of your times in return? <span class="ssMuted">(optional)</span></label>
      <select id="ssGive" class="ssInput"><option value="">Nothing in return, just ask</option>${mineUp.map(x => `<option value="${esc(x.key)}">${esc(T.fmtKey(x.key, st.settings, x))}</option>`).join('')}</select>` : ''}
      <label class="ssLabel" for="ssWhy">Note <span class="ssMuted">(optional)</span></label>
      <input id="ssWhy" class="ssInput" maxlength="120" placeholder="Our game got moved to that Thursday">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Send request</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => {
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
        const give = (el.querySelector('#ssGive') || {}).value || '';
        if (!(await clashOk([spanOf(key, slot)], [give]))) return;
        const ok = await A.ask(view.fieldId, key, m, give, el.querySelector('#ssWhy').value.trim(), opts(), 'other', slot.team);
        if (ok === 'no') return; // said why; the pop-up stays so they can offer another time
        if (ok === false) return;
        close(); await reload();
      }));
    });
  }

  /* ---------- Calendar file ---------- */
  function icsFor(m, only) {
    const t = today();
    const list = only || (myTeam() === m ? teamEvents(m) : T.flatSlots(st.slots).filter(x => T.involves(x, m))).filter(x => x.date >= t && !x.off && !x.st);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const ev = list.map(x => {
      const fid = x.fieldId || view.fieldId, f = fields[fid], fst = fid === view.fieldId ? st : (otherFields.find(o => o.id === fid) || {}).st || st;
      const blk = x.kind === 'game' && fid !== AWAY ? T.blocksFor(fst.settings, x.date, true).find(b => b.start === x.time) : null;
      const end = x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : blk ? blk.end : addMins(x.time, 90);
      const d = x.date.replace(/-/g, '');
      const uid = x.kind === 'game' && fid !== AWAY ? T.gameId(fid, x.key, x) : x.key; // a game that moves keeps its id, so a new download moves it instead of adding another
      return ['BEGIN:VEVENT', `UID:${uid.replace(/\W/g, '')}-${m}@lybs-practice`, `DTSTAMP:${stamp}`, `DTSTART;TZID=America/New_York:${d}T${x.time}00`, `DTEND;TZID=America/New_York:${d}T${end}00`,
        `SUMMARY:${(x.kind === 'practice' ? `${tname(m)} practice` : fid === AWAY ? x.title : T.gameLabel(fst, x, m)).replace(/[,;]/g, ' ')}`, `LOCATION:${String(f ? f.name : x.place || '').replace(/[,;]/g, ' ')}`, 'END:VEVENT'].join('\r\n');
    });
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LYBS//LYBS Team//EN'].concat(ev, ['END:VCALENDAR']).join('\r\n') + '\r\n';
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
    on('[data-myname]', () => { liveStop(); nameScreen(who.named ? who.name : '', v => { if (v) { who.name = v; who.named = true; window.showToast('Saved.', 'info'); } reload().catch(() => start()); }); });
    on('[data-theme-toggle]', () => { try { localStorage.setItem(THEME_KEY, themeNow() === 'dark' ? 'light' : 'dark'); } catch (e) {} applyTheme(); draw(); });
    on('[data-theme-set]', b => { try { localStorage.setItem(THEME_KEY, b.dataset.themeSet); } catch (e) {} applyTheme(); draw(); });
    on('[data-feedswitch]', b => busy(b, async () => {
      if (!who.isBoard) return;
      const on = !feedOn();
      try { await window.dbPut(`${FEATURES}/teamFeed`, on ? true : null); } catch (e) { window.showToast('That didn’t save. Try again.'); return; }
      window.showToast(on ? 'Team feed is on for every team.' : 'Team feed is off.');
      await reload();
    }));
    on('[data-czsw]', b => { const p = czPrefs(), k = b.dataset.czsw; p[k] = p[k] === false; try { localStorage.setItem(CZ_KEY, JSON.stringify(p)); } catch (e) {} draw(); });
    on('[data-hpopen]', b => {
      const id = b.dataset.hpopen, r = homeP[id], mt = myTeam(), uk = ukey(who.uid); if (!r || !window.LYBSCoaching) return;
      try { localStorage.setItem('lybsHpSeen:' + id, '1'); } catch (e) {}
      const mineDone = !!r.done;
      window.LYBSCoaching.showFamilySheet(Object.assign({}, r, { doneByMe: mineDone }), mineDone ? null : async () => {
        const at = Date.now();
        try { await window.dbUpdate({ [`${FAMH}/${mt}/${uk}/${id}/done`]: at, [`${HOMEP}/${mt}/${id}/done/${uk}`]: at }); } catch (e) { window.showToast('That didn’t save. Try again.'); throw e; }
        r.done = at; draw();
      });
      draw();
    });
    on('[data-focusopen]', openFocus);
    on('[data-dir]', b => { const [f, k] = b.dataset.dir.split('|'), x = homeEvents(me()).find(e => (e.fieldId || view.fieldId) === f && e.key === k); if (x) goDirections(x); });
    const fcRead = () => { const g = id => app.querySelector(id); if (g('#ssFcSkill')) { view.fcSkill = g('#ssFcSkill').value; view.fcTitle = g('#ssFcTitle').value; view.fcText = g('#ssFcText').value; view.fcTo = g('#ssFcTo').value; } };
    const fsk = app.querySelector('#ssFcSkill'); if (fsk) fsk.addEventListener('change', () => { fcRead(); draw(); });
    on('[data-focuspost]', b => busy(b, async () => {
      if (!canPostFocus()) return;
      fcRead();
      const o = bmFind(view.fcTo || 'all'); const to = o ? o[2] : [];
      if (!view.fcSkill) { window.showToast('Pick a focus first.'); return; }
      if (!to.length) { window.showToast('Pick who it goes to.'); return; }
      const fid = window.uid('f'), now = Date.now(), own = (view.fcTitle || '').trim().slice(0, 80), text = (view.fcText || '').trim();
      const u = {};
      // No headline typed: save none, so each coach sees the skill's name in their own sport.
      u[`${FOCUS}/${fid}`] = { skill: view.fcSkill, title: own, text: text.slice(0, 240), to, toLabel: o[1], by: who.name || 'League', at: now };
      // A note in each team's inbox is what buzzes coaches' phones.
      to.forEach(id => { const title = own || skillLabel(view.fcSkill, teamSport(bmTeam(id))); u[T.path.inboxItem(id, window.uid('n'))] = { text: `Coaching focus: ${title}${text ? '. ' + text : ''}`.slice(0, 240), from: A.LEAGUE_INBOX, field: bmTeam(id).fields[0] || view.fieldId, kind: 'board', at: now }; });
      try { await window.dbUpdate(u); } catch (e) { window.showToast('That didn\u2019t post. Try again.'); return; }
      window.showToast(`Posted to ${to.length} team${to.length === 1 ? '' : 's'}.`, 'info');
      view.fcTitle = ''; view.fcText = ''; focusReads = null;
      await reload();
    }));
    on('[data-focusdel]', b => busy(b, async () => {
      if (!canPostFocus()) return;
      try { await window.dbPut(`${FOCUS}/${b.dataset.focusdel}`, null); } catch (e) { window.showToast('That didn\u2019t save. Try again.'); return; }
      await reload();
    }));
    const openMore = id => { view.morePage = id; if (id === 'export') { exportData = null; loadExport().then(draw, () => { window.showToast('The schedule didn’t load. Try again.'); }); } draw(); window.scrollTo(0, 0); };
    on('[data-morepage]', b => { focusReads = null; openMore(b.dataset.morepage); });
    on('[data-gomore]', b => { view.tab = 'more'; openMore(b.dataset.gomore); });
    exportFile('data-gcgames', 'gamechanger-games', x => T.gamesCsv(x.games));
    exportFile('data-gcother', 'other-town-games', T.otherGamesCsv);
    exportFile('data-gcprac', 'practices', x => T.practicesCsv(x.practices));
    on('[data-tab]', b => { view.tab = b.dataset.tab; if (b.dataset.side) view.side = b.dataset.side; if (b.dataset.tmset) view.tmMode = b.dataset.tmset; if (b.dataset.side && b.dataset.tab === 'week') view.deskMode = b.dataset.side === 'field' ? 'week' : b.dataset.tmset || 'month'; view.morePage = ''; draw(); window.scrollTo(0, 0); if (view.tab === 'chat' && chatWhich() === 'coaches') markRead(); });
    on('[data-chatgo]', b => { view.tab = 'chat'; view.chat = b.dataset.chatgo; draw(); window.scrollTo(0, 0); if (chatWhich() === 'coaches') markRead(); });
    on('[data-goday]', b => { const d = b.dataset.goday; view.tab = 'week'; view.side = 'field'; view.day = d; view.monday = T.mondayOf(d); view.deskMode = 'week'; draw(); window.scrollTo(0, 0); });
    on('[data-evpast]', b => { view.evPast = b.dataset.evpast === '1'; draw(); });
    on('[data-roster]', () => openRoster());
    on('[data-field]', b => goField(b.dataset.field, { monday: null, actAs: '' }));
    app.querySelectorAll('[data-fieldsel]').forEach(sel => sel.addEventListener('change', () => goField(sel.value, { monday: null, actAs: '' })));
    on('[data-wkday]', b => openWeekDay(b.dataset.wkday));
    // The computer's calendar (js/desk-calendar.js).
    on('[data-dcbook]', b => deskPress(b.dataset.dcbook).then(k => { if (k) openBook(k); }));
    on('[data-dcask]', b => deskPress(b.dataset.dcask).then(k => { if (k) openAsk(k); }));
    on('[data-dcgo]', b => { deskWeek(b.dataset.dcgo); deskDraw('[data-dcmode="week"]', true); });
    on('[data-dccell]', (b, e) => { if (e.target.closest('button')) return; deskWeek(b.dataset.dccell); deskDraw('[data-dcmode="week"]', true); });
    on('[data-dcpick]', b => { deskWeek(b.dataset.dcpick); deskDraw('.dcWeek [data-dcbook]', true); app.querySelectorAll('.dcWeek [data-dcbook]').forEach(x => { x.classList.add('dcGlow'); setTimeout(() => x.classList.remove('dcGlow'), 4500); }); });
    on('[data-dcretry]', () => deskLoadRest());
    on('[data-dcfield]', async b => {
      const f = b.dataset.dcfield; view.deskAll = f === 'all';
      if (f !== 'all' && f !== view.fieldId && !(await deskField(f))) return;
      deskDraw(`.dcFields [data-dcfield="${f}"]`, true);
    });
    on('[data-dcmode]', b => {
      const to = b.dataset.dcmode, h = homeDay(), at = T.weekDates(view.monday);
      if (to === 'week' && view.deskMode !== 'week') view.monday = T.mondayOf(view.deskMode === 'list' || view.month === ymOf(h) ? h : `${view.month}-07`);
      if (to === 'month' && view.deskMode === 'week') view.month = ymOf(at.includes(h) ? h : at[3]);
      view.deskMode = to; deskDraw(`[data-dcmode="${to}"]`, true);
    });
    on('[data-dcstep]', b => {
      const n = Number(b.dataset.dcstep);
      if (!n) { view.month = ymOf(homeDay()); view.monday = T.mondayOf(homeDay()); } else if (view.deskMode === 'week') view.monday = T.addDays(view.monday, 7 * n); else view.month = ymAdd(view.month, n);
      deskDraw(b.closest('.dcNav') ? `.dcNav [data-dcstep="${n}"]` : '', !b.closest('.dcNav'));
    });
    on('[data-teampage]', () => { view.tab = 'team'; view.morePage = ''; draw(); window.scrollTo(0, 0); });
    on('[data-schside]', b => { view.side = b.dataset.schside; draw(); window.scrollTo(0, 0); });
    on('[data-tmday]', b => { view.tmDay = b.dataset.tmday; const y = window.scrollY || 0; draw(); window.scrollTo(0, y); const c = app.querySelector('.ssTmSel'); if (c) c.focus({ preventScroll: true }); });
    // A day in the team's week opens it in the month, with its times under it.
    on('[data-tmgo]', b => { view.tmMode = 'month'; view.tmDay = b.dataset.tmgo; view.month = ymOf(view.tmDay); draw(); window.scrollTo(0, 0); });
    on('[data-tmmode]', b => {
      const to = b.dataset.tmmode;
      if (to === 'week' && tmModeNow() === 'month') { const d = view.tmDay && ymOf(view.tmDay) === view.month ? view.tmDay : view.month && view.month !== ymOf(today()) ? `${view.month}-01` : today(); view.monday = T.mondayOf(d); }
      if (to === 'month' && tmModeNow() === 'week') { const t = today(), d = T.mondayOf(t) === view.monday ? t : view.monday; view.month = ymOf(d); view.tmDay = ''; }
      view.tmMode = to; try { localStorage.setItem(TM_KEY, to); } catch (e) {} draw(); window.scrollTo(0, 0);
    });
    on('[data-addgame]', b => openAwayForm('', b.dataset.addgame));
    on('[data-tev]', b => { const [f, k] = b.dataset.tev.split('|'); openTeamEvent(f, k); });
    on('[data-wkmode]', b => {
      const to = b.dataset.wkmode;
      if (to === 'month') view.month = ymOf(view.monday >= T.mondayOf(today()) && ymOf(today()) === ymOf(view.monday) ? today() : view.monday);
      else if (deskOn && view.day && ymOf(view.day) === view.month) { view.monday = T.mondayOf(view.day); view.pick = view.day; }
      else if (view.month && ymOf(view.monday) !== view.month && ymOf(T.addDays(view.monday, 6)) !== view.month) view.monday = T.mondayOf(view.month === ymOf(today()) ? today() : `${view.month}-01`);
      view.wkMode = to; try { localStorage.setItem('lybsScheduleWkMode', to); } catch (e) {} draw();
    });
    on('[data-wkmonth]', b => { view.month = ymAdd(view.month, Number(b.dataset.wkmonth)); draw(); });
    on('[data-wktoday]', () => { view.month = ymOf(today()); draw(); });
    on('[data-week]', b => { view.monday = T.addDays(view.monday, 7 * Number(b.dataset.week)); view.pick = ''; draw(); });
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
    on('[data-passon]', b => busy(b, async () => {
      const r = (st.requests || {})[b.dataset.passon], m = me(); if (!r || !m) return;
      const ok = await A.sendNote(view.fieldId, m, A.LEAGUE_INBOX, passText(r), opts());
      if (!ok) return; // js/backend.js said why
      window.showToast(`Passed to ${coordName().replace(/^The/, 'the')}.`, 'info'); await reload();
    }));
    on('[data-accept]', b => busy(b, async () => {
      const r = (st.requests || {})[b.dataset.accept], got = r && r.give && T.slotAt(st.slots, r.give);
      if (got && !(await clashOk([spanOf(r.give, got)], [r.want]))) return;
      await A.accept(view.fieldId, b.dataset.accept, opts()); await reload();
    }));
    on('[data-decline]', b => busy(b, async () => { await A.decline(view.fieldId, b.dataset.decline, opts()); await reload(); }));
    on('[data-withdraw]', b => busy(b, async () => { await A.withdraw(view.fieldId, b.dataset.withdraw, opts()); await reload(); }));
    on('[data-approve]', b => busy(b, async () => { await A.approve(view.fieldId, b.dataset.approve, opts()); await reload(); }));
    on('[data-turndown]', b => busy(b, async () => { await A.turnDown(view.fieldId, b.dataset.turndown, opts()); await reload(); }));
    on('[data-offday]', b => { b.classList.toggle('ssDayOff'); b.toggleAttribute('data-new'); b.setAttribute('aria-pressed', b.classList.contains('ssDayOff')); });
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
      try { await window.dbUpdate(u); } catch (e) { return; }
      window.showToast(`Sent to ${to.length} team${to.length === 1 ? '' : 's'}.`, 'info');
      view.bmText = ''; view.bmPick = []; view.noteOpen = '';
      await reload();
    }));
    on('[data-write]', b => {
      const card = document.getElementById(b.dataset.write); if (!card) return;
      card.hidden = !card.hidden; view.noteOpen = card.hidden ? '' : b.dataset.write; b.setAttribute('aria-expanded', String(!card.hidden));
      const box = view.noteOpen && card.querySelector('select'); if (box) box.focus({ preventScroll: true });
    });
    on('[data-send]', b => busy(b, async () => {
      const text = app.querySelector('#ssNote').value.trim(), to = app.querySelector('#ssTo').value;
      if (!text) { window.showToast('Type a message first.'); return; }
      const ok = await A.sendNote(view.fieldId, me(), to, text, opts());
      if (!ok) return; // js/backend.js said why
      window.showToast(to === '*' ? 'Sent to every coach on the field.' : to === A.LEAGUE_INBOX ? `Sent to ${coordName().replace(/^The/, 'the')}.` : `Sent to ${tname(to)}.`, 'info');
      view.noteOpen = '';
      await reload();
    }));
    on('[data-ics]', () => { const mt = myTeam(); saveIcs(mt, null, `${tname(mt).replace(/\W+/g, '-')}-schedule.ics`); });
    on('[data-letin]', b => busy(b, async () => {
      const m = me(), r = joins.find(x => x.uid === b.dataset.letin); if (!m || !r) return;
      const up = { [window.accessPath(m, r.uid)]: r.rel === 'coach' ? 'coach' : 'parent', [`joinRequests/${m}/${r.uid}`]: null };
      if (r.rel !== 'coach' && r.player) up[`${TFAM}/${m}/${ukey(r.uid)}`] = { player: String(r.player).slice(0, 60), name: String(r.name || '').slice(0, 60) };
      try { await window.dbUpdate(up); }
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
      try { r = b.dataset.alertsOn === 'board' ? await window.ScheduleAlerts.turnOn(A.LEAGUE_INBOX, 'coach') : await window.ScheduleAlerts.turnOn(myTeam(), me() ? 'coach' : 'family', me() ? alertPicks() : null); } catch (e) { r = { ok: false }; }
      if (r.ok) window.showToast('Alerts are on for this phone.', 'info');
      else if (r.why === 'blocked') window.showToast('This phone said no to alerts. You can allow them in the browser’s settings.');
      else if (r.why !== 'no') window.showToast('Alerts didn’t turn on. Try again in a minute.');
      draw();
    }));
    fillAlertTest().catch(() => {});
    on('[data-alerts-off]', b => busy(b, async () => { await window.ScheduleAlerts.turnOff(b.dataset.alertsOff === 'board' ? A.LEAGUE_INBOX : myTeam()); window.showToast('Alerts are off for this phone.', 'info'); draw(); }));
    // A coach's picks: saved on the phone, and straight to the league's
    // list when alerts are already on.
    app.querySelectorAll('[data-alert-kind]').forEach(x => x.addEventListener('change', async () => {
      const SA = window.ScheduleAlerts, team = myTeam(); if (!SA || !team || !SA.setPrefs) return;
      const r = await SA.setPrefs(team, 'coach', alertPicks()).catch(() => ({ ok: false }));
      if (!r.ok) window.showToast('That didn’t save. Try again.');
      else if (r.saved) window.showToast('Saved.', 'info');
    }));
    const actAs = app.querySelector('[data-act-as]');
    if (actAs) actAs.addEventListener('change', async () => { view.actAs = actAs.value; await reload(); });
    on('[data-goreq]', async b => {
      const [team, fieldId] = b.dataset.goreq.split('|');
      keepHat(team); who.teamId = team;
      Object.assign(view, { asBoard: false, actAs: '', morePage: '', monday: null, fieldId, tab: 'chat', chat: 'coaches' });
      await start(); window.scrollTo(0, 0);
    });
    const hat = app.querySelector('[data-hat]');
    if (hat) hat.addEventListener('change', async () => {
      const v = hat.value; keepHat(v);
      if (v === HAT_BOARD) { view.asBoard = true; }
      else { view.asBoard = false; if (v !== who.teamId) { who.teamId = v; view.fieldId = ''; } }
      Object.assign(view, { actAs: '', morePage: '', monday: null, month: '', deskMode: '', deskAll: undefined });
      await start();
    });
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
    const text = `Join ${tname(me())} on LYBS Team. Open ${location.origin}${location.pathname}, enter team code ${teamCode}, and sign in with your email.`;
    try { await navigator.clipboard.writeText(text); window.showToast('Invite copied. Paste it in a text or email.', 'info'); }
    catch (e) { sheet(`<h2>Your invite</h2><textarea class="ssInput" rows="4" readonly>${esc(text)}</textarea><button class="ssBtn ssWide" data-close>Done</button>`, el => { const x = el.querySelector('textarea'); x.focus(); x.select(); }); }
  }
  // Who OKs swaps and reads notes for this field: the softball coordinator
  // on a softball field, otherwise the league coordinator.
  const coordName = () => /softball/i.test((fields[view.fieldId] || {}).name || '') ? 'The softball coordinator' : 'The league coordinator';
  async function markRead() {
    const m = me();
    const lids = who.isBoard ? Object.keys(leagueBox).filter(id => leagueBox[id] && !leagueBox[id].read) : [];
    if (lids.length) { await A.markRead(A.LEAGUE_INBOX, lids); lids.forEach(id => { if (leagueBox[id]) leagueBox[id].read = true; }); }
    if (!m) return;
    const ids = Object.keys(inbox).filter(id => inbox[id] && !inbox[id].read);
    if (!ids.length) return;
    await A.markRead(m, ids);
    ids.forEach(id => { if (inbox[id]) inbox[id].read = true; });
  }

  function makeCode() {
    const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint32Array(6);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (let i = 0; i < 6; i++) r[i] = Math.floor(Math.random() * 1e9);
    return Array.from(r, n => ABC[n % ABC.length]).join('');
  }

  /* ---------- Live: a change anyone makes shows up for everyone ----------
     On the real database each open page listens to the field's bookings and
     the coach's messages (Firebase's streaming REST API), and redraws when
     one changes. Everything else that can change comes with a booking or a
     message, or waits for the one-minute check. A check also runs when the
     phone comes back to the page. While a pop-up is open or someone is
     typing, or has typed or ticked something they haven't sent or saved,
     the redraw waits until they're done.

     Keep this list short. Each stream holds a connection open the whole
     time, and a browser allows six to one address over HTTP/1.1, shared by
     every tab. A coach's page used to hold six, so the next tap (Book it)
     could wait forever. The streams also close while the page is hidden. */
  const live = { srcs: [], key: '', poll: null, timer: null, dirty: false, quietUntil: 0 };
  function livePaths() {
    const m = me();
    // The board looking at every field hears them all on the one stream.
    return [deskAllOn() ? T.path.slots('').replace(/\/$/, '') : T.path.slots(view.fieldId)].concat(m ? [T.path.inbox(m)] : [], who.isBoard ? [T.path.inbox(A.LEAGUE_INBOX)] : []); // away games come in with the next check, not a stream of their own
  }
  function liveStart() {
    live.quietUntil = Date.now() + 1500;
    if (document.visibilityState === 'hidden') return;
    const key = livePaths().join('|');
    if (live.key === key && !live.srcs.some(es => es.readyState === 2)) return;
    liveStop(); live.key = key;
    live.poll = setInterval(liveKick, 60000);
    const mock = window.__isMockBackend ? window.__isMockBackend() : true;
    if (mock || !window.EventSource || !window.firebaseAuthed) return;
    livePaths().forEach(async p => {
      try {
        const url = await window.firebaseAuthed(`${window.FIREBASE_DB_URL}/${p}.json`);
        if (live.key !== key) return; // moved on to another field or signed out while waiting
        const es = new EventSource(url);
        let first = true;
        // On every field's stream, the change says which field it's on.
        const which = e => { if (p !== T.path.slots('').replace(/\/$/, '')) return; let ids = ['']; try { const m = JSON.parse(e.data), a = m.path.split('/')[1]; ids = a ? [a] : Object.keys(m.data || {}).map(k => k.split('/')[0]); } catch (x) {} ids.forEach(deskStale); };
        es.addEventListener('put', e => { if (first) { first = false; return; } which(e); liveKick(); });
        es.addEventListener('patch', e => { which(e); liveKick(); });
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
    checkRoles(ROLES_EVERY_MS).catch(() => {});
    // Just redrawn: it's most likely this page's own change coming back. A
    // swap saves in two steps though, so one more look once it's quiet.
    const quiet = live.quietUntil - Date.now();
    clearTimeout(live.timer);
    live.timer = setTimeout(liveRefresh, Math.max(400, quiet));
  }
  // Something on the page is typed, ticked or picked but not saved yet. A
  // redraw would throw it away, so other people's changes wait for it.
  function halfDone() {
    if (app.querySelector('[data-offday][data-new]')) return true;
    return [...app.querySelectorAll('.ssMain input, .ssMain textarea, .ssMain select')].some(x => {
      if (x.tagName === 'SELECT') { const was = [...x.options].findIndex(o => o.defaultSelected); return x.selectedIndex !== Math.max(0, was); }
      return x.type === 'checkbox' || x.type === 'radio' ? x.checked !== x.defaultChecked : x.value !== x.defaultValue;
    });
  }
  // A change that waited for them to finish shows once they've moved on.
  function liveCatchUp() { if (live.dirty) liveKick(); }
  async function liveRefresh() {
    if (!who || !st || !app.querySelector('.ssMain')) return;
    const typing = document.activeElement && /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName) && (document.activeElement.value || '').trim();
    if (document.querySelector('.ssSheetBack, .czScrim') || typing || halfDone() || loading) { live.dirty = true; return; }
    const y = window.scrollY || 0;
    try { await reload(true); } catch (e) { liveStart(); return; } // no signal: keep checking every minute
    window.scrollTo(0, y);
  }
  // The test copy (no database) hears another tab's change this way.
  window.addEventListener('storage', e => { if (e.key === 'lybsBallclubMockDb') { deskStale(); liveKick(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (who && st) { live.quietUntil = 0; deskStale(); liveKick(); } }
    else liveStop();
  });
  document.addEventListener('focusout', () => { if (live.dirty) setTimeout(liveKick, 50); });

  /* ---------- Start ---------- */
  window.SimpleSchedule = { start: () => { liveStop(); tourChecked = false; view = { tab: 'home', first: true, monday: null, fieldId: '', actAs: '', side: 'team' }; return boot(); }, reload: () => reload(), liveRefresh: () => liveRefresh(), _view: () => view, _who: () => who };
  // Signed out in another tab: this one would go on looking signed in while
  // every tap failed.
  if (window.googleAuth && window.googleAuth.onSignedOut) window.googleAuth.onSignedOut(() => {
    if (!who || who.kind !== 'account') return;
    liveStop(); clearTimeout(newTimer);
    document.querySelectorAll('.ssSheetBack').forEach(x => x.remove());
    who = null; st = null;
    signInScreen('You signed out in another tab. Sign in again to go on.');
  });
  async function boot() {
    app = document.getElementById('app');
    // The test copy sets who itself (window.__ssTestWho).
    if (window.__ssTestWho) { const w = window.__ssTestWho(); if (w) { who = w; if (!familiesOn() && !w.isCoach && !w.isBoard) return coachesOnlyScreen({ name: w.name }); return start(); } }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    // An emailed sign-in link comes first, even on a phone that once used a coach code.
    if (window.googleAuth && window.googleAuth.isEmailLink && window.googleAuth.isEmailLink(location.href)) return finishEmailLink();
    if (saved && saved.kind === 'coach' && saved.teamId && window.hasGateSession && window.hasGateSession()) {
      who = { teamId: saved.teamId, isCoach: true, isBoard: false, name: 'Coach', kind: 'coach' };
      return start();
    }
    const fromUrl = cleanCode(new URLSearchParams(location.search).get('join'));
    if (CODE_OK.test(fromUrl)) keepCode(fromUrl);
    if (saved && (saved.kind === 'google' || saved.kind === 'account') && window.googleAuth) {
      // Google's sign-in script didn't load (no signal): without this the page sat on Loading for good.
      if (typeof firebase === 'undefined' && !(window.__isMockBackend && window.__isMockBackend())) return noSignalScreen(() => location.reload());
      window.googleAuth.onReady(user => { if (user) fromAccount(user).catch(() => signInScreen()); else signInScreen(); });
      return;
    }
    if (CODE_OK.test(fromUrl) && !famSongs()) return accountScreen(fromUrl);
    signInScreen();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
