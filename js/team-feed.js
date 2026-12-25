/* ============================================================
   Team Feed -- the team's own photo wall and shout-outs, behind
   sign-in. Families post, the coach (or the board) says yes, and
   only then does the rest of the team see it. GameChanger stays the
   stats hub; this is where the team's moments live.

   Who can do what (database.rules.json, teamFeed/):
     - Anyone signed in to the team sees approved posts.
     - A family signed in with their own Google account (an approved
       family, access/{teamId}/{uid}) can post. It waits for the coach.
       The shared team login code can look but not post: a post needs
       a real person behind it so the coach knows who sent it.
     - The coach (and the board) sees what's waiting, lets it in or
       says not now with a reason, and can take down any post. A
       coach's own post goes straight up.

   Data:
     teamFeed/{teamId}/posts/{pid}   {kind:'photo'|'shout', text, by, uid, at, ok, okBy, photo}
     teamFeed/{teamId}/photos/{pid}  {type, data, w, h}  -- loaded one at a time, only when shown
     teamFeed/{teamId}/queue/{pid}   {uid, by, kind, text, st:'pending'|'declined', why, at, type, data, w, h}
     teamFeed/{teamId}/mine/{uid}/{pid} = true -- so a family can find their own waiting posts
   A photo is redrawn on the phone at no more than 1280px before it
   leaves (SocialSubmit.shrink), which also strips its location and
   camera details. Nothing here is public, and nothing is committed to
   the repo. Moving approved photos into the league's shared Drive
   library (info@) needs the league's Apps Script side, which isn't in
   this app.

   window.TeamFeed.render(el, opts)
     opts.teamId, opts.isCoach, opts.isBoard, opts.name,
     opts.uid      -- the signed-in Google account's uid, or null
     opts.personal -- true when signed in as a person (not a shared code)
   ============================================================ */
(function () {
  const PAGE = 20;
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const base = t => `teamFeed/${t}`;
  const photoCache = {};

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  function newId(now, rand) { return (now || Date.now()).toString(36) + ((rand || Math.random)().toString(36).slice(2, 8)); }
  function cleanText(t) { return String(t || '').replace(/\s+\n/g, '\n').trim().slice(0, 500); }
  function queueRecord(o) {
    const rec = { uid: o.uid, by: String(o.by || 'A family').slice(0, 60), kind: o.photo ? 'photo' : 'shout', text: cleanText(o.text), st: 'pending', at: o.now };
    if (o.photo) Object.assign(rec, { type: 'image/jpeg', data: o.photo.data, w: o.photo.w, h: o.photo.h });
    return rec;
  }
  // Coach says yes: the post, its photo, and the waiting copy gone, in one update.
  function approveUpdates(teamId, pid, q, okBy, now) {
    const post = { kind: q.kind, text: q.text || '', by: q.by, uid: q.uid, at: q.at, ok: now, okBy: String(okBy || 'Coach').slice(0, 60), photo: !!q.data };
    const u = {
      [`${base(teamId)}/posts/${pid}`]: post,
      [`${base(teamId)}/queue/${pid}`]: null,
      [`${base(teamId)}/mine/${q.uid}/${pid}`]: null,
    };
    if (q.data) u[`${base(teamId)}/photos/${pid}`] = { type: q.type || 'image/jpeg', data: q.data, w: q.w || 0, h: q.h || 0 };
    return u;
  }
  function coachPostUpdates(teamId, pid, o) {
    const post = { kind: o.photo ? 'photo' : 'shout', text: cleanText(o.text), by: String(o.by || 'Coach').slice(0, 60), uid: o.uid || 'coach', at: o.now, ok: o.now, okBy: String(o.by || 'Coach').slice(0, 60), photo: !!o.photo };
    const u = { [`${base(teamId)}/posts/${pid}`]: post };
    if (o.photo) u[`${base(teamId)}/photos/${pid}`] = { type: 'image/jpeg', data: o.photo.data, w: o.photo.w, h: o.photo.h };
    return u;
  }
  function newestFirst(obj) { return Object.keys(obj || {}).map(id => Object.assign({ id }, obj[id])).sort((a, b) => (b.ok || b.at || 0) - (a.ok || a.at || 0)); }
  function ago(at, now) {
    const m = Math.floor(((now || Date.now()) - at) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hr ago`;
    const d = Math.round(h / 24);
    return d < 8 ? `${d} day${d === 1 ? '' : 's'} ago` : new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function shrinkPhoto(file) {
    const S = window.SocialSubmit;
    const go = S && S.shrink ? S.shrink(file, 1280, 0.82) : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res({ dataUrl: r.result }); r.onerror = rej; r.readAsDataURL(file); });
    return go.then(({ dataUrl }) => new Promise(res => {
      const img = new Image();
      img.onload = () => res({ data: dataUrl, w: img.width, h: img.height });
      img.onerror = () => res({ data: dataUrl, w: 0, h: 0 });
      img.src = dataUrl;
    }));
  }

  async function loadPhoto(teamId, pid) {
    const k = teamId + '/' + pid;
    if (!photoCache[k]) photoCache[k] = window.dbGet(`${base(teamId)}/photos/${pid}`).catch(() => null);
    return photoCache[k];
  }

  async function render(el, opts) {
    opts = opts || {};
    // readOnly: a fan the inviting parent let see the feed (js/fan-view.js).
    // They read the posts and nothing else: no posting, no waiting list.
    const ro = !!opts.readOnly;
    const t = opts.teamId, coach = !ro && !!(opts.isCoach || opts.isBoard);
    const canPost = !ro && (coach || !!(opts.personal && opts.uid));
    el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    let failed = false;
    const [posts, queue, mine] = await Promise.all([
      window.dbGet(`${base(t)}/posts`).catch(() => { failed = true; return null; }),
      coach ? window.dbGet(`${base(t)}/queue`).catch(() => null) : null,
      !coach && !ro && opts.uid ? window.dbGet(`${base(t)}/mine/${opts.uid}`).catch(() => null) : null,
    ]);
    let myQueue = [];
    if (mine) {
      const got = await Promise.all(Object.keys(mine).map(pid => window.dbGet(`${base(t)}/queue/${pid}`).catch(() => null).then(q => q && Object.assign({ id: pid }, q))));
      myQueue = got.filter(Boolean).sort((a, b) => b.at - a.at);
    }
    const waiting = newestFirst(queue).filter(q => q.st === 'pending').reverse();
    const list = newestFirst(posts);
    let shown = PAGE;
    let photo = null;

    function postHtml(p) {
      return `
        <article class="feedPost">
          ${p.photo ? `<div class="feedPhoto" data-feed-photo="${esc(p.id)}"><div class="feedPhotoWait">Loading photo&hellip;</div></div>` : ''}
          ${p.text ? `<p class="feedText">${esc(p.text)}</p>` : ''}
          <div class="feedMeta"><span>${esc(p.by)}</span><span>${esc(ago(p.ok || p.at))}</span>
            ${coach ? `<button class="feedRemove" type="button" data-feed-del="${esc(p.id)}" aria-label="Take down this post">Take down</button>` : ''}</div>
        </article>`;
    }
    function waitingHtml(q, mineOnly) {
      return `
        <div class="feedWaiting${q.st === 'declined' ? ' feedDeclined' : ''}">
          ${q.data ? `<img class="feedWaitImg" src="${esc(q.data)}" alt="Photo waiting for approval">` : ''}
          <div class="feedWaitBody">
            ${q.text ? `<p class="feedText">${esc(q.text)}</p>` : ''}
            <div class="feedMeta"><span>${mineOnly ? (q.st === 'declined' ? 'Not posted' : 'Waiting for the coach') : 'From ' + esc(q.by)}</span><span>${esc(ago(q.at))}</span></div>
            ${q.st === 'declined' && q.why ? `<p class="feedWhy">Coach: “${esc(q.why)}”</p>` : ''}
            <div class="familyJoinRow">
              ${mineOnly
                ? `<button class="btn btnSmall btnGhost" type="button" data-feed-cancel="${esc(q.id)}">${q.st === 'declined' ? 'Clear' : 'Take it back'}</button>`
                : `<button class="btn btnSmall" type="button" data-feed-ok="${esc(q.id)}">Post it</button>
                   <button class="btn btnSmall btnGhost" type="button" data-feed-no="${esc(q.id)}">Not now</button>`}
            </div>
          </div>
        </div>`;
    }

    function draw() {
      el.innerHTML = ro ? `
        ${list.length ? list.slice(0, shown).map(postHtml).join('') : `<div class="emptyState">${failed ? 'Couldn’t load the feed. Check your signal and try again.' : 'Nothing posted yet.'}</div>`}
        ${list.length > shown ? '<button class="btn btnGhost" id="feedMore" type="button" style="width:100%;">Show more</button>' : ''}` : `
        <div class="drillHero">
          <div class="drillHeroTitle">Team Feed</div>
          <div class="drillHeroSub">Photos and shout-outs from the team. Only the team sees them${coach ? '' : ', and the coach okays each one first'}.</div>
        </div>
        ${canPost ? `
          <div class="detailCard feedCompose">
            <textarea id="feedText" maxlength="500" rows="2" placeholder="Shout-out, great catch, team dinner..." aria-label="What to post"></textarea>
            <div id="feedPreview"></div>
            <div class="familyJoinRow">
              <label class="btn btnGhost btnSmall feedPick">Add a photo<input id="feedFile" type="file" accept="image/*" hidden></label>
              <button class="btn btnSmall" id="feedSend" type="button">${coach ? 'Post' : 'Send to coach'}</button>
            </div>
          </div>` : `<p class="helpText">To post, sign in with your own Google account (team code + coach's OK).</p>`}
        ${coach && waiting.length ? `<div class="sectionLabel">Waiting for your OK (${waiting.length})</div>${waiting.map(q => waitingHtml(q, false)).join('')}` : ''}
        ${myQueue.length ? `<div class="sectionLabel">Your posts</div>${myQueue.map(q => waitingHtml(q, true)).join('')}` : ''}
        <div class="sectionLabel">Latest</div>
        ${list.length ? list.slice(0, shown).map(postHtml).join('') : `<div class="emptyState">${failed ? 'Couldn’t load the feed. Check your signal and try again.' : 'Nothing posted yet. Be the first.'}</div>`}
        ${list.length > shown ? '<button class="btn btnGhost" id="feedMore" type="button" style="width:100%;">Show more</button>' : ''}`;
      wire();
      el.querySelectorAll('[data-feed-photo]').forEach(box => {
        loadPhoto(t, box.dataset.feedPhoto).then(ph => {
          box.innerHTML = ph && ph.data ? `<img src="${esc(ph.data)}" alt="Team photo" loading="lazy"${ph.w && ph.h ? ` width="${ph.w}" height="${ph.h}"` : ''}>` : '<div class="feedPhotoWait">Photo not available</div>';
        });
      });
    }

    function wire() {
      const file = el.querySelector('#feedFile');
      if (file) file.onchange = async () => {
        const f = file.files && file.files[0];
        if (!f) return;
        if (!/^image\//.test(f.type)) { window.showToast('Pick a photo.'); return; }
        const prev = el.querySelector('#feedPreview');
        prev.innerHTML = '<div class="helpText">Getting the photo ready&hellip;</div>';
        photo = await shrinkPhoto(f);
        prev.innerHTML = `<div class="feedPreview"><img src="${esc(photo.data)}" alt="Your photo"><button class="feedRemove" type="button" id="feedUnpick">Remove</button></div>`;
        prev.querySelector('#feedUnpick').onclick = () => { photo = null; file.value = ''; prev.innerHTML = ''; };
      };
      const send = el.querySelector('#feedSend');
      if (send) send.onclick = async () => {
        const text = cleanText(el.querySelector('#feedText').value);
        if (!text && !photo) { window.showToast('Add a photo or a few words.'); return; }
        if (photo && photo.data.length > 1900000) { window.showToast('That photo is too big. Try another.'); return; }
        const pid = newId();
        send.disabled = true;
        try {
          if (coach) {
            await window.dbUpdate(coachPostUpdates(t, pid, { text, photo, by: opts.name, uid: opts.uid, now: Date.now() }));
            window.showToast('Posted.');
          } else {
            const rec = queueRecord({ uid: opts.uid, by: opts.name, text, photo, now: Date.now() });
            await window.dbUpdate({ [`${base(t)}/queue/${pid}`]: rec, [`${base(t)}/mine/${opts.uid}/${pid}`]: true });
            window.showToast('Sent. It shows up once the coach okays it.');
          }
          render(el, opts);
        } catch (e) { send.disabled = false; }
      };
      el.querySelectorAll('[data-feed-ok]').forEach(b => b.onclick = async () => {
        const q = waiting.find(x => x.id === b.dataset.feedOk);
        b.disabled = true;
        try { await window.dbUpdate(approveUpdates(t, q.id, q, opts.name, Date.now())); } catch (e) { b.disabled = false; return; }
        render(el, opts);
      });
      el.querySelectorAll('[data-feed-no]').forEach(b => b.onclick = async () => {
        const q = waiting.find(x => x.id === b.dataset.feedNo);
        const why = window.prompt('A short reason the family will see (optional):', '');
        if (why === null) return;
        const rec = Object.assign({}, q, { st: 'declined', why: String(why).trim().slice(0, 160) });
        delete rec.id;
        if (!rec.why) delete rec.why;
        await window.dbPut(`${base(t)}/queue/${q.id}`, rec);
        render(el, opts);
      });
      el.querySelectorAll('[data-feed-cancel]').forEach(b => b.onclick = async () => {
        const pid = b.dataset.feedCancel;
        await window.dbUpdate({ [`${base(t)}/queue/${pid}`]: null, [`${base(t)}/mine/${opts.uid}/${pid}`]: null });
        render(el, opts);
      });
      el.querySelectorAll('[data-feed-del]').forEach(b => b.onclick = async () => {
        if (!(await window.confirmModal('Take this post down for everyone?'))) return;
        const pid = b.dataset.feedDel;
        await window.dbUpdate({ [`${base(t)}/posts/${pid}`]: null, [`${base(t)}/photos/${pid}`]: null });
        delete photoCache[t + '/' + pid];
        render(el, opts);
      });
      const more = el.querySelector('#feedMore');
      if (more) more.onclick = () => { shown += PAGE; draw(); };
    }
    draw();
  }

  // For Up Next: the newest approved post, and how many are waiting (coach).
  async function latest(teamId) {
    const posts = newestFirst(await window.dbGet(`${base(teamId)}/posts`).catch(() => null));
    return posts[0] || null;
  }
  async function waitingCount(teamId) {
    const q = await window.dbGet(`${base(teamId)}/queue`).catch(() => null);
    return newestFirst(q).filter(x => x.st === 'pending').length;
  }

  window.TeamFeed = {
    render, latest, waitingCount, loadPhoto,
    _test: { newId, cleanText, queueRecord, approveUpdates, coachPostUpdates, newestFirst, ago },
  };
})();
