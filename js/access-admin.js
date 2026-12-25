/* ============================================================
   Access (access.html) -- who can sign in, for the league's access
   admins only (Nathan, Dec 17 2026: "I definitely don't want it to be
   accessible by anybody else ... It should just be like those specific
   emails from the board that can do the access").

   Settings (More on the schedule page) keeps only on/off switches; the
   people, their emails and their access live here. Three lists:
     - Coaches: add a coach by email to a team, see each team's coaches,
       remove one (access/{teamId}/{uid}, invites/, invitesByTeam/).
     - Board members: add by email, remove (boardMembers/{uid},
       invites/{emailKey}/board). Nearly every board member coaches too
       (Nathan, Dec 22), so each board member's row shows the teams they
       coach and has "Coach of a team" to add one, and each coach's row
       says Board or has "Add to the board". Both go through the same
       invites as adding by email: the role starts the next time that
       person opens the schedule, signed in with that email. The rules
       let a person write only the role an invite names for them.
     - Access admins: the short list that can open this page
       (accessAdmins/{emailKey}). An admin can add or remove others,
       never their own row, so nobody locks themselves out by a tap.

   The page hiding itself is only the polite part. database.rules.json
   enforces the same list: only an access admin can read people's emails
   (people/), read or change access/, invites/ and invitesByTeam/
   (a coach still handles families on their own team), or add or remove
   a board member. A board member who isn't on the list gets nothing.

   The first admin goes in from the Firebase console, never from a file
   in this repo (it's public): Realtime Database > accessAdmins > add a
   child whose key is the email with every "." turned into "," and whose
   value is true.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const key = e => window.accessEmailKey(e);
  const unkey = k => String(k || '').replace(/,/g, '.');
  const EMAIL_OK = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120;
  let app, me = null, token = null, data = null;

  function shell(html) {
    app.innerHTML = `<main class="ssSignIn"><img src="assets/images/lybs-icon.png" alt="" class="ssCrest" width="72" height="72">${html}</main>`;
  }
  async function ask(text) {
    if (window.confirmModal) return window.confirmModal(text);
    return window.confirm(text);
  }

  function signInScreen(msg) {
    shell(`<h1>Access</h1>
      <p class="ssLead">For the league’s access admins. Sign in with the email the league has on its admin list.</p>
      <button class="ssBtn ssBtnBig" data-google>Continue with Google</button>
      <p class="ssMuted ssSmall">Signed in on the schedule page with an emailed link? Open this page on that same phone.</p>
      <p class="ssErr" role="alert">${esc(msg || '')}</p>
      <a class="ssLink" href="schedule.html">Back to the schedule</a>`);
    app.querySelector('[data-google]').addEventListener('click', async () => {
      try { const u = await window.googleAuth.signIn(); if (u) enter(u); } catch (e) { signInScreen('Google sign-in didn’t finish.'); }
    });
  }
  function notAdminScreen(user) {
    shell(`<h1>Admins only</h1>
      <p class="ssLead">${esc(user.email || 'This account')} isn’t on the league’s access admin list, so this page stays closed.</p>
      <p class="ssMuted">If that’s a mistake, ask a league admin to add this email.</p>
      <a class="ssBtn ssWide" href="schedule.html">Back to the schedule</a>
      <button class="ssLink" data-signout>Sign out</button>`);
    app.querySelector('[data-signout]').addEventListener('click', async () => { await window.googleAuth.signOut().catch(() => {}); signInScreen(''); });
  }

  async function enter(user) {
    if (!user || !user.email) return signInScreen('');
    app.innerHTML = '<div class="ssLoading">Checking…</div>';
    try { token = await window.googleAuth.getIdToken(); } catch (e) { return signInScreen('Sign in again to continue.'); }
    window.__activeAuthMode = 'google';
    if (!(await window.isAccessAdmin(user.email, token))) return notAdminScreen(user);
    me = user;
    await load();
  }

  const get = p => window.dbGet(p, token).catch(() => null);

  // Every team: the Coaches app's registry plus the teams on the fields.
  async function teamList() {
    const out = {};
    Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {}).forEach(id => { out[id] = window.TEAM_REGISTRY.teams[id].name || id; });
    try {
      const FS = window.FieldSchedule, fs = await FS.api.loadFields();
      const lists = await Promise.all(Object.keys(fs || {}).map(f => get(FS._test.path.teams(f))));
      lists.forEach(l => Object.keys(l || {}).forEach(id => { out[id] = (l[id] && l[id].name) || out[id] || id; }));
    } catch (e) {}
    return out;
  }

  async function load() {
    app.innerHTML = '<div class="ssLoading">Loading…</div>';
    const teams = await teamList(), ids = Object.keys(teams).sort((a, b) => String(teams[a]).localeCompare(String(teams[b])));
    const [board, admins, boardInv, devs, ...perTeam] = await Promise.all([
      get('boardMembers'), get(window.accessAdminPath()), get(window.inviteByTeamPath('board')), get('coachingDirectors'),
      ...ids.flatMap(id => [get(window.accessPath(id)), get(window.inviteByTeamPath(id))]),
    ]);
    const uids = new Set(Object.keys(board || {}).concat(Object.keys(devs || {})));
    ids.forEach((id, i) => Object.keys(perTeam[i * 2] || {}).forEach(u => uids.add(u)));
    const ppl = {};
    await Promise.all([...uids].map(async u => { ppl[u] = (await get(window.personPath(u))) || {}; }));
    data = {
      teams, ids, ppl,
      board: Object.keys(board || {}).filter(u => board[u] === true),
      devs: Object.keys(devs || {}).filter(u => devs[u] === true),
      boardInv: boardInv || {},
      admins: Object.keys(admins || {}).filter(k => admins[k] === true).sort(),
      access: Object.fromEntries(ids.map((id, i) => [id, perTeam[i * 2] || {}])),
      inv: Object.fromEntries(ids.map((id, i) => [id, perTeam[i * 2 + 1] || {}])),
    };
    draw();
  }

  const person = u => { const p = data.ppl[u] || {}; return { name: p.name && p.name !== p.email ? p.name : '', email: p.email || '' }; };
  const waiting = (r, k) => { r = r || {}; const em = r.email || unkey(k); return `<b>${esc(r.name || em)}</b>${r.name ? `<div class="ssMuted ssSmall">${esc(em)}</div>` : ''}`; };
  const who = u => { const p = person(u); return `<b>${esc(p.name || p.email || 'Someone')}</b>${p.name && p.email ? `<div class="ssMuted ssSmall">${esc(p.email)}</div>` : ''}`; };

  function draw() {
    const d = data, myKey = key(me.email);
    const teamOpts = d.ids.map(id => `<option value="${esc(id)}">${esc(d.teams[id])}</option>`).join('');
    const boardPend = Object.keys(d.boardInv);
    d.devs = d.devs || [];
    const boardSet = new Set(d.board), devSet = new Set(d.devs);
    // Development director: posts the weekly coaching focus and sees who opened it.
    const devBtn = u => devSet.has(u) ? '' : `<button class="ssLink" data-add-dev="${esc(u)}">Make development director</button>`;
    // The teams a person coaches, and the ones they will once they sign in.
    const coaching = u => d.ids.filter(id => (d.access[id] || {})[u] === 'coach');
    const coachingSoon = email => { const k = email ? key(email) : ''; return k ? d.ids.filter(id => ((d.inv[id] || {})[k] || {}).role === 'coach') : []; };
    const boardSoon = email => !!(email && d.boardInv[key(email)]);
    const boardRow = u => {
      const p = person(u), now = coaching(u), soon = coachingSoon(p.email).filter(id => !now.includes(id));
      const teamsLine = now.map(id => esc(d.teams[id])).concat(soon.map(id => `${esc(d.teams[id])} (once they sign in)`)).join(', ');
      return `<li class="acRow"><div class="acWho">${who(u)}<div class="ssMuted ssSmall">${teamsLine ? `Coach: ${teamsLine}` : 'Not coaching a team here'}</div></div>
        <div class="acActs">${devBtn(u)}<button class="ssLink" data-rm-board="${esc(u)}">Remove</button></div>
        ${p.email ? `<div class="acCoachAdd"><label class="ssSr" for="acB-${esc(u)}">Coach of a team</label><select id="acB-${esc(u)}" class="ssInput" data-board-team="${esc(u)}"><option value="">Coach of a team…</option>${d.ids.filter(id => !now.includes(id) && !soon.includes(id)).map(id => `<option value="${esc(id)}">${esc(d.teams[id])}</option>`).join('')}</select><button class="ssBtn ssBtnGhost" data-board-coach="${esc(u)}">Add</button></div>` : '<div class="ssMuted ssSmall">No email on file yet, so add their team under Coaches with their email.</div>'}
      </li>`;
    };
    const teamBlocks = d.ids.map(id => {
      const rows = Object.keys(d.access[id]).sort((a, b) => String(d.access[id][a]).localeCompare(String(d.access[id][b])));
      const pend = Object.keys(d.inv[id]);
      if (!rows.length && !pend.length) return '';
      return `<h3 class="ssSubH">${esc(d.teams[id])}</h3><ul class="acList">
        ${rows.map(u => {
          const coach = d.access[id][u] === 'coach', em = person(u).email, onBoard = boardSet.has(u), soon = !onBoard && boardSoon(em);
          const tag = coach ? (onBoard ? 'Coach · Board member' : soon ? 'Coach · Board member once they sign in' : 'Coach') : 'Family';
          const add = coach && !onBoard && !soon && em ? `<button class="ssLink" data-coach-board="${esc(u)}">Add to the board</button>` : '';
          return `<li><div>${who(u)}<div class="ssMuted ssSmall">${tag}${devSet.has(u) ? ' · Development director' : ''}</div></div><div class="acActs">${add}${coach ? devBtn(u) : ''}<button class="ssLink" data-rm-access="${esc(id + '|' + u)}">Remove</button></div></li>`;
        }).join('')}
        ${pend.map(k => `<li><div>${waiting(d.inv[id][k], k)}<div class="ssMuted ssSmall">${(d.inv[id][k] || {}).role === 'coach' ? 'Coach' : 'Family'}, hasn’t signed in yet</div></div><button class="ssLink" data-rm-inv="${esc(id + '|' + k)}">Remove</button></li>`).join('')}
      </ul>`;
    }).join('');
    app.innerHTML = `<main class="acMain">
      <div class="acTop"><a class="ssLink" href="schedule.html">‹ Schedule</a><span class="ssMuted ssSmall">${esc(me.email)}</span></div>
      <h1 class="ssPageH">Access</h1>
      <p class="ssMuted">Only the league’s access admins can open this page or change anything on it.</p>

      <section class="ssCard"><h2>Coaches</h2>
        <p class="ssMuted">Type the coach’s email and pick their team. When they sign in with that email, by the emailed link or Google, they’re in. Nothing is sent to them, so tell them yourself.</p>
        <label class="ssLabel" for="acTeam">Team</label>
        <select id="acTeam" class="ssInput"><option value="">Pick a team</option>${teamOpts}</select>
        <label class="ssLabel" for="acCoach">Coach’s email</label>
        <input id="acCoach" class="ssInput" type="email" autocomplete="off" inputmode="email" maxlength="120" placeholder="coach@example.com">
        <label class="ssLabel" for="acCoachName">Coach’s name <span class="ssMuted">(so others see a name, not an email)</span></label>
        <input id="acCoachName" class="ssInput" autocomplete="off" maxlength="60" placeholder="First and last name">
        <button class="ssBtn ssWide" data-add-coach>Add coach</button>
        ${teamBlocks || '<p class="ssMuted ssSmall">No one has team access yet.</p>'}
      </section>

      <section class="ssCard"><h2>Board members</h2>
        <p class="ssMuted">Board members run the schedule. They can’t see this page or change anyone’s access. A board member who coaches gets a team too, and picks Coach or Board view at the top of the schedule.</p>
        <label class="ssLabel" for="acBoard">Board member’s email</label>
        <input id="acBoard" class="ssInput" type="email" autocomplete="off" inputmode="email" maxlength="120" placeholder="name@example.com">
        <label class="ssLabel" for="acBoardName">Their name</label>
        <input id="acBoardName" class="ssInput" autocomplete="off" maxlength="60" placeholder="First and last name">
        <label class="ssLabel" for="acBoardTeam">Also coaches <span class="ssMuted">(optional)</span></label>
        <select id="acBoardTeam" class="ssInput"><option value="">No team</option>${teamOpts}</select>
        <button class="ssBtn ssWide" data-add-board>Add board member</button>
        <ul class="acList">
          ${d.board.map(boardRow).join('')}
          ${boardPend.map(k => `<li><div>${waiting(d.boardInv[k], k)}<div class="ssMuted ssSmall">Hasn’t signed in yet</div></div><button class="ssLink" data-rm-inv="${esc('board|' + k)}">Remove</button></li>`).join('')}
        </ul>
        ${!d.board.length && !boardPend.length ? '<p class="ssMuted ssSmall">No board members yet.</p>' : ''}
      </section>

      <section class="ssCard"><h2>Development directors</h2>
        <p class="ssMuted">They post the weekly coaching focus to coaches (More &gt; Coaching focus) and see who opened it. Make a board member or coach one with the button next to their name above.</p>
        <ul class="acList">
          ${d.devs.map(u => `<li><div>${who(u)}</div><button class="ssLink" data-rm-dev="${esc(u)}">Remove</button></li>`).join('')}
        </ul>
        ${d.devs.length ? '' : '<p class="ssMuted ssSmall">No development directors yet.</p>'}
      </section>

      <section class="ssCard"><h2>Access admins</h2>
        <p class="ssMuted">The only emails that can open this page. You can add or remove others, but not yourself.</p>
        <label class="ssLabel" for="acAdmin">Admin’s email</label>
        <input id="acAdmin" class="ssInput" type="email" autocomplete="off" inputmode="email" maxlength="120" placeholder="name@example.com">
        <button class="ssBtn ssWide" data-add-admin>Add admin</button>
        <ul class="acList">
          ${d.admins.map(k => `<li><div><b>${esc(unkey(k))}</b>${k === myKey ? '<div class="ssMuted ssSmall">You</div>' : ''}</div>${k === myKey ? '' : `<button class="ssLink" data-rm-admin="${esc(k)}">Remove</button>`}</li>`).join('')}
        </ul>
      </section>
    </main>`;
    wire();
  }

  function on(sel, fn) { app.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b))); }
  function busy(btn, fn) {
    if (btn.disabled) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    return Promise.resolve(fn()).catch(() => window.showToast('That didn’t save.')).finally(() => { btn.disabled = false; btn.textContent = label; });
  }
  const val = id => ((app.querySelector('#' + id) || {}).value || '').trim();
  // name: what the admin typed, used only if the person's own sign-in has none.
  const invite = (where, email, role, name) => {
    const k = key(email), rec = { teamId: where, role, email, ...(name ? { name: name.slice(0, 60) } : {}), invitedByName: me.name || me.email || '', createdAt: Date.now() };
    return window.dbUpdate({ [window.invitePath(k, where)]: rec, [window.inviteByTeamPath(where, k)]: rec }, token);
  };

  // Taking someone off also takes back an invite still waiting for them
  // (added twice, or one that wasn't cleared). Left behind, it would let
  // them straight back in the next time they open the schedule.
  const dropInvite = (where, email) => { const k = email ? key(email) : ''; return k ? { [window.invitePath(k, where)]: null, [window.inviteByTeamPath(where, k)]: null } : {}; };

  function wire() {
    const d = data;
    on('[data-add-coach]', b => busy(b, async () => {
      const team = val('acTeam'), email = val('acCoach');
      if (!team) return window.showToast('Pick the coach’s team.');
      if (!EMAIL_OK(email)) return window.showToast('That email doesn’t look right.');
      const already = Object.keys(d.access[team] || {}).find(u => d.access[team][u] === 'coach' && key(person(u).email) === key(email));
      if (already) return window.showToast(`${email} already coaches ${d.teams[team] || team}.`, 'info');
      await invite(team, email, 'coach', val('acCoachName'));
      window.showToast(`Added. When ${email} signs in, they’re a coach of ${d.teams[team] || team}.`, 'info');
      await load();
    }));
    on('[data-add-board]', b => busy(b, async () => {
      const email = val('acBoard'), team = val('acBoardTeam');
      if (!EMAIL_OK(email)) return window.showToast('That email doesn’t look right.');
      const also = team ? ` and a coach of ${d.teams[team] || team}` : '';
      if (!(await ask(`Make ${email} a board member${also}? They can run the schedule, but not change anyone’s access.`))) return;
      await invite('board', email, 'board', val('acBoardName'));
      if (team) await invite(team, email, 'coach', val('acBoardName'));
      window.showToast(`Added. ${email} is on the board${also} once they sign in.`, 'info');
      await load();
    }));
    // A board member who coaches: give them a team.
    on('[data-board-coach]', b => busy(b, async () => {
      const uid = b.dataset.boardCoach, p = person(uid), sel = app.querySelector(`[data-board-team="${uid}"]`), team = sel ? sel.value : '';
      if (!team) return window.showToast('Pick their team.');
      if (!EMAIL_OK(p.email)) return window.showToast('There’s no email on file for them.');
      await invite(team, p.email, 'coach');
      window.showToast(`Added. ${p.name || p.email} coaches ${d.teams[team] || team} the next time they open the schedule.`, 'info');
      await load();
    }));
    // A coach who's on the board too.
    on('[data-coach-board]', b => busy(b, async () => {
      const uid = b.dataset.coachBoard, p = person(uid);
      if (!EMAIL_OK(p.email)) return window.showToast('There’s no email on file for them.');
      if (!(await ask(`Add ${p.name || p.email} to the board? They can run the schedule, but not change anyone’s access.`))) return;
      await invite('board', p.email, 'board');
      window.showToast(`Added. ${p.name || p.email} is on the board the next time they open the schedule.`, 'info');
      await load();
    }));
    on('[data-add-admin]', b => busy(b, async () => {
      const email = val('acAdmin');
      if (!EMAIL_OK(email)) return window.showToast('That email doesn’t look right.');
      if (!(await ask(`Make ${email} an access admin? They’ll be able to see everyone’s email here and change who has access.`))) return;
      await window.dbPut(window.accessAdminPath(key(email)), true, token);
      await load();
    }));
    on('[data-rm-access]', b => busy(b, async () => {
      const [team, uid] = b.dataset.rmAccess.split('|'), p = person(uid);
      if (!(await ask(`Take ${p.name || p.email || 'this person'} off ${d.teams[team] || team}?`))) return;
      await window.dbUpdate(Object.assign({ [window.accessPath(team, uid)]: null }, dropInvite(team, p.email)), token);
      await load();
    }));
    on('[data-rm-inv]', b => busy(b, async () => {
      const [where, k] = b.dataset.rmInv.split('|');
      await window.dbUpdate({ [window.invitePath(k, where)]: null, [window.inviteByTeamPath(where, k)]: null }, token);
      await load();
    }));
    on('[data-rm-board]', b => busy(b, async () => {
      const uid = b.dataset.rmBoard, p = person(uid);
      if (!(await ask(`Take ${p.name || p.email || 'this person'} off the board?`))) return;
      await window.dbUpdate(Object.assign({ [window.boardMemberPath(uid)]: null }, dropInvite('board', p.email)), token);
      await load();
    }));
    on('[data-add-dev]', b => busy(b, async () => {
      const uid = b.dataset.addDev, p = person(uid);
      if (!(await ask(`Make ${p.name || p.email || 'this person'} a development director? They can post the weekly coaching focus to coaches and see who opened it.`))) return;
      await window.dbPut(`coachingDirectors/${uid}`, true, token);
      window.showToast(`${p.name || p.email || 'They'} can post the coaching focus the next time they open the app.`, 'info');
      await load();
    }));
    on('[data-rm-dev]', b => busy(b, async () => {
      const uid = b.dataset.rmDev, p = person(uid);
      if (!(await ask(`Take ${p.name || p.email || 'this person'} off development directors?`))) return;
      await window.dbPut(`coachingDirectors/${uid}`, null, token);
      await load();
    }));
    on('[data-rm-admin]', b => busy(b, async () => {
      const k = b.dataset.rmAdmin;
      if (!(await ask(`Take ${unkey(k)} off the access admin list?`))) return;
      await window.dbPut(window.accessAdminPath(k), null, token);
      await load();
    }));
  }

  function boot() {
    app = document.getElementById('app');
    if (!window.googleAuth) return signInScreen('Sign-in isn’t available here.');
    window.googleAuth.onReady(user => { if (user) enter(user).catch(() => signInScreen('Something went wrong. Try again.')); else signInScreen(''); });
  }
  window.AccessAdmin = { _draw: () => draw(), _setData: (d, m) => { data = d; me = m; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
