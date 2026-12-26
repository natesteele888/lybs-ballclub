/* ============================================================
   Pitch Smart eligibility -- computes who's eligible to pitch based
   on recent pitch counts, using MAC League's own daily-max/rest-day
   tables (data/pitch-smart-rules.json). Two data sources feed the
   same calculator:

   1. OUR team's pitch counts -- logged by the coach directly on
      each completed game (teams/{teamId}/schedule's games get an
      optional `pitchCounts: [{name, pitches}]` array alongside the
      score). Works today, no dependency on macleague.org at all.

   2. Opponent pitch counts -- meant to mirror from MAC League's own
      public Pitch Smart page (macleague.org/division/{id}/pitchsmart),
      into shared/pitchSmart, same scheduled-job pattern as
      standings. AS OF THIS WRITING that page has no data to verify
      its structure against (pitch-count reporting is a Spring-only
      requirement; it's empty in Summer/Fall) -- see
      scripts/scrape-pitchsmart.mjs's header for the honest state of
      that piece. The UI below degrades gracefully to an empty state
      when shared/pitchSmart has nothing for a team yet, rather than
      pretending data exists.

   Both sources feed the SAME computeStatus() below -- we compute
   eligibility ourselves from raw {date, pitches} appearances rather
   than trusting a pre-computed "eligible" flag from either source,
   so the logic only has to be right once.

   IMPORTANT: this is a planning aid, not an official ruling. The
   umpire's and league's own records are what actually count for a
   forfeit -- always double check anything borderline.
   ============================================================ */
(function () {
  let rulesCache = null; // {divisions: {...}}
  let notesCache = {};   // {division: plain words} for a division with no table
  function addDays(dateStr, days) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }
  // Every division's rules table starts its lowest tier at min:1 (see
  // data/pitch-smart-rules.json), so 0 pitches matches no tier and used to
  // fall through to the `||` fallback -- which was the LAST tier (the
  // highest rest requirement) instead of the first, flagging a pitcher who
  // threw nothing at all as needing the most rest of anyone.
  function tierFor(pitches, rules) {
    if (pitches <= 0) return rules.tiers[0];
    return rules.tiers.find(t => pitches >= t.min && pitches <= t.max) || rules.tiers[rules.tiers.length - 1];
  }

  // order: [name, ...], index 0 = ace. -> {name: rank (1-based)}. A pitcher
  // missing from `order` just gets no rank -- sorts after ranked pitchers
  // rather than erroring, since not every pitcher needs a set depth spot.
  function rankMapFromOrder(order) {
    const map = {};
    (order || []).forEach((name, i) => { map[name] = i + 1; });
    return map;
  }

  async function ensureLoaded() {
    if (rulesCache) return rulesCache;
    // A failed load isn't kept: it is tried again next time, and until then
    // computeStatus says it can't tell rather than calling everyone eligible.
    const data = await fetch('data/pitch-smart-rules.json?v=' + window.BUILD_V).then(r => r.json()).catch(() => null);
    if (!data || !data.divisions) return {};
    rulesCache = data.divisions;
    notesCache = data.notes || {};
    return rulesCache;
  }

  // Pitches per calendar day. Rest days go by the day's total, so 15 in each
  // game of a doubleheader is 30 pitches and a day off, not two free 15s.
  function totalsByDay(appearances, upTo) {
    const days = {};
    (appearances || []).forEach(a => {
      if (!a || !a.date || a.date > upTo) return;
      days[a.date] = (days[a.date] || 0) + (Number(a.pitches) || 0);
    });
    return days;
  }
  // Can someone who threw `days` pitch on `day`? Nobody pitches twice in one
  // day or three days running, whatever the count.
  function clearOn(days, day, rules) {
    if (days[day] !== undefined) return false;
    if (days[addDays(day, -1)] !== undefined && days[addDays(day, -2)] !== undefined) return false;
    return Object.keys(days).every(d => addDays(d, tierFor(days[d], rules).restDays + 1) <= day);
  }

  // appearances: [{date:'YYYY-MM-DD', pitches:N}] in any order. asOfDate:
  // 'YYYY-MM-DD', defaults to today; anything later is ignored. Returns
  // {eligible, eligibleOn (null if eligible now), dailyMax, lastDate,
  // lastPitches (that whole day's total), overMax}. With no table for the
  // division, {eligible: null, unknown: true, reason}: never call a kid
  // eligible because there was nothing to check against.
  function computeStatus(appearances, division, asOfDate) {
    asOfDate = asOfDate || todayIso();
    const days = totalsByDay(appearances, asOfDate);
    const lastDate = Object.keys(days).sort().pop() || null;
    const last = { lastDate, lastPitches: lastDate ? days[lastDate] : null };
    const rules = rulesCache && rulesCache[division];
    if (!rules) return Object.assign({ eligible: null, unknown: true, eligibleOn: null, dailyMax: null, reason: noTableText(division) }, last);
    // The first clear day, found by walking forward. Working it out from the
    // rest tier alone told a pitcher who threw two days running to come back
    // on the third day in a row.
    let on = asOfDate;
    for (let i = 0; i < 14 && !clearOn(days, on, rules); i++) on = addDays(on, 1);
    const eligible = on === asOfDate;
    return Object.assign({ eligible, eligibleOn: eligible ? null : on, dailyMax: rules.dailyMax, overMax: last.lastPitches > rules.dailyMax }, last);
  }
  function noTableText(division) {
    if (!rulesCache) return 'Couldn\u2019t load the pitch count rules, so this can\u2019t tell who may pitch. Check your signal and open it again.';
    if (division && notesCache[division]) return notesCache[division];
    return `MAC League has no pitch count table here for ${division || 'this division'}, so this can\u2019t tell who may pitch.`;
  }

  // One name for one kid. Counts are typed by hand, so "Jake T", "jake t."
  // and "Jake Thompson" have to land on the same pitcher or his rest days
  // split in two. The roster settles it when exactly one player fits;
  // otherwise the same words, or the only full name a "Jake T" can be.
  const plainName = n => String(n || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  function shortKey(n) { const p = plainName(n).split(' '); return p.length < 2 ? p[0] : p[0] + ' ' + p[p.length - 1][0]; }
  function nameResolver(names, roster) {
    const players = (roster || []).filter(p => p && p.name);
    const full = {}; // short key -> the different names logged with a whole last name
    names.forEach(n => { const w = plainName(n).split(' '); if (w.length > 1 && w[w.length - 1].length > 1) (full[shortKey(n)] = full[shortKey(n)] || new Set()).add(plainName(n)); });
    const shown = {};
    return name => {
      const exact = players.filter(p => plainName(p.name) === plainName(name));
      if (exact.length) return exact[0].name;
      const near = players.filter(p => shortKey(p.name) === shortKey(name));
      if (near.length === 1) return near[0].name;
      const f = full[shortKey(name)], k = !near.length && f && f.size > 1 ? plainName(name) : near.length ? plainName(name) : shortKey(name);
      return shown[k] || (shown[k] = String(name).trim());
    };
  }

  // Flattens a team's games (each optionally carrying pitchCounts:
  // [{name, pitches, on?}]) into {pitcherName: [{date, pitches}]}. `on` is
  // the day they were thrown, kept when a game was stopped by rain so moving
  // the game to its makeup date doesn't move the pitches too.
  function appearancesByPitcher(games, roster) {
    const flat = [];
    (games || []).forEach(g => {
      if (!g || !Array.isArray(g.pitchCounts)) return;
      g.pitchCounts.forEach(pc => {
        if (!pc || !pc.name || pc.pitches == null || !(pc.on || g.date)) return;
        flat.push({ name: pc.name, date: pc.on || g.date, pitches: Number(pc.pitches) || 0 });
      });
    });
    const who = nameResolver(flat.map(f => f.name), roster), byPitcher = {};
    flat.forEach(f => { const n = who(f.name); (byPitcher[n] = byPitcher[n] || []).push({ date: f.date, pitches: f.pitches }); });
    return byPitcher;
  }

  // Games close enough to matter for rest (4 days back) with nothing logged:
  // the list below can't know about those pitches, so it has to say so.
  function gamesMissingCounts(games, asOfDate) {
    const from = addDays(asOfDate, -4);
    return (games || []).filter(g => g && g.date && g.date >= from && g.date <= asOfDate && !(g.pitchCounts && g.pitchCounts.length)
      && ((g.ourScore != null && g.oppScore != null) || (g.date < asOfDate && !g.status)));
  }
  function missingHtml(games, asOfDate) {
    const miss = gamesMissingCounts(games, asOfDate);
    if (!miss.length) return '';
    const list = miss.map(g => `${fmtDay(g.date)} ${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`).join('; ');
    return `<div class="helpText pcMissing" style="color:var(--gold);margin-bottom:10px;">&#9888; No pitch counts logged for ${escapeHtml(list)}. Log them before you go by this list.</div>`;
  }

  // A phone with no signal shows the counts it has. A kid who pitched since,
  // logged on another phone, would read as free to pitch, so say how old
  // they are.
  function oldCountsHtml(teamId) {
    const since = teamId && window.Schedule && window.Schedule.oldSince ? window.Schedule.oldSince(teamId) : 0;
    if (!since) return '';
    const when = since > 1 ? new Date(since).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'earlier';
    return `<div class="helpText pcMissing" style="color:var(--status-red);margin-bottom:10px;">&#9888; No signal. These counts are from ${escapeHtml(when)}. Pitches logged on another phone since then aren\u2019t here, so ask your other coaches before anyone pitches.</div>`;
  }

  // rank/team are both optional -- omitted entirely in the simpler
  // single-team previews (a game's detail page, Home's "Who Can Pitch
  // Today", an opponent's Team Page) that existed before depth order did.
  function statusHtml(name, status, rank, team) {
    const cls = status.unknown ? 'badgeTbd' : status.eligible ? 'badgeW' : 'badgeL';
    const label = status.unknown ? 'Can\u2019t tell' : status.eligible ? 'Eligible' : `Out until ${fmtDay(status.eligibleOn)}`;
    const sub = [team, status.lastDate ? `Last pitched ${fmtDay(status.lastDate)} (${status.lastPitches} pitch${status.lastPitches === 1 ? '' : 'es'}${status.overMax ? `, over the ${status.dailyMax} max` : ''})` : 'No appearances logged']
      .filter(Boolean).map(escapeHtml).join(' &middot; ');
    return `
      <div class="listRow" style="cursor:default;">
        <div class="listRowMain">
          <div class="listRowTitle">${rank ? `<span class="pcPitcherRank">#${rank}</span> ` : ''}${escapeHtml(name)}</div>
          <div class="listRowSub">${sub}</div>
        </div>
        <span class="badge ${cls}">${escapeHtml(label)}</span>
      </div>`;
  }

  // Unavailable pitchers first and called out by count -- that's the actual
  // question a coach has open this page to answer ("who CAN'T I use"), not
  // a flat alphabetical roster dump that happens to include a badge. Eligible
  // names still follow underneath, just not competing for top billing.
  // Within each group, a known depth rank sorts first (losing the #1 is a
  // bigger deal than losing the #4, so that's the row that should catch
  // your eye first) -- rankMap/teamLabel are both optional.
  // games (ours only): adds the "no counts logged for" warning on top.
  function eligibilityListHtml(byPitcher, division, asOfDate, rankMap, teamLabel, games) {
    const names = Object.keys(byPitcher), warn = missingHtml(games, asOfDate);
    if (!(rulesCache && rulesCache[division])) {
      return `<div class="helpText pcNoTable">${escapeHtml(noTableText(division))}</div>${names.length
        ? `<div class="listBody" style="margin-top:10px;">${names.sort((a, b) => a.localeCompare(b)).map(n => statusHtml(n, computeStatus(byPitcher[n], division, asOfDate), rankMap && rankMap[n], teamLabel)).join('')}</div>` : ''}`;
    }
    if (!names.length) return warn || '<div class="emptyState">No pitch counts logged yet. Log them on each game\'s page after it\'s played.</div>';
    const statuses = names.map(name => ({ name, status: computeStatus(byPitcher[name], division, asOfDate), rank: rankMap && rankMap[name] }));
    const byRankThen = (fallback) => (a, b) => (a.rank || 999) - (b.rank || 999) || fallback(a, b);
    const unavailable = statuses.filter(s => !s.status.eligible)
      .sort(byRankThen((a, b) => (a.status.eligibleOn || '').localeCompare(b.status.eligibleOn || '')));
    const eligible = statuses.filter(s => s.status.eligible)
      .sort(byRankThen((a, b) => a.name.localeCompare(b.name)));
    return `
      ${warn}
      ${unavailable.length
        ? `<div class="sectionLabel" style="color:var(--status-red);">Unavailable (${unavailable.length})</div>
           <div class="listBody">${unavailable.map(s => statusHtml(s.name, s.status, s.rank, teamLabel)).join('')}</div>`
        : warn ? '' : '<div class="emptyState" style="color:var(--status-green);">Everyone who has pitched is eligible.</div>'}
      ${eligible.length
        ? `<div class="sectionLabel" style="margin-top:14px;">Eligible (${eligible.length})</div>
           <div class="listBody">${eligible.map(s => statusHtml(s.name, s.status, s.rank, teamLabel)).join('')}</div>`
        : ''}`;
  }

  // The actual daily-max + rest-day table, on full display -- the weekly
  // calendar below shows what it means for a given pitcher, but a coach
  // needs the raw numbers in front of them too, not just a computed
  // eligible/resting badge. A division picker lets a coach check another
  // division's table for reference (a player moving up, a cross-division
  // question) without it defaulting to anything but this team's own.
  function rulesCardHtml(division, divisions) {
    const rules = rulesCache && rulesCache[division];
    // Small cards in a wrapping row, not one full-width row per tier -- five
    // tiers were costing five row-heights of vertical space for what's
    // really just five short number pairs, pushing the actually-important
    // content (who's unavailable) below the fold.
    const tierRow = (t) => {
      const range = t.max >= 999 ? `${t.min}+` : `${t.min}-${t.max}`;
      const rest = t.restDays === 0 ? 'No rest' : `${t.restDays}d rest`;
      return `
        <div class="pcTierCard">
          <div class="pcTierRange">${escapeHtml(range)}</div>
          <div class="pcTierRest">${escapeHtml(rest)}</div>
        </div>`;
    };
    const picker = divisions.length > 1
      ? `<select id="pcRulesDivision" class="pcRulesSelect" aria-label="Division">${rules ? '' : `<option value="${escapeHtml(division || '')}" selected>${escapeHtml(division || 'This division')}</option>`}${divisions.map(d => `<option value="${escapeHtml(d)}" ${d === division ? 'selected' : ''}>${escapeHtml(d)}</option>`).join('')}</select>`
      : `<div class="pcRulesSelect" style="cursor:default;">${escapeHtml(division)}</div>`;
    if (!rules) {
      return `
        <div class="detailCard pcRulesCard">
          <div class="sectionLabel" style="margin:0 0 4px;">Pitch Count Rules</div>
          ${picker}
          <div class="helpText" style="margin-top:10px;">${escapeHtml(noTableText(division))}</div>
        </div>`;
    }
    return `
      <div class="detailCard pcRulesCard">
        <div class="pcRulesHeader">
          <div>
            <div class="sectionLabel" style="margin:0 0 4px;">Pitch Count Rules</div>
            ${picker}
          </div>
          <div class="pcStatTile pcRulesMaxTile">
            <div class="pcStatValue">${escapeHtml(String(rules.dailyMax))}</div>
            <div class="pcStatLabel">Daily Max</div>
          </div>
        </div>
        <div class="pcRulesList">${rules.tiers.map(tierRow).join('')}</div>
      </div>`;
  }

  // Collapsed by default behind a toggle (own section, below the main
  // eligible/unavailable list) -- most visits are "who's out", not "let me
  // re-rank the staff". canEdit gates the editing controls only; the
  // ranked list itself stays visible to anyone once it exists, same as
  // Awards' winners are visible to non-coaches.
  function depthOrderEditorHtml(order, canEdit, expanded, addingCustom, addOptions, canSuggest) {
    if (!expanded) {
      if (!canEdit && !order.length) return '';
      return `<button class="btn btnGhost btnTiny" id="pdToggle" style="margin-top:12px;">${order.length ? `Depth order (${order.length}) &rsaquo;` : 'Set depth order &rsaquo;'}</button>`;
    }
    const rows = order.map((name, i) => `
      <div class="listRow" style="cursor:default;">
        <div class="depthRank">${i + 1}</div>
        <div class="listRowMain"><div class="listRowTitle">${escapeHtml(name)}</div></div>
        ${canEdit ? `
          <div class="depthRowActions">
            <button class="btn btnTiny" data-pdup="${i}" ${i === 0 ? 'disabled' : ''}>&uarr;</button>
            <button class="btn btnTiny" data-pddown="${i}" ${i === order.length - 1 ? 'disabled' : ''}>&darr;</button>
            <button class="btn btnTiny" data-pdremove="${i}">&times;</button>
          </div>` : ''}
      </div>`).join('') || '<div class="emptyState">No depth order set yet.</div>';
    return `
      <div class="sectionHeader" style="margin-top:14px;margin-bottom:0;">
        <div class="sectionLabel" style="margin:0;">Pitching Depth Order</div>
        <button class="btn btnGhost btnTiny" id="pdToggle">Collapse</button>
      </div>
      <div class="helpText" style="margin:4px 0 8px;">Rank matters when someone's unavailable -- losing the #1 means more than losing the #4.</div>
      <div class="listBody">${rows}</div>
      ${canEdit ? `
        ${canSuggest ? '<button class="btn btnGhost btnTiny" id="pdSuggest" style="margin-top:10px;">Suggest from imported stats</button>' : ''}
        ${addOptions && addOptions.length ? `
          <div class="drillChipRow" style="margin-top:10px;">
            ${addOptions.map(n => `<button class="drillChip" data-pdadd="${escapeHtml(n)}">+ ${escapeHtml(n)}</button>`).join('')}
          </div>` : ''}
        ${addingCustom
          ? `<div class="drillAddRow" style="margin-top:8px;">
               <input class="drillFreeInput" id="pdCustomInput" placeholder="Pitcher name" maxlength="40" autofocus>
               <button class="btn btnSmall" id="pdCustomSave">Add</button>
             </div>`
          : '<button class="btn btnGhost btnTiny" id="pdAddCustom" style="margin-top:8px;">+ Add by name&hellip;</button>'}
      ` : ''}`;
  }

  // The "default to ineligible, across every team we have data for" view --
  // merges our own logged pitch counts with every division team mirrored
  // into shared/pitchSmart, sorted by depth rank first (a #1 going down
  // matters more than a #4, regardless of whose #1 it is) and by return
  // date second. Only ever lists UNAVAILABLE pitchers -- a combined
  // "everyone who's fine" list across a whole division would be a long,
  // mostly-irrelevant wall of names; the single-team picker below still
  // covers that when a coach wants one team's full breakdown.
  async function allTeamsUnavailableHtml(opts, ourRankMap) {
    const sharedData = (await window.dbGet(window.sharedPath('pitchSmart')).catch(() => null)) || {};
    const groups = [{ label: opts.ourLabel || 'Our Team', byPitcher: appearancesByPitcher(opts.games, opts.roster), rankMap: ourRankMap }];
    if (!(rulesCache && rulesCache[opts.division])) return eligibilityListHtml(groups[0].byPitcher, opts.division, opts.asOfDate, ourRankMap, groups[0].label);
    const warn = missingHtml(opts.games, opts.asOfDate);
    (opts.teamOptions || []).forEach(t => {
      const team = sharedData[t];
      if (team && team.pitchers && team.pitchers.length) {
        const byPitcher = {};
        team.pitchers.forEach(p => { byPitcher[p.name] = p.appearances || []; });
        groups.push({ label: t, byPitcher, rankMap: rankMapFromOrder(team.depthOrder) });
      }
    });
    const all = [];
    groups.forEach(g => {
      Object.keys(g.byPitcher).forEach(name => {
        const status = computeStatus(g.byPitcher[name], opts.division, opts.asOfDate);
        if (!status.eligible) all.push({ name, team: g.label, status, rank: g.rankMap[name] });
      });
    });
    if (!all.length) {
      return warn || '<div class="emptyState" style="color:var(--status-green);">No one\'s unavailable across the teams we have data for.</div>';
    }
    all.sort((a, b) => (a.rank || 999) - (b.rank || 999) || (a.status.eligibleOn || '').localeCompare(b.status.eligibleOn || ''));
    return `
      ${warn}
      <div class="sectionLabel" style="color:var(--status-red);">Unavailable Across the League (${all.length})</div>
      <div class="listBody">${all.map(s => statusHtml(s.name, s.status, s.rank, s.team)).join('')}</div>
      <button class="btn btnGhost btnTiny" id="pcUnavailInfoBtn" style="margin-top:10px;">&#9432; About this list</button>`;
  }

  window.PitchSmart = {
    ensureLoaded,
    computeStatus,
    appearancesByPitcher,
    gamesMissingCounts,
    dailyMax(division) { const r = rulesCache && rulesCache[division]; return r ? r.dailyMax : null; },

    // Renders the full daily-max/rest-day table for a division -- call once
    // ensureLoaded() has resolved. Owns its own division picker (defaults to
    // this team's own division, switchable to any other one in
    // data/pitch-smart-rules.json purely for reference -- not remembered
    // across visits, so it's never silently showing the wrong division).
    renderRulesCard(containerEl, defaultDivision) {
      const divisions = Object.keys(rulesCache || {});
      if (!divisions.length) { containerEl.innerHTML = ''; return; }
      // A team's macLeagueDivisionName is "Juniors & Seniors" (one combined
      // roster bracket, matching how rules.js/team-registry.js name it) but
      // Juniors and Seniors pitch at different daily maxes (95 vs 105), so
      // this table is keyed by the two separately -- "Juniors & Seniors"
      // itself is never a key here. Falling through to divisions[0] for
      // that team would silently show whatever's first in the JSON
      // (currently "Majors") instead of either of its own tables.
      let selected = divisions.includes(defaultDivision) ? defaultDivision
        : /juniors/i.test(defaultDivision || '') && divisions.includes('Juniors') ? 'Juniors'
        // Rookies, T-ball and softball have no table: say so, instead of
        // opening on Majors' numbers as if they were this team's.
        : defaultDivision || '';
      function draw() {
        containerEl.innerHTML = rulesCardHtml(selected, divisions);
        const sel = containerEl.querySelector('#pcRulesDivision');
        if (sel) sel.addEventListener('change', () => { selected = sel.value; draw(); });
      }
      draw();
    },

    // Renders our own roster's current eligibility, computed from this
    // team's own logged pitchCounts across teams/{teamId}/schedule.
    // teamId is optional -- without it this just skips showing rank (keeps
    // this callable the old way, though every caller now has a teamId
    // handy and passes one).
    async renderOurEligibility(containerEl, games, division, asOfDate, teamId) {
      const [order, roster] = teamId ? await Promise.all([
        window.dbGet(window.teamPath(teamId, 'pitcherDepth')).catch(() => null),
        window.Roster ? window.Roster.ensureLoaded(teamId).catch(() => []) : [],
      ]) : [null, []];
      containerEl.innerHTML = oldCountsHtml(teamId) + eligibilityListHtml(appearancesByPitcher(games, roster), division, asOfDate, rankMapFromOrder(order), null, games);
    },

    // Renders an opponent's eligibility from shared/pitchSmart, with an
    // honest empty state when nothing's been mirrored for them yet. Rank
    // comes from that same record's depthOrder, whenever a coach (any
    // coach -- same crowdsourced trust as the pitch-count mirror itself)
    // has set one.
    async renderOpponentEligibility(containerEl, opponentName, division, asOfDate) {
      const data = await window.dbGet(window.sharedPath('pitchSmart'));
      const team = data && data[opponentName];
      if (!team || !team.pitchers || !team.pitchers.length) {
        containerEl.innerHTML = `<div class="emptyState">No pitch count data mirrored for ${escapeHtml(opponentName)} yet.</div>`;
        return;
      }
      const byPitcher = {};
      team.pitchers.forEach(p => { byPitcher[p.name] = p.appearances || []; });
      containerEl.innerHTML = `
        <div class="helpText">Mirrored from macleague.org's Pitch Smart page.</div>
        ${eligibilityListHtml(byPitcher, division, asOfDate, rankMapFromOrder(team.depthOrder))}`;
    },

    // The Pitching tab's main section: unavailable pitchers across every
    // team we have data for by default ("ALL"), or one team's full
    // eligible+unavailable breakdown when the picker is switched -- our own
    // roster, or any team in our division (same daily-max/rest-day table
    // applies to all of them). Owns the team picker itself, same
    // self-contained pattern as renderRulesCard's division picker above.
    // teamOptions is this team's own division roster from
    // LeagueTeams.teamsInDivision() -- the caller resolves that (and awaits
    // LeagueTeams.ensureLoaded() first) since this module has no reason to
    // know about league-teams.js otherwise. opts.teamId/opts.roster feed
    // the depth-order editor (our own pitcherDepth, and roster names to
    // quick-add from) -- everything else about depth order, including
    // opponent teams', is self-contained in here same as the rest.
    renderEligibilityPanel(containerEl, opts) {
      opts = opts || {};
      let selected = 'ALL';
      let ourDepth = null; // lazy-loaded teams/{teamId}/pitcherDepth
      let editingDepth = false;
      let addingCustomDepth = false;

      async function loadOurDepth() {
        if (ourDepth) return ourDepth;
        // No signal: the list still shows, just not in depth order.
        const data = await window.dbGet(window.teamPath(opts.teamId, 'pitcherDepth')).catch(() => undefined);
        if (data === undefined) return [];
        ourDepth = Array.isArray(data) ? data : [];
        return ourDepth;
      }

      function wireDepthEditor(slotEl, cfg) {
        // cfg.addOptions is the full candidate pool (every roster/known
        // name), fixed for this draw() -- filtered fresh against cfg.order
        // on every redraw so a name just added (or removed) stops (or
        // starts) showing as a quick-add chip immediately. A rank change
        // re-runs the outer draw() (not just this editor's own redraw())
        // so the eligible/unavailable list above picks up the new ranks
        // too, instead of showing them only after the team picker is
        // touched again -- editingDepth/addingCustomDepth are both outer-
        // scoped and survive a full draw(), so the editor stays open.
        function redraw() {
          const available = (cfg.addOptions || []).filter(n => !cfg.order.includes(n));
          slotEl.innerHTML = depthOrderEditorHtml(cfg.order, cfg.canEdit, editingDepth, addingCustomDepth, available, !!cfg.suggestFrom);
          const toggle = slotEl.querySelector('#pdToggle');
          if (toggle) toggle.addEventListener('click', () => { editingDepth = !editingDepth; addingCustomDepth = false; redraw(); });
          if (!editingDepth || !cfg.canEdit) return;
          slotEl.querySelectorAll('[data-pdup]').forEach(btn => btn.addEventListener('click', async () => {
            const i = Number(btn.dataset.pdup);
            [cfg.order[i - 1], cfg.order[i]] = [cfg.order[i], cfg.order[i - 1]];
            await cfg.onSave(cfg.order); draw();
          }));
          slotEl.querySelectorAll('[data-pddown]').forEach(btn => btn.addEventListener('click', async () => {
            const i = Number(btn.dataset.pddown);
            [cfg.order[i + 1], cfg.order[i]] = [cfg.order[i], cfg.order[i + 1]];
            await cfg.onSave(cfg.order); draw();
          }));
          slotEl.querySelectorAll('[data-pdremove]').forEach(btn => btn.addEventListener('click', async () => {
            cfg.order.splice(Number(btn.dataset.pdremove), 1);
            await cfg.onSave(cfg.order); draw();
          }));
          slotEl.querySelectorAll('[data-pdadd]').forEach(btn => btn.addEventListener('click', async () => {
            cfg.order.push(btn.dataset.pdadd);
            await cfg.onSave(cfg.order); draw();
          }));
          const customBtn = slotEl.querySelector('#pdAddCustom');
          if (customBtn) customBtn.addEventListener('click', () => { addingCustomDepth = true; redraw(); });
          const customSave = slotEl.querySelector('#pdCustomSave');
          if (customSave) customSave.addEventListener('click', async () => {
            const input = slotEl.querySelector('#pdCustomInput');
            const name = (input.value || '').trim();
            addingCustomDepth = false;
            if (name && !cfg.order.includes(name)) { cfg.order.push(name); await cfg.onSave(cfg.order); draw(); }
            else redraw();
          });
          const suggestBtn = slotEl.querySelector('#pdSuggest');
          if (suggestBtn) suggestBtn.addEventListener('click', async () => {
            const suggested = window.StatsImport.suggestedPitchingOrder(cfg.suggestFrom).map(r => r.name);
            cfg.order.length = 0;
            cfg.order.push(...suggested);
            await cfg.onSave(cfg.order); draw();
          });
        }
        redraw();
      }

      async function draw() {
        const options = [
          '<option value="ALL">All Teams</option>',
          `<option value="OUR_TEAM">${escapeHtml(opts.ourLabel || 'Our Team')}</option>`,
          ...(opts.teamOptions || []).map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`),
        ].join('');
        containerEl.innerHTML = `
          <div class="detailCard pcRulesCard">
            <div class="sectionLabel" style="margin:0 0 4px;">Pitcher Availability</div>
            <select id="pcEligTeam" class="pcRulesSelect">${options}</select>
            <div id="pcEligBody" style="margin-top:12px;"><div class="emptyState">Loading&hellip;</div></div>
            <div id="pcDepthSlot"></div>
          </div>`;
        const sel = containerEl.querySelector('#pcEligTeam');
        sel.value = selected;
        sel.addEventListener('change', () => { selected = sel.value; editingDepth = false; addingCustomDepth = false; draw(); });
        const body = containerEl.querySelector('#pcEligBody');
        const depthSlot = containerEl.querySelector('#pcDepthSlot');

        if (selected === 'ALL') {
          await loadOurDepth();
          body.innerHTML = oldCountsHtml(opts.teamId) + await allTeamsUnavailableHtml(opts, rankMapFromOrder(ourDepth || []));
          depthSlot.innerHTML = '';
          const unavailInfoBtn = body.querySelector('#pcUnavailInfoBtn');
          if (unavailInfoBtn) {
            unavailInfoBtn.addEventListener('click', () => {
              window.openInfoModal('About This List', '<div class="helpText">Only covers teams with logged pitch counts -- ours directly, others from whatever\'s been mirrored or shared. Switch the picker above for one team\'s full eligible list too.</div>');
            });
          }
          return;
        }
        if (selected === 'OUR_TEAM') {
          await loadOurDepth();
          body.innerHTML = oldCountsHtml(opts.teamId) + eligibilityListHtml(appearancesByPitcher(opts.games, opts.roster), opts.division, opts.asOfDate, rankMapFromOrder(ourDepth || []), null, opts.games);
          const importedStats = opts.teamId ? await window.dbGet(window.teamPath(opts.teamId, 'importedStats')).catch(() => null) : null;
          const pitchingRows = importedStats && Array.isArray(importedStats.pitchingRows) ? importedStats.pitchingRows : [];
          wireDepthEditor(depthSlot, {
            order: ourDepth || [], canEdit: !!opts.canEdit && !!ourDepth,
            addOptions: (opts.roster || []).map(p => p.name),
            suggestFrom: pitchingRows.length ? pitchingRows : null,
            onSave: async (order) => { await window.dbPut(window.teamPath(opts.teamId, 'pitcherDepth'), order); },
          });
          return;
        }
        // A specific opponent team -- shared/pitchSmart, same as before,
        // now carrying an optional depthOrder any coach can set/edit
        // alongside the pitch-count mirror (same crowdsourced trust model).
        const data = (await window.dbGet(window.sharedPath('pitchSmart'))) || {};
        const team = data[selected] || {};
        const order = Array.isArray(team.depthOrder) ? team.depthOrder : [];
        if (!team.pitchers || !team.pitchers.length) {
          body.innerHTML = `<div class="emptyState">No pitch count data mirrored for ${escapeHtml(selected)} yet.</div>`;
        } else {
          const byPitcher = {};
          team.pitchers.forEach(p => { byPitcher[p.name] = p.appearances || []; });
          body.innerHTML = eligibilityListHtml(byPitcher, opts.division, opts.asOfDate, rankMapFromOrder(order));
        }
        wireDepthEditor(depthSlot, {
          order, canEdit: !!opts.canEdit,
          addOptions: (team.pitchers || []).map(p => p.name),
          suggestFrom: null,
          onSave: async (newOrder) => {
            // Write only this team's depthOrder (the pitch counts themselves
            // come from the scheduled scrape and browsers can't write them).
            // depthOrderBy names our team so the rules can check we coach it.
            await window.dbUpdate({
              [window.sharedPath('pitchSmart') + '/' + selected + '/depthOrder']: newOrder,
              [window.sharedPath('pitchSmart') + '/' + selected + '/depthOrderBy']: opts.teamId,
            });
          },
        });
      }
      draw();
    },

    // Monday-start week containing dateStr.
    startOfWeek(dateStr) {
      const d = new Date(dateStr + 'T00:00:00');
      const day = d.getDay(); // 0 = Sunday
      d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
      return d.toISOString().slice(0, 10);
    },
    addDays,

    // The calendar view MAC League's own rest-day example already describes
    // day by day ("pitches 36 on Monday -> can't pitch Tuesday or Wednesday
    // -> eligible again Thursday") -- one row per pitcher who has any logged
    // appearances, one column per day of the given week, our own scheduled
    // games marked on their column so eligibility reads directly against
    // the actual upcoming slate instead of a single yes/no badge.
    renderWeeklyCalendar(containerEl, games, division, weekStart, roster) {
      const start = weekStart || window.PitchSmart.startOfWeek(todayIso());
      const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      const dayLabels = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
      const gamesByDate = {};
      (games || []).forEach(g => { if (g.date && g.status !== 'cancelled') (gamesByDate[g.date] = gamesByDate[g.date] || []).push(g); });
      const byPitcher = appearancesByPitcher(games, roster);
      const names = Object.keys(byPitcher);

      const headerCells = days.map((d, i) => {
        const dayGames = gamesByDate[d] || [];
        const mmdd = d.slice(5).replace('-', '/');
        return `<th class="${dayGames.length ? 'pcGameCol' : ''}">${dayLabels[i]}<br>${mmdd}${dayGames.map(game => `<div class="pcGameTag">${game.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(game.opponent || '')}</div>`).join('')}</th>`;
      }).join('');

      const bodyRows = names.length ? names.map(name => {
        const apps = byPitcher[name];
        const cells = days.map(d => {
          const thrown = totalsByDay(apps, d)[d];
          if (thrown !== undefined) return `<td class="pcCellPitched" title="${escapeHtml(name)} pitched ${thrown} on ${fmtDay(d)}">${thrown}</td>`;
          const status = computeStatus(apps, division, d);
          if (status.unknown) return '<td>&ndash;</td>';
          return status.eligible
            ? '<td class="pcCellEligible">&#10003;</td>'
            : `<td class="pcCellRest" title="Out until ${fmtDay(status.eligibleOn)}">R</td>`;
        }).join('');
        return `<tr><td class="pcPitcherName">${escapeHtml(name)}</td>${cells}</tr>`;
      }).join('') : `<tr><td colspan="8"><div class="emptyState">No pitch counts logged yet. Log them on each game's page after it's played.</div></td></tr>`;

      containerEl.innerHTML = `
        <div class="pitchCalendarWrap">
          <table class="pitchCalendar">
            <thead><tr><th>Pitcher</th>${headerCells}</tr></thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </div>
        <div class="helpText" style="margin-top:10px;">
          <span class="pcLegendDot pcCellEligible">&#10003;</span> eligible &nbsp;
          <span class="pcLegendDot pcCellRest">R</span> resting &nbsp;
          <span class="pcLegendDot pcCellPitched">#</span> pitched that day, pitch count shown
        </div>`;
    },
  };
})();
