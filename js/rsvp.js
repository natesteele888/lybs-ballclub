/* ============================================================
   RSVP -- "I'm in" / "Can't make it" for every game and practice,
   the GameChanger-style attending yes/no, for families and coaches.

   Each answer is its own little record:
     teams/{teamId}/rsvp/{eventKey}/{whoKey} = {a: 'in'|'out'|'ride', n: name, at}
     ('ride' = going, but needs a ride.)
   eventKey: 'g-{gameId}' (Schedule), 'p-{practiceId}' (Practices) or
             'f-{fieldId}_{YYYY-MM-DD}_{HHMM}' (a Field Time booking).
   whoKey:   the name, made safe for a database key.

   Why its own record instead of the older item.rsvps on the game: the
   old way saved the WHOLE schedule list to record one family's tap, so
   two families tapping at once (or a family tapping while the coach
   edited a game) could wipe each other out. One record per family per
   event can't. Older answers still saved on a game or practice
   (item.rsvps) are read and shown; a new tap is written here.

   Need a ride, then a ride (Nathan, Dec 3: "a parent can claim a kid,
   be like, oh, I can give them a ride, and then they'll confirm it"):
     teams/{teamId}/rides/{eventKey}/{whoKey} = {n: rider, by: driver, at, ok?}
   Another family on the team taps "I can drive" (by), the family that
   asked taps "Yes, thanks" (ok: true) and the ride is set; either side
   can take it back. Asking for a ride is answering 'ride' above;
   answering anything else drops the ride record.

   Anyone signed in to the team can answer and offer (database.rules.json,
   teams/$teamId/rsvp and rides), and only they can read either, so ride
   requests stay inside the team. On a card everyone sees the count;
   tapping it lists who's going, not going and needs a ride, with the
   ride offers. Who confirms is checked here, not by the database: a
   team's families can share one team sign-in, same as for RSVPs.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> {eventKey: {whoKey: rec}}
  const rides = {}; // teamId -> {eventKey: {whoKey: {n, by, at, ok}}}
  const esc = s => window.escapeHtml(s == null ? '' : String(s));

  function whoKey(name) { return String(name || '').trim().slice(0, 60).replace(/[.#$\[\]\/]/g, '_') || '_'; }
  function gameKey(id) { return 'g-' + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function practiceKey(id) { return 'p-' + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function fieldKey(fieldId, date, hhmm) { return ('f-' + fieldId + '_' + date + '_' + hhmm).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80); }

  const OK = a => a === 'in' || a === 'out' || a === 'ride';
  // Old answers on the item plus new records; a new record wins for the same name.
  function merge(legacy, recs) {
    const out = {};
    Object.keys(legacy || {}).forEach(n => { if (OK(legacy[n])) out[n] = legacy[n]; });
    Object.keys(recs || {}).forEach(k => { const r = recs[k]; if (r && OK(r.a)) out[r.n || k] = r.a; });
    return out;
  }
  // inN = going (a ride or not), rideN = going but needs a ride, outN = not going.
  function counts(merged) {
    const names = Object.keys(merged).sort((a, b) => a.localeCompare(b));
    return { inN: names.filter(n => merged[n] === 'in' || merged[n] === 'ride'), outN: names.filter(n => merged[n] === 'out'), rideN: names.filter(n => merged[n] === 'ride') };
  }

  async function ensureLoaded(teamId, force) {
    if (!force && cache[teamId]) return cache[teamId];
    const [r, d] = await Promise.all([
      window.dbGet(`teams/${teamId}/rsvp`).catch(() => null),
      window.dbGet(`teams/${teamId}/rides`).catch(() => null),
    ]);
    cache[teamId] = r || {};
    rides[teamId] = d || {};
    return cache[teamId];
  }
  // The ride record for someone who asked for one, or null.
  function rideFor(teamId, eventKey, name) { return ((rides[teamId] || {})[eventKey] || {})[whoKey(name)] || null; }
  // Of the names that need a ride: set (confirmed), offered (waiting on
  // the family's OK) and open (nobody offered yet).
  function rideState(rideNames, recs) {
    const out = { set: [], offered: [], open: [] };
    rideNames.forEach(n => {
      const r = (recs || {})[whoKey(n)];
      (r && r.by ? (r.ok ? out.set : out.offered) : out.open).push(n);
    });
    return out;
  }
  async function putRide(teamId, eventKey, rider, rec) {
    const k = whoKey(rider);
    await window.dbPut(`teams/${teamId}/rides/${eventKey}/${k}`, rec);
    rides[teamId] = rides[teamId] || {};
    const ev = Object.assign({}, rides[teamId][eventKey]);
    if (rec) ev[k] = rec; else delete ev[k];
    rides[teamId][eventKey] = ev;
  }
  const offerRide = (teamId, eventKey, rider, driver) => putRide(teamId, eventKey, rider, { n: String(rider).trim().slice(0, 60), by: String(driver).trim().slice(0, 60), at: Date.now() });
  function confirmRide(teamId, eventKey, rider) {
    const r = rideFor(teamId, eventKey, rider);
    return r ? putRide(teamId, eventKey, rider, Object.assign({}, r, { ok: true, at: Date.now() })) : Promise.resolve();
  }
  const dropRide = (teamId, eventKey, rider) => putRide(teamId, eventKey, rider, null);
  function answers(teamId, eventKey, legacy) { return merge(legacy, (cache[teamId] || {})[eventKey]); }

  async function set(teamId, eventKey, name, a) {
    const k = whoKey(name), rec = { a, n: String(name).trim().slice(0, 60), at: Date.now() };
    await window.dbPut(`teams/${teamId}/rsvp/${eventKey}/${k}`, rec);
    cache[teamId] = cache[teamId] || {};
    cache[teamId][eventKey] = Object.assign({}, cache[teamId][eventKey], { [k]: rec });
    if (a !== 'ride' && rideFor(teamId, eventKey, name)) await dropRide(teamId, eventKey, name).catch(() => {});
  }

  // Compact Going / Not going / Need a ride for the right side of an Up
  // Next card's top row: three small round buttons over the count. The
  // count is a button: tapping it opens who's going, not going and needs
  // a ride (listHtml), where rides are offered and confirmed. Under the
  // count: how many still need a ride (so another family can offer), the
  // viewer's own ride if they asked, and, for the coach, rides set.
  const CAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1v-4a2 2 0 0 1 2-2zm2.1 0h9.8l-1.1-3.4a.8.8 0 0 0-.8-.6H9a.8.8 0 0 0-.8.6zM7 15.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg>';
  function chipHtml(teamId, eventKey, viewerName, canEdit, legacy, title) {
    const m = answers(teamId, eventKey, legacy), c = counts(m), mine = viewerName ? m[viewerName] : null;
    const btn = (a, label, face, on) => `<button type="button" class="rsvpChip ${mine === a ? 'rsvpChipOn ' + on : ''}" data-rsvp-a="${a}" aria-pressed="${mine === a}" title="${label}"><span class="rsvpIcon" aria-hidden="true">${face}</span>${label}</button>`;
    return `
      <div class="rsvpChips" data-rsvp-ev="${esc(eventKey)}" data-rsvp-title="${esc(title || '')}">
        ${viewerName ? `<div class="rsvpBtns">${btn('in', 'Going', '✓', 'rsvpChipIn')}${btn('out', 'Not going', '✕', 'rsvpChipOut')}${btn('ride', 'Need a Ride', CAR, 'rsvpChipRide')}</div>` : ''}
        <button type="button" class="rsvpCount" data-rsvp-list aria-label="See who is going">${c.inN.length} going · ${c.outN.length} out${rideBadges(teamId, eventKey, c, viewerName, mine, canEdit)}</button>
      </div>`;
  }
  function rideBadges(teamId, eventKey, c, viewerName, mine, canEdit) {
    if (!c.rideN.length) return '';
    const st = rideState(c.rideN, (rides[teamId] || {})[eventKey]);
    const badge = (cls, txt) => ` <span class="rsvpRideBadge ${cls}">${esc(txt)}</span>`;
    if (mine === 'ride') {
      const r = rideFor(teamId, eventKey, viewerName);
      return r && r.ok ? badge('rsvpRideSet', 'Ride set') : r && r.by ? badge('rsvpRideAsk', 'Ride offered: tap') : badge('', 'Asked for a ride');
    }
    const open = st.open.length + st.offered.length;
    return (open ? badge('', `${open} need${open === 1 ? 's' : ''} a ride`) : '') + (canEdit && st.set.length ? badge('rsvpRideSet', `${st.set.length} ride${st.set.length === 1 ? '' : 's'} set`) : '');
  }
  // Who's going / not going / needs a ride, for the sheet the count opens.
  // Each ride row says where that ride stands and offers the one step the
  // viewer can take: drive, take the offer back, or (for the family that
  // asked) say yes or no to an offer.
  function listHtml(teamId, eventKey, legacy, viewerName) {
    const c = counts(answers(teamId, eventKey, legacy));
    const going = c.inN.filter(n => c.rideN.indexOf(n) < 0);
    const sec = (label, names, cls, row) => `<div class="rsvpListSec ${cls}"><div class="rsvpListHead">${label} <span>${names.length}</span></div>${names.length ? `<div class="rsvpListNames">${names.map(row || esc).join(row ? '' : '<br>')}</div>` : '<div class="helpText">Nobody yet.</div>'}</div>`;
    const me = viewerName ? String(viewerName).trim() : '';
    const rideRow = n => {
      const r = rideFor(teamId, eventKey, n), mine = me && n === me, driving = r && me && r.by === me;
      const b = (attr, label, cls) => `<button type="button" class="btn btnTiny ${cls || 'btnGhost'}" ${attr}="${esc(n)}">${label}</button>`;
      let st, act = '';
      if (r && r.ok) { st = `Ride set with ${esc(r.by)}`; if (mine || driving) act = b('data-ride-drop', mine ? 'Cancel ride' : 'Can’t drive now'); }
      else if (r && r.by) {
        st = mine ? `${esc(r.by)} can drive` : `${esc(r.by)} offered, waiting on the family`;
        if (mine) act = b('data-ride-ok', 'Yes, thanks', 'rsvpRideYes') + b('data-ride-drop', 'No thanks');
        else if (driving) act = b('data-ride-drop', 'Take it back');
      } else { st = 'Still needs a ride'; if (me && !mine) act = b('data-ride-offer', 'I can drive', 'rsvpRideYes'); }
      return `<div class="rsvpRideRow${r && r.ok ? ' rsvpRideRowSet' : ''}"><div><b>${esc(n)}</b><div class="rsvpRideSt">${st}</div></div>${act ? `<div class="rsvpRideAct">${act}</div>` : ''}</div>`;
    };
    return `<div class="rsvpList">${sec('Need a ride', c.rideN, 'rsvpListRide', rideRow)}${sec('Going', going, 'rsvpListIn')}${sec('Not going', c.outN, 'rsvpListOut')}</div>`;
  }
  // The buttons inside that sheet. body: the sheet's element.
  function wireList(body, teamId, eventKey, viewerName, legacy, onDone) {
    const redraw = () => { body.innerHTML = listHtml(teamId, eventKey, legacy, viewerName); wireList(body, teamId, eventKey, viewerName, legacy, onDone); if (onDone) onDone(); };
    const on = (attr, fn) => body.querySelectorAll(`[${attr}]`).forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await fn(btn.getAttribute(attr)); } catch (e) { btn.disabled = false; return; }
      redraw();
    }));
    on('data-ride-offer', n => offerRide(teamId, eventKey, n, viewerName));
    on('data-ride-ok', n => confirmRide(teamId, eventKey, n));
    on('data-ride-drop', n => dropRide(teamId, eventKey, n));
  }
  function wireChips(el, teamId, viewerName, onDone, legacyFor) {
    el.querySelectorAll('[data-rsvp-ev]').forEach(box => {
      const list = box.querySelector('[data-rsvp-list]');
      if (list) {
        list.addEventListener('keydown', e => e.stopPropagation());
        list.addEventListener('click', e => {
          e.stopPropagation();
          const ev = box.dataset.rsvpEv, legacy = legacyFor ? legacyFor(ev) : null;
          window.openInfoModal(box.dataset.rsvpTitle || 'Who\u2019s going', listHtml(teamId, ev, legacy, viewerName));
          const body = document.getElementById('infoModalBody');
          if (body) wireList(body, teamId, ev, viewerName, legacy, onDone);
        });
      }
      if (!viewerName) return;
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
    ensureLoaded, answers, set, chipHtml, listHtml, wireChips, gameKey, practiceKey, fieldKey,
    rideFor, offerRide, confirmRide, dropRide,
    _test: { whoKey, merge, counts, rideState, gameKey, practiceKey, fieldKey },
  };
})();
