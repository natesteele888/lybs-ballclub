/* ============================================================
   Schedule -- games CRUD, modeled on the data shape and read-only-
   by-default UX the ASL Bengals audit found in that app's
   schedule.js, but without any of that file's football-specific
   narrative generation or hardcoded town-name opponent matching
   (not needed here -- this app only ever tracks one team's own
   schedule at a time, so "is this us" never comes up).

   Game shape: {id, opponent, date, arriveTime, gameTime, homeAway,
     location, ourScore, oppScore, notes, updatedAt,
     gameType ('regular' | 'playoff' | 'championship', default
       'regular' when unset -- old games saved before this field
       existed are just treated as regular season),
     status ('postponed' | 'cancelled', default unset/scheduled --
       same "absent means normal" convention as gameType. Set in LYBS
       Coaches now, see ONE HOME FOR GAMES below),
     pitchCounts: [{name, pitches}],
     rsvps: {name: 'in'|'out'}, driving: {name: seats} (older answers and
       Carpool seats; new ones are js/rsvp.js records, read with these),
     gameBall: {playerId, name} | null}

   Going, Need a Ride and drivers' seats are on every upcoming game and
   practice now (js/rsvp.js detailHtml), in place of the old Away-only
   Carpool. gameBall only ever renders once a game is played.

   An upcoming game's detail view also links to the opponent's own
   macleague.org team page when js/league-teams.js can resolve one --
   that page is where MAC League already publishes a coach contact
   for exactly this ("game is rained out, need to reach them"), so
   this links out to it rather than scraping and storing any coach's
   phone number or email in this app ourselves.

   pitchCounts feeds js/pitch-smart.js's eligibility calculator --
   logged by the coach on each completed game's detail view; upcoming
   games show a pitcher-availability preview there instead (computed
   from this team's own logged counts, plus an opponent mirror when
   one exists).

   ONE HOME FOR GAMES (Dec 25, 2026). A game's date, time, place, opponent
   and whether it's on live in LYBS Team (js/field-schedule.js,
   teamGames), and this file shows them from there. What this team keeps
   about a game (pitch counts, scores, notes, recap, game ball) is a record
   here with sg: the game's own id there, so it stays put when the game
   moves. The record also carries a copy of when and where, for no signal,
   the field screens and the public page. On reading, blend() puts the two
   together and says what kind each is:
     shared: true   from LYBS Team
     typed: true    typed in here before games had one home, and not matched
                    yet. It matches by itself when LYBS Team has a game
                    the same day against the same team; a coach can also say
                    which one it is (linkGame).
     gone: true     LYBS Team took it off, but this team has pitch counts
                    or a score for it, so it stays.

   Exposes:
     window.Schedule.ensureLoaded(teamId)   -- async, populates cache
     window.Schedule.getGames(teamId)       -- sync, cached array
     window.Schedule.saveGame(teamId, game) -- async upsert (by id)
     window.Schedule.deleteGame(teamId, id) -- async
     window.Schedule.record(teamId)         -- {wins, losses, ties}
     window.Schedule.renderList(teamId, containerEl, opts)
     window.Schedule.renderDetail(teamId, game, containerEl, opts)
   ============================================================ */
(function () {
  const cache = {}; // teamId -> games[]
  const loadGames = window.ListSync.loader(cache, t => window.teamPath(t, 'schedule'), window.ListSync.cleanList);

  /* ---------- The games from LYBS Team ---------- */
  const shared = {}; // teamId -> {list, at}: the last good read
  const reading = {};
  const FRESH_MS = window.ListSync.FRESH_MS, SLOW_MS = 2500;
  // Reads again when the copy is a little old. No signal: keeps what it has.
  // old: the last look didn't get through. A game missing from an old list may
  // just be new, so it isn't taken for one that was taken off.
  async function loadShared(teamId) {
    const have = shared[teamId], fresh = await readShared(teamId);
    if (!fresh && have && have === shared[teamId] && !(Math.abs(Date.now() - have.at) < FRESH_MS)) have.old = true;
    return fresh;
  }
  function readShared(teamId) {
    const FS = window.FieldSchedule, have = shared[teamId], age = have ? Date.now() - have.at : -1;
    if (!FS || !FS.teamGames || (have && age >= 0 && age < FRESH_MS)) return Promise.resolve(false);
    if (!reading[teamId]) {
      reading[teamId] = FS.teamGames(teamId).then(list => { shared[teamId] = { list, at: Date.now() }; return true; }, () => false)
        .finally(() => { delete reading[teamId]; });
    }
    return have ? Promise.race([reading[teamId], new Promise(r => setTimeout(() => r(false), SLOW_MS))]) : reading[teamId];
  }
  const FROM_COACHES = ['date', 'gameTime', 'opponent', 'homeAway', 'location', 'status'];
  const ADDED = ['shared', 'typed', 'gone', 'why', 'fieldId', 'coachNote', 'first']; // worked out on reading, never saved
  const asGame = x => ({ date: x.date, gameTime: `${x.t.slice(0, 2)}:${x.t.slice(2)}`, opponent: x.opponent, homeAway: x.homeAway, location: x.place, status: x.st || undefined });
  // Something this team put on the game itself, worth keeping if the game goes.
  const hasOwn = r => !!((r.pitchCounts || []).length || r.ourScore != null || r.oppScore != null || r.gameBall || String(r.notes || '').trim() || r.recapUrl
    || Object.keys(r.rsvps || {}).length || Object.keys(r.driving || {}).length);
  const words = v => String(v || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !/^(the|at|vs|lybs|youth|baseball|softball|little|league|ll|\d{1,2}u)$/.test(w));
  // "Ashford" and "Ashford Majors" are one team; "Ashford Blue" and "Ashford Red" aren't.
  function sameTeam(a, b) {
    const x = words(a), y = words(b);
    if (!x.length || !y.length) return false;
    const [few, many] = x.length <= y.length ? [x, y] : [y, x];
    return few.every(w => many.includes(w));
  }
  const mins = t => { const m = String(window.timeForInput ? window.timeForInput(t) : t || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; };
  // Which typed-in games are which shared ones: the same day (the day the
  // shared game was first set for counts too) and the same opponent, each
  // used once, closest in time first. A typed game with no opponent matches
  // when it's the only thing that day on both sides.
  function matchTyped(recs, list) {
    const FD = window.FieldSchedule && window.FieldSchedule._test ? window.FieldSchedule._test.firstDay : () => '';
    const taken = new Set(recs.filter(r => r.id !== r.sg).map(r => r.sg)), free = list.filter(g => !taken.has(g.id));
    const typed = recs.filter(r => !r.sg && r.date && !list.some(g => g.id === r.id)), pairs = [];
    typed.forEach(r => free.forEach(g => {
      const today1 = g.date === r.date;
      if (!today1 && FD(g.id) !== r.date) return;
      const blank = !words(r.opponent).length || /^tbd$/i.test(String(r.opponent).trim());
      if (!(sameTeam(r.opponent, g.opponent) || (blank && today1 && typed.filter(x => x.date === r.date).length === 1 && free.filter(x => x.date === r.date).length === 1))) return;
      pairs.push({ r, g, off: Math.abs(mins(r.gameTime) - Number(g.t.slice(0, 2)) * 60 - Number(g.t.slice(2))) + (today1 ? 0 : 5000) });
    }));
    const out = new Map(), used = new Set();
    pairs.sort((a, b) => a.off - b.off || (a.r.id < b.r.id ? -1 : 1)).forEach(p => { if (!out.has(p.r) && !used.has(p.g.id)) { out.set(p.r, p.g.id); used.add(p.g.id); } });
    return out;
  }
  // Pitches with no day of their own were thrown the day the game was on.
  const datedPitches = (r, now) => (r.pitchCounts || []).map(pc => (pc && !pc.on && r.date && r.date !== now ? Object.assign({}, pc, { on: r.date }) : pc));
  // Two records for one game (two phones, or one typed here and one from
  // LYBS Team): everything on either one, the first one's word on a tie.
  function joinRecs(recs, now) {
    const out = {};
    recs.forEach(r => Object.keys(r).forEach(k => {
      if (FROM_COACHES.includes(k) || ADDED.includes(k) || k === 'pitchCounts') return;
      if (out[k] === undefined || out[k] === null || out[k] === '') out[k] = r[k];
      else if (/^(rsvps|driving)$/.test(k)) out[k] = Object.assign({}, r[k], out[k]);
    }));
    const pitches = [];
    recs.forEach(r => datedPitches(r, now).forEach(pc => { if (pc && !(pc.id && pitches.some(x => x.id === pc.id))) pitches.push(pc); }));
    if (pitches.length) out.pitchCounts = pitches;
    return out;
  }
  // The team's records and LYBS Team's games as one list, plus the list as
  // it should be saved. Pure: recs and list are not changed.
  function blend(recs, from) {
    const list = from && from.list;
    if (!list) return { games: recs.map(r => Object.assign({}, r, r.sg ? { shared: true } : { typed: true })), save: recs };
    const match = matchTyped(recs, list), games = [], save = [];
    const spoken = new Set();
    list.forEach(g => {
      const mine = recs.filter(r => r.sg === g.id || r.id === g.id || match.get(r) === g.id);
      mine.forEach(r => spoken.add(r));
      // A typed-in one goes first: its id is what lineups and links know.
      mine.sort((a, b) => (a.id === g.id) - (b.id === g.id) || (a.id < b.id ? -1 : 1));
      const when = asGame(g), rec = Object.assign(mine.length ? joinRecs(mine, g.date) : { id: g.id }, when, { sg: g.id });
      if (!rec.status) delete rec.status;
      save.push(rec);
      games.push(Object.assign({}, rec, { shared: true, why: g.why || undefined, fieldId: g.fieldId || undefined, coachNote: g.note || undefined }));
    });
    recs.filter(r => !spoken.has(r)).forEach(r => {
      if (r.sg && from.old) { save.push(r); games.push(Object.assign({}, r, { shared: true })); return; }
      if (r.sg && !hasOwn(r)) return; // taken off in LYBS Team, and nothing here to keep
      if (r.sg && r.ourScore == null) r = Object.assign({}, r, { status: 'cancelled' });
      save.push(r);
      games.push(Object.assign({}, r, r.sg ? { gone: true } : { typed: true }));
    });
    return { games, save };
  }
  // Where a coach adds a game or changes when and where it is.
  const COACHES = 'schedule.html';
  const coachesLink = (label, cls) => `<a class="btn ${cls || 'btnSmall'}" data-coaches href="${COACHES}">${label}</a>`;
  // For a coach, on a game LYBS Team doesn't have: say so, and let them
  // point at the one it is.
  function strayHtml(teamId, game) {
    if (!game.typed && !game.gone) return '';
    const near = d => Math.abs(new Date(d + 'T12:00') - new Date((game.date || todayIso()) + 'T12:00'));
    const picks = window.Schedule.unlinked(teamId).sort((a, b) => near(a.date) - near(b.date)).slice(0, 12);
    return `<div class="gcAddForm" data-stray style="margin-top:12px;">
        <div class="sectionLabel">${game.gone ? 'Taken off in LYBS Team' : 'Not in LYBS Team yet'}</div>
        <div class="helpText">${game.gone ? 'This game isn’t on the schedule there anymore. What your team logged on it is kept here.' : 'This game was typed in here. Add it in LYBS Team too, and the two become one, with everything logged here.'}</div>
        ${picks.length ? `<label>Same game as<select id="strayPick"><option value="">Pick the game</option>${picks.map(g => `<option value="${escapeHtml(g.sg)}">${escapeHtml(`${fmtDay(g.date)}, ${fmtTime(g.gameTime)} ${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`)}</option>`).join('')}</select></label>
          ` : ''}
        <div class="detailActions">${picks.length ? '<button class="btn btnSmall" id="strayLink" type="button">Make them one game</button>' : ''}${game.typed ? coachesLink('Add it in LYBS Team', 'btnSmall btnGhost') : ''}</div>
      </div>`;
  }
  function wireStray(containerEl, teamId, game, opts) {
    const b = containerEl.querySelector('#strayLink');
    if (b) b.addEventListener('click', async () => {
      const pick = containerEl.querySelector('#strayPick').value;
      if (!pick) { window.showToast('Pick the game first.', 'info'); return; }
      if (!(await window.confirmModal('Make these one game? The day, time and place come from LYBS Team, and everything logged here goes with it.'))) return;
      await withBusyButton(b, 'Saving...', () => window.Schedule.linkGame(teamId, game.id, pick));
      if (opts.onItemChange) opts.onItemChange();
    });
  }
  const rsvpKey = g => window.Rsvp.gameKey(g.sg || g.id);
  const blended = teamId => blend(cache[teamId] || [], shared[teamId]).games;
  // Going or Not going saved under a typed game's old name shows on the
  // shared game too (js/rsvp.js).
  function tellRsvp(teamId) {
    if (window.Rsvp && window.Rsvp.sameAs) blended(teamId).forEach(g => { if (g.sg && g.id !== g.sg) window.Rsvp.sameAs(teamId, rsvpKey(g), window.Rsvp.gameKey(g.id)); });
  }
  // The team's list and the public copy made from it, saved together.
  // quiet: a tidy-up nobody asked for, so it fails without a word.
  async function putGames(teamId, list, quiet) {
    const pub = l => ({ [window.publicSchedulePath(teamId, 'games')]: blend(l, shared[teamId]).games.filter(g => !g.gone || g.ourScore != null).map(toPublicGame) });
    await window.dbPutList(window.teamPath(teamId, 'schedule'), list, pub, quiet ? { quiet: true } : undefined);
    cache[teamId] = list;
  }
  // After a fresh read: the team's copy of when and where catches up with
  // LYBS Team, so the field screens, the public page and a phone with no
  // signal have it. Only what changed is written, and only when something did.
  async function catchUp(teamId) {
    const recs = cache[teamId] || [], from = shared[teamId];
    if (!from || !window.dbPutList) return;
    const { save } = blend(recs, from), order = x => x.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    if (window.ListSync.eq(order(save), order(recs))) return;
    try { await putGames(teamId, save.map(r => JSON.parse(JSON.stringify(r))), true); } catch (e) { /* the next look does it */ }
  }
  function changedFields(now, was) {
    const out = {};
    new Set(Object.keys(now).concat(Object.keys(was))).forEach(k => { if (!window.ListSync.eq(now[k], was[k])) out[k] = now[k]; });
    return out;
  }

  // Public-mirror projection for js/public-view.js's no-sign-in schedule
  // panel -- see js/backend.js's publicSchedulePath() header comment.
  // Deliberately an allowlist, not an exclusion list: a field added to the
  // real game shape above should NOT show up here unless someone
  // deliberately adds it below. Excluded on purpose: notes, pitchCounts,
  // rsvps, driving, gameBall -- every one of those can carry a player's name.
  function toPublicGame(g) {
    return {
      id: g.id, opponent: g.opponent, date: g.date, arriveTime: g.arriveTime,
      gameTime: g.gameTime, homeAway: g.homeAway, location: g.location,
      gameType: g.gameType, status: g.status, ourScore: g.ourScore, oppScore: g.oppScore,
      // The GameChanger recap a coach pasted (Dec 3, for fans, js/fan-view.js):
      // a gc.com link only, so nothing else rides along.
      recapUrl: validRecapUrl(g.recapUrl) ? g.recapUrl.trim() : null,
    };
  }
  function validRecapUrl(u) { return /^https:\/\/([a-z0-9-]+\.)*gc\.com(\/[^\s"'<>]*)?$/i.test(String(u || '').trim()); }

  // Game Ball -- a completed-game-only highlight (game.gameBall =
  // {playerId, name} or null), same "attached to the item" shape as rsvps/
  // driving. Coach picks it from the roster opts.roster carries in (see
  // index.html's renderScheduleTab, which now loads Roster alongside
  // Schedule/Practices for exactly this); everyone sees who got it, same
  // visibility rule as the RSVP headcount -- a highlight only the coach
  // could see wouldn't be much of one.
  function gameBallHtml(game, opts) {
    const roster = opts.roster || [];
    return `
      <div class="sectionLabel" style="margin-top:16px;">Game Ball</div>
      ${game.gameBall ? `
        <div class="detailRow">${escapeHtml(game.gameBall.name)}</div>
        ${opts.canEdit ? '<button class="btn btnGhost btnTiny" id="gbClear" style="margin-top:6px;">Clear</button>' : ''}
        ` : (opts.canEdit ? `
        ${roster.length ? `
          <div class="drillChipRow">
            ${roster.map(p => `<button class="drillChip" data-gameball="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`).join('')}
          </div>` : '<div class="emptyState">Add players to the roster first.</div>'}
        ` : '<div class="emptyState">No game ball given yet.</div>')}`;
  }
  function wireGameBall(containerEl, teamId, game, opts) {
    containerEl.querySelectorAll('[data-gameball]').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const updated = Object.assign({}, game, { gameBall: { playerId: btn.dataset.gameball, name: btn.dataset.name } });
        try { await window.Schedule.saveGame(teamId, updated, game); } finally { btn.disabled = false; }
        if (opts.onItemChange) opts.onItemChange();
      });
    });
    const clearBtn = containerEl.querySelector('#gbClear');
    if (clearBtn) clearBtn.addEventListener('click', async () => {
      const updated = Object.assign({}, game, { gameBall: null });
      await window.Schedule.saveGame(teamId, updated, game);
      if (opts.onItemChange) opts.onItemChange();
    });
  }

  // Opponent's coach contact for an upcoming game -- straight from
  // js/team-details.js's mirror of their own public macleague.org page
  // (name/role, plus phone/email ONLY when that team's own page actually
  // publishes them), not a link out to go read it there. Same fire-and-
  // forget-after-the-main-render pattern as renderPitchingSlot/
  // loadWeatherInto just below/above.
  async function renderTheirContactSlot(opponentName, slotEl) {
    await Promise.all([window.LeagueTeams.ensureLoaded(), window.TeamDetails.ensureLoaded()]);
    const match = window.LeagueTeams.find(opponentName, window.TeamConfig.current().macLeagueDivisionId);
    const details = match ? window.TeamDetails.getTeam(match.teamId) : null;
    if (!slotEl.isConnected) return; // the coach already navigated away
    if (!details || !(details.staff || []).length) { slotEl.innerHTML = ''; return; }
    slotEl.innerHTML = `
      <div class="detailRow" style="display:flex;flex-direction:column;gap:4px;">
        ${details.staff.map(s => `<div>${escapeHtml(s.name || 'Unknown')}${s.role ? ' &middot; ' + escapeHtml(s.role) : ''}${s.phone ? ' &middot; ' + escapeHtml(s.phone) : ''}${s.emailUrl ? ` &middot; <a href="${escapeHtml(s.emailUrl)}" target="_blank" rel="noopener">Email</a>` : ''}</div>`).join('')}
      </div>`;
  }

  // Upcoming game (no score yet): pitcher-availability preview for both
  // sides. Completed game: shows/logs our own pitch counts for that game --
  // see js/pitch-smart.js for the eligibility math these feed into.
  async function renderPitchingSlot(teamId, game, slotEl, opts) {
    if (!slotEl) return;
    const division = (window.TeamConfig.current().macLeagueDivisionName) || null;
    await window.PitchSmart.ensureLoaded();
    const played = game.ourScore != null && game.oppScore != null;

    // A game stopped by rain has no final score, but MAC League still counts
    // the pitches thrown (general-rain-2), so from game day on a coach can log
    // them here too, under who's available.
    const canLog = opts.canEdit && game.date && game.date <= todayIso();
    let logEl = slotEl;
    if (!played) {
      const games = window.Schedule.getGames(teamId);
      slotEl.innerHTML = `
        <div class="sectionLabel">${escapeHtml(window.TeamConfig.current().shortName || 'Our team')}</div>
        <div id="pitchOurSlot"></div>
        <div class="sectionLabel" style="margin-top:12px;">${escapeHtml(game.opponent || 'Opponent')}</div>
        <div id="pitchTheirSlot"></div>
        ${canLog || (game.pitchCounts || []).length ? '<div class="sectionLabel" style="margin-top:12px;">Pitches thrown in this game</div><div class="helpText">Rained out partway? Log what was thrown. MAC League counts those pitches too.</div><div id="pitchLogSlot"></div>' : ''}`;
      window.PitchSmart.renderOurEligibility(slotEl.querySelector('#pitchOurSlot'), games, division, game.date, teamId);
      window.PitchSmart.renderOpponentEligibility(slotEl.querySelector('#pitchTheirSlot'), game.opponent, division, game.date);
      logEl = slotEl.querySelector('#pitchLogSlot');
      if (!logEl) return;
    }
    const slotTop = slotEl;
    slotEl = logEl;
    // Saves the log for this game and shows it. Only the saved copy is kept, so
    // tapping again after "couldn't save" can't count the same pitches twice.
    let saving = false;
    async function savePitches(change) { // change: this game's log -> the new log
      if (saving) return;
      saving = true;
      const now = window.Schedule.getGames(teamId).find(g => g.id === game.id) || game; // the other coach may have logged one since
      try { game = await window.Schedule.saveGame(teamId, Object.assign({}, now, { pitchCounts: change(now.pitchCounts || []) })); }
      finally { saving = false; }
      renderLogged();
      if (!played) window.PitchSmart.renderOurEligibility(slotTop.querySelector('#pitchOurSlot'), window.Schedule.getGames(teamId), division, game.date, teamId);
    }
    const entry = (name, pitches, id) => Object.assign({ id: id || uid('pc'), name, pitches }, played ? {} : { on: game.date });

    function renderLogged() {
      const logged = game.pitchCounts || [];
      // Every entry gets a stable id -- including ones logged before this
      // existed -- so its remove button can filter by identity instead of
      // array position. Position breaks when two different rows get
      // removed in quick succession: the first click's filter runs
      // synchronously and shrinks game.pitchCounts before its own await
      // even resolves, so the second click's index (captured from the
      // pre-removal render) no longer points at the row its button was
      // actually on. Assigned only in memory here, not written on its
      // own -- it rides along naturally the next time anything saves.
      logged.forEach(pc => { if (!pc.id) pc.id = uid('pc'); });
      const rows = logged.map(pc => `
        <div class="listRow" style="cursor:default;">
          <div class="listRowMain"><div class="listRowTitle">${escapeHtml(pc.name)}</div>${pc.on && pc.on !== game.date ? `<div class="listRowSub">Thrown ${escapeHtml(fmtDay(pc.on))}</div>` : ''}${division && window.PitchSmart.dailyMax(division) && pc.pitches > window.PitchSmart.dailyMax(division) ? `<div class="listRowSub" style="color:var(--status-red);">Over the ${window.PitchSmart.dailyMax(division)} a day max</div>` : ''}</div>
          <span class="badge badgeTbd">${escapeHtml(String(pc.pitches))} pitches</span>
          ${opts.canEdit ? `<button class="btn btnTiny" data-pcid="${escapeHtml(pc.id)}" title="Remove" aria-label="Remove ${escapeHtml(pc.name)}">&times;</button>` : ''}
        </div>`).join('') || '<div class="emptyState">No pitch counts logged for this game yet.</div>';
      const form = opts.canEdit ? `
        ${pitchCountImportHtml()}
        <div class="gcAddForm" style="margin-top:10px;">
          <div class="sectionLabel">Log a pitcher</div>
          <label>Pitcher name<input id="pcName" list="pcRoster" autocomplete="off" placeholder="First L"></label>
          <datalist id="pcRoster">${(opts.roster || []).map(p => `<option value="${escapeHtml(p.name)}"></option>`).join('')}</datalist>
          <label>Pitches thrown<input id="pcPitches" type="number" min="1" max="200" inputmode="numeric"></label>
          <button class="btn btnSmall" id="pcAddBtn">Add</button>
          <div id="pcErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
        </div>` : '';
      slotEl.innerHTML = `<div class="listBody">${rows}</div>${macReportHtml()}${form}`;
      slotEl.querySelectorAll('button[data-pcid]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const removedId = btn.dataset.pcid;
          btn.disabled = true;
          try { await savePitches(log => log.filter(pc => pc.id !== removedId)); } finally { btn.disabled = false; }
        });
      });
      const addBtn = slotEl.querySelector('#pcAddBtn'), nextId = uid('pc'); // the same until this one is saved
      if (addBtn) addBtn.addEventListener('click', async () => {
        const typed = slotEl.querySelector('#pcName').value.trim();
        const count = slotEl.querySelector('#pcPitches').value.trim(), pitches = Number(count);
        const err = slotEl.querySelector('#pcErr');
        if (!typed) { err.textContent = 'Type the pitcher’s name.'; return; }
        // A blank box used to save as 0 pitches, which reads as "no rest needed".
        if (!count || !Number.isInteger(pitches) || pitches < 1 || pitches > 200) { err.textContent = 'Type how many pitches, as a whole number from 1 to 200.'; return; }
        err.textContent = '';
        const name = rosterName(typed), max = division ? window.PitchSmart.dailyMax(division) : null;
        const already = (game.pitchCounts || []).filter(pc => canonName(pc.name) === canonName(name));
        if (already.length && !(await window.confirmModal(`${name} already has ${already.map(pc => pc.pitches).join(' + ')} pitches on this game. Add ${pitches} more?`))) return;
        if (max && pitches > max && !(await window.confirmModal(`${pitches} is over the ${max} a day max for ${division}. Is that number right?`))) return;
        addBtn.disabled = true;
        try { await savePitches(log => log.filter(pc => pc.id !== nextId).concat([entry(name, pitches, nextId)])); } finally { addBtn.disabled = false; }
      });
      wirePitchCountImport();
      wireMacReport();
    }

    // MAC League wants every pitcher's first name, last initial, uniform
    // number and pitches within 24 hours (js/mac-report.js). Coaches only,
    // since they're the ones who enter it on macleague.org.
    function macReport() {
      return window.MacReport.build({
        teamName: window.TeamConfig.current().name,
        opponent: game.opponent,
        date: game.date,
        pitchCounts: game.pitchCounts || [],
        roster: opts.roster || [],
        toFirstLastInitial: window.StatsImport && window.StatsImport.toFirstLastInitial,
      });
    }
    function macReportHtml() {
      if (!opts.canEdit || !window.MacReport || !(game.pitchCounts || []).length) return '';
      const r = macReport();
      return `
        <div class="gcAddForm" id="macReport" style="margin-top:10px;">
          <div class="sectionLabel">For MAC League</div>
          <div class="helpText">Enter these on the MAC League site within 24 hours, or before your next game if that's sooner.${r.missingNumbers ? ` ${r.missingNumbers === 1 ? 'One pitcher has' : r.missingNumbers + ' pitchers have'} no uniform number on the roster yet (shown as # ?).` : ''}</div>
          <pre id="macReportText" style="white-space:pre-wrap;margin:8px 0;font:inherit;">${escapeHtml(r.text)}</pre>
          <button class="btn btnSmall" id="macReportCopy">Copy for MAC League</button>
          <span id="macReportMsg" class="helpText" style="margin-left:8px;"></span>
        </div>`;
    }
    function wireMacReport() {
      const btn = slotEl.querySelector('#macReportCopy');
      if (!btn) return;
      btn.addEventListener('click', async () => {
        const text = macReport().text;
        const msg = slotEl.querySelector('#macReportMsg');
        const say = (t, good) => { msg.textContent = t; msg.style.color = good ? 'var(--status-green)' : 'var(--status-red)'; };
        try {
          if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); say('Copied.', true); return; }
        } catch (e) { /* fall through */ }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:0;left:-9999px;';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        say(ok ? 'Copied.' : 'Could not copy automatically -- select the text above and copy it.', ok);
      });
    }

    // Resolve a typed or imported name against the roster before storing --
    // js/pitch-smart.js's eligibility math groups appearances by this exact
    // name string (appearancesByPitcher), with no roster/id tie at all. A
    // free-typed field with no normalization means the SAME real pitcher
    // logged as "Jake T" on Monday and "Jake T." (or just a typo) on
    // Wednesday becomes two unrelated histories -- Wednesday's pitches never
    // count against Monday's rest-day clock, and a pitcher who should still
    // be resting can silently show eligible. toFirstLastInitial is the same
    // canonicalizer js/stats-import.js already uses to match an uploaded
    // GameChanger name against this same roster; reusing it here keeps one
    // pitcher's name consistent across every game log rather than inventing
    // a second normalization scheme. Falls back to the name verbatim for a
    // non-roster call-up/guest pitcher, or when the name is ambiguous
    // against the roster (matches more than one player) -- same "don't
    // guess" rule matchRosterPlayer itself follows.
    function canonName(s) { return window.StatsImport.toFirstLastInitial(s).toLowerCase(); }
    function rosterName(typed) {
      const matches = (opts.roster || []).filter(p => canonName(p.name) === canonName(typed));
      return matches.length === 1 ? matches[0].name : typed;
    }

    // One-tap import from Walk-Up's Pitch Count on this same phone -- see
    // js/pitch-count-import.js. Shown only when Pitch Count has pitches for
    // this game's date, and nothing is saved until the coach reviews the
    // list and taps Add. A pitcher already logged on this game starts
    // unticked, so a second tap can't log the same outing twice.
    function pitchCountRows() {
      if (!window.PitchCountImport || !game.date) return [];
      let found = [];
      try { found = window.PitchCountImport.dayTotals(k => localStorage.getItem(k), game.date); } catch (e) { found = []; }
      const logged = (game.pitchCounts || []).map(pc => canonName(pc.name));
      return found.map((r, i) => {
        const name = rosterName(r.name);
        return { i, name, pitches: r.pitches, already: logged.indexOf(canonName(name)) >= 0 };
      });
    }
    function pitchCountImportHtml() {
      const rows = pitchCountRows();
      // Nothing new to bring in once every pitcher is already on this game.
      if (!rows.length || rows.every(r => r.already)) return '';
      const n = rows.length;
      return `
        <div class="gcAddForm" id="pcImport" style="margin-top:10px;">
          <div class="sectionLabel">From Pitch Count</div>
          <div class="detailRow">Pitch Count on this phone has ${n} pitcher${n === 1 ? '' : 's'} for ${escapeHtml(fmtDay(game.date))}.</div>
          <button class="btn btnSmall" id="pcImportOpen">Bring in from Pitch Count</button>
        </div>`;
    }
    function wirePitchCountImport() {
      const box = slotEl.querySelector('#pcImport');
      const openBtn = slotEl.querySelector('#pcImportOpen');
      if (!box || !openBtn) return;
      openBtn.addEventListener('click', () => {
        const rows = pitchCountRows();
        if (!rows.length) { renderLogged(); return; }
        const sameDay = window.Schedule.getGames(teamId).filter(g => g.date === game.date).length > 1;
        box.innerHTML = `
          <div class="sectionLabel">From Pitch Count</div>
          ${sameDay ? '<div class="detailRow">Pitch Count adds up the whole day, so these totals include every game on this date.</div>' : ''}
          ${rows.map(r => `
            <label class="listRow" style="cursor:pointer;">
              <input type="checkbox" data-pcimport="${r.i}" ${r.already ? '' : 'checked'}>
              <div class="listRowMain"><div class="listRowTitle">${escapeHtml(r.name)}</div>${r.already ? '<div class="listRowSub">Already logged for this game</div>' : ''}</div>
              <span class="badge badgeTbd">${escapeHtml(String(r.pitches))} pitches</span>
            </label>`).join('')}
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button class="btn btnSmall" id="pcImportAdd">Add checked pitchers</button>
            <button class="btn btnSmall btnGhost" id="pcImportCancel">Cancel</button>
          </div>`;
        box.querySelector('#pcImportCancel').addEventListener('click', () => renderLogged());
        const addChecked = box.querySelector('#pcImportAdd');
        addChecked.addEventListener('click', async () => {
          const picked = rows.filter(r => { const cb = box.querySelector(`input[data-pcimport="${r.i}"]`); return cb && cb.checked; });
          if (!picked.length) { renderLogged(); return; }
          addChecked.disabled = true;
          try { await savePitches(log => log.filter(pc => !picked.some(r => r.id === pc.id)).concat(picked.map(r => entry(r.name, r.pitches, r.id = r.id || uid('pc'))))); } finally { addChecked.disabled = false; }
        });
      });
    }
    renderLogged();
  }

  window.Schedule = {
    // Reads again when the copy on this phone is a little old, see
    // js/list-sync.js: two coaches, or one phone open since yesterday.
    async ensureLoaded(teamId) {
      const [, fresh] = await Promise.all([loadGames(teamId), loadShared(teamId)]);
      if (fresh) await catchUp(teamId);
      tellRsvp(teamId);
      await window.LeagueTeams.ensureLoaded();
      return window.Schedule.getGames(teamId);
    },
    // js/pitch-smart.js: the time these games are from when there's no signal, else 0.
    oldSince: teamId => loadGames.oldSince(teamId),
    // The games as copies: change one with saveGame, not in place.
    getGames(teamId) {
      return blended(teamId).sort((a, b) => (a.date || '').localeCompare(b.date || '') || mins(a.gameTime) - mins(b.gameTime));
    },
    // Games in LYBS Team that no typed-in or left-over record is yet, for
    // "Which game is this?".
    unlinked(teamId) {
      const recs = (cache[teamId] || []).filter(r => r.sg && (hasOwn(r) || r.id !== r.sg)).map(r => r.sg);
      return blended(teamId).filter(g => g.shared && !recs.includes(g.sg));
    },
    // A coach says a game typed in here (or taken off there) is that one.
    async linkGame(teamId, id, sg) {
      const list = (cache[teamId] || []).map(r => (r.id === id ? Object.assign({}, r, { sg }) : r));
      const g = ((shared[teamId] || {}).list || []).find(x => x.id === sg), rec = list.find(r => r.id === id);
      if (!g || !rec) return null;
      await putGames(teamId, blend(list, shared[teamId]).save);
      tellRsvp(teamId);
      return window.Schedule.getGames(teamId).find(x => x.sg === sg) || null;
    },
    // was (optional): the game as it looked when the form opened. Only what
    // the coach changed on the form is saved, so scores or pitch counts
    // another coach added in the meantime stay.
    // Nothing on this phone changes until the save worked, so tapping Save
    // again after "couldn't save" can't add the game twice.
    // A game from LYBS Team keeps its day, time, place and opponent from
    // there whatever is passed in.
    async saveGame(teamId, game, was) {
      let list = (cache[teamId] || []).slice();
      const same = r => r.id === game.id || (game.sg && r.sg === game.sg);
      const idx = game.id ? list.findIndex(same) : -1;
      let saved = Object.assign({}, game);
      if (was && idx !== -1) saved = Object.assign({}, list[idx], changedFields(game, was));
      ADDED.forEach(k => { delete saved[k]; });
      saved.updatedAt = new Date().toISOString();
      if (idx === -1) { saved.id = saved.id || uid('g'); list.push(saved); }
      else { saved.id = list[idx].id; list[idx] = saved; }
      list = blend(list, shared[teamId]).save;
      await putGames(teamId, list);
      return window.Schedule.getGames(teamId).find(g => g.id === saved.id) || saved;
    },
    async deleteGame(teamId, id) {
      await putGames(teamId, (cache[teamId] || []).filter(g => g.id !== id));
    },
    record(teamId) {
      let wins = 0, losses = 0, ties = 0;
      blended(teamId).forEach(g => {
        if (g.ourScore == null || g.oppScore == null) return;
        if (g.ourScore > g.oppScore) wins++;
        else if (g.ourScore < g.oppScore) losses++;
        else ties++;
      });
      return { wins, losses, ties };
    },

    renderList(teamId, containerEl, opts) {
      opts = opts || {};
      const games = window.Schedule.getGames(teamId);
      const rec = window.Schedule.record(teamId);
      const recStr = rec.ties ? `${rec.wins}-${rec.losses}-${rec.ties}` : `${rec.wins}-${rec.losses}`;
      const today = todayIso(), hasShared = !!shared[teamId];
      const ourName = (window.TeamConfig.current().shortName) || (window.TeamConfig.current().name) || 'Us';
      const rows = games.map(g => {
        const played = g.ourScore != null && g.oppScore != null;
        if (played) {
          const result = g.ourScore > g.oppScore ? 'W' : (g.ourScore < g.oppScore ? 'L' : 'T');
          const club = window.ClubLogos.find(g.opponent);
          const card = window.GameCard.resultHtml({
            date: fmtDay(g.date), homeAway: g.homeAway,
            ourName, ourScore: g.ourScore,
            theirName: g.opponent || 'TBD', theirScore: g.oppScore,
            theirLogoUrl: club ? club.logoUrl : null,
            result, gameType: g.gameType,
          });
          return `<div class="gameResultCardWrap" data-id="${escapeHtml(g.id)}" style="cursor:pointer;">${card}</div>`;
        }
        const statusBadge = g.gone ? '<span class="badge badgeTbd">Taken off</span>' : g.why ? `<span class="badge badgeTbd">${escapeHtml(g.why)}</span>` : g.status === 'postponed' ? '<span class="badge badgeTbd">Postponed</span>'
          : g.status === 'cancelled' ? '<span class="badge badgeTbd">Cancelled</span>' : '';
        const strayBadge = opts.canEdit && g.typed && hasShared ? '<span class="badge badgeTbd">Not in LYBS Team</span>' : '';
        const tbdBadge = !statusBadge && !strayBadge && g.date < today ? '<span class="badge badgeTbd">?</span>' : '';
        const typeBadge = g.gameType === 'playoff' ? '<span class="badge gameTypeBadge gameTypePlayoff">Playoff</span>'
          : g.gameType === 'championship' ? '<span class="badge gameTypeBadge gameTypeChampionship">Championship</span>' : '';
        return `<div class="listRow" data-id="${escapeHtml(g.id)}" style="${g.status === 'cancelled' ? 'opacity:0.55;' : ''}">
          <div class="listRowMain">
            <div class="listRowTitle"><span class="standingsTeamLink" data-team-nav="${escapeHtml(g.opponent || '')}" tabindex="0" role="button" title="See ${escapeHtml(g.opponent || 'this team')}'s team page">${window.ClubLogos.badgeHtml(g.opponent, 18)}${g.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(g.opponent || 'TBD')}</span> ${typeBadge}</div>
            <div class="listRowSub">${escapeHtml(g.date ? fmtDay(g.date) : 'No date yet')}${g.gameTime ? ' · ' + escapeHtml(fmtTime(g.gameTime)) : ''}${g.location ? ' · ' + escapeHtml(g.location) : ''}</div>
          </div>
          ${statusBadge}${strayBadge}${tbdBadge}
        </div>`;
      }).join('') || (opts.canEdit
        ? '<div class="emptyState">No games yet. Add them in LYBS Team and they show here.</div>'
        : '<div class="emptyState">No games scheduled yet. Check back once your coach adds them.</div>');
      containerEl.innerHTML = `
        <div class="sectionHeader">
          <div><div class="recordLine">Season record: <b>${recStr}</b></div></div>
          ${opts.canEdit ? coachesLink('Add a game in LYBS Team') : ''}
        </div>
        <div class="listBody">${rows}</div>`;
      containerEl.querySelectorAll('.listRow, .gameResultCardWrap').forEach(row => {
        row.addEventListener('click', () => opts.onOpen && opts.onOpen(row.dataset.id));
      });
    },

    renderDetail(teamId, game, containerEl, opts) {
      opts = opts || {};
      const editing = !!opts.editing;
      if (!editing) {
        const played = game.ourScore != null && game.oppScore != null;
        const spot = game.fieldId ? `${game.location}, Lunenburg, MA` : game.location; // what a map can find
        // RSVPs: older taps saved on the game plus js/rsvp.js's own records.
        const rs = window.Rsvp && game.id ? { teamId, key: rsvpKey(game) } : null;
        const shown = rs ? Object.assign({}, game, { rsvps: window.Rsvp.answers(teamId, rs.key, game.rsvps) }) : game;
        containerEl.innerHTML = `
          <div class="detailCard">
            <h3><span class="standingsTeamLink" data-team-nav="${escapeHtml(game.opponent || '')}" tabindex="0" role="button" title="See ${escapeHtml(game.opponent || 'this team')}'s team page">${window.ClubLogos.badgeHtml(game.opponent, 26)}${game.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(game.opponent || 'TBD')}</span>
              ${game.gameType === 'playoff' ? '<span class="badge gameTypeBadge gameTypePlayoff">Playoff</span>' : ''}
              ${game.gameType === 'championship' ? '<span class="badge gameTypeBadge gameTypeChampionship">Championship</span>' : ''}
            </h3>
            <div class="detailRow">${escapeHtml(game.date ? fmtDay(game.date) : 'No date yet')}${game.gameTime ? ' · ' + escapeHtml(fmtTime(game.gameTime)) : ''}</div>
            ${game.status === 'postponed' ? `<div class="detailRow" style="color:var(--gold);"><b>${game.why ? escapeHtml(game.why) : 'Postponed'}</b>. The new time shows here once it’s set in LYBS Team.</div>` : ''}
            ${game.status === 'cancelled' && !game.gone ? '<div class="detailRow" style="color:var(--status-red);"><b>Cancelled</b></div>' : ''}
            ${game.location ? `
            <div class="detailRow">${escapeHtml(game.location)}</div>
            <iframe class="inlineMapFrame" src="https://maps.google.com/maps?q=${encodeURIComponent(spot)}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map"></iframe>
            <a class="btn btnGhost btnSmall" style="width:100%;margin:8px 0 12px;" href="${mapLink(spot)}" target="_blank" rel="noopener">Open in Maps</a>` : ''}
            ${!played && game.opponent ? '<div id="theirContactSlot"></div>' : ''}
            ${(game.ourScore != null && game.oppScore != null) ? `<div class="detailRow"><b>Final: ${game.ourScore}-${game.oppScore}</b></div>` : ''}
            ${game.coachNote ? `<div class="detailRow">${escapeHtml(game.coachNote)}</div>` : ''}
            ${game.notes ? `<div class="detailRow">${escapeHtml(game.notes)}</div>` : ''}
            ${opts.canEdit && shared[teamId] ? strayHtml(teamId, game) : ''}
            <div id="weatherSlot"></div>
            ${!played && game.status !== 'cancelled' && !game.gone ? (rs ? window.Rsvp.detailHtml(teamId, rs.key, opts.viewerName, opts.canEdit, game.rsvps, game.driving) : rsvpHtml(shown, opts.viewerName, opts.canEdit)) : ''}
            ${played ? gameBallHtml(game, opts) : ''}
            <div class="sectionLabel" style="margin-top:16px;">Pitching</div>
            <div id="pitchingSlot"></div>
            <div class="detailActions">
              ${opts.canEdit ? `<button class="btn" id="editBtn">Score and notes</button>${game.shared ? coachesLink('Change time or place in LYBS Team', 'btnGhost') : ''}` : ''}
              <button class="btn btnGhost" id="icsBtn">Add to calendar</button>
              <button class="btn btnGhost" id="backBtn">Back</button>
            </div>
          </div>`;
        const weatherSlot = containerEl.querySelector('#weatherSlot');
        if (weatherSlot && game.location && game.date) window.loadWeatherInto(weatherSlot, spot, game.date, game.gameTime);
        renderPitchingSlot(teamId, game, containerEl.querySelector('#pitchingSlot'), opts);
        const contactSlot = containerEl.querySelector('#theirContactSlot');
        if (contactSlot) renderTheirContactSlot(game.opponent, contactSlot);
        if (!played && rs) window.Rsvp.wireDetail(containerEl, teamId, rs.key, opts.viewerName, game.rsvps, game.driving, opts.onItemChange);
        else if (!played) wireRsvp(containerEl, game, opts.viewerName, updated => window.Schedule.saveGame(teamId, updated), opts.onItemChange, rs);
        if (played) wireGameBall(containerEl, teamId, game, opts);
        wireStray(containerEl, teamId, game, opts);
        const editBtn = containerEl.querySelector('#editBtn');
        if (editBtn) editBtn.addEventListener('click', () => opts.onEdit && opts.onEdit());
        containerEl.querySelector('#icsBtn').addEventListener('click', () => {
          const ics = window.buildICS([{
            uid: game.id, title: `${window.TeamConfig.current().shortName} ${game.homeAway === 'Away' ? '@' : 'vs'} ${game.opponent || 'TBD'}`,
            date: game.date, time: game.gameTime, location: game.location, description: game.notes,
          }]);
          window.downloadICS(`${game.opponent || 'game'}.ics`, ics);
        });
        containerEl.querySelector('#backBtn').addEventListener('click', () => opts.onBack && opts.onBack());
      } else {
        const was = JSON.parse(JSON.stringify(game)); // as it is now, before anyone else's change comes in
        const id = game.id || uid('g'); // one form is one game: Save again after a lost answer can't add a second
        containerEl.innerHTML = `
          <div class="detailCard">
            <h3>${game.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(game.opponent || 'TBD')}</h3>
            <div class="detailRow">${escapeHtml(game.date ? fmtDay(game.date) : 'No date yet')}${game.gameTime ? ' · ' + escapeHtml(fmtTime(game.gameTime)) : ''}${game.location ? ' · ' + escapeHtml(game.location) : ''}</div>
            <div class="helpText">The day, time, place and opponent are set in LYBS Team. <a data-coaches href="${COACHES}">Change them there</a>.</div>
            <label>Game type
              <select id="fGameType">
                <option value="regular" ${!game.gameType || game.gameType === 'regular' ? 'selected' : ''}>Regular season</option>
                <option value="playoff" ${game.gameType === 'playoff' ? 'selected' : ''}>Playoff</option>
                <option value="championship" ${game.gameType === 'championship' ? 'selected' : ''}>Championship</option>
              </select>
            </label>
            <label>Our score<input type="number" min="0" inputmode="numeric" id="fOurScore" value="${game.ourScore != null ? game.ourScore : ''}"></label>
            <label>Opponent score<input type="number" min="0" inputmode="numeric" id="fOppScore" value="${game.oppScore != null ? game.oppScore : ''}"></label>
            <label>GameChanger recap link (optional)<input type="url" id="fRecapUrl" inputmode="url" placeholder="https://web.gc.com/..." value="${escapeHtml(game.recapUrl || '')}"></label>
            <label>Notes<textarea id="fNotes">${escapeHtml(game.notes || '')}</textarea></label>
            <div class="detailActions">
              <button class="btn" id="saveBtn">Save</button>
              <button class="btn btnGhost" id="cancelBtn">Cancel</button>
              ${game.id && opts.onDelete && !game.shared ? '<button class="btn btnDanger" id="deleteBtn">Delete</button>' : ''}
            </div>
            <div id="formErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
          </div>`;
        containerEl.querySelector('#saveBtn').addEventListener('click', btnEvt => {
          const updated = Object.assign({}, game, { id }, {
            gameType: containerEl.querySelector('#fGameType').value,
            notes: containerEl.querySelector('#fNotes').value.trim(),
          });
          const our = containerEl.querySelector('#fOurScore').value;
          const opp = containerEl.querySelector('#fOppScore').value;
          const err = containerEl.querySelector('#formErr');
          const stop = (msg, sel) => { err.textContent = msg; const f = containerEl.querySelector(sel); if (f) f.focus(); };
          if ((our === '') !== (opp === '')) { stop('Enter both scores, or leave both blank until the game is played.', our === '' ? '#fOurScore' : '#fOppScore'); return; }
          if (Number(our) < 0 || Number(opp) < 0) { stop('Scores can’t be below zero.', '#fOurScore'); return; }
          err.textContent = '';
          updated.ourScore = our === '' ? null : Number(our);
          updated.oppScore = opp === '' ? null : Number(opp);
          const recap = containerEl.querySelector('#fRecapUrl').value.trim();
          updated.recapUrl = validRecapUrl(recap) ? recap : null;
          if (opts.onSave) withBusyButton(btnEvt.target, 'Saving...', () => opts.onSave(updated, was));
        });
        containerEl.querySelector('#cancelBtn').addEventListener('click', () => opts.onCancel && opts.onCancel());
        const deleteBtn = containerEl.querySelector('#deleteBtn');
        if (deleteBtn) deleteBtn.addEventListener('click', () => opts.onDelete(game.id));
      }
    },
  };
})();
