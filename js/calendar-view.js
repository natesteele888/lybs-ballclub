/* ============================================================
   Calendar view -- month grid and week list for the Schedule tab,
   merging games (js/schedule.js) and practices (js/practices.js)
   into one picture instead of two separate lists. The list view
   stays the default (index.html owns the List/Month/Week toggle,
   see renderScheduleViewToggle there); this module only draws the
   grid/week itself and reports taps back through opts -- it never
   touches window.Schedule/window.Practices' data directly beyond
   reading it, so saving/deleting still goes through the same
   detail/edit forms those two modules already have.

   Month mode: tapping a day selects it and shows that day's items
   in a panel below the grid, rather than cramming full event text
   into a ~40px cell -- the grid itself only shows a colored dot per
   item (capped at 3) as a density signal.

   Week mode: every day gets its own card with items shown inline --
   7 days is few enough that there's no need for the tap-to-reveal
   indirection month mode uses.

   For a family (index.html, Dec 3) the same grid also carries the
   team's Field Time bookings (opts.field, from
   FieldSchedule.teamBookings) so the calendar has everything, and
   opts.hidePractices leaves practices out (the family Schedule's
   Practices on/off switch).

   Games and practices look different at a glance (Nathan, Dec 3): in
   the month grid a game day is tinted gold and shows "vs"/"@" and the
   opponent, a practice shows a blue "Practice" bar; in the lists a game
   has a gold stripe, GAME and home or away, a practice a blue stripe.

   A family can answer from here too (Nathan, Dec 3): with opts.dayCards
   (UpNext.dayCards) a day's events show as the list's own cards, and a
   tap opens them in place with Going / Not going / Need a Ride. Days
   with nothing still to come keep the plain rows.
   ============================================================ */
(function () {
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toIso(y, m, d) { return `${y}-${pad2(m + 1)}-${pad2(d)}`; }

  function hhmmText(t) {
    const h = Number(String(t).slice(0, 2)), m = String(t).slice(2, 4);
    return isNaN(h) ? '' : `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  }
  function itemsByDate(games, practices, field) {
    const map = {};
    games.forEach(g => {
      if (!g.date) return;
      (map[g.date] = map[g.date] || []).push({ kind: 'game', item: g, time: g.gameTime });
    });
    practices.forEach(p => {
      if (!p.date) return;
      (map[p.date] = map[p.date] || []).push({ kind: 'practice', item: p, time: p.time });
    });
    (field || []).forEach(f => {
      if (!f || !f.date) return;
      (map[f.date] = map[f.date] || []).push({ kind: f.kind === 'game' ? 'fieldGame' : 'fieldPractice', item: f, time: hhmmText(f.t) });
    });
    Object.keys(map).forEach(date => map[date].sort((a, b) => timeSortKey(a.time).localeCompare(timeSortKey(b.time))));
    return map;
  }

  function gameRowHtml(entry) {
    const g = entry.item;
    const played = g.ourScore != null && g.oppScore != null;
    const badge = played
      ? `<span class="badge ${g.ourScore > g.oppScore ? 'badgeW' : g.ourScore < g.oppScore ? 'badgeL' : 'badgeT'}">${g.ourScore}-${g.oppScore}</span>`
      : g.status === 'cancelled' || g.status === 'postponed' ? `<span class="badge badgeL">${g.status === 'cancelled' ? 'Cancelled' : 'Postponed'}</span>`
      : `<span class="badge calBadgeGame">${g.homeAway === 'Away' ? 'Away' : g.homeAway === 'Home' ? 'Home' : 'Game'}</span>`;
    const logo = g.opponent && window.ClubLogos && window.ClubLogos.badgeHtml ? window.ClubLogos.badgeHtml(g.opponent, 18) : '';
    return `
      <div class="listRow calRowGame" data-kind="game" data-id="${escapeHtml(g.id)}">
        <div class="listRowMain">
          <div class="calKind">Game</div>
          <div class="listRowTitle">${logo}${g.homeAway === 'Away' ? '@' : 'vs'} ${escapeHtml(g.opponent || 'TBD')}</div>
          <div class="listRowSub">${escapeHtml(fmtTime(g.gameTime))}${g.location ? ' &middot; ' + escapeHtml(g.location) : ''}</div>
        </div>
        ${badge}
      </div>`;
  }
  function practiceRowHtml(entry) {
    const p = entry.item;
    return `
      <div class="listRow calRowPractice" data-kind="practice" data-id="${escapeHtml(p.id)}">
        <div class="listRowMain">
          <div class="calKind">Practice</div>
          <div class="listRowTitle">${escapeHtml(TYPE_LABEL[p.type] || 'Practice')}</div>
          <div class="listRowSub">${escapeHtml(fmtTime(p.time))}${p.location ? ' &middot; ' + escapeHtml(p.location) : ''}</div>
        </div>
        <span class="badge ${p.status ? 'badgeL' : 'calBadgePractice'}">${p.status === 'cancelled' ? 'Cancelled' : p.status ? 'Field closed' : 'Practice'}</span>
      </div>`;
  }
  // A Field Time booking: shown, not opened (its sheet is the coaches').
  function fieldRowHtml(entry) {
    const f = entry.item, game = entry.kind === 'fieldGame';
    return `
      <div class="listRow listRowReadonly ${game ? 'calRowGame' : 'calRowPractice'}">
        <div class="listRowMain">
          <div class="calKind">${game ? 'Game' : 'Practice'} &middot; Field Time</div>
          <div class="listRowTitle">${escapeHtml(f.what || (game ? 'Game' : 'Practice'))}</div>
          <div class="listRowSub">${escapeHtml(entry.time)}${f.field ? ' &middot; ' + escapeHtml(f.field) : ''}</div>
        </div>
        <span class="badge ${f.closed ? 'badgeL' : game ? 'calBadgeGame' : 'calBadgePractice'}">${f.closed ? 'Field closed' : game ? 'Game' : 'Practice'}</span>
      </div>`;
  }
  function rowHtml(entry) { return entry.kind === 'game' ? gameRowHtml(entry) : entry.kind === 'practice' ? practiceRowHtml(entry) : fieldRowHtml(entry); }
  const isGameKind = k => k === 'game' || k === 'fieldGame';
  // The short words inside a month cell: "@ Groton" for a game, "Practice"
  // for a practice, so the grid itself says which is which.
  function tagText(e) {
    if (e.kind === 'game') {
      const opp = String(e.item.opponent || 'TBD').split(/\s+/)[0];
      return `${e.item.homeAway === 'Away' ? '@' : 'vs'} ${opp}`;
    }
    if (e.kind === 'fieldGame') return 'Game';
    return 'Practice';
  }
  function cellTagsHtml(entries) {
    const shown = entries.slice(0, 2).map(e =>
      `<span class="calTag ${isGameKind(e.kind) ? 'calTagGame' : 'calTagPractice'}${e.item && (e.item.closed || e.item.status) ? ' calTagOff' : ''}">${escapeHtml(tagText(e))}</span>`);
    if (entries.length > 2) shown.push(`<span class="calTagMore">+${entries.length - 2}</span>`);
    return shown.join('');
  }

  // Read-only MAC League games for a date, from js/league-schedule.js.
  // Deliberately not merged into byDate/rowHtml: these aren't ours to
  // edit or delete, and rowHtml's data-kind is what wireRows uses to
  // dispatch an edit-open tap -- a league row carries neither. They ARE
  // tappable for a read-only js/game-preview.js, though -- data-game-nav
  // + data-game-date/data-game-idx (this file's own LeagueSchedule rows
  // have no stable id of their own, unlike a real js/schedule.js game, so
  // the pair re-resolves the exact live entry via
  // LeagueSchedule.getGamesForDate(date)[idx] rather than threading the
  // whole object through the DOM -- same "pass enough to re-fetch, not
  // the data itself" convention js/tonight.js's data-game-id uses).
  // index.html's delegated [data-game-nav] handler does the actual
  // re-resolve + open; this file only renders and stamps the identity.
  function leagueRowHtml(g, iso, idx) {
    return `
      <div class="listRow listRowReadonly" data-game-nav="1" data-game-date="${escapeHtml(iso)}" data-game-idx="${idx}" tabindex="0" role="button" title="Game preview">
        <div class="listRowMain">
          <div class="listRowTitle">${escapeHtml(g.home)} vs ${escapeHtml(g.away)}</div>
          <div class="listRowSub">${escapeHtml(g.division)}${g.from ? ' &middot; ' + escapeHtml(g.from) : ''}${g.location ? ' &middot; ' + escapeHtml(g.location) : ''}</div>
        </div>
        <span class="badge badgeTbd">MAC</span>
      </div>`;
  }
  function leagueSectionHtml(iso) {
    const games = window.LeagueSchedule.getGamesForDate(iso);
    if (!games.length) return '';
    return `<div class="sectionLabel" style="margin-top:14px;">MAC League</div>
      <div class="listBody">${games.map((g, idx) => leagueRowHtml(g, iso, idx)).join('')}</div>`;
  }

  function wireRows(root, opts) {
    root.querySelectorAll('[data-kind]').forEach(row => {
      row.addEventListener('click', () => {
        const id = row.dataset.id;
        if (row.dataset.kind === 'game') opts.onOpenGame(id);
        else opts.onOpenPractice(id);
      });
    });
  }

  function addButtonsHtml(opts) {
    if (!opts.canEdit) return '';
    return `
      <div class="calAddRow">
        <button class="btn btnGhost btnTiny" data-add="game">+ Game in LYBS Team</button>
        <button class="btn btnGhost btnTiny" data-add="practice">+ Practice</button>
      </div>`;
  }
  // Wires every [data-add] button under root at once, reading the date to
  // prefill from the closest ancestor carrying data-date -- works whether
  // root IS that element (month's single day panel) or contains several of
  // them (week's 7 day cards), without needing a per-call closure over the
  // date.
  function wireAddButtons(root, opts) {
    root.querySelectorAll('[data-add]').forEach(btn => {
      const dateIso = btn.closest('[data-date]').dataset.date;
      btn.addEventListener('click', () => {
        if (btn.dataset.add === 'game') opts.onAddGame(dateIso);
        else opts.onAddPractice(dateIso);
      });
    });
  }

  // Swap a day's plain rows for the family's tap-to-answer cards.
  function fillDays(root, opts) {
    if (!opts.dayCards) return;
    root.querySelectorAll('[data-cal-day]').forEach(slot => {
      Promise.resolve(opts.dayCards(slot, slot.dataset.calDay)).then(drew => { if (drew) slot.classList.add('calDayCards'); }).catch(() => {});
    });
  }

  window.CalendarView = {
    render(containerEl, teamId, opts) {
      opts = opts || {};
      const games = window.Schedule.getGames(teamId);
      const practices = opts.hidePractices ? [] : window.Practices.getItems(teamId);
      const field = (opts.field || []).filter(f => !opts.hidePractices || f.kind === 'game');
      const byDate = itemsByDate(games, practices, field);
      let anchor = opts.anchorDate ? new Date(opts.anchorDate + 'T00:00:00') : new Date();
      let selectedDate = null;

      function renderMonth() {
        const y = anchor.getFullYear(), m = anchor.getMonth();
        const startPad = new Date(y, m, 1).getDay();
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const today = todayIso();
        const cells = [];
        for (let i = 0; i < startPad; i++) cells.push('<div class="calCell calCellEmpty"></div>');
        for (let d = 1; d <= daysInMonth; d++) {
          const iso = toIso(y, m, d);
          const entries = byDate[iso] || [];
          const league = window.LeagueSchedule.getGamesForDate(iso).length;
          const hasGame = entries.some(e => isGameKind(e.kind));
          cells.push(`
            <button class="calCell ${hasGame ? 'calCellGame' : entries.length ? 'calCellPractice' : ''} ${iso === today ? 'calCellToday' : ''} ${iso === selectedDate ? 'calCellSelected' : ''}" data-date="${iso}">
              <span class="calCellNum">${d}${league ? '<span class="calDot calDotLeague" title="MAC League games"></span>' : ''}</span>
              ${entries.length ? `<span class="calTags">${cellTagsHtml(entries)}</span>` : ''}
            </button>`);
        }
        const dayEntries = selectedDate ? (byDate[selectedDate] || []) : [];
        containerEl.innerHTML = `
          <div class="calHeader">
            <button class="btn btnGhost btnSmall calNavBtn" id="calPrev" aria-label="Previous month">&larr;</button>
            <div class="calHeaderLabel">${escapeHtml(anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))}</div>
            <button class="btn btnGhost btnSmall calNavBtn" id="calNext" aria-label="Next month">&rarr;</button>
          </div>
          <div class="calWeekdays">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(w => `<div>${w}</div>`).join('')}</div>
          <div class="calGrid">${cells.join('')}</div>
          <div class="calLegend"><span><i class="calKey calKeyGame"></i>Game</span><span><i class="calKey calKeyPractice"></i>Practice</span><span><i class="calDot calDotLeague"></i>MAC League</span></div>
          <div class="calDayPanel" ${selectedDate ? `data-date="${selectedDate}"` : ''}>
            ${selectedDate ? `
              <div class="sectionLabel">${escapeHtml(new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))}</div>
              ${dayEntries.length ? `<div class="listBody" data-cal-day="${selectedDate}">${dayEntries.map(rowHtml).join('')}</div>` : '<div class="emptyState">Nothing scheduled for us.</div>'}
              ${addButtonsHtml(opts)}
              ${leagueSectionHtml(selectedDate)}
            ` : '<div class="helpText">Tap a day to see what\'s on it.</div>'}
          </div>`;
        // Clear selectedDate on paging -- otherwise the day panel (and its
        // "+Game"/"+Practice" buttons, which key off data-date) keeps
        // pointing at a day from the month just left, with nothing on
        // screen to show the mismatch.
        containerEl.querySelector('#calPrev').addEventListener('click', () => { anchor = new Date(y, m - 1, 1); selectedDate = null; renderMonth(); });
        containerEl.querySelector('#calNext').addEventListener('click', () => { anchor = new Date(y, m + 1, 1); selectedDate = null; renderMonth(); });
        containerEl.querySelectorAll('.calCell[data-date]').forEach(cell => {
          cell.addEventListener('click', () => { selectedDate = cell.dataset.date === selectedDate ? null : cell.dataset.date; renderMonth(); });
        });
        wireRows(containerEl, opts);
        wireAddButtons(containerEl, opts);
        fillDays(containerEl, opts);
      }

      function renderWeek() {
        const start = new Date(anchor);
        start.setDate(start.getDate() - start.getDay()); // back up to Sunday
        const today = todayIso();
        const days = [];
        for (let i = 0; i < 7; i++) {
          const d = new Date(start);
          d.setDate(start.getDate() + i);
          const iso = toIso(d.getFullYear(), d.getMonth(), d.getDate());
          const entries = byDate[iso] || [];
          days.push(`
            <div class="calWeekDay ${iso === today ? 'calWeekDayToday' : ''}" data-date="${iso}">
              <div class="calWeekDayHead">${escapeHtml(d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}</div>
              ${entries.length ? `<div class="listBody" data-cal-day="${iso}">${entries.map(rowHtml).join('')}</div>` : '<div class="emptyState">Nothing scheduled for us.</div>'}
              ${addButtonsHtml(opts)}
              ${leagueSectionHtml(iso)}
            </div>`);
        }
        const end = new Date(start); end.setDate(start.getDate() + 6);
        const rangeLabel = `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} &ndash; ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
        containerEl.innerHTML = `
          <div class="calHeader">
            <button class="btn btnGhost btnSmall calNavBtn" id="calPrev" aria-label="Previous week">&larr;</button>
            <div class="calHeaderLabel">${rangeLabel}</div>
            <button class="btn btnGhost btnSmall calNavBtn" id="calNext" aria-label="Next week">&rarr;</button>
          </div>
          <div class="calWeekList">${days.join('')}</div>`;
        containerEl.querySelector('#calPrev').addEventListener('click', () => {
          anchor = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7); renderWeek();
        });
        containerEl.querySelector('#calNext').addEventListener('click', () => {
          anchor = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7); renderWeek();
        });
        wireRows(containerEl, opts);
        wireAddButtons(containerEl, opts);
        fillDays(containerEl, opts);
      }

      if (opts.mode === 'week') renderWeek();
      else renderMonth();
    },
  };
})();
