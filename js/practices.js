/* ============================================================
   Practices -- same CRUD/read-only-by-default pattern as
   schedule.js, for practices/batting-cage/film sessions.

   Item shape: {id, type, date, time, location, notes, updatedAt}
   type is one of 'practice' | 'cage' | 'film'.

   ONE PRACTICE, SHOWN ONCE (Dec 26, 2026). A practice can be typed in here
   and also booked on a field in LYBS Team (js/field-schedule.js,
   teamPractices). They were two records in two places that knew nothing of
   each other, so coach and family saw it twice, and calling one off left
   the other showing. Now a typed practice that is a field booking shows as
   that booking, with the notes and Going answers from here:
     - same day, and starting while the field is booked (or up to half an
       hour before it), and not at a place that is clearly somewhere else.
       A typed one with no time goes with a booking nothing else claims.
     - a batting cage or film session is never a field booking, and two
       practices the same day at different times stay two.
     - a coach can say "same practice" or "not the same" when that's wrong.
   Kept on the record, so it's remembered:
     fs    the booking it is: "field/date/HHMM"
     off   that booking was taken off since, so this shows as cancelled
           until the coach says it's still on, or deletes it
     two   bookings a coach said it is not
     rk    a booking it used to be (still on, elsewhere): its answers count
   What was typed for the day, time and place is never changed by this.
   Practices anywhere else, and bookings nobody typed in, show as before.
   Tested by tests/one-practice.test.js.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> items[], as saved
  const loadTyped = window.ListSync.loader(cache, t => window.teamPath(t, 'practices'), window.ListSync.cleanList); // see js/list-sync.js

  /* ---------- The practices booked on the fields ---------- */
  const booked = {}; // teamId -> {list, fields, at}: the last good read
  const reading = {};
  const FRESH_MS = window.ListSync.FRESH_MS, SLOW_MS = 2500;
  // old: the last look didn't get through, so a booking missing from the list
  // may just be new. Nothing is called off on the strength of an old list.
  async function loadBooked(teamId) {
    const have = booked[teamId], fresh = await readBooked(teamId);
    if (!fresh && have && have === booked[teamId] && !(Math.abs(Date.now() - have.at) < FRESH_MS)) have.old = true;
    return fresh;
  }
  function readBooked(teamId) {
    const FS = window.FieldSchedule, have = booked[teamId], age = have ? Date.now() - have.at : -1;
    if (!FS || !FS.teamPractices || (have && age >= 0 && age < FRESH_MS)) return Promise.resolve(false);
    if (!reading[teamId]) {
      reading[teamId] = FS.teamPractices(teamId).then(x => { booked[teamId] = { list: x.list, fields: x.fields, at: Date.now() }; return true; }, () => false)
        .finally(() => { delete reading[teamId]; });
    }
    return have ? Promise.race([reading[teamId], new Promise(r => setTimeout(() => r(false), SLOW_MS))]) : reading[teamId];
  }

  const bookingId = b => `${b.fieldId}/${b.date}/${b.t}`;
  const mins = t => { const m = String(window.timeForInput(t) || '').match(/^(\d{2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const at = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
  const clockText = t => `${t.slice(0, 2)}:${t.slice(2)}`;
  const placeOf = b => b.field + (b.site && b.field.indexOf(b.site) < 0 ? `, ${b.site}` : '');
  // Is what a coach typed for the place this field? Coaches write "Marshall",
  // "marshall lower" or "Fitz", so: a word in common, and nothing that says
  // it's the other field at the same park.
  const WHICH = [['upper', 'lower'], ['baseball', 'softball', 'tball'], ['1', '2', '3', '4']];
  const words = v => String(v || '').toLowerCase().replace(/t[ -]ball/g, 'tball').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && !/^(the|at|our|usual|park|parks|field|fields|town|lunenburg|ma|lybs|practice|diamond)$/.test(w));
  function samePlace(typed, b) {
    const t = words(typed), f = words(`${b.field} ${b.site || ''} ${String(b.fieldId).replace(/-/g, ' ')}`);
    if (!t.length) return true;
    if (WHICH.some(g => { const x = g.filter(w => t.includes(w)), y = g.filter(w => f.includes(w)); return x.length && y.length && !x.some(w => y.includes(w)); })) return false;
    const which = [].concat(...WHICH), names = t.filter(w => !which.includes(w));
    if (!names.length) return true; // "lower field"
    const like = (a, c) => a === c || (Math.min(a.length, c.length) >= 4 && (a.startsWith(c) || c.startsWith(a)));
    return names.some(w => f.some(y => !which.includes(y) && like(w, y)));
  }
  // How far apart they start, or null when they can't be one practice.
  const EARLY = 30;
  function apart(r, b) {
    if ((r.type || 'practice') !== 'practice' || r.date !== b.date || (r.two || []).includes(bookingId(b)) || !samePlace(r.location, b)) return null;
    const m = mins(r.time);
    if (m === null) return String(r.time || '').trim() ? null : 1000; // no time yet
    return m >= at(b.t) - EARLY && m < at(b.end) ? Math.abs(m - at(b.t)) : null;
  }
  // record -> its booking. What was settled before stands while that booking
  // does. Then the closest in time, one for each booking; the same practice
  // typed twice (two coaches) goes with the same one.
  function matchUp(recs, list) {
    const out = new Map(), used = new Map(), pairs = [];
    recs.forEach(r => { const b = r.fs && list.find(x => bookingId(x) === r.fs); if (b) { out.set(r, b); if (!used.has(b)) used.set(b, r); } });
    recs.filter(r => r.date && !out.has(r)).forEach(r => list.forEach(b => { const off = apart(r, b); if (off !== null) pairs.push({ r, b, off }); }));
    pairs.sort((x, y) => x.off - y.off || (x.b.key < y.b.key ? -1 : x.b.key > y.b.key ? 1 : 0) || (x.r.id < y.r.id ? -1 : 1)).forEach(({ r, b, off }) => {
      if (out.has(r)) return;
      const first = used.get(b);
      if (first && off !== 0 && !(off < 1000 && mins(first.time) === mins(r.time))) return; // one team can't start two at once on one field
      out.set(r, b);
      if (!first) used.set(b, r);
    });
    return out;
  }
  const ADDED = ['onField', 'fieldId', 't', 'until', 'closed', 'coachNote', 'status', 'twins']; // worked out on reading, never saved
  // The typed list and the bookings as one: what to show, what to save, and
  // the bookings nobody typed in. Pure: recs is not changed.
  function blend(recs, got, today) {
    const items = [], save = [], left = [], shown = {};
    const add = (r, key) => { // one row for each booking, whoever typed it
      const had = key && shown[key];
      if (!had) { items.push(r); if (key) shown[key] = r; return; }
      had.twins = (had.twins || []).concat(r.id);
      if (r.notes && String(had.notes || '').indexOf(r.notes) < 0) had.notes = [had.notes, r.notes].filter(Boolean).join('\n');
      if (r.rsvps) had.rsvps = Object.assign({}, r.rsvps, had.rsvps);
    };
    const match = got ? matchUp(recs, got.list) : new Map();
    recs.forEach(r => {
      const b = match.get(r);
      if (b) {
        const rec = Object.assign({}, r, { fs: bookingId(b) });
        delete rec.off;
        save.push(rec);
        add(Object.assign({}, rec, { date: b.date, time: clockText(b.t), location: placeOf(b), onField: true, fieldId: b.fieldId, t: b.t, until: clockText(b.end), coachNote: b.note || undefined, closed: b.closed || undefined, status: b.closed ? 'field closed' : undefined }), rec.fs);
        return;
      }
      const [field, date] = String(r.fs || '').split('/');
      const off = !!(r.fs && (r.off || (got && !got.old && date >= today && got.fields.includes(field))));
      const rec = off && !r.off ? Object.assign({}, r, { off: true }) : r;
      save.push(rec);
      add(Object.assign({}, rec, off ? { status: 'cancelled' } : null), off ? r.fs : '');
    });
    if (got) { const taken = new Set(match.values()); got.list.forEach(b => { if (!taken.has(b)) left.push(b); }); }
    return { items, save, left };
  }
  const blended = teamId => blend(cache[teamId] || [], booked[teamId], window.todayIso());
  // Going or Not going: a practice on a field answers under the booking's own
  // name, the same as LYBS Team, and what was answered before it matched counts.
  const fieldEvent = fs => { const [f, d, t] = fs.split('/'); return window.Rsvp.fieldKey(f, d, t); };
  const eventKey = p => p.onField ? window.Rsvp.fieldKey(p.fieldId, p.date, p.t) : window.Rsvp.practiceKey(p.id);
  function tellRsvp(teamId) {
    if (!window.Rsvp || !window.Rsvp.sameAs) return;
    blended(teamId).items.forEach(p => {
      if (p.onField) [p.id].concat(p.twins || []).forEach(id => window.Rsvp.sameAs(teamId, eventKey(p), window.Rsvp.practiceKey(id)));
      else if (p.rk) window.Rsvp.sameAs(teamId, eventKey(p), fieldEvent(p.rk));
    });
  }

  async function putItems(teamId, list, quiet) {
    const pub = l => ({ [window.publicSchedulePath(teamId, 'practices')]: blend(l, booked[teamId], window.todayIso()).items.map(toPublicPractice) });
    await window.dbPutList(window.teamPath(teamId, 'practices'), list, pub, quiet ? { quiet: true } : undefined);
    cache[teamId] = list;
  }
  // After a fresh read: remember which booking each one is, so that taking
  // the booking off later shows here. Only written when something changed.
  async function catchUp(teamId) {
    const recs = cache[teamId] || [];
    if (!recs.length || !booked[teamId]) return;
    const { save } = blended(teamId);
    if (window.ListSync.eq(save, recs)) return;
    try { await putItems(teamId, save.map(r => JSON.parse(JSON.stringify(r))), true); } catch (e) { /* the next look does it */ }
  }
  async function ensureLoaded(teamId) {
    const [, fresh] = await Promise.all([loadTyped(teamId), loadBooked(teamId)]);
    tellRsvp(teamId);
    if (fresh) catchUp(teamId);
    return window.Practices.getItems(teamId);
  }

  // Public-mirror projection for js/public-view.js -- see js/schedule.js's
  // toPublicGame() and js/backend.js's publicSchedulePath() for why.
  // Excluded on purpose: notes, rsvps -- either can carry a player's name.
  function toPublicPractice(p) {
    return { id: p.id, type: p.type, date: p.date, time: p.time, location: p.location, status: p.status };
  }

  // A coach's word on one practice: change(rec) -> the new record, or null to
  // take it out. Typed in twice (two coaches), it leaves one, with both notes.
  async function settle(teamId, id, change) {
    const item = window.Practices.getItems(teamId).find(p => p.id === id) || {}, twins = item.twins || [];
    await putItems(teamId, (cache[teamId] || []).filter(r => !twins.includes(r.id))
      .map(r => r.id === id ? change(Object.assign({}, r, twins.length && item.notes ? { notes: item.notes } : null)) : r).filter(Boolean));
    tellRsvp(teamId);
  }
  const offBadge = p => p.status ? `<span class="badge badgeTbd">${p.status === 'cancelled' ? 'Cancelled' : 'Field closed'}</span>` : '';
  const COACHES = 'schedule.html'; // LYBS Team, where a field is booked
  const dayTime = b => `${fmtDay(b.date)}, ${fmtTime(clockText(b.t))}`;
  // What a coach is told about a practice and its field.
  function fieldNoteHtml(teamId, item) {
    if (item.onField) return `<div class="helpText">Booked on ${escapeHtml(item.location)}. The day, time and place come from LYBS Team. <button type="button" class="reportLink" style="margin:4px 0 0;padding:0;" id="pracSplit">Not the same practice?</button></div>`;
    if (item.status === 'cancelled') return `<div class="gcAddForm" style="margin-top:12px;">
        <div class="sectionLabel">Taken off the field</div>
        <div class="helpText">Its field time was taken off in LYBS Team, so everyone sees it as cancelled.</div>
        <div class="detailActions"><button class="btn btnSmall" id="pracKeep" type="button">It’s still on</button><button class="btn btnSmall btnGhost" id="pracDrop" type="button">Delete it</button></div>
      </div>`;
    const near = (item.type || 'practice') === 'practice' ? window.Practices.onField(teamId).filter(b => b.date === item.date).slice(0, 3) : [];
    if (!near.length) return '';
    return `<div class="gcAddForm" style="margin-top:12px;">
        <div class="sectionLabel">Also booked that day</div>
        <div class="helpText">If it’s the same practice, it can show once.</div>
        <div class="detailActions">${near.map(b => `<button class="btn btnSmall btnGhost" type="button" data-prac-same="${escapeHtml(bookingId(b))}">Same as ${escapeHtml(fmtTime(clockText(b.t)))}, ${escapeHtml(b.field)}</button>`).join('')}</div>
      </div>`;
  }
  const notThatOne = r => { r.two = [...new Set((r.two || []).concat(r.fs || []))]; delete r.fs; delete r.off; return r; };
  const stillOn = r => { r.rk = r.fs; delete r.fs; delete r.off; return r; };
  function wireFieldNote(teamId, item, el, opts) {
    const on = (sel, ask, change) => el.querySelectorAll(sel).forEach(b => b.addEventListener('click', async () => {
      if (ask && !(await window.confirmModal(ask))) return;
      await withBusyButton(b, 'Saving...', () => settle(teamId, item.id, r => change(r, b)));
      if (opts.onItemChange) opts.onItemChange();
    }));
    on('#pracSplit', `Show these as two practices? This one goes back to what was typed in.`, notThatOne);
    on('#pracKeep', '', stillOn);
    on('#pracDrop', 'Delete this practice?', () => null);
    on('[data-prac-same]', '', (r, b) => { r.fs = b.dataset.pracSame; r.two = (r.two || []).filter(x => x !== r.fs); return r; });
  }

  window.Practices = {
    ensureLoaded, eventKey, _test: { settle, notThatOne, stillOn, samePlace },
    // Every practice typed in, once each, as the booking it is when it's on a
    // field: onField, and status 'cancelled' or 'field closed' when it's off.
    getItems(teamId) {
      return blended(teamId).items.sort((a, b) => (a.date || '').localeCompare(b.date || '') || timeSortKey(a.time).localeCompare(timeSortKey(b.time)));
    },
    // The field bookings nobody typed in here: the other half of the list.
    onField(teamId) { return booked[teamId] ? blended(teamId).left : []; },
    // was, and nothing changing here until the save worked: same as
    // js/schedule.js's saveGame().
    async saveItem(teamId, item, was) {
      const list = (cache[teamId] || []).slice();
      const idx = item.id ? list.findIndex(p => p.id === item.id) : -1, old = idx === -1 ? null : list[idx];
      let saved = Object.assign({}, item);
      if (was && old) {
        saved = Object.assign({}, old);
        Object.keys(item).forEach(k => { if (!window.ListSync.eq(item[k], was[k])) saved[k] = item[k]; });
      } else if (old && item.onField) ['date', 'time', 'location'].forEach(k => { saved[k] = old[k]; });
      ADDED.forEach(k => { delete saved[k]; });
      // A new day, time, place or kind: look again for the booking it is.
      if (old && ['type', 'date', 'time', 'location'].some(k => !window.ListSync.eq(saved[k], old[k]))) ['fs', 'off', 'two', 'rk'].forEach(k => { delete saved[k]; });
      saved.updatedAt = new Date().toISOString();
      if (idx === -1) { saved.id = saved.id || uid('p'); list.push(saved); }
      else list[idx] = saved;
      await putItems(teamId, blend(list, booked[teamId], window.todayIso()).save);
      tellRsvp(teamId);
      const items = window.Practices.getItems(teamId);
      return items.find(p => p.id === saved.id || (p.twins || []).includes(saved.id)) || saved;
    },
    async deleteItem(teamId, id) {
      await putItems(teamId, (cache[teamId] || []).filter(p => p.id !== id));
    },

    renderList(teamId, containerEl, opts) {
      opts = opts || {};
      const items = window.Practices.getItems(teamId);
      const rows = items.map(p => `
        <div class="listRow" data-id="${escapeHtml(p.id)}"${p.status ? ' style="opacity:0.55;"' : ''}>
          <div class="listRowMain">
            <div class="listRowTitle">${TYPE_LABEL[p.type] || 'Practice'}</div>
            <div class="listRowSub">${escapeHtml(p.date ? fmtDay(p.date) : 'No date yet')}${p.time ? ' · ' + escapeHtml(fmtTime(p.time)) : ''}${p.location ? ' · ' + escapeHtml(p.location) : ''}</div>
          </div>
          ${offBadge(p)}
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
        const rs = window.Rsvp && item.id ? { teamId, key: eventKey(item) } : null;
        const on = item.date >= todayIso() && !item.status;
        const shown = rs ? Object.assign({}, item, { rsvps: window.Rsvp.answers(teamId, rs.key, item.rsvps) }) : item;
        containerEl.innerHTML = `
          <div class="detailCard">
            <h3>${TYPE_LABEL[item.type] || 'Practice'}</h3>
            <div class="detailRow">${escapeHtml(item.date ? fmtDay(item.date) : 'No date yet')}${item.time ? ' · ' + escapeHtml(fmtTime(item.time)) : ''}</div>
            ${item.status ? `<div class="detailRow" style="color:var(--status-red);"><b>${item.status === 'cancelled' ? 'Cancelled' : 'Field closed'}</b></div>` : ''}
            ${item.location ? `<div class="detailRow">${escapeHtml(item.location)}</div>` : ''}
            ${item.coachNote ? `<div class="detailRow">${escapeHtml(item.coachNote)}</div>` : ''}
            ${item.notes ? `<div class="detailRow">${escapeHtml(item.notes)}</div>` : ''}
            ${opts.canEdit && item.date >= todayIso() ? fieldNoteHtml(teamId, item) : ''}
            <div id="weatherSlot"></div>
            ${on ? (rs ? window.Rsvp.detailHtml(teamId, rs.key, opts.viewerName, opts.canEdit, item.rsvps) : rsvpHtml(shown, opts.viewerName, opts.canEdit)) : ''}
            <div class="detailActions">
              ${opts.canEdit ? '<button class="btn" id="editBtn">' + (item.onField ? 'Edit notes' : 'Edit') + '</button>' : ''}
              ${opts.canEdit && item.onField ? `<a class="btn btnGhost" data-coaches href="${COACHES}">Change time or place in LYBS Team</a>` : ''}
              <button class="btn btnGhost" id="icsBtn">Add to calendar</button>
              <button class="btn btnGhost" id="backBtn">Back</button>
            </div>
          </div>`;
        const weatherSlot = containerEl.querySelector('#weatherSlot');
        if (weatherSlot && item.location && item.date) window.loadWeatherInto(weatherSlot, item.location, item.date, item.time);
        if (on && rs) window.Rsvp.wireDetail(containerEl, teamId, rs.key, opts.viewerName, item.rsvps, null, opts.onItemChange);
        else if (on) wireRsvp(containerEl, item, opts.viewerName, updated => window.Practices.saveItem(teamId, updated), opts.onItemChange, rs);
        wireFieldNote(teamId, item, containerEl, opts);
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
        const id = item.id || uid('p'); // one form is one practice: Save again after a lost answer can't add a second
        containerEl.innerHTML = `
          <div class="detailCard">
            ${item.onField ? `
            <h3>Practice</h3>
            <div class="detailRow">${escapeHtml(fmtDay(item.date))} · ${escapeHtml(fmtTime(item.time))} · ${escapeHtml(item.location)}</div>
            <div class="helpText">The day, time and place are set in LYBS Team. <a data-coaches href="${COACHES}">Change them there</a>.</div>` : `
            <label>Type
              <select id="fType">
                <option value="practice" ${item.type === 'practice' ? 'selected' : ''}>Practice</option>
                <option value="cage" ${item.type === 'cage' ? 'selected' : ''}>Batting Cage</option>
                <option value="film" ${item.type === 'film' ? 'selected' : ''}>Film / Walkthrough</option>
              </select>
            </label>
            <label>Date<input type="date" id="fDate" value="${escapeHtml(item.date || '')}"></label>
            <label>Time<input type="time" id="fTime" value="${escapeHtml(timeForInput(item.time))}"></label>
            <label>Location<input id="fLocation" value="${escapeHtml(item.location || '')}"></label>`}
            <label>Notes<textarea id="fNotes">${escapeHtml(item.notes || '')}</textarea></label>
            <div class="detailActions">
              <button class="btn" id="saveBtn">Save</button>
              <button class="btn btnGhost" id="cancelBtn">Cancel</button>
              ${item.id && opts.onDelete && !item.onField ? '<button class="btn btnDanger" id="deleteBtn">Delete</button>' : ''}
            </div>
            <div id="formErr" role="alert" style="color:var(--status-red);font-size:13px;margin-top:8px;"></div>
          </div>`;
        containerEl.querySelector('#saveBtn').addEventListener('click', btnEvt => {
          const updated = Object.assign({}, item, { id }, item.onField ? {} : {
            type: containerEl.querySelector('#fType').value,
            date: containerEl.querySelector('#fDate').value,
            time: containerEl.querySelector('#fTime').value || (timeForInput(item.time) ? '' : item.time || ''),
            location: containerEl.querySelector('#fLocation').value.trim(),
          }, { notes: containerEl.querySelector('#fNotes').value.trim() });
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
