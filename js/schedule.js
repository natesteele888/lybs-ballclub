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
       same "absent means normal" convention as gameType. Coach sets
       this by hand and clears it by hand too once a postponed game's
       date is edited to the makeup date -- no auto-detection, same
       as every other manual field here),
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
  // The team's list and the public copy made from it, saved together.
  async function putGames(teamId, list) {
    await window.dbPutList(window.teamPath(teamId, 'schedule'), list, l => ({ [window.publicSchedulePath(teamId, 'games')]: l.map(toPublicGame) }));
    cache[teamId] = list;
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
    const entry = (name, pitches) => Object.assign({ id: uid('pc'), name, pitches }, played ? {} : { on: game.date });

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
      const addBtn = slotEl.querySelector('#pcAddBtn');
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
        try { await savePitches(log => log.concat([entry(name, pitches)])); } finally { addBtn.disabled = false; }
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
          try { await savePitches(log => log.concat(picked.map(r => entry(r.name, r.pitches)))); } finally { addChecked.disabled = false; }
        });
      });
    }
    renderLogged();
  }

  window.Schedule = {
    // Reads again when the copy on this phone is a little old, see
    // js/list-sync.js: two coaches, or one phone open since yesterday.
    async ensureLoaded(teamId) {
      const list = await loadGames(teamId);
      await window.LeagueTeams.ensureLoaded();
      return list;
    },
    getGames(teamId) {
      return (cache[teamId] || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    },
    // was (optional): the game as it looked when the form opened. Only what
    // the coach changed on the form is saved, so scores or pitch counts
    // another coach added in the meantime stay.
    // Nothing on this phone changes until the save worked, so tapping Save
    // again after "couldn't save" can't add the game twice.
    async saveGame(teamId, game, was) {
      const list = (cache[teamId] || []).slice();
      const idx = game.id ? list.findIndex(g => g.id === game.id) : -1;
      let saved = game;
      if (was && idx !== -1) saved = Object.assign({}, list[idx], changedFields(game, was));
      saved.updatedAt = new Date().toISOString();
      if (idx === -1) { saved.id = saved.id || uid('g'); list.push(saved); }
      else list[idx] = saved;
      await putGames(teamId, list);
      return saved;
    },
    async deleteGame(teamId, id) {
      await putGames(teamId, (cache[teamId] || []).filter(g => g.id !== id));
    },
    record(teamId) {
      let wins = 0, losses = 0, ties = 0;
      (cache[teamId] || []).forEach(g => {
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
      const today = todayIso();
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
        const statusBadge = g.status === 'postponed' ? '<span class="badge badgeTbd">Postponed</span>'
          : g.status === 'cancelled' ? '<span class="badge badgeTbd">Cancelled</span>' : '';
        const tbdBadge = !statusBadge && g.date < today ? '<span class="badge badgeTbd">?</span>' : '';
        const typeBadge = g.gameType === 'playoff' ? '<span class="badge gameTypeBadge gameTypePlayoff">Playoff</span>'
          : g.gameType === 'championship' ? '<span class="badge gameTypeBadge gameTypeChampionship">Championship</span>' : '';
        return `<div class="listRow" data-id="${escapeHtml(g.id)}" style="${g.status === 'cancelled' ? 'opacity:0.55;' : ''}">
          <div class="listRowMain">
            <div class="listRowTitle"><span class="standingsTeamLink" data-team-nav="${escapeHtml(g.opponent || '')}" tabindex="0" role="button" title="See ${escapeHtml(g.opponent || 'this team')}'s team page">${window.ClubLogos.badgeHtml(g.opponent, 18)}${g.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(g.opponent || 'TBD')}</span> ${typeBadge}</div>
            <div class="listRowSub">${escapeHtml(g.date ? fmtDay(g.date) : 'No date yet')}${g.gameTime ? ' · ' + escapeHtml(fmtTime(g.gameTime)) : ''}${g.location ? ' · ' + escapeHtml(g.location) : ''}</div>
          </div>
          ${statusBadge}${tbdBadge}
        </div>`;
      }).join('') || (opts.canEdit
        ? '<div class="emptyState">No games yet. Tap + Add game to add the first one.</div>'
        : '<div class="emptyState">No games scheduled yet. Check back once your coach adds them.</div>');
      containerEl.innerHTML = `
        <div class="sectionHeader">
          <div><div class="recordLine">Season record: <b>${recStr}</b></div></div>
          ${opts.canEdit ? '<button class="btn btnSmall" id="addGameBtn">+ Add game</button>' : ''}
        </div>
        <div class="listBody">${rows}</div>`;
      containerEl.querySelectorAll('.listRow, .gameResultCardWrap').forEach(row => {
        row.addEventListener('click', () => opts.onOpen && opts.onOpen(row.dataset.id));
      });
      if (opts.canEdit) {
        const addBtn = containerEl.querySelector('#addGameBtn');
        if (addBtn) addBtn.addEventListener('click', () => opts.onAdd && opts.onAdd());
      }
    },

    renderDetail(teamId, game, containerEl, opts) {
      opts = opts || {};
      const editing = !!opts.editing;
      if (!editing) {
        const played = game.ourScore != null && game.oppScore != null;
        // RSVPs: older taps saved on the game plus js/rsvp.js's own records.
        const rs = window.Rsvp && game.id ? { teamId, key: window.Rsvp.gameKey(game.id) } : null;
        const shown = rs ? Object.assign({}, game, { rsvps: window.Rsvp.answers(teamId, rs.key, game.rsvps) }) : game;
        containerEl.innerHTML = `
          <div class="detailCard">
            <h3><span class="standingsTeamLink" data-team-nav="${escapeHtml(game.opponent || '')}" tabindex="0" role="button" title="See ${escapeHtml(game.opponent || 'this team')}'s team page">${window.ClubLogos.badgeHtml(game.opponent, 26)}${game.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(game.opponent || 'TBD')}</span>
              ${game.gameType === 'playoff' ? '<span class="badge gameTypeBadge gameTypePlayoff">Playoff</span>' : ''}
              ${game.gameType === 'championship' ? '<span class="badge gameTypeBadge gameTypeChampionship">Championship</span>' : ''}
            </h3>
            <div class="detailRow">${escapeHtml(game.date ? fmtDay(game.date) : 'No date yet')}${game.gameTime ? ' · ' + escapeHtml(fmtTime(game.gameTime)) : ''}</div>
            ${game.status === 'postponed' ? '<div class="detailRow" style="color:var(--gold);"><b>Postponed</b> &mdash; edit the date once a makeup is set.</div>' : ''}
            ${game.status === 'cancelled' ? '<div class="detailRow" style="color:var(--status-red);"><b>Cancelled</b></div>' : ''}
            ${game.location ? `
            <div class="detailRow">${escapeHtml(game.location)}</div>
            <iframe class="inlineMapFrame" src="https://maps.google.com/maps?q=${encodeURIComponent(game.location)}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map"></iframe>
            <a class="btn btnGhost btnSmall" style="width:100%;margin:8px 0 12px;" href="${mapLink(game.location)}" target="_blank" rel="noopener">Open in Maps</a>` : ''}
            ${!played && game.opponent ? '<div id="theirContactSlot"></div>' : ''}
            ${(game.ourScore != null && game.oppScore != null) ? `<div class="detailRow"><b>Final: ${game.ourScore}-${game.oppScore}</b></div>` : ''}
            ${game.notes ? `<div class="detailRow">${escapeHtml(game.notes)}</div>` : ''}
            <div id="weatherSlot"></div>
            ${!played && game.status !== 'cancelled' ? (rs ? window.Rsvp.detailHtml(teamId, rs.key, opts.viewerName, opts.canEdit, game.rsvps, game.driving) : rsvpHtml(shown, opts.viewerName, opts.canEdit)) : ''}
            ${played ? gameBallHtml(game, opts) : ''}
            <div class="sectionLabel" style="margin-top:16px;">Pitching</div>
            <div id="pitchingSlot"></div>
            <div class="detailActions">
              ${opts.canEdit ? '<button class="btn" id="editBtn">Edit</button>' : ''}
              <button class="btn btnGhost" id="icsBtn">Add to calendar</button>
              <button class="btn btnGhost" id="backBtn">Back</button>
            </div>
          </div>`;
        const weatherSlot = containerEl.querySelector('#weatherSlot');
        if (weatherSlot && game.location && game.date) window.loadWeatherInto(weatherSlot, game.location, game.date, game.gameTime);
        renderPitchingSlot(teamId, game, containerEl.querySelector('#pitchingSlot'), opts);
        const contactSlot = containerEl.querySelector('#theirContactSlot');
        if (contactSlot) renderTheirContactSlot(game.opponent, contactSlot);
        if (!played && rs) window.Rsvp.wireDetail(containerEl, teamId, rs.key, opts.viewerName, game.rsvps, game.driving, opts.onItemChange);
        else if (!played) wireRsvp(containerEl, game, opts.viewerName, updated => window.Schedule.saveGame(teamId, updated), opts.onItemChange, rs);
        if (played) wireGameBall(containerEl, teamId, game, opts);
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
        containerEl.innerHTML = `
          <div class="detailCard">
            <label>Opponent<input id="fOpponent" value="${escapeHtml(game.opponent || '')}"></label>
            <label>Home or Away
              <select id="fHomeAway">
                <option value="Home" ${game.homeAway !== 'Away' ? 'selected' : ''}>Home</option>
                <option value="Away" ${game.homeAway === 'Away' ? 'selected' : ''}>Away</option>
              </select>
            </label>
            <label>Game type
              <select id="fGameType">
                <option value="regular" ${!game.gameType || game.gameType === 'regular' ? 'selected' : ''}>Regular season</option>
                <option value="playoff" ${game.gameType === 'playoff' ? 'selected' : ''}>Playoff</option>
                <option value="championship" ${game.gameType === 'championship' ? 'selected' : ''}>Championship</option>
              </select>
            </label>
            <label>Status
              <select id="fStatus">
                <option value="" ${!game.status ? 'selected' : ''}>Scheduled</option>
                <option value="postponed" ${game.status === 'postponed' ? 'selected' : ''}>Postponed</option>
                <option value="cancelled" ${game.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </label>
            <label>Date<input type="date" id="fDate" value="${escapeHtml(game.date || '')}"></label>
            <label>Game time<input type="time" id="fGameTime" value="${escapeHtml(timeForInput(game.gameTime))}"></label>
            <label>Location / address<input id="fLocation" value="${escapeHtml(game.location || '')}"></label>
            <label>Our score<input type="number" min="0" inputmode="numeric" id="fOurScore" value="${game.ourScore != null ? game.ourScore : ''}"></label>
            <label>Opponent score<input type="number" min="0" inputmode="numeric" id="fOppScore" value="${game.oppScore != null ? game.oppScore : ''}"></label>
            <label>GameChanger recap link (optional)<input type="url" id="fRecapUrl" inputmode="url" placeholder="https://web.gc.com/..." value="${escapeHtml(game.recapUrl || '')}"></label>
            <label>Notes<textarea id="fNotes">${escapeHtml(game.notes || '')}</textarea></label>
            <div class="detailActions">
              <button class="btn" id="saveBtn">Save</button>
              <button class="btn btnGhost" id="cancelBtn">Cancel</button>
              ${game.id && opts.onDelete ? '<button class="btn btnDanger" id="deleteBtn">Delete</button>' : ''}
            </div>
            <div id="formErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
          </div>`;
        containerEl.querySelector('#saveBtn').addEventListener('click', btnEvt => {
          const updated = Object.assign({}, game, {
            opponent: containerEl.querySelector('#fOpponent').value.trim(),
            homeAway: containerEl.querySelector('#fHomeAway').value,
            gameType: containerEl.querySelector('#fGameType').value,
            status: containerEl.querySelector('#fStatus').value || undefined,
            date: containerEl.querySelector('#fDate').value,
            // A time the box can't show ("TBD") stays unless a time was picked.
            gameTime: containerEl.querySelector('#fGameTime').value || (timeForInput(game.gameTime) ? '' : game.gameTime || ''),
            location: containerEl.querySelector('#fLocation').value.trim(),
            notes: containerEl.querySelector('#fNotes').value.trim(),
          });
          const our = containerEl.querySelector('#fOurScore').value;
          const opp = containerEl.querySelector('#fOppScore').value;
          const err = containerEl.querySelector('#formErr');
          const stop = (msg, sel) => { err.textContent = msg; const f = containerEl.querySelector(sel); if (f) f.focus(); };
          // A game with no date never showed on the calendar or Up Next, and its
          // pitch counts were skipped, with nothing to say so.
          if (!updated.date) { stop('Pick a date first. Without one the game won’t show on the calendar.', '#fDate'); return; }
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
