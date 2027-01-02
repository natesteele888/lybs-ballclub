/* ============================================================
   The walk-up song form, for a family or a coach (the one coaches app).
   A family picks their kid's number, a song and where it starts, and the
   coach OKs it on My team. A coach sets a kid's song with no OK needed.

   Families see jersey numbers only, never a name: the league keeps kids'
   names behind sign-in.

   It writes what LYBS Select's form does (js/song-requests.js, which says
   what each field means), so both apps and the same database rules work:
     teams/{team}/songRequests/{rid}   a family's ask, st 'pending'
     teams/{team}/walkupSongs/{pid}    the kid's song, coaches only
     songFiles/{team}/{id}             a file, as base64
     walkupLibrary/{id}                the league's songs (tune: one of the
                                       test copy's made-up ones)

   SongForm.mount(host, o)  o: {team, teamName, roster, songs, pid?, coach?, done}
   SongForm.page(app, team, teamName)  the whole page a family gets
   SongForm.getFile(path)   a song file, straight from the database
   SongForm._test
   Styles: css/one-app.css, 6.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s)), GD = () => window.GameDay, MAX = 7 * 1024 * 1024;
  const clock = s => { s = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const tidy = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n || 120);
  const link = t => { try { const u = new URL(String(t || '').trim()); return /^https?:$/.test(u.protocol) && u.href.length <= 500 ? u.href : ''; } catch (e) { return ''; } };
  const list = v => (Array.isArray(v) ? v : Object.values(v || {})).filter(Boolean);
  // What gets saved, or the one thing still missing.
  function build(s, lib) {
    if (!s.pid) return { miss: 'Tap your player’s number first.', at: 'who' };
    const r = { pid: String(s.pid), kind: s.kind, start: Math.round(Number(s.start) || 0), at: new Date().toISOString() };
    if (s.kind === 'library') { const l = lib[s.lib]; if (!l) return { miss: 'Pick a song first.', at: 'song' }; r.title = tidy(l.title); if (l.tune === undefined) r.lib = s.lib; else { r.kind = 'demo'; r.tune = l.tune; r.secs = 15; } }
    else if (s.kind === 'upload') { if (!s.file) return { miss: 'Choose a song file first.', at: 'song' }; r.title = tidy(s.file.name.replace(/\.[a-z0-9]{2,4}$/i, '')) || 'Uploaded song'; if (s.says) r.says = true; }
    else { r.link = link(s.link); if (!r.link) return { miss: 'Paste the song’s link first.', at: 'song' }; r.title = tidy(s.title) || 'Song from a link'; }
    return { r };
  }

  /* ---------- files: never through dbGet, whose offline copy would try to keep megabytes ---------- */
  const mock = () => !window.FIREBASE_DB_URL || window.FIREBASE_DB_URL === 'MOCK', kept = {}; // kept: the test copy's, until it reloads
  async function getFile(path) {
    if (mock()) return kept[path] || window.dbGet(path);
    const res = await fetch(await window.firebaseAuthed(`${window.FIREBASE_DB_URL}/${path}.json`)); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json();
  }
  async function putFile(path, rec) {
    if (mock()) { kept[path] = rec; return; }
    const res = await fetch(await window.firebaseAuthed(`${window.FIREBASE_DB_URL}/${path}.json`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) }); if (!res.ok) throw new Error('HTTP ' + res.status);
  }
  const base64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => no(r.error); r.readAsDataURL(f); });

  /* ---------- what this phone asked for ---------- */
  const askKey = t => `lybsSongAsks:${t}`;
  const asked = t => { try { return JSON.parse(localStorage.getItem(askKey(t)) || '[]'); } catch (e) { return []; } };
  const remember = (t, rid) => { try { localStorage.setItem(askKey(t), JSON.stringify([rid].concat(asked(t)).slice(0, 8))); } catch (e) {} };

  const bars = Array.from({ length: 56 }, (_, i) => 22 + Math.round(Math.abs(Math.sin(i * 1.7) * 46 + Math.sin(i * .63) * 30)));
  async function mount(host, o) {
    const lib = (await window.dbGet('walkupLibrary').catch(() => null)) || {}, ids = Object.keys(lib).sort((a, b) => String(lib[a].title).localeCompare(String(lib[b].title)));
    const s = { pid: o.pid ? String(o.pid) : '', kind: ids.length ? 'library' : 'upload', lib: '', file: null, link: '', title: '', start: 0, max: 60, by: '', find: '' };
    const kids = list(o.roster).slice().sort((a, b) => (Number(a.number) || 999) - (Number(b.number) || 999));
    const step = (n, title, id, inner) => `<section class="sfStep" data-sfstep="${id}"><h2><i>${n}</i>${title}</h2>${inner}</section>`;
    const kindBtn = (k, l) => `<button type="button" class="oaSeg ${s.kind === k ? 'oaSegOn' : ''}" data-sfkind="${k}" aria-pressed="${s.kind === k}">${l}</button>`;
    const songsHtml = () => { const q = s.find.toLowerCase(), show = ids.filter(id => !q || String(lib[id].title).toLowerCase().includes(q)); return show.map(id => { const on = s.lib === id, pl = GD().playing() === 'sf' + id; return `<div class="sfSong sfC${ids.indexOf(id) % 6} ${on ? 'sfOn' : ''}"><button type="button" class="sfPick" data-sflib="${esc(id)}" aria-pressed="${on}"><b>${esc(lib[id].title)}</b><small>${on ? 'Picked' : 'Pick it'}</small></button><button type="button" class="sfPlay" data-sfplay="${esc(id)}" aria-label="${pl ? 'Stop' : 'Listen to'} ${esc(lib[id].title)}">${GD().icon(pl ? 'stop' : 'play')}</button></div>`; }).join('') || '<p class="ssMuted">No song by that name. Try your own file.</p>'; };
    const pane = () => s.kind === 'library' ? `${ids.length > 12 ? `<input class="ssInput" data-sffind placeholder="Find a song" aria-label="Find a song" value="${esc(s.find)}">` : ''}<div class="sfSongs">${songsHtml()}</div>`
      : s.kind === 'upload' ? `<label class="sfDrop ${s.file ? 'sfHas' : ''}">${GD().icon('music')}<b>${s.file ? esc(s.file.name) : 'Choose a song file'}</b><span>${s.file ? 'Tap to pick another' : 'MP3, M4A or WAV, up to 7 MB'}</span><input type="file" accept="audio/*" data-sffile></label><label class="sfSays"><input type="checkbox" data-sfsays ${s.says ? 'checked' : ''}><span>It already says the player’s name, so skip the announcer</span></label>${window.__TEST_COPY__ ? '<p class="ssMuted ssSmall">In this test copy a file stays on your phone and only until the page reloads.</p>' : ''}`
      : `<label class="ssLabel" for="sfLink">Link to the song</label><input id="sfLink" class="ssInput" type="url" inputmode="url" data-sflink placeholder="From YouTube, Spotify or Apple Music" value="${esc(s.link)}"><label class="ssLabel" for="sfTitle">Song name</label><input id="sfTitle" class="ssInput" maxlength="120" data-sftitle placeholder="Artist, song" value="${esc(s.title)}"><p class="ssMuted ssSmall">A link opens in its own app, so it can’t play from the batting order. A league song or a file can.</p>`;
    const startHtml = () => `<div class="sfWave" aria-hidden="true">${bars.map((h, i) => { const t = i / bars.length * s.max; return `<i class="${t >= s.start && t < s.start + 15 ? 'sfIn' : ''}" style="height:${h}%"></i>`; }).join('')}</div><input type="range" min="0" max="${s.max}" step="1" value="${s.start}" data-sfstart aria-label="Start the song at"><div class="sfStartRow"><b data-sfclock>${clock(s.start)}</b><span>It plays about 15 seconds from here.</span>${s.kind === 'link' ? '' : `<button type="button" class="evPill" data-sfhear>${GD().icon(GD().playing() === 'sfhear' ? 'stop' : 'play')}${GD().playing() === 'sfhear' ? 'Stop' : 'Hear it'}</button>`}</div>`;
    let n = 1;
    host.innerHTML = `<div class="sfForm">${o.pid ? '' : step(n++, 'Who’s it for?', 'who', `<p class="ssMuted">Tap your player’s number.</p><div class="sfNums">${kids.map(k => `<button type="button" data-sfpid="${esc(k.id)}" aria-pressed="false">${esc(k.number || '?')}</button>`).join('') || '<p class="ssMuted">No players listed yet. Check back after the coach adds them.</p>'}</div>`)}
      ${step(n++, 'Pick the song', 'song', `<div class="oaSegs sfKinds" role="group" aria-label="Where the song comes from">${ids.length ? kindBtn('library', 'League songs') : ''}${kindBtn('upload', 'Your file')}${kindBtn('link', 'A link')}</div><div data-sfpane></div>`)}
      ${step(n++, 'Where does it start?', 'start', '<div data-sfstartbox></div>')}
      ${o.coach ? '' : step(n++, 'Who’s asking?', 'by', '<label class="ssSr" for="sfBy">Your name</label><input id="sfBy" class="ssInput" maxlength="60" data-sfby placeholder="Your name, so the coach knows">')}
      <p class="sfErr" role="alert" data-sferr></p><button type="button" class="ssBtn ssWide oaGold sfSend" data-sfsend>${o.coach ? 'Set this song' : 'Send it to the coach'}</button>${o.coach ? '' : '<p class="ssMuted ssSmall sfFoot">Keep it clean. The coach OKs every song before it plays.</p>'}</div>`;
    const $ = q => host.querySelector(q), draw = () => { $('[data-sfpane]').innerHTML = pane(); host.querySelectorAll('[data-sfkind]').forEach(b => { const on = b.dataset.sfkind === s.kind; b.classList.toggle('oaSegOn', on); b.setAttribute('aria-pressed', on); }); drawStart(); }, drawStart = () => { $('[data-sfstartbox]').innerHTML = startHtml(); };
    const songNow = () => { const l = lib[s.lib]; if (s.kind === 'library' && l) return l.tune === undefined ? { kind: 'library', lib: s.lib, start: s.start, secs: 15, title: l.title } : { kind: 'demo', tune: l.tune, start: s.start, secs: 15, title: l.title }; if (s.kind === 'upload' && s.file) return { kind: 'upload', rec: s.file, start: s.start, secs: 15, title: s.file.name }; return null; };
    const hush = () => GD().stopSong(true);
    GD().painter(() => { if (host.isConnected) { const y = window.scrollY; if (s.kind === 'library') { const g = $('.sfSongs'); if (g) g.innerHTML = songsHtml(); } drawStart(); window.scrollTo(0, y); } });
    host.addEventListener('click', async e => {
      const q = a => { const b = e.target.closest(`[data-${a}]`); return b && host.contains(b) ? b : null; }; let b;
      if ((b = q('sfpid'))) { s.pid = b.dataset.sfpid; host.querySelectorAll('[data-sfpid]').forEach(z => z.setAttribute('aria-pressed', z === b)); $('[data-sferr]').textContent = ''; return; }
      if ((b = q('sfkind'))) { hush(); s.kind = b.dataset.sfkind; s.start = 0; s.max = 60; draw(); return; }
      if ((b = q('sfplay'))) { const l = lib[b.dataset.sfplay]; GD().play(o.team, 'sf' + b.dataset.sfplay, l.tune === undefined ? { kind: 'library', lib: b.dataset.sfplay, secs: 15, title: l.title } : { kind: 'demo', tune: l.tune, secs: 15, title: l.title }); return; }
      if ((b = q('sflib'))) { s.lib = b.dataset.sflib; $('[data-sferr]').textContent = ''; draw(); return; }
      if (q('sfhear')) { const song = songNow(); if (!song) { $('[data-sferr]').textContent = 'Pick a song first.'; return; } GD().play(o.team, 'sfhear', song); return; }
      if ((b = q('sfsend'))) send(b);
    });
    host.addEventListener('input', e => {
      const t = e.target, d = t.dataset;
      if ('sfstart' in d) { s.start = Number(t.value); $('[data-sfclock]').textContent = clock(s.start); host.querySelectorAll('.sfWave i').forEach((z, i) => { const at = i / bars.length * s.max; z.classList.toggle('sfIn', at >= s.start && at < s.start + 15); }); }
      if ('sflink' in d) s.link = t.value; if ('sftitle' in d) s.title = t.value; if ('sfby' in d) s.by = t.value;
      if ('sffind' in d) { s.find = t.value; $('.sfSongs').innerHTML = songsHtml(); }
    });
    host.addEventListener('change', async e => {
      if ('sfsays' in e.target.dataset) { s.says = e.target.checked; return; }
      if ('sfstart' in e.target.dataset) { if (GD().playing() === 'sfhear') { hush(); GD().play(o.team, 'sfhear', songNow()); } return; }
      if (!('sffile' in e.target.dataset)) return;
      const f = e.target.files[0], err = $('[data-sferr]'); if (!f) return;
      if (f.size > MAX) { err.textContent = 'That file is over 7 MB. Try a shorter clip or an MP3.'; return; }
      if (f.type && !/^audio\//.test(f.type)) { err.textContent = 'That isn’t a song file. Try an MP3, M4A or WAV.'; return; }
      err.textContent = ''; s.file = { type: f.type || 'audio/mpeg', name: f.name.slice(0, 120), size: f.size, data: await base64(f) }; s.start = 0;
      const a = new Audio(), u = URL.createObjectURL(f), ok = () => { URL.revokeObjectURL(u); if (host.isConnected) draw(); };
      a.onloadedmetadata = () => { if (isFinite(a.duration)) s.max = Math.max(1, Math.floor(a.duration - 5)); ok(); }; a.onerror = ok; a.src = u;
    });
    async function send(btn) {
      const got = build(s, lib); if (got.miss) { $('[data-sferr]').textContent = got.miss; const at = $(`[data-sfstep="${got.at}"]`); if (at) at.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      const r = got.r, rid = window.uid('sr'), word = btn.textContent; btn.disabled = true; btn.textContent = o.coach ? 'Saving…' : 'Sending…'; hush();
      try {
        if (r.kind === 'upload') { r.file = window.uid('sf'); await putFile(`songFiles/${o.team}/${r.file}`, s.file); }
        if (o.coach) { const song = Object.assign({}, r, { rid }); delete song.pid; await window.dbPut(`teams/${o.team}/walkupSongs/${r.pid}`, song); if (o.done) o.done(song, r.pid); return; }
        const ask = Object.assign({ st: 'pending', by: tidy(s.by, 60) || 'A family' }, r); await window.dbPut(`teams/${o.team}/songRequests/${rid}`, ask); remember(o.team, rid); if (o.done) o.done(ask, r.pid, rid);
      } catch (e) { btn.disabled = false; btn.textContent = word; $('[data-sferr]').textContent = 'That didn’t go through. Check your signal and try again.'; }
    }
    draw();
  }

  /* ---------- the page a family gets ---------- */
  async function page(app, team, teamName) {
    const base = `teams/${team}`, load = async () => { const [ro, asks] = await Promise.all([window.dbGet(`${base}/roster`).catch(() => null), window.dbGet(`${base}/songRequests`).catch(() => null)]); return { roster: list(ro).filter(p => p.name), asks: asks || {} }; };
    let { roster, asks } = await load();
    const num = pid => (roster.find(p => String(p.id) === String(pid)) || {}).number || '?';
    const SAY = { pending: ['Waiting on the coach', 'sfWait'], approved: ['The coach said yes', 'sfYes'], declined: ['Pick another one', 'sfNo'] };
    const mine = () => { const l = asked(team).filter(r => asks[r]); return l.length ? `<section class="sfStep sfMine"><h2>Your songs</h2>${l.map(r => { const a = asks[r], [w, c] = SAY[a.st] || SAY.pending; return `<div class="sfAsk"><i class="gdNum">${esc(num(a.pid))}</i><div><b>${esc(a.title)}</b>${a.note ? `<span>“${esc(a.note)}”</span>` : ''}</div><em class="${c}">${w}</em></div>`; }).join('')}</section>` : ''; };
    const shell = inner => { app.className = 'sfApp'; app.innerHTML = `<header class="sfTop"><img src="assets/images/lybs-icon.png" alt="" width="62" height="62"><div><p>${esc(teamName)}</p><h1>Walk-up songs</h1></div></header><main class="ssMain sfMain">${inner}</main>`; };
    function form() { shell(`<div data-sfhost></div>${mine()}`); window.scrollTo(0, 0); return mount(app.querySelector('[data-sfhost]'), { team, teamName, roster, done: sent }); }
    async function sent(ask) {
      ({ roster, asks } = await load());
      shell(`<section class="gdDone gdWon sfSent"><div class="gdConf" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><b>It’s in!</b><p>${esc(ask.title)} for number ${esc(num(ask.pid))} went to the coach. Until they OK it, any song you had stays.</p><div class="ssBtnRow"><button type="button" class="ssBtn" data-sfagain>Ask for another song</button></div></section>${mine()}`);
      app.querySelector('[data-sfagain]').addEventListener('click', form); window.scrollTo(0, 0);
    }
    return form();
  }
  window.SongForm = { mount, page, getFile, _test: { build, clock, link } };
})();
