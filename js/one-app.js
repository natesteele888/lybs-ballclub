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
   A tap on a player opens their card (playerSheet): number, name, how the
   announcer says it (or the coach's own recording), position,
   bats and throws, and their walk-up song (js/song-form.js).
   leagueResults/{division}  [{h, a, hs, as}], scores between the other
                             teams, for the standings (no database rule yet)
   Styles: css/one-app.css.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const GD = () => window.GameDay, AN = () => window.Announcer;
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
    return `<section class="oaGame fpCard ${now ? '' : 'oaGameNext'}">${x.pic(s.field, 'hero')}<button type="button" class="oaGameBody" data-tab="game"><small>${now ? (g ? (g.st === 'final' ? 'Final' : 'Playing now') : 'Game today') : `Next game, ${esc(x.dayWord(s.date))}`}</small><b>${esc(s.home ? 'vs' : 'at')} ${esc(s.opp)}</b><span>${g && simple ? `${sc.us} to ${sc.them}${g.st === 'live' ? `, ${g.half === 'top' ? 'top' : 'bottom'} of inning ${g.inn}` : ''}` : `${x.time(s.time)} · ${esc(s.place)}`}</span></button>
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
  const songBtn = (x, r) => { if (r.kind === 'link') return `<a class="gdPlay" href="${esc(r.link)}" target="_blank" rel="noopener" aria-label="Open ${esc(r.title)}">${GD().icon('gc')}</a>`; const on = GD().playing() === 'ask' + r.rid; return `<button type="button" class="gdPlay ${on ? 'gdPlaying' : ''}" data-oaask="${esc(r.rid)}" aria-label="${on ? 'Stop' : 'Listen to'} ${esc(r.title)}"><svg class="gdRing" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/></svg>${GD().icon(on ? 'stop' : 'play')}</button>`; };
  function rosterHtml(x) {
    const b = GD().of(x.team), asks = pending(x), who = pid => x.roster.find(p => String(p.id) === String(pid)) || {};
    const rows = x.roster.slice().sort((a, c) => (Number(a.number) || 999) - (Number(c.number) || 999));
    return `${asks.length ? `<section class="oaAsk"><h2>Walk-up songs to OK</h2>${asks.map(r => `<div class="oaAskRow">${songBtn(x, r)}<div><b>${esc(who(r.pid).name)}</b><span>${esc(r.title)}${r.by ? `, from ${esc(String(r.by).replace(/^A /, 'a '))}` : ''}</span></div><button type="button" class="ssBtn" data-oaok="${esc(r.rid)}">OK</button><button type="button" class="ssBtn ssBtnGhost" data-oano="${esc(r.rid)}">No</button></div>`).join('')}</section>` : ''}
      <div class="gdHead"><h2>${rows.length} players</h2><span class="oaHeadBtns"><button type="button" class="evPill" data-oaorder>Batting order</button><button type="button" class="evPill evPillMain" data-oaedit="">+ Player</button></span></div>
      <div class="oaRoster">${rows.map(p => { const id = String(p.id), s = b.songs[id], on = GD().playing() === id; return `<div class="oaPlayer ${on ? 'oaPlayOn' : ''}"><button type="button" class="oaKid" data-oaedit="${esc(id)}" aria-label="${esc(p.name)}, number ${esc(p.number || 'not set')}. Open to change"><i class="gdNum">${esc(p.number || '?')}</i><span class="oaKidMain"><b>${esc(p.name)}</b><span>${p.position ? `<em>${esc(p.position)}</em>` : ''}${s ? `${on ? GD().eq : ''}${esc(s.title)}` : 'No walk-up song yet'}</span></span></button>${s ? GD().playBtn(x.team, id) : `<button type="button" class="oaAdd" data-oasong="${esc(id)}" aria-label="Pick a song for ${esc(p.name)}">${GD().icon('music')}</button>`}</div>`; }).join('') || '<p class="ssEmpty">No players yet. Tap + Player to add the first one.</p>'}</div>
      <button type="button" class="oaNudge oaFam" data-oafam>${GD().icon('music')}<span><b>Song form for families</b>They pick a song, you OK it here</span><span class="evGo"></span></button>`;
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

  /* ---------- a player's card ---------- */
  const SPOTS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'], spots = s => String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  // The roster with one kid changed, or why not.
  function putKid(list, kid) {
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    if (!kid.name) return { miss: 'Type the player’s name first.' };
    if (list.find(p => p.id !== kid.id && same(p.name, kid.name))) return { miss: `${kid.name} is already on the team. Add another letter of the last name if this is a different kid.` };
    const i = list.findIndex(p => p.id === kid.id); return { list: i < 0 ? list.concat(kid) : list.map((p, n) => (n === i ? Object.assign({}, p, kid) : p)) };
  }
  function playerSheet(x, id, draw) {
    const was = x.roster.find(p => String(p.id) === String(id)), b = GD().of(x.team), pid = was ? String(was.id) : '', [bt, th] = spots(was && was.batsThrows);
    const v = { at: spots(was && was.position), bats: bt || '', throws: th || '' }, song = pid && b.songs[pid], nm = Object.assign({}, b.names[pid]), nm0 = JSON.stringify(nm); let hushSay = () => {};
    const pill = (k, val, l) => `<button type="button" class="oaPill" data-pv="${k}|${val}" aria-pressed="${k === 'at' ? v.at.includes(val) : v[k] === val}">${l || val}</button>`;
    x.sheet(`<div class="ssSheetTop"><h2>${was ? 'Edit player' : 'Add a player'}</h2><button class="ssX" data-close aria-label="Close">×</button></div>
      <div class="oaJersey" ${was ? 'data-calm' : ''}><svg viewBox="0 0 120 110" aria-hidden="true"><path d="M38 8 14 20 4 46l18 8 6-10v58h64V44l6 10 18-8-10-26L82 8c-4 9-12 13-22 13S42 17 38 8z"/></svg><b data-pnum>${esc((was && was.number) || '?')}</b></div>
      <div class="oaFields"><label>Number<input class="ssInput" data-pf="number" inputmode="numeric" maxlength="3" autocomplete="off" value="${esc((was && was.number) || '')}"></label><label>First name and last initial<input class="ssInput" data-pf="name" maxlength="60" autocomplete="off" autocapitalize="words" value="${esc((was && was.name) || '')}"></label></div>
      <p class="oaWarn" data-pwarn hidden></p>
      <h3 class="oaLab">Announcer</h3><div class="oaSay"><p data-saywords></p><div class="oaSayBtns"><button type="button" class="evPill" data-sayhear>${GD().icon('play')}<span>Hear it</span></button>${AN().canRecord() ? '<button type="button" class="evPill" data-sayrec><i class="oaDot"></i><span>Record it</span></button>' : ''}<button type="button" class="ssLink" data-sayoff hidden>Use the announcer</button></div><label data-saybox>Sounds wrong? Spell it like it sounds<input class="ssInput" data-pf="say" maxlength="60" autocomplete="off" placeholder="Like: My-low Finch" value="${esc(nm.say || '')}"></label><p class="sfErr" role="status" data-saynote></p></div>
      <h3 class="oaLab">Positions</h3><div class="oaPills" role="group" aria-label="Positions">${SPOTS.map(p => pill('at', p)).join('')}</div>
      <div class="oaTwo"><div><h3 class="oaLab">Bats</h3><div class="oaPills" role="group" aria-label="Bats">${pill('bats', 'R', 'Right')}${pill('bats', 'L', 'Left')}${pill('bats', 'S', 'Both')}</div></div><div><h3 class="oaLab">Throws</h3><div class="oaPills" role="group" aria-label="Throws">${pill('throws', 'R', 'Right')}${pill('throws', 'L', 'Left')}</div></div></div>
      ${was ? `<h3 class="oaLab">Walk-up song</h3><div class="oaSongRow"><div>${song ? `<b>${esc(song.title)}</b>` : 'None yet'}</div>${song && song.kind === 'link' ? `<a class="evPill" href="${esc(song.link)}" target="_blank" rel="noopener">Open it</a>` : ''}<button type="button" class="evPill" data-psong>${song ? 'Change it' : 'Pick one'}</button></div>` : ''}
      <p class="sfErr" role="alert" data-perr></p><div class="ssSheetBtns"><button class="ssBtn ssWide" data-psave>${was ? 'Save' : 'Add to the team'}</button></div>${was ? '<button type="button" class="ssLink oaOff" data-poff>Take off the team</button>' : ''}`, (el, close) => {
      const $ = q => el.querySelector(q), val = k => $(`[data-pf="${k}"]`).value.replace(/\s+/g, ' ').trim();
      const warn = () => { const n = val('number'), t = n && x.roster.find(p => String(p.id) !== pid && String(p.number) === n); $('[data-pnum]').textContent = n || '?'; $('[data-pwarn]').hidden = !t; if (t) $('[data-pwarn]').textContent = `${t.name} wears ${n} too.`; };
      el.addEventListener('input', e => { warn(); if (e.target.dataset.pf) sayDraw(); });
      // How the name gets said: the phone reads it, spelled the coach's way if need be, or the coach's own voice.
      let rec = null, busy = '', go = 0; const A = AN(), kidNow = () => ({ name: val('name') || 'the player’s name', number: val('number'), say: val('say'), rec: nm.rec, test: true }), word = (q, t) => { const z = $(`${q} span`); if (z) z.textContent = t; }, note = t => { $('[data-saynote]').textContent = t || ''; };
      const sayDraw = () => { $('[data-saywords]').innerHTML = nm.rec ? '<b>Your recording</b> plays for this player.' : `Says <b>“${esc(A.words(kidNow()))}”</b>`; $('[data-saybox]').hidden = !!nm.rec; $('[data-sayoff]').hidden = !nm.rec; word('[data-sayhear]', busy === 'hear' ? 'Stop' : 'Hear it'); word('[data-sayrec]', busy === 'rec' ? 'Stop recording' : nm.rec ? 'Record again' : 'Record it'); const r = $('[data-sayrec]'); if (r) r.classList.toggle('oaRecOn', busy === 'rec'); };
      hushSay = () => { go++; A.stop(); if (rec) { const r = rec; rec = null; r.stop(); } busy = ''; }; sayDraw();
      $('[data-sayhear]').addEventListener('click', async () => { const was = busy; hushSay(); note(); if (was === 'hear') return sayDraw(); const me = go; A.unlock(); busy = 'hear'; sayDraw(); const got = await A.say(kidNow()); if (me !== go) return; busy = ''; sayDraw(); if (got === 'silent') note(A.can() ? 'This phone’s voice didn’t play. You can record the name instead.' : 'This window can’t read names out loud. Open the page in Chrome or Safari.'); });
      const rb = $('[data-sayrec]'); if (rb) rb.addEventListener('click', async () => {
        if (busy === 'rec') { if (rec) rec.stop(); return; }
        hushSay(); const me = go; busy = 'rec'; note('Say it: “Now batting, number ' + (val('number') || '7') + ',” and the name.'); sayDraw();
        try { const r = await A.record(8000); if (me !== go) return r.stop(); rec = r; const got = await r.got; if (me !== go) return; nm.rec = got; note('Got it. Hear it, then save.'); }
        catch (e) { if (me !== go) return; note(e && e.message === 'quiet' ? 'That was too quiet to use. Hold the phone closer and try again.' : 'The microphone didn’t open. Allow it for this page, or open the page in Chrome or Safari.'); }
        rec = null; busy = ''; sayDraw();
      });
      $('[data-sayoff]').addEventListener('click', () => { hushSay(); delete nm.rec; note(); sayDraw(); });
      el.addEventListener('click', e => { const p = e.target.closest('[data-pv]'); if (!p) return; const [k, z] = p.dataset.pv.split('|'); if (k === 'at') v.at = v.at.includes(z) ? v.at.filter(q => q !== z) : v.at.concat(z); else v[k] = v[k] === z ? '' : z; el.querySelectorAll('[data-pv]').forEach(q => { const [a, c] = q.dataset.pv.split('|'); q.setAttribute('aria-pressed', a === 'at' ? v.at.includes(c) : v[a] === c); }); });
      const save = async (btn, change, said, kid) => { hushSay(); const w = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…'; try { await x.saveRoster(change); await saveName(String(kid ? kid.id : pid), !kid); } catch (e) { btn.disabled = false; btn.textContent = w; $('[data-perr]').textContent = e.why || 'That didn’t save. Check your signal and try again.'; return; } close(); window.showToast(said, 'info'); draw(); };
      $('[data-psave]').addEventListener('click', e => {
        const kid = { id: was ? was.id : window.uid('r'), name: val('name'), number: val('number'), position: v.at.join(' / '), batsThrows: v.bats || v.throws ? `${v.bats || '?'}/${v.throws || '?'}` : '' };
        save(e.target, l => { const got = putKid(l, kid); if (got.miss) throw Object.assign(new Error(got.miss), { why: got.miss }); return got.list; }, was ? `${kid.name} is saved.` : `${kid.name} is on the team, last in the batting order.`, kid);
      });
      const so = $('[data-psong]'); if (so) so.addEventListener('click', () => { close(); setTimeout(() => songSheet(x, pid, draw), 0); });
      const saveName = async (id, gone) => { nm.say = val('say'); if (!nm.say) delete nm.say; if (!gone && JSON.stringify(nm) === nm0) return; const v2 = !gone && (nm.say || nm.rec) ? nm : null; if (gone && nm0 === '{}') return; await window.dbPut(`gameDay/${x.team}/names/${id}`, v2); if (v2) b.names[id] = v2; else delete b.names[id]; };
      const off = $('[data-poff]'); if (off) off.addEventListener('click', e => {
        if (Object.values(b.games).some(g => g.st === 'live' && (g.order || []).map(String).includes(pid))) { $('[data-perr]').textContent = `${was.name} is in the game going on now. End it first.`; return; }
        if (!off.dataset.sure) { off.dataset.sure = '1'; off.classList.add('oaSure'); off.textContent = `Yes, take ${was.name} off the team`; return; }
        save(off, l => l.filter(p => String(p.id) !== pid), `${was.name} is off the team.`);
      });
    }, () => hushSay());
  }
  function songSheet(x, pid, draw) {
    const kid = x.roster.find(p => String(p.id) === pid); if (!kid) return;
    x.sheet(`<div class="ssSheetTop"><h2>${esc(kid.name)}’s song</h2><button class="ssX" data-close aria-label="Close">×</button></div><div data-sfhost></div>`, (el, close) => window.SongForm.mount(el.querySelector('[data-sfhost]'), { team: x.team, pid, coach: true, done: song => { GD().of(x.team).songs[pid] = song; close(); window.showToast(`${song.title} is ${kid.name}’s song.`, 'info'); draw(); } }), () => { GD().stopSong(true); draw(); });
  }
  // The coach's look at what a family fills in. It works: what they send lands in songs to OK.
  function familySheet(x, draw) {
    x.sheet(`<div class="ssSheetTop"><h2>What families see</h2><button class="ssX" data-close aria-label="Close">×</button></div><p class="ssMuted">Numbers only, no names. What they send waits here for your OK.</p><div data-sfhost></div>`, (el, close) => window.SongForm.mount(el.querySelector('[data-sfhost]'), { team: x.team, roster: x.roster, done: (ask, pid, rid) => { GD().of(x.team).asks[rid] = ask; close(); window.showToast('Sent. It’s at the top, waiting for your OK.', 'info'); draw(); window.scrollTo(0, 0); } }), () => { GD().stopSong(true); draw(); });
  }
  // No, with a word for the family about why.
  function noSheet(x, r, settle) {
    const why = ['Needs the clean version', 'Somebody else has it', 'Too long before it gets going'];
    x.sheet(`<div class="ssSheetTop"><h2>Not this one?</h2><button class="ssX" data-close aria-label="Close">×</button></div><p class="ssMuted">Tell the family why, so the next one works.</p><div class="oaPills oaWhy">${why.map(w => `<button type="button" class="oaPill" data-why="${esc(w)}" aria-pressed="false">${esc(w)}</button>`).join('')}</div><label class="ssLabel" for="oaNote">Or in your words</label><input id="oaNote" class="ssInput" maxlength="120"><div class="ssSheetBtns"><button class="ssBtn ssWide" data-send>Send it back</button></div>`, (el, close) => {
      const note = el.querySelector('#oaNote');
      el.querySelectorAll('[data-why]').forEach(b => b.addEventListener('click', () => { note.value = b.dataset.why; el.querySelectorAll('[data-why]').forEach(z => z.setAttribute('aria-pressed', z === b)); }));
      el.querySelector('[data-send]').addEventListener('click', () => { close(); settle(r.rid, false, note.value.trim()); });
    });
  }
  function wire(app, x, draw) {
    const on = (sel, fn) => app.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b))), b = GD().of(x.team);
    on('[data-oaside]', e => { side = e.dataset.oaside; x.go('team'); });
    on('[data-oadir]', e => x.directions(e.dataset.oadir));
    on('[data-oaorder]', () => GD().orderSheet(draw));
    on('[data-oares]', e => gameSheet(x, e.dataset.oares, draw));
    on('.oaPlayer [data-gdplay]', e => GD().play(x.team, e.dataset.gdplay, b.songs[e.dataset.gdplay], x.roster.find(p => String(p.id) === e.dataset.gdplay)));
    on('[data-oaask]', e => GD().play(x.team, 'ask' + e.dataset.oaask, b.asks[e.dataset.oaask]));
    const settle = async (rid, ok, note) => {
      const r = b.asks[rid]; if (!r) return;
      const song = Object.assign({}, r, { at: new Date().toISOString(), rid }); ['st', 'note', 'by', 'decidedAt', 'pid'].forEach(k => delete song[k]);
      const up = { [`teams/${x.team}/songRequests/${rid}/st`]: ok ? 'approved' : 'declined', [`teams/${x.team}/songRequests/${rid}/decidedAt`]: new Date().toISOString() };
      if (ok) up[`teams/${x.team}/walkupSongs/${r.pid}`] = song; else if (note) up[`teams/${x.team}/songRequests/${rid}/note`] = note;
      try { await window.dbUpdate(up); } catch (e) { window.showToast('That didn’t save. Try again.'); return; }
      r.st = ok ? 'approved' : 'declined'; if (ok) b.songs[r.pid] = song; GD().stopSong(true);
      window.showToast(ok ? `${r.title} is their song now.` : 'Told the family to pick another.', 'info'); draw();
    };
    on('[data-oaok]', e => settle(e.dataset.oaok, true)); on('[data-oano]', e => noSheet(x, Object.assign({ rid: e.dataset.oano }, b.asks[e.dataset.oano]), settle));
    on('[data-oaedit]', e => playerSheet(x, e.dataset.oaedit, draw)); on('[data-oasong]', e => songSheet(x, e.dataset.oasong, draw)); on('[data-oafam]', () => familySheet(x, draw));
    if (window.FieldParks) window.FieldParks.wake(app.querySelector('.oaGame .fpPic'));
  }
  window.OneApp = { load, home, team, wire, side: s => { if (s) side = s; return side; }, standings, _test: { divKey, putKid } };
})();
