/* ============================================================
   Fans -- grandparents, aunts, siblings and friends who want to follow
   a team without being on it (Nathan, Dec 3: "they should really just be
   seeing like upcoming game schedules... standings... you have to sign
   up through a player").

   How someone becomes a fan: a family already on the team makes an
   invite for their player (Up Next > Invite family and fans), says who
   it's for and whether it shows the team feed. That makes an 8-letter
   fan code. The fan signs in with Google and types it in the same box
   families use for the 6-letter team code (js/family-join.js). No coach
   yes needed: the family's invite is the permission. The coach sees
   every fan in Team Access and can take one off; so can the family.

   What a fan sees: the team's games (not practices), scores with the
   GameChanger line score and recap link, the standings, and the team
   feed only if the family allowed it. What a fan never sees: who's
   going, rides and seats, the roster, practices, anyone's contact info.

   Why fans can't read the family-only parts: a fan is NOT in
   access/{teamId} (that grant opens all of teams/{teamId}, roster and
   RSVPs included, and a read granted higher up can't be taken back
   lower down). A fan is in fans/{teamId}/{uid} instead, and reads only
   what's already public (publicSchedule/{teamId}: games with scores,
   no names) plus shared/macLeagueStandings (any signed-in account) and,
   when the family allowed it, teamFeed/{teamId}/posts and photos
   (database.rules.json, tests/fans.emulator.mjs).

     fanInvites/{CODE}        {team, pid, forName, by, byName, feed, at, used?:{uid, name, at}}
     fanInvitesBy/{uid}/{CODE} {team, pid, forName, at}  -- the family's own list
     fans/{teamId}/{uid}      {code, pid, forName, by, feed, name, at}

   pid is the player's first name as the family typed it, so the fan
   page can say whose fan they are. It's only readable by the fan, the
   family that made the invite, the coach and the board.
   ============================================================ */
(function () {
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  function makeFanCode(rand) {
    rand = rand || Math.random;
    let c = '';
    for (let i = 0; i < 8; i++) c += ALPHABET[Math.floor(rand() * ALPHABET.length)];
    return c;
  }
  function isFanCode(c) { return new RegExp(`^[${ALPHABET}]{8}$`).test(String(c || '')); }
  const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
  function inviteRecord(o) {
    return {
      team: o.team, pid: clip(o.pid, 40), forName: clip(o.forName, 40) || 'A fan',
      by: o.by, byName: clip(o.byName, 60) || 'A family', feed: !!o.feed, at: o.now,
    };
  }
  // A fan joining: their own fan record and the invite marked used, in one
  // update (the rule checks the two match).
  function joinUpdates(code, inv, user, now) {
    const name = clip(user && user.name, 60) || 'A fan';
    return {
      [`fans/${inv.team}/${user.uid}`]: { code, pid: inv.pid, forName: inv.forName, by: inv.by, feed: !!inv.feed, name, at: now },
      [`fanInvites/${code}/used`]: { uid: user.uid, name, at: now },
    };
  }
  // A GameChanger link a coach pasted: https on gc.com only.
  function validRecapUrl(u) { return /^https:\/\/([a-z0-9-]+\.)*gc\.com(\/[^\s"'<>]*)?$/i.test(String(u || '').trim()); }
  const played = g => g && g.ourScore != null && g.oppScore != null && g.ourScore !== '' && g.oppScore !== '';
  function upcoming(games, today) {
    return (games || []).filter(g => g && g.date && g.date >= today && !played(g)).sort((a, b) => (a.date + (a.gameTime || '')).localeCompare(b.date + (b.gameTime || '')));
  }
  function results(games) {
    return (games || []).filter(played).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  // Line score {us: {scores:[runs per inning], totals:[R,H,E]}, them: {...}}
  // from the GameChanger mirror (scripts/scrape-gamechanger-schedule.mjs).
  // The two sides can have different inning counts (the home team leading
  // doesn't bat in the last).
  function lineScoreHtml(line, opp) {
    if (!line || !line.us || !line.them) return '';
    const n = Math.max((line.us.scores || []).length, (line.them.scores || []).length);
    if (!n) return '';
    const cells = (side) => Array.from({ length: n }, (_, i) => `<td>${side.scores && side.scores[i] != null ? esc(side.scores[i]) : 'x'}</td>`).join('')
      + [0, 1, 2].map(i => `<td class="fanLineTot">${side.totals && side.totals[i] != null ? esc(side.totals[i]) : ''}</td>`).join('');
    return `<div class="fanLineWrap"><table class="fanLine" aria-label="Line score">
      <thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>R</th><th>H</th><th>E</th></tr></thead>
      <tbody><tr><th>Us</th>${cells(line.us)}</tr><tr><th>${esc(clip(opp, 14) || 'Them')}</th>${cells(line.them)}</tr></tbody></table></div>`;
  }

  /* ---------- the fan page ---------- */
  function teamCfg(teamId) { return (window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams && window.TEAM_REGISTRY.teams[teamId]) || {}; }
  function fmtDay(iso) { const d = new Date(iso + 'T00:00:00'); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function gameCard(g, big) {
    const dt = new Date(g.date + 'T00:00:00');
    const off = g.status === 'cancelled' || g.status === 'postponed';
    const dest = g.location ? (window.directionsLink ? window.directionsLink(g.location) : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(g.location)) : '';
    return `
      <div class="unCard unGame fanGame${big ? ' unNext' : ''}${off ? ' unOff' : ''}">
        <div class="listRow unHead" style="cursor:default;">
          <span class="unDate" aria-hidden="true"><span>${DAY[dt.getDay()]}</span><b>${dt.getDate()}</b></span>
          <span class="listRowMain">
            <span class="unKind">Game${g.homeAway ? ' · ' + esc(g.homeAway) : ''}</span>
            <span class="listRowTitle">${g.homeAway === 'Away' ? '@' : 'vs'} ${esc(g.opponent || 'TBD')}</span>
            <span class="listRowSub">${esc(fmtDay(g.date))}${g.gameTime ? ' · ' + esc(window.fmtTime(g.gameTime)) : ''}${g.location ? ' · ' + esc(g.location) : ''}</span>
          </span>
          ${off ? `<span class="badge badgeL">${g.status === 'cancelled' ? 'Cancelled' : 'Postponed'}</span>` : ''}
        </div>
        ${dest && !off ? `<div class="fanGameFoot">${window.FieldDirections
          ? `<button type="button" class="btn btnGhost btnSmall" data-fan-dir="${esc(g.id)}">Directions</button>`
          : `<a class="btn btnGhost btnSmall" href="${esc(dest)}" target="_blank" rel="noopener" data-fan-dir="${esc(g.id)}">Directions</a>`}</div>` : ''}
      </div>`;
  }
  function resultCard(g) {
    const w = Number(g.ourScore) > Number(g.oppScore), l = Number(g.ourScore) < Number(g.oppScore);
    return `
      <div class="detailCard fanResult">
        <div class="fanResultTop">
          <span class="badge ${w ? 'badgeW' : l ? 'badgeL' : 'badgeT'}">${w ? 'W' : l ? 'L' : 'T'} ${esc(g.ourScore)}-${esc(g.oppScore)}</span>
          <span class="fanResultWho"><b>${g.homeAway === 'Away' ? '@' : 'vs'} ${esc(g.opponent || 'TBD')}</b><span>${esc(fmtDay(g.date))}</span></span>
        </div>
        ${lineScoreHtml(g.line, g.opponent)}
        ${validRecapUrl(g.recapUrl) ? `<a class="btn btnGhost btnSmall fanRecap" href="${esc(g.recapUrl)}" target="_blank" rel="noopener" data-fan-recap>GameChanger recap</a>` : ''}
      </div>`;
  }
  function standingsHtml(st, divisionId) {
    const div = st && st.divisions && st.divisions[divisionId];
    if (!div || !(div.rows || []).length) return '<div class="emptyState">Standings show here once the league posts them.</div>';
    return `<div class="detailCard upNextStand" style="cursor:default;">
      ${div.rows.map((r, i) => `<div class="upNextStandRow${r.isUs ? ' standingsUsRow' : ''}"><span>${i + 1}. ${esc(r.team)}</span><span>${esc(r.w)}-${esc(r.l)}${Number(r.t) ? '-' + esc(r.t) : ''}</span></div>`).join('')}
      <div class="helpText" style="margin:6px 0 0;">${esc(div.name)}, from the MAC League site.</div></div>`;
  }

  // fan: the fans/{teamId}/{uid} record. opts.onOpenGc: what a tap on a
  // GameChanger link does (the demo shows a note instead of leaving).
  async function render(el, teamId, fan, opts) {
    opts = opts || {};
    el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    const cfg = teamCfg(teamId);
    const [games, st] = await Promise.all([
      window.dbGet(window.publicSchedulePath ? window.publicSchedulePath(teamId, 'games') : `publicSchedule/${teamId}/games`).catch(() => null),
      cfg.macLeagueDivisionId ? window.dbGet('shared/macLeagueStandings').catch(() => null) : null,
    ]);
    const list = Array.isArray(games) ? games : Object.values(games || {});
    const next = upcoming(list, window.todayIso ? window.todayIso() : new Date().toISOString().slice(0, 10));
    const done = results(list);
    const name = cfg.shortName || cfg.name || teamId;
    el.innerHTML = `
      <div class="drillHero">
        <div class="drillHeroTitle">${esc(name)}</div>
        <div class="drillHeroSub">You're following the team${fan && fan.pid ? ` as a fan of ${esc(fan.pid)}` : ''}. Games, scores and standings.</div>
      </div>
      <div class="sectionLabel">Next game</div>
      ${next.length ? gameCard(next[0], true) : '<div class="emptyState">No games on the schedule yet.</div>'}
      ${next.length > 1 ? `<div class="sectionLabel">Coming up</div>${next.slice(1, 9).map(g => gameCard(g)).join('')}` : ''}
      <div class="sectionLabel">Results</div>
      ${done.length ? done.slice(0, 6).map(resultCard).join('') : '<div class="emptyState">Scores show here after each game.</div>'}
      <div class="sectionLabel">Standings</div>
      ${cfg.macLeagueDivisionId ? standingsHtml(st, cfg.macLeagueDivisionId) : '<div class="emptyState">This team isn’t in the MAC League standings.</div>'}
      ${fan && fan.feed ? '<div class="sectionLabel">Team Feed</div><div id="fanFeedSlot"></div>' : ''}`;
    if (window.FieldDirections) el.querySelectorAll('[data-fan-dir]').forEach(a => a.addEventListener('click', ev => {
      ev.preventDefault(); ev.stopPropagation();
      const g = next.find(x => x.id === a.dataset.fanDir) || {};
      window.FieldDirections.open({ title: `${g.homeAway === 'Away' ? '@' : 'vs'} ${g.opponent || 'TBD'}`, whenText: `${fmtDay(g.date)}${g.gameTime ? ' · ' + g.gameTime : ''}`, place: g.location });
    }));
    if (opts.onOpenGc) el.querySelectorAll('[data-fan-recap]').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); opts.onOpenGc(a.href); }));
    const feed = el.querySelector('#fanFeedSlot');
    if (feed && window.TeamFeed) window.TeamFeed.render(feed, { teamId, readOnly: true });
  }

  // The team(s) this account follows as a fan: [{teamId, fan}].
  async function myTeams(uid, token) {
    const ids = Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {});
    const got = await Promise.all(ids.map(t => window.dbGet(`fans/${t}/${uid}`, token).catch(() => null)));
    return ids.map((teamId, i) => got[i] && { teamId, fan: got[i] }).filter(Boolean);
  }

  // The real app: a fan with no team of their own lands on their own page,
  // a small shell like the Public View (no nav they'd only find closed).
  let shell = null;
  function shellEl() {
    if (shell) return shell;
    shell = document.createElement('div');
    shell.id = 'fanView';
    shell.className = 'hide';
    shell.innerHTML = `
      <div class="topBar">
        <div class="topBarBrand"><img class="topBarLogo" src="assets/images/lybs-wordmark.png" alt="LYBS"><h1 id="fanTitle">Fan</h1></div>
        <div class="topBarActions">
          <select id="fanTeamSelect" aria-label="Team" style="display:none;"></select>
          <button class="btn btnGhost btnSmall" id="fanSignOut" type="button">Sign out</button>
        </div>
      </div>
      <div class="publicViewBody" id="fanBody"></div>`;
    document.body.appendChild(shell);
    shell.querySelector('#fanSignOut').onclick = async () => {
      try { if (window.googleAuth && window.googleAuth.signOut) await window.googleAuth.signOut(); } catch (e) {}
      location.reload();
    };
    return shell;
  }
  async function openIfFan(user, token) {
    if (!user || !user.uid) return false;
    const teams = await myTeams(user.uid, token).catch(() => []);
    if (!teams.length) return false;
    const el = shellEl(), pick = el.querySelector('#fanTeamSelect');
    const show = i => {
      const cfg = teamCfg(teams[i].teamId);
      el.querySelector('#fanTitle').textContent = cfg.shortName || cfg.name || 'Fan';
      render(el.querySelector('#fanBody'), teams[i].teamId, teams[i].fan);
    };
    pick.innerHTML = teams.map((t, i) => `<option value="${i}">${esc(teamCfg(t.teamId).shortName || teamCfg(t.teamId).name || t.teamId)}</option>`).join('');
    pick.style.display = teams.length > 1 ? '' : 'none';
    pick.onchange = () => show(Number(pick.value));
    const login = document.getElementById('loginScreen');
    if (login) login.classList.add('hide');
    el.classList.remove('hide');
    show(0);
    return true;
  }

  // From the code box on the login screen (js/family-join.js). Returns an
  // error message for the family-join card, or '' once they're in.
  async function join(user, code, token) {
    const inv = await window.dbGet(`fanInvites/${code}`, token).catch(() => null);
    if (!inv || !inv.team) return "That code didn't match an invite. Check it with the family that sent it.";
    if (inv.used && inv.used.uid !== user.uid) return 'That invite was already used. Ask the family for a new one.';
    if (!(inv.used && inv.used.uid === user.uid)) await window.dbUpdate(joinUpdates(code, inv, user, Date.now()), token);
    return '';
  }

  /* ---------- the family's side: invite and manage fans ---------- */
  async function invitePanel(el, opts) {
    const t = opts.teamId, uid = opts.uid;
    const mine = await window.dbGet(`fanInvitesBy/${uid}`).catch(() => null);
    let codes = Object.keys(mine || {}).filter(c => mine[c] && mine[c].team === t).sort((a, b) => (mine[b].at || 0) - (mine[a].at || 0));
    const FAILED = {}; // a read that didn't go through isn't an invite the coach removed
    let invs = await Promise.all(codes.map(c => window.dbGet(`fanInvites/${c}`).catch(() => FAILED)));
    // An invite the coach removed is gone from fanInvites: drop it from the list too.
    const gone = codes.filter((c, i) => !invs[i]);
    if (gone.length) {
      window.dbUpdate(Object.fromEntries(gone.map(c => [`fanInvitesBy/${uid}/${c}`, null]))).catch(() => null);
      invs = invs.filter(Boolean); codes = codes.filter(c => !gone.includes(c));
    }
    codes = codes.filter((c, i) => invs[i] !== FAILED); invs = invs.filter(i => i !== FAILED);
    const fans = await Promise.all(invs.map(i => i && i.used ? window.dbGet(`fans/${t}/${i.used.uid}`).catch(() => null) : null));
    el.innerHTML = `
      <p class="helpText" style="margin-top:0;">Grandparents, aunts, siblings, friends: a fan sees the games, scores and standings. Never who's going, rides or the roster.</p>
      <div class="fanInviteForm">
        <input id="fiFor" maxlength="40" placeholder="Who it's for (Grandma Sue)" aria-label="Who the invite is for">
        <input id="fiPlayer" maxlength="40" placeholder="Your player's first name" aria-label="Your player's first name" value="${esc(opts.pid || '')}">
        <label class="fanCheck"><input type="checkbox" id="fiFeed"> Let them see the team feed (photos and shout-outs)</label>
        <button class="btn" id="fiMake" type="button">Make an invite</button>
        <div class="familyJoinError" id="fiErr" role="alert"></div>
      </div>
      ${codes.length ? `<div class="sectionLabel">Your invites</div>${codes.map((c, i) => {
        const inv = invs[i] || {}, fan = fans[i];
        return `<div class="detailCard fanInviteRow" data-fi-code="${esc(c)}">
          <div class="fanInviteTop"><b>${esc(inv.forName || mine[c].forName || 'A fan')}</b><span class="badge ${inv.used ? 'badgeW' : 'badgeTbd'}">${inv.used ? 'Following' : 'Not used yet'}</span></div>
          ${inv.used ? `<div class="helpText">Signed in as ${esc(inv.used.name)}${inv.pid ? ` · fan of ${esc(inv.pid)}` : ''}</div>`
            : `<div class="fanCodeBig" aria-label="Fan code">${esc(c)}</div>`}
          <label class="fanCheck"><input type="checkbox" data-fi-feed ${(fan ? fan.feed : inv.feed) ? 'checked' : ''} ${inv.used && !fan ? 'disabled' : ''}> Sees the team feed</label>
          <div class="familyJoinRow">
            ${inv.used ? '' : '<button class="btn btnSmall" type="button" data-fi-copy>Copy invite text</button>'}
            <button class="btn btnSmall btnGhost" type="button" data-fi-del>${inv.used ? 'Remove fan' : 'Cancel invite'}</button>
          </div></div>`;
      }).join('')}` : ''}`;
    const again = () => invitePanel(el, Object.assign({}, opts, { pid: el.querySelector('#fiPlayer').value }));
    el.querySelector('#fiMake').onclick = async ev => {
      const err = el.querySelector('#fiErr'); err.textContent = '';
      const forName = el.querySelector('#fiFor').value, pid = el.querySelector('#fiPlayer').value;
      if (!clip(forName, 40)) { err.textContent = 'Say who the invite is for.'; return; }
      if (!clip(pid, 40)) { err.textContent = "Add your player's first name so they know whose fan they are."; return; }
      const btn = ev.currentTarget; btn.disabled = true;
      try {
        let code = '';
        for (let i = 0; i < 3 && !code; i++) { const c = makeFanCode(); if (!(await window.dbGet(`fanInvites/${c}`).catch(() => null))) code = c; }
        if (!code) throw new Error('no code');
        const rec = inviteRecord({ team: t, pid, forName, by: uid, byName: opts.name, feed: el.querySelector('#fiFeed').checked, now: Date.now() });
        await window.dbUpdate({ [`fanInvites/${code}`]: rec, [`fanInvitesBy/${uid}/${code}`]: { team: t, pid: rec.pid, forName: rec.forName, at: rec.at } });
        el.querySelector('#fiFor').value = '';
        await again();
      } catch (e) { err.textContent = "Couldn't make that invite just now. Try again."; btn.disabled = false; }
    };
    el.querySelectorAll('[data-fi-code]').forEach(row => {
      const c = row.dataset.fiCode, i = codes.indexOf(c), inv = invs[i] || {}, fan = fans[i];
      const copy = row.querySelector('[data-fi-copy]');
      if (copy) copy.onclick = async () => {
        const text = `Follow ${opts.teamName || 'our team'} as a fan on the LYBS team app: open ${location.origin}${location.pathname}, sign in with Google, and type the code ${c}.`;
        try { await navigator.clipboard.writeText(text); window.showToast('Invite text copied.'); }
        catch (e) { window.openInfoModal ? window.openInfoModal('Invite text', `<p>${esc(text)}</p>`) : window.showToast(text); }
      };
      row.querySelector('[data-fi-feed]').onchange = async ev => {
        const on = ev.target.checked;
        const u = { [`fanInvites/${c}/feed`]: on };
        if (inv.used && fan) u[`fans/${t}/${inv.used.uid}/feed`] = on;
        try { await window.dbUpdate(u); window.showToast(on ? `${inv.forName || 'They'} can see the team feed now.` : 'Team feed hidden for this fan.'); }
        catch (e) { ev.target.checked = !on; }
      };
      row.querySelector('[data-fi-del]').onclick = async () => {
        if (window.confirmModal && !(await window.confirmModal(inv.used ? `Remove ${inv.forName || 'this fan'}? They stop seeing the team.` : 'Cancel this invite? The code stops working.'))) return;
        const u = { [`fanInvites/${c}`]: null, [`fanInvitesBy/${uid}/${c}`]: null };
        if (inv.used) u[`fans/${t}/${inv.used.uid}`] = null;
        await window.dbUpdate(u).catch(() => null);
        again();
      };
    });
  }
  function openInvite(opts) {
    if (!window.openInfoModal) return;
    window.openInfoModal('Invite family and fans', '<div id="fanInviteSlot"></div>');
    const slot = document.getElementById('fanInviteSlot');
    if (slot) invitePanel(slot, opts);
  }

  /* ---------- the coach's side: Team Access lists the fans ---------- */
  async function coachList(el, teamId) {
    const fans = await window.dbGet(`fans/${teamId}`).catch(() => null);
    const list = Object.keys(fans || {}).map(uid => Object.assign({ uid }, fans[uid])).sort((a, b) => (a.at || 0) - (b.at || 0));
    el.innerHTML = `
      <div class="sectionLabel">Fans${list.length ? ` (${list.length})` : ''}</div>
      <p class="helpText" style="margin-top:0;">Families invite them for their player. Fans see games, scores and standings, and the feed only if the family allowed it.</p>
      <div class="listBody">${list.length ? list.map(f => `
        <div class="listRow" style="cursor:default;">
          <div class="listRowMain"><div class="listRowTitle">${esc(f.name)} <span class="familyReqPlayer">${esc(f.forName || '')}${f.pid ? ` · fan of ${esc(f.pid)}` : ''}</span></div>
          <div class="listRowSub">${f.feed ? 'Sees the team feed' : 'Games, scores and standings'}</div></div>
          <button class="btn btnSmall btnGhost" type="button" data-fan-off="${esc(f.uid)}">Remove</button>
        </div>`).join('') : '<div class="emptyState">No fans yet.</div>'}</div>`;
    el.querySelectorAll('[data-fan-off]').forEach(b => b.onclick = async () => {
      const f = list.find(x => x.uid === b.dataset.fanOff);
      if (window.confirmModal && !(await window.confirmModal(`Remove ${f.name}? They stop seeing the team.`))) return;
      const u = { [`fans/${teamId}/${f.uid}`]: null };
      if (f.code) u[`fanInvites/${f.code}`] = null;
      await window.dbUpdate(u).catch(() => null);
      coachList(el, teamId);
    });
  }

  window.FanView = {
    render, openIfFan, join, invitePanel, openInvite, coachList, myTeams,
    _test: { makeFanCode, isFanCode, inviteRecord, joinUpdates, validRecapUrl, upcoming, results, lineScoreHtml, ALPHABET },
  };
})();
