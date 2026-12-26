/* ============================================================
   Roster -- name / number / position / bats-throws / an optional
   parent email, and deliberately nothing more beyond those five. No
   DOB, no address, no height or weight, no birthplace -- same
   privacy posture as the lybs-reporting dashboard's registration
   data (see that repo's CLAUDE.md): this app stores nothing else
   that would need to be scrubbed before the repo or database could
   be shown to anyone outside the team.

   The email field is a later, narrow exception to what used to be an
   unqualified "no contact info" rule here -- see lybs-reporting's
   CLAUDE.md, "Contacts Carve-Out" section, for the one sanctioned
   pipe it can arrive through (that repo's publish_contacts.py, never
   committed anywhere, reviewed by a human before it's sent). A coach
   can also just type it in directly. Either way it is the one piece
   of real contact info this app stores, it exists only to pre-fill
   a parent invite (see js/team-access.js) so a coach doesn't have to
   retype an email they already have on file, and it deliberately
   never appears in the roster's rows or sheet below --
   only in renderForm(), while a coach is actively editing that one
   player's entry.

   Table layout is modeled on ESPN/MLB.com roster pages (# / Name /
   Pos / B-T, small avatar per row), minus the columns that don't
   belong on a youth roster -- those sites show age, height, weight,
   birthplace; none of that is appropriate here. The avatar is a
   plain jersey-number badge, not a photo. The one photo this app
   handles is a Steele Cards card photo (js/card-photos.js): sent to
   the league board for approval, never shown on this table, and
   once approved readable only by this team and the board.

   Pulling this straight from Crossbar (macleague.org's registration
   platform) or GameChanger instead of typing it in by hand isn't
   possible today -- neither has ever offered a public API, and
   Crossbar's own registration export carries no roster-vs-team
   assignment info even for the people running the league (see
   lybs-reporting's CLAUDE.md, a sibling project that hits the same
   wall with Crossbar's export). GameChanger rosters are gated
   behind that team's own login too (confirmed earlier building the
   History tab: logged-out visitors see generic placeholder names).
   If either platform ever opens a real roster API, this is the one
   place that would change -- everything downstream already reads
   through getPlayers()/renderTable(), not the storage shape.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> players[]
  // No committed seed for a new team, on purpose: a roster is real kids'
  // names, so it only ever lives in the database, written by a coach here or
  // by scripts/sync-roster-from-dashboard.mjs.
  const ensureLoaded = window.ListSync.loader(cache, t => window.teamPath(t, 'roster'), window.ListSync.cleanList); // see js/list-sync.js
  async function putPlayers(teamId, list) {
    await window.dbPut(window.teamPath(teamId, 'roster'), list);
    cache[teamId] = list;
  }
  window.Roster = {
    ensureLoaded,
    getPlayers(teamId) {
      return (cache[teamId] || []).slice().sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));
    },
    // Nothing changes on this phone until the save worked, so a second tap on
    // Save after "couldn't save" can't add the same kid twice.
    async savePlayer(teamId, player) {
      const list = (cache[teamId] || []).slice();
      const idx = player.id ? list.findIndex(p => p.id === player.id) : -1;
      if (idx === -1) { player.id = player.id || uid('r'); list.push(player); }
      else list[idx] = player;
      await putPlayers(teamId, list);
      return player;
    },
    async deletePlayer(teamId, id) {
      await putPlayers(teamId, (cache[teamId] || []).filter(p => p.id !== id));
    },

    // A plain table, for History's read-only archived rosters.
    renderTable(players, opts) {
      opts = opts || {};
      // Extra columns after B/T: opts.extraCell/extraHead (one column, the
      // original shape) and/or opts.extraCols [{ head, cell(p) }].
      const cols = (opts.extraCell ? [{ head: opts.extraHead, cell: opts.extraCell }] : []).concat(opts.extraCols || []);
      const rows = players.map(p => `
        <tr class="${opts.canEdit ? 'rosterTableEditable' : ''}" data-id="${escapeHtml(p.id || '')}">
          <td class="rosterAvatarCell"><div class="rosterAvatar">${escapeHtml(p.number || '?')}</div></td>
          <td class="rosterTableName">${escapeHtml(p.name || '')}</td>
          <td>${escapeHtml(p.position || '—')}</td>
          <td class="numCell">${escapeHtml(p.batsThrows || '—')}</td>
          ${cols.map(c => `<td class="rosterExtraCell">${c.cell(p)}</td>`).join('')}
        </tr>`).join('') || `<tr><td colspan="${4 + cols.length}"><div class="emptyState">No players yet.</div></td></tr>`;
      return `
        <div class="rosterTableWrap">
          <table class="rosterTable">
            <thead><tr><th></th><th>Name</th><th>Pos</th><th class="numCell">B/T</th>${cols.map(c => `<th>${escapeHtml(c.head || '')}</th>`).join('')}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    },

    // The Roster tab: one row a player, and everything about them in the
    // slide-up sheet (js/event-sheet.js). opts: canEdit, topHtml (something
    // waiting on the coach), bottomHtml, cells: [{head, html(p)}] and
    // wireCells(el) for their buttons, onAdd, onEdit(id).
    render(teamId, containerEl, opts) {
      opts = opts || {};
      const ES = window.EventSheet, players = window.Roster.getPlayers(teamId);
      const facts = p => [p.position, p.batsThrows].filter(Boolean).join(' · ');
      containerEl.innerHTML = `
        ${opts.topHtml || ''}
        ${ES.label(players.length ? `${players.length} player${players.length === 1 ? '' : 's'}` : 'Roster', opts.canEdit ? '<button type="button" class="evPill evPillMain" id="addPlayerBtn">+ Add player</button>' : '')}
        ${ES.list(players.map(p => `<button type="button" class="evRow rosterRow" data-id="${escapeHtml(p.id || '')}"><span class="rosterAvatar" aria-hidden="true">${escapeHtml(p.number || '?')}</span><span class="evMain"><b class="evTitle">${escapeHtml(p.name || '')}</b><span class="evTime">${p.number ? `<span class="srOnly">Number ${escapeHtml(p.number)}. </span>` : ''}${escapeHtml(facts(p))}</span></span><span class="evGo" aria-hidden="true"></span></button>`)) || '<div class="emptyState">No players yet.</div>'}
        ${opts.bottomHtml || ''}`;
      const addBtn = containerEl.querySelector('#addPlayerBtn');
      if (addBtn) addBtn.addEventListener('click', () => opts.onAdd && opts.onAdd());
      containerEl.querySelectorAll('.rosterRow').forEach(row => row.addEventListener('click', () => {
        const p = players.find(x => String(x.id || '') === row.dataset.id); if (!p) return;
        const cells = (opts.cells || []).map(c => ({ head: c.head, html: c.html(p) })).filter(c => c.html);
        ES.open({
          kind: p.number ? `Number ${p.number}` : 'Player', title: p.name || 'Player',
          extra: `<div class="evWhoRow"><b>Position</b><span>${escapeHtml(p.position || '—')}</span></div><div class="evWhoRow"><b>Bats, throws</b><span>${escapeHtml(p.batsThrows || '—')}</span></div>
            ${cells.map(c => `<div class="evWhoRow rosterCell"><b>${escapeHtml(c.head)}</b><span>${c.html}</span></div>`).join('')}`,
          buttons: opts.canEdit ? ['<button type="button" class="evBtn evBtnMain" data-player-edit>Edit player and notes</button>'] : [],
        }, (el, close) => {
          if (opts.wireCells) opts.wireCells(el);
          const edit = el.querySelector('[data-player-edit]');
          if (edit) edit.addEventListener('click', () => close(() => opts.onEdit && opts.onEdit(p.id)));
        });
      }));
    },

    // opts.teamId is only used to mount Benchmarks and Coach's Notes below
    // the form (see js/player-benchmarks.js, js/coach-notes.js) -- optional,
    // and both skipped entirely for a brand-new player (no id yet to attach
    // either one to).
    renderForm(player, containerEl, opts) {
      opts = opts || {};
      containerEl.innerHTML = `
        <div class="detailCard">
          <label>Name <span style="font-size:11px;color:var(--text2);font-weight:400;">(first name + last initial -- what Stats Import matches a GameChanger export against)</span>
            <input id="fName" value="${escapeHtml(player.name || '')}" placeholder="e.g. Jake T"></label>
          <label>Number<input id="fNumber" value="${escapeHtml(player.number || '')}"></label>
          <label>Position<input id="fPosition" value="${escapeHtml(player.position || '')}" placeholder="e.g. SS, 2B, P/OF"></label>
          <label>Bats/Throws<input id="fBT" value="${escapeHtml(player.batsThrows || '')}" placeholder="e.g. R/R, L/L, S/R"></label>
          <label>Parent email <span style="font-size:11px;color:var(--text2);font-weight:400;">(optional -- for invites only, never shown on the roster list)</span>
            <input id="fEmail" type="email" value="${escapeHtml(player.email || '')}" placeholder="parent@example.com"></label>
          <div class="detailActions">
            <button class="btn" id="saveBtn">Save</button>
            <button class="btn btnGhost" id="cancelBtn">Cancel</button>
            ${player.id && opts.onDelete ? '<button class="btn btnDanger" id="deleteBtn">Delete</button>' : ''}
          </div>
          <div id="formErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
        </div>
        ${player.id && opts.teamId ? '<div id="rfBenchmarksSlot"></div>' : ''}
        ${player.id && opts.teamId ? '<div id="rfNotesSlot"></div>' : ''}`;
      containerEl.querySelector('#saveBtn').addEventListener('click', btnEvt => {
        const updated = Object.assign({}, player, {
          name: containerEl.querySelector('#fName').value.trim(),
          number: containerEl.querySelector('#fNumber').value.trim(),
          position: containerEl.querySelector('#fPosition').value.trim(),
          batsThrows: containerEl.querySelector('#fBT').value.trim(),
          email: containerEl.querySelector('#fEmail').value.trim(),
        });
        const err = containerEl.querySelector('#formErr');
        if (!updated.name) { err.textContent = 'Type the player’s name first.'; containerEl.querySelector('#fName').focus(); return; }
        // Two kids who both read "Jake T" would share one set of pitch counts and stats.
        const short = n => (window.StatsImport ? window.StatsImport.toFirstLastInitial(n) : String(n || '')).toLowerCase();
        const twin = opts.teamId && window.Roster.getPlayers(opts.teamId).find(p => p.id !== player.id && short(p.name) === short(updated.name) && String(p.name).trim().toLowerCase() === updated.name.toLowerCase());
        if (twin) { err.textContent = `${twin.name} is already on the roster. If this is a different player, add another letter of the last name so their pitch counts and stats don’t mix.`; return; }
        err.textContent = '';
        if (opts.onSave) withBusyButton(btnEvt.target, 'Saving...', () => opts.onSave(updated));
      });
      containerEl.querySelector('#cancelBtn').addEventListener('click', () => opts.onCancel && opts.onCancel());
      const deleteBtn = containerEl.querySelector('#deleteBtn');
      if (deleteBtn) deleteBtn.addEventListener('click', () => opts.onDelete(player.id));
      const benchmarksSlot = containerEl.querySelector('#rfBenchmarksSlot');
      if (benchmarksSlot) window.PlayerBenchmarks.render(benchmarksSlot, opts.teamId, player.id);
      const notesSlot = containerEl.querySelector('#rfNotesSlot');
      if (notesSlot) window.CoachNotes.render(notesSlot, opts.teamId, player.id);
    },
  };
})();
