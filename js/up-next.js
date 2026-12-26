/* ============================================================
   Up Next -- the family's front page for their team, built for a
   phone: every upcoming game and practice in one list, wherever it
   came from (the team's Schedule, its Practices, and its Field Time
   bookings, home, away and practice), each with Going / Not going /
   Need a ride. The next one sits in the header card (opts.hero), the
   rest are one-line rows, and a tap on any of them opens the event sheet
   with everything else (js/event-sheet.js; Nathan, Dec 26: "A click
   should provide all the info").
   Above it: any alert from the last two days, the phone-alert
   switch, and the next event big. Below it: where the team stands
   in its MAC League division and the newest Team Feed post.

   The point (Nathan, Dec 2): families shouldn't need GameChanger for
   the schedule or the MAC League site for standings. GameChanger has
   no schedule sync and no public API, so its schedule can't feed in
   here; this app's own schedule (with practices, which GameChanger
   doesn't get from anywhere) is the source, and GameChanger stays
   the stats hub (stats come back in by the coach's CSV import on the
   Stats tab).

   A coach sees the same page plus: "Tell the team" (alerts), the
   names behind each RSVP count, and how many families and posts are
   waiting for their OK. The board also gets "League alert" (every team, one field or one division).

   window.UpNext.renderSchedule(el, opts) -- the family's Schedule tab
     (Nathan, Dec 3: "your schedule should kind of have everything"):
     the same cards, every game and practice by month, opts.showPractices
     false to leave practices out, and past games with their scores.

   window.UpNext.renderGames(el, opts), renderPractices(el, opts) -- a
     coach's Games and Practices: the same rows and sheet, what's coming
     first, results and past practices after.

   window.UpNext.render(el, opts)
     opts.hero (where the next event goes: the header card),
     opts.teamId, opts.isCoach, opts.isBoard, opts.name (RSVP name)
     opts.onOpenGame(id), opts.onOpenPractice(id), opts.onOpenField(),
     opts.onOpenFeed(), opts.onOpenStandings(), opts.onOpenAccess(),
     opts.onOpenCalendar(), opts.onOpenRules() (families: the league rules)
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PRACTICE_LABEL = Object.assign({ practice: 'Practice' }, window.TYPE_LABEL || {});

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  // "17:30", "5:30 PM", "5:30pm", "1730" -> minutes after midnight, or null.
  function toMins(t) {
    const s = String(t || '').trim().toLowerCase();
    let m = s.match(/^(\d{1,2}):?(\d{2})\s*(am|pm|a|p)?$/);
    if (!m) { const h = s.match(/^(\d{1,2})\s*(am|pm|a|p)$/); if (h) m = [h[0], h[1], '00', h[2]]; }
    if (!m) return null;
    let h = Number(m[1]); const mi = Number(m[2]), ap = m[3];
    if (ap) { if (h === 12) h = 0; if (ap[0] === 'p') h += 12; }
    return h > 23 || mi > 59 ? null : h * 60 + mi;
  }
  function fmtMins(m) {
    if (m == null) return '';
    const h = Math.floor(m / 60), mi = m % 60;
    return `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  function dayText(date, today) {
    const [y, mo, d] = date.split('-').map(Number), dt = new Date(y, mo - 1, d, 12);
    const [ty, tm, td] = today.split('-').map(Number), t0 = new Date(ty, tm - 1, td, 12);
    const diff = Math.round((dt - t0) / 86400000);
    const base = `${DAY[dt.getDay()]} ${MON[mo - 1]} ${d}`;
    return diff === 0 ? `Today, ${base}` : diff === 1 ? `Tomorrow, ${base}` : base;
  }
  // One list from three sources, soonest first. today: 'YYYY-MM-DD'.
  // from: the first day wanted, when that isn't today (past practices).
  function buildEvents(src, today, R, from) {
    R = R || window.Rsvp; from = from || today;
    const out = [];
    (src.games || []).forEach(g => {
      if (!g || !g.date || g.date < from) return;
      if ((g.ourScore != null && g.oppScore != null) || g.gone) return;
      const mins = toMins(g.gameTime);
      out.push({
        source: 'game', id: g.id, key: R.gameKey(g.sg || g.id), date: g.date, mins, fieldId: g.fieldId,
        kindLabel: 'Game', title: `${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`, opponent: g.opponent || '', homeAway: g.homeAway === 'Away' ? 'Away' : g.homeAway === 'Home' ? 'Home' : '',
        place: g.location || '', status: g.why && g.status ? 'field closed' : g.status || '', legacy: g.rsvps, legacyDriving: g.driving,
        arrive: g.arriveTime || '', note: g.coachNote || '', notes: g.notes || '', type: g.gameType || '', shared: !!g.shared, typed: !!g.typed, why: g.why || '',
      });
    });
    (src.practices || []).forEach(p => {
      if (!p || !p.date || p.date < from) return;
      out.push({
        source: 'practice', id: p.id, key: p.onField ? R.fieldKey(p.fieldId, p.date, p.t) : R.practiceKey(p.id), date: p.date, mins: toMins(p.time), fieldId: p.fieldId,
        kindLabel: PRACTICE_LABEL[p.type] || 'Practice', title: PRACTICE_LABEL[p.type] || 'Practice',
        place: p.location || '', status: p.status || '', legacy: p.rsvps, note: p.coachNote || '', notes: p.notes || '', shared: !!p.onField, end: toMins(p.until), why: p.closed || '',
      });
    });
    (src.field || []).forEach(f => {
      if (!f || !f.date || f.date < from) return;
      const isGame = f.kind === 'game';
      out.push({
        source: 'field', id: f.key, fieldId: f.fieldId, key: R.fieldKey(f.fieldId, f.date, f.t), date: f.date, mins: toMins(f.t),
        kindLabel: isGame ? 'Game' : 'Practice', title: f.what, place: f.field + (f.site && f.field.indexOf(f.site) < 0 ? `, ${f.site}` : ''),
        status: f.closed ? 'field closed' : '', whenFull: f.when, note: f.note || '', shared: true, end: toMins(f.end), why: f.closed || '',
      });
    });
    out.forEach(e => { e.whenText = `${dayText(e.date, today)}${e.mins != null ? ', ' + fmtMins(e.mins) : ''}`; });
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.mins ?? 9999) - (b.mins ?? 9999));
  }
  function divisionRows(standings, divisionId) {
    const div = standings && standings.divisions && standings.divisions[divisionId];
    return div ? { name: div.name, rows: div.rows || [], at: standings.scrapedAt } : null;
  }

  /* ---------- rows and the sheet, shared by every list ---------- */
  // ctx: {t, name, coach, photos, fields, teamFields, facilities}
  // Where Directions goes: a league field (data/league-info.json) the place
  // names, by its exact spot, else the place as written.
  function directionsTo(place, facilities) {
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\bfields\b/g, 'field').trim();
    const p = ' ' + norm(place) + ' ';
    if (!p.trim()) return '';
    const list = (facilities || []).slice().sort((x, y) => (y.home ? 1 : 0) - (x.home ? 1 : 0));
    const first = n => norm(n).split(' ')[0];
    const hit = list.find(f => p.indexOf(' ' + norm(f.name) + ' ') >= 0)
      || list.find(f => first(f.name).length >= 4 && p.indexOf(' ' + first(f.name) + ' ') >= 0);
    if (hit && hit.lat != null && hit.lng != null) return `${hit.lat},${hit.lng}`;
    return hit && hit.address ? hit.address : String(place).trim();
  }
  const isGame = e => e.kindLabel === 'Game';
  const offOf = e => (e.status === 'field closed' ? 'Field closed' : e.status === 'cancelled' ? 'Cancelled' : e.status === 'postponed' ? 'Postponed' : '');
  // "5:30 PM", or "5:30 to 7:00 PM" when the booking says when it ends.
  function timeText(e) {
    if (e.mins == null) return '';
    const a = fmtMins(e.mins), b = e.end != null && e.end > e.mins ? fmtMins(e.end) : '';
    return b ? `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}` : a;
  }
  // The one word a row may carry, and only when it waits on somebody: rides
  // still needed (the coach), an offer to say yes to (the family that asked).
  function tagFor(e, ctx) {
    if (offOf(e)) return '';
    if (!window.Rsvp || e.date < window.todayIso()) return '';
    const s = window.Rsvp.summary(ctx.t, e.key, ctx.name, e.legacy);
    if (ctx.coach) return s.needRide ? `${s.needRide} need${s.needRide === 1 ? 's a ride' : ' rides'}` : '';
    return s.mine === 'ride' && s.ride === 'offered' ? 'Ride offered' : '';
  }
  // o: {months: false when the rows sit under a month's name}
  function eventRow(e, ctx, o) {
    const today = window.todayIso();
    return window.EventSheet.row({ date: e.date, today, title: e.title || e.kindLabel, time: fmtMins(e.mins), game: isGame(e), off: offOf(e), tag: tagFor(e, ctx), past: e.date < today, months: !(o && o.months === false), attrs: `data-un-ev="${esc(e.key)}"` });
  }
  const playedRow = g => window.EventSheet.result({ date: g.date, today: window.todayIso(), title: `${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`, us: g.ourScore, them: g.oppScore,
    off: g.gone ? 'Taken off' : g.why || (g.status === 'postponed' ? 'Postponed' : g.status === 'cancelled' ? 'Cancelled' : ''), attrs: `data-un-open="game|${esc(g.id)}"` });
  // The league's record of the place, for its address and what's there.
  function facOf(e, ctx) {
    const F = window.FieldDirections, f = e.fieldId && ctx.fields ? ctx.fields[e.fieldId] : null;
    return F && F.facilityFor ? F.facilityFor(ctx.facilities, e.place) || (f ? F.facilityFor(ctx.facilities, f.name) : null) : null;
  }
  function factsText(fac, name, rec) {
    const F = window.FieldDirections;
    if (!F || !F.haveFor) return '';
    const have = F.haveFor(fac, rec);
    return F.AMENITIES.filter(a => have[a.k]).map(a => a.label).concat(F.diamondsAt(fac, name)).join(' · ');
  }
  const goDirections = (e, ctx) => {
    const dest = directionsTo(e.place, ctx.facilities);
    if (window.FieldDirections) window.FieldDirections.open({ title: e.title && e.title !== e.kindLabel ? `${e.kindLabel} ${e.title}` : e.kindLabel, whenText: e.whenText, place: e.place, dest, fieldId: e.fieldId || '' });
    else window.open(window.directionsLink ? window.directionsLink(dest) : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest), '_blank', 'noopener');
  };
  function toCalendar(e, ctx) {
    const cfg = (window.TeamConfig && window.TeamConfig.current()) || {}, name = e.title || e.kindLabel;
    window.downloadICS(`${e.opponent || name}.ics`, window.buildICS([{ uid: e.id, title: `${cfg.shortName || ''} ${name}`.trim(), date: e.date, time: fmtMins(e.mins), durationMinutes: e.end != null && e.end > e.mins ? e.end - e.mins : undefined, location: e.place, description: (ctx.coach && e.notes) || e.note }]));
  }
  const btn = (attrs, label, main) => `<button type="button" class="evBtn${main ? ' evBtnMain' : ''}" ${attrs}>${label}</button>`;
  // Where a coach changes when and where it is: LYBS Team, the one place it's kept.
  const changeLink = (label, main) => `<a class="evBtn${main ? ' evBtnMain' : ''}" data-coaches href="schedule.html">${label}</a>`;
  // Everything about one event. opts: the page's ways to the Game page, the
  // Practice page and so on. changed: after an answer, so the rows catch up.
  function openSheet(e, ctx, opts, changed) {
    const ES = window.EventSheet, today = window.todayIso(), off = offOf(e), game = isGame(e), past = e.date < today, coach = ctx.coach;
    const waits = off === 'Postponed' || (off === 'Field closed' && game); // a new day or time can still be set
    const place = String(e.place || '').trim(), fac = facOf(e, ctx), kind = game ? `${e.homeAway ? `${e.homeAway} game` : 'Game'}${e.type === 'playoff' ? ' · Playoff' : e.type === 'championship' ? ' · Championship' : ''}` : 'Practice';
    const can = coach && !past, page = e.source === 'game' ? btn('data-ev-page', 'Game page') : e.source === 'practice' ? btn('data-ev-page', 'Practice page') : btn('data-ev-page', 'Field Bookings');
    const change = !coach || (past && !game) ? '' : e.shared ? changeLink(waits ? 'Set a new time' : game ? 'Move or cancel' : 'Change or cancel', waits) : e.source === 'practice' && opts.onEditPractice ? btn('data-ev-edit', 'Change or cancel') : '';
    const directions = place ? btn('data-ev-dir', 'Directions', !waits || !change) : '';
    const tell = can && off && window.TeamAlerts ? btn('data-ev-tell', 'Tell the team') : '';
    const buttons = waits && change ? [change, tell, directions, coach ? page : ''] : [directions, off ? tell : btn('data-ev-ics', 'Add to calendar'), change, coach ? page : ''];
    const address = fac && fac.address && fac.address !== place && !/\d\s+[A-Z]/.test(place) ? fac.address : '';
    const s = ES.open({
      kind, title: e.title || e.kindLabel,
      off: !off ? '' : off === 'Postponed' ? 'Postponed. No new time yet.' : off === 'Field closed' ? `${e.why && !/closed/i.test(e.why) ? `Field closed: ${e.why}` : 'Field closed'}. The league closed this field that night.` : 'Cancelled.',
      lines: [
        { icon: 'when', main: `${off ? 'Was ' : ''}${off ? ES.dayLong(e.date) : ES.dayLong(e.date, today)}`, sub: [timeText(e) || 'No time yet', e.arrive ? `arrive by ${window.fmtTime ? window.fmtTime(e.arrive) : e.arrive}` : ''].filter(Boolean).join(' · ') },
        place ? { icon: 'where', main: place, sub: address, html: '<span data-ev-facts></span>' } : null,
        game && e.opponent && window.openTeamPage ? { icon: 'vs', mark: window.ClubLogos && window.ClubLogos.badgeHtml ? window.ClubLogos.badgeHtml(e.opponent, 24) : '', html: '<button type="button" class="evInline" data-ev-team>See their team page</button>' } : null,
        e.note ? { icon: 'note', main: e.note, sub: 'Coach’s note' } : null,
        coach && e.notes && e.notes !== e.note ? { icon: 'note', main: e.notes, sub: 'Your notes' } : null,
        coach && e.typed && window.Schedule.hasShared && window.Schedule.hasShared(ctx.t) ? { icon: 'note', main: 'Not in LYBS Team yet', sub: 'Open the Game page to add it there or match it.' } : null,
      ],
      rsvp: !off && !!window.Rsvp, buttons,
    }, (el, close) => {
      const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => b.addEventListener('click', fn));
      on('[data-ev-dir]', () => goDirections(e, ctx));
      on('[data-ev-ics]', () => toCalendar(e, ctx));
      on('[data-ev-page]', () => close(() => (e.source === 'game' ? opts.onOpenGame && opts.onOpenGame(e.id) : e.source === 'practice' ? opts.onOpenPractice && opts.onOpenPractice(e.id) : opts.onOpenField && opts.onOpenField())));
      on('[data-ev-edit]', () => close(() => opts.onEditPractice(e.id)));
      on('[data-ev-team]', () => close(() => window.openTeamPage(e.opponent)));
      on('[data-ev-tell]', () => window.TeamAlerts.openComposer({ teamId: ctx.t, events: (opts.events || [e]), about: e.key, name: ctx.name, onSent: () => { close(); if (opts.onSent) opts.onSent(); } }));
      const box = el.querySelector('[data-ev-rsvp]');
      if (box) window.Rsvp.wireSheet(box, ctx.t, e.key, past ? '' : ctx.name, e.legacy, e.legacyDriving, changed);
      const facts = el.querySelector('[data-ev-facts]'), fid = e.fieldId || (window.FieldPhotos && window.FieldPhotos.matchField ? window.FieldPhotos.matchField(ctx.fields, place, ctx.teamFields) : ''), name = fid && ctx.fields && ctx.fields[fid] ? ctx.fields[fid].name : place;
      if (facts) {
        facts.textContent = factsText(fac, name, null);
        if (fid) window.dbGet(`fieldSched/amenities/${fid}`).then(rec => { if (rec) facts.textContent = factsText(fac, name, rec); }).catch(() => {});
      }
    });
    return s;
  }
  function wireEvents(el, ctx, events, redraw, opts) {
    const find = key => events.find(x => x.key === key);
    el.querySelectorAll('[data-un-ev]').forEach(b => b.addEventListener('click', () => { const e = find(b.dataset.unEv); if (e) openSheet(e, ctx, opts, redraw); }));
    el.querySelectorAll('[data-un-dir]').forEach(b => b.addEventListener('click', () => { const e = find(b.dataset.unDir); if (e) goDirections(e, ctx); }));
    el.querySelectorAll('[data-un-open]').forEach(b => b.addEventListener('click', () => { if (opts.onOpenGame) opts.onOpenGame(b.dataset.unOpen.split('|')[1]); }));
  }
  // The rows of a list with a small month name over each month.
  function byMonth(events, ctx, right) {
    let html = '', month = '', rows = [];
    const thisYear = window.todayIso().slice(0, 4);
    const flush = () => { if (rows.length) html += window.EventSheet.list(rows); rows = []; };
    events.forEach(e => {
      const m = e.date.slice(0, 7);
      if (m !== month) { flush(); html += window.EventSheet.label(window.EventSheet.monthName(e.date) + (m.slice(0, 4) !== thisYear ? ' ' + m.slice(0, 4) : ''), month ? '' : right); month = m; }
      rows.push(eventRow(e, ctx, { months: false }));
    });
    flush();
    return html;
  }
  // Field photos and which fields the team is on, for the cards.
  async function photoCtx(t) {
    const info = window.LeagueInfo ? await window.LeagueInfo.ensureLoaded().catch(() => null) : null;
    const facilities = (info && info.facilities) || [];
    if (!window.FieldPhotos) return { facilities };
    const [photos, fields, fsTeams] = await Promise.all([
      window.FieldPhotos.all().catch(() => ({})),
      window.FieldSchedule && window.FieldSchedule.loadFields ? window.FieldSchedule.loadFields().catch(() => ({})) : window.dbGet('fieldSched/fields').catch(() => ({})),
      window.dbGet('fieldSched/teams').catch(() => null),
    ]);
    return { photos: photos || {}, fields: fields || {}, teamFields: Object.keys(fsTeams || {}).filter(f => fsTeams[f] && fsTeams[f][t]), facilities };
  }
  async function loadSources(t) {
    const P = window.Practices, once = P && P.onField; // js/practices.js: a practice typed in and booked shows once
    const [games, practices, field] = await Promise.all([
      window.Schedule ? window.Schedule.ensureLoaded(t).catch(() => []) : [],
      window.Practices ? window.Practices.ensureLoaded(t).catch(() => []) : [],
      window.FieldSchedule && !once ? window.FieldSchedule.teamBookings(t, '') : [],
    ]);
    return { games: games || [], practices: practices || [], field: (once ? P.onField(t) : field) || [] };
  }

  // The family Schedule tab: everything for the team, by month.
  async function renderSchedule(el, opts) {
    opts = opts || {};
    const t = opts.teamId;
    if (!el.innerHTML) el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    const [src, pc] = await Promise.all([loadSources(t), photoCtx(t), window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null]);
    const ctx = Object.assign({ t, name: opts.name, coach: !!opts.isCoach }, pc);
    const today = window.todayIso();
    const showP = opts.showPractices !== false;
    const events = buildEvents(src, today).filter(e => showP || e.kindLabel === 'Game');
    const past = (src.games || []).filter(g => g && g.date && (g.date < today || (g.ourScore != null && g.oppScore != null)))
      .sort((a, b) => b.date.localeCompare(a.date));
    let showPast = false;
    function draw() {
      const pill = past.length ? `<button type="button" class="evPill" data-un-past aria-expanded="${showPast}">${showPast ? 'Hide past' : `${past.length} past`}</button>` : '';
      el.innerHTML = `
        ${showPast ? `${window.EventSheet.label('Earlier games', pill)}${window.EventSheet.list(past.map(playedRow))}` : ''}
        ${byMonth(events, ctx, showPast ? '' : pill) || `${showPast ? '' : pill ? `<div class="evLabel"><h2>Coming up</h2>${pill}</div>` : ''}<div class="emptyState">Nothing coming up${showP ? '' : ' (practices are hidden)'}. Games${showP ? ' and practices' : ''} show here as soon as the coach adds them.</div>`}`;
      wireEvents(el, ctx, events, draw, opts);
      const pb = el.querySelector('[data-un-past]');
      if (pb) pb.addEventListener('click', () => { showPast = !showPast; draw(); });
    }
    draw();
  }

  // A coach's Games: what's next, then the season so far.
  async function renderGames(el, opts) {
    const t = opts.teamId, today = window.todayIso();
    const [pc] = await Promise.all([photoCtx(t), window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null]);
    const ctx = Object.assign({ t, name: opts.name, coach: !!opts.isCoach }, pc);
    const games = window.Schedule.getGames(t), rec = window.Schedule.record(t), events = buildEvents({ games }, today);
    const dateless = games.filter(g => !g.date), done = games.filter(g => g.date && !events.some(e => e.id === g.id)).sort((a, b) => b.date.localeCompare(a.date));
    const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    function draw() {
      const next = events.map(e => eventRow(e, ctx)).concat(dateless.map(playedRow)), stray = opts.isCoach && window.Schedule.hasShared(t) ? events.filter(e => e.typed).length : 0;
      el.innerHTML = `${next.length ? window.EventSheet.label('Next games', stray ? `<span class="evRight evWarn">${stray} not in LYBS Team</span>` : '') + window.EventSheet.list(next) : ''}
        ${done.length ? window.EventSheet.label('Results', `<span class="evRight">${n(rec.wins, 'win', 'wins')}, ${n(rec.losses, 'loss', 'losses')}${rec.ties ? `, ${n(rec.ties, 'tie', 'ties')}` : ''}</span>`) + window.EventSheet.list(done.map(playedRow)) : ''}
        ${games.length ? '' : `<div class="emptyState">${opts.isCoach ? 'No games yet. Add them in LYBS Team and they show here.' : 'No games scheduled yet. Check back once your coach adds them.'}</div>`}`;
      wireEvents(el, ctx, events, draw, Object.assign({ events }, opts));
    }
    draw();
  }

  // A coach's Practices: typed in here or booked on a field, once each.
  async function renderPractices(el, opts) {
    const t = opts.teamId, today = window.todayIso();
    const [pc] = await Promise.all([photoCtx(t), window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null]);
    const ctx = Object.assign({ t, name: opts.name, coach: !!opts.isCoach }, pc);
    const items = window.Practices.getItems(t), all = buildEvents({ practices: items, field: window.Practices.onField(t) }, today, null, '0000');
    const up = all.filter(e => e.date >= today), past = all.filter(e => e.date < today).reverse(), dateless = items.filter(p => !p.date);
    let showPast = false;
    function draw() {
      const right = `<span class="evLabelBtns">${past.length ? `<button type="button" class="evPill" data-un-past aria-expanded="${showPast}">${showPast ? 'Hide past' : `${past.length} past`}</button>` : ''}${opts.isCoach ? '<button type="button" class="evPill evPillMain" id="addPracticeBtn">+ Add practice</button>' : ''}</span>`;
      const undated = dateless.map(p => window.EventSheet.row({ date: '', title: PRACTICE_LABEL[p.type] || 'Practice', time: 'No date yet', attrs: `data-un-page="${esc(p.id)}"` }));
      el.innerHTML = `
        ${byMonth(showPast ? past : up, ctx, right) || `<div class="evLabel"><h2>${showPast ? 'Past' : 'Coming up'}</h2>${right}</div>${showPast || undated.length ? '' : `<div class="emptyState">${past.length ? 'No practices coming up.' : 'No practices added here yet.'}</div>`}`}
        ${!showPast && undated.length ? window.EventSheet.label('No date yet') + window.EventSheet.list(undated) : ''}`;
      wireEvents(el, ctx, all, draw, Object.assign({ events: up }, opts));
      const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
      on('[data-un-past]', () => { showPast = !showPast; draw(); });
      on('#addPracticeBtn', () => opts.onAdd());
      on('[data-un-page]', b => opts.onOpenPractice(b.dataset.unPage));
    }
    draw();
  }

  // Month and Week on the family Schedule (Nathan, Dec 3: "within the month
  // mode... you should be able to click that... and say whether or not you
  // can go"): the day's events as the same rows the list uses, so a tap
  // opens the event sheet. Returns fill(slot, iso): true once it drew the
  // day's cards; false (slot untouched) for a day with nothing still to come,
  // so js/calendar-view.js keeps its own rows there (scores, past games).
  // Loads once per calendar render, shared by every day.
  function dayCards(opts) {
    opts = opts || {};
    const t = opts.teamId;
    let ready = null;
    const load = () => ready || (ready = Promise.all([loadSources(t), photoCtx(t), window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null]).then(([src, pc]) => {
      const ctx = Object.assign({ t, name: opts.name, coach: !!opts.isCoach }, pc);
      const today = window.todayIso();
      const events = buildEvents(src, today).filter(e => opts.showPractices !== false || e.kindLabel === 'Game');
      const played = (src.games || []).filter(g => g && g.date && g.ourScore != null && g.oppScore != null);
      return { ctx, events, played, today };
    }));
    return async function fill(slot, iso) {
      const { ctx, events, played, today } = await load();
      const day = events.filter(e => e.date === iso);
      if (!day.length) return false;
      function draw() {
        slot.innerHTML = window.EventSheet.list(day.map(e => eventRow(e, ctx, { months: false })).concat(played.filter(g => g.date === iso).map(playedRow)));
        wireEvents(slot, ctx, day, draw, opts);
      }
      draw();
      return true;
    };
  }

  async function render(el, opts) {
    opts = opts || {};
    const t = opts.teamId, coach = !!opts.isCoach, board = !!opts.isBoard;
    if (!el.innerHTML) el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    const cfg = (window.TeamConfig && window.TeamConfig.current()) || {};
    const [src, pc, alerts, standings, post, joinN, feedN] = await Promise.all([
      loadSources(t),
      photoCtx(t),
      window.TeamAlerts ? window.TeamAlerts.loadRecent(t) : [],
      cfg.macLeagueDivisionId ? window.dbGet('shared/macLeagueStandings').catch(() => null) : null,
      window.TeamFeed ? window.TeamFeed.latest(t) : null,
      (coach || board) && window.FamilyJoin ? window.FamilyJoin.waitingCount(t) : 0,
      (coach || board) && window.TeamFeed ? window.TeamFeed.waitingCount(t) : 0,
      window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null,
    ]);
    const events = buildEvents(src, window.todayIso());
    const ctx = Object.assign({ t, name: opts.name, coach }, pc);
    const div = divisionRows(standings, cfg.macLeagueDivisionId);
    let showAll = false;

    function standingsHtml() {
      if (!div || !div.rows.length) return '';
      const top = div.rows.slice(0, 6);
      return `
        <div class="sectionLabel">Standings · ${esc(div.name)}</div>
        <div class="detailCard upNextStand" role="button" tabindex="0" data-un-stand>
          ${top.map((r, i) => `<div class="upNextStandRow${r.isUs ? ' standingsUsRow' : ''}"><span>${i + 1}. ${esc(r.team)}</span><span>${esc(r.w)}-${esc(r.l)}${Number(r.t) ? '-' + esc(r.t) : ''}</span></div>`).join('')}
          <div class="helpText" style="margin:6px 0 0;">From the MAC League site${div.at ? `, ${esc(new Date(div.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}` : ''}. Tap for the full table.</div>
        </div>`;
    }

    // The first thing still on goes in the header card; one that's off keeps its place in the list.
    const first = events.find(e => !offOf(e));
    function heroHtml() {
      const today = window.todayIso();
      if (!first) return coach ? `<div class="evHero"><div class="evHeroBtns"><button type="button" class="evBtn evBtnMain" data-un-tell>Tell the team</button></div></div>` : '';
      const s = window.Rsvp ? window.Rsvp.summary(t, first.key, opts.name, first.legacy) : {};
      const mine = s.mine === 'in' ? 'You’re going' : s.mine === 'out' ? 'You’re not going' : s.mine === 'ride' ? (s.ride === 'set' ? 'Your ride is set' : 'You need a ride') : 'Are you going?';
      return window.EventSheet.hero({
        when: `${window.EventSheet.dayWord(first.date, today)}${first.mins != null ? ', ' + timeText(first) : ''}`, title: first.title || first.kindLabel, place: first.place, tag: tagFor(first, ctx), attrs: `data-un-ev="${esc(first.key)}"`,
        buttons: [coach ? '<button type="button" class="evBtn evBtnMain" data-un-tell>Tell the team</button>' : opts.name ? `<button type="button" class="evBtn evBtnMain" data-un-ev="${esc(first.key)}">${mine}</button>` : '',
          directionsTo(first.place, ctx.facilities) ? `<button type="button" class="evBtn" data-un-dir="${esc(first.key)}">Directions</button>` : ''],
      });
    }
    function draw() {
      const rest = events.filter(e => e !== first), rows = showAll ? rest : rest.slice(0, 8), L = window.EventSheet.link, family = !coach && !board;
      const hero = opts.hero || null, top = heroHtml();
      if (hero) hero.innerHTML = top;
      el.innerHTML = `
        ${window.TeamAlerts ? window.TeamAlerts.bannerHtml(alerts) : ''}
        ${hero || !top ? '' : `<div class="evHeroCard">${top}</div>`}
        ${window.EventSheet.list([
          joinN ? L({ label: `${joinN} famil${joinN === 1 ? 'y' : 'ies'} waiting to join`, hot: true, attrs: 'data-un-access' }) : '',
          feedN ? L({ label: `${feedN} post${feedN === 1 ? '' : 's'} waiting for your OK`, hot: true, attrs: 'data-un-feed' }) : ''], 'evFirst')}
        ${events.length ? '' : '<div class="emptyState">Nothing on the schedule yet. Games and practices show here as soon as the coach adds them.</div>'}
        ${rest.length ? window.EventSheet.label('Coming up') + window.EventSheet.list(rows.map(e => eventRow(e, ctx)).concat(rest.length > rows.length ? L({ label: `Show all ${rest.length}`, attrs: 'data-un-more' }) : [])) : ''}
        ${window.EventSheet.list([
          board ? L({ label: 'League alert', attrs: 'data-un-tell-all' }) : '',
          L({ label: 'Add the schedule to my phone’s calendar', attrs: 'data-un-cal' }),
          family && opts.onOpenRules ? L({ label: 'League rules', attrs: 'data-un-rules' }) : '',
          family && opts.personal && opts.uid && window.FanView ? L({ label: 'Invite grandparents and fans', attrs: 'data-un-fans' }) : '',
          family && opts.personal && window.FamilyJoin ? L({ label: 'Another player on a different team? Add that team', attrs: 'data-un-another' }) : ''], 'evGap')}
        ${standingsHtml()}
        ${post ? `
          <div class="sectionLabel">Team Feed</div>
          <div class="detailCard upNextPost" role="button" tabindex="0" data-un-feed>
            ${post.photo ? `<div class="feedPhoto" data-un-photo="${esc(post.id)}"></div>` : ''}
            ${post.text ? `<p class="feedText">${esc(post.text)}</p>` : ''}
            <div class="feedMeta"><span>${esc(post.by)}</span><span>See the feed</span></div>
          </div>` : ''}`;
      wire(hero && hero !== el ? [el, hero] : [el]);
    }
    function wire(parts) {
      const more = Object.assign({ events, onSent: () => render(el, opts) }, opts);
      parts.forEach(x => wireEvents(x, ctx, events, draw, more));
      // A real button already answers Enter with a click.
      const on = (sel, fn) => parts.forEach(x => x.querySelectorAll(sel).forEach(b => {
        b.addEventListener('click', fn);
        if (b.tagName !== 'BUTTON') b.addEventListener('keydown', e => { if (e.key === 'Enter') fn.call(b, e); });
      }));
      on('[data-un-more]', () => { showAll = true; draw(); });
      on('[data-un-stand]', () => opts.onOpenStandings && opts.onOpenStandings());
      on('[data-un-feed]', () => opts.onOpenFeed && opts.onOpenFeed());
      on('[data-un-access]', () => opts.onOpenAccess && opts.onOpenAccess());
      on('[data-un-rules]', () => opts.onOpenRules && opts.onOpenRules());
      on('[data-un-cal]', () => opts.onOpenCalendar && opts.onOpenCalendar());
      on('[data-un-another]', () => window.FamilyJoin.openAnother());
      on('[data-un-fans]', () => window.FanView.openInvite({ teamId: t, uid: opts.uid, name: opts.name, teamName: cfg.shortName || cfg.name || '' }));
      on('[data-un-tell]', () => window.TeamAlerts.openComposer({ teamId: t, events, name: opts.name, onSent: () => render(el, opts) }));
      on('[data-un-tell-all]', () => window.TeamAlerts.openComposer({ teamId: t, name: opts.name, league: true, onSent: () => render(el, opts) }));
      const ph = el.querySelector('[data-un-photo]');
      if (ph && window.TeamFeed) window.TeamFeed.loadPhoto(t, ph.dataset.unPhoto).then(p => { if (p && p.data) ph.innerHTML = `<img src="${esc(p.data)}" alt="Latest team photo" loading="lazy">`; });
    }
    draw();
  }

  window.UpNext = { render, renderSchedule, renderGames, renderPractices, dayCards, buildEvents, _test: { toMins, fmtMins, timeText, dayText, buildEvents, divisionRows, directionsTo } };
})();
