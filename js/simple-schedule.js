/* ============================================================
   Practice Schedule -- the simple page for coaches (schedule.html).

   The board asked (Dec 8, 2026) for scheduling only: a handful of coaches
   booking practice time on a shared field and talking to each other,
   usable by anyone, whatever their comfort with apps. So this page has
   three things and nothing else:
     Schedule  -- the field's week, day by day. Tap Open to book.
     My team   -- what you've booked, nights you can't coach, your calendar.
     Messages  -- answer a swap request, send a note to another coach.

   It is the same schedule as the Coaches app's Field Time tab (the
   fieldSched/ data, js/field-schedule.js's checks and writes, the same
   database rules), just without the rest of the app. A coach who'd
   rather email or use the league's spreadsheet lands in the same place
   (js/schedule-intake.js and apps-script/practice-intake/).

   Sign-in: the team's coach code (the same one the Coaches app uses), or
   Google for board members and invited coaches.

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
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SESSION_KEY = 'lybsScheduleWho'; // {kind: 'coach'|'google', teamId}

  let app = document.getElementById('app');
  let who = null;   // {teamId, isCoach, isBoard, name, kind}
  let view = { tab: 'week', monday: null, fieldId: '', actAs: '' };
  let fields = {}, st = null, inbox = {};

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

  /* ---------- Sign in ---------- */
  function signInScreen(msg) {
    const c = CFG();
    app.innerHTML = `
      <main class="ssSignIn">
        <img src="assets/images/lybs-icon.png" alt="" class="ssCrest" width="72" height="72">
        <h1>Practice Schedule</h1>
        <p class="ssLead">Book practice time on LYBS fields and see who has the field.</p>
        <label class="ssLabel" for="ssCode">Your team’s coach code</label>
        <input id="ssCode" class="ssInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Coach code">
        <button class="ssBtn ssBtnBig" data-go-code>Open my schedule</button>
        <p class="ssErr" role="alert">${esc(msg || '')}</p>
        <button class="ssLink" data-go-google>League board or invited coach? Sign in with Google</button>
        <div class="ssCard ssOther">
          <h2>Not an app person?</h2>
          <p>You can send practice times another way. They land in the same schedule.</p>
          ${otherWaysHtml(c)}
        </div>
      </main>`;
    const input = app.querySelector('#ssCode');
    const go = () => tryCode(input.value);
    app.querySelector('[data-go-code]').addEventListener('click', go);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    app.querySelector('[data-go-google]').addEventListener('click', tryGoogle);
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
    if (!match || match.role !== 'coach') return signInScreen(match ? 'That’s a family code. This page needs the coach code.' : 'That code didn’t work. Check it and try again.');
    try { await window.signInWithGate(match.teamId, 'coach', typed); } catch (e) { return signInScreen('Couldn’t check that code right now. Check your connection and try again.'); }
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'coach', teamId: match.teamId })); } catch (e) {}
    who = { teamId: match.teamId, isCoach: true, isBoard: false, name: 'Coach', kind: 'coach' };
    start();
  }
  async function tryGoogle() {
    if (!window.googleAuth) return signInScreen('Google sign-in isn’t available here.');
    try {
      const user = await window.googleAuth.signIn();
      if (user) await fromGoogle(user);
    } catch (e) { signInScreen('Google sign-in didn’t finish.'); }
  }
  async function fromGoogle(user) {
    window.__activeAuthMode = 'google';
    const token = await window.googleAuth.getIdToken();
    const ids = Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {});
    const [isBoard, ...roles] = await Promise.all([window.dbGet(window.boardMemberPath(user.uid), token).catch(() => null)].concat(ids.map(id => window.dbGet(window.accessPath(id, user.uid), token).catch(() => null))));
    const coachOf = ids.filter((id, i) => roles[i] === 'coach');
    if (!isBoard && !coachOf.length) { window.googleAuth.signOut(); window.__activeAuthMode = ''; return signInScreen('That Google account isn’t a coach or board member yet. Use your team’s coach code instead.'); }
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ kind: 'google' })); } catch (e) {}
    who = { teamId: coachOf[0] || '', isCoach: !!coachOf.length, isBoard: !!isBoard, name: user.name || '', kind: 'google' };
    start();
  }
  function signOut() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    if (who && who.kind === 'google' && window.googleAuth) window.googleAuth.signOut();
    if (window.signOutOfGate) window.signOutOfGate();
    who = null; st = null; view = { tab: 'week', monday: null, fieldId: '', actAs: '' };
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
    const m = me();
    inbox = m ? await A.loadInbox(m) : {};
    if (!view.monday) {
      const s = st.settings, t = today();
      view.monday = T.mondayOf(t < s.seasonStart ? s.seasonStart : (t > s.seasonEnd ? s.seasonEnd : t));
    }
    draw();
  }

  function draw() {
    const m = me();
    const reqs = Object.entries(st.requests || {});
    const toAnswer = m ? reqs.filter(([, r]) => r && r.st === 'pending' && r.to === m) : [];
    const toOk = who.isBoard ? reqs.filter(([, r]) => r && r.st === 'agreed') : [];
    const unread = Object.values(inbox).filter(n => n && !n.read && n.kind !== 'sent').length;
    const badge = toAnswer.length + toOk.length + unread;
    const live = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const teamIds = Object.keys(st.teams);
    app.innerHTML = `
      <header class="ssTop">
        <div class="ssTopRow">
          <img src="assets/images/lybs-icon.png" alt="" width="36" height="36">
          <div class="ssTopText"><div class="ssTitle">Practice Schedule</div>
            <div class="ssSub">${m ? `${esc(tname(m))} · ` : (who.isBoard ? 'League board · ' : '')}${esc(fields[view.fieldId] ? fields[view.fieldId].name : '')}</div></div>
          <button class="ssLink ssSignOut" data-signout>Sign out</button>
        </div>
        ${live.length > 1 && (who.isBoard || !m) ? `<div class="ssFields">${live.map(id => `<button class="ssChip ${id === view.fieldId ? 'ssChipOn' : ''}" data-field="${esc(id)}">${esc(fields[id].name)}</button>`).join('')}</div>` : ''}
        ${who.isBoard ? `<label class="ssActAs">Booking for <select data-act-as><option value="">Pick a team</option>${teamIds.map(id => `<option value="${esc(id)}" ${id === view.actAs ? 'selected' : ''}>${esc(tname(id))}</option>`).join('')}</select></label>` : ''}
        <nav class="ssTabs" role="tablist">
          ${tabBtn('week', 'Schedule')}${m ? tabBtn('mine', 'My team') : ''}${(m || who.isBoard) ? tabBtn('msgs', 'Messages', badge) : ''}
        </nav>
      </header>
      <main class="ssMain">${view.tab === 'mine' && m ? mineHtml(m) : view.tab === 'msgs' && (m || who.isBoard) ? msgsHtml(m, toAnswer, toOk) : weekHtml(m, toAnswer)}</main>`;
    wire();
  }
  function tabBtn(id, label, n) {
    return `<button role="tab" class="ssTab ${view.tab === id ? 'ssTabOn' : ''}" aria-selected="${view.tab === id}" data-tab="${id}">${label}${n ? ` <span class="ssBadge">${n}</span>` : ''}</button>`;
  }

  /* ---------- Schedule: the week, day by day ---------- */
  function weekHtml(m, toAnswer) {
    const s = st.settings, t = today(), days = T.weekDates(view.monday);
    const cap = Number(s.practicesPerWeek) || 0, mine = m ? T.practiceCount(st.slots, m, view.monday) : 0;
    const dayCards = days.map(d => {
      const closed = d >= s.seasonStart && d <= s.seasonEnd ? T.closedWhy(s, d) : '';
      const blocks = closed ? T.blocksFor(Object.assign({}, s, { blackouts: [], closedDays: [] }), d) : T.blocksFor(s, d);
      const extra = T.flatSlots({ [d]: st.slots[d] || {} }).filter(x => !blocks.some(b => b.start === x.time));
      const rows = blocks.map(b => rowHtml(d, b, T.slotAt(st.slots, `${d}/${b.start}`), closed, m, t))
        .concat(extra.map(x => rowHtml(d, { start: x.time, end: x.time, kinds: [] }, x, '', m, t)));
      if (!rows.length) return `<div class="ssDayEmpty ${d === t ? 'ssToday' : ''}"><b>${esc(dayShort(d))}</b> · ${d < s.seasonStart || d > s.seasonEnd ? 'Outside the season' : 'No field time'}</div>`;
      return `<section class="ssDay ${d === t ? 'ssToday' : ''} ${d < t ? 'ssPast' : ''}"><h3>${esc(dayLong(d))}${d === t ? ' <span class="ssNow">Today</span>' : ''}${closed ? ` <span class="ssClosedTag">${esc(closed)}</span>` : ''}</h3>${rows.join('')}</section>`;
    }).join('');
    const end = T.addDays(view.monday, 6);
    return `
      ${toAnswer.length ? `<button class="ssAlert" data-tab="msgs">${esc(tname(toAnswer[0][1].from))} asked for one of your times. Tap to answer.</button>` : ''}
      ${who.isBoard && !m ? '<p class="ssHint">Pick a team under “Booking for” to book for them.</p>' : ''}
      <div class="ssWeekNav">
        <button class="ssArrow" data-week="-1" aria-label="Previous week">‹</button>
        <div class="ssWeekLabel">${esc(dayShort(view.monday).replace(/^\w+ /, ''))} – ${esc(dayShort(end).replace(/^\w+ /, ''))}${view.monday !== T.mondayOf(t) ? ' <button class="ssLink" data-thisweek>This week</button>' : ''}</div>
        <button class="ssArrow" data-week="1" aria-label="Next week">›</button>
      </div>
      ${m ? `<p class="ssCount">${esc(tname(m))}: ${mine}${cap ? ` of ${cap}` : ''} practice${mine === 1 && !cap ? '' : 's'} this week.</p>` : ''}
      <div class="ssWeek">${dayCards}</div>
      <p class="ssHint">Tap <b>Book</b> on an open time. Tap another team’s time to ask for it.</p>`;
  }
  function rowHtml(d, b, slot, closed, m, t) {
    const key = `${d}/${b.start}`, past = d < t;
    if (slot) {
      const end = slot.kind === 'practice' && slot.mins ? addMins(b.start, slot.mins) : (b.end !== b.start ? b.end : '');
      const when = end ? range(b.start, end) : T.fmtTime(b.start);
      const isMine = m && T.involves(slot, m);
      const color = (st.teams[slot.team] && st.teams[slot.team].color) || '#7E8284';
      const what = slot.kind === 'game' ? (isMine ? T.gameLabel(st, slot, m) : `Game: ${tname(slot.team)} vs ${T.oppName(st, slot) || 'TBD'}`) : 'Practice';
      const who2 = slot.kind === 'game' ? '' : tname(slot.team);
      let btn = '';
      if (!past && isMine && slot.kind === 'practice') btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      else if (!past && m && !isMine && slot.kind === 'practice' && !slot.locked) btn = `<button class="ssBtn ssBtnGhost" data-ask="${esc(key)}">Ask</button>`;
      else if (!past && who.isBoard && !m) btn = `<button class="ssBtn ssBtnGhost" data-mine="${esc(key)}">Change</button>`;
      return `<div class="ssRow ${isMine ? 'ssRowMine' : 'ssRowTaken'}" style="--team:${esc(color)}"><div class="ssWhen">${esc(when)}</div><div class="ssWhat"><b>${esc(isMine && slot.kind === 'practice' ? 'Your practice' : (who2 || what))}</b>${who2 && !(isMine && slot.kind === 'practice') ? ` <span class="ssMuted">${esc(what)}</span>` : ''}${slot.locked ? ' <span class="ssMuted">· league</span>' : ''}</div>${btn}</div>`;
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

  /* ---------- My team ---------- */
  function mineHtml(m) {
    const t = today();
    const list = T.flatSlots(st.slots).filter(x => x.date >= t && T.involves(x, m)).sort((a, b) => a.key.localeCompare(b.key));
    const off = (st.unavail || {})[m] || {};
    const offDays = Object.keys(off.days || {}).filter(k => off.days[k]).map(Number);
    return `
      <section class="ssCard">
        <h2>Coming up for ${esc(tname(m))}</h2>
        ${list.length ? list.slice(0, 40).map(x => {
          const end = x.kind === 'practice' && x.mins ? addMins(x.time, x.mins) : '';
          return `<button class="ssListRow" ${x.kind === 'practice' && x.team === m ? `data-mine="${esc(x.key)}"` : 'disabled'}><span class="ssListDay">${esc(dayShort(x.date))}</span><span>${esc(end ? range(x.time, end) : T.fmtTime(x.time))}</span><span class="ssMuted">${esc(x.kind === 'practice' ? 'Practice' : T.gameLabel(st, x, m))}</span></button>`;
        }).join('') : '<p class="ssMuted">Nothing booked yet. Open the Schedule and tap Book on an open time.</p>'}
        ${list.length ? '<button class="ssBtn ssBtnGhost ssWide" data-ics>Add these to my phone’s calendar</button>' : ''}
      </section>
      <section class="ssCard">
        <h2>Nights you can’t coach</h2>
        <p class="ssMuted">Tap the nights that never work. Other coaches see those nights are more likely open.</p>
        <div class="ssDays">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="ssDayBtn ${offDays.includes(d) ? 'ssDayOff' : ''}" data-offday="${d}" aria-pressed="${offDays.includes(d)}">${DAY_SHORT[d]}</button>`).join('')}</div>
        <button class="ssBtn ssWide" data-saveoff>Save</button>
      </section>
      <section class="ssCard ssOther">
        <h2>Other ways to send in times</h2>
        ${otherWaysHtml(CFG())}
      </section>`;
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
        <select id="ssTo" class="ssInput"><option value="*">Every coach on ${esc(fields[view.fieldId].name)}</option>${others.map(id => `<option value="${esc(id)}">${esc(tname(id))}</option>`).join('')}</select>
        <label class="ssLabel" for="ssNote">Message</label>
        <textarea id="ssNote" class="ssInput" rows="3" maxlength="200" placeholder="Running 10 minutes late Tuesday, we’ll be off by 7:10."></textarea>
        <button class="ssBtn ssWide" data-send>Send</button>
      </section>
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
    const close = () => back.remove();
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
    on('[data-tab]', b => { view.tab = b.dataset.tab; draw(); if (view.tab === 'msgs') markRead(); });
    on('[data-field]', async b => { view.fieldId = b.dataset.field; view.monday = null; view.actAs = ''; await reload(); });
    on('[data-week]', b => { view.monday = T.addDays(view.monday, 7 * Number(b.dataset.week)); draw(); });
    on('[data-thisweek]', () => { view.monday = T.mondayOf(today()); draw(); });
    on('[data-book]', b => openBook(b.dataset.book));
    on('[data-mine]', b => openMine(b.dataset.mine));
    on('[data-ask]', b => openAsk(b.dataset.ask));
    on('[data-accept]', b => busy(b, async () => { await A.accept(view.fieldId, b.dataset.accept, opts()); await reload(); }));
    on('[data-decline]', b => busy(b, async () => { await A.decline(view.fieldId, b.dataset.decline, opts()); await reload(); }));
    on('[data-withdraw]', b => busy(b, async () => { await A.withdraw(view.fieldId, b.dataset.withdraw, opts()); await reload(); }));
    on('[data-approve]', b => busy(b, async () => { await A.approve(view.fieldId, b.dataset.approve, opts()); await reload(); }));
    on('[data-turndown]', b => busy(b, async () => { await A.turnDown(view.fieldId, b.dataset.turndown, opts()); await reload(); }));
    on('[data-offday]', b => { b.classList.toggle('ssDayOff'); b.setAttribute('aria-pressed', b.classList.contains('ssDayOff')); });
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
      window.showToast(to === '*' ? 'Sent to every coach on the field.' : `Sent to ${tname(to)}.`, 'info');
      await reload();
    }));
    on('[data-ics]', () => {
      // A page that can't start downloads itself (the test copy) hands the file over here.
      if (window.__ssSaveFile) return window.__ssSaveFile(`${tname(me()).replace(/\W+/g, '-')}-practices.ics`, icsFor(me()));
      const blob = new Blob([icsFor(me())], { type: 'text/calendar' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `${tname(me()).replace(/\W+/g, '-')}-practices.ics`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    });
    const actAs = app.querySelector('[data-act-as]');
    if (actAs) actAs.addEventListener('change', async () => { view.actAs = actAs.value; await reload(); });
  }
  async function markRead() {
    const m = me(); if (!m) return;
    const ids = Object.keys(inbox).filter(id => inbox[id] && !inbox[id].read);
    if (!ids.length) return;
    await A.markRead(m, ids);
    ids.forEach(id => { inbox[id].read = true; });
  }

  /* ---------- Start ---------- */
  window.SimpleSchedule = { start: () => { view = { tab: 'week', monday: null, fieldId: '', actAs: '' }; return boot(); }, reload: () => reload(), _view: () => view, _who: () => who };
  async function boot() {
    app = document.getElementById('app');
    // The test copy sets who itself (window.__ssTestWho).
    if (window.__ssTestWho) { who = window.__ssTestWho(); return start(); }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    if (saved && saved.kind === 'coach' && saved.teamId && window.hasGateSession && window.hasGateSession()) {
      who = { teamId: saved.teamId, isCoach: true, isBoard: false, name: 'Coach', kind: 'coach' };
      return start();
    }
    if (saved && saved.kind === 'google' && window.googleAuth) {
      window.googleAuth.onReady(user => { if (user) fromGoogle(user).catch(() => signInScreen()); else signInScreen(); });
      return;
    }
    signInScreen();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
