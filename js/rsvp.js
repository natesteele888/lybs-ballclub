/* ============================================================
   RSVP -- "I'm in" / "Can't make it" for every game and practice,
   the GameChanger-style attending yes/no, for families and coaches.

   Each answer is its own little record:
     teams/{teamId}/rsvp/{eventKey}/{whoKey} = {a: 'in'|'out', n: name, at}
   eventKey: 'g-{gameId}' (Schedule), 'p-{practiceId}' (Practices) or
             'f-{fieldId}_{YYYY-MM-DD}_{HHMM}' (a Field Time booking).
   whoKey:   the name, made safe for a database key.

   Why its own record instead of the older item.rsvps on the game: the
   old way saved the WHOLE schedule list to record one family's tap, so
   two families tapping at once (or a family tapping while the coach
   edited a game) could wipe each other out. One record per family per
   event can't. Older answers still saved on a game or practice
   (item.rsvps) are read and shown; a new tap is written here.

   Anyone signed in to the team can answer (database.rules.json,
   teams/$teamId/rsvp). A coach sees the names; a family sees the
   count, same as before.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> {eventKey: {whoKey: rec}}
  const esc = s => window.escapeHtml(s == null ? '' : String(s));

  function whoKey(name) { return String(name || '').trim().slice(0, 60).replace(/[.#$\[\]\/]/g, '_') || '_'; }
  function gameKey(id) { return 'g-' + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function practiceKey(id) { return 'p-' + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function fieldKey(fieldId, date, hhmm) { return ('f-' + fieldId + '_' + date + '_' + hhmm).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80); }

  // Old answers on the item plus new records; a new record wins for the same name.
  function merge(legacy, recs) {
    const out = {};
    Object.keys(legacy || {}).forEach(n => { if (legacy[n] === 'in' || legacy[n] === 'out') out[n] = legacy[n]; });
    Object.keys(recs || {}).forEach(k => { const r = recs[k]; if (r && (r.a === 'in' || r.a === 'out')) out[r.n || k] = r.a; });
    return out;
  }
  function counts(merged) {
    const names = Object.keys(merged).sort((a, b) => a.localeCompare(b));
    return { inN: names.filter(n => merged[n] === 'in'), outN: names.filter(n => merged[n] === 'out') };
  }

  async function ensureLoaded(teamId, force) {
    if (!force && cache[teamId]) return cache[teamId];
    cache[teamId] = (await window.dbGet(`teams/${teamId}/rsvp`).catch(() => null)) || {};
    return cache[teamId];
  }
  function answers(teamId, eventKey, legacy) { return merge(legacy, (cache[teamId] || {})[eventKey]); }

  async function set(teamId, eventKey, name, a) {
    const k = whoKey(name), rec = { a, n: String(name).trim().slice(0, 60), at: Date.now() };
    await window.dbPut(`teams/${teamId}/rsvp/${eventKey}/${k}`, rec);
    cache[teamId] = cache[teamId] || {};
    cache[teamId][eventKey] = Object.assign({}, cache[teamId][eventKey], { [k]: rec });
  }

  // Compact yes/no for the right side of an Up Next card's top row:
  // two small round buttons (check = going, x = can't go) over the count.
  // Returns HTML; namesHtml() is the coach's who's-in line, under the card.
  function chipHtml(teamId, eventKey, viewerName, canEdit, legacy) {
    const m = answers(teamId, eventKey, legacy), c = counts(m), mine = viewerName ? m[viewerName] : null;
    return `
      <div class="rsvpChips" data-rsvp-ev="${esc(eventKey)}">
        ${viewerName ? `
          <div class="rsvpBtns">
            <button type="button" class="rsvpChip ${mine === 'in' ? 'rsvpChipOn rsvpChipIn' : ''}" data-rsvp-a="in" aria-pressed="${mine === 'in'}" aria-label="Going" title="Going">✓</button>
            <button type="button" class="rsvpChip ${mine === 'out' ? 'rsvpChipOn rsvpChipOut' : ''}" data-rsvp-a="out" aria-pressed="${mine === 'out'}" aria-label="Can't go" title="Can't go">✕</button>
          </div>` : ''}
        <span class="rsvpCount" ${canEdit && (c.inN.length || c.outN.length) ? `title="In: ${esc(c.inN.join(', '))}. Out: ${esc(c.outN.join(', '))}."` : ''}>${c.inN.length} going · ${c.outN.length} out</span>
      </div>`;
  }
  function namesHtml(teamId, eventKey, canEdit, legacy) {
    const c = counts(answers(teamId, eventKey, legacy));
    if (!canEdit || !(c.inN.length || c.outN.length)) return '';
    return `<div class="rsvpNames">${c.inN.length ? `<b>In:</b> ${c.inN.map(esc).join(', ')}` : ''}${c.inN.length && c.outN.length ? '<br>' : ''}${c.outN.length ? `<b>Out:</b> ${c.outN.map(esc).join(', ')}` : ''}</div>`;
  }
  function wireChips(el, teamId, viewerName, onDone) {
    if (!viewerName) return;
    el.querySelectorAll('[data-rsvp-ev]').forEach(box => {
      box.querySelectorAll('[data-rsvp-a]').forEach(btn => btn.addEventListener('keydown', e => e.stopPropagation()));
      box.querySelectorAll('[data-rsvp-a]').forEach(btn => btn.addEventListener('click', async e => {
        e.stopPropagation();
        btn.disabled = true;
        try { await set(teamId, box.dataset.rsvpEv, viewerName, btn.dataset.rsvpA); }
        finally { btn.disabled = false; }
        if (onDone) onDone();
      }));
    });
  }

  window.Rsvp = {
    ensureLoaded, answers, set, chipHtml, namesHtml, wireChips, gameKey, practiceKey, fieldKey,
    _test: { whoKey, merge, counts, gameKey, practiceKey, fieldKey },
  };
})();
