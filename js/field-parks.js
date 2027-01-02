/* ============================================================
   Field parks: a picture of each field on every card that shows a
   place (Nathan, Jan 2 2027: "let's use the 3D parks we created... the
   background image for the location cards in the coaches app", then
   "they need to be positioned in the way that you'll be able to see.
   Some of them are cut off by the word"). So the picture has its own
   part of the card and the words sit beside or under it, never on it.

   The pictures are stills of Cage Night's 3D parks. scripts/field-parks.py
   crops each to home plate, the infield and the dugouts
   (scripts/field-parks.json) as assets/fields/{file}-{shape}-{width}.webp.
   They ship with the app, so the database holds none of them, and a phone
   takes the small one. A photo the board adds in the app
   (js/field-photos.js) still goes first in Directions.

   FieldParks.html(fieldId, where)  goes first inside a card:
     the picture, or a drawn diamond for a field with none.
     where 'row' (a date's card), 'mini' (a tile), 'card', 'wide',
     'strip' (the scoreboard during a game: long and short),
     'hero' (Home's card for today's game, which plays the field's video if it has one)
   FieldParks.wake(el)  starts that video, quiet and looping, over the still
     (Nathan, Jan 2: "a little like 360 video... Just have it on that one,
     but not on the lower coming up cards"). The still stays when there is
     no video, when it won't play, and when the phone asks for less motion or
     less data; the video's first frame shows while it loads. It stops off
     screen. assets/fields/{file}-360.mp4, and -360-small.mp4 for a phone.
   FieldParks.has(fieldId)
   The card itself needs the class fpCard. Styles: css/one-app.css.
   Loaded only where SCHEDULE_CONFIG.oneApp is on.
   ============================================================ */
(function () {
  const PARKS = window.FIELD_PARKS || {};
  const WIDTHS = [400, 800, 1400], SIZES = { row: '210px', mini: '(min-width: 900px) 280px, 50vw', card: '(min-width: 900px) 520px, 100vw', wide: '(min-width: 900px) 560px, 100vw', strip: '(min-width: 900px) 640px, 100vw' };
  const has = id => !!PARKS[id];
  const img = (p, shape, where) => { const src = w => `assets/fields/${p.file}-${shape}-${w}.webp${p.v ? `?v=${p.v}` : ''}`; return `<img src="${src(400)}" srcset="${WIDTHS.map(w => `${src(w)} ${w}w`).join(', ')}" sizes="${SIZES[where] || SIZES.card}" alt="" decoding="async">`; };
  // Where the video is about to play, its first frame stands in for the still, so nothing jumps.
  const plays = p => !!(p && p.video) && !calm() && !isOff();
  function html(id, where) {
    const p = PARKS[id], hero = where === 'hero';
    return `<span class="fpPic fp-${where || 'card'}" ${hero ? `data-park="${window.escapeHtml(id || '')}" ` : ''}aria-hidden="true">${p ? img(p, hero && plays(p) ? '360-first' : where === 'strip' ? 'strip' : 'view', where) : ''}</span>`;
  }
  // No signal, or a picture that isn't there: the still instead of the first frame, then the drawn diamond under it.
  const still = pic => { const i = pic && pic.querySelector('img'), p = pic && PARKS[pic.dataset.park]; if (i && p) i.outerHTML = img(p, 'view', 'hero'); };
  document.addEventListener('error', e => { const i = e.target, pic = i && i.parentNode; if (!i || i.tagName !== 'IMG' || !pic || !pic.classList.contains('fpPic')) return; if (/-360-first-/.test(i.src)) still(pic); else i.remove(); }, true);
  // One video for the page, kept as the card is drawn again, so it doesn't start over.
  let vid = null, seen = null;
  const OFF = 'lybsFieldVideoOff', isOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch (e) { return false; } };
  const calm = () => { const c = navigator.connection || {}; return window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.matchMedia('(prefers-reduced-data: reduce)').matches || !!c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || ''); };
  const go = () => { if (!vid || isOff() || document.hidden || !vid.isConnected) return; const p = vid.play(); if (p) p.catch(() => {}); };
  function wake(el) {
    const id = el && el.dataset.park, p = id && PARKS[id];
    if (seen) { seen.disconnect(); seen = null; }
    if (!p || !p.video || calm()) { if (vid) vid.pause(); return; }
    const url = `assets/fields/${p.video}${window.matchMedia('(min-width: 900px)').matches ? '' : '-small'}.mp4${p.v ? `?v=${p.v}` : ''}`;
    if (!vid || vid.dataset.park !== id || vid.error) {
      if (vid) vid.pause();
      vid = document.createElement('video'); vid.dataset.park = id;
      Object.assign(vid, { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: isOff() ? 'none' : 'auto', disableRemotePlayback: true }); ['muted', 'playsinline'].forEach(a => vid.setAttribute(a, '')); vid.tabIndex = -1;
      vid.addEventListener('playing', () => vid.classList.add('fpOn')); vid.addEventListener('error', () => { vid.classList.remove('fpOn'); still(vid.parentNode); const b = vid.closest('.fpCard'); const s = b && b.querySelector('.fpStop'); if (s) s.remove(); });
      vid.src = url;
    }
    el.append(vid);
    const card = el.closest('.fpCard'), btn = document.createElement('button'), face = () => { const off = isOff(); btn.setAttribute('aria-label', off ? 'Play the field video' : 'Pause the field video'); btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${off ? '<path d="M8 5.500v13l11-6.500z"/>' : '<path d="M7 6h3.500v12H7zM13.500 6H17v12h-3.500z"/>'}</svg>`; };
    btn.type = 'button'; btn.className = 'fpStop'; face(); card.append(btn);
    btn.addEventListener('click', e => { e.stopPropagation(); const off = !isOff(); try { if (off) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch (x) {} if (off) vid.pause(); else go(); face(); });
    if ('IntersectionObserver' in window) { seen = new IntersectionObserver(l => { if (l[l.length - 1].isIntersecting) go(); else vid.pause(); }); seen.observe(el); } else go();
  }
  document.addEventListener('visibilitychange', () => { if (!vid) return; if (document.hidden) vid.pause(); else go(); });
  window.FieldParks = { html, has, wake };
})();
