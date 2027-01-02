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
     'strip' (the scoreboard during a game: long and short)
   FieldParks.has(fieldId)
   The card itself needs the class fpCard. Styles: css/one-app.css.
   Loaded only where SCHEDULE_CONFIG.oneApp is on.
   ============================================================ */
(function () {
  const PARKS = window.FIELD_PARKS || {};
  const WIDTHS = [400, 800, 1400], SIZES = { row: '210px', mini: '(min-width: 900px) 280px, 50vw', card: '(min-width: 900px) 520px, 100vw', wide: '(min-width: 900px) 560px, 100vw', strip: '(min-width: 900px) 640px, 100vw' };
  const has = id => !!PARKS[id];
  function html(id, where) {
    const p = PARKS[id], shape = where === 'strip' ? 'strip' : 'view', src = w => `assets/fields/${p.file}-${shape}-${w}.webp${p.v ? `?v=${p.v}` : ''}`;
    return `<span class="fpPic fp-${where || 'card'}" aria-hidden="true">${p ? `<img src="${src(400)}" srcset="${WIDTHS.map(w => `${src(w)} ${w}w`).join(', ')}" sizes="${SIZES[where] || SIZES.card}" alt="" decoding="async">` : ''}</span>`;
  }
  // No signal, or a picture that isn't there: the drawn diamond under it shows instead.
  document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList.contains('fpPic')) i.remove(); }, true);
  window.FieldParks = { html, has };
})();
