/* ============================================================
   "Tonight in the League" -- every game happening today, grouped
   into one section per MAC League division (Rookies/Minors/Majors),
   each internally sorted by start time with a small league chip on
   every card. With only a handful of divisions a dropdown filter
   was more indirection than the data needs -- every division's
   section is just always there, from the same shared/
   macLeagueStandings mirror js/standings.js reads (see
   scripts/scrape-standings.mjs's parseTodayGames). Mounted on the
   Homepage tab.

   Each team name opens the same in-app Team Page a game card's own
   opponent link does (data-team-nav, routed by index.html's one
   delegated handler) -- not an external macleague.org link. This
   ticker spans every division, not just ours, so a resolved team
   also carries its own data-team-division; js/team-page.js reads
   that instead of assuming our own division when it re-resolves the
   name, which used to silently fail (no standings, no town, no
   "full schedule" link) for any team from a division other than
   ours. The Team Page itself still has its own explicit, clearly
   labeled "Full schedule, roster & coach contact on macleague.org"
   link for whoever wants to go further -- NOT to GameChanger.
   GameChanger has no public directory to resolve an arbitrary
   opponent's page from just a name; the only GameChanger link this
   app can make is to our OWN configured team's widget (see
   js/gamechanger.js), which won't be true for the other ~30+ teams
   across a league.

   "Watch live on GameChanger" only appears on a card where this
   app's own configured team (window.TeamConfig) is one of the two
   teams -- it switches to this app's own GameChanger tab (opts.
   onWatchLive), never an external link, since there's no per-game
   GameChanger URL to link to even for our own team, only the
   embedded widget. The match is a name check against this app's
   own shortName ("Select"), which is enough while this app only
   ever runs one team -- see team-registry.js's header for what a
   second team would need instead.

   gameRowHtml() (the compact side-by-side row, NOT the card layout
   below) stays separately in use by js/standings.js's "Today's
   games" section, which is already scoped to one division and
   doesn't need a league chip.

   Tapping a card anywhere else (not a team name, not Watch Live)
   opens js/game-preview.js's full matchup/standings/recent-form
   view -- data-game-nav + data-game-id/data-game-division, routed
   by index.html's own delegated handler (same shape as data-team-
   nav, just a sibling attribute rather than reusing it, since "see
   this team's own page" and "preview this specific game" are two
   different taps on the same card). Only stamped when game.gameId
   exists -- the old string-only todayGames entries (pre-dating this
   shape) stay fully inert, same as they always have been.
   ============================================================ */
(function () {
  let cache = null; // shared/macLeagueStandings contents
  let cacheAt = 0;
  const DIVISION_NAMES = { '33694': 'Rookies', '33695': 'Minors', '33696': 'Majors' };

  // Same redundant "12u "/"10u "/"8u " prefix js/standings.js strips --
  // every team in a division carries it, and the division picker right
  // above this list already says which division (hence bracket) it is.
  //
  // recordSuffix (optional, mergedCardHtml only) renders a team's season
  // W-L record right next to its name -- kept out of the shared right-hand
  // slot a real live/final score uses, so "0-0" next to an upcoming game
  // never reads as tonight's score. gameRowHtml() below never passes one.
  //
  // divisionId (optional) is this team's real division -- not necessarily
  // ours, since this ticker spans every division. Passed through as
  // data-team-division so js/team-page.js re-resolves the name against the
  // right pool instead of silently assuming our own division.
  function teamHtml(team, recordSuffix, divisionId) {
    if (!team) return '<span class="tonightTeamName">TBD</span>';
    const logo = team.logoUrl ? `<img class="tonightTeamLogo" src="${team.logoUrl}" alt="" data-name="${escapeHtml(stripAgePrefix(team.name || ''))}" loading="lazy">` : '';
    const suffix = recordSuffix ? `<span class="tonightTeamRecord">${escapeHtml(recordSuffix)}</span>` : '';
    const inner = `${logo}<span class="tonightTeamName">${escapeHtml(stripAgePrefix(team.name))}</span>${suffix}`;
    return team.teamId
      ? `<div class="tonightTeam tonightTeamLink" data-team-nav="${escapeHtml(stripAgePrefix(team.name))}"${divisionId ? ` data-team-division="${escapeHtml(divisionId)}"` : ''} tabindex="0" role="button" title="See ${escapeHtml(team.name)}'s team page">${inner}</div>`
      : `<span class="tonightTeam">${inner}</span>`;
  }

  // "2:00 PM" -> minutes since midnight, for a correct chronological sort
  // across games pulled from every division (plain string sort gets 9:00
  // AM vs 10:00 AM wrong).
  function timeToMinutes(t) {
    const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return 9999;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ampm = m[3].toUpperCase();
    if (ampm === 'PM' && h !== 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  }

  function recordFor(divisionId, teamId) {
    if (!teamId) return null;
    const div = cache && cache.divisions && cache.divisions[divisionId];
    const row = div && (div.rows || []).find(r => r.teamId === teamId);
    if (!row || row.w == null) return null;
    return `${row.w}-${row.l}${row.t && row.t !== '0' ? '-' + row.t : ''}`;
  }

  // Scoped to this app's one configured team -- see header comment.
  function isOurTeam(name) {
    return !!window.LeagueTeams.isOursName(name, window.TeamConfig.current());
  }

  // A finished game gets the same "big bold score, dimmed loser" box-score
  // treatment as js/game-card.js's .gameResultCard -- reusing that look (a
  // -Loss modifier on the existing .tonightFinalScore styling) rather than
  // the plain same-weight numbers an unplayed card's record/time gets.
  // This card covers every league game, not just ours, so there's no W/L
  // pill the way GameCard's own "our team" card has one -- just which
  // score is bold. This app only ever has a final run total (ourScore/
  // oppScore, and this merged card's equivalent team.score) -- no hits or
  // errors are tracked anywhere, for our own games or anyone else's (the
  // macleague.org standings mirror this pulls other teams' scores from
  // has no such field either) -- so unlike a TV broadcast's full box
  // score, this is runs only.
  function mergedCardHtml(game) {
    if (typeof game === 'string') return `<div class="tonightMergedCard">${escapeHtml(game)}</div>`;
    const [a, b] = game.teams || [];
    const ourGame = (a && isOurTeam(a.name)) || (b && isOurTeam(b.name));
    const played = !!(a && b && a.score != null && b.score != null);
    const aWins = played && Number(a.score) > Number(b.score); // scraped as text: "10" sorts before "9"
    const bWins = played && Number(b.score) > Number(a.score);
    const teamLine = (team, lost) => {
      if (!team) return '<div class="tonightMergedTeam"><span class="tonightTeamName">TBD</span></div>';
      // Only a real score occupies the right-hand slot now -- an unplayed
      // game's record rides inline on the name instead (teamHtml's
      // recordSuffix), so the slot never shows an ambiguous number pair.
      const right = team.score != null
        ? `<span class="tonightFinalScore${lost ? ' tonightFinalScoreLoss' : ''}">${escapeHtml(team.score)}</span>`
        : '';
      const recordSuffix = team.score == null ? recordFor(game.divisionId, team.teamId) : null;
      return `
        <div class="tonightMergedTeam ${played ? 'tonightMergedTeamFinal' : ''}">
          ${teamHtml(team, recordSuffix, game.divisionId)}
          ${right}
        </div>`;
    };
    // data-game-nav/data-game-id/data-game-division let a tap anywhere on
    // the card that ISN'T a more specific control (a team name/logo, or
    // the Watch button) open the full Game Preview (js/game-preview.js) --
    // index.html's delegated handler re-resolves the live game object via
    // gameById() below rather than this card carrying its own data, same
    // "pass an id, resolve fresh" convention data-team-nav already uses.
    return `
      <div class="tonightMergedCard ${played ? 'tonightMergedCardFinal' : ''}" ${game.gameId ? `data-game-nav="1" data-game-id="${escapeHtml(game.gameId)}" data-game-division="${escapeHtml(game.divisionId || '')}" tabindex="0" role="button" title="Game preview"` : ''}>
        <div class="tonightMergedTop">
          ${played ? '<span class="tonightFinalTag">Final</span>' : (game.time ? `<span class="tonightMergedTime">${escapeHtml(game.time)}</span>` : '')}
        </div>
        ${teamLine(a, bWins)}
        ${teamLine(b, aWins)}
        <div class="tonightGameLocation"><strong class="tonightDivisionLabel">${escapeHtml(game.divisionName)}</strong>${game.location ? ' &middot; ' + escapeHtml(game.location) : ''}</div>
        ${ourGame && !played ? '<button class="btn btnGhost btnSmall tonightWatchBtn" data-watch="1">Watch live on GameChanger &rarr;</button>' : ''}
      </div>`;
  }

  window.TonightGames = {
    // The same divisionId -> name table availableDivisions() below uses --
    // exposed so a caller that needs THE OPPONENT's real division name
    // (not necessarily our own team's, e.g. js/team-page.js's pitch-count
    // eligibility section) can resolve it without keeping its own second
    // copy of this mapping that could drift out of sync with this one.
    DIVISION_NAMES,

    async ensureLoaded() {
      // Read again after ten minutes: a phone left open all week was still
      // showing the standings from the day it was opened.
      if (cache && Date.now() - cacheAt < 10 * 60000) return cache;
      const kept = cache;
      cacheAt = Date.now();
      try { cache = await window.dbGet(window.sharedPath('macLeagueStandings')); }
      catch (e) { if (!kept) { cacheAt = 0; throw e; } cache = kept; }
      // Show a real one-time scrape (data/standings-seed.json, same shape
      // scripts/scrape-standings.mjs writes) when nothing is mirrored yet.
      // It is display only: browsers can't write this mirror. Otherwise a brand
      // new visitor (no scheduled job has run against their database)
      // sees "no league schedule mirrored yet" instead of real standings.
      // Gets overwritten by the real scheduled job's output once that's
      // wired up (see README "Go live") -- this is a real snapshot, just a
      // point-in-time one, not fabricated data.
      if (!cache || !cache.divisions || !Object.keys(cache.divisions).length) {
        cache = await fetch('data/standings-seed.json?v=' + window.BUILD_V).then(r => r.json()).catch(() => null);
      }
      return cache;
    },

    // Division ids this mirror actually has data for, in Rookies/Minors/
    // Majors order where known -- falls back to whatever's present if the
    // mirror ever carries a division this app doesn't have a label for.
    availableDivisions() {
      const divisions = (cache && cache.divisions) || {};
      const ids = Object.keys(divisions);
      const known = ['33694', '33695', '33696'].filter(id => ids.includes(id));
      const unknown = ids.filter(id => !known.includes(id));
      return known.concat(unknown).map(id => ({ id, name: DIVISION_NAMES[id] || divisions[id].name || id }));
    },

    // Single-game row -- {gameId, time, teams:[{teamId,name,logoUrl,score}, ...], location}
    // (old string-only todayGames entries, from before this shape existed,
    // render as plain text instead of breaking).
    // divisionId (optional) -- js/standings.js's own "Today's games" section
    // is already scoped to one division when it calls this; threaded
    // through to teamHtml() the same way mergedCardHtml()'s game.divisionId
    // is, so a tap here also resolves against the right division instead of
    // silently assuming ours.
    gameRowHtml(game, divisionId) {
      if (typeof game === 'string') return `<div class="detailRow">${escapeHtml(game)}</div>`;
      const [a, b] = game.teams || [];
      const hasScore = a && b && (a.score != null || b.score != null);
      const middle = hasScore
        ? `<span class="tonightScore">${escapeHtml(a.score ?? '-')} &ndash; ${escapeHtml(b.score ?? '-')}</span>`
        : '<span class="tonightVs">vs</span>';
      return `
        <div class="tonightGameRow" ${game.gameId ? `data-game-nav="1" data-game-id="${escapeHtml(game.gameId)}" data-game-division="${escapeHtml(divisionId || '')}" tabindex="0" role="button" title="Game preview"` : ''}>
          ${game.time ? `<div class="tonightGameTime">${escapeHtml(game.time)}</div>` : ''}
          <div class="tonightGameTeams">${teamHtml(a, null, divisionId)}${middle}${teamHtml(b, null, divisionId)}</div>
          ${game.location ? `<div class="tonightGameLocation">${escapeHtml(game.location)}</div>` : ''}
        </div>`;
    },

    // Re-resolves a live game object from shared/macLeagueStandings by the
    // same {gameId, divisionId} pair mergedCardHtml()/gameRowHtml() stamp
    // onto their data-game-id/data-game-division attributes -- index.html's
    // delegated [data-game-nav] handler calls this rather than threading
    // the whole game object through the DOM. Sync: only ever called after
    // a tap, by which point ensureLoaded() has long since resolved (these
    // rows don't exist on screen until it has).
    gameById(gameId, divisionId) {
      if (!gameId) return null;
      return window.TonightGames.allTodayGames(divisionId ? [divisionId] : null)
        .find(g => typeof g !== 'string' && g.gameId === gameId) || null;
    },

    // Every game today across the given division ids (default: every known
    // division), merged and sorted by start time -- pulled out of render()
    // so js/homepage.js can reuse the exact same merge logic for its own
    // "around town" ticker instead of re-implementing it.
    allTodayGames(divisionIds) {
      const divisions = window.TonightGames.availableDivisions();
      const pool = divisionIds ? divisions.filter(d => divisionIds.includes(d.id)) : divisions;
      const all = [];
      pool.forEach(d => {
        const div = cache && cache.divisions && cache.divisions[d.id];
        // The mirror keeps its last list after the season stops updating it, so
        // only show it on the day it was read.
        const read = div && div.fetchedAt ? new Date(div.fetchedAt) : null;
        if (!read || read.toDateString() !== new Date().toDateString()) return;
        ((div && div.todayGames) || []).forEach(g => {
          all.push(typeof g === 'string' ? g : Object.assign({}, g, { divisionId: d.id, divisionName: d.name }));
        });
      });
      return all.sort((x, y) => {
        if (typeof x === 'string' || typeof y === 'string') return 0;
        return timeToMinutes(x.time) - timeToMinutes(y.time);
      });
    },

    mergedCardHtml,

    // The homepage widget: one labeled section per division, every
    // division's games always shown -- no filter to toggle, nothing to
    // remember per device (see header comment).
    // opts.onWatchLive() fires when a coach/parent taps "Watch live on
    // GameChanger" on a card where this app's own team is playing --
    // switches to this app's own GameChanger tab, see header comment for
    // why that's the only honest version of that CTA.
    // Second param is accepted but unused -- kept so an older call site
    // passing a division id doesn't need updating; every division renders
    // regardless.
    render(containerEl, _unusedDivisionId, opts) {
      opts = opts || {};
      // Same dimmed-icon-above-the-message empty state js/homepage.js's own
      // homeEmptyStateHtml() uses for its Home-tab siblings (📊 is that
      // file's own SECTION_STYLE.scoreboard icon) -- redeclared here rather
      // than exported, since this is the only mount point for this widget
      // (js/homepage.js's #homeLeagueSlot) and a cross-file reach for two
      // icon/color literals isn't worth it.
      const emptyState = text => `<div class="homeEmptyState"><span class="homeEmptyStateIcon">📊</span>${escapeHtml(text)}</div>`;
      const divisions = window.TonightGames.availableDivisions();
      if (!divisions.length) {
        containerEl.innerHTML = `
          <div class="detailCard" style="margin-bottom:16px;">
            <div class="sectionLabel">Tonight in the League</div>
            ${emptyState('No league schedule mirrored yet.')}
          </div>`;
        return;
      }
      const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      // Divisions with nothing tonight are left out entirely rather than
      // each rendering their own "No games today" block -- stacking one of
      // those per empty division (the usual case, since 1-2 divisions play
      // on a given night) used to take up more space than the real games.
      const playing = divisions.filter(d => window.TonightGames.allTodayGames([d.id]).length);
      const sections = playing.map((d, i) => {
        const games = window.TonightGames.allTodayGames([d.id]);
        return `
          <div class="sectionLabel" style="margin-top:${i === 0 ? '4' : '18'}px;">${escapeHtml(d.name)}</div>
          <div class="tonightMergedList">${games.map(mergedCardHtml).join('')}</div>`;
      }).join('') || emptyState('No games in the league tonight.');
      containerEl.innerHTML = `
        <div class="detailCard" style="margin-bottom:16px;">
          <div class="sectionLabel" style="margin:0;">Tonight in the League</div>
          <div class="helpText" style="margin:2px 0 0;">${escapeHtml(today)}</div>
          ${sections}
        </div>`;
      containerEl.querySelectorAll('[data-watch]').forEach(btn => {
        btn.addEventListener('click', () => { if (opts.onWatchLive) opts.onWatchLive(); });
      });
    },
  };
})();
