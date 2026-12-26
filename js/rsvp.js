/* ============================================================
   RSVP -- "I'm in" / "Can't make it" for every game and practice,
   the GameChanger-style attending yes/no, for families and coaches.

   Each answer is its own little record:
     teams/{teamId}/rsvp/{eventKey}/{whoKey} = {a: 'in'|'out'|'ride', n: name, at}
     ('ride' = going, but needs a ride.)
   eventKey: 'g-{gameId}' (a game; its id in LYBS Team), 'p-{practiceId}' (Practices) or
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

   Seats (Nathan, Dec 3: "Add seat counts"): a family that's going can
   say it can drive and how many open seats it has, 1, 2, 3 or 4+:
     teams/{teamId}/drivers/{eventKey}/{whoKey} = {n: driver, seats: 1-4, at}
   (4 means 4 or more.) Each ride offered or set with that driver uses
   one of its seats; a driver with none left shows Full and can't offer
   more. Offering to drive someone who asked makes you a driver with 1
   seat if you weren't one yet. Saying you're not going, or that you
   need a ride, drops your seats and any rides you offered. This takes
   the place of the old Carpool on away games (item.driving = {name:
   seats}); seats saved that way still show, read-only.

   Anyone signed in to the team can answer and offer (database.rules.json,
   teams/$teamId/rsvp, rides and drivers), and only they can read them, so ride
   requests stay inside the team. On a card everyone sees the count;
   tapping it lists who's going, not going and needs a ride, with the
   ride offers. Who confirms is checked here, not by the database: a
   team's families can share one team sign-in, same as for RSVPs.
   ============================================================ */
(function () {
  const cache = {}; // teamId -> {eventKey: {whoKey: rec}}
  const rides = {}; // teamId -> {eventKey: {whoKey: {n, by, at, ok}}}
  const drivers = {}; // teamId -> {eventKey: {whoKey: {n, seats, at}}}
  const esc = s => window.escapeHtml(s == null ? '' : String(s));

  function whoKey(name) { return String(name || '').trim().slice(0, 60).replace(/[.#$\[\]\/]/g, '_') || '_'; }
  // A game from LYBS Team booked before games had ids goes by its first
  // time and field, the same key a field booking has always had.
  function gameKey(id) { return (/^f-/.test(String(id)) ? '' : 'g-') + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function practiceKey(id) { return 'p-' + String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 70); }
  function fieldKey(fieldId, date, hhmm) { return ('f-' + fieldId + '_' + date + '_' + hhmm).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80); }

  // One game or practice that has gone by two names (typed into LYBS Select,
  // then matched to the one in LYBS Team): answers under the old one count too,
  // and each person's latest answer wins. teamId -> {key: [old keys]}
  const olds = {};
  function sameAs(teamId, key, old) {
    if (key === old) return;
    const t = olds[teamId] = olds[teamId] || {}, was = t[key] = t[key] || [];
    if (!was.includes(old)) was.push(old);
    foldIn(teamId, key, old);
  }
  function foldIn(teamId, key, old) {
    const later = (a, b) => (b && (!a || (b.at || 0) >= (a.at || 0)) ? b : a);
    [cache, rides, drivers].forEach(s => {
      const t = s[teamId];
      if (!t || !t[old]) return;
      const out = Object.assign({}, t[old]);
      Object.keys(t[key] || {}).forEach(who => { out[who] = later(out[who], t[key][who]); });
      t[key] = out;
    });
  }
  const oldKeys = (teamId, key) => (olds[teamId] || {})[key] || [];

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
    const [r, d, v] = await Promise.all([
      window.dbGet(`teams/${teamId}/rsvp`).catch(() => null),
      window.dbGet(`teams/${teamId}/rides`).catch(() => null),
      window.dbGet(`teams/${teamId}/drivers`).catch(() => null),
    ]);
    cache[teamId] = r || {};
    rides[teamId] = d || {};
    drivers[teamId] = v || {};
    Object.keys(olds[teamId] || {}).forEach(k => olds[teamId][k].forEach(old => foldIn(teamId, k, old)));
    return cache[teamId];
  }
  const cleanSeats = n => Math.max(1, Math.min(4, Math.round(Number(n) || 0)));
  // Everyone driving to an event, with seats: older Carpool seats saved on
  // the game (legacy, read-only) plus driver records; a record wins.
  // recs: {whoKey: {n, seats}}; rideRecs: that event's rides.
  // -> [{n, seats, used, open, full, legacy}], open is null for 4+.
  function driverState(legacyDriving, recs, rideRecs) {
    const byName = {};
    Object.keys(legacyDriving || {}).forEach(n => { const s = Number(legacyDriving[n]); if (s > 0) byName[n] = { n, seats: cleanSeats(s), legacy: true }; });
    Object.keys(recs || {}).forEach(k => { const r = recs[k]; if (r && r.n && Number(r.seats) > 0) byName[r.n] = { n: r.n, seats: cleanSeats(r.seats), legacy: false }; });
    const rr = Object.values(rideRecs || {});
    return Object.keys(byName).sort((a, b) => a.localeCompare(b)).map(n => {
      const d = byName[n], used = rr.filter(x => x && x.by === n).length;
      const open = d.seats >= 4 ? null : Math.max(0, d.seats - used);
      return Object.assign(d, { used, open, full: open === 0 });
    });
  }
  // Seats still open across every driver; null when someone has 4+.
  function openSeats(list) {
    if (list.some(d => d.open === null)) return null;
    return list.reduce((s, d) => s + d.open, 0);
  }
  function driversOf(teamId, eventKey, legacyDriving) {
    return driverState(legacyDriving, (drivers[teamId] || {})[eventKey], (rides[teamId] || {})[eventKey]);
  }
  function setCache(store, teamId, eventKey, k, rec) {
    store[teamId] = store[teamId] || {};
    const ev = Object.assign({}, store[teamId][eventKey]);
    if (rec) ev[k] = rec; else delete ev[k];
    store[teamId][eventKey] = ev;
  }
  // Say how many seats you have (1-4), or null to stop driving, which
  // also takes back every ride you offered or set.
  async function setSeats(teamId, eventKey, name, seats) {
    const k = whoKey(name), u = {};
    const rec = seats ? { n: String(name).trim().slice(0, 60), seats: cleanSeats(seats), at: Date.now() } : null;
    u[`teams/${teamId}/drivers/${eventKey}/${k}`] = rec;
    const olds = oldKeys(teamId, eventKey);
    if (!rec) olds.forEach(was => { u[`teams/${teamId}/drivers/${was}/${k}`] = null; });
    const mineRides = seats ? [] : Object.keys((rides[teamId] || {})[eventKey] || {}).filter(rk => rides[teamId][eventKey][rk].by === String(name).trim());
    mineRides.forEach(rk => { u[`teams/${teamId}/rides/${eventKey}/${rk}`] = null; olds.forEach(was => { u[`teams/${teamId}/rides/${was}/${rk}`] = null; }); });
    await window.dbUpdate(u);
    [eventKey].concat(rec ? [] : olds).forEach(e => setCache(drivers, teamId, e, k, rec));
    mineRides.forEach(rk => [eventKey].concat(olds).forEach(e => setCache(rides, teamId, e, rk, null)));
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
    const olds = oldKeys(teamId, eventKey);
    if (!rec && olds.length) await window.dbUpdate(Object.fromEntries([eventKey].concat(olds).map(e => [`teams/${teamId}/rides/${e}/${k}`, null])));
    else await window.dbPut(`teams/${teamId}/rides/${eventKey}/${k}`, rec);
    [eventKey].concat(rec ? [] : olds).forEach(e => setCache(rides, teamId, e, k, rec));
  }
  // Offer a seat to someone who asked. Uses one of the driver's seats;
  // a family that wasn't driving yet becomes a driver with 1 seat.
  async function offerRide(teamId, eventKey, rider, driver, legacyDriving) {
    const by = String(driver).trim().slice(0, 60), me = driversOf(teamId, eventKey, legacyDriving).find(d => d.n === by);
    if (me && me.full) throw new Error('full');
    const u = {}, k = whoKey(rider), rec = { n: String(rider).trim().slice(0, 60), by, at: Date.now() };
    u[`teams/${teamId}/rides/${eventKey}/${k}`] = rec;
    let drec = null;
    if (!me || me.legacy) { drec = { n: by, seats: me ? me.seats : 1, at: Date.now() }; u[`teams/${teamId}/drivers/${eventKey}/${whoKey(by)}`] = drec; }
    await window.dbUpdate(u);
    setCache(rides, teamId, eventKey, k, rec);
    if (drec) setCache(drivers, teamId, eventKey, whoKey(by), drec);
  }
  function confirmRide(teamId, eventKey, rider) {
    const r = rideFor(teamId, eventKey, rider);
    return r ? putRide(teamId, eventKey, rider, Object.assign({}, r, { ok: true, at: Date.now() })) : Promise.resolve();
  }
  const dropRide = (teamId, eventKey, rider) => putRide(teamId, eventKey, rider, null);
  // The driver takes back a ride ("Take it back", "Can't drive now"). If
  // that was their only rider and they only ever had the 1 seat an offer
  // gives, they aren't driving any more either (Nathan, Dec 3: taking
  // away I can drive left the open seats showing).
  async function takeBack(teamId, eventKey, rider, driver) {
    const r = rideFor(teamId, eventKey, rider), by = String(driver || '').trim();
    if (!r || !by || r.by !== by) return dropRide(teamId, eventKey, rider);
    const others = Object.keys((rides[teamId] || {})[eventKey] || {}).filter(k => k !== whoKey(rider) && rides[teamId][eventKey][k].by === by);
    const mine = ((drivers[teamId] || {})[eventKey] || {})[whoKey(by)];
    if (others.length || !mine || Number(mine.seats) !== 1) return dropRide(teamId, eventKey, rider);
    const u = {};
    u[`teams/${teamId}/rides/${eventKey}/${whoKey(rider)}`] = null;
    oldKeys(teamId, eventKey).forEach(was => { u[`teams/${teamId}/rides/${was}/${whoKey(rider)}`] = null; u[`teams/${teamId}/drivers/${was}/${whoKey(by)}`] = null; });
    u[`teams/${teamId}/drivers/${eventKey}/${whoKey(by)}`] = null;
    await window.dbUpdate(u);
    [eventKey].concat(oldKeys(teamId, eventKey)).forEach(e => { setCache(rides, teamId, e, whoKey(rider), null); setCache(drivers, teamId, e, whoKey(by), null); });
  }
  function answers(teamId, eventKey, legacy) { return merge(legacy, (cache[teamId] || {})[eventKey]); }

  async function set(teamId, eventKey, name, a) {
    const k = whoKey(name), rec = { a, n: String(name).trim().slice(0, 60), at: Date.now() };
    await window.dbPut(`teams/${teamId}/rsvp/${eventKey}/${k}`, rec);
    cache[teamId] = cache[teamId] || {};
    cache[teamId][eventKey] = Object.assign({}, cache[teamId][eventKey], { [k]: rec });
    if (a !== 'ride' && rideFor(teamId, eventKey, name)) await dropRide(teamId, eventKey, name).catch(() => {});
    // Not going, or needing a ride yourself: you can't drive anyone.
    if (a !== 'in' && ((drivers[teamId] || {})[eventKey] || {})[k]) await setSeats(teamId, eventKey, name, null).catch(() => {});
  }

  // Compact Going / Not going / Need a ride for the right side of an Up
  // Next card's top row: three small round buttons over the count. The
  // count is a button: tapping it opens who's going, not going and needs
  // a ride (listHtml), where rides are offered and confirmed. Under the
  // count: how many still need a ride (so another family can offer), the
  // viewer's own ride if they asked, and, for the coach, rides set.
  const CAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1v-4a2 2 0 0 1 2-2zm2.1 0h9.8l-1.1-3.4a.8.8 0 0 0-.8-.6H9a.8.8 0 0 0-.8.6zM7 15.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg>';
  function chipHtml(teamId, eventKey, viewerName, canEdit, legacy, title, legacyDriving) {
    const m = answers(teamId, eventKey, legacy), c = counts(m), mine = viewerName ? m[viewerName] : null;
    const dl = driversOf(teamId, eventKey, legacyDriving);
    const btn = (a, label, face, on) => `<button type="button" class="rsvpChip ${mine === a ? 'rsvpChipOn ' + on : ''}" data-rsvp-a="${a}" aria-pressed="${mine === a}" title="${label}"><span class="rsvpIcon" aria-hidden="true">${face}</span>${label}</button>`;
    return `
      <div class="rsvpChips" data-rsvp-ev="${esc(eventKey)}" data-rsvp-title="${esc(title || '')}">
        ${viewerName ? `<div class="rsvpBtns">${btn('in', 'Going', '✓', 'rsvpChipIn')}${btn('out', 'Not going', '✕', 'rsvpChipOut')}${btn('ride', 'Need a Ride', CAR, 'rsvpChipRide')}</div>` : ''}
        <button type="button" class="rsvpCount" data-rsvp-list aria-label="See who is going">${c.inN.length} going · ${c.outN.length} out${rideBadges(teamId, eventKey, c, viewerName, mine, canEdit, dl)}</button>
      </div>`;
  }
  const seatWord = n => `${n} seat${n === 1 ? '' : 's'}`;
  // Seats open across the drivers, for the card: "2 driving, 3 seats open".
  function seatsLine(dl) {
    if (!dl.length) return '';
    const o = openSeats(dl);
    return `${dl.length} driving, ${o === null ? 'seats open' : o ? seatWord(o) + ' open' : 'full'}`;
  }
  function rideBadges(teamId, eventKey, c, viewerName, mine, canEdit, dl) {
    const badge = (cls, txt) => ` <span class="rsvpRideBadge ${cls}">${esc(txt)}</span>`;
    const seats = seatsLine(dl || []) ? badge('rsvpSeatBadge', seatsLine(dl)) : '';
    if (!c.rideN.length) return seats;
    const st = rideState(c.rideN, (rides[teamId] || {})[eventKey]);
    if (mine === 'ride') {
      const r = rideFor(teamId, eventKey, viewerName);
      return (r && r.ok ? badge('rsvpRideSet', 'Ride set') : r && r.by ? badge('rsvpRideAsk', 'Ride offered: tap') : badge('', 'Asked for a ride')) + seats;
    }
    const open = st.open.length + st.offered.length;
    return (open ? badge('', `${open} need${open === 1 ? 's' : ''} a ride`) : '') + seats + (canEdit && st.set.length ? badge('rsvpRideSet', `${st.set.length} ride${st.set.length === 1 ? '' : 's'} set`) : '');
  }
  // Who's going / not going / needs a ride (Nathan, Dec 3: "this doesn't
  // need to be sooooo big"). One short line of counts, empty groups left
  // out; a tap on the line shows the names. Ride asks and drivers stay
  // open while there are any, since those wait on someone. Each ride row
  // says where that ride stands and offers the one step the viewer can
  // take: drive, take the offer back, or (for the family that asked) say
  // yes or no to an offer. expanded: show the names from the start (the
  // sheet the count opens).
  const shownNames = new Set();
  function listHtml(teamId, eventKey, legacy, viewerName, legacyDriving, expanded) {
    const m = answers(teamId, eventKey, legacy), c = counts(m);
    const going = c.inN.filter(n => c.rideN.indexOf(n) < 0);
    const sec = (label, names, cls, row) => names.length ? `<div class="rsvpListSec ${cls}"><div class="rsvpListHead">${label} <span>${names.length}</span></div><div class="rsvpListNames">${names.map(row || esc).join(row ? '' : ', ')}</div></div>` : '';
    const me = viewerName ? String(viewerName).trim() : '';
    const dl = driversOf(teamId, eventKey, legacyDriving), myDrive = dl.find(d => d.n === me) || null;
    const canDrive = me && m[me] === 'in';
    const rideRow = n => {
      const r = rideFor(teamId, eventKey, n), mine = me && n === me, driving = r && me && r.by === me;
      const b = (attr, label, cls, off) => `<button type="button" class="btn btnTiny ${cls || 'btnGhost'}" ${attr}="${esc(n)}"${off ? ' disabled' : ''}>${label}</button>`;
      let st, act = '';
      if (r && r.ok) { st = `Ride set with ${esc(r.by)}`; if (mine || driving) act = b('data-ride-drop', mine ? 'Cancel ride' : 'Can’t drive now'); }
      else if (r && r.by) {
        st = mine ? `${esc(r.by)} can drive` : `${esc(r.by)} offered, waiting on the family`;
        if (mine) act = b('data-ride-ok', 'Yes, thanks', 'rsvpRideYes') + b('data-ride-drop', 'No thanks');
        else if (driving) act = b('data-ride-drop', 'Take it back');
      } else {
        st = 'Still needs a ride';
        if (canDrive && !mine) act = myDrive && myDrive.full ? b('data-ride-offer', 'You’re full', '', true) : b('data-ride-offer', 'I can drive', 'rsvpRideYes');
      }
      return `<div class="rsvpRideRow${r && r.ok ? ' rsvpRideRowSet' : ''}"><div><b>${esc(n)}</b><div class="rsvpRideSt">${st}</div></div>${act ? `<div class="rsvpRideAct">${act}</div>` : ''}</div>`;
    };
    const driverRow = d => {
      const riders = Object.values((rides[teamId] || {})[eventKey] || {}).filter(x => x && x.by === d.n).map(x => esc(x.n) + (x.ok ? '' : ' (asked)'));
      const left = d.open === null ? `${d.used ? d.used + ' riding, ' : ''}4+ seats` : d.full ? 'Full' : `${seatWord(d.open)} open of ${d.seats}`;
      return `<div class="rsvpRideRow rsvpDriverRow${d.full ? ' rsvpDriverFull' : ''}"><div><b>${esc(d.n)}</b><div class="rsvpRideSt">${left}${riders.length ? ` · driving ${riders.join(', ')}` : ''}</div></div></div>`;
    };
    // A family that's going sets its own seats (or stops driving).
    const used = myDrive ? myDrive.used : 0;
    const seatBtn = (s, label) => `<button type="button" class="btn btnTiny ${myDrive && !myDrive.legacy && myDrive.seats === s ? 'rsvpRideYes' : 'btnGhost'}" data-seats="${s}"${s && s < used ? ' disabled' : ''}>${label}</button>`;
    // The seats show only while you're driving; until then, one button.
    const driving = myDrive && !myDrive.legacy;
    const picker = !canDrive ? '' : driving
      ? `<div class="rsvpSeatPick"><div class="helpText">Your open seats:</div><div class="rsvpSeatBtns">${seatBtn(1, '1')}${seatBtn(2, '2')}${seatBtn(3, '3')}${seatBtn(4, '4+')}${seatBtn(0, 'Not driving')}</div></div>`
      : `<div class="rsvpSeatPick"><button type="button" class="btn btnTiny rsvpRideYes" data-seats="${myDrive ? myDrive.seats : 1}" data-drive-start>I can drive</button></div>`;
    const driveSec = dl.length ? `<div class="rsvpListSec rsvpListDrive"><div class="rsvpListHead">Driving <span>${dl.length}</span></div><div class="rsvpListNames">${dl.map(driverRow).join('')}</div>${driving ? picker : ''}</div>` : '';
    const part = (n, txt, cls) => n ? `<span class="${cls}">${n} ${txt}</span>` : '';
    const parts = [part(c.inN.length, 'going', 'rsvpSumIn'), part(c.outN.length, 'not going', 'rsvpSumOut'),
      part(c.rideN.length, c.rideN.length === 1 ? 'needs a ride' : 'need rides', 'rsvpSumRide'), part(dl.length, 'driving', 'rsvpSumDrive')].filter(Boolean);
    const names = going.length + c.outN.length > 0, open = expanded || shownNames.has(teamId + '|' + eventKey);
    const line = !parts.length ? '<span class="rsvpSumNone">No answers yet</span>'
      : names ? `<button type="button" class="rsvpSum" data-rsvp-more aria-expanded="${open}">${parts.join('<span class="rsvpSumDot" aria-hidden="true"> · </span>')}<span class="rsvpSumCaret" aria-hidden="true">${open ? '▴' : '▾'}</span></button>`
      : `<span class="rsvpSum rsvpSumStatic">${parts.join('<span class="rsvpSumDot" aria-hidden="true"> · </span>')}</span>`;
    // "I can drive" sits on the line until you're driving; then your seats show under Driving.
    const startDrive = canDrive && !driving ? picker.replace('<div class="rsvpSeatPick">', '<div class="rsvpSeatPick rsvpSeatPickInline">') : '';
    return `<div class="rsvpList" data-rsvp-key="${esc(teamId + '|' + eventKey)}">
      <div class="rsvpSumRow">${line}${startDrive}</div>
      ${sec('Need a ride', c.rideN, 'rsvpListRide', rideRow)}${driveSec}
      ${names ? `<div class="rsvpMore" data-rsvp-names${open ? '' : ' hidden'}>${sec('Going', going, 'rsvpListIn')}${sec('Not going', c.outN, 'rsvpListOut')}</div>` : ''}</div>`;
  }
  // The buttons inside that sheet. body: the sheet's element.
  function wireList(body, teamId, eventKey, viewerName, legacy, onDone, legacyDriving, expanded) {
    const redraw = () => { body.innerHTML = listHtml(teamId, eventKey, legacy, viewerName, legacyDriving, expanded); wireList(body, teamId, eventKey, viewerName, legacy, onDone, legacyDriving, expanded); if (onDone) onDone(); };
    const more = body.querySelector('[data-rsvp-more]');
    if (more) more.addEventListener('click', e => {
      e.stopPropagation();
      const k = teamId + '|' + eventKey, box = body.querySelector('[data-rsvp-names]'), show = box.hidden;
      box.hidden = !show; more.setAttribute('aria-expanded', show);
      more.querySelector('.rsvpSumCaret').textContent = show ? '▴' : '▾';
      if (show) shownNames.add(k); else shownNames.delete(k);
    });
    const on = (attr, fn) => body.querySelectorAll(`[${attr}]`).forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await fn(btn.getAttribute(attr)); } catch (e) { btn.disabled = false; return; }
      redraw();
    }));
    on('data-ride-offer', n => offerRide(teamId, eventKey, n, viewerName, legacyDriving));
    on('data-ride-ok', n => confirmRide(teamId, eventKey, n));
    on('data-ride-drop', n => takeBack(teamId, eventKey, n, viewerName));
    on('data-seats', s => setSeats(teamId, eventKey, viewerName, Number(s) || null));
  }
  function wireChips(el, teamId, viewerName, onDone, legacyFor, drivingFor) {
    el.querySelectorAll('[data-rsvp-ev]').forEach(box => {
      const list = box.querySelector('[data-rsvp-list]');
      if (list) {
        list.addEventListener('keydown', e => e.stopPropagation());
        list.addEventListener('click', e => {
          e.stopPropagation();
          const ev = box.dataset.rsvpEv, legacy = legacyFor ? legacyFor(ev) : null, ld = drivingFor ? drivingFor(ev) : null;
          window.openInfoModal(box.dataset.rsvpTitle || 'Who\u2019s going', listHtml(teamId, ev, legacy, viewerName, ld, true));
          const body = document.getElementById('infoModalBody');
          if (body) wireList(body, teamId, ev, viewerName, legacy, onDone, ld, true);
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

  // A game's or practice's own page: the three buttons, then the whole
  // list (rides, drivers and seats, going, not going) right there.
  function detailHtml(teamId, eventKey, viewerName, canEdit, legacy, legacyDriving) {
    return `<div class="sectionLabel" style="margin-top:16px;">Going and rides</div>
      <div class="rsvpDetail">${chipHtml(teamId, eventKey, viewerName, canEdit, legacy, '', legacyDriving)}
      <div class="rsvpInline" data-rsvp-inline>${listHtml(teamId, eventKey, legacy, viewerName, legacyDriving)}</div></div>`;
  }
  function wireDetail(el, teamId, eventKey, viewerName, legacy, legacyDriving, onDone) {
    wireChips(el, teamId, viewerName, onDone, () => legacy, () => legacyDriving);
    const box = el.querySelector('[data-rsvp-inline]');
    if (box) wireList(box, teamId, eventKey, viewerName, legacy, onDone, legacyDriving);
  }

  // For a closed schedule card: your own answer, and the team's numbers.
  // ride: 'set' | 'offered' | 'open' when you asked for a ride.
  function summary(teamId, eventKey, viewerName, legacy) {
    const m = answers(teamId, eventKey, legacy), c = counts(m), mine = viewerName ? m[viewerName] || null : null;
    const st = rideState(c.rideN, (rides[teamId] || {})[eventKey]);
    const ride = mine === 'ride' ? (st.set.indexOf(viewerName) >= 0 ? 'set' : st.offered.indexOf(viewerName) >= 0 ? 'offered' : 'open') : null;
    return { mine, going: c.inN.length, out: c.outN.length, needRide: st.open.length + st.offered.length, ride };
  }
  // Inside an open schedule card: the three buttons, then the list.
  function panelHtml(teamId, eventKey, viewerName, canEdit, legacy, title, legacyDriving) {
    return `${chipHtml(teamId, eventKey, viewerName, canEdit, legacy, title, legacyDriving)}
      <div class="rsvpInline" data-rsvp-inline="${esc(eventKey)}">${listHtml(teamId, eventKey, legacy, viewerName, legacyDriving)}</div>`;
  }

  /* ---------- The event sheet's part (js/event-sheet.js) ----------
     "Are you going?" with its three buttons, then one row for each group,
     names shown: going, not going, needs a ride, driving. The same answers,
     rides and seats as the lists above, laid out for the sheet. name: ''
     shows the rows without the buttons (a day that's past, or nobody known). */
  function sheetHtml(teamId, eventKey, viewerName, legacy, legacyDriving) {
    const m = answers(teamId, eventKey, legacy), c = counts(m), me = viewerName ? String(viewerName).trim() : '', mine = me ? m[me] || m[viewerName] : null;
    const going = c.inN.filter(n => c.rideN.indexOf(n) < 0), dl = driversOf(teamId, eventKey, legacyDriving);
    const myDrive = dl.find(d => d.n === me) || null, driving = myDrive && !myDrive.legacy, canDrive = me && mine === 'in';
    const pick = (a, label) => `<button type="button" class="evPick${mine === a ? ' evPick-' + a : ''}" data-rsvp-a="${a}" aria-pressed="${mine === a}">${label}</button>`;
    const small = (attr, label, main, off) => `<button type="button" class="evSmall${main ? ' evSmallOn' : ''}" ${attr}${off ? ' disabled' : ''}>${label}</button>`;
    const row = (n, word, text, btn) => `<div class="evWhoRow"><b>${n ? n + ' ' : ''}${word}</b><span>${text}</span>${btn || ''}</div>`;
    const start = canDrive && !driving ? small(`data-seats="${myDrive ? myDrive.seats : 1}" data-drive-start`, 'I can drive') : '';
    // One line for each rider somebody can do something about, or whose ride is on its way.
    const rider = n => {
      const r = rideFor(teamId, eventKey, n), own = me && n === me, by = r && me && r.by === me;
      let st = '', act = '';
      if (r && r.ok) { st = `Ride set with ${esc(r.by)}`; if (own || by) act = small(`data-ride-drop="${esc(n)}"`, own ? 'Cancel ride' : 'Can’t drive now'); }
      else if (r && r.by) {
        st = own ? `${esc(r.by)} can drive` : `${esc(r.by)} offered, waiting on the family`;
        if (own) act = small(`data-ride-ok="${esc(n)}"`, 'Yes, thanks', true) + small(`data-ride-drop="${esc(n)}"`, 'No thanks');
        else if (by) act = small(`data-ride-drop="${esc(n)}"`, 'Take it back');
      } else if (driving && !own) { st = 'Still needs a ride'; act = myDrive.full ? small(`data-ride-offer="${esc(n)}"`, 'You’re full', false, true) : small(`data-ride-offer="${esc(n)}"`, 'I can drive', true); }
      return st ? `<div class="evRide"><div><b>${esc(n)}</b><span>${st}</span></div>${act ? `<div class="evRideAct">${act}</div>` : ''}</div>` : '';
    };
    const driver = d => {
      const riders = Object.values((rides[teamId] || {})[eventKey] || {}).filter(x => x && x.by === d.n).map(x => esc(x.n) + (x.ok ? '' : ' (asked)'));
      return `${esc(d.n)}, ${d.open === null ? '4+ seats' : d.full ? 'full' : seatWord(d.open) + ' open'}${riders.length ? `, driving ${riders.join(', ')}` : ''}`;
    };
    const used = myDrive ? myDrive.used : 0;
    const seat = (s, label) => small(`data-seats="${s}"`, label, driving && myDrive.seats === s, !!(s && s < used));
    const rows = [
      going.length ? row(going.length, 'going', going.map(esc).join(', ')) : '',
      c.outN.length ? row(c.outN.length, 'not going', c.outN.map(esc).join(', ')) : '',
      c.rideN.length ? row(c.rideN.length, c.rideN.length === 1 ? 'needs a ride' : 'need rides', c.rideN.map(esc).join(', '), start) + c.rideN.map(rider).join('') : '',
      dl.length || (start && !c.rideN.length) ? row(dl.length || '', dl.length ? 'driving' : 'Driving', dl.length ? dl.map(driver).join('<br>') : 'Nobody yet', c.rideN.length ? '' : start) : '',
      driving ? `<div class="evSeats"><span>Your open seats</span>${seat(1, '1')}${seat(2, '2')}${seat(3, '3')}${seat(4, '4+')}${seat(0, 'Not driving')}</div>` : '',
    ].join('');
    return `<h3 class="evAsk">${me ? 'Are you going?' : 'Who’s going'}</h3>
      ${me ? `<div class="evPicks" role="group" aria-label="Are you going?">${pick('in', 'Going')}${pick('out', 'Not going')}${pick('ride', 'Need a ride')}</div>` : ''}
      ${rows || '<p class="evQuiet">No answers yet</p>'}`;
  }
  // box: where sheetHtml went. onDone: after any answer, so the rows behind catch up.
  function wireSheet(box, teamId, eventKey, viewerName, legacy, legacyDriving, onDone) {
    const paint = () => { if (!box.isConnected) return; box.innerHTML = sheetHtml(teamId, eventKey, viewerName, legacy, legacyDriving); wire(); };
    const wire = () => {
      const on = (attr, fn) => box.querySelectorAll(`[${attr}]`).forEach(b => b.addEventListener('click', async () => {
        const beside = [...box.querySelectorAll('button')].filter(x => !x.disabled);
        beside.forEach(x => { x.disabled = true; });
        try { await fn(b.getAttribute(attr)); } catch (e) { beside.forEach(x => { x.disabled = false; }); return; }
        paint();
        if (onDone) onDone();
      }));
      on('data-rsvp-a', a => set(teamId, eventKey, viewerName, a));
      on('data-ride-offer', n => offerRide(teamId, eventKey, n, viewerName, legacyDriving));
      on('data-ride-ok', n => confirmRide(teamId, eventKey, n));
      on('data-ride-drop', n => takeBack(teamId, eventKey, n, viewerName));
      on('data-seats', s => setSeats(teamId, eventKey, viewerName, Number(s) || null));
    };
    paint();
  }

  window.Rsvp = {
    detailHtml, wireDetail, summary, panelHtml, sheetHtml, wireSheet,
    sameAs, ensureLoaded, answers, set, chipHtml, listHtml, wireList, wireChips, gameKey, practiceKey, fieldKey,
    rideFor, offerRide, confirmRide, dropRide, takeBack, setSeats, driversOf,
    _test: { whoKey, merge, counts, rideState, driverState, openSeats, seatsLine, summary, gameKey, practiceKey, fieldKey },
  };
})();
