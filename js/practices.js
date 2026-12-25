/* ============================================================
   Practices -- same CRUD/read-only-by-default pattern as
   schedule.js, for practices/batting-cage/film sessions.

   Item shape: {id, type, date, time, location, notes, updatedAt}
   type is one of 'practice' | 'cage' | 'film'.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> items[]
  const ensureLoaded = window.ListSync.loader(cache, t => window.teamPath(t, 'practices'), window.ListSync.cleanList); // see js/list-sync.js
  async function putItems(teamId, list) {
    await window.dbPutList(window.teamPath(teamId, 'practices'), list, l => ({ [window.publicSchedulePath(teamId, 'practices')]: l.map(toPublicPractice) }));
    cache[teamId] = list;
  }

  // Public-mirror projection for js/public-view.js -- see js/schedule.js's
  // toPublicGame() and js/backend.js's publicSchedulePath() for why.
  // Excluded on purpose: notes, rsvps -- either can carry a player's name.
  function toPublicPractice(p) {
    return { id: p.id, type: p.type, date: p.date, time: p.time, location: p.location };
  }

  window.Practices = {
    ensureLoaded,
    getItems(teamId) {
      return (cache[teamId] || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    },
    // was, and nothing changing here until the save worked: same as
    // js/schedule.js's saveGame().
    async saveItem(teamId, item, was) {
      const list = (cache[teamId] || []).slice();
      const idx = item.id ? list.findIndex(p => p.id === item.id) : -1;
      let saved = item;
      if (was && idx !== -1) {
        saved = Object.assign({}, list[idx]);
        Object.keys(item).forEach(k => { if (!window.ListSync.eq(item[k], was[k])) saved[k] = item[k]; });
      }
      saved.updatedAt = new Date().toISOString();
      if (idx === -1) { saved.id = saved.id || uid('p'); list.push(saved); }
      else list[idx] = saved;
      await putItems(teamId, list);
      return saved;
    },
    async deleteItem(teamId, id) {
      await putItems(teamId, (cache[teamId] || []).filter(p => p.id !== id));
    },

    renderList(teamId, containerEl, opts) {
      opts = opts || {};
      const items = window.Practices.getItems(teamId);
      const rows = items.map(p => `
        <div class="listRow" data-id="${escapeHtml(p.id)}">
          <div class="listRowMain">
            <div class="listRowTitle">${TYPE_LABEL[p.type] || 'Practice'}</div>
            <div class="listRowSub">${escapeHtml(p.date ? fmtDay(p.date) : 'No date yet')}${p.time ? ' · ' + escapeHtml(fmtTime(p.time)) : ''}${p.location ? ' · ' + escapeHtml(p.location) : ''}</div>
          </div>
        </div>`).join('') || '<div class="emptyState">No practices added here yet.</div>';
      containerEl.innerHTML = `
        <div class="sectionHeader">
          <div></div>
          ${opts.canEdit ? '<button class="btn btnSmall" id="addPracticeBtn">+ Add practice</button>' : ''}
        </div>
        <div class="listBody">${rows}</div>`;
      containerEl.querySelectorAll('.listRow').forEach(row => {
        row.addEventListener('click', () => opts.onOpen && opts.onOpen(row.dataset.id));
      });
      if (opts.canEdit) {
        const addBtn = containerEl.querySelector('#addPracticeBtn');
        if (addBtn) addBtn.addEventListener('click', () => opts.onAdd && opts.onAdd());
      }
    },

    renderDetail(teamId, item, containerEl, opts) {
      opts = opts || {};
      const editing = !!opts.editing;
      if (!editing) {
        // RSVPs: older taps saved on the practice plus js/rsvp.js's own records.
        const rs = window.Rsvp && item.id ? { teamId, key: window.Rsvp.practiceKey(item.id) } : null;
        const shown = rs ? Object.assign({}, item, { rsvps: window.Rsvp.answers(teamId, rs.key, item.rsvps) }) : item;
        containerEl.innerHTML = `
          <div class="detailCard">
            <h3>${TYPE_LABEL[item.type] || 'Practice'}</h3>
            <div class="detailRow">${escapeHtml(item.date ? fmtDay(item.date) : 'No date yet')}${item.time ? ' · ' + escapeHtml(fmtTime(item.time)) : ''}</div>
            ${item.location ? `<div class="detailRow">${escapeHtml(item.location)}</div>` : ''}
            ${item.notes ? `<div class="detailRow">${escapeHtml(item.notes)}</div>` : ''}
            <div id="weatherSlot"></div>
            ${item.date >= todayIso() ? (rs ? window.Rsvp.detailHtml(teamId, rs.key, opts.viewerName, opts.canEdit, item.rsvps) : rsvpHtml(shown, opts.viewerName, opts.canEdit)) : ''}
            <div class="detailActions">
              ${opts.canEdit ? '<button class="btn" id="editBtn">Edit</button>' : ''}
              <button class="btn btnGhost" id="icsBtn">Add to calendar</button>
              <button class="btn btnGhost" id="backBtn">Back</button>
            </div>
          </div>`;
        const weatherSlot = containerEl.querySelector('#weatherSlot');
        if (weatherSlot && item.location && item.date) window.loadWeatherInto(weatherSlot, item.location, item.date, item.time);
        if (item.date >= todayIso() && rs) window.Rsvp.wireDetail(containerEl, teamId, rs.key, opts.viewerName, item.rsvps, null, opts.onItemChange);
        else if (item.date >= todayIso()) wireRsvp(containerEl, item, opts.viewerName, updated => window.Practices.saveItem(teamId, updated), opts.onItemChange, rs);
        const editBtn = containerEl.querySelector('#editBtn');
        if (editBtn) editBtn.addEventListener('click', () => opts.onEdit && opts.onEdit());
        containerEl.querySelector('#icsBtn').addEventListener('click', () => {
          const ics = window.buildICS([{
            uid: item.id, title: `${window.TeamConfig.current().shortName} ${TYPE_LABEL[item.type] || 'Practice'}`,
            date: item.date, time: item.time, location: item.location, description: item.notes,
          }]);
          window.downloadICS(`${TYPE_LABEL[item.type] || 'practice'}.ics`, ics);
        });
        containerEl.querySelector('#backBtn').addEventListener('click', () => opts.onBack && opts.onBack());
      } else {
        const was = JSON.parse(JSON.stringify(item));
        containerEl.innerHTML = `
          <div class="detailCard">
            <label>Type
              <select id="fType">
                <option value="practice" ${item.type === 'practice' ? 'selected' : ''}>Practice</option>
                <option value="cage" ${item.type === 'cage' ? 'selected' : ''}>Batting Cage</option>
                <option value="film" ${item.type === 'film' ? 'selected' : ''}>Film / Walkthrough</option>
              </select>
            </label>
            <label>Date<input type="date" id="fDate" value="${escapeHtml(item.date || '')}"></label>
            <label>Time<input type="time" id="fTime" value="${escapeHtml(timeForInput(item.time))}"></label>
            <label>Location<input id="fLocation" value="${escapeHtml(item.location || '')}"></label>
            <label>Notes<textarea id="fNotes">${escapeHtml(item.notes || '')}</textarea></label>
            <div class="detailActions">
              <button class="btn" id="saveBtn">Save</button>
              <button class="btn btnGhost" id="cancelBtn">Cancel</button>
              ${item.id && opts.onDelete ? '<button class="btn btnDanger" id="deleteBtn">Delete</button>' : ''}
            </div>
            <div id="formErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
          </div>`;
        containerEl.querySelector('#saveBtn').addEventListener('click', btnEvt => {
          const updated = Object.assign({}, item, {
            type: containerEl.querySelector('#fType').value,
            date: containerEl.querySelector('#fDate').value,
            time: containerEl.querySelector('#fTime').value || (timeForInput(item.time) ? '' : item.time || ''),
            location: containerEl.querySelector('#fLocation').value.trim(),
            notes: containerEl.querySelector('#fNotes').value.trim(),
          });
          const err = containerEl.querySelector('#formErr');
          if (!updated.date) { err.textContent = 'Pick a date first. Without one the practice won’t show on the calendar.'; containerEl.querySelector('#fDate').focus(); return; }
          err.textContent = '';
          if (opts.onSave) withBusyButton(btnEvt.target, 'Saving...', () => opts.onSave(updated, was));
        });
        containerEl.querySelector('#cancelBtn').addEventListener('click', () => opts.onCancel && opts.onCancel());
        const deleteBtn = containerEl.querySelector('#deleteBtn');
        if (deleteBtn) deleteBtn.addEventListener('click', () => opts.onDelete(item.id));
      }
    },
  };
})();
