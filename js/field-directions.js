/* ============================================================
   Directions pop-up (Nathan, Dec 3: "I want a pop-up showing a path to
   the game with simple distance and time. with some field info below.
   bathrooms, snack shack, pills for anything they have").

   Later that day: "instead of showing the path we should show a view of
   the field". So the route map is gone.

   Tapping Directions on a game or practice card (js/up-next.js) or a
   fan's game (js/fan-view.js) opens this instead of jumping straight to
   the map app:
     1. a view of the field: the same banner as the cards
        (js/field-photos.js), the league's own photo or plain grass, with
        the field's name and address;
     2. once they allow location, miles and minutes for the drive from
        where they are, and Open in Maps for turn-by-turn;
     3. pills for what the field has (restrooms, snack shack...) and its
        diamonds (bases at 60...).

   Free sources only, no key: the drive's miles and minutes come from the
   public OSRM server (router.project-osrm.org). If it can't be reached,
   an "about" distance and time are worked out here from the straight
   line, and say so.

   Location is asked for only when they tap Directions, once per pop-up,
   and never stored or sent anywhere but the route request. Say no and
   they get the field and Open in Maps.

   What a field has comes from the app's Facilities list
   (data/league-info.json, each Lunenburg field's `amenities` and
   `diamonds`, from its macleague.org Facilities page; Nathan, Dec 3:
   "there should be alot of that info within the facilities section").
   League admins (the board) can add or take off a pill per Field Time
   field in Field Time > Settings; that lands at fieldSched/amenities/{id}
   as {restrooms: true|false, ..., pin: {lat, lng}} and wins over the
   Facilities list. `pin` is for a field Facilities has no spot for.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const AMENITIES = [
    { k: 'restrooms', label: 'Restrooms' },
    { k: 'portapotty', label: 'Porta-potty' },
    { k: 'snack', label: 'Snack Shack' },
    { k: 'seating', label: 'Spectator seating' },
    { k: 'parking', label: 'Parking lot' },
    { k: 'lights', label: 'Lights' },
    { k: 'bleachers', label: 'Bleachers' },
    { k: 'playground', label: 'Playground' },
    { k: 'water', label: 'Water fountain' },
  ];
  const W = 340, H = 190, TILE = 256;

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  function parsePin(s) {
    const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(s || ''));
    if (!m) return null;
    const lat = Number(m[1]), lng = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  }
  function milesBetween(a, b) {
    const r = Math.PI / 180, R = 3958.8;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // When no road route comes back: roads run about 1.3x the straight line,
  // at about 30 mph on town roads.
  function estimate(a, b) {
    const mi = milesBetween(a, b) * 1.3;
    return { mi, min: Math.max(1, Math.round(mi / 30 * 60)) };
  }
  function fmtMiles(mi) { return mi < 0.2 ? 'under 0.2 mi' : `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`; }
  function fmtMins(min) { min = Math.max(1, Math.round(min)); return min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr ${min % 60 ? (min % 60) + ' min' : ''}`.trim(); }
  // Web Mercator, in pixels at zoom z.
  function px(p, z) {
    const s = TILE * 2 ** z, sin = Math.sin(p.lat * Math.PI / 180);
    return { x: (p.lng + 180) / 360 * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
  }
  // The zoom and corner that fit every point in a W x H box with a margin.
  function frame(points) {
    let z = 17;
    for (; z > 3; z--) {
      const q = points.map(p => px(p, z));
      const xs = q.map(v => v.x), ys = q.map(v => v.y);
      if (Math.max(...xs) - Math.min(...xs) <= W - 60 && Math.max(...ys) - Math.min(...ys) <= H - 50) break;
    }
    if (points.length === 1) z = Math.min(z, 15);
    const q = points.map(p => px(p, z)), xs = q.map(v => v.x), ys = q.map(v => v.y);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return { z, x0: cx - W / 2, y0: cy - H / 2 };
  }
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\bfields\b/g, 'field').trim();
  // The Facilities entry a place names ("Marshall Upper, Marshall Park",
  // "Fitzgerald Field"): home fields first, by full name, else by a first
  // word of four letters or more. The same match js/up-next.js uses for
  // where Directions goes.
  function facilityFor(facilities, place) {
    let p = ' ' + norm(place) + ' ';
    if (!p.trim()) return null;
    if (/ marshall (park )?(baseball|lower) /.test(p)) p = ' powell field '; // its old name
    const list = (facilities || []).slice().sort((x, y) => (y.home ? 1 : 0) - (x.home ? 1 : 0));
    const first = n => norm(n).split(' ')[0];
    // "Powell Field, Marshall Park" is Powell Field: the one named first.
    const at = f => p.indexOf(' ' + norm(f.name) + ' ');
    return list.filter(f => at(f) >= 0).sort((a, b) => at(a) - at(b))[0]
      || list.find(f => first(f.name).length >= 4 && p.indexOf(' ' + first(f.name) + ' ') >= 0) || null;
  }
  // What the field has: the Facilities list, then an admin's yes or no on top.
  function haveFor(fac, rec) {
    const base = new Set((fac && fac.amenities) || []), out = {};
    AMENITIES.forEach(a => { const v = rec && typeof rec[a.k] === 'boolean' ? rec[a.k] : base.has(a.k); if (v) out[a.k] = true; });
    return out;
  }
  // One of a park's fields shows its own diamond only: Fitzgerald Park Baseball
  // isn't its softball diamond, nor the one on another street.
  function diamondsAt(fac, name) {
    const sport = (String(name || '').match(/softball|baseball/i) || [''])[0].toLowerCase(), all = (fac && fac.diamonds) || [];
    return sport ? all.filter(d => d.toLowerCase().includes(sport) && !/\(\d+ /.test(d)) : all;
  }
  function pillsHtml(have, diamonds) {
    have = have || {};
    const on = AMENITIES.filter(a => have[a.k] === true);
    const dia = (diamonds || []).length ? `<div class="fdDiamonds">${diamonds.map(d => `<span>${esc(d)}</span>`).join('')}</div>` : '';
    if (!on.length) return dia + '<div class="helpText fdNoInfo">Nothing listed for this field in Facilities yet.</div>';
    return `<div class="fdPills">${on.map(a => `<span class="fdPill">${esc(a.label)}</span>`).join('')}</div>${dia}`;
  }
  // Which Field Time field a place names: by full name, else by a first
  // word only one field has ("Fitzgerald Field" -> Fitzgerald Softball).
  function fieldFor(fields, place) {
    const p = ' ' + norm(place) + ' ';
    if (!p.trim()) return null;
    if (window.FieldPhotos && window.FieldPhotos.matchField) { const id = window.FieldPhotos.matchField(fields, place); if (id) return id; }
    const ids = Object.keys(fields || {}).filter(id => [fields[id].name, fields[id].site].some(n => { const w = norm(n).split(' ')[0]; return w.length >= 4 && p.indexOf(' ' + w + ' ') >= 0; }));
    return ids.length === 1 ? ids[0] : null;
  }

  /* ---------- the pop-up ---------- */
  function here() {
    return new Promise(res => {
      if (!navigator.geolocation) return res(null);
      try {
        navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60e3 });
      } catch (e) { res(null); }
    });
  }
  async function road(a, b) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), 7000) : null;
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, ctl ? { signal: ctl.signal } : {});
      const j = await r.json();
      const rt = j && j.routes && j.routes[0];
      if (!rt) return null;
      return { mi: rt.distance / 1609.344, min: rt.duration / 60 };
    } catch (e) { return null; } finally { if (t) clearTimeout(t); }
  }
  const facilitiesNow = () => (window.LeagueInfo && window.LeagueInfo.ensureLoaded ? window.LeagueInfo.ensureLoaded().catch(() => null) : Promise.resolve(null)).then(i => (i && i.facilities) || []);

  // ev: {title, whenText, place, dest (from UpNext's directionsTo), fieldId?}
  async function open(ev) {
    if (!window.openInfoModal) return false;
    window.openInfoModal('Directions', '<div id="fdBody"><div class="emptyState">Loading&hellip;</div></div>');
    const body = document.getElementById('fdBody');
    if (!body) return true;
    const [fields, facilities, photos] = await Promise.all([window.dbGet('fieldSched/fields').catch(() => null), facilitiesNow(),
      window.FieldPhotos ? window.FieldPhotos.all().catch(() => ({})) : {}]);
    // Where to: the card's own (a league field's exact spot), else the place matched the same way.
    if (!ev.dest) ev = Object.assign({}, ev, { dest: window.UpNext && window.UpNext._test ? window.UpNext._test.directionsTo(ev.place, facilities) : ev.place });
    const fid = ev.fieldId || fieldFor(fields, ev.place);
    const rec = fid ? await window.dbGet(`fieldSched/amenities/${fid}`).catch(() => null) : null;
    const fac = facilityFor(facilities, ev.place) || (fid && fields && fields[fid] ? facilityFor(facilities, fields[fid].name) : null);
    const field = parsePin(ev.dest) || (rec && rec.pin && parsePin(`${rec.pin.lat},${rec.pin.lng}`)) || (fac && fac.lat != null ? { lat: fac.lat, lng: fac.lng } : null);
    const address = fac ? fac.address : (parsePin(ev.dest) ? '' : ev.dest || ev.place || '');
    const mapsHref = window.directionsLink ? window.directionsLink(ev.dest || ev.place) : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(ev.dest || ev.place || '');
    const fieldName = fid && fields && fields[fid] && fields[fid].name;
    const name = fieldName || (fac && fac.name) || ev.place || 'The field';
    const sub = fac && fac.name !== name ? `${fac.name} · ${address}` : address;
    // A view of the field, not the route (Nathan, Dec 3: "instead of showing
    // the path we should show a view of the field"): the same field banner
    // as the cards (js/field-photos.js), the league's photo or plain grass.
    const photoKey = window.FieldPhotos ? window.FieldPhotos.pick(photos, fid, fac) : '';
    const view = window.FieldPhotos ? `<div class="fdView">${window.FieldPhotos.bannerHtml(name, sub && sub !== name ? sub : '')}</div>`
      : `<div class="fdWhere"><b>${esc(name)}</b>${sub && sub !== name ? `<span>${esc(sub)}</span>` : ''}</div>`;
    function draw(status) {
      body.innerHTML = `
        <div class="fdHead"><b>${esc(ev.title || name)}</b>${ev.whenText ? `<span>${esc(ev.whenText)}</span>` : ''}</div>
        ${view}
        <div class="fdSum" data-fd-sum>${status}</div>
        <a class="btn fdOpen" href="${esc(mapsHref)}" target="_blank" rel="noopener" data-fd-maps>Open in Maps</a>
        <div class="sectionLabel">At the field</div>
        ${pillsHtml(haveFor(fac, rec), diamondsAt(fac, name))}`;
      const banner = body.querySelector('.fdView .fieldBanner');
      if (photoKey) window.FieldPhotos.apply(banner, photos[photoKey]);
      else if (window.FieldParks && banner) { banner.classList.add('fpCard'); banner.insertAdjacentHTML('afterbegin', window.FieldParks.html(fid, 'wide')); }
    }
    if (!field) { draw('<span class="fdMuted">Tap Open in Maps for the drive.</span>'); return true; }
    draw('<span class="fdMuted">Finding where you are&hellip;</span>');
    let from = await here(), sampleLabel = '';
    if (!from && open.demoFrom) { from = { lat: open.demoFrom.lat, lng: open.demoFrom.lng }; sampleLabel = open.demoFrom.label || 'a sample start'; }
    if (!document.body.contains(body)) return true;
    if (!from) { draw('<span class="fdMuted">Location is off. Open in Maps for the drive.</span>'); return true; }
    const r = await road(from, field);
    if (!document.body.contains(body)) return true;
    const sample = sampleLabel ? `<div class="fdMuted fdSampleFrom">This preview can’t use your phone’s location, so the drive starts from ${esc(sampleLabel)}. In the app it starts from where you are.</div>` : '';
    if (r) draw(`<b>${esc(fmtMiles(r.mi))}</b><span>·</span><b>${esc(fmtMins(r.min))}</b><span class="fdMuted">drive</span>${sample}`);
    else { const e = estimate(from, field); draw(`<b>about ${esc(fmtMiles(e.mi))}</b><span>·</span><b>about ${esc(fmtMins(e.min))}</b><span class="fdMuted">drive</span><div class="fdMuted">The road route didn’t load, so this is worked out from the straight line.</div>${sample}`); }
    return true;
  }

  /* ---------- league admins: add or take off a pill ---------- */
  function settingHtml(fieldId, rec, fac) {
    rec = rec || {};
    const have = haveFor(fac, rec);
    return `<div class="fdSet" data-fd-field="${esc(fieldId)}">
      <div class="fdPills">${AMENITIES.map(a => `<button type="button" class="fdPill fdPillPick${have[a.k] ? ' on' : ''}" aria-pressed="${!!have[a.k]}" data-fd-k="${a.k}">${esc(a.label)}</button>`).join('')}</div>
      <p class="helpText">${fac ? `Starts from ${esc(fac.name)} in Facilities.` : 'Facilities has nothing for this field yet.'} Tap to add or take one off. Families see these under Directions. It saves right away.</p>
      <label class="fdPinSet">Map pin (only if Directions can't find the field)<input data-fd-pin inputmode="decimal" placeholder="42.5548, -71.6923" value="${rec.pin ? esc(rec.pin.lat + ', ' + rec.pin.lng) : ''}"></label>
    </div>`;
  }
  function wireSetting(el, fieldId, fac) {
    const box = el.querySelector(`[data-fd-field="${CSS.escape(fieldId)}"]`);
    if (!box) return;
    const path = `fieldSched/amenities/${fieldId}`, base = new Set((fac && fac.amenities) || []);
    box.querySelectorAll('[data-fd-k]').forEach(b => b.addEventListener('click', async () => {
      const k = b.dataset.fdK, on = b.getAttribute('aria-pressed') !== 'true';
      try {
        // Same as Facilities: no override needed.
        await window.dbUpdate({ [`${path}/${k}`]: on === base.has(k) ? null : on });
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      } catch (e) { window.showToast("Couldn't save that just now."); }
    }));
    const pin = box.querySelector('[data-fd-pin]');
    pin.addEventListener('change', async () => {
      const v = pin.value.trim(), p = parsePin(v);
      if (v && !p) { window.showToast('A pin is two numbers: latitude, longitude.'); return; }
      try { await window.dbUpdate({ [`${path}/pin`]: p }); window.showToast(p ? 'Map pin saved.' : 'Map pin removed.', 'info'); }
      catch (e) { window.showToast("Couldn't save that just now."); }
    });
  }
  // Field Time > Settings: load the field, its Facilities entry and any admin changes, then draw.
  async function mountSetting(slot, fieldId) {
    const [field, facilities, rec] = await Promise.all([
      window.dbGet(`fieldSched/fields/${fieldId}`).catch(() => null), facilitiesNow(),
      window.dbGet(`fieldSched/amenities/${fieldId}`).catch(() => null),
    ]);
    const fac = facilityFor(facilities, field && field.name);
    slot.innerHTML = settingHtml(fieldId, rec, fac);
    wireSetting(slot, fieldId, fac);
  }

  window.FieldDirections = {
    open, settingHtml, wireSetting, mountSetting, pillsHtml, diamondsAt, haveFor, facilityFor, AMENITIES,
    _test: { parsePin, milesBetween, estimate, fmtMiles, fmtMins, frame, fieldFor, facilityFor, haveFor, pillsHtml },
  };
})();
