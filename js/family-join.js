/* ============================================================
   Family join -- a family gets into their team the way GameChanger
   does it: sign in with Google, type the team code, wait for the
   coach (or the board) to say yes. Then they're in, as 'parent'.

   Two halves:

   1. Login screen (showOnLogin): a Google-signed-in person with no
      team yet types the team code. The code is looked up at
      joinCodes/{CODE} (one exact key; nobody can list the codes) to
      find the team, and a request goes to joinRequests/{teamId}/{uid}
      {name, email, player, note, code, st:'pending', at}. The database
      rule only takes a request whose code really is that team's code,
      from the signed-in account itself (database.rules.json). The
      page then says "waiting for the coach", and checks again on
      every open.

   2. Team Access tab (renderCoachPanel): the team's code (make one,
      show it, change it), and the waiting families with Let in /
      Not now. Let in writes access/{teamId}/{uid} = 'parent' and
      removes the request in one update; the rule only allows that
      while the request is pending, and only for this team's coach or
      the board. Not now marks it declined with an optional reason,
      which the family sees next time they open the app.

   The team code is NOT the old shared login code in js/team-registry.js
   (that one lets anyone holding it straight in, no approval). This one
   only ever opens a request. Codes: 6 letters/digits, no look-alikes
   (no 0/O, 1/I/L). The team's current code is kept at
   joinCodesByTeam/{teamId} so its coach and the board can see it.

   No player data is stored here beyond what the family types as
   "Your player's first name" to help the coach recognize them, and
   that is only ever readable by this team's coach and the board.
   ============================================================ */
(function () {
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const esc = s => window.escapeHtml(s == null ? '' : String(s));

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  function makeCode(rand) {
    rand = rand || Math.random;
    let c = '';
    for (let i = 0; i < 6; i++) c += ALPHABET[Math.floor(rand() * ALPHABET.length)];
    return c;
  }
  function validCode(c) { return new RegExp(`^[${ALPHABET}]{6}$`).test(c); }
  function requestRecord(user, code, player, note, now) {
    const rec = {
      name: String((user && user.name) || '').trim().slice(0, 60) || 'A family',
      email: String((user && user.email) || '').trim().slice(0, 120),
      code, st: 'pending', at: now,
    };
    const p = String(player || '').trim().slice(0, 60), n = String(note || '').trim().slice(0, 160);
    if (p) rec.player = p;
    if (n) rec.note = n;
    return rec;
  }
  // Let in: one update, grant + request gone.
  function approveUpdates(teamId, uid) {
    return { [`access/${teamId}/${uid}`]: 'parent', [`joinRequests/${teamId}/${uid}`]: null };
  }
  function pendingList(reqs) {
    return Object.keys(reqs || {}).map(uid => Object.assign({ uid }, reqs[uid]))
      .filter(r => r.st === 'pending').sort((a, b) => (a.at || 0) - (b.at || 0));
  }

  function knownTeamIds() { return Object.keys((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {}); }
  async function teamLabel(teamId, token) {
    // The team's own page can't be read until they're let in, so use the name the app ships with.
    const known = ((window.TEAM_REGISTRY && window.TEAM_REGISTRY.teams) || {})[teamId];
    if (known) return known.shortName || known.name;
    try {
      const c = window.TeamConfig && await window.TeamConfig.peek(teamId, token);
      return (c && (c.shortName || c.name)) || teamId;
    } catch (e) { return teamId; }
  }

  // Any request this account already has, on any team (newest first).
  async function myRequests(uid, token) {
    const ids = knownTeamIds();
    const got = await Promise.all(ids.map(t => window.dbGet(`joinRequests/${t}/${uid}`, token).catch(() => null)));
    return ids.map((teamId, i) => got[i] && Object.assign({ teamId }, got[i])).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
  }

  /* ---------- 1. login screen ---------- */
  // Returns true once it has drawn something (it always does when the
  // slot exists): the join form, or "waiting on the coach".
  async function showOnLogin(user, token, slotEl) {
    const slot = slotEl || document.getElementById('familyJoinSlot');
    if (!slot) return false;
    const reqs = await myRequests(user.uid, token).catch(() => []);
    const said = reqs.find(r => r.st === 'declined');
    let waitingTeam = (reqs.find(r => r.st === 'pending') || {}).teamId || '';

    async function draw() {
      if (waitingTeam) {
        const name = await teamLabel(waitingTeam, token);
        slot.innerHTML = `
          <div class="familyJoinCard" role="status">
            <div class="familyJoinTitle">Waiting on the coach</div>
            <p>You asked to join <b>${esc(name)}</b> as ${esc(user.email)}. Once the coach or the league board lets you in, this page opens your team.</p>
            <div class="familyJoinRow">
              <button class="btn" id="fjCheck" type="button">Check again</button>
              <button class="btn btnGhost" id="fjOther" type="button">Use a different code</button>
            </div>
          </div>`;
        slot.querySelector('#fjCheck').onclick = () => window.AccessControl.handleSignedInUser(user);
        slot.querySelector('#fjOther').onclick = () => { waitingTeam = ''; draw(); };
        return;
      }
      slot.innerHTML = `
        <div class="familyJoinCard">
          <div class="familyJoinTitle">Join your team</div>
          ${said ? `<p class="familyJoinNote">The coach didn't let this account in yet${said.why ? `: “${esc(said.why)}”` : '.'} Check the code with your coach and try again.</p>` : ''}
          <p>Signed in as ${esc(user.email)}. Type the team code your coach gave you, or the fan code a family sent you.</p>
          <input id="fjCode" class="familyJoinCode" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="8" placeholder="Team code" aria-label="Team code">
          <input id="fjPlayer" maxlength="60" placeholder="Your player's first name (helps the coach)" aria-label="Your player's first name">
          <input id="fjNote" maxlength="160" placeholder="Anything the coach should know (optional)" aria-label="Note for the coach">
          <button class="btn" id="fjSend" type="button">Ask to join</button>
          <div class="familyJoinError" id="fjErr" role="alert"></div>
        </div>`;
      const btn = slot.querySelector('#fjSend');
      btn.onclick = async () => {
        const err = slot.querySelector('#fjErr');
        err.textContent = '';
        const code = String(slot.querySelector('#fjCode').value || '').toUpperCase().replace(/[\s-]/g, '');
        // An 8-letter fan code from a family (js/fan-view.js): no coach yes
        // needed, the family's invite is the permission.
        if (window.FanView && window.FanView._test.isFanCode(code)) {
          btn.disabled = true;
          try {
            const why = await window.FanView.join(user, code, token);
            if (why) { err.textContent = why; return; }
            if (!(await window.FanView.openIfFan(user, token))) err.textContent = "Couldn't open the team just now. Try again.";
          } catch (e) { err.textContent = "Couldn't use that code just now. Try again."; }
          finally { btn.disabled = false; }
          return;
        }
        if (!validCode(code)) { err.textContent = 'Team codes are 6 letters and numbers, fan codes 8. Check it with whoever sent it.'; return; }
        btn.disabled = true;
        try {
          const teamId = await window.dbGet(`joinCodes/${code}`, token).catch(() => null);
          if (!teamId || typeof teamId !== 'string') { err.textContent = "That code didn't match a team. Check it with your coach."; return; }
          const rec = requestRecord(user, code, slot.querySelector('#fjPlayer').value, slot.querySelector('#fjNote').value, Date.now());
          await window.dbPut(`joinRequests/${teamId}/${user.uid}`, rec, token);
          waitingTeam = teamId;
          await draw();
        } catch (e) {
          err.textContent = "Couldn't send that just now. Try again.";
        } finally { btn.disabled = false; }
      };
    }
    await draw();
    return true;
  }

  /* ---------- 2. coach / board panel (Team Access tab) ---------- */
  async function renderCoachPanel(el, teamId, opts) {
    opts = opts || {};
    const [code, reqs] = await Promise.all([
      window.dbGet(`joinCodesByTeam/${teamId}`).catch(() => null),
      window.dbGet(`joinRequests/${teamId}`).catch(() => null),
    ]);
    const list = pendingList(reqs);
    el.innerHTML = `
      <div class="sectionLabel">Team code for families</div>
      <div class="detailCard familyCodeCard">
        ${code ? `
          <div class="familyCodeBig" aria-label="Team code">${esc(code)}</div>
          <p class="helpText">Families sign in with Google, type this code, and wait for you to let them in. Sharing it is safe: nobody gets in without your yes.</p>
          <div class="familyJoinRow">
            <button class="btn btnSmall" id="fcCopy" type="button">Copy invite text</button>
            <button class="btn btnSmall btnGhost" id="fcNew" type="button">Change the code</button>
          </div>` : `
          <p class="helpText">No team code yet. Make one, then send it to your families.</p>
          <button class="btn" id="fcNew" type="button">Make a team code</button>`}
      </div>
      <div class="sectionLabel" style="margin-top:16px;">Waiting to join${list.length ? ` (${list.length})` : ''}</div>
      <div class="listBody">${list.length ? list.map(r => `
        <div class="listRow familyReqRow" style="cursor:default;">
          <div class="listRowMain">
            <div class="listRowTitle">${esc(r.name)}${r.player ? ` <span class="familyReqPlayer">for ${esc(r.player)}</span>` : ''}</div>
            <div class="listRowSub">${esc(r.email || '')}${r.note ? ` · “${esc(r.note)}”` : ''}</div>
          </div>
          <div class="familyReqBtns">
            <button class="btn btnSmall" data-fj-ok="${esc(r.uid)}" type="button">Let in</button>
            <button class="btn btnSmall btnGhost" data-fj-no="${esc(r.uid)}" type="button">Not now</button>
          </div>
        </div>`).join('') : '<div class="emptyState">Nobody is waiting.</div>'}</div>`;

    const again = () => renderCoachPanel(el, teamId, opts);
    const newBtn = el.querySelector('#fcNew');
    if (newBtn) newBtn.onclick = async () => {
      if (code && !(await window.confirmModal('Change the team code? The old one stops working for new families. Families already in stay in.'))) return;
      await withBusyButton(newBtn, 'Making...', async () => {
        // A fresh code that isn't taken; three tries is plenty with ~900 million codes.
        let fresh = '';
        for (let i = 0; i < 3 && !fresh; i++) {
          const c = makeCode();
          if (!(await window.dbGet(`joinCodes/${c}`).catch(() => null))) fresh = c;
        }
        if (!fresh) throw new Error('no free code');
        const u = { [`joinCodes/${fresh}`]: teamId, [`joinCodesByTeam/${teamId}`]: fresh };
        if (code) u[`joinCodes/${code}`] = null;
        await window.dbUpdate(u);
      });
      again();
    };
    const copyBtn = el.querySelector('#fcCopy');
    if (copyBtn) copyBtn.onclick = async () => {
      const team = (window.TeamConfig && window.TeamConfig.current() && (window.TeamConfig.current().shortName || window.TeamConfig.current().name)) || 'our team';
      const text = `Join ${team} on the LYBS team app: open ${location.origin}${location.pathname}, sign in with Google, and type the team code ${code}. I'll let you in.`;
      try { await navigator.clipboard.writeText(text); window.showToast('Invite text copied.'); }
      catch (e) { window.openInfoModal ? window.openInfoModal('Invite text', `<p>${esc(text)}</p>`) : window.showToast(text); }
    };
    el.querySelectorAll('[data-fj-ok]').forEach(b => b.addEventListener('click', async () => {
      await withBusyButton(b, 'Letting in...', () => window.dbUpdate(approveUpdates(teamId, b.dataset.fjOk)));
      if (opts.onChange) opts.onChange();
      again();
    }));
    el.querySelectorAll('[data-fj-no]').forEach(b => b.addEventListener('click', async () => {
      const r = list.find(x => x.uid === b.dataset.fjNo);
      const why = window.prompt('Reason the family will see (optional):', '');
      if (why === null) return; // cancelled
      await window.dbPut(`joinRequests/${teamId}/${r.uid}`, Object.assign({}, stripUid(r), { st: 'declined', why: why.slice(0, 120), by: String(opts.name || '').slice(0, 60) }));
      again();
    }));
  }
  function stripUid(r) { const o = Object.assign({}, r); delete o.uid; return o; }
  function withBusyButton(btn, label, fn) {
    if (window.withBusyButton) return window.withBusyButton(btn, label, fn);
    const was = btn.textContent; btn.disabled = true; btn.textContent = label;
    return Promise.resolve(fn()).finally(() => { btn.disabled = false; btn.textContent = was; });
  }

  async function waitingCount(teamId) {
    try { return pendingList(await window.dbGet(`joinRequests/${teamId}`)).length; } catch (e) { return 0; }
  }

  /* ---------- 3. a family already on one team adds another ---------- */
  // A family with players on two teams: same Google account, second code.
  function openAnother() {
    const user = window.googleAuth && window.googleAuth.currentUser();
    if (!user) { window.showToast('Sign in with your own Google account to add another team.'); return; }
    window.openInfoModal('Add another team', '<div id="fjAnotherSlot"></div>');
    showOnLogin(user, null, document.getElementById('fjAnotherSlot'));
  }

  window.FamilyJoin = {
    showOnLogin, renderCoachPanel, waitingCount, openAnother,
    _test: { makeCode, validCode, requestRecord, approveUpdates, pendingList, ALPHABET },
  };
})();
