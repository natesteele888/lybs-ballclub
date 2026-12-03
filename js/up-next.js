/* ============================================================
   Up Next -- the family's front page for their team, built for a
   phone: every upcoming game and practice in one list, wherever it
   came from (the team's Schedule, its Practices, and its Field Time
   bookings, home, away and practice), each with Going / Can't go.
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

   window.UpNext.render(el, opts)
     opts.teamId, opts.isCoach, opts.isBoard, opts.name (RSVP name)
     opts.onOpenGame(id), opts.onOpenPractice(id), opts.onOpenField(),
     opts.onOpenFeed(), opts.onOpenStandings(), opts.onOpenAccess(),
     opts.onOpenCalendar()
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
  function buildEvents(src, today, R) {
    R = R || window.Rsvp;
    const out = [];
    (src.games || []).forEach(g => {
      if (!g || !g.date || g.date < today) return;
      if (g.ourScore != null && g.oppScore != null) return;
      const mins = toMins(g.gameTime);
      out.push({
        source: 'game', id: g.id, key: R.gameKey(g.id), date: g.date, mins,
        kindLabel: 'Game', title: `${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`,
        place: g.location || '', status: g.status || '', legacy: g.rsvps,
        arrive: g.arriveTime || '',
      });
    });
    (src.practices || []).forEach(p => {
      if (!p || !p.date || p.date < today) return;
      out.push({
        source: 'practice', id: p.id, key: R.practiceKey(p.id), date: p.date, mins: toMins(p.time),
        kindLabel: PRACTICE_LABEL[p.type] || 'Practice', title: PRACTICE_LABEL[p.type] || 'Practice',
        place: p.location || '', status: p.status || '', legacy: p.rsvps,
      });
    });
    (src.field || []).forEach(f => {
      if (!f || !f.date || f.date < today) return;
      const isGame = f.kind === 'game';
      out.push({
        source: 'field', id: f.key, fieldId: f.fieldId, key: R.fieldKey(f.fieldId, f.date, f.t), date: f.date, mins: toMins(f.t),
        kindLabel: isGame ? 'Game' : 'Practice', title: f.what, place: f.field + (f.site && f.field.indexOf(f.site) < 0 ? `, ${f.site}` : ''),
        status: '', whenFull: f.when, note: f.note || '',
      });
    });
    out.forEach(e => { e.whenText = `${dayText(e.date, today)}${e.mins != null ? ', ' + fmtMins(e.mins) : ''}`; });
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.mins ?? 9999) - (b.mins ?? 9999));
  }
  function divisionRows(standings, divisionId) {
    const div = standings && standings.divisions && standings.divisions[divisionId];
    return div ? { name: div.name, rows: div.rows || [], at: standings.scrapedAt } : null;
  }

  async function render(el, opts) {
    opts = opts || {};
    const t = opts.teamId, coach = !!opts.isCoach, board = !!opts.isBoard;
    if (!el.innerHTML) el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    const cfg = (window.TeamConfig && window.TeamConfig.current()) || {};
    const [games, practices, field, alerts, standings, post, joinN, feedN] = await Promise.all([
      window.Schedule ? window.Schedule.ensureLoaded(t).catch(() => []) : [],
      window.Practices ? window.Practices.ensureLoaded(t).catch(() => []) : [],
      window.FieldSchedule ? window.FieldSchedule.teamBookings(t, window.todayIso()) : [],
      window.TeamAlerts ? window.TeamAlerts.loadRecent(t) : [],
      cfg.macLeagueDivisionId ? window.dbGet('shared/macLeagueStandings').catch(() => null) : null,
      window.TeamFeed ? window.TeamFeed.latest(t) : null,
      (coach || board) && window.FamilyJoin ? window.FamilyJoin.waitingCount(t) : 0,
      (coach || board) && window.TeamFeed ? window.TeamFeed.waitingCount(t) : 0,
      window.Rsvp ? window.Rsvp.ensureLoaded(t, true) : null,
    ]);
    const events = buildEvents({ games, practices, field }, window.todayIso());
    const div = divisionRows(standings, cfg.macLeagueDivisionId);
    let showAll = false;

    function eventRow(e, big) {
      const off = e.status === 'cancelled' || e.status === 'postponed';
      return `
        <div class="upNextEvent${big ? ' upNextBig' : ''}${off ? ' upNextOff' : ''}" data-un-open="${esc(e.source)}|${esc(e.id)}" role="button" tabindex="0">
          <div class="upNextTop">
            <div class="upNextMain">
              <div class="upNextWhen">${esc(e.whenText)}</div>
              <div class="upNextTitle"><span class="upNextKind upNextKind-${e.kindLabel === 'Game' ? 'game' : 'practice'}">${esc(e.kindLabel)}</span>${e.title && e.title !== e.kindLabel ? ' ' + esc(e.title) : ''}${off ? ` <span class="upNextStatus">${esc(e.status)}</span>` : ''}</div>
              ${e.place ? `<div class="upNextPlace">${esc(e.place)}${e.arrive ? ` · arrive ${esc(e.arrive)}` : ''}</div>` : ''}
            </div>
            ${!off && window.Rsvp ? window.Rsvp.chipHtml(t, e.key, opts.name, coach, e.legacy) : ''}
          </div>
          ${!off && window.Rsvp ? window.Rsvp.namesHtml(t, e.key, coach, e.legacy) : ''}
        </div>`;
    }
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

    function draw() {
      const rest = events.slice(1), list = showAll ? rest : rest.slice(0, 8);
      el.innerHTML = `
        ${window.TeamAlerts ? window.TeamAlerts.bannerHtml(alerts) : ''}
        ${coach || board ? `
          <div class="upNextCoachBar">
            ${coach ? '<button class="btn" type="button" data-un-tell>Tell the team</button>' : ''}
            ${board ? '<button class="btn btnGhost" type="button" data-un-tell-all>League alert</button>' : ''}
            ${joinN ? `<button class="btn btnGhost" type="button" data-un-access>${joinN} famil${joinN === 1 ? 'y' : 'ies'} waiting to join</button>` : ''}
            ${feedN ? `<button class="btn btnGhost" type="button" data-un-feed>${feedN} post${feedN === 1 ? '' : 's'} waiting for your OK</button>` : ''}
          </div>` : ''}
        <div class="sectionLabel">Next up</div>
        ${events.length ? eventRow(events[0], true) : '<div class="emptyState">Nothing on the schedule yet. Games and practices show here as soon as the coach adds them.</div>'}
        ${rest.length ? `<div class="sectionLabel">Coming up</div>${list.map(e => eventRow(e)).join('')}
          ${rest.length > list.length ? `<button class="btn btnGhost" type="button" data-un-more style="width:100%;">Show all ${rest.length}</button>` : ''}` : ''}
        <button class="btn btnGhost" type="button" data-un-cal style="width:100%;margin-top:10px;">Add the schedule to my phone's calendar</button>
        ${!coach && !board && opts.personal && window.FamilyJoin ? '<button class="btn btnGhost" type="button" data-un-another style="width:100%;margin-top:8px;">Another player on a different team? Add that team</button>' : ''}
        ${standingsHtml()}
        ${post ? `
          <div class="sectionLabel">Team Feed</div>
          <div class="detailCard upNextPost" role="button" tabindex="0" data-un-feed>
            ${post.photo ? `<div class="feedPhoto" data-un-photo="${esc(post.id)}"></div>` : ''}
            ${post.text ? `<p class="feedText">${esc(post.text)}</p>` : ''}
            <div class="feedMeta"><span>${esc(post.by)}</span><span>See the feed</span></div>
          </div>` : ''}`;
      wire();
    }
    function wire() {
      if (window.Rsvp) window.Rsvp.wireChips(el, t, opts.name, draw);
      const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => {
        b.addEventListener('click', fn);
        b.addEventListener('keydown', e => { if (e.key === 'Enter') fn.call(b, e); });
      });
      on('[data-un-open]', function () {
        const [src, id] = this.dataset.unOpen.split('|');
        if (src === 'game' && opts.onOpenGame) opts.onOpenGame(id);
        else if (src === 'practice' && opts.onOpenPractice) opts.onOpenPractice(id);
        else if (src === 'field' && opts.onOpenField) opts.onOpenField();
      });
      on('[data-un-more]', () => { showAll = true; draw(); });
      on('[data-un-stand]', () => opts.onOpenStandings && opts.onOpenStandings());
      on('[data-un-feed]', () => opts.onOpenFeed && opts.onOpenFeed());
      on('[data-un-access]', () => opts.onOpenAccess && opts.onOpenAccess());
      on('[data-un-cal]', () => opts.onOpenCalendar && opts.onOpenCalendar());
      on('[data-un-another]', () => window.FamilyJoin.openAnother());
      on('[data-un-tell]', () => window.TeamAlerts.openComposer({ teamId: t, events, name: opts.name, onSent: () => render(el, opts) }));
      on('[data-un-tell-all]', () => window.TeamAlerts.openComposer({ teamId: t, name: opts.name, league: true, onSent: () => render(el, opts) }));
      const ph = el.querySelector('[data-un-photo]');
      if (ph && window.TeamFeed) window.TeamFeed.loadPhoto(t, ph.dataset.unPhoto).then(p => { if (p && p.data) ph.innerHTML = `<img src="${esc(p.data)}" alt="Latest team photo" loading="lazy">`; });
    }
    draw();
  }

  window.UpNext = { render, _test: { toMins, fmtMins, dayText, buildEvents, divisionRows } };
})();
