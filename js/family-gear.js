/* ============================================================
   Family gear -- each family keeps its own player's gear list, with
   photos, and the coach can see every player's (Nathan, Dec 3: "the
   family puts in their own equipment and their images of them, and
   then the coach is able to see the equipment of all the kids", e.g.
   to find whose glove got left in the dugout).

     teamGear/{teamId}/{uid}         {by, items: {id: {name, kid, note, at, photo}}}
     teamGearPhotos/{teamId}/{uid}/{id} = 'data:image/jpeg;base64,...'

   uid is the family's own Google sign-in, so a family reads and writes
   only its own list, and the team's coaches and the board read all of
   them (database.rules.json, teamGear / teamGearPhotos). Other families
   can't see it. Both live outside teams/{teamId}, whose read rule lets
   every family on the team read everything under it. A photo is
   redrawn on the phone at 900px or less before it's saved, which also
   drops its location and camera details; photos load one at a time,
   only when shown. Nothing here is public or in the repo.

   window.FamilyGear.render(el, opts)
     opts.teamId, opts.uid (Google sign-in or null), opts.name,
     opts.isCoach, opts.isBoard
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const MAX_CHARS = 340000;
  const photoCache = {};
  const base = (t, uid) => `teamGear/${t}${uid ? '/' + uid : ''}`;
  const photoPath = (t, uid, id) => `teamGearPhotos/${t}/${uid}/${id}`;
  const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const IDEAS = ['Glove', 'Bat', 'Helmet', 'Cleats', 'Batting gloves', 'Catcher’s gear', 'Bag'];

  // Matches the words someone types ("blue glove") against a gear item.
  function matches(item, family, q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const hay = [item.name, item.kid, item.note, family].join(' ').toLowerCase();
    return words.every(w => hay.indexOf(w) >= 0);
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let edge = 900, q = 0.8;
        for (let i = 0; i < 6; i++) {
          const k = Math.min(1, edge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const out = c.toDataURL('image/jpeg', q);
          if (out.length <= MAX_CHARS) return resolve(out);
          edge = Math.round(edge * 0.8); q = Math.max(0.5, q - 0.08);
        }
        reject(new Error('too big'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
      img.src = url;
    });
  }
  function loadPhoto(t, uid, id) {
    const k = `${t}/${uid}/${id}`;
    if (!photoCache[k]) photoCache[k] = window.dbGet(photoPath(t, uid, id)).catch(() => null);
    return photoCache[k];
  }
  function fillPhotos(el, t) {
    el.querySelectorAll('[data-gear-photo]').forEach(box => {
      const [uid, id] = box.dataset.gearPhoto.split('|');
      loadPhoto(t, uid, id).then(data => {
        if (data && /^data:image\//.test(data)) box.innerHTML = `<img src="${esc(data)}" alt="" loading="lazy">`;
      });
    });
  }
  function itemRow(uid, id, it, mine) {
    return `<div class="gearItem">
      <div class="gearThumb" ${it.photo ? `data-gear-photo="${esc(uid)}|${esc(id)}" role="button" tabindex="0" aria-label="See the photo"` : ''}>${it.photo ? '' : '<span aria-hidden="true">🧤</span>'}</div>
      <div class="gearMain"><div class="gearName">${esc(it.name)}${it.kid ? ` <span class="gearKid">${esc(it.kid)}</span>` : ''}</div>${it.note ? `<div class="gearNote">${esc(it.note)}</div>` : ''}</div>
      ${mine ? `<div class="gearAct"><button class="btn btnTiny btnGhost" type="button" data-gear-edit="${esc(id)}">Edit</button></div>` : ''}
    </div>`;
  }
  function formHtml(it) {
    it = it || {};
    return `<div class="gearForm">
      <label>What is it<input data-g="name" maxlength="60" list="gearIdeas" placeholder="Glove" value="${esc(it.name || '')}"></label>
      <datalist id="gearIdeas">${IDEAS.map(i => `<option value="${esc(i)}">`).join('')}</datalist>
      <label>Player’s first name<input data-g="kid" maxlength="40" placeholder="So the coach knows whose it is" value="${esc(it.kid || '')}"></label>
      <label>Anything that tells it apart<input data-g="note" maxlength="200" placeholder="Blue Rawlings, 11 inch, name on the strap" value="${esc(it.note || '')}"></label>
      <label class="btn btnSmall btnGhost gearPick">${it.photo ? 'Change the photo' : 'Add a photo'}<input type="file" accept="image/*" data-g="photo" hidden></label>
      <div class="gearPicked helpText" data-g-picked></div>
    </div>`;
  }

  async function render(el, opts) {
    opts = opts || {};
    const t = opts.teamId, staff = !!(opts.isCoach || opts.isBoard), uid = opts.uid;
    el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    if (staff) return renderCoach(el, t);
    if (!uid) {
      el.innerHTML = `<div class="sectionLabel">My player’s gear</div><div class="detailCard"><p class="helpText" style="margin:0;">Sign in with your own Google account (not the team sign-in) to keep your player’s gear list here, with photos. Only you and your coach see it.</p></div>`;
      return;
    }
    const mine = (await window.dbGet(base(t, uid)).catch(() => null)) || {};
    const items = mine.items || {};
    const ids = Object.keys(items).sort((a, b) => (items[a].at || 0) - (items[b].at || 0));
    el.innerHTML = `
      <div class="sectionLabel">My player’s gear</div>
      <div class="detailCard">
        <p class="helpText" style="margin:0 0 8px;">Only you and your coach see this, so a lost glove finds its way home.</p>
        ${ids.length ? `<div class="gearList">${ids.map(id => itemRow(uid, id, items[id], true)).join('')}</div>` : '<p class="helpText">Nothing yet. Add the glove, the bat, the helmet...</p>'}
        <button class="btn btnSmall" type="button" data-gear-add style="width:100%;margin-top:8px;">+ Add gear</button>
      </div>`;
    fillPhotos(el, t);
    wirePhotoTaps(el, t);
    el.querySelector('[data-gear-add]').addEventListener('click', () => openForm(el, opts, mine, null));
    el.querySelectorAll('[data-gear-edit]').forEach(b => b.addEventListener('click', () => openForm(el, opts, mine, b.dataset.gearEdit)));
  }

  function wirePhotoTaps(el, t) {
    el.querySelectorAll('[data-gear-photo]').forEach(box => box.addEventListener('click', () => {
      const [uid, id] = box.dataset.gearPhoto.split('|');
      loadPhoto(t, uid, id).then(data => { if (data) window.openInfoModal('Gear photo', `<img class="gearBig" src="${esc(data)}" alt="">`); });
    }));
  }

  function openForm(el, opts, mine, id) {
    const t = opts.teamId, uid = opts.uid, it = id ? (mine.items || {})[id] : null;
    window.openInfoModal(it ? 'Edit gear' : 'Add gear', formHtml(it) + `
      <div class="detailActions">
        ${it ? '<button class="btn btnGhost" type="button" data-g-del>Remove</button>' : ''}
        <button class="btn" type="button" data-g-save>Save</button>
      </div>`);
    const body = document.getElementById('infoModalBody');
    let photo = null;
    const pick = body.querySelector('[data-g="photo"]');
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0];
      if (!f) return;
      try { photo = await shrink(f); body.querySelector('[data-g-picked]').textContent = 'Photo ready.'; }
      catch (e) { window.showToast('That file didn’t work as a photo. Try a JPEG or PNG.'); }
    });
    const close = () => { const c = document.getElementById('infoModalClose'); if (c) c.click(); };
    body.querySelector('[data-g-save]').addEventListener('click', e => window.withBusyButton(e.currentTarget, 'Saving…', async () => {
      const v = k => body.querySelector(`[data-g="${k}"]`).value.trim();
      if (!v('name')) { window.showToast('Say what it is, like Glove.'); return; }
      const gid = id || newId();
      const rec = { name: v('name').slice(0, 60), at: Date.now() };
      if (v('kid')) rec.kid = v('kid').slice(0, 40);
      if (v('note')) rec.note = v('note').slice(0, 200);
      if (photo || (it && it.photo)) rec.photo = true;
      const u = { [`${base(t, uid)}/items/${gid}`]: rec, [`${base(t, uid)}/by`]: String(opts.name || 'Family').slice(0, 60) };
      try {
        if (photo) await window.dbPut(photoPath(t, uid, gid), photo);
        await window.dbUpdate(u);
      } catch (err) { return; }
      if (photo) photoCache[`${t}/${uid}/${gid}`] = Promise.resolve(photo);
      close();
      render(el, opts);
    }));
    const del = body.querySelector('[data-g-del]');
    if (del) del.addEventListener('click', e => window.withBusyButton(e.currentTarget, 'Removing…', async () => {
      try {
        await window.dbPut(`${base(t, uid)}/items/${id}`, null);
        if (it && it.photo) await window.dbPut(photoPath(t, uid, id), null);
      } catch (err) { return; }
      close();
      render(el, opts);
    }));
  }

  async function renderCoach(el, t) {
    const all = (await window.dbGet(base(t)).catch(() => null)) || {};
    const fams = Object.keys(all).filter(u => all[u] && all[u].items && Object.keys(all[u].items).length)
      .sort((a, b) => String(all[a].by || '').localeCompare(String(all[b].by || '')));
    let q = '';
    function draw() {
      const groups = fams.map(u => {
        const items = all[u].items, ids = Object.keys(items).filter(id => matches(items[id], all[u].by, q));
        return ids.length ? `<div class="gearFam"><div class="gearFamName">${esc(all[u].by || 'A family')}</div>${ids.map(id => itemRow(u, id, items[id], false)).join('')}</div>` : '';
      }).join('');
      el.querySelector('[data-gear-list]').innerHTML = groups || `<p class="helpText">${fams.length ? 'Nothing matches.' : 'No family has added gear yet. Each family adds its own on this tab.'}</p>`;
      fillPhotos(el, t);
      wirePhotoTaps(el, t);
    }
    el.innerHTML = `
      <div class="sectionLabel">Players’ gear</div>
      <div class="detailCard">
        <p class="helpText" style="margin:0 0 8px;">Each family adds its own player’s gear. Only the team’s coaches and the board see all of it.</p>
        ${fams.length ? '<input class="gearSearch" type="search" placeholder="Find gear, like blue glove" aria-label="Find gear" data-gear-q>' : ''}
        <div data-gear-list></div>
      </div>`;
    const qi = el.querySelector('[data-gear-q]');
    if (qi) qi.addEventListener('input', () => { q = qi.value; draw(); });
    draw();
  }

  window.FamilyGear = { render, _test: { matches } };
})();
