/* ============================================================
   Game day in LYBS Team: simple scoring and walk-up songs on one
   screen (asked for Jan 1 2027: "we just want to track it, but we
   don't need to have all the stats and pitching numbers", and
   "incorporate the walk-up song functionality").

   Three taps run a game: Run, On base, Out. Three outs switch sides by
   themselves, the batting order moves along, and Undo takes back any
   tap. The kid who's up has a big play button for their song. A team
   that scores in GameChanger keeps the songs and the batting order here
   and types in the final score afterwards.

   Only window.SCHEDULE_CONFIG.oneApp pages load this tab.

   Where things live (each needs a rule in database.rules.json before
   any of this can be live; nothing has one yet):
     gameDay/{team}/how                'simple' or 'gc', the team's usual way
     gameDay/{team}/noOuts             true for T-ball, where nobody counts outs
     gameDay/{team}/order              [player ids], the usual batting order
     gameDay/{team}/games/{gameId}     one game, see Score.fresh()
     gameDayLive/{date}/{gameId}       the score only, for tonight's scoreboard
     teams/{team}/roster, teams/{team}/walkupSongs, teams/{team}/songRequests
                                       LYBS Select's own (js/song-requests.js)

   GameDay.load(team)        reads the team's side, resolves when it's in
   GameDay.mount(host, ctx)  draws the tab and runs it; ctx is the page's
                             own data and pop-up (js/simple-schedule.js)
   GameDay.playBtn(pid)      a small play button for anywhere else
   GameDay.record(team)      {w, l, t, rf, ra}
   Score, GameDay._test      the scoring by itself (tests/game-day.test.js)
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const copy = o => JSON.parse(JSON.stringify(o));
  const ORD = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

  /* ---------- The scoring ----------
     us: 'home' or 'away'. line: runs by inning for each side. half: 'top'
     (the away team bats) or 'bot'. at: who's up in order. u: the last
     steps, for Undo. */
  const KEEP = ['inn', 'half', 'outs', 'line', 'at', 'st'], STEPS = 40;
  const Score = {
    fresh: o => Object.assign({ st: 'live', how: 'simple', us: 'home', opp: 'Them', inn: 1, half: 'top', outs: 0, countOuts: true, line: { home: [], away: [0] }, order: [], at: 0, u: [] }, o || {}),
    side: g => (g.half === 'top' ? 'away' : 'home'),
    them: g => (g.us === 'home' ? 'away' : 'home'),
    weBat: g => Score.side(g) === g.us,
    total: (g, side) => (g.line[side] || []).reduce((a, n) => a + (Number(n) || 0), 0),
    score: g => ({ us: Score.total(g, g.us), them: Score.total(g, Score.them(g)) }),
    step(g, what, x) {
      const n = copy(g);
      if (what === 'undo') { const was = n.u.pop(); return was ? Object.assign(n, JSON.parse(was)) : n; }
      n.u = n.u.concat(JSON.stringify(KEEP.reduce((o, k) => (o[k] = g[k], o), {}))).slice(-STEPS);
      const next = d => { if (n.order.length) n.at = (n.at + d + n.order.length) % n.order.length; };
      const flip = () => { if (n.half === 'top') n.half = 'bot'; else { n.half = 'top'; n.inn++; } n.outs = 0; const s = Score.side(n); while (n.line[s].length < n.inn) n.line[s].push(0); };
      if (what === 'run') { const s = Score.side(n); while (n.line[s].length < n.inn) n.line[s].push(0); n.line[s][n.inn - 1]++; }
      if (what === 'safe' && Score.weBat(n)) next(1);
      if (what === 'out') { if (Score.weBat(n)) next(1); n.outs++; if (n.outs >= 3) flip(); }
      if (what === 'flip') flip();
      if (what === 'up') n.at = Math.max(0, Math.min(n.order.length - 1, Number(x) || 0));
      if (what === 'final') n.st = 'final';
      if (what === 'open') n.st = 'live';
      if (what === 'fix') { // {us, them, inn, half, outs}: the totals land in the innings played
        [['us', n.us], ['them', Score.them(n)]].forEach(([k, s]) => {
          let d = Math.max(0, Number(x[k]) || 0) - Score.total(n, s); const l = n.line[s]; if (!l.length) l.push(0);
          for (let i = l.length - 1; d && i >= 0; i--) { const c = Math.max(0, l[i] + d); d -= c - l[i]; l[i] = c; }
        });
        if (x.inn) n.inn = Math.max(1, Number(x.inn)); if (x.half) n.half = x.half; if (x.outs !== undefined) n.outs = Math.min(2, Math.max(0, Number(x.outs) || 0));
        const s = Score.side(n); while (n.line[s].length < n.inn) n.line[s].push(0);
      }
      return n;
    },
  };

  /* ---------- What's loaded ---------- */
  const DB = { game: (t, id) => `gameDay/${t}/games/${id}`, live: (d, id) => `gameDayLive/${d}/${id}` };
  const box = {}; // team -> { how, order, games, songs, asks }
  const list = v => (Array.isArray(v) ? v : Object.values(v || {})).filter(Boolean);
  const draftKey = (t, id) => `lybsGameDay:${t}:${id}`;
  const draft = (t, id) => { try { return JSON.parse(localStorage.getItem(draftKey(t, id)) || 'null'); } catch (e) { return null; } };
  let tonight = {}; // today's scores, every team
  async function load(team, date) {
    const get = p => window.dbGet(p).catch(() => null), base = `teams/${team}`;
    const [gd, songs, asks, live] = await Promise.all([team ? get(`gameDay/${team}`) : null, team ? get(`${base}/walkupSongs`) : null, team ? get(`${base}/songRequests`) : null, date ? get(`gameDayLive/${date}`) : null]);
    if (date) tonight = live || {};
    if (!team) return;
    const b = box[team] = { how: (gd && gd.how) || '', order: list(gd && gd.order), noOuts: !!(gd && gd.noOuts), games: (gd && gd.games) || {}, songs: songs || {}, asks: asks || {} };
    // A tap made with no signal stays on this phone: the newest copy counts.
    Object.keys(b.games).forEach(id => { const d = draft(team, id); if (d && (d.at2 || 0) > (b.games[id].at2 || 0)) b.games[id] = d; });
  }
  const of = team => box[team] || { how: '', order: [], games: {}, songs: {}, asks: {} };
  const finals = team => Object.keys(of(team).games).map(id => Object.assign({ id }, of(team).games[id])).filter(g => g.st === 'final');
  function record(team) {
    return finals(team).reduce((r, g) => { const s = Score.score(g); r.rf += s.us; r.ra += s.them; r[s.us > s.them ? 'w' : s.us < s.them ? 'l' : 't']++; return r; }, { w: 0, l: 0, t: 0, rf: 0, ra: 0 });
  }
  const recordText = r => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`;

  /* ---------- Songs ----------
     An approved song is a file the family or the league uploaded, or a link
     to one of the music services, which can only open there. kind 'demo' is
     the test copy's made-up tunes (window.DemoTunes). */
  const SONG_SECS = 20;
  const player = { pid: '', stop: null, timer: 0, at: 0 };
  let paint = () => {};
  function stopSong(quiet) { clearTimeout(player.timer); const s = player.stop; player.pid = ''; player.stop = null; if (s) s(); if (!quiet) paint(); }
  async function fileUrl(song, team) {
    const path = song.kind === 'library' ? `walkupLibraryFiles/${song.lib}` : `songFiles/${team}/${song.file}`, rec = song.rec || (await (window.SongForm ? window.SongForm.getFile(path) : window.dbGet(path)));
    if (!rec || !rec.data) return '';
    const bin = atob(rec.data), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: rec.type || 'audio/mpeg' }));
  }
  async function play(team, pid, song) {
    const was = player.pid; stopSong(true);
    if (was === pid || !song) { paint(); return; }
    const secs = song.secs || SONG_SECS; player.pid = pid; player.at = Date.now();
    const done = () => { if (player.pid === pid) stopSong(); };
    try {
      if (song.kind === 'demo') player.stop = window.DemoTunes.play(song.tune, secs, song.start);
      else if (song.kind === 'link') { player.pid = ''; paint(); window.showToast('That song is a link. Open it from the kid’s card on My team.', 'info'); return; }
      else {
        const url = await fileUrl(song, team); if (player.pid !== pid) return;
        if (!url) { player.pid = ''; window.showToast('That song isn’t loading. Try again in a minute.'); paint(); return; }
        const a = new Audio(url); a.currentTime = Number(song.start) || 0;
        player.stop = () => { let v = a.volume; const t = setInterval(() => { v -= .1; if (v <= 0) { clearInterval(t); a.pause(); URL.revokeObjectURL(url); } else a.volume = v; }, 60); };
        await a.play();
      }
      player.timer = setTimeout(done, secs * 1000);
    } catch (e) { player.pid = ''; player.stop = null; window.showToast('This phone wouldn’t play it. Tap again.'); }
    paint();
  }

  /* ---------- Pieces ---------- */
  const I = {
    play: '<path d="M8 5.5v13l11-6.500z" fill="currentColor" stroke="none"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    undo: '<path d="M9 7L4.500 11.500 9 16M5 11.500h9a5 5 0 0 1 0 10h-2"/>', swap: '<path d="M7 4L3.500 7.500 7 11M4 7.500h13M17 13l3.500 3.500L17 20M20 16.500H7"/>',
    order: '<path d="M9 6.500h11M9 12h11M9 17.500h11M4 6.500h.300M4 12h.300M4 17.500h.300"/>', flag: '<path d="M6 21V4M6 4.500c4-2 7 2 12 0v9c-5 2-8-2-12 0"/>',
    up: '<path d="M6 14.500l6-6 6 6"/>', down: '<path d="M6 9.500l6 6 6-6"/>', music: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
    gc: '<path d="M14 5h5v5M19 5l-8 8M17 13.500V19H5V7h5.500"/>', edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  };
  const icon = k => `<svg class="gdI" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const eq = '<span class="gdEq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  const num = p => `<i class="gdNum">${esc((p && p.number) || '?')}</i>`;
  const first = p => String((p && p.name) || 'Player').trim();
  const playBtn = (team, pid, cls) => { const s = of(team).songs[pid], on = player.pid === pid; return s ? `<button type="button" class="gdPlay ${cls || ''} ${on ? 'gdPlaying' : ''}" data-gdplay="${esc(pid)}" aria-pressed="${on}" aria-label="${on ? 'Stop' : 'Play'} ${esc(s.title)}"><svg class="gdRing" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/>${on ? `<circle class="gdRun" cx="24" cy="24" r="22" style="animation-duration:${s.secs || SONG_SECS}s;animation-delay:-${Math.round((Date.now() - player.at) / 100) / 10}s"/>` : ''}</svg>${icon(on ? 'stop' : 'play')}</button>` : ''; };
  // The ballpark at the top of the scoreboard: lights, a fence and the diamond.
  const PARK = '<svg class="gdPark" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g class="gdBeams"><path d="M44 22L-30 120H118z"/><path d="M356 22L282 120h148z"/></g><g class="gdLights"><path d="M44 30v62M356 30v62"/><rect x="24" y="12" width="40" height="19" rx="3"/><rect x="336" y="12" width="40" height="19" rx="3"/><g class="gdBulbs"><circle cx="32" cy="18" r="3"/><circle cx="44" cy="18" r="3"/><circle cx="56" cy="18" r="3"/><circle cx="32" cy="26" r="3"/><circle cx="44" cy="26" r="3"/><circle cx="56" cy="26" r="3"/><circle cx="344" cy="18" r="3"/><circle cx="356" cy="18" r="3"/><circle cx="368" cy="18" r="3"/><circle cx="344" cy="26" r="3"/><circle cx="356" cy="26" r="3"/><circle cx="368" cy="26" r="3"/></g></g><path class="gdHill" d="M0 82c60-14 130-20 200-20s140 6 200 20v60H0z"/><path class="gdDirt" d="M200 80l56 22-56 22-56-22z"/><path class="gdGrass" d="M200 88l36 14-36 14-36-14z"/></svg>';

  /* ---------- The tab ---------- */
  let host = null, x = null, pick = '', banner = '', bannerT = 0, wake = null;
  const S = () => of(x.team);
  const roster = () => x.roster, kid = pid => roster().find(p => String(p.id) === String(pid));
  const how = g => (g && g.how) || S().how || 'simple';
  const usual = () => { const ids = roster().map(p => String(p.id)), o = S().order.map(String).filter(id => ids.includes(id)); return o.concat(ids.filter(id => !o.includes(id))); };
  const save = (gid, g) => {
    g.at2 = Date.now(); S().games[gid] = g;
    try { localStorage.setItem(draftKey(x.team, gid), JSON.stringify(g)); } catch (e) {}
    const s = Score.score(g), home = g.us === 'home', lv = { home: home ? x.name : g.opp, away: home ? g.opp : x.name, h: home ? s.us : s.them, a: home ? s.them : s.us, inn: g.inn, half: g.half, st: g.st, how: g.how, t: g.t || '', place: g.place || '' };
    const up = { [DB.game(x.team, gid)]: g };
    if (g.date === x.today) { up[DB.live(g.date, gid)] = lv; tonight[gid] = lv; }
    return window.dbUpdate(up).catch(() => {}); // kept on this phone; the next tap sends it all again
  };
  async function awake(on) { try { if (on && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } else if (!on && wake) { await wake.release(); wake = null; } } catch (e) {} }

  const games = () => x.games; // this team's games, oldest first: {id, date, time, title, opp, home, off, place}
  function current() {
    const all = games(), live = all.find(g => (S().games[g.id] || {}).st === 'live' && g.date === x.today);
    return all.find(g => g.id === pick) || live || all.find(g => g.date === x.today && !g.off) || all.find(g => g.date >= x.today && !g.off) || null;
  }
  const when = g => `${x.dayWord(g.date)}, ${x.time(g.time)}`;
  const say = t => { banner = t; clearTimeout(bannerT); bannerT = setTimeout(() => { banner = ''; const b = host && host.querySelector('.gdBanner'); if (b) b.remove(); }, 2600); };

  function boardCard(g, s, o) {
    const sc = g ? Score.score(g) : null, live = g && g.st === 'live' && how(g) === 'simple', we = live && Score.weBat(g), home = s.home;
    const team = (nm, n, side, col, on) => `<div class="gdTeam ${on ? 'gdUp' : ''}"><span class="gdCrest" style="--c:${esc(col)}">${side === 'us' ? '<img src="assets/images/lybs-icon.png" alt="">' : esc(nm.replace(/^(Minors|Majors|Rookies) /, '').charAt(0))}</span><b class="gdName">${esc(nm)}</b>${n === null ? '' : `<span class="gdScore" ${o && o.fix ? 'role="button" tabindex="0" data-gdfix aria-label="' + esc(`${nm} ${n}. Fix the score`) + '"' : ''}>${n}</span>`}</div>`;
    const mid = !g ? `<div class="gdMid"><span class="gdVs">${home ? 'vs' : 'at'}</span></div>` : g.st === 'final' ? '<div class="gdMid"><span class="gdFinal">Final</span></div>'
      : how(g) === 'gc' ? '<div class="gdMid"><span class="gdVs">vs</span></div>'
      : `<div class="gdMid"><span class="gdInn"><i class="${g.half === 'top' ? 'gdTop' : 'gdBot'}"></i>${ORD(g.inn)}</span>${g.countOuts ? `<span class="gdOuts" aria-label="${g.outs} out${g.outs === 1 ? '' : 's'}"><i class="${g.outs > 0 ? 'on' : ''}"></i><i class="${g.outs > 1 ? 'on' : ''}"></i><small>${g.outs === 1 ? '1 out' : `${g.outs} outs`}</small></span>` : ''}</div>`;
    const showN = g && (how(g) === 'simple' || g.st === 'final');
    const real = window.FieldParks && window.FieldParks.has(s.field); // the field itself, else the drawn one
    return `<section class="gdBoard ${g ? 'gdBoardOn' : ''} ${real ? 'fpCard' : ''}">${real ? x.pic(s.field, g ? 'strip' : 'card') : PARK}<p class="gdWhere">${esc(when(s))}${s.place ? ` · ${esc(s.place)}` : ''}</p>
      <div class="gdMatch">${team(x.name, showN ? sc.us : null, 'us', x.color, we)}${mid}${team(s.opp, showN ? sc.them : null, 'them', s.oppColor || '#5E6480', live && !we)}</div>
      ${g && showN ? lineHtml(g) : ''}</section>`;
  }
  function lineHtml(g) {
    const n = Math.max(6, g.line.home.length, g.line.away.length), row = (nm, side) => `<tr><th scope="row">${esc(nm)}</th>${Array.from({ length: n }, (_, i) => `<td class="${g.st === 'live' && i === g.inn - 1 && Score.side(g) === side ? 'gdNow' : ''}">${g.line[side][i] === undefined ? '' : g.line[side][i]}</td>`).join('')}<td class="gdTot">${Score.total(g, side)}</td></tr>`;
    const us = [x.name.replace(/^(Minors|Majors|Rookies) /, ''), g.us], them = [g.opp.replace(/^(Minors|Majors|Rookies) /, ''), Score.them(g)], rows = g.us === 'away' ? [us, them] : [them, us];
    return `<table class="gdLine"><thead><tr><td></td>${Array.from({ length: n }, (_, i) => `<th scope="col">${i + 1}</th>`).join('')}<th scope="col">R</th></tr></thead><tbody>${rows.map(r => row(...r)).join('')}</tbody></table>`;
  }
  const btn = (act, cls, big, small) => `<button type="button" class="gdAct ${cls}" data-gdact="${act}"><b>${big}</b><small>${small}</small></button>`;
  const tool = (attr, ic, label, off) => `<button type="button" class="gdTool" ${attr} ${off ? 'disabled' : ''}>${icon(ic)}<span>${label}</span></button>`;
  function batterCard(g, gc) {
    const n = g.order.length, p = kid(g.order[g.at]), song = p && S().songs[p.id], on = p && player.pid === String(p.id);
    if (!p) return '';
    const nextUp = [1, 2].filter(i => i < n).map(i => kid(g.order[(g.at + i) % n])).filter(Boolean);
    return `<section class="gdBat ${on ? 'gdBatOn' : ''}"><div class="gdBatTop">${num(p)}<div class="gdWho"><small>Now batting</small><b>${esc(first(p))}</b><span class="gdSong">${song ? `${on ? eq : icon('music')}${esc(song.title)}` : 'No song picked yet'}</span></div>${playBtn(x.team, String(p.id), 'gdPlayBig')}</div>
      ${gc ? '' : `<div class="gdActs">${btn('run', 'gdRunBtn', '+1 Run', 'a run scores')}${btn('safe', 'gdSafe', g.countOuts ? 'On base' : 'Next kid', 'next kid up')}${g.countOuts ? btn('out', 'gdOut', 'Out', 'next kid up') : ''}</div>`}
      ${gc ? `<button type="button" class="ssBtn ssWide" data-gdact="safe">Next kid up</button>` : ''}
      <p class="gdDeck"><b>On deck</b> ${nextUp.map(k => `#${esc(k.number)} ${esc(first(k))}`).join(' <b>then</b> ')}</p></section>`;
  }
  function fieldCard(g) {
    const p = kid(g.order[g.at]);
    return `<section class="gdBat gdField"><div class="gdBatTop"><span class="gdGlove" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M12 29c-4-5-4-10-1-11 2-.700 4 1 5 4-1-7-1-13 2.500-13.500 2.500-.300 3.700 3 4 7 .300-5 1.500-9 4.500-8.700 3 .300 3.300 4.700 3 9 1.200-4 3-7 5.500-6 3.500 1.400 1.500 9 .500 14-1.500 8-4 15-12 16-6.500.800-9-5.500-12-10.800z" fill="#B4703A" stroke="#6E3F18" stroke-width="2"/><circle cx="25" cy="27" r="6.500" fill="#fff" stroke="#C9CED6"/><path d="M21 22.500c2 2.500 2 6.500 0 9M29 22.500c-2 2.500-2 6.500 0 9" stroke="#C62F25" stroke-width="1.400" fill="none"/></svg></span><div class="gdWho"><small>${esc(g.opp)} is batting</small><b>We’re in the field</b>${p ? `<span class="gdSong">${esc(first(p))} leads off next for us</span>` : ''}</div></div>
      <div class="gdActs gdActs2">${btn('run', 'gdRunBtn', '+1 Run', `for ${esc(g.opp.replace(/^(Minors|Majors|Rookies) /, ''))}`)}${g.countOuts ? btn('out', 'gdGotOut', 'Got an out', '3 switches sides') : btn('flip', 'gdGotOut', 'Our turn to bat', 'switch sides')}</div></section>`;
  }
  const orderStrip = g => `<div class="gdHead"><h2>Batting order</h2><button type="button" class="evPill" data-gdorder>Change it</button></div>
    <div class="gdStrip" role="group" aria-label="Batting order. Tap a kid to put them up and play their song">${g.order.map((id, i) => { const p = kid(id); if (!p) return ''; const on = player.pid === String(id), s = S().songs[id]; return `<button type="button" class="gdKid ${i === g.at ? 'gdKidUp' : ''} ${on ? 'gdKidOn' : ''}" data-gdkid="${i}" aria-label="${esc(`${first(p)}, number ${p.number}${i === g.at ? ', up now' : ''}${s ? `. Plays ${s.title}` : ''}`)}">${num(p)}<b>${esc(first(p).split(' ')[0])}</b><small>${on ? eq : s ? icon('music') : '–'}</small></button>`; }).join('')}</div>`;

  function beforeHtml(s) {
    const mine = of(x.team), h = how(null), o = usual(), ready = o.filter(id => mine.songs[id]).length, isToday = s.date === x.today;
    const sw = (k, l, sub) => `<button type="button" class="gdPick ${h === k ? 'gdPickOn' : ''}" data-gdhow="${k}" aria-pressed="${h === k}"><b>${l}</b><small>${sub}</small></button>`;
    return `${boardCard(null, s)}
      <button type="button" class="ssBtn ssWide gdStart" data-gdstart>${isToday ? 'Start the game' : 'Start it early'}</button>
      <div class="gdCard"><h2>How do you want to score?</h2><div class="gdPicks">${sw('simple', 'Simple scoring', 'Runs and outs, here')}${sw('gc', 'GameChanger', 'Full stats, their app')}</div>
        ${h === 'simple' ? `<div class="ssSwitchRow"><span>Count outs<span class="ssMuted ssSmall gdBlock">Off for T-ball, where everybody bats</span></span><button type="button" class="ssSwitch ${mine.noOuts ? '' : 'ssSwitchOn'}" role="switch" aria-checked="${!mine.noOuts}" aria-label="Count outs" data-gdouts></button></div>` : '<p class="ssMuted">Songs and the batting order still run from here. Type in the final score after, and your results and standings stay up to date.</p>'}</div>
      <div class="gdTiles"><button type="button" class="gdTile" data-gdorder><b>${o.length}</b><span>in the batting order</span></button><button type="button" class="gdTile" data-gdteam><b>${ready}</b><span>of ${o.length} have a walk-up song</span></button></div>`;
  }
  function liveHtml(s, g) {
    const gc = how(g) === 'gc', we = Score.weBat(g);
    const left = `${boardCard(g, s, { fix: !gc })}${banner ? `<div class="gdBanner" role="status">${esc(banner)}</div>` : ''}
      ${gc ? `<div class="gdCard gdGc"><div><h2>Scoring in GameChanger</h2><p class="ssMuted">Keep it open on the scorer’s phone. Songs run from here.</p></div><a class="ssBtn ssBtnGhost" href="https://web.gc.com/" target="_blank" rel="noopener">${icon('gc')} Open it</a></div>` : ''}
      ${gc || we ? batterCard(g, gc) : fieldCard(g)}`;
    const right = `<div class="gdTools">${gc ? '' : tool('data-gdact="undo"', 'undo', 'Undo', !g.u.length)}${gc ? '' : tool('data-gdact="flip"', 'swap', 'Switch sides')}${gc ? tool('data-gdfix="final"', 'flag', 'Type in the final') : tool('data-gdact="final"', 'flag', 'End game')}</div>${orderStrip(g)}`;
    return `<div class="gdCols"><div>${left}</div><div>${right}</div></div>`;
  }
  function finalHtml(s, g) {
    const sc = Score.score(g), won = sc.us > sc.them, tied = sc.us === sc.them, r = record(x.team);
    return `${boardCard(g, s)}<section class="gdDone ${won ? 'gdWon' : ''}">${won ? `<div class="gdConf" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>` : ''}<b>${won ? 'Win!' : tied ? 'A tie' : 'Good game'}</b><p>${esc(x.name)} ${won ? 'beat' : tied ? 'tied' : 'played'} ${esc(s.opp)}${won || tied ? '' : ' tough'}, ${Math.max(sc.us, sc.them)} to ${Math.min(sc.us, sc.them)}. That makes the record ${recordText(r)}.</p>
      <div class="ssBtnRow"><button type="button" class="ssBtn" data-gdteam="results">See our results</button><button type="button" class="ssBtn ssBtnGhost" data-gdfix="final">Fix the score</button></div></section>
      ${how(g) === 'simple' ? '<p class="gdBack"><button type="button" class="ssLink" data-gdact="open">Not over yet? Keep scoring</button></p>' : ''}`;
  }
  // Every score in the league today, from whoever is scoring.
  function tonightHtml(skip) {
    const all = (x.all || []).filter(g => g.id !== skip); if (!all.length) return '';
    return `<div class="gdHead"><h2>${x.team ? 'Around the league today' : 'Every field'}</h2></div><div class="gdAround">${all.map(g => { const l = tonight[g.id], on = l && l.st === 'live' && l.how !== 'gc', fin = l && l.st === 'final'; const side = (nm, n, w) => `<span class="${w ? 'gdLead' : ''}">${esc(nm)}<b>${on || fin ? n : ''}</b></span>`; return `<div class="gdMini fpCard ${on ? 'gdMiniOn' : ''}">${x.pic(g.field, 'mini')}<small>${on ? `${l.half === 'top' ? 'Top' : 'Bottom'} ${ORD(l.inn)}` : fin ? 'Final' : g.off ? esc(g.off) : x.time(g.time)}</small>${side(g.away, l && l.a, l && l.a > l.h)}${side(g.home, l && l.h, l && l.h > l.a)}<em>${esc(g.place)}</em></div>`; }).join('')}</div>`;
  }
  function html() {
    if (!x.team) return `<div class="gdCard"><h2>Today’s games</h2><p class="ssMuted">Coaches score from their own phones. It shows here as they tap.</p></div>${tonightHtml('') || '<p class="ssEmpty">No games today.</p>'}`;
    const s = current(), g = s && S().games[s.id];
    const others = games().filter(z => z.date === x.today && !z.off && (!s || z.id !== s.id));
    return `${s ? (g ? (g.st === 'final' ? finalHtml(s, g) : liveHtml(s, g)) : beforeHtml(s)) : '<p class="ssEmpty">No games coming up yet.</p>'}
      ${others.length ? `<div class="gdHead"><h2>Also today</h2></div>${others.map(o => `<button type="button" class="evLink" data-gdpick="${esc(o.id)}"><b>${esc(o.title)}</b><span>${x.time(o.time)}</span><span class="evGo"></span></button>`).join('')}` : ''}
      ${g && g.st === 'live' ? '' : tonightHtml(s && s.id)}`;
  }
  function render() {
    if (!host || !host.isConnected) return;
    const strip = host.querySelector('.gdStrip'), was = strip ? strip.scrollLeft : 0;
    host.innerHTML = html();
    const s2 = host.querySelector('.gdStrip'); if (s2) { const up = s2.querySelector('.gdKidUp'); s2.scrollLeft = was; if (up && (up.offsetLeft < s2.scrollLeft || up.offsetLeft + up.offsetWidth > s2.scrollLeft + s2.clientWidth)) s2.scrollLeft = up.offsetLeft - s2.clientWidth / 2 + up.offsetWidth / 2; }
    const s = x.team && current(), g = s && S().games[s.id]; awake(!!(g && g.st === 'live'));
  }

  /* ---------- Pop-ups ---------- */
  function orderSheet(done) {
    const s = current(), g = s && S().games[s.id], live = g && g.st === 'live';
    let o = live ? g.order.map(String) : usual(); const out = roster().map(p => String(p.id)).filter(id => !o.includes(id)), upId = live ? o[g.at] : '';
    const rows = () => `${o.map((id, i) => { const p = kid(id); return p ? `<div class="gdOrd"><span class="gdPos">${i + 1}</span>${num(p)}<b>${esc(first(p))}</b><button type="button" data-om="${i}|-1" aria-label="Move ${esc(first(p))} up" ${i ? '' : 'disabled'}>${icon('up')}</button><button type="button" data-om="${i}|1" aria-label="Move ${esc(first(p))} down" ${i < o.length - 1 ? '' : 'disabled'}>${icon('down')}</button><button type="button" class="gdSit" data-os="${i}">Sit</button></div>` : ''; }).join('')}
      ${out.length ? `<h3 class="gdOutH">Not here today</h3>${out.map(id => { const p = kid(id); return p ? `<div class="gdOrd gdOrdOut">${num(p)}<b>${esc(first(p))}</b><button type="button" class="gdSit" data-oi="${esc(id)}">Put in</button></div>` : ''; }).join('')}` : ''}`;
    x.sheet(`<div class="ssSheetTop"><h2>Batting order</h2><button class="ssX" data-close aria-label="Close">×</button></div><p class="ssMuted">${live ? 'Changes this game.' : 'This is your usual order, used for every game.'}</p><div class="gdOrds">${rows()}</div><div class="ssSheetBtns"><button class="ssBtn ssWide" data-oksave>Save the order</button></div>`, (el, close) => {
      const list2 = el.querySelector('.gdOrds');
      list2.addEventListener('click', e => {
        const m = e.target.closest('[data-om]'), sit = e.target.closest('[data-os]'), inn = e.target.closest('[data-oi]');
        if (m) { const [i, d] = m.dataset.om.split('|').map(Number); [o[i], o[i + d]] = [o[i + d], o[i]]; } else if (sit) out.push(o.splice(Number(sit.dataset.os), 1)[0]); else if (inn) { out.splice(out.indexOf(inn.dataset.oi), 1); o.push(inn.dataset.oi); } else return;
        list2.innerHTML = rows();
      });
      el.querySelector('[data-oksave]').addEventListener('click', () => {
        if (live) { const n = copy(g); n.order = o; n.at = Math.max(0, o.indexOf(upId)); save(s.id, n); } else { S().order = o; window.dbPut(`gameDay/${x.team}/order`, o).catch(() => {}); }
        close(); render(); if (done) done();
      });
    });
  }
  // Type in or fix a score: for GameChanger games, a missed tap, or a game nobody scored.
  function scoreSheet(s, asFinal, done) {
    const g0 = S().games[s.id], g = g0 || Score.fresh({ us: s.home ? 'home' : 'away', opp: s.opp, date: s.date, t: s.time, place: s.place, how: how(null), order: usual() }), sc = Score.score(g), v = { us: sc.us, them: sc.them, inn: g.inn, half: g.half, outs: g.outs };
    const step = (k, l) => `<div class="gdStep"><span>${esc(l)}</span><button type="button" data-v="${k}|-1" aria-label="${esc(l)}, one less">−</button><b data-n="${k}">${v[k]}</b><button type="button" data-v="${k}|1" aria-label="${esc(l)}, one more">+</button></div>`;
    x.sheet(`<div class="ssSheetTop"><h2>${asFinal ? 'Final score' : 'Fix the score'}</h2><button class="ssX" data-close aria-label="Close">×</button></div>${step('us', x.name)}${step('them', s.opp)}${asFinal ? '' : `${step('inn', 'Inning')}${g.countOuts ? step('outs', 'Outs') : ''}<div class="gdPicks gdHalf"><button type="button" class="gdPick ${v.half === 'top' ? 'gdPickOn' : ''}" data-h="top"><b>Top</b></button><button type="button" class="gdPick ${v.half === 'bot' ? 'gdPickOn' : ''}" data-h="bot"><b>Bottom</b></button></div>`}<div class="ssSheetBtns"><button class="ssBtn ssWide" data-ok>Save</button></div>`, (el, close) => {
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-v]'), h = e.target.closest('[data-h]');
        if (b) { const [k, d] = b.dataset.v.split('|'), lo = k === 'inn' ? 1 : 0, hi = k === 'outs' ? 2 : k === 'inn' ? 15 : 99; v[k] = Math.min(hi, Math.max(lo, v[k] + Number(d))); el.querySelector(`[data-n="${k}"]`).textContent = v[k]; }
        if (h) { v.half = h.dataset.h; el.querySelectorAll('[data-h]').forEach(z => z.classList.toggle('gdPickOn', z === h)); }
      });
      el.querySelector('[data-ok]').addEventListener('click', () => { let n = Score.step(g, 'fix', asFinal ? { us: v.us, them: v.them } : v); if (asFinal) n.st = 'final'; stopSong(true); save(s.id, n); close(); render(); if (done) done(); });
    });
  }
  function endSheet(s, g) {
    const sc = Score.score(g);
    x.sheet(`<h2>End the game?</h2><p class="ssBig">${esc(x.name)} ${sc.us}<br>${esc(s.opp)} ${sc.them}</p><div class="ssSheetBtns"><button class="ssBtn" data-ok>That’s the final</button><button class="ssBtn ssBtnGhost" data-close>Keep playing</button></div>`, (el, close) => el.querySelector('[data-ok]').addEventListener('click', () => { stopSong(true); save(s.id, Score.step(g, 'final')); close(); render(); window.scrollTo(0, 0); }));
  }

  function press(e) {
    const q = a => e.target.closest(`[${a}]`), b0 = e.target.closest('button, [role="button"], a'); if (!b0) return;
    let b; const s = x.team && current(), g = s && S().games[s.id];
    if ((b = q('data-gdplay'))) return void play(x.team, b.dataset.gdplay, S().songs[b.dataset.gdplay]);
    if ((b = q('data-gdpick'))) { pick = b.dataset.gdpick; return render(); }
    if ((b = q('data-gdhow'))) { S().how = b.dataset.gdhow; window.dbPut(`gameDay/${x.team}/how`, b.dataset.gdhow).catch(() => {}); return render(); }
    if (q('data-gdouts')) { S().noOuts = !S().noOuts; window.dbPut(`gameDay/${x.team}/noOuts`, S().noOuts || null).catch(() => {}); return render(); }
    if (q('data-gdorder')) return orderSheet();
    if ((b = q('data-gdteam'))) return x.go('team', b.dataset.gdteam || 'roster');
    if (q('data-gdstart')) { const n = Score.fresh({ us: s.home ? 'home' : 'away', opp: s.opp, date: s.date, t: s.time, place: s.place, how: how(null), countOuts: !S().noOuts, order: usual() }); pick = s.id; save(s.id, n); if (n.how === 'simple') say(Score.weBat(n) ? 'Play ball! We bat first.' : `Play ball! ${s.opp} bats first.`); render(); window.scrollTo(0, 0); return; }
    if ((b = q('data-gdfix'))) return scoreSheet(s, b.dataset.gdfix === 'final');
    if ((b = q('data-gdkid'))) { const i = Number(b.dataset.gdkid), id = String(g.order[i]), song = S().songs[id]; if (i !== g.at) { stopSong(true); save(s.id, Score.step(g, 'up', i)); } render(); if (song) play(x.team, id, song); return; }
    if ((b = q('data-gdact'))) {
      const act = b.dataset.gdact; if (act === 'final') return endSheet(s, g);
      const n = Score.step(g, act), turned = n.half !== g.half || n.inn !== g.inn;
      if (act !== 'run') stopSong(true); // the next kid's turn, or the other side's
      if (turned && act !== 'undo') say(`${act === 'out' ? '3 outs. ' : ''}${Score.weBat(n) ? 'We’re up to bat!' : 'Take the field!'}`);
      if (navigator.vibrate) { try { navigator.vibrate(act === 'run' ? [30, 40, 30] : 18); } catch (er) {} }
      save(s.id, n); render();
      const hit = host.querySelector(act === 'run' ? `.gdTeam${Score.weBat(g) ? '' : ':last-child'} .gdScore` : '.gdMid'); if (hit && act !== 'undo') { hit.classList.add('gdPop'); setTimeout(() => hit.classList.remove('gdPop'), 500); }
    }
  }
  function mount(h, ctx) {
    host = h; x = ctx; paint = render; render();
    h.addEventListener('click', press);
    h.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-gdfix][role="button"]')) { e.preventDefault(); press(e); } });
  }
  // Another page's play buttons (My team's roster) and scores.
  function use(ctx, repaint) { x = ctx; host = null; paint = repaint; }

  window.GameDay = { load, mount, use, painter: fn => { paint = fn; }, of, record, recordText, finals, play, stopSong, playBtn, playing: () => player.pid, scoreSheet, orderSheet, lineHtml: (ctx, g) => { x = ctx; return lineHtml(g); }, eq, icon, tonight: () => tonight, Score, _test: { Score, ORD } };
})();
