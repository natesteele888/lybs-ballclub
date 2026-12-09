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
     Chat      -- the coach's posts to the team, and (coaches) swaps and
                  notes to the other coaches on the field.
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
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SESSION_KEY = 'lybsScheduleWho'; // {kind: 'coach'|'google', teamId}

  let app = document.getElementById('app');
  let who = null;   // {teamId, isCoach, isBoard, name, kind}
  let view = { tab: 'home', monday: null, fieldId: '', actAs: '' };
  let fields = {}, st = null, inbox = {}, leagueBox = {};  // leagueBox: notes to the coordinator, for the board
  let joins = [], teamCode = '', posts = {}, roster = []; // the coach's join requests and team code; the team's updates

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
  function screen(html) { clearTimeout(waitTimer); app.innerHTML = `<main class="ssSignIn"><img src="assets/images/lybs-icon.png" alt="" class="ssCrest" width="72" height="72">${html}</main>`; }
  function signInScreen(msg) {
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
          <div class="ssOther"><h2>Not an app person?</h2><p>Coaches can send practice times another way. They land in the same schedule.</p>${otherWaysHtml(CFG())}</div>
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
  // Step 2: sign in, by an emailed link or Google.
  function accountScreen(c, msg) {
    screen(`
        <h1>${c ? 'Sign in to join' : 'Sign in'}</h1>
        ${c ? `<p class="ssLead">Team code <b class="ssCodeShow">${esc(c)}</b></p>` : '<p class="ssLead">Use the email you joined your team with.</p>'}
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
      try { await window.googleAuth.sendEmailLink(e, back); } catch (err) { return accountScreen(c, 'That didn’t send. Check the address and try again.'); }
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
  function otherWaysHtml(c) {
    return `<ul class="ssWays">
      <li><b>Email</b> ${c.email ? `<a href="mailto:${esc(c.email)}?subject=Practice">${esc(c.email)}</a>` : 'the league'} with your team and the times, like <i>“10U Blue: Tuesdays at 5:30 for 90 minutes. Can’t do Fridays.”</i> You get an email back saying what got booked.</li>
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
  async function allTeams(token) {
    const out = {};
    Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {}).forEach(id => { out[id] = window.TEAM_REGISTRY.teams[id].name || id; });
    try {
      const fs = await A.loadFields();
      const lists = await Promise.all(Object.keys(fs || {}).map(f => window.dbGet(T.path.teams(f), token).catch(() => null)));
      lists.forEach(l => Object.keys(l || {}).forEach(id => { out[id] = (l[id] && l[id].name) || out[id] || id; }));
    } catch (e) {}
    return out;
  }
  // Signed in with an account (emailed link or Google): who are they here?
  async function fromAccount(user) {
    window.__activeAuthMode = 'google';
    // Remember the sign-in, so someone waiting to be let in comes straight back.
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'account' })); } catch (e) {}
    app.innerHTML = '<div class="ssLoading">Signing you in…</div>';
    const token = await window.googleAuth.getIdToken();
    const teams = await allTeams(token), ids = Object.keys(teams);
    const [isBoard, ...roles] = await Promise.all([window.dbGet(window.boardMemberPath(user.uid), token).catch(() => null)].concat(ids.map(id => window.dbGet(window.accessPath(id, user.uid), token).catch(() => null))));
    const coachOf = ids.filter((id, i) => roles[i] === 'coach'), famOf = ids.filter((id, i) => roles[i] === 'parent');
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
    who = null; st = null; view = { tab: 'home', monday: null, fieldId: '', actAs: '' };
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
    const m = me(), mt = myTeam();
    const got = await Promise.all([
      m ? A.loadInbox(m) : {},
      m ? window.dbGet(`joinRequests/${m}`).catch(() => null) : null,
      m ? window.dbGet(`joinCodesByTeam/${m}`).catch(() => null) : null,
      mt ? window.dbGet(`teamFeed/${mt}/posts`).catch(() => null) : null,
      who.isBoard ? A.loadInbox(A.LEAGUE_INBOX) : {},
      mt ? window.dbGet(window.teamPath ? window.teamPath(mt, 'roster') : `teams/${mt}/roster`).catch(() => null) : null,
    ]);
    roster = (Array.isArray(got[5]) ? got[5] : Object.values(got[5] || {})).filter(x => x && x.name);
    leagueBox = got[4] || {};
    inbox = got[0] || {};
    joins = Object.keys(got[1] || {}).map(uid => Object.assign({ uid }, got[1][uid])).filter(r => r.st === 'pending').sort((a, b) => (a.at || 0) - (b.at || 0));
    teamCode = got[2] || '';
    posts = got[3] || {};
    if (!view.monday) {
      const s = st.settings, t = today();
      view.monday = T.mondayOf(t < s.seasonStart ? s.seasonStart : (t > s.seasonEnd ? s.seasonEnd : t));
    }
    if (!['home', 'events', 'week', 'chat', 'more'].includes(view.tab)) view.tab = 'home';
    draw();
    liveStart();
  }

  function draw() {
    const m = me(), mt = myTeam();
    const reqs = Object.entries(st.requests || {});
    const toAnswer = m ? reqs.filter(([, r]) => r && r.st === 'pending' && r.to === m) : [];
    const toOk = who.isBoard ? reqs.filter(([, r]) => r && r.st === 'agreed') : [];
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length + (who.isBoard ? Object.values(leagueBox).filter(n => n && !n.read).length : 0);
    const badge = toAnswer.length + toOk.length + unread;
    const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const teamIds = Object.keys(st.teams);
    const tabs = `${tabBtn('home', mt ? 'Team' : 'Home', m ? joins.length : 0)}${tabBtn('events', 'Events')}${tabBtn('week', 'Field')}${tabBtn('chat', 'Chat', badge)}${tabBtn('more', 'More')}`;
    const fieldName = fields[view.fieldId] ? fields[view.fieldId].name : '';
    const main = { home: homeHtml, events: eventsHtml, week: weekHtml, chat: chatHtml, more: moreHtml }[view.tab] || homeHtml;
    app.innerHTML = `
      <header class="ssTop">
        <div class="ssTopRow">
          <img src="assets/images/lybs-icon.png" alt="" width="32" height="32">
          <div class="ssTopText"><div class="ssTitle">${esc(mt ? tname(mt) : (who.isBoard ? 'League board' : 'Team Schedule'))}</div>
            <div class="ssSub">${mt && (st.teams[mt] || {}).division ? `${esc(st.teams[mt].division)} · ` : ''}${esc(fieldName)} <span class="ssLiveDot" title="Changes show up here as they happen">Live</span></div></div>
        </div>
        ${live.length > 1 && (who.isBoard || !m) ? `<div class="ssFields">${live.map(id => `<button class="ssChip ${id === view.fieldId ? 'ssChipOn' : ''}" data-field="${esc(id)}">${esc(fields[id].name)}</button>`).join('')}</div>` : ''}
        ${who.isBoard ? `<label class="ssActAs">Booking for <select data-act-as><option value="">Pick a team</option>${teamIds.map(id => `<option value="${esc(id)}" ${id === view.actAs ? 'selected' : ''}>${esc(tname(id))}</option>`).join('')}</select></label>` : ''}
        <nav class="ssTabs ssTabsTop" role="tablist">${tabs}</nav>
      </header>
      <main class="ssMain ssMain-${esc(view.tab)}">${main(m, toAnswer, toOk)}</main>
      <nav class="ssTabs ssTabsBottom" aria-label="Sections">${tabs}</nav>`;
    wire();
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
  function weekHtml(m, toAnswer) {
    const s = st.settings, t = today(), days = T.weekDates(view.monday), mt = myTeam();
    const cap = Number(s.practicesPerWeek) || 0, mine = mt ? T.practiceCount(st.slots, mt, view.monday) : 0;
    const parts = days.map(dayParts);
    const times = Array.from(new Set(parts.flatMap(p => p.blocks.map(b => b.start).concat(p.extra.map(x => x.time))))).sort();
    if (!view.day || !days.includes(view.day)) view.day = days.includes(t) ? t : (days.find((d, i) => parts[i].blocks.length) || days[0]);
    const head = days.map(d => { const x = parse(d); return `<button class="ssGD ${d === t ? 'ssGToday' : ''} ${d === view.day ? 'ssGSel' : ''}" data-day="${d}" aria-label="${esc(dayLong(d))}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b></button>`; }).join('');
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
      return `<button class="ssSD ${d === t ? 'ssSDToday' : ''} ${d === view.day ? 'ssSDSel' : ''} ${d < t ? 'ssSDPast' : ''} ${p.closed ? 'ssSDClosed' : ''}" data-day="${d}" aria-label="${esc(say)}" aria-pressed="${d === view.day}"><span>${DAY_SHORT[x.getDay()]}</span><b>${x.getDate()}</b><i class="ssDots">${mineN ? '<em class="ssDotMine"></em>' : ''}${game ? '<em class="ssDotGame"></em>' : ''}${open ? '<em class="ssDotOpen"></em>' : ''}</i></button>`;
    }).join('');
    const dp = parts[days.indexOf(view.day)];
    const detail = dp.blocks.map(b => rowHtml(view.day, b, T.slotAt(st.slots, `${view.day}/${b.start}`), dp.closed, m, t))
      .concat(dp.extra.map(x => rowHtml(view.day, { start: x.time, end: x.time, kinds: [] }, x, '', m, t)));
    return `
      ${toAnswer.length ? `<button class="ssAlert" data-chatgo="coaches">${esc(tname(toAnswer[0][1].from))} asked for one of your times. Tap to answer.</button>` : ''}
      ${who.isBoard && !m ? '<p class="ssHint">Pick a team under “Booking for” to book for them.</p>' : ''}
      <div class="ssWeekNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWeekLabel">${esc(dayShort(view.monday).replace(/^\w+ /, ''))} – ${esc(dayShort(end).replace(/^\w+ /, ''))}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>This week</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
      </div>
      ${mt ? `<p class="ssCount">${esc(tname(mt))}: ${mine}${cap && m ? ` of ${cap}` : ''} practice${mine === 1 && !(cap && m) ? '' : 's'} this week.</p>` : ''}
      <div class="ssSeg" role="group" aria-label="Show"><button data-mode="day" class="${mode === 'day' ? 'ssSegOn' : ''}" aria-pressed="${mode === 'day'}">Day</button><button data-mode="week" class="${mode === 'week' ? 'ssSegOn' : ''}" aria-pressed="${mode === 'week'}">Week</button></div>
      <div class="ssSched ${mode === 'week' ? 'ssModeWeek' : 'ssModeDay'}">
      <div class="ssStrip">${strip}</div>
      <div class="ssKey ssKeyStrip"><span class="ssKDOpen">Open time</span>${mt ? '<span class="ssKDMine">Your team</span>' : ''}<span class="ssKDGame">Game</span></div>
      ${times.length ? `<div class="ssGrid" role="grid"><div class="ssGCorner"></div>${head}${rows}</div>` : '<p class="ssHint">No field time this week.</p>'}
      <div class="ssKey ssKeyGrid"><span class="ssKOpen">Open</span>${mt ? '<span class="ssKMine">Your team</span>' : ''}<span class="ssKTaken">Booked</span><span class="ssKGame">Game</span></div>
      <section class="ssDay" id="ssDayDetail"><h3><button class="ssDStep" data-dstep="-1" aria-label="Day before">‹</button><span class="ssDayName">${esc(dayLong(view.day))}${view.day === t ? ' <span class="ssNow">Today</span>' : ''}${dp.closed ? ` <span class="ssClosedTag">${esc(dp.closed)}</span>` : ''}</span><button class="ssDStep" data-dstep="1" aria-label="Day after">›</button></h3>
        ${detail.length ? detail.join('') : `<p class="ssMuted">${view.day < s.seasonStart || view.day > s.seasonEnd ? 'Outside the season.' : 'No field time this day.'}</p>`}</section>
      </div>
      ${usageHtml()}`;
  }
  // One square of the week: who has it, or Open.
  function cellHtml(d, time, p, m, t) {
    const key = `${d}/${time}`, past = d < t, slot = T.slotAt(st.slots, key), mt = myTeam();
    const b = p.blocks.find(x => x.start === time);
    if (slot) {
      const isMine = mt && T.involves(slot, mt);
      const game = slot.kind === 'game';
      const label = game ? `${short(slot.team)}<i>v</i>${esc(slot.oppTeam ? short(slot.oppTeam) : (slot.opp || 'TBD').slice(0, 5))}` : esc(short(slot.team));
      let act = `data-day="${d}"`;
      if (!past && m && isMine && !game) act = `data-mine="${esc(key)}"`;
      else if (!past && m && !isMine && !game && !slot.locked) act = `data-ask="${esc(key)}"`;
      else if (!past && who.isBoard && !m) act = `data-mine="${esc(key)}"`;
      const tip = `${tname(slot.team)} ${game ? T.gameLabel(st, slot, slot.team) : 'practice'}, ${dayShort(d)} ${T.fmtTime(time)}`;
      return `<button class="ssCell ${game ? 'ssCellGame' : 'ssCellTaken'} ${isMine ? 'ssCellMine' : ''} ${past ? 'ssCellPast' : ''}" style="--team:${esc(teamColor(slot.team))}" ${act} aria-label="${esc(tip)}"><span>${label}</span>${!game && slot.mins ? `<small>${slot.mins}m</small>` : ''}</button>`;
    }
    if (!b) return '<div class="ssCell ssCellNone" aria-hidden="true"></div>';
    if (p.closed) return `<button class="ssCell ssCellClosed" data-day="${d}" aria-label="Field closed ${esc(dayShort(d))}"><span>Closed</span></button>`;
    if (past) return `<div class="ssCell ssCellPast ssCellOpenPast" aria-hidden="true"></div>`;
    if (!(b.kinds || []).includes('practice')) return `<button class="ssCell ssCellGameOnly" data-day="${d}" aria-label="Kept for games"><span>Games</span></button>`;
    if (m && T.canBook(st, m, key, 'practice', today()).ok) return `<button class="ssCell ssCellOpen" data-book="${esc(key)}" aria-label="Open ${esc(dayShort(d))} ${esc(T.fmtTime(time))}, tap to book"><span>Open</span><small>+</small></button>`;
    return `<button class="ssCell ssCellOpen ssCellNo" data-day="${d}" aria-label="Open ${esc(dayShort(d))} ${esc(T.fmtTime(time))}"><span>Open</span></button>`;
  }
  // Field use over the next weeks: each team's practices and games, and
  // how many practice times are still open.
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
      let btn = '';
      if (!past && m && isMine && slot.kind === 'practice') btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      else if (!past && m && !isMine && slot.kind === 'practice' && !slot.locked) btn = `<button class="ssBtn ssBtnGhost" data-ask="${esc(key)}">Ask</button>`;
      else if (!past && who.isBoard && !m) btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      return `<div class="ssRow ${isMine ? 'ssRowMine' : 'ssRowTaken'}" style="--team:${esc(color)}"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${esc(isMine && slot.kind === 'practice' ? `${m ? 'Your' : tname(mt)} practice` : (who2 || what))}</b>${who2 && !(isMine && slot.kind === 'practice') ? ` <span class="ssMuted">${esc(what)}</span>` : ''}${slot.note && isMine ? ` <span class="ssMuted">· ${esc(slot.note)}</span>` : ''}${slot.locked ? ' <span class="ssMuted">· league</span>' : ''}</div>${btn}</div>`;
    }
    const when = b.end !== b.start ? range(b.start, b.end) : T.fmtTime(b.start);
    if (closed) return `<div class="ssRow ssRowClosed"><div class="ssWhen">${esc(when)}</div><div class="ssWhat">Field closed</div></div>`;
    if (past) return `<div class="ssRow ssRowPast"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">Open</div></div>`;
    const practiceOK = (b.kinds || []).includes('practice');
    if (!practiceOK) return `<div class="ssRow ssRowGameOnly"><div class="ssWhen">${esc(when)}</div><div class="ssWhat ssMuted">Kept for games</div></div>`;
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
     the time each ends. Practices have a blue bar, games a gold one. */
  function eventsFor(team) {
    return T.flatSlots(st.slots).filter(x => !team || T.involves(x, team))
      .map(x => Object.assign({}, x, { end: x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : '' }));
  }
  function evTitle(x, team) {
    if (x.kind === 'game') return team ? T.gameLabel(st, x, team) : `${tname(x.team)} vs ${T.oppName(st, x) || 'TBD'}`;
    return team ? 'Practice' : `${tname(x.team)} practice`;
  }
  // What tapping an event does: a coach changes their own practice, anything
  // else opens that day on the Field.
  function evAct(x, t) {
    const m = me();
    if (x.date >= t && ((m && x.team === m && x.kind === 'practice') || (who.isBoard && !m))) return `data-mine="${esc(x.key)}"`;
    return `data-goday="${esc(x.date)}"`;
  }
  function soonWord(d, t) {
    const n = Math.round((parse(d) - parse(t)) / 864e5);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 && n < 7 ? `In ${n} days` : '';
  }
  function evRow(x, team, t) {
    const dt = parse(x.date), soon = x.date === t;
    const place = fields[view.fieldId] ? fields[view.fieldId].name : '';
    return `<button class="ssEv ${x.kind === 'game' ? 'ssEvGame' : 'ssEvPractice'} ${x.date < t ? 'ssEvPast' : ''}" ${evAct(x, t)}>
      <span class="ssEvDate"><span>${DAY_SHORT[dt.getDay()]}</span><b>${dt.getDate()}</b>${soon ? '<em>Today</em>' : ''}</span>
      <span class="ssEvBody"><span class="ssEvTop"><b class="ssEvTitle">${esc(evTitle(x, team))}</b><span class="ssEvTime">${esc(x.end ? range(x.time, x.end) : T.fmtTime(x.time))}</span></span>
        <span class="ssEvPlace">${esc(place)}${x.note && team ? ` · ${esc(x.note)}` : ''}</span></span></button>`;
  }
  function eventsHtml() {
    const mt = myTeam(), t = today(), all = !mt || !!view.allTeams;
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
      ${mt ? `<div class="ssSwitchRow"><span>All teams on ${esc(fields[view.fieldId] ? fields[view.fieldId].name : 'the field')}</span><button class="ssSwitch ${all ? 'ssSwitchOn' : ''}" role="switch" aria-checked="${all}" aria-label="Show all teams" data-allteams></button></div>` : ''}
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
      : (m ? `<button class="ssPeople" data-roster><span class="ssFaces"><i>+</i></span><span class="ssPeopleText"><b>Invite your team</b><span>Share the team code</span></span><span class="ssChev" aria-hidden="true">›</span></button>` : '');
    const chips = m ? `<button class="ssChipBtn ssChipBtnOn" data-tab="week">Book a time</button><button class="ssChipBtn" data-roster>Invite</button><button class="ssChipBtn" data-chatgo="team">Post an update</button><button class="ssChipBtn" data-chatgo="coaches">Message coaches</button>`
      : mt ? `<button class="ssChipBtn ssChipBtnOn" data-ics>Add to my calendar</button><button class="ssChipBtn" data-chatgo="team">Team updates</button><button class="ssChipBtn" data-tab="week">Field</button>`
      : `<button class="ssChipBtn ssChipBtnOn" data-tab="week">Field</button><button class="ssChipBtn" data-chatgo="coaches">Notes and swaps</button>`;
    const post = mt ? Object.keys(posts || {}).map(id => posts[id]).filter(p => p && p.ok && p.text).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0))[0] : null;
    const nextCard = next ? (() => {
      const dt = parse(next.date), when = soonWord(next.date, t);
      return `<button class="ssNext ${next.kind === 'game' ? 'ssEvGame' : 'ssEvPractice'}" ${evAct(next, t)}>
        <span class="ssEvDate"><span>${MONTHS[dt.getMonth()]}</span><b>${dt.getDate()}</b><em>${esc(when || DAY_SHORT[dt.getDay()])}</em></span>
        <span class="ssEvBody"><span class="ssEvTop"><b class="ssEvTitle">${esc(evTitle(next, mt))}</b><span class="ssEvTime">${esc(next.end ? range(next.time, next.end) : T.fmtTime(next.time))}</span></span>
          <span class="ssEvPlace">${esc(f.name || '')}</span>${next.note && mt ? `<span class="ssEvNote">${esc(next.note)}</span>` : ''}</span></button>`;
    })() : `<div class="ssEmpty">${m ? 'Nothing booked yet.<br><button class="ssBtn" data-tab="week">Book a practice time</button>' : 'Nothing on the calendar yet.'}</div>`;
    return `
      <section class="ssHero" style="--team:${esc(mt ? teamColor(mt) : '#2E52E8')}">
        <div class="ssBanner" aria-hidden="true"></div>
        <div class="ssCrestRing"><img src="assets/images/lybs-icon.png" alt="LYBS"></div>
        <h1 class="ssTeamName">${esc(title)}</h1>
        ${sub ? `<p class="ssTeamSub">${esc(sub)}</p>` : ''}
        <div class="ssHeroBtns"><button class="ssPill" data-tab="events">Schedule</button>${mt ? '<button class="ssPill ssPillOn" data-roster>View roster</button>' : '<button class="ssPill ssPillOn" data-tab="week">Field</button>'}</div>
        ${people}
      </section>
      <div class="ssChipRow">${chips}</div>
      ${m ? joinsHtml() : ''}
      ${toAnswer.length ? `<button class="ssAlert" data-chatgo="coaches">${esc(tname(toAnswer[0][1].from))} asked for one of your times. Tap to answer.</button>` : ''}
      ${toOk.length ? `<button class="ssAlert" data-chatgo="coaches">${toOk.length} swap${toOk.length === 1 ? '' : 's'} waiting for your OK. Tap to see.</button>` : ''}
      <div class="ssSecHead"><h2>Up next</h2><button class="ssLink" data-tab="events">See all</button></div>
      ${nextCard}
      ${later.length ? `<div class="ssEvList ssLater">${later.map(x => evRow(x, mt, t)).join('')}</div>` : ''}
      ${post ? `<div class="ssSecHead"><h2>From the coach</h2><button class="ssLink" data-chatgo="team">All updates</button></div>
        <button class="ssPost" data-chatgo="team"><span>${esc(post.text)}</span><span class="ssMuted ssSmall">${esc(post.by || 'Coach')} · ${esc(ago(post.ok || post.at))}</span></button>` : ''}`;
  }

  /* ---------- Chat: the team's updates, and notes between coaches ---------- */
  function chatWhich() {
    const mt = myTeam(), coachSide = !!(me() || who.isBoard);
    if (!mt) return 'coaches';
    if (!coachSide) return 'team';
    return view.chat === 'coaches' ? 'coaches' : 'team';
  }
  function chatHtml(m, toAnswer, toOk) {
    const mt = myTeam(), which = chatWhich();
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length + toAnswer.length + toOk.length;
    const seg = mt && (m || who.isBoard) ? `<div class="ssPills" role="group" aria-label="Show"><button class="ssPill ${which === 'team' ? 'ssPillOn' : ''}" data-chatgo="team" aria-pressed="${which === 'team'}">Team</button><button class="ssPill ${which === 'coaches' ? 'ssPillOn' : ''}" data-chatgo="coaches" aria-pressed="${which === 'coaches'}">Coaches${unread ? ` <span class="ssBadge">${unread}</span>` : ''}</button></div>` : '';
    return seg + (which === 'team' ? newsHtml(mt, !!m) : msgsHtml(m, toAnswer, toOk));
  }

  /* ---------- More: the team's settings ---------- */
  function moreHtml(m) {
    const mt = myTeam(), coach = !!m, off = coach ? ((st.unavail || {})[m] || {}) : {};
    const offDays = Object.keys(off.days || {}).filter(k => off.days[k]).map(Number);
    return `
      ${coach ? teamNameHtml(m) : ''}
      ${coach ? `<section class="ssCard">
        <h2>Team code</h2>
        ${teamCode ? `<div class="ssBigCode">${esc(teamCode)}</div>
          <p class="ssMuted">Players and families type this on this page, sign in with their email and say who they are. You let them in on the Team page.</p>
          <div class="ssBtnRow"><button class="ssBtn" data-copyinvite>Copy an invite</button><button class="ssBtn ssBtnGhost" data-newcode>Make a new code</button></div>`
        : `<p class="ssMuted">Make a code to hand out to your players and families. They use it to join and see the schedule.</p><button class="ssBtn ssWide" data-newcode>Make a team code</button>`}
      </section>` : ''}
      ${mt ? alertsHtml(mt, coach) : ''}
      ${mt ? `<section class="ssCard"><h2>Phone calendar</h2><p class="ssMuted">Put ${esc(tname(mt))}’s practices and games on your phone’s calendar.</p><button class="ssBtn ssBtnGhost ssWide" data-ics>Add to my phone’s calendar</button></section>` : ''}
      ${coach ? `<section class="ssCard">
        <h2>Nights you can’t coach</h2>
        <p class="ssMuted">Tap the nights that never work. Other coaches see those nights are more likely open.</p>
        <div class="ssDays">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="ssDayBtn ${offDays.includes(d) ? 'ssDayOff' : ''}" data-offday="${d}" aria-pressed="${offDays.includes(d)}">${DAY_SHORT[d]}</button>`).join('')}</div>
        <button class="ssBtn ssWide" data-saveoff>Save</button>
      </section>
      <section class="ssCard ssOther">
        <h2>Other ways to send in times</h2>
        ${otherWaysHtml(CFG())}
      </section>` : ''}
      <section class="ssCard"><h2>Signed in</h2><p class="ssMuted">${esc(who.name || (coach ? 'Coach' : 'Team member'))}${mt ? ` · ${esc(tname(mt))}` : (who.isBoard ? ' · League board' : '')}</p><button class="ssBtn ssBtnGhost ssWide" data-signout>Sign out</button></section>`;
  }

  // The roster: players from the team's roster, and the team code for the coach.
  function openRoster() {
    const m = me(), mt = myTeam(); if (!mt) return;
    const rows = roster.map(r => `<div class="ssRosterRow"><i class="ssFace">${esc(r.number || String(r.name).trim()[0] || '?')}</i><div><b>${esc(r.name)}</b>${r.number || r.position ? `<div class="ssMuted ssSmall">${r.number ? `#${esc(r.number)}` : ''}${r.number && r.position ? ' ' : ''}${esc(r.position || '')}</div>` : ''}</div></div>`).join('');
    sheet(`
      <div class="ssSheetTop"><h2>Roster</h2><button class="ssX" data-close aria-label="Close">×</button></div>
      ${m ? `<div class="ssInvite"><b>Invite or add people</b>
        ${teamCode ? `<div class="ssBigCode">${esc(teamCode)}</div><button class="ssBtn ssWide" data-copyinvite>Share the team code</button>`
          : '<p class="ssMuted ssSmall">Make a code to hand out. People sign in with their email and you let them in.</p><button class="ssBtn ssWide" data-newcode>Make a team code</button>'}</div>` : ''}
      ${m && joins.length ? `<p class="ssMuted ssSmall">${joins.length} waiting to join. Let them in on the Team page.</p>` : ''}
      <h3 class="ssMonth">Players</h3>
      ${rows || `<p class="ssMuted">${m ? 'No players listed yet.' : 'The coach hasn’t listed players yet.'}</p>`}`,
    (el, close) => {
      const c = el.querySelector('[data-copyinvite]'); if (c) c.addEventListener('click', () => copyInvite());
      const n = el.querySelector('[data-newcode]'); if (n) n.addEventListener('click', async () => { close(); await newCode(); });
    });
  }

  // Phone alerts (js/schedule-alerts.js).
  function alertsHtml(m, coach) {
    const SA = window.ScheduleAlerts; if (!SA) return '';
    const s = SA.state(m);
    const what = coach ? 'another coach asks for a swap or sends a note, someone asks to join, or your team’s schedule changes' : 'the coach posts an update or the team’s schedule changes';
    const body = {
      on: `<p class="ssMuted">This phone gets a buzz when ${esc(what)}.</p><button class="ssBtn ssBtnGhost ssWide" data-alerts-off>Turn off alerts</button>`,
      off: `<p class="ssMuted">Get a buzz on this phone when ${esc(what)}.</p><button class="ssBtn ssWide" data-alerts-on>Turn on alerts</button>`,
      blocked: '<p class="ssMuted">This phone has alerts blocked for this page. Allow notifications for this site in your browser’s settings, then come back here.</p>',
      iphone: '<p class="ssMuted">On an iPhone, tap Share, then Add to Home Screen. Open the Team Schedule from your home screen and turn alerts on there.</p>',
      unsupported: '<p class="ssMuted">This browser can’t show alerts. Chrome on Android works, and so does an iPhone once the page is on its home screen.</p>',
      soon: '<p class="ssMuted">Phone alerts are coming soon.</p>',
    }[s] || '';
    return `<section class="ssCard ssAlerts"><h2>${s === 'on' ? 'Phone alerts are on' : 'Phone alerts'}</h2>${body}</section>`;
  }

  /* ---------- Updates: the coach's posts and the team's schedule changes ---------- */
  function newsHtml(m, coach) {
    const list = Object.keys(posts || {}).map(id => Object.assign({ id }, posts[id])).filter(p => p.ok && p.text).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0)).slice(0, 30);
    const changes = Object.values(st.log || {}).filter(l => l && l.team === m).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 15);
    return `
      ${coach ? `<section class="ssCard"><h2>Post an update</h2>
        <textarea id="ssPost" class="ssInput" rows="3" maxlength="500" placeholder="Practice moves to 6 tonight. Bring water."></textarea>
        <button class="ssBtn ssWide" data-post>Post to the team</button>
        <p class="ssMuted ssSmall">Everyone on ${esc(tname(m))} sees it here.</p></section>` : ''}
      <section class="ssCard"><h2>From the coach</h2>
        ${list.length ? list.map(p => `<div class="ssMsg"><div>${esc(p.text)}</div><div class="ssMuted ssMsgWhen">${esc(p.by || 'Coach')} · ${esc(ago(p.ok || p.at))}</div></div>`).join('') : '<p class="ssMuted">No updates yet.</p>'}</section>
      <section class="ssCard"><h2>Schedule changes</h2>
        ${changes.length ? changes.map(l => `<div class="ssMsg"><div>${esc(l.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(l.at))}</div></div>`).join('') : '<p class="ssMuted">No changes yet.</p>'}</section>`;
  }

  /* ---------- Messages ---------- */
  function msgsHtml(m, toAnswer, toOk) {
    const s = st.settings;
    const when = key => { const sl = T.slotAt(st.slots, key); return key ? T.fmtKey(key, s, sl) : ''; };
    const reqs = Object.entries(st.requests || {});
    const asked = m ? reqs.filter(([, r]) => r && (r.st === 'pending' || r.st === 'agreed') && r.from === m) : [];
    const waitingOk = m ? reqs.filter(([, r]) => r && r.st === 'agreed' && r.to === m) : [];
    const items = Object.entries(inbox).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30);
    const others = Object.keys(st.teams).filter(id => id !== m);
    const coord = coordName();
    const toBoard = who.isBoard ? Object.entries(leagueBox).filter(([, n]) => n).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 30) : [];
    return `
      ${toOk.length ? `<section class="ssCard ssCardHot"><h2>Waiting for your OK</h2><p class="ssMuted">Both coaches said yes. Nothing moves until you OK it.</p>
        ${toOk.map(([rid, r]) => `<div class="ssReq"><div>${r.give ? `Swap ${esc(tname(r.from))}’s <b>${esc(when(r.give))}</b> for ${esc(tname(r.to))}’s <b>${esc(when(r.want))}</b>` : `Give ${esc(tname(r.to))}’s <b>${esc(when(r.want))}</b> to ${esc(tname(r.from))}`}${r.note ? `<div class="ssMuted">“${esc(r.note)}”</div>` : ''}</div>
          <div class="ssReqBtns"><button class="ssBtn" data-approve="${esc(rid)}">OK it</button><button class="ssBtn ssBtnGhost" data-turndown="${esc(rid)}">Turn down</button></div></div>`).join('')}</section>` : ''}
      ${toAnswer.length ? `<section class="ssCard ssCardHot"><h2>Needs your answer</h2>
        ${toAnswer.map(([rid, r]) => `<div class="ssReq"><div><b>${esc(tname(r.from))}</b> ${r.give ? `would trade their <b>${esc(when(r.give))}</b> for your <b>${esc(when(r.want))}</b>` : `asks for your <b>${esc(when(r.want))}</b>`}${r.note ? `<div class="ssMuted">“${esc(r.note)}”</div>` : ''}</div>
          <div class="ssReqBtns"><button class="ssBtn" data-accept="${esc(rid)}">Yes</button><button class="ssBtn ssBtnGhost" data-decline="${esc(rid)}">No thanks</button></div></div>`).join('')}
        <p class="ssMuted">After your yes, the league coordinator OKs it and the times move.</p></section>` : ''}
      ${asked.length || waitingOk.length ? `<section class="ssCard"><h2>Waiting</h2>
        ${asked.map(([rid, r]) => `<div class="ssReq"><div>${r.st === 'agreed' ? `${esc(tname(r.to))} said yes to <b>${esc(when(r.want))}</b>. Waiting on the coordinator.` : `You asked ${esc(tname(r.to))} for <b>${esc(when(r.want))}</b>.`}</div><div class="ssReqBtns"><button class="ssBtn ssBtnGhost" data-withdraw="${esc(rid)}">Cancel</button></div></div>`).join('')}
        ${waitingOk.map(([, r]) => `<div class="ssReq"><div>You said yes to ${esc(tname(r.from))} for <b>${esc(when(r.want))}</b>. Waiting on the coordinator.</div></div>`).join('')}</section>` : ''}
      <section class="ssCard">
        <h2>Send a note</h2>
        <label class="ssLabel" for="ssTo">To</label>
        <select id="ssTo" class="ssInput"><option value="*">Every coach on ${esc(fields[view.fieldId].name)}</option>${m ? `<option value="${A.LEAGUE_INBOX}">${esc(coord)}</option>` : ''}${others.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>
        <label class="ssLabel" for="ssNote">Message</label>
        <textarea id="ssNote" class="ssInput" rows="3" maxlength="200" placeholder="Running 10 minutes late Tuesday, we’ll be off by 7:10."></textarea>
        <button class="ssBtn ssWide" data-send>Send</button>
      </section>
      ${who.isBoard ? `<section class="ssCard"><h2>Notes to the coordinator</h2>
        ${toBoard.length ? toBoard.map(([, n]) => `<div class="ssMsg ${n.read ? '' : 'ssMsgNew'}"><div>${esc(n.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(n.at))}</div></div>`).join('') : '<p class="ssMuted">No notes yet.</p>'}</section>` : ''}
      ${m ? `<section class="ssCard"><h2>Messages</h2>
        ${items.length ? items.map(([id, n]) => `<div class="ssMsg ${n.read || n.kind === 'sent' ? '' : 'ssMsgNew'}"><div>${esc(n.text)}</div><div class="ssMuted ssMsgWhen">${esc(ago(n.at))}</div></div>`).join('') : '<p class="ssMuted">No messages yet.</p>'}</section>` : ''}`;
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
  function busy(btn, fn) {
    if (btn.disabled) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    return Promise.resolve(fn()).finally(() => { btn.disabled = false; btn.textContent = label; });
  }

  function openBook(key) {
    const m = me(), s = st.settings, [d, t] = key.split('/');
    const b = T.blocksFor(s, d).find(x => x.start === t);
    if (!b) return;
    const lens = T.practiceLengths(s, d, b);
    const weekly = T.planImport(st, [{ team: m, day: parse(d).getDay(), start: t, kind: 'practice', mins: lens[lens.length - 1] }], d).filter(p => p.ok).length;
    sheet(`
      <h2>Book a practice</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))} · ${esc(fields[view.fieldId].name)}</p>
      <p class="ssLabel">How long?</p>
      <div class="ssLens">${lens.map((l, i) => `<button class="ssLen ${i === lens.length - 1 ? 'ssLenOn' : ''}" data-len="${l}">${esc(lenWords(l))}<span class="ssMuted"> to ${esc(T.fmtTime(addMins(t, l)))}</span></button>`).join('')}</div>
      ${weekly > 1 ? `<label class="ssCheck"><input type="checkbox" data-weekly> Every ${esc(DAY_LONG[parse(d).getDay()])} at ${esc(T.fmtTime(t))} while it’s open <span class="ssMuted">(about ${weekly} weeks)</span></label>` : ''}
      <label class="ssLabel" for="ssBookNote">Note <span class="ssMuted">(optional)</span></label>
      <input id="ssBookNote" class="ssInput" maxlength="120" placeholder="Pitchers only, bring helmets">
      <div class="ssSheetBtns"><button class="ssBtn ssBtnBig" data-do>Book it</button><button class="ssBtn ssBtnGhost" data-close>Cancel</button></div>`,
    (el, close) => {
      let len = lens[lens.length - 1];
      el.querySelectorAll('[data-len]').forEach(x => x.addEventListener('click', () => { len = Number(x.dataset.len); el.querySelectorAll('[data-len]').forEach(y => y.classList.toggle('ssLenOn', y === x)); }));
      el.querySelector('[data-do]').addEventListener('click', e => busy(e.target, async () => {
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

  function openAsk(key) {
    const m = me(), slot = T.slotAt(st.slots, key), [d, t] = key.split('/');
    if (!slot) return;
    const mineUp = T.flatSlots(st.slots).filter(x => x.date >= today() && x.team === m && x.kind === 'practice' && !x.locked).sort((a, b) => a.key.localeCompare(b.key));
    sheet(`
      <h2>Ask ${esc(tname(slot.team))}</h2>
      <p class="ssBig">${esc(dayLong(d))}<br>${esc(T.fmtTime(t))}</p>
      <p class="ssMuted">They get your request in Messages. If they say yes, the league coordinator OKs it and the time moves to you.</p>
      ${mineUp.length ? `<label class="ssLabel" for="ssGive">Offer one of your times in trade? <span class="ssMuted">(optional)</span></label>
      <select id="ssGive" class="ssInput"><option value="">No trade, just ask</option>${mineUp.map(x => `<option value="${esc(x.key)}">${esc(T.fmtKey(x.key, st.settings, x))}</option>`).join('')}</select>` : ''}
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
  function icsFor(m) {
    const t = today(), f = fields[view.fieldId];
    const list = T.flatSlots(st.slots).filter(x => x.date >= t && T.involves(x, m));
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const ev = list.map(x => {
      const end = x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : addMins(x.time, 90);
      const d = x.date.replace(/-/g, '');
      return ['BEGIN:VEVENT', `UID:${x.key.replace(/\W/g, '')}-${m}@lybs-practice`, `DTSTAMP:${stamp}`, `DTSTART;TZID=America/New_York:${d}T${x.time}00`, `DTEND;TZID=America/New_York:${d}T${end}00`,
        `SUMMARY:${(x.kind === 'practice' ? `${tname(m)} practice` : T.gameLabel(st, x, m)).replace(/[,;]/g, ' ')}`, `LOCATION:${String(f ? f.name : '').replace(/[,;]/g, ' ')}`, 'END:VEVENT'].join('\r\n');
    });
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LYBS//Practice Schedule//EN'].concat(ev, ['END:VCALENDAR']).join('\r\n') + '\r\n';
  }

  /* ---------- Wiring ---------- */
  function wire() {
    const on = (sel, fn) => app.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => fn(b, e)));
    on('[data-signout]', signOut);
    on('[data-tab]', b => { view.tab = b.dataset.tab; draw(); window.scrollTo(0, 0); if (view.tab === 'chat' && chatWhich() === 'coaches') markRead(); });
    on('[data-chatgo]', b => { view.tab = 'chat'; view.chat = b.dataset.chatgo; draw(); window.scrollTo(0, 0); if (chatWhich() === 'coaches') markRead(); });
    on('[data-goday]', b => { const d = b.dataset.goday; view.tab = 'week'; view.day = d; view.monday = T.mondayOf(d); draw(); window.scrollTo(0, 0); });
    on('[data-evpast]', b => { view.evPast = b.dataset.evpast === '1'; draw(); });
    on('[data-allteams]', () => { view.allTeams = !view.allTeams; draw(); });
    on('[data-roster]', () => openRoster());
    on('[data-field]', async b => { view.fieldId = b.dataset.field; view.monday = null; view.actAs = ''; await reload(); });
    on('[data-week]', b => { view.monday = T.addDays(view.monday, 7 * Number(b.dataset.week)); draw(); });
    on('[data-thisweek]', () => { view.monday = T.mondayOf(today()); draw(); });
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
    on('[data-send]', b => busy(b, async () => {
      const text = app.querySelector('#ssNote').value.trim(), to = app.querySelector('#ssTo').value;
      if (!text) { window.showToast('Type a message first.'); return; }
      const ok = await A.sendNote(view.fieldId, me(), to, text, opts());
      if (!ok) { window.showToast('That didn’t send. Try again.'); return; }
      window.showToast(to === '*' ? 'Sent to every coach on the field.' : to === A.LEAGUE_INBOX ? `Sent to ${coordName().replace(/^The/, 'the')}.` : `Sent to ${tname(to)}.`, 'info');
      await reload();
    }));
    on('[data-ics]', () => {
      // A page that can't start downloads itself (the test copy) hands the file over here.
      const mt = myTeam(), name = `${tname(mt).replace(/\W+/g, '-')}-schedule.ics`;
      if (window.__ssSaveFile) return window.__ssSaveFile(name, icsFor(mt));
      const blob = new Blob([icsFor(mt)], { type: 'text/calendar' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    });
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
    on('[data-post]', b => busy(b, async () => {
      const m = me(), text = app.querySelector('#ssPost').value.trim();
      if (!text) { window.showToast('Type the update first.'); return; }
      const now = Date.now(), by = String(who.name || 'Coach').slice(0, 60);
      try { await window.dbPut(`teamFeed/${m}/posts/${window.uid('p')}`, { kind: 'shout', text: text.slice(0, 500), by, uid: who.uid || 'coach', at: now, ok: now, okBy: by, photo: false }); }
      catch (e) { window.showToast('That didn’t post. Try again.'); return; }
      window.showToast('Posted to the team.', 'info'); await reload();
    }));
    on('[data-alerts-on]', b => busy(b, async () => {
      let r;
      try { r = await window.ScheduleAlerts.turnOn(myTeam(), me() ? 'coach' : 'family'); } catch (e) { r = { ok: false }; }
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
  window.SimpleSchedule = { start: () => { liveStop(); view = { tab: 'home', monday: null, fieldId: '', actAs: '' }; return boot(); }, reload: () => reload(), liveRefresh: () => liveRefresh(), _view: () => view, _who: () => who };
  async function boot() {
    app = document.getElementById('app');
    // The test copy sets who itself (window.__ssTestWho).
    if (window.__ssTestWho) { const w = window.__ssTestWho(); if (w) { who = w; return start(); } }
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
