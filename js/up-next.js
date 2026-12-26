/* ============================================================
   Up Next -- the family's front page for their team, built for a
   phone: every upcoming game and practice in one list, wherever it
   came from (the team's Schedule, its Practices, and its Field Time
   bookings, home, away and practice), each with Going / Not going /
   Need a ride. A card at a field with a photo (js/field-photos.js) has
   it faded behind.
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

   window.UpNext.render(el, opts)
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
  function buildEvents(src, today, R) {
    R = R || window.Rsvp;
    const out = [];
    (src.games || []).forEach(g => {
      if (!g || !g.date || g.date < today) return;
      if ((g.ourScore != null && g.oppScore != null) || g.gone) return;
      const mins = toMins(g.gameTime);
      out.push({
        source: 'game', id: g.id, key: R.gameKey(g.sg || g.id), date: g.date, mins, fieldId: g.fieldId,
        kindLabel: 'Game', title: `${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`, opponent: g.opponent || '', homeAway: g.homeAway === 'Away' ? 'Away' : g.homeAway === 'Home' ? 'Home' : '',
        place: g.location || '', status: g.why && g.status ? 'field closed' : g.status || '', legacy: g.rsvps, legacyDriving: g.driving,
        arrive: g.arriveTime || '', note: g.coachNote || '',
      });
    });
    (src.practices || []).forEach(p => {
      if (!p || !p.date || p.date < today) return;
      out.push({
        source: 'practice', id: p.id, key: p.onField ? R.fieldKey(p.fieldId, p.date, p.t) : R.practiceKey(p.id), date: p.date, mins: toMins(p.time), fieldId: p.fieldId,
        kindLabel: PRACTICE_LABEL[p.type] || 'Practice', title: PRACTICE_LABEL[p.type] || 'Practice',
        place: p.location || '', status: p.status || '', legacy: p.rsvps, note: p.coachNote || '',
      });
    });
    (src.field || []).forEach(f => {
      if (!f || !f.date || f.date < today) return;
      const isGame = f.kind === 'game';
      out.push({
        source: 'field', id: f.key, fieldId: f.fieldId, key: R.fieldKey(f.fieldId, f.date, f.t), date: f.date, mins: toMins(f.t),
        kindLabel: isGame ? 'Game' : 'Practice', title: f.what, place: f.field + (f.site && f.field.indexOf(f.site) < 0 ? `, ${f.site}` : ''),
        status: f.closed ? 'field closed' : '', whenFull: f.when, note: f.note || '',
      });
    });
    out.forEach(e => { e.whenText = `${dayText(e.date, today)}${e.mins != null ? ', ' + fmtMins(e.mins) : ''}`; });
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.mins ?? 9999) - (b.mins ?? 9999));
  }
  function divisionRows(standings, divisionId) {
    const div = standings && standings.divisions && standings.divisions[divisionId];
    return div ? { name: div.name, rows: div.rows || [], at: standings.scrapedAt } : null;
  }

  /* ---------- cards, shared by Up Next and the family Schedule ---------- */
  // Simple cards like the Coaches app's Schedule list (Nathan, Dec 3: "way
  // too busy... stick more to something like that"): what, when and where,
  // with one badge on the right. Tapping a card opens it in place: a thin
  // photo of the field, the details, Directions, then Going / Not going /
  // Need a Ride and the ride list with drivers' seats.
  // ctx: {t, name, coach, photos, fields, teamFields, facilities}
  const openCards = new Set();
  // The field banner for a card: the field's name and town, and which
  // photo it takes (js/field-photos.js pick), at any league field.
  function photoField(e, ctx) {
    if (!window.FieldPhotos) return null;
    const fid = e.fieldId || window.FieldPhotos.matchField(ctx.fields, e.place, ctx.teamFields);
    const fieldName = fid && ctx.fields && ctx.fields[fid] ? ctx.fields[fid].name : '';
    const facOf = p => window.FieldDirections && window.FieldDirections.facilityFor ? window.FieldDirections.facilityFor(ctx.facilities, p) : null;
    const fac = facOf(e.place) || (fieldName ? facOf(fieldName) : null);
    if (!fid && !fac) return null;
    const name = fieldName || (fac && fac.name) || e.place;
    return { key: window.FieldPhotos.pick(ctx.photos, fid, fac), name, sub: fac ? (fac.name !== name ? `${fac.name} · ${fac.town || ''}` : fac.town || '') : '' };
  }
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
  // The one badge a closed card shows: the event's status, else your own
  // answer (a family) or the team's (a coach).
  function badgeFor(e, ctx, off) {
    const b = (cls, txt) => `<span class="badge ${cls}">${esc(txt)}</span>`;
    if (off) return b('badgeL', e.status === 'field closed' ? 'Field closed' : e.status.charAt(0).toUpperCase() + e.status.slice(1));
    if (!window.Rsvp) return '';
    const s = window.Rsvp.summary(ctx.t, e.key, ctx.name, e.legacy);
    if (ctx.coach) return s.needRide ? b('badgeT', `${s.needRide} need${s.needRide === 1 ? 's' : ''} a ride`) : b('badgeTbd', `${s.going} going`);
    if (s.mine === 'in') return b('badgeW', 'Going');
    if (s.mine === 'out') return b('badgeL', 'Not going');
    if (s.mine === 'ride') return b('badgeT', s.ride === 'set' ? 'Ride set' : s.ride === 'offered' ? 'Ride offered' : 'Need a Ride');
    return '';
  }
  function eventRow(e, big, ctx) {
    const off = e.status === 'cancelled' || e.status === 'postponed' || e.status === 'field closed';
    const open = openCards.has(e.key), fid = photoField(e, ctx);
    const logo = e.opponent && window.ClubLogos && window.ClubLogos.badgeHtml ? window.ClubLogos.badgeHtml(e.opponent, 18) : '';
    // Games and practices read differently at a glance (Nathan, Dec 3): a
    // gold date tile and stripe with GAME, home or away and the opponent
    // for a game; blue with PRACTICE and what kind for a practice.
    const game = e.kindLabel === 'Game';
    let title = e.source === 'practice' || !e.title ? e.kindLabel : e.title;
    if (!game && /^practice$/i.test(title)) title = 'Team practice';
    const dt = new Date(e.date + 'T00:00:00');
    const rel = /^(Today|Tomorrow)/.exec(e.whenText);
    const sub = [rel ? rel[1] + (e.mins != null ? ', ' + fmtMins(e.mins) : '') : (e.mins != null ? fmtMins(e.mins) : ''), e.place].filter(Boolean).join(' · ');
    const label = `${e.title && e.title !== e.kindLabel ? e.kindLabel + ' ' + e.title : e.kindLabel}, ${e.whenText}`;
    const dest = directionsTo(e.place, ctx.facilities);
    const row = (k, v) => v ? `<div class="unRow"><span>${k}</span><b>${esc(v)}</b></div>` : '';
    return `
        <div class="unCard ${game ? 'unGame' : 'unPractice'}${big ? ' unNext' : ''}${off ? ' unOff' : ''}${open ? ' unOpen' : ''}" data-un-card="${esc(e.key)}">
          <button type="button" class="listRow unHead" data-un-toggle aria-expanded="${open}" aria-label="${esc(label)}">
            <span class="unDate" aria-hidden="true"><span>${DAY[dt.getDay()]}</span><b>${dt.getDate()}</b></span>
            <span class="listRowMain">
              <span class="unKind">${game ? 'Game' + (e.homeAway ? ' · ' + e.homeAway : '') : 'Practice'}</span>
              <span class="listRowTitle">${logo}${esc(title)}</span>
              <span class="listRowSub">${esc(sub)}</span>
            </span>
            ${badgeFor(e, ctx, off)}
            <span class="unChev" aria-hidden="true"></span>
          </button>
          ${open ? `<div class="unBody">
            ${fid ? window.FieldPhotos.bannerHtml(fid.name, fid.sub.replace(/ · $/, ''), `data-un-banner="${esc(fid.key)}"`).replace('class="fieldBanner"', 'class="fieldBanner unBanner"') : ''}
            <div class="unDetails">
              ${row(game ? 'Game' : 'What', game ? e.title : title)}
              ${game && e.homeAway ? row('Home/Away', e.homeAway === 'Away' ? 'Away game' : 'Home game') : ''}
              ${row('When', e.whenText)}
              ${row('Where', e.place)}
              ${row('Arrive by', e.arrive)}
              ${row('Note', e.note)}
              ${off ? row('Status', e.status === 'field closed' ? 'The league closed this field that night' : e.status) : ''}
            </div>
            <div class="unActions">
              ${!dest ? '' : window.FieldDirections
                // A button, not a link: tapping it opens only the Directions pop-up.
                // The map app opens from Open in Maps inside it.
                ? '<button type="button" class="btn btnGhost btnSmall" data-un-dir>Directions</button>'
                : `<a class="btn btnGhost btnSmall" href="${esc(window.directionsLink ? window.directionsLink(dest) : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest))}" target="_blank" rel="noopener" data-un-dir>Directions</a>`}
              ${ctx.coach && e.source !== 'field' ? `<button type="button" class="btn btnGhost btnSmall" data-un-page="${esc(e.source)}|${esc(e.id)}">${e.source === 'game' ? 'Game page' : 'Practice page'}</button>` : ''}
              ${ctx.coach && e.source === 'field' ? '<button type="button" class="btn btnGhost btnSmall" data-un-page="field|">Field Bookings</button>' : ''}
            </div>
            ${!off && window.Rsvp ? window.Rsvp.panelHtml(ctx.t, e.key, ctx.name, ctx.coach, e.legacy, label, e.legacyDriving) : ''}
          </div>` : ''}
        </div>`;
  }
  function wireEvents(el, ctx, events, redraw, opts) {
    const find = key => events.find(x => x.key === key) || {};
    if (window.Rsvp) {
      window.Rsvp.wireChips(el, ctx.t, ctx.name, redraw, key => find(key).legacy, key => find(key).legacyDriving);
      el.querySelectorAll('[data-rsvp-inline]').forEach(box => {
        const e = find(box.dataset.rsvpInline);
        window.Rsvp.wireList(box, ctx.t, e.key, ctx.name, e.legacy, redraw, e.legacyDriving);
      });
    }
    el.querySelectorAll('[data-un-banner]').forEach(c => {
      window.FieldPhotos.apply(c, ctx.photos && ctx.photos[c.dataset.unBanner]);
    });
    // Directions opens the pop-up (js/field-directions.js): the drive, miles and
    // minutes, and what the field has; Open in Maps is inside it.
    el.querySelectorAll('[data-un-dir]').forEach(a => a.addEventListener('click', ev => {
      if (!window.FieldDirections) return;
      ev.preventDefault(); ev.stopPropagation();
      const e = find(a.closest('[data-un-card]').dataset.unCard);
      window.FieldDirections.open({ title: e.title && e.title !== e.kindLabel ? `${e.kindLabel} ${e.title}` : e.kindLabel, whenText: e.whenText, place: e.place, dest: directionsTo(e.place, ctx.facilities), fieldId: e.fieldId || '' });
    }));
    el.querySelectorAll('[data-un-toggle]').forEach(b => b.addEventListener('click', () => {
      const key = b.closest('[data-un-card]').dataset.unCard;
      if (openCards.has(key)) openCards.delete(key); else openCards.add(key);
      redraw();
    }));
    el.querySelectorAll('[data-un-page], [data-un-open]').forEach(b => b.addEventListener('click', () => {
      const [src, id] = (b.dataset.unPage || b.dataset.unOpen).split('|');
      if (src === 'game' && opts.onOpenGame) opts.onOpenGame(id);
      else if (src === 'practice' && opts.onOpenPractice) opts.onOpenPractice(id);
      else if (src === 'field' && opts.onOpenField) opts.onOpenField();
    }));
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
      let month = '', html = '';
      events.forEach(e => {
        const m = e.date.slice(0, 7);
        if (m !== month) { month = m; html += `<div class="sectionLabel">${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</div>`; }
        html += eventRow(e, false, ctx);
      });
      el.innerHTML = `
        ${html || `<div class="emptyState">Nothing coming up${showP ? '' : ' (practices are hidden)'}. Games${showP ? ' and practices' : ''} show here as soon as the coach adds them.</div>`}
        ${past.length ? `<button class="btn btnGhost" type="button" data-un-past style="width:100%;margin-top:6px;">${showPast ? 'Hide' : 'Show'} earlier games (${past.length})</button>` : ''}
        ${showPast ? `<div class="detailCard" style="margin-top:8px;">${past.map(g => {
          const played = g.ourScore != null && g.oppScore != null, r = played ? (g.ourScore > g.oppScore ? 'W' : g.ourScore < g.oppScore ? 'L' : 'T') : '';
          return `<div class="listRow" role="button" tabindex="0" data-un-open="game|${esc(g.id)}"><div class="listRowMain"><div class="listRowTitle">${g.homeAway === 'Away' ? '@' : 'vs'} ${esc(g.opponent || 'TBD')}</div><div class="listRowSub">${esc(dayText(g.date, today))}${g.location ? ' · ' + esc(g.location) : ''}</div></div>${played ? `<span class="badge badge${r === 'W' ? 'W' : r === 'L' ? 'L' : 'T'}">${r} ${esc(g.ourScore)}-${esc(g.oppScore)}</span>` : ''}</div>`;
        }).join('')}</div>` : ''}`;
      wireEvents(el, ctx, events, draw, opts);
      const pb = el.querySelector('[data-un-past]');
      if (pb) pb.addEventListener('click', () => { showPast = !showPast; draw(); });
    }
    draw();
  }

  // Month and Week on the family Schedule (Nathan, Dec 3: "within the month
  // mode... you should be able to click that... and say whether or not you
  // can go"): the day's events as the same cards the list uses, so a tap
  // opens the field banner, details, Directions and Going / Not going /
  // Need a Ride with seats. Returns fill(slot, iso): true once it drew the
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
        slot.innerHTML = day.map(e => eventRow(e, false, ctx)).join('') + played.filter(g => g.date === iso).map(g => {
          const r = g.ourScore > g.oppScore ? 'W' : g.ourScore < g.oppScore ? 'L' : 'T';
          return `<div class="listRow" role="button" tabindex="0" data-un-open="game|${esc(g.id)}"><div class="listRowMain"><div class="listRowTitle">${g.homeAway === 'Away' ? '@' : 'vs'} ${esc(g.opponent || 'TBD')}</div><div class="listRowSub">${esc(dayText(g.date, today))}${g.location ? ' · ' + esc(g.location) : ''}</div></div><span class="badge badge${r}">${r} ${esc(g.ourScore)}-${esc(g.oppScore)}</span></div>`;
        }).join('');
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
        ${events.length ? eventRow(events[0], true, ctx) : '<div class="emptyState">Nothing on the schedule yet. Games and practices show here as soon as the coach adds them.</div>'}
        ${rest.length ? `<div class="sectionLabel">Coming up</div>${list.map(e => eventRow(e, false, ctx)).join('')}
          ${rest.length > list.length ? `<button class="btn btnGhost" type="button" data-un-more style="width:100%;">Show all ${rest.length}</button>` : ''}` : ''}
        <button class="btn btnGhost" type="button" data-un-cal style="width:100%;margin-top:10px;">Add the schedule to my phone's calendar</button>
        ${!coach && !board && opts.onOpenRules ? '<button class="btn btnGhost" type="button" data-un-rules style="width:100%;margin-top:8px;">League rules</button>' : ''}
        ${!coach && !board && opts.personal && opts.uid && window.FanView ? '<button class="btn btnGhost" type="button" data-un-fans style="width:100%;margin-top:8px;">Invite grandparents and fans</button>' : ''}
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
      wireEvents(el, ctx, events, draw, opts);
      const on = (sel, fn) => el.querySelectorAll(sel).forEach(b => {
        b.addEventListener('click', fn);
        b.addEventListener('keydown', e => { if (e.key === 'Enter') fn.call(b, e); });
      });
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

  window.UpNext = { render, renderSchedule, dayCards, buildEvents, _test: { toMins, fmtMins, dayText, buildEvents, divisionRows, directionsTo } };
})();
