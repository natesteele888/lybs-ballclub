/* ============================================================
   Lineup builder -- a new tool (no equivalent exists in
   lybs-reporting). A saveable batting order, each slot carrying a
   player and their defensive position for that game -- separate
   from the depth chart (which is "who's the best at each spot",
   not "who's playing where today").

   Stored at teams/{teamId}/lineups = [{id, name, date, slots:
   [{playerId, name, position}]}]. Coach-only, same as the rest of
   the Coaching tab. Deliberately not tied to a specific Schedule
   game id -- a coach names/dates lineups freely (e.g. "vs
   Ayer-Shirley 6/15" or just "Default") and can duplicate a past
   one as a starting point rather than this owning game data that
   js/schedule.js already owns.

   createFromOrder() is the one other entry point besides render() --
   js/stats-import.js's "Save as new lineup" button hands it an
   already-sorted array of roster players (its suggested batting
   order, computed from an imported GameChanger stats file) and gets
   back a normal editable lineup, named/dated so it's obvious where
   it came from.
   ============================================================ */
(function () {
  const POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'Bench'];

  // A new batter gets the next spot nobody has yet, then Bench: starting
  // everyone at P left whole lineups of pitchers when a coach missed the box.
  function nextPosition(slots) {
    const used = new Set(slots.map(s => s.position));
    return POSITIONS.find(p => p !== 'DH' && !used.has(p)) || 'Bench';
  }
  // Said under the batting order, never blocked: a coach may mean it.
  function lineupWarning(slots) {
    const twice = key => [...new Set(slots.map(key).filter((v, i, a) => v && a.indexOf(v) !== i))];
    const names = twice(s => s.playerId && s.name), spots = twice(s => (s.playerId && s.position !== 'Bench' ? s.position : null));
    return [names.length ? `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} in the order twice.` : '', spots.length ? `Two players at ${spots.join(', ')}.` : ''].filter(Boolean).join(' ');
  }

  const cache = {}; // teamId -> lineups[]
  const pending = {}; // teamId -> in-flight ensureLineups() promise

  // Caches the in-flight fetch, not just the resolved value -- same reason
  // as js/roster.js's ensureLoaded(): without this, tapping away from this
  // tab and back before the first dbGet resolves starts a second one, and
  // whichever resolves last clobbers cache[teamId] with its own snapshot --
  // silently reverting any edit saved in between.
  async function ensureLineups(teamId) {
    if (cache[teamId]) return cache[teamId];
    if (pending[teamId]) return pending[teamId];
    pending[teamId] = (async () => {
      try {
        const data = await window.dbGet(window.teamPath(teamId, 'lineups'));
        // The database keeps no empty lists, so a lineup saved before any batter
        // was added comes back without slots. That used to break this tab for good.
        cache[teamId] = window.ListSync.fillInner(window.ListSync.cleanList(data), 'slots');
        return cache[teamId];
      } finally {
        delete pending[teamId];
      }
    })();
    return pending[teamId];
  }
  // Takes the current array explicitly, rather than reading it back out of
  // cache, because the list gets reassigned (not just mutated) on delete --
  // see the #luDelete handler below. Updates the cache to match.
  async function saveLineups(teamId, lineups) {
    await window.dbPut(window.teamPath(teamId, 'lineups'), lineups);
    cache[teamId] = window.ListSync.fillInner(lineups, 'slots'); // another coach's may have come in with the save
  }

  // A lineup made for a game day belongs to that game: when the game moves
  // (in LYBS Coaches), the lineup's date goes with it. l.game is the game's
  // id. Only when one game is on that day, so it's never a guess.
  // Returns whether anything changed.
  function tieToGames(lineups, games) {
    let changed = false;
    lineups.forEach(l => {
      const g = l.game && games.find(x => (x.sg || x.id) === l.game || x.id === l.game);
      if (g) { if (g.date && g.date !== l.date) { l.date = g.date; changed = true; } return; }
      if (l.game || !l.date) return;
      const that = games.filter(x => x.date === l.date && !x.gone);
      if (that.length === 1) { l.game = that[0].sg || that[0].id; changed = true; }
    });
    return changed;
  }
  const gamesOf = teamId => (window.Schedule && window.Schedule.getGames ? window.Schedule.getGames(teamId) : []);
  // A date picked by hand means another game, or none.
  function setDate(l, date, teamId) { if (date !== l.date) { l.date = date; delete l.game; } tieToGames([l], gamesOf(teamId)); }

  window.LineupBuilder = {
    _test: { tieToGames, setDate },
    // order: [{playerId, name, ...stats}] -- only roster-matched rows,
    // since a slot can only ever reference a real roster player.
    async createFromOrder(teamId, order) {
      const lineups = await ensureLineups(teamId);
      const today = todayIso();
      const l = {
        id: uid('lu'),
        name: `Suggested order, ${fmtDay(today)}`,
        date: today,
        slots: order.reduce((slots, r) => slots.concat([{ playerId: r.playerId, name: r.name, position: nextPosition(slots) }]), []),
      };
      lineups.unshift(l);
      await saveLineups(teamId, lineups);
      return l;
    },

    async render(containerEl, teamId) {
      let lineups = await ensureLineups(teamId);
      if (tieToGames(lineups, gamesOf(teamId))) window.dbPut(window.teamPath(teamId, 'lineups'), lineups, undefined, { quiet: true }).catch(() => {});
      const roster = window.Roster.getPlayers(teamId);
      let view = { mode: 'list' };
      // #luNew below adds the new lineup to `lineups` immediately (so the
      // edit screen has something to point at) but doesn't persist it --
      // that used to only happen implicitly, the first time something saved
      // it. #luBack saved unconditionally, so backing out of a lineup with
      // no name and no batter actually picked still wrote a real "Untitled
      // lineup" record with no way to tell it apart from one meant to be
      // kept (confirmed live: tap +New lineup, add a batter row, leave it
      // unassigned, tap back -- a stray record is left behind every time).
      // This tracks which ids are still in that pre-first-save state so
      // Back can discard them instead, without changing how Back already
      // behaves for a lineup that has real content or was saved before.
      const unsavedIds = new Set();

      const vs = l => { const g = l.game && gamesOf(teamId).find(x => (x.sg || x.id) === l.game || x.id === l.game); return g ? ` ${g.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(g.opponent || 'TBD')}` : ''; };
      function listHtml() {
        const rows = lineups.map(l => `
          <div class="listRow" data-id="${escapeHtml(l.id)}">
            <div class="listRowMain">
              <div class="listRowTitle">${escapeHtml(l.name || 'Untitled lineup')}</div>
              <div class="listRowSub">${escapeHtml(fmtDay(l.date))}${vs(l)} &middot; ${l.slots.length} batter${l.slots.length === 1 ? '' : 's'}</div>
            </div>
          </div>`).join('');
        return `
          <div class="drillHero">
            <div class="drillHeroTitle">Lineups</div>
            <div class="drillHeroSub">Batting order &amp; defensive positions, saved per game.</div>
          </div>
          <button class="btn" id="luNew" style="width:100%;margin-bottom:14px;">+ New lineup</button>
          <div class="listBody">${rows || '<div class="emptyState">No lineups saved yet.</div>'}</div>`;
      }

      function slotRow(slot, i, total) {
        const matched = slot.playerId && roster.some(p => p.id === slot.playerId);
        const removedOpt = slot.playerId && !matched
          ? `<option value="${escapeHtml(slot.playerId)}" selected>${escapeHtml(slot.name || 'Unknown')} (removed)</option>` : '';
        const playerOpts = removedOpt + roster.map(p => `<option value="${escapeHtml(p.id)}" ${slot.playerId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
        const posOpts = POSITIONS.map(p => `<option value="${p}" ${slot.position === p ? 'selected' : ''}>${p}</option>`).join('');
        return `
          <div class="lineupSlot">
            <div class="lineupSlotNum">${i + 1}</div>
            <select class="lineupSlotSelect" data-player="${i}">
              <option value="">Choose player...</option>
              ${playerOpts}
            </select>
            <select class="lineupSlotSelect lineupPosSelect" data-pos="${i}">${posOpts}</select>
            <div class="depthRowActions">
              <button class="btn btnTiny" data-slotup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up">↑</button>
              <button class="btn btnTiny" data-slotdown="${i}" ${i === total - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down">↓</button>
              <button class="btn btnTiny" data-slotremove="${i}" aria-label="Remove player" title="Remove player">&times;</button>
            </div>
          </div>`;
      }

      // Plain-text batting order for texting/pasting elsewhere -- only
      // slots with a player actually picked, same "don't show a blank
      // name" rule the roster/position dropdowns already follow. Re-resolves
      // each slot's name against the live roster by playerId rather than
      // trusting the slot's own stored `name` -- that field is only ever
      // (re)written when a coach actively re-picks that slot's player, so a
      // roster name correction made afterward would otherwise still go out
      // in the shared text, even though the on-screen edit dropdown (which
      // always renders from the live roster) shows the corrected name.
      function shareText(l) {
        const lines = l.slots.filter(s => s.name).map((s, i) => {
          const p = s.playerId && roster.find(r => r.id === s.playerId);
          const name = p ? p.name : s.name;
          return `${i + 1}. ${name}${s.position ? ' - ' + s.position : ''}`;
        });
        const header = [l.name || 'Lineup', fmtDay(l.date)].filter(Boolean).join(' -- ');
        return [header, ...lines].join('\n');
      }

      function editHtml(l) {
        return `
          <div class="sectionHeader">
            <button class="btn btnGhost btnSmall" id="luBack">&larr; Lineups</button>
            <div class="recordLine">Editing lineup</div>
          </div>
          <label class="drillFieldLabel">Name
            <input class="drillFreeInput" id="luName" value="${escapeHtml(l.name || '')}" placeholder="e.g. vs Ayer-Shirley 6/15">
          </label>
          <label class="drillFieldLabel" style="margin-top:10px;">Date
            <input class="drillFreeInput" id="luDate" type="date" value="${escapeHtml(l.date || '')}">
          </label>
          <div class="sectionLabel" style="margin-top:16px;">Batting order</div>
          <div id="luSlots">${l.slots.map((s, i) => slotRow(s, i, l.slots.length)).join('') || '<div class="emptyState">No batters yet.</div>'}</div>
          <div class="helpText" id="luWarn" style="color:var(--gold);">${escapeHtml(lineupWarning(l.slots))}</div>
          <button class="btn btnGhost" id="luAddSlot" style="width:100%;margin-top:10px;">+ Add batter</button>
          <div class="sectionHeader" style="margin-top:16px;">
            <button class="btn" id="luSave">Save lineup</button>
            <button class="btn btnGhost" id="luShare">Share</button>
            <button class="btn btnDanger" id="luDelete">Delete</button>
          </div>
          <div class="helpText" id="luShareMsg" style="min-height:16px;"></div>`;
      }

      function refresh() {
        if (view.mode === 'list') {
          containerEl.innerHTML = listHtml();
          containerEl.querySelector('#luNew').addEventListener('click', () => {
            const l = { id: uid('lu'), name: '', date: todayIso(), slots: [] };
            lineups.unshift(l);
            unsavedIds.add(l.id);
            view = { mode: 'edit', id: l.id };
            refresh();
          });
          containerEl.querySelectorAll('.listRow').forEach(row => {
            row.addEventListener('click', () => { view = { mode: 'edit', id: row.dataset.id }; refresh(); });
          });
        } else {
          const l = lineups.find(x => x.id === view.id);
          if (!l) { view = { mode: 'list' }; refresh(); return; }
          containerEl.innerHTML = editHtml(l);
          containerEl.querySelector('#luBack').addEventListener('click', async () => {
            l.name = containerEl.querySelector('#luName').value.trim();
            setDate(l, containerEl.querySelector('#luDate').value, teamId);
            const hasContent = l.name || l.slots.some(s => s.playerId);
            if (unsavedIds.has(l.id) && !hasContent) {
              // Must update cache[teamId] too, not just this render's local
              // `lineups` -- #luNew below already spliced the blank draft
              // into that same cached array by reference (lineups.unshift),
              // so filtering only the local variable leaves the cache still
              // holding it. Left uncorrected, the next time this tab opens,
              // ensureLineups() hands back the stale cache with the ghost
              // draft still in it, and any save from that render (even an
              // unrelated edit) persists it to Firestore for real.
              lineups = lineups.filter(x => x.id !== l.id);
              cache[teamId] = lineups;
            } else {
              unsavedIds.delete(l.id);
              await saveLineups(teamId, lineups);
            }
            view = { mode: 'list' }; refresh();
          });
          containerEl.querySelector('#luName').addEventListener('change', e => { l.name = e.target.value.trim(); });
          containerEl.querySelector('#luDate').addEventListener('change', e => { setDate(l, e.target.value, teamId); });
          const warn = () => { containerEl.querySelector('#luWarn').textContent = lineupWarning(l.slots); };
          containerEl.querySelectorAll('[data-player]').forEach(sel => {
            sel.addEventListener('change', () => {
              const i = Number(sel.dataset.player);
              const p = roster.find(r => r.id === sel.value);
              l.slots[i].playerId = sel.value || null;
              l.slots[i].name = p ? p.name : '';
              warn();
            });
          });
          containerEl.querySelectorAll('[data-pos]').forEach(sel => {
            sel.addEventListener('change', () => { l.slots[Number(sel.dataset.pos)].position = sel.value; warn(); });
          });
          containerEl.querySelector('#luAddSlot').addEventListener('click', () => {
            l.slots.push({ playerId: null, name: '', position: nextPosition(l.slots) });
            refresh();
          });
          containerEl.querySelectorAll('[data-slotup]').forEach(btn => {
            btn.addEventListener('click', () => {
              const i = Number(btn.dataset.slotup);
              [l.slots[i - 1], l.slots[i]] = [l.slots[i], l.slots[i - 1]];
              refresh();
            });
          });
          containerEl.querySelectorAll('[data-slotdown]').forEach(btn => {
            btn.addEventListener('click', () => {
              const i = Number(btn.dataset.slotdown);
              [l.slots[i + 1], l.slots[i]] = [l.slots[i], l.slots[i + 1]];
              refresh();
            });
          });
          containerEl.querySelectorAll('[data-slotremove]').forEach(btn => {
            btn.addEventListener('click', () => { l.slots.splice(Number(btn.dataset.slotremove), 1); refresh(); });
          });
          containerEl.querySelector('#luSave').addEventListener('click', async btnEvt => {
            l.name = containerEl.querySelector('#luName').value.trim();
            setDate(l, containerEl.querySelector('#luDate').value, teamId);
            unsavedIds.delete(l.id);
            await withBusyButton(btnEvt.target, 'Saving...', () => saveLineups(teamId, lineups));
            btnEvt.target.textContent = 'Saved!';
            setTimeout(() => refresh(), 500);
          });
          containerEl.querySelector('#luShare').addEventListener('click', async () => {
            const text = shareText(l);
            const msg = containerEl.querySelector('#luShareMsg');
            const say = (t, good) => { msg.textContent = t; msg.style.color = good ? 'var(--status-green)' : 'var(--status-red)'; };
            if (navigator.share) {
              try { await navigator.share({ title: l.name || 'Lineup', text }); return; }
              catch (e) { if (e.name === 'AbortError') return; /* fall through to copy */ }
            }
            try {
              if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); say('Lineup copied.', true); return; }
            } catch (e) { /* fall through */ }
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;top:0;left:-9999px;';
            document.body.appendChild(ta);
            ta.focus(); ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            ta.remove();
            say(ok ? 'Lineup copied.' : 'Could not copy automatically -- select and copy manually.', ok);
          });
          containerEl.querySelector('#luDelete').addEventListener('click', async () => {
            if (!(await confirmModal('Delete this lineup?'))) return;
            const left = lineups.filter(x => x.id !== l.id);
            await saveLineups(teamId, left);
            lineups = left;
            view = { mode: 'list' }; refresh();
          });
        }
      }
      refresh();
    },
  };
})();
