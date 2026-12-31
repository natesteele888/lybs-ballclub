/* The scheduler demo: LYBS Team's own pages on a made-up spring, kept in this
   browser only (js/backend.js MOCK store). Nothing here reaches the league's
   database, email, phones or spreadsheet. A bar at the top switches between
   the board and two coaches, and between the app and the spreadsheet. */
(function () {
  const S = window.DEMO_SEASON, DAY = '2027-05-18', MOCK_KEY = 'lybsBallclubMockDb';
  const IN = window.name === 'dmPhone'; // this page inside the computer view's phone
  window.__TEST_COPY__ = true;
  const Real = Date, off = new Real(DAY + 'T09:00:00').getTime() - Real.now();
  window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } };
  window.fetch = () => Promise.reject(new TypeError('Demo: no live services'));
  const ls = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lset = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} };
  window.SCHEDULE_CONFIG = { email: '', sheetUrl: '' };

  const VIEWS = {
    board: { label: 'Board member', sub: 'every field', who: { teamId: '', coachTeams: [], isCoach: false, isBoard: true, isAdmin: false, name: 'Board member (demo)', uid: 'demo-board', teamNames: {} } },
    majors: { label: 'Majors coach', sub: 'Majors Blue', field: 'marshall-lower', who: { teamId: 'majors-blue', coachTeams: ['majors-blue'], isCoach: true, isBoard: false, name: 'Coach Ottilie Brandt (made up)', uid: 'demo-majors', teamNames: { 'majors-blue': 'Majors Blue' } } },
    minors: { label: 'Minors coach', sub: 'Minors Blue', field: 'mcnally', who: { teamId: 'minors-blue', coachTeams: ['minors-blue'], isCoach: true, isBoard: false, name: 'Coach Fenn Castleton (made up)', uid: 'demo-minors', teamNames: { 'minors-blue': 'Minors Blue' } } }
  };
  let role = VIEWS[ls('dmView')] ? ls('dmView') : 'board', use = !IN && ls('dmUse') === 'sheet' ? 'sheet' : 'app', all = role === 'board';
  window.__ssTestWho = () => Object.assign({ kind: 'demo', isFamily: false, isDev: false }, VIEWS[role].who);
  const stubAuth = { onReady: fn => fn(null), onSignedOut() {}, isSignedIn: () => true, hasSession: () => true, currentUser: () => null, getIdToken: () => Promise.resolve('demo'), isEmailLink: () => false, savedEmail: () => '', signOut: () => { leave(); return Promise.resolve(); } };
  try { Object.defineProperty(window, 'googleAuth', { configurable: true, get: () => stubAuth, set() {} }); } catch (e) {}
  window.__ssSaveFile = async () => { window.showToast('Saving a file is switched off in the demo.', 'info'); };
  function leave() { try { (IN ? window.parent.parent : window.parent).postMessage({ demo: 'signout' }, window.origin); } catch (e) {} }

  function seed(force) {
    if (!force && ls('dmSeed') === window.DEMO_V) return;
    try { localStorage.clear(); localStorage.setItem(MOCK_KEY, JSON.stringify(S)); } catch (e) {}
    lset('dmSeed', window.DEMO_V); lset('dmView', role); lset('dmUse', use);
    const never = String(Real.now() + off + 9e11);
    ['lybsScheduleTourDoneCoach', 'lybsScheduleTourDoneBoard'].forEach(k => lset(k, '1')); lset('lybsScheduleInstallHide', never);
    lset('lybsCoachingShow', JSON.stringify({ level: false, drills: false, plans: false, players: false, guide: false, kids: false, quiz: false, books: false, focus: false }));
  }
  seed(false);
  window.LeagueInfo = { ensureLoaded: () => Promise.resolve({ facilities: window.DEMO_PLACES || [] }) };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id), FS = () => window.FieldSchedule, T = () => FS()._test, A = () => FS().api;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const parse = d => { const p = d.split('-').map(Number); return new Real(p[0], p[1] - 1, p[2], 12); };
  const md = d => { const x = parse(d); return `${MON[x.getMonth()]} ${x.getDate()}`; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let monday = '2027-05-17', pickDay = DAY;
  // A computer gets its own calendar (desk.js); a phone keeps the app's layout.
  const wideMq = window.matchMedia('(min-width: 1024px)'), wide = () => wideMq.matches;
  let desk = null, tab = 'cal';

  /* ---------- The bar ---------- */
  const TRY = {
    board: [['all', 'See every field this week'], ['book', 'Book an open time for a team'], ['ask', 'See what coaches booked']],
    coach: [['book', 'Book an open time'], ['ask', 'Answer a swap request'], ['month', 'See your team’s month']]
  };
  function bar() {
    const pill = (k, on, label, sub, attr) => `<button type="button" class="dmPill ${on ? 'dmOn' : ''}" ${attr}="${k}" aria-pressed="${on}"><b>${esc(label)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</button>`;
    const picks = `<div class="dmGroup" role="group" aria-label="See it as"><span class="dmLbl">See it as</span>${Object.keys(VIEWS).map(k => pill(k, k === role, VIEWS[k].label, wide() ? '' : VIEWS[k].sub, 'data-dmrole')).join('')}</div>
      <div class="dmGroup" role="group" aria-label="Using"><span class="dmLbl">Using</span>${pill('app', use === 'app', 'The app', '', 'data-dmuse')}${wide() ? pill('phone', use === 'phone', 'On a phone', '', 'data-dmuse') : ''}${pill('sheet', use === 'sheet', 'The spreadsheet', '', 'data-dmuse')}</div>`;
    const ends = '<span class="dmEnds"><button type="button" class="dmLink" data-dm="over">Start over</button><button type="button" class="dmLink" data-dm="leave">Sign out</button></span>';
    if (wide()) { $('dmBar').innerHTML = `<div class="dmOne"><b class="dmTag">Demo</b><span class="dmSay">Made-up season, set to <b>Tuesday, May 18</b></span>${picks}${ends}</div>`; return; }
    $('dmBar').innerHTML = `<div class="dmTop"><b class="dmTag">Demo</b><span class="dmSay">Made-up teams and times, set to look like <b>Tuesday, May 18</b>. Nothing you press here touches the real schedule.</span>${ends}</div>
      <div class="dmPicks">${picks}</div>
      ${use === 'app' ? `<div class="dmTry"><span class="dmLbl">Try this</span>${TRY[role === 'board' ? 'board' : 'coach'].map(([k, l], i) => `<button type="button" data-dmtry="${k}"><i>${i + 1}</i>${esc(l)}</button>`).join('')}</div>` : ''}`;
  }
  // The computer view's own header: whose schedule it is, and the sections.
  function head() {
    const n = (document.querySelector('#app [data-tab="chat"] .ssBadge') || {}).textContent, t = (k, l, x) => `<button type="button" class="${tab === k ? 'dmOn' : ''}" data-dmtab="${k}" aria-pressed="${tab === k}">${l}${x ? ` <span>${esc(x)}</span>` : ''}</button>`;
    $('dmHead').innerHTML = `<div><img src="assets/images/lybs-icon.png" alt="" width="40" height="40"><b>${role === 'board' ? 'League board' : esc(VIEWS[role].sub)}</b><nav aria-label="Sections">${t('cal', 'Calendar')}${t('chat', 'Requests', n)}${t('more', 'More')}</nav></div>`;
  }
  // The phone layout on a computer: this same page again in a phone-sized frame,
  // on the same made-up schedule, so a booking made in one shows in the other.
  function drawPhone() {
    $('dmPhone').innerHTML = `<div class="phSay"><h1>On a phone</h1><p>The same app and the same schedule, at phone size. Press anything, just like on a real phone.</p></div><div class="phBody"></div>`;
    const f = document.createElement('iframe'), own = window.frameElement && window.frameElement.srcdoc; f.name = 'dmPhone'; f.title = `The app on a phone, as the ${VIEWS[role].label}`;
    if (own) f.srcdoc = own; else f.src = window.location.href;
    $('dmPhone').querySelector('.phBody').appendChild(f);
  }
  async function show() {
    if (use === 'phone' && !wide()) use = 'app';
    lset('dmView', role); lset('dmUse', use);
    $('dmPhone').hidden = use !== 'phone'; if (use === 'phone') drawPhone(); else $('dmPhone').innerHTML = '';
    bar();
    const big = wide(), cal = big && use === 'app' && tab === 'cal';
    document.body.classList.toggle('dmDesk', big);
    $('dmHead').hidden = !(big && use === 'app'); $('dmCal').hidden = !cal;
    if (big) {
      $('dmAll').hidden = $('dmBack').hidden = true; $('app').hidden = use !== 'app' || cal; $('dmSheet').hidden = use !== 'sheet';
      document.body.classList.toggle('dmSheetOn', use === 'sheet');
      if (use === 'sheet') await drawSheet(); else { if (cal) await desk.draw($('dmCal')); head(); }
      window.scrollTo(0, 0); return;
    }
    const board = use === 'app' && role === 'board' && all;
    $('dmSheet').hidden = use !== 'sheet'; $('dmAll').hidden = !board; $('app').hidden = use !== 'app' || board;
    document.body.classList.toggle('dmSheetOn', use === 'sheet');
    $('dmBack').hidden = !(use === 'app' && role === 'board' && !all);
    if (use === 'sheet') await drawSheet(); else if (board) await drawAll();
    window.scrollTo(0, 0);
  }
  // Someone else opens the app: a fresh start on their own screen.
  async function open() {
    document.querySelectorAll('.ssSheetBack').forEach(x => x.remove());
    await window.SimpleSchedule.start();
    if (wide()) { tab = 'cal'; desk.reset(); return show(); }
    if (role !== 'board') await toTab({ tab: 'week', side: 'team', tmMode: 'month', month: DAY.slice(0, 7), tmDay: DAY });
    await show();
  }
  async function toField(id, day) {
    const v = window.SimpleSchedule._view();
    Object.assign(v, { tab: 'week', side: 'field', fieldId: id, day, monday: T().mondayOf(day), month: day.slice(0, 7), pick: day, wkMode: 'week', morePage: '' });
    await window.SimpleSchedule.reload();
    const x = window.SimpleSchedule._view(); // the first load can put a new view in place
    if (x.fieldId !== id || x.monday !== T().mondayOf(day)) { Object.assign(x, { tab: 'week', side: 'field', fieldId: id, day, monday: T().mondayOf(day), month: day.slice(0, 7), pick: day, wkMode: 'week' }); await window.SimpleSchedule.reload(); }
  }
  async function toTab(set) {
    Object.assign(window.SimpleSchedule._view(), { morePage: '' }, set);
    await window.SimpleSchedule.reload();
  }
  function glow(sel) {
    const el = Array.from(document.querySelectorAll(sel)).find(x => x.offsetParent);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('dmGlow'); setTimeout(() => el.classList.remove('dmGlow'), 4500);
  }
  async function tryIt(k) {
    if (k === 'all') { all = true; return show(); }
    all = false;
    if (k === 'book') { await toField(role === 'board' ? 'marshall-lower' : VIEWS[role].field, DAY); await show(); await wait(150); glow('#app .ssDesk button[data-book], #app [data-book]'); return; }
    if (k === 'ask') { await toTab({ tab: 'chat' }); return show(); }
    if (k === 'month') { await toTab({ tab: 'week', side: 'team', tmMode: 'month', month: DAY.slice(0, 7), tmDay: DAY }); return show(); }
  }

  /* ---------- Every field, one week (board) ---------- */
  async function drawAll() {
    const fields = await A().loadFields(), ids = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    const st = {}; (await Promise.all(ids.map(id => A().loadField(id)))).forEach((x, i) => { st[ids[i]] = x; });
    const days = T().weekDates(monday); if (!days.includes(pickDay)) pickDay = days[0];
    let open = 0, games = 0, pract = 0;
    const cell = (id, d) => {
      const s = st[id].settings, closed = T().closedWhy(s, d), blocks = T().leftBlocks(st[id], d), inSeason = d >= s.seasonStart && d <= s.seasonEnd;
      const items = T().flatSlots({ [d]: st[id].slots[d] || {} }).map(e => ({ t: e.time, e }));
      if (inSeason && !closed && d >= DAY) blocks.forEach(b => { if (!T().slotAt(st[id].slots, `${d}/${b.start}`) && (b.kinds || []).includes('practice')) items.push({ t: b.start, b }); });
      items.sort((a, b) => a.t.localeCompare(b.t));
      const out = items.map(({ t, e }) => {
        const at = `data-dmgo="${id}|${d}"`, tm = T().fmtTime(t).replace(':00', '').replace(' ', '').toLowerCase();
        if (!e) { open++; return `<button type="button" class="dmEv dmOpen" ${at}><small>${tm}</small>Open</button>`; }
        const nm = x => T().teamName(st[id], x), game = e.kind === 'game', offWord = T().offWord(e.st);
        if (game) games++; else pract++;
        const name = game ? `${nm(e.team)} vs ${T().oppName(st[id], e) || 'TBD'}` : nm(e.team);
        return `<button type="button" class="dmEv ${game ? 'dmGame' : 'dmPrac'} ${offWord ? 'dmOff' : ''} ${d < DAY ? 'dmPast' : ''}" ${at}><small>${tm}</small><span>${esc(name)}</span>${offWord ? `<em>${esc(offWord)}</em>` : ''}</button>`;
      });
      T().holdsFor(s, d).forEach(h => out.unshift(`<span class="dmHeld"><small>${T().holdText(h).replace(/^.* the field /, '')}</small>${esc(h.why)}</span>`));
      if (closed && inSeason) out.unshift(`<span class="dmClosed">${esc(closed)}</span>`);
      return `<td class="${d === DAY ? 'dmToday' : ''} ${d === pickDay ? 'dmPick' : ''}">${out.join('') || '<span class="dmNone">No field time</span>'}</td>`;
    };
    const rows = ids.map(id => `<tr><th scope="row"><button type="button" data-dmgo="${id}|${days.includes(DAY) ? DAY : days[0]}">${esc(fields[id].name)}</button><span>${esc((fields[id].divisions || []).join(', '))}</span>${/^passios/.test(id) ? '<span class="dmSample">Sample only. The T-ball coordinator sets the real one.</span>' : ''}</th>${days.map(d => cell(id, d)).join('')}</tr>`).join('');
    $('dmAll').innerHTML = `<div class="dmHead"><img src="assets/images/lybs-icon.png" alt="" width="36" height="36"><div><h1>Every field, week of ${md(monday)}</h1><p>Press any time to open that field on that day. Green is open to book.</p></div>
        <div class="dmNav"><button type="button" data-dmwk="-7" aria-label="Previous week">‹</button><button type="button" data-dmwk="0">This week</button><button type="button" data-dmwk="7" aria-label="Next week">›</button></div></div>
      <div class="dmKey"><span><i class="dmKG"></i>${games} game${games === 1 ? '' : 's'}</span><span><i class="dmKP"></i>${pract} practice${pract === 1 ? '' : 's'}</span><span><i class="dmKO"></i>${open} open time${open === 1 ? '' : 's'}</span></div>
      <div class="dmDays" role="group" aria-label="Day">${days.map(d => `<button type="button" class="${d === pickDay ? 'dmOn' : ''}" data-dmday="${d}"><small>${DOW[parse(d).getDay()]}</small>${parse(d).getDate()}</button>`).join('')}</div>
      <div class="dmWrap"><table class="dmGrid"><thead><tr><th>Field</th>${days.map(d => `<th class="${d === DAY ? 'dmToday' : ''} ${d === pickDay ? 'dmPick' : ''}">${DOW[parse(d).getDay()]} <b>${parse(d).getDate()}</b>${d === DAY ? '<em>Today</em>' : ''}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  /* ---------- The spreadsheet, full screen ----------
     A picture of how the league's Google Sheet would work, on the same
     made-up schedule: one tab a field, only the green cells can change. */
  let shField = '', step = 1, sel = null, done = null;
  async function drawSheet() {
    const I = window.ScheduleIntake, fields = await A().loadFields(), ids = Object.keys(fields).filter(id => fields[id].live).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99));
    if (!ids.includes(shField)) shField = VIEWS[role].field || 'marshall-lower';
    const st = await A().loadField(shField), s = st.settings, from = T().mondayOf(DAY), dates = [];
    for (let i = 1; i < 42; i++) { const d = T().addDays(from, i); if (s.seasonEnd && d > s.seasonEnd) break; dates.push(d); }
    const g = I.grid(st, dates, DAY), teams = Object.keys(st.teams).map(t => st.teams[t].name).sort(), L = i => String.fromCharCode(65 + i), hold = d => T().holdsFor(s, d).map(h => T().holdText(h).replace(' has the field', '')).join(', '), held = dates.some(hold), nCol = g.cols.length + 2 + (held ? 1 : 0);
    let n = 3, week = '', rows = '';
    g.rows.forEach(r => {
      const m = T().mondayOf(r.date), x = parse(r.date);
      if (m !== week) { week = m; n++; rows += `<tr class="shWeek"><td class="shN">${n}</td><td colspan="${nCol}" data-lock>Week of ${md(m)}</td></tr>`; }
      n++;
      rows += `<tr class="${r.date === DAY ? 'shToday' : ''}"><td class="shN">${n}</td><td class="shDate" data-lock data-c="A${n}">${DOW[x.getDay()]}</td><td class="shDate" data-lock data-c="B${n}">${md(r.date)}</td>` + (r.closed ? `<td class="shClosed" colspan="${g.cols.length}" data-lock data-c="C${n}">${esc(r.closed)}</td>` : r.cells.map((c, j) => {
        const ref = `${L(j + 2)}${n}`, k = `${r.date}|${g.cols[j]}`;
        const b = c.kind === 'none' && T().blocksFor(s, r.date).find(x => x.start === g.cols[j]), on = b && T().runsInto(st, `${r.date}/${b.start}`, b.end);
        if (on) return `<td class="sh-taken" data-lock data-c="${ref}" data-why="${esc(`${T().teamName(st, on.team)} has the field from ${T().fmtTime(on.time)} that day, and the times overlap.`)}">Taken</td>`;
        if (c.kind !== 'open') return `<td class="sh-${c.kind} ${done === k ? 'shNew' : ''}" data-lock data-c="${ref}">${esc(c.text)}</td>`;
        return `<td class="sh-open" data-c="${ref}"><select data-shcell="${k}" data-ref="${ref}" aria-label="${esc(`${DOW[x.getDay()]} ${md(r.date)}, ${T().fmtTime(g.cols[j])}, open`)}"><option value="">Open</option>${teams.map(t => `<option>${esc(t)}</option>`).join('')}</select></td>`;
      }).join('')) + (held ? `<td class="sh-hold" data-lock data-c="${L(g.cols.length + 2)}${n}">${esc(hold(r.date))}</td>` : '') + '</tr>';
    });
    const old = $('dmSheet').querySelector('.shWrap'), top = old ? old.scrollTop : 0;
    $('dmSheet').innerHTML = `<div class="shTop"><span class="shLogo" aria-hidden="true"><i></i></span><div><b>LYBS Practice Schedule</b><span>A picture of how the Google Sheet would look. The real one isn’t shared yet.</span></div></div>
      <div class="shFx"><b id="shRef">${sel ? esc(sel.ref) : 'A1'}</b><i>fx</i><span id="shVal">${sel ? esc(sel.val) : 'How to book a practice'}</span></div>
      <div class="shBody"><div class="shWrap"><table class="shT"><thead>
        <tr class="shLet"><td></td>${Array.from({ length: nCol }, (_, i) => `<td>${L(i)}</td>`).join('')}</tr>
        <tr class="shHow"><td class="shN">1</td><td colspan="${nCol}" data-lock data-c="A1"><b>How to book:</b> 1. Pick your field in the tabs at the bottom. 2. Click a green Open cell. 3. Choose your team. That’s it.</td></tr>
        <tr class="shName"><td class="shN">2</td><td colspan="${nCol}" data-lock data-c="A2">${esc(fields[shField].name)}</td></tr>
        <tr class="shHd"><td class="shN">3</td><td data-lock data-c="A3">Day</td><td data-lock data-c="B3">Date</td>${g.cols.map((c, j) => `<td data-lock data-c="${L(j + 2)}3">${T().fmtTime(c)}</td>`).join('')}${held ? `<td data-lock data-c="${L(g.cols.length + 2)}3">Who else has the field</td>` : ''}</tr></thead><tbody>${rows}</tbody></table></div>
        <aside class="shGuide" aria-live="polite" id="shGuide"></aside></div>
      <div class="shTabs" role="group" aria-label="Fields">${ids.map(id => `<button type="button" class="${id === shField ? 'shTabOn' : ''}" data-shfield="${id}">${esc(fields[id].name)}</button>`).join('')}</div>`;
    $('dmSheet').querySelector('.shWrap').scrollTop = top;
    guide(fields[shField].name);
  }
  let note = null, fieldName = '';
  function guide(name) {
    if (name) fieldName = name;
    const li = (i, title, text) => `<li class="${step === i ? 'shNow' : ''} ${step > i ? 'shDone' : ''}"><i>${step > i ? '✓' : i}</i><div><b>${title}</b><span>${text}</span></div></li>`;
    $('shGuide').innerHTML = `<h2>Book a practice</h2><ol>${li(1, 'Pick your field', `You’re on ${esc(fieldName)}. The other fields are the tabs at the bottom.`)}${li(2, 'Click a green Open cell', step >= 3 && sel ? esc(sel.when) : 'Green means nobody has it yet.')}${li(3, 'Choose your team', 'Only this field’s teams are in the list, so there’s nothing to type.')}</ol>
      ${note ? `<div class="shNote ${note.bad ? 'shBad' : ''}"><b>${esc(note.title)}</b><span>${esc(note.text)}</span>${note.app ? '<button type="button" class="dmBtn" data-shapp>See it in the app</button>' : ''}</div>` : ''}
      <p class="shLock"><b>Everything else is locked.</b> Dates, times, games and other teams’ practices can’t be typed over, moved or deleted. To change or cancel a time, use the app.</p>`;
  }
  const LOCKED = { bad: true, title: 'That cell is locked', text: 'Only the green Open cells can be changed, so nothing can be typed in the wrong place.' };

  document.addEventListener('click', async e => {
    const q = s => e.target.closest(s);
    let b;
    if ((b = q('[data-dmrole]'))) { role = b.dataset.dmrole; all = role === 'board'; shField = ''; sel = note = done = null; step = 1; bar(); return open(); }
    if ((b = q('[data-dmuse]'))) { if (use === 'phone' && b.dataset.dmuse === 'app') tab = 'cal'; use = b.dataset.dmuse; step = 1; sel = note = done = null; if (use === 'app') { await window.SimpleSchedule.reload(); } return show(); }
    if (!$('dmCal').hidden && q('#dmCal') && await desk.press(e, () => desk.draw($('dmCal')))) return;
    if ((b = q('[data-dmtab]'))) { tab = b.dataset.dmtab; if (tab !== 'cal') await toTab({ tab }); return show(); }
    // "Field that day" in an event's sheet: that week on the calendar.
    if (wide() && q('[data-ev-day]')) { desk.toWeek(); tab = 'cal'; return show(); }
    if ((b = q('[data-dmtry]'))) return tryIt(b.dataset.dmtry);
    if ((b = q('[data-dm]'))) {
      if (b.dataset.dm === 'leave') return leave();
      if (b.dataset.dm === 'all') { all = true; return show(); }
      seed(true); monday = '2027-05-17'; pickDay = DAY; all = role === 'board'; sel = note = done = null; step = 1; await open(); window.showToast('Back to the start of the demo.', 'info'); return;
    }
    if ((b = q('[data-dmwk]'))) { const n = Number(b.dataset.dmwk); monday = n ? T().addDays(monday, n) : '2027-05-17'; if (!n) pickDay = DAY; else pickDay = monday; return drawAll(); }
    if ((b = q('[data-dmday]'))) { pickDay = b.dataset.dmday; return drawAll(); }
    if ((b = q('[data-dmgo]'))) { const [id, d] = b.dataset.dmgo.split('|'), isOpen = b.classList.contains('dmOpen'); all = false; await toField(id, d); await show(); await wait(120); const r = document.querySelector(`#app [data-dday="${d}"]`); if (r) r.scrollIntoView({ block: 'center' }); if (isOpen) glow(`#app [data-dday="${d}"] [data-book]`); return; }
    if ((b = q('[data-shfield]'))) { shField = b.dataset.shfield; step = 2; sel = note = done = null; await drawSheet(); $('dmSheet').querySelector('.shWrap').scrollTop = 0; return; }
    if (q('[data-shapp]')) { const d = done.split('|')[0], f = shField; use = 'app'; all = false; if (wide()) { if (role !== 'board') { role = Object.keys(VIEWS).find(k => VIEWS[k].field === f) || 'board'; } await window.SimpleSchedule.start(); tab = 'cal'; desk.reset(); if (role === 'board') window.SimpleSchedule._view().fieldId = f; desk.toWeek(d); return show(); } await toField(f, d); return show(); }
    if ((b = q('#dmSheet td[data-lock]'))) { mark(b); if (b.dataset.c) { $('shRef').textContent = b.dataset.c; $('shVal').textContent = b.textContent; } note = b.dataset.why ? { bad: true, title: 'That time is taken', text: b.dataset.why } : LOCKED; guide(); return; }
  });
  const mark = td => { document.querySelectorAll('.shSel').forEach(x => x.classList.remove('shSel')); if (td) td.classList.add('shSel'); };
  document.addEventListener('focusin', e => {
    const c = e.target.closest && e.target.closest('select[data-shcell]'); if (!c) return;
    mark(c.closest('td')); const [d, t] = c.dataset.shcell.split('|');
    sel = { ref: c.dataset.ref, val: 'Open', when: `${DOW[parse(d).getDay()]}, ${md(d)} at ${T().fmtTime(t)}` }; step = 3; note = null;
    $('shRef').textContent = sel.ref; $('shVal').textContent = 'Open'; guide();
  });
  document.addEventListener('change', async e => {
    const c = e.target.closest && e.target.closest('select[data-shcell]'); if (!c || !c.value) return;
    const [d, t] = c.dataset.shcell.split('|'), team = c.value; c.disabled = true;
    const r = await window.ScheduleIntake.claimCell(shField, d, t, team, { label: 'league spreadsheet' });
    note = r.ok ? { title: 'Booked', text: `${team}, ${sel ? sel.when : r.text}, ${r.mins} minutes. It’s in the app now too.`, app: true } : { bad: true, title: 'Not booked', text: r.why };
    if (r.ok) { done = `${d}|${t}`; step = 4; } else { step = 2; sel = null; }
    await drawSheet();
  });

  document.addEventListener('DOMContentLoaded', () => {
    const el = (id, tag) => { const x = document.createElement(tag || 'div'); x.id = id; return x; }, app = $('app');
    document.body.insertBefore(el('dmBar'), app);
    const back = el('dmBack', 'button'); back.type = 'button'; back.dataset.dm = 'all'; back.textContent = '‹ Back to every field'; back.hidden = true; document.body.insertBefore(back, app);
    document.body.insertBefore(el('dmHead', 'header'), app); document.body.insertBefore(el('dmCal', 'main'), app); $('dmHead').hidden = $('dmCal').hidden = true;
    document.body.insertBefore(el('dmAll', 'section'), app); document.body.insertBefore(el('dmSheet', 'section'), app); document.body.insertBefore(el('dmPhone', 'section'), app); $('dmPhone').hidden = true; if (IN) document.body.classList.add('dmIn');
    const mk = el('dmMark'); mk.textContent = 'Demo, made-up schedule'; document.body.appendChild(mk);
    desk = window.DemoDesk({ day: DAY, esc, team: () => VIEWS[role].who.teamId, field: () => VIEWS[role].field });
    desk.reset();
    // Any change the app saves shows on the calendar right away.
    let due = 0; const later = () => { clearTimeout(due); due = setTimeout(() => { if (wide() && use === 'app') { if (tab === 'cal') desk.draw($('dmCal')); head(); } }, 150); };
    ['dbPut', 'dbUpdate', 'dbPutOrUndo', 'dbPutList', 'dbCreate'].forEach(k => { const was = window[k]; if (was) window[k] = async function () { const r = await was.apply(this, arguments); later(); return r; }; });
    wideMq.addEventListener('change', () => { if (document.body.classList.contains('dmReady')) open(); });
    let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!$('dmCal').hidden) desk.draw($('dmCal')); }, 200); });
    bar();
    // The app starts itself on this same event; then its first screen is set.
    setTimeout(async () => { for (let i = 0; i < 60 && !document.querySelector('#app .ssMain'); i++) await wait(100); if (!wide() && role !== 'board') await toTab({ tab: 'week', side: 'team', tmMode: 'month', month: DAY.slice(0, 7), tmDay: DAY }); await show(); document.body.classList.add('dmReady'); }, 0);
  });
})();
