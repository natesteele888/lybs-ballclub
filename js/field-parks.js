/* ============================================================
   Field parks: a picture of each field behind every card that shows a
   place (Nathan, Jan 2 2027: "let's use the 3D parks we created... the
   background image for the location cards in the coaches app").

   The pictures are stills of Cage Night's 3D parks, sized by
   scripts/field-parks.py into assets/fields/{file}-{width}.webp. They
   ship with the app, so the database holds none of them, and a phone
   takes the small one. A photo the board adds in the app
   (js/field-photos.js) still goes first in Directions.

   FieldParks.html(fieldId, shape)  what goes first inside a card:
     the picture under a dark fade, or plain grass for a field with none.
     shape 'row' (wide and short), 'card', 'wide' (a banner or a computer)
   FieldParks.has(fieldId)
   The card itself needs the class fpCard. Styles: css/one-app.css.
   Loaded only where SCHEDULE_CONFIG.oneApp is on.
   ============================================================ */
(function () {
  // fieldId: the picture, and the spot in it (across, down) a tight crop keeps.
  const PARKS = window.FIELD_PARKS || {};
  const WIDTHS = [640, 1280, 2400], SIZES = { row: '(min-width: 900px) 760px, 100vw', card: '(min-width: 900px) 620px, 100vw', wide: '(min-width: 900px) 1100px, 100vw', mini: '(min-width: 900px) 400px, 50vw' };
  const src = (p, w) => `assets/fields/${p.file}-${w}.webp${p.v ? `?v=${p.v}` : ''}`;
  const has = id => !!PARKS[id];
  function html(id, shape) {
    const p = PARKS[id], at = p && ((shape === 'row' && p.row) || p.at || [50, 50]);
    return `<span class="fpPic fp-${shape || 'card'}" aria-hidden="true">${p ? `<img src="${src(p, 640)}" srcset="${WIDTHS.map(w => `${src(p, w)} ${w}w`).join(', ')}" sizes="${SIZES[shape] || SIZES.card}" alt="" decoding="async" style="object-position:${at[0]}% ${at[1]}%">` : ''}</span>`;
  }
  // No signal, or a picture that isn't there: the grass under it shows instead.
  document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList.contains('fpPic')) i.remove(); }, true);
  window.FieldParks = { html, has };
})();
