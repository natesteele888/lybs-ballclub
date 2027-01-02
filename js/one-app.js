/* ============================================================
   The one coaches app: Home and My team for LYBS Team in the older
   LYBS Select look (Nathan, Jan 1 2027: "pick the best parts out of
   all of them make it super intuitive and user friendly").

   Used only where window.SCHEDULE_CONFIG.oneApp is on. It only draws:
   the schedule, requests and pop-ups are the page's own
   (js/simple-schedule.js); scores and songs are js/game-day.js.

   OneApp.home(x)   the coach's or the board's front page
   OneApp.team(x)   My team: Roster, Results and Standings
   OneApp.wire(app, x, draw)
   leagueResults/{division}  [{h, a, hs, as}], scores between the other
                             teams, for the standings (no database rule yet)
   Styles: css/one-app.css.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const GD = () => window.GameDay;
  const bare = n => String(n).replace(/^(Minors|Majors|Rookies) /, '');
  let side = 'roster', others = [];
  const divKey = d => String(d || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  async function load(division) { const v = await window.dbGet(`leagueResults/${divKey(division)}`).catch(() => null); others = (Array.isArray(v) ? v : Object.values(v || {})).filter(Boolean); }

  function standings(x) {
    const t = {}, at = n => (t[n] = t[n] || { n, w: 0, l: 0, t: 0, rf: 0, ra: 0 });
    const add = (a, b, as, bs) => { const p = at(a), q = at(b); p.rf += as; p.ra += bs; q.rf += bs; q.ra += as; if (as === bs) { p.t++; q.t++; } else if (as > bs) { p.w++; q.l++; } else { q.w++; p.l++; } };
    at(x.name);
    others.forEach(g => add(g.h, g.a, Number(g.hs), Number(g.as)));
    GD().finals(x.team).forEach(g => { const s = GD().Score.score(g); add(x.name, g.opp, s.us, s.them); });
    const pct = r => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
    return Object.values(t).sort((a, b) => pct(b) - pct(a) || (b.rf - b.ra) - (a.rf - a.ra)).map(r => Object.assign(r, { pct: pct(r) }));
  }
  const place = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const stat = (n, label, attrs, cls) => `<${attrs ? 'button type="button"' : 'div'} class="oaStat ${cls || ''}" ${attrs || ''}><b>${esc(n)}</b><span>${esc(label)}</span></${attrs ? 'button' : 'div'}>`;
  function hero(x, tiles) {
    return `<section class="oaHero"><div class="oaHeroTop"><img src="assets/images/lybs-icon.png" alt="" width="62" height="62"><div><h1>${esc(x.name)}</h1><p>${esc(x.sub)}</p></div></div><div class="oaStats">${tiles.join('')}</div></section>`;
  }
  // Today's game, or the next one: the blue card that opens Game day.
  function gameCard(x) {
    const s = x.games.find(g => g.date === x.today && !g.off) || x.games.find(g => g.date > x.today && !g.off); if (!s) return '';
    const g = GD().of(x.team).games[s.id], sc = g && GD().Score.score(g), now = s.date === x.today, simple = g && (g.how === 'simple' || g.st === 'final');
    return `<section class="oaGame fpCard ${now ? '' : 'oaGameNext'}">${x.pic(s.field, 'card')}<button type="button" class="oaGameBody" data-tab="game"><small>${now ? (g ? (g.st === 'final' ? 'Final' : 'Playing now') : 'Game today') : `Next game, ${esc(x.dayWord(s.date))}`}</small><b>${esc(s.home ? 'vs' : 'at')} ${esc(s.opp)}</b><span>${g && simple ? `${sc.us} to ${sc.them}${g.st === 'live' ? `, ${g.half === 'top' ? 'top' : 'bottom'} of inning ${g.inn}` : ''}` : `${x.time(s.time)} · ${esc(s.place)}`}</span></button>
      <div class="oaGameBtns"><button type="button" class="ssBtn oaGold" data-tab="game">${g ? (g.st === 'final' ? 'See the game' : 'Back to the game') : now ? 'Open game day' : 'Get ready'}</button><button type="button" class="ssBtn oaClear" data-oadir="${esc(s.dir)}">Directions</button></div></section>`;
  }
  function home(x) {
    if (!x.team) return boardHome(x);
    const r = GD().record(x.team), left = x.games.filter(g => g.date >= x.today && !g.off && (GD().of(x.team).games[g.id] || {}).st !== 'final').length, asks = pending(x).length;
    return `${gameCard(x)}
      ${x.asks}
      ${hero(x, [stat(GD().recordText(r), 'record', 'data-oaside="results"'), stat(left, 'games left', 'data-tab="week" data-side="team" data-tmset="list"'), stat(x.week, 'practices this week', 'data-tab="week" data-side="field"')])}
      <div class="oaDo"><button type="button" class="oaBig" data-tab="week" data-side="field">${x.icon('cal')}<b>Book a practice</b><span>${esc(x.openWords)}</span></button><button type="button" class="oaBig" data-chatgo="coaches">${x.icon('feed')}<b>Requests</b><span>${x.badge ? `${x.badge} new` : 'Swaps and notes'}</span></button></div>
      ${asks ? `<button type="button" class="oaNudge" data-oaside="roster">${GD().icon('music')}<span><b>${asks} walk-up song${asks === 1 ? '' : 's'} to OK</b>From your families</span><span class="evGo"></span></button>` : ''}
      ${x.coming}`;
  }
  function boardHome(x) {
    const live = Object.values(GD().tonight()).filter(l => l.st === 'live').length, today = x.all.filter(g => !g.off).length;
    return `${x.asks}${hero(x, [stat(today, `game${today === 1 ? '' : 's'} today`, 'data-tab="game"'), stat(live, 'being scored now', 'data-tab="game"'), stat(x.openN, 'open at this field', 'data-tab="week"')])}
      <div class="oaDo"><button type="button" class="oaBig" data-tab="week">${x.icon('cal')}<b>Field calendar</b><span>${esc(x.fieldName)}</span></button><button type="button" class="oaBig" data-chatgo="coaches">${x.icon('feed')}<b>Requests</b><span>${x.badge ? `${x.badge} new` : 'Swaps and notes'}</span></button></div>
      ${x.coming}`;
  }

  /* ---------- My team ---------- */
  const pending = x => Object.keys(GD().of(x.team).asks).map(rid => Object.assign({ rid }, GD().of(x.team).asks[rid])).filter(r => r.st === 'pending' && x.roster.some(p => String(p.id) === String(r.pid)));
  const seg = (k, l) => `<button type="button" class="oaSeg ${side === k ? 'oaSegOn' : ''}" data-oaside="${k}" aria-pressed="${side === k}">${l}</button>`;
  function team(x) {
    return `<div class="oaSegs" role="group" aria-label="My team">${seg('roster', 'Roster')}${seg('results', 'Results')}${seg('standings', 'Standings')}</div>${{ roster: rosterHtml, results: resultsHtml, standings: standHtml }[side](x)}`;
  }
  const songBtn = (x, r) => { const on = GD().playing() === 'ask' + r.rid; return `<button type="button" class="gdPlay ${on ? 'gdPlaying' : ''}" data-oaask="${esc(r.rid)}" aria-label="${on ? 'Stop' : 'Listen to'} ${esc(r.title)}"><svg class="gdRing" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/></svg>${GD().icon(on ? 'stop' : 'play')}</button>`; };
  function rosterHtml(x) {
    const b = GD().of(x.team), asks = pending(x), who = pid => x.roster.find(p => String(p.id) === String(pid)) || {};
    const rows = x.roster.slice().sort((a, c) => (Number(a.number) || 999) - (Number(c.number) || 999));
    return `${asks.length ? `<section class="oaAsk"><h2>Walk-up songs to OK</h2>${asks.map(r => `<div class="oaAskRow">${songBtn(x, r)}<div><b>${esc(who(r.pid).name)}</b><span>${esc(r.title)}</span></div><button type="button" class="ssBtn" data-oaok="${esc(r.rid)}">OK</button><button type="button" class="ssBtn ssBtnGhost" data-oano="${esc(r.rid)}">No</button></div>`).join('')}</section>` : ''}
      <div class="gdHead"><h2>${rows.length} players</h2><button type="button" class="evPill" data-oaorder>Batting order</button></div>
      <div class="oaRoster">${rows.map(p => { const id = String(p.id), s = b.songs[id], on = GD().playing() === id; return `<div class="oaPlayer ${on ? 'oaPlayOn' : ''}"><i class="gdNum">${esc(p.number || '?')}</i><div><b>${esc(p.name)}</b><span>${p.position ? `<em>${esc(p.position)}</em>` : ''}${s ? `${on ? GD().eq : ''}${esc(s.title)}` : 'No walk-up song yet'}</span></div>${s ? GD().playBtn(x.team, id) : ''}</div>`; }).join('') || '<p class="ssEmpty">No players listed yet. The league board can load your roster.</p>'}</div>`;
  }
  function resultsHtml(x) {
    const b = GD().of(x.team), r = GD().record(x.team), past = x.games.filter(g => g.date < x.today || (b.games[g.id] || {}).st === 'final').reverse();
    return `<div class="oaStats oaStatsBar">${stat(GD().recordText(r), 'record')}${stat(r.rf, 'runs scored')}${stat(r.ra, 'runs allowed')}</div>
      <div class="oaResults">${past.map(g => { const k = b.games[g.id], s = k && k.st === 'final' ? GD().Score.score(k) : null, w = s && (s.us > s.them ? 'W' : s.us < s.them ? 'L' : 'T'); return `<button type="button" class="oaRes oaRes${w || 'X'}" data-oares="${esc(g.id)}"><i>${w || '–'}</i><span><b>${esc(g.home ? 'vs' : 'at')} ${esc(g.opp)}</b><small>${esc(x.dayWord(g.date))}${g.off ? `, ${esc(g.off.toLowerCase())}` : ''}</small></span>${s ? `<strong>${s.us}–${s.them}</strong>` : g.off ? '' : '<em>Add the score</em>'}</button>`; }).join('') || '<p class="ssEmpty">No games played yet.</p>'}</div>`;
  }
  function standHtml(x) {
    const t = standings(x), us = t.findIndex(r => r.n === x.name) + 1, top = Math.max(...t.map(r => r.pct), .01);
    return `<section class="oaPlace"><b>${place(us)}</b><span>of ${t.length} in ${esc(x.division)}</span></section>
      <table class="oaStand"><thead><tr><th>Team</th><th>W</th><th>L</th><th>T</th><th class="oaDiff">Runs +/−</th></tr></thead><tbody>${t.map((r, i) => `<tr class="${r.n === x.name ? 'oaUs' : ''}"><th scope="row"><i>${i + 1}</i><span>${esc(r.n)}<u style="width:${Math.round(r.pct / top * 100)}%"></u></span></th><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td><td class="oaDiff">${r.rf - r.ra > 0 ? '+' : ''}${r.rf - r.ra}</td></tr>`).join('')}</tbody></table>
      <p class="ssMuted ssSmall">Your scores land here as soon as a game is final.</p>`;
  }
  function gameSheet(x, id, draw) {
    const g = x.games.find(z => z.id === id), k = GD().of(x.team).games[id]; if (!g) return;
    if (!k || k.st !== 'final') { if (!g.off) GD().scoreSheet(g, true, draw); return; }
    const s = GD().Score.score(k);
    x.sheet(`<div class="ssSheetTop"><h2>${esc(g.home ? 'vs' : 'at')} ${esc(g.opp)}</h2><button class="ssX" data-close aria-label="Close">×</button></div><p class="ssMuted">${esc(x.dayWord(g.date))}, ${x.time(g.time)} · ${esc(g.place)}</p><p class="oaBigScore ${s.us > s.them ? 'oaWon' : ''}">${s.us}<span>to</span>${s.them}</p>${k.how === 'gc' ? '<p class="ssMuted">The box score is in GameChanger.</p>' : GD().lineHtml(x, k)}<div class="ssSheetBtns"><button class="ssBtn ssBtnGhost ssWide" data-fix>Fix the score</button></div>`, (el, close) => el.querySelector('[data-fix]').addEventListener('click', () => { close(); GD().scoreSheet(g, true, draw); }));
  }
  function wire(app, x, draw) {
    const on = (sel, fn) => app.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b))), b = GD().of(x.team);
    on('[data-oaside]', e => { side = e.dataset.oaside; x.go('team'); });
    on('[data-oadir]', e => x.directions(e.dataset.oadir));
    on('[data-oaorder]', () => GD().orderSheet(draw));
    on('[data-oares]', e => gameSheet(x, e.dataset.oares, draw));
    on('.oaPlayer [data-gdplay]', e => GD().play(x.team, e.dataset.gdplay, b.songs[e.dataset.gdplay]));
    on('[data-oaask]', e => GD().play(x.team, 'ask' + e.dataset.oaask, b.asks[e.dataset.oaask]));
    const settle = async (rid, ok) => {
      const r = b.asks[rid]; if (!r) return;
      const song = Object.assign({}, r, { at: new Date().toISOString(), rid }); ['st', 'note', 'by', 'decidedAt', 'pid'].forEach(k => delete song[k]);
      const up = { [`teams/${x.team}/songRequests/${rid}/st`]: ok ? 'approved' : 'declined', [`teams/${x.team}/songRequests/${rid}/decidedAt`]: new Date().toISOString() };
      if (ok) up[`teams/${x.team}/walkupSongs/${r.pid}`] = song;
      try { await window.dbUpdate(up); } catch (e) { window.showToast('That didn’t save. Try again.'); return; }
      r.st = ok ? 'approved' : 'declined'; if (ok) b.songs[r.pid] = song; GD().stopSong(true);
      window.showToast(ok ? `${r.title} is their song now.` : 'Told the family to pick another.', 'info'); draw();
    };
    on('[data-oaok]', e => settle(e.dataset.oaok, true)); on('[data-oano]', e => settle(e.dataset.oano, false));
  }
  window.OneApp = { load, home, team, wire, side: s => { if (s) side = s; return side; }, standings, _test: { divKey } };
})();
