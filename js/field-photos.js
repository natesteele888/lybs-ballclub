/* ============================================================
   Field photos -- one photo per field, shown faded behind that
   field's games and practices on Up Next (Nathan, Dec 3: "pictures
   of each one of those fields... a semi-transparent gradient in the
   background").

     fieldSched/photos/{fieldId} = 'data:image/jpeg;base64,...'

   The board sets it in Field Time > Settings (settingHtml/wireSetting
   below). The picked file is shrunk to 1000px wide and saved as a
   JPEG under ~250 KB, right in the database, so it needs no other
   account. Fields only: the help text asks for a photo of the field
   with nobody in it. A field with no photo keeps the plain card.

   Which field an event is at:
     - a Field Time booking carries its fieldId;
     - a Schedule game or Practice has free-text location, matched
       to a field by name ("Fitzgerald Softball"), or by site
       ("Marshall Park") when only one field there fits, or only one
       of them is the team's (matchField; tests/family.test.js).
   ============================================================ */
(function () {
  const ROOT = 'fieldSched/photos';
  const MAX_W = 1000, MAX_CHARS = 340000;
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  let cache = null, cacheAt = 0;

  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // fields: {fieldId: {name, site}}; teamFields: field ids the team plays on.
  function matchField(fields, place, teamFields) {
    const p = ' ' + norm(place) + ' ';
    if (!p.trim()) return null;
    const ids = Object.keys(fields || {});
    const has = s => { const n = norm(s); return n && p.indexOf(' ' + n + ' ') >= 0; };
    const byName = ids.filter(id => has(fields[id].name));
    if (byName.length) return byName.sort((a, b) => norm(fields[b].name).length - norm(fields[a].name).length)[0];
    const bySite = ids.filter(id => has(fields[id].site));
    if (bySite.length === 1) return bySite[0];
    const mine = bySite.filter(id => (teamFields || []).indexOf(id) >= 0);
    return mine.length === 1 ? mine[0] : null;
  }

  async function all(force) {
    if (!force && cache && Date.now() - cacheAt < 10 * 60 * 1000) return cache;
    cache = (await window.dbGet(ROOT).catch(() => null)) || {};
    cacheAt = Date.now();
    return cache;
  }
  async function get(fieldId) { return fieldId ? (await all())[fieldId] || null : null; }

  // Paint the photo behind a card. The gradient itself is in css/styles.css.
  function apply(el, data) {
    if (!el || !data || !/^data:image\//.test(data)) return;
    el.style.setProperty('--fieldPhoto', `url("${data}")`);
    el.classList.add('hasFieldPhoto');
  }

  // Shrink a picked file to a JPEG data URL small enough for the database.
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = Math.min(MAX_W, img.naturalWidth || MAX_W), q = 0.78, out = '';
        for (let i = 0; i < 6; i++) {
          const h = Math.round(w * (img.naturalHeight / img.naturalWidth || 0.6));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          out = c.toDataURL('image/jpeg', q);
          if (out.length <= MAX_CHARS) return resolve(out);
          w = Math.round(w * 0.8); q = Math.max(0.5, q - 0.08);
        }
        reject(new Error('too big'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
      img.src = url;
    });
  }

  // Field Time > Settings, for the board.
  function settingHtml(fieldId, data) {
    return `<div class="fieldPhotoSet" data-photo-field="${esc(fieldId)}">
      <div class="fieldPhotoPreview${data ? ' hasFieldPhoto' : ''}"${data ? ` style="--fieldPhoto:url('${esc(data)}')"` : ''}><span>${data ? 'How it shows when a game or practice here is opened' : 'No photo yet: games and practices here open without one'}</span></div>
      <div class="fieldPhotoBtns">
        <label class="btn btnSmall btnGhost">${data ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" data-photo-pick hidden></label>
        ${data ? '<button class="btn btnSmall btnGhost" type="button" data-photo-clear>Remove</button>' : ''}
      </div>
      <p class="helpText">A photo of the field itself with nobody in it. Families see it faded behind this field’s games and practices. It saves right away.</p>
    </div>`;
  }
  function wireSetting(el, fieldId, onDone) {
    const box = el.querySelector(`[data-photo-field="${CSS.escape(fieldId)}"]`);
    if (!box) return;
    const redraw = data => { box.outerHTML = settingHtml(fieldId, data); wireSetting(el, fieldId, onDone); if (onDone) onDone(data); };
    const pick = box.querySelector('[data-photo-pick]');
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0];
      if (!f) return;
      let data;
      try { data = await shrink(f); } catch (e) { window.showToast('That file didn’t work as a photo. Try a JPEG or PNG.'); return; }
      try { await window.dbPut(`${ROOT}/${fieldId}`, data); } catch (e) { return; }
      if (cache) cache[fieldId] = data;
      window.showToast('Field photo saved.', 'info');
      redraw(data);
    });
    const clear = box.querySelector('[data-photo-clear]');
    if (clear) clear.addEventListener('click', async () => {
      try { await window.dbPut(`${ROOT}/${fieldId}`, null); } catch (e) { return; }
      if (cache) delete cache[fieldId];
      redraw(null);
    });
  }

  window.FieldPhotos = { all, get, apply, matchField, settingHtml, wireSetting, _test: { matchField, norm } };
})();
