/* ============================================================
   Families in the one coaches app: they sign in, and see only their own
   kid's walk-up song (Nathan, Jan 2 2027: "Have them sign in").

   It's the parent sign-in LYBS Team already had (js/simple-schedule.js: the
   team code, Google, ask to join, the coach lets you in), with one
   difference. That one gives a parent access/{team}, which opens the team's
   whole page: every kid's name, the lineup, the field schedule. Here the
   coach's yes ties the family to one kid and opens nothing else, so a family
   never reads teams/{team} or fieldSched's bookings.

   Google sign-in only, on purpose: the league's free plan sends 5 sign-in
   emails a day, and those are for coaches.

     joinRequests/{team}/{uid}         the ask, as before; note is "#11", for is
                                       'songs' so it can't open the whole team
     teamFamilies/{team}/{uid}         {name, player, kids: {pid: {player, num}}}
     familySongs/{team}/{uid}/{rid}    a family's song asks, st 'pending'
     walkupLibrary                     the league's songs

   The rules are in database.rules.json on this branch, not live yet
   (tests/family-songs-rules.emulator.mjs, scripts/one-app-test/README.md).

   FamilySongs.signIn(ui, code, msg)   what a family sees first
   FamilySongs.open(ui, user, o)       signed in: join, wait, or their kid
   FamilySongs.load(team)              the coach's side
   FamilySongs.waiting / wire / sheet / dropKid
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s)), SF = () => window.SongForm;
  const tidy = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n || 60), low = s => tidy(s).toLowerCase(), first = s => low(s).split(' ')[0];
  const digits = s => String(s || '').replace(/\D/g, '').slice(0, 3);
  const get = p => window.dbGet(p).catch(() => null);
  const fam = (t, u) => `teamFamilies/${t}/${u}`, asksAt = (t, u) => `familySongs/${t}/${u}`, joinAt = (t, u) => `joinRequests/${t}/${u}`;

  /* ---------- a family ---------- */
  function signIn(ui, code, msg) {
    ui.screen(`<h1>Walk-up songs</h1><p class="ssLead">Pick the song that plays when your player comes up to bat.</p>
      <label class="ssLabel" for="ssJoin">Team code</label><input id="ssJoin" class="ssInput ssCodeInput" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC234" value="${esc(code || '')}">
      <p class="ssMuted ssSmall">It’s in the link or message from your coach.</p>
      <button class="ssBtn ssBtnBig" data-fsgo>Continue with Google</button><p class="ssErr" role="alert">${esc(msg || '')}</p>
      <details class="ssMore"><summary>No Google account?</summary><p class="ssMuted">You can make a free one with the email address you already use, even if it isn’t Gmail. On Google’s sign-in page, tap Create account.</p></details>
      <button class="ssLink" data-fscoach>I’m a coach</button>`);
    const box = ui.app().querySelector('#ssJoin');
    ui.on('[data-fsgo]', () => { const c = ui.cleanCode(box.value); if (!ui.codeOk(c)) return signIn(ui, box.value, 'The team code is six letters and numbers, like ABC234.'); ui.keepCode(c); ui.google(); });
    ui.on('[data-fscoach]', () => { ui.keepCode(''); ui.coach(); });
  }
  // o: {ids, teams: {id: name}, code}
  async function open(ui, user, o) {
    const nm = id => o.teams[id] || id, mine = await Promise.all(o.ids.map(id => get(fam(id, user.uid)))), kids = [];
    mine.forEach((f, i) => Object.keys((f && f.kids) || {}).forEach(pid => kids.push(Object.assign({ team: o.ids[i], teamName: nm(o.ids[i]), pid, by: f.name }, f.kids[pid]))));
    const st = { ui, user, o, kids, nm };
    if (o.code) { const t = await get(`joinCodes/${o.code}`); if (!t) { ui.keepCode(''); return codeScreen(st, 'That team code didn’t work. Check it with your coach.'); } return join(st, t, o.code); }
    if (kids.length) return page(st, 0);
    const asked = await Promise.all(o.ids.map(id => get(joinAt(id, user.uid)))), i = asked.findIndex(r => r && r.st);
    return i < 0 ? codeScreen(st) : wait(st, o.ids[i], asked[i]);
  }
  const foot = st => `<p class="ssMuted ssSmall fsFoot">Signed in as ${esc(st.user.email || st.user.name || '')}. <button class="ssLink" data-signout>Sign out</button></p>`;
  function codeScreen(st, msg) {
    const { ui } = st;
    ui.screen(`<h1>Your team code</h1><p class="ssLead">Type the code your coach gave you.</p><label class="ssLabel" for="ssJoin">Team code</label><input id="ssJoin" class="ssInput ssCodeInput" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC234"><button class="ssBtn ssBtnBig" data-fsgo>Continue</button><p class="ssErr" role="alert">${esc(msg || '')}</p>${st.kids.length ? '<button class="ssLink" data-fsback>Back</button>' : '<p class="ssMuted ssSmall">Coaches: ask the league to add this email to your team, then open this page again.</p>'}${foot(st)}`);
    ui.on('[data-fsgo]', () => { const c = ui.cleanCode(ui.app().querySelector('#ssJoin').value); if (!ui.codeOk(c)) return codeScreen(st, 'It’s six letters and numbers, like ABC234.'); return open(ui, st.user, Object.assign({}, st.o, { code: c })); });
    ui.on('[data-fsback]', () => page(st, 0)); ui.on('[data-signout]', ui.signOut);
  }
  async function join(st, team, code, msg) {
    const { ui, user } = st, was = await get(joinAt(team, user.uid)); if (was && was.st === 'pending') { ui.keepCode(''); return wait(st, team, was); }
    ui.screen(`<h1>Who’s your player?</h1><p class="ssLead">The coach of <b>${esc(st.nm(team))}</b> checks this, then opens your player’s page.</p>
      <div class="oaFields fsWho"><label>Number<input class="ssInput" data-fs="num" inputmode="numeric" maxlength="3" autocomplete="off"></label><label>Player’s first name<input class="ssInput" data-fs="player" maxlength="40" autocomplete="off" autocapitalize="words"></label></div>
      <label class="ssLabel" for="fsName">Your name</label><input id="fsName" class="ssInput" data-fs="name" maxlength="60" autocomplete="name" value="${esc(/@/.test(user.name || '') ? '' : user.name || '')}">
      <button class="ssBtn ssBtnBig" data-fsgo>Ask the coach</button><p class="ssErr" role="alert">${esc(msg || '')}</p><p class="ssMuted ssSmall">You’ll see your own player and nobody else’s.</p>${foot(st)}`);
    const v = k => tidy(ui.app().querySelector(`[data-fs="${k}"]`).value);
    ui.on('[data-signout]', ui.signOut);
    ui.on('[data-fsgo]', async b => {
      const err = ui.app().querySelector('.ssErr'), player = v('player').split(' ')[0].slice(0, 40), num = digits(v('num')), name = v('name');
      if (!player) { err.textContent = 'Type your player’s first name.'; return; } if (!name) { err.textContent = 'Type your name, so the coach knows who’s asking.'; return; }
      const rec = { name, email: tidy(user.email, 120), code, st: 'pending', at: Date.now(), rel: 'parent', for: 'songs', player }; if (num) rec.note = `#${num}`;
      b.disabled = true; try { await window.dbPut(joinAt(team, user.uid), rec); } catch (e) { b.disabled = false; err.textContent = 'That didn’t go through. Check your signal and try again.'; return; }
      ui.keepCode(''); wait(st, team, rec);
    });
  }
  let timer = 0;
  function wait(st, team, rec) {
    const { ui } = st, no = rec.st === 'declined', again = () => open(ui, st.user, Object.assign({}, st.o, { code: '' }));
    ui.screen(`<h1>${no ? 'Not let in yet' : 'Almost in'}</h1><p class="ssLead">${no ? `The coach of <b>${esc(st.nm(team))}</b> didn’t match you to a player${rec.why ? `: “${esc(rec.why)}”` : '.'} Talk to the coach, then ask again.` : `The coach of <b>${esc(st.nm(team))}</b> has to say yes to <b>${esc(rec.player || 'your player')}</b>. This page opens by itself when they do.`}</p>
      ${window.__TEST_COPY__ && !no ? '<p class="ssMuted">In this test copy, pick Minors coach at the top, tap My team, and let them in. Then come back to this family.</p>' : ''}
      <button class="ssBtn ssBtnBig" data-fsgo>${no ? 'Ask again' : 'Check again'}</button>${st.kids.length ? '<button class="ssLink" data-fsback>Back to my player</button>' : ''}${foot(st)}`);
    ui.on('[data-signout]', ui.signOut); ui.on('[data-fsback]', () => page(st, 0));
    ui.on('[data-fsgo]', async () => { if (no) { await window.dbPut(joinAt(team, st.user.uid), null).catch(() => {}); return codeScreen(st); } again(); });
    clearTimeout(timer); if (no) return;
    const btn = ui.app().querySelector('[data-fsgo]'), look = async () => { if (!btn.isConnected) return; if (await get(fam(team, st.user.uid))) return again(); timer = setTimeout(look, 20000); }; timer = setTimeout(look, 20000);
  }
  // One kid's page. It reads this family's own asks and the league's songs.
  const SAY = { pending: ['Waiting on the coach', 'sfWait'], approved: ['The coach said yes', 'sfYes'], declined: ['Pick another one', 'sfNo'] };
  async function page(st, at, sent) {
    clearTimeout(timer); const { ui, kids, user } = st, k = kids[at], app = ui.app(), all = (await get(asksAt(k.team, user.uid))) || {};
    const mine = Object.keys(all).map(rid => Object.assign({ rid }, all[rid])).filter(a => String(a.pid) === String(k.pid)).sort((a, b) => String(b.at).localeCompare(String(a.at))), now = mine.find(a => a.st === 'approved');
    const asks = mine.length ? `<section class="sfStep sfMine"><h2>${esc(k.player)}’s songs</h2>${mine.slice(0, 5).map(a => { const [w, c] = a === now ? ['Plays at the plate', 'sfYes'] : a.st === 'approved' ? ['Had it before', 'sfWait'] : SAY[a.st] || SAY.pending; return `<div class="sfAsk"><div><b>${esc(a.title)}</b>${a.note ? `<span>“${esc(a.note)}”</span>` : ''}</div><em class="${c}">${w}</em></div>`; }).join('')}</section>` : '';
    ui.clear(); app.className = 'sfApp';
    app.innerHTML = `<header class="sfTop"><b class="fsNum">${esc(k.num || '?')}</b><div><p>${esc(k.teamName)}</p><h1>${esc(k.player)}’s walk-up song</h1></div></header><main class="ssMain sfMain">
      ${kids.length > 1 ? `<div class="oaSegs fsKids">${kids.map((z, i) => `<button type="button" class="oaSeg ${i === at ? 'oaSegOn' : ''}" data-fskid="${i}" aria-pressed="${i === at}">${esc(z.player)}</button>`).join('')}</div>` : ''}
      ${sent ? `<section class="gdDone gdWon sfSent"><div class="gdConf" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><b>It’s in!</b><p>${esc(sent.title)} went to the coach. Until they OK it, ${now ? `${esc(now.title)} still plays` : 'nothing changes'}.</p><div class="ssBtnRow"><button type="button" class="ssBtn" data-fsmore>Ask for another song</button></div></section>${asks}` : `${asks}<div data-sfhost></div>`}
      <div class="fsEnd"><button class="ssBtn ssBtnGhost ssWide" data-fsadd>Add another player</button>${foot(st)}</div></main>`;
    window.scrollTo(0, 0); ui.on('[data-signout]', ui.signOut); ui.on('[data-fsadd]', () => codeScreen(st)); ui.on('[data-fsmore]', () => page(st, at)); ui.on('[data-fskid]', b => page(st, Number(b.dataset.fskid)));
    if (!sent) await SF().mount(app.querySelector('[data-sfhost]'), { team: k.team, pid: k.pid, by: k.by || user.name, askAt: rid => `${asksAt(k.team, user.uid)}/${rid}`, done: ask => page(st, at, ask) });
  }

  /* ---------- the coach ---------- */
  let side = { team: '', fams: {} };
  async function load(team) { side = { team, fams: team ? (await get(`teamFamilies/${team}`)) || {} : {} }; }
  const inNow = () => Object.keys(side.fams).flatMap(uid => Object.keys(side.fams[uid].kids || {}).map(pid => ({ uid, pid, name: side.fams[uid].name || 'A family' })));
  // The kid they most likely mean: the number and the name, then a number or a name only one kid has.
  function guess(r, roster) {
    const n = digits(r.note), f = first(r.player), by = t => { const l = roster.filter(t); return l.length === 1 ? l[0] : null; }, num = p => n && digits(p.number) === n, nam = p => f && first(p.name) === f;
    return by(p => num(p) && nam(p)) || (n && roster.some(num) ? null : by(nam)) || null;
  }
  const waiting = x => x.joins.length ? `<section class="oaAsk fsWait"><h2>Families to let in</h2>${x.joins.map(r => { const g = guess(r, x.roster); return `<div class="fsReq"><p><b>${esc(r.name)}</b> says they’re with <b>${esc(r.player || 'a player')}${digits(r.note) ? `, number ${digits(r.note)}` : ''}</b><span>${esc(r.email)}</span></p><select class="ssInput" data-fspick="${esc(r.uid)}" aria-label="Which player is theirs"><option value="">Pick their player</option>${x.roster.map(p => `<option value="${esc(p.id)}" ${g && g.id === p.id ? 'selected' : ''}>#${esc(p.number || '?')} ${esc(p.name)}</option>`).join('')}</select><div class="ssBtnRow"><button type="button" class="ssBtn" data-fsin="${esc(r.uid)}">Let in</button><button type="button" class="ssBtn ssBtnGhost" data-fsno="${esc(r.uid)}">Not now</button></div></div>`; }).join('')}<p class="ssMuted ssSmall">Let in people you know. They’ll see this one player and nobody else.</p></section>` : '';
  function wire(app, x, draw) {
    const on = (q, fn) => app.querySelectorAll(q).forEach(b => b.addEventListener('click', () => fn(b))), req = uid => x.joins.find(r => r.uid === uid);
    const go = async (b, up, said) => { b.disabled = true; try { await window.dbUpdate(up); } catch (e) { b.disabled = false; window.showToast('That didn’t go through. Try again.'); return; } window.showToast(said, 'info'); await x.reload(); };
    on('[data-fsin]', b => {
      const r = req(b.dataset.fsin), pick = app.querySelector(`[data-fspick="${b.dataset.fsin}"]`), p = x.roster.find(z => String(z.id) === pick.value); if (!r) return;
      if (!p) { window.showToast('Pick which player is theirs first.'); pick.focus(); return; }
      const at = fam(x.team, r.uid), player = tidy(p.name).split(' ')[0].slice(0, 40), old = side.fams[r.uid], up = { [`${at}/name`]: tidy(r.name), [`${at}/kids/${p.id}`]: { player, num: digits(p.number) }, [joinAt(x.team, r.uid)]: null }; if (!old) up[`${at}/player`] = player;
      go(b, up, `${r.name} can pick ${player}’s song now.`);
    });
    on('[data-fsno]', b => { const r = Object.assign({}, req(b.dataset.fsno), { st: 'declined' }); delete r.uid; go(b, { [joinAt(x.team, b.dataset.fsno)]: r }, 'Not let in. They’ll see that they need to talk to you.'); });
  }
  const dropped = (team, pid) => inNow().filter(f => f.pid === String(pid)).reduce((up, f) => { const only = Object.keys(side.fams[f.uid].kids).length === 1; up[only ? fam(team, f.uid) : `${fam(team, f.uid)}/kids/${pid}`] = null; return up; }, {});
  async function dropKid(team, pid) { const up = dropped(team, pid); if (Object.keys(up).length) await window.dbUpdate(up); }
  // The invite, and who's in.
  function sheet(x, draw) {
    const link = `${location.origin}${location.pathname}?join=${x.teamCode}`, kid = pid => x.roster.find(p => String(p.id) === pid) || {}, now = inNow();
    x.sheet(`<div class="ssSheetTop"><h2>Families</h2><button class="ssX" data-close aria-label="Close">×</button></div>
      <p class="ssMuted">A family signs in with Google, you let them in, and they pick their own player’s song. They never see the roster.</p>
      ${x.teamCode ? `<div class="fsCode"><span>Team code</span><b>${esc(x.teamCode)}</b></div><button type="button" class="ssBtn ssWide" data-fscopy>Copy the invite</button>` : '<button type="button" class="ssBtn ssWide" data-fsnew>Make a team code</button>'}
      <h3 class="oaLab">Families in</h3>${now.map(f => `<div class="fsIn"><i class="gdNum">${esc(kid(f.pid).number || '?')}</i><div><b>${esc(f.name)}</b><span>${esc(kid(f.pid).name || 'A player who left')}</span></div><button type="button" class="ssLink" data-fsout="${esc(`${f.uid}|${f.pid}`)}">Remove</button></div>`).join('') || '<p class="ssMuted">Nobody yet.</p>'}`, (el, close) => {
      const q = s => el.querySelector(s), text = `Pick your player’s walk-up song for ${x.name}. Open ${link} and sign in with Google. If it asks, the team code is ${x.teamCode}.`;
      if (q('[data-fscopy]')) q('[data-fscopy]').addEventListener('click', async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied. Paste it in a text or email'; } catch (er) { const t = document.createElement('textarea'); t.className = 'ssInput'; t.rows = 4; t.readOnly = true; t.value = text; e.target.replaceWith(t); t.select(); } });
      if (q('[data-fsnew]')) q('[data-fsnew]').addEventListener('click', async () => { close(); await x.newCode(); });
      el.querySelectorAll('[data-fsout]').forEach(b => b.addEventListener('click', async () => {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Yes, remove'; b.classList.add('fsSure'); return; }
        const [uid, pid] = b.dataset.fsout.split('|'), only = Object.keys(side.fams[uid].kids).length === 1;
        try { await window.dbPut(only ? fam(x.team, uid) : `${fam(x.team, uid)}/kids/${pid}`, null); } catch (e) { window.showToast('That didn’t save. Try again.'); return; } close(); window.showToast('Removed.', 'info'); x.reload();
      }));
    });
  }
  window.FamilySongs = { signIn, open, load, waiting, wire, sheet, dropKid, families: inNow, _test: { guess } };
})();
