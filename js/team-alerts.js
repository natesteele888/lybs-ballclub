/* ============================================================
   Team alerts -- the phone buzz families get when a practice or
   game is called off, the weather turns, or the coach has news.

   Three ways an alert starts (each sent by functions/index.js, see
   functions/family-alerts.js for the words):
     1. A coach taps "Tell the team" (this file): practice cancelled,
        game cancelled, weather, a change, or anything else. Saved at
        teams/{teamId}/alerts/{aid} {kind, title, text, at, by}.
     2. The board taps "Tell every team" (this file, board only), e.g.
        all fields closed for weather: leagueAlerts/{aid}, same shape.
     3. On its own: a game on the Schedule tab marked cancelled or
        postponed, or moved, within the next two weeks; a practice
        removed or moved in that window; a Field Time booking dropped
        within the next week (functions/index.js onScheduleChange,
        onPracticesChange, onFieldOpened).
   Every alert is also shown in the app (Up Next and Home banner) for
   48 hours, so a family without alerts turned on still sees it.

   Who gets the buzz: every phone that turned alerts on while signed
   in to the team: families (pushSubs/{teamId}/family/{key}) and
   coaches (pushSubs/{teamId}/coach/{key}). The alert says the team,
   the event and the time, never anything about a player.

   The notification itself is branded: the Knight helmet as the
   small status-bar badge (a white silhouette, which is what Android
   needs, otherwise it shows a plain white square) and the full-color
   crest as the big icon (sw.js).

   Sending needs the Cloud Functions deployed, which needs the
   Firebase Blaze plan. Until then everything here still saves and
   shows in the app; there's just no buzz.
   ============================================================ */
(function () {
  const PUSH_KEY_URL = 'https://us-central1-lybs-ballclub.cloudfunctions.net/pushKey';
  const SHOW_FOR = 48 * 3600 * 1000;
  const LS_ON = 'ballclub.familyAlerts.on';
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const KINDS = {
    cancel: { label: 'Cancelled', icon: '✕' },
    weather: { label: 'Weather', icon: '☂' },
    change: { label: 'Change', icon: '↻' },
    note: { label: 'Team news', icon: '★' },
  };

  /* ---------- small pure pieces (tests/family.test.js) ---------- */
  function alertRecord(o) {
    const kind = KINDS[o.kind] ? o.kind : 'note';
    const rec = {
      kind,
      title: String(o.title || '').trim().slice(0, 80) || KINDS[kind].label,
      text: String(o.text || '').trim().slice(0, 240),
      at: o.now, by: String(o.by || 'Coach').slice(0, 60),
    };
    if (o.ref) rec.ref = String(o.ref).slice(0, 80);
    return rec;
  }
  // What the coach's preset buttons fill in, given an event from Up Next.
  function preset(kind, ev) {
    const what = ev ? `${ev.title} ${ev.whenText}` : '';
    if (kind === 'cancel') return { title: ev ? `${ev.kindLabel} cancelled` : 'Cancelled', text: ev ? `${what} is cancelled.` : '' };
    if (kind === 'weather') return { title: 'Weather update', text: ev ? `${what}: ` : 'Fields are closed today for weather.' };
    if (kind === 'change') return { title: ev ? `${ev.kindLabel} change` : 'Schedule change', text: ev ? `${what} has changed: ` : '' };
    return { title: 'Team news', text: '' };
  }
  function recent(list, now) {
    return list.filter(a => a && a.at && now - a.at < SHOW_FOR).sort((a, b) => b.at - a.at);
  }

  async function loadRecent(teamId) {
    const [mine, league] = await Promise.all([
      window.dbGet(`teams/${teamId}/alerts`).catch(() => null),
      window.dbGet('leagueAlerts').catch(() => null),
    ]);
    const all = Object.keys(mine || {}).map(id => Object.assign({ id, scope: 'team' }, mine[id]))
      .concat(Object.keys(league || {}).map(id => Object.assign({ id, scope: 'league' }, league[id])));
    return recent(all, Date.now());
  }

  function bannerHtml(alerts) {
    if (!alerts.length) return '';
    return alerts.slice(0, 3).map(a => `
      <div class="alertBanner alertBanner-${esc(a.kind)}" role="status">
        <span class="alertBannerIcon" aria-hidden="true">${(KINDS[a.kind] || KINDS.note).icon}</span>
        <div class="alertBannerBody">
          <div class="alertBannerTitle">${esc(a.title)}${a.scope === 'league' ? ' <span class="alertBannerScope">League</span>' : ''}</div>
          ${a.text ? `<div class="alertBannerText">${esc(a.text)}</div>` : ''}
          <div class="alertBannerMeta">${esc(a.by)} · ${esc(new Date(a.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div>
        </div>
      </div>`).join('');
  }

  /* ---------- this phone's alerts on/off ---------- */
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function isIos() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function b64urlToBytes(s) {
    const pad = '='.repeat((4 - (s.length % 4)) % 4), raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  async function subKey(endpoint) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
    return Array.from(new Uint8Array(h)).slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function onHere(teamId) { try { return (localStorage.getItem(LS_ON) || '').split(',').includes(teamId); } catch (e) { return false; } }
  function markOn(teamId, on) {
    try {
      const set = new Set((localStorage.getItem(LS_ON) || '').split(',').filter(Boolean));
      if (on) set.add(teamId); else set.delete(teamId);
      localStorage.setItem(LS_ON, Array.from(set).join(','));
    } catch (e) {}
  }
  // who: 'family' or 'coach'
  async function turnOn(teamId, who) {
    if (!pushSupported()) {
      window.showToast(isIos() && !standalone()
        ? 'On iPhone, alerts work once the app is on your Home Screen: tap Share, then Add to Home Screen, and open it from there.'
        : 'This browser can\'t show alerts. Alerts still show at the top of Up Next.');
      return false;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { window.showToast('Alerts are off for this app in your phone\'s settings.'); return false; }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const key = (await (await fetch(PUSH_KEY_URL)).text()).trim();
        if (!/^[A-Za-z0-9_-]{80,100}$/.test(key)) throw new Error('no push key');
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(key) });
      }
      const k = await subKey(sub.endpoint);
      await window.dbPut(`pushSubs/${teamId}/${who === 'coach' ? 'coach' : 'family'}/${k}`, { sub: sub.toJSON(), at: Date.now() });
      markOn(teamId, true);
      return true;
    } catch (e) {
      window.showToast('Couldn\'t turn on alerts just now. They need the app\'s alert service, which isn\'t switched on yet.');
      return false;
    }
  }
  async function turnOff(teamId, who) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await window.dbPut(`pushSubs/${teamId}/${who === 'coach' ? 'coach' : 'family'}/${await subKey(sub.endpoint)}`, null);
    } catch (e) {}
    markOn(teamId, false);
  }

  function alertsToggleHtml(teamId) {
    const on = onHere(teamId);
    return `
      <div class="alertsToggle">
        <div><b>Phone alerts</b><div class="helpText" style="margin:2px 0 0;">${on ? 'On for this phone: cancellations, weather and team news.' : 'Get a buzz when a practice or game is called off, or the weather turns.'}</div></div>
        <button class="btn btnSmall ${on ? 'btnGhost' : ''}" type="button" data-alerts-toggle>${on ? 'Turn off' : 'Turn on'}</button>
      </div>`;
  }
  function wireToggle(el, teamId, who, redraw) {
    const b = el.querySelector('[data-alerts-toggle]');
    if (!b) return;
    b.onclick = async () => {
      b.disabled = true;
      if (onHere(teamId)) await turnOff(teamId, who); else if (await turnOn(teamId, who)) window.showToast('Alerts are on for this phone.');
      b.disabled = false;
      if (redraw) redraw();
    };
  }

  /* ---------- coach: Tell the team ---------- */
  // events: Up Next's upcoming list, to pick which one the alert is about.
  function openComposer(opts) {
    const { teamId, events, name, league } = opts;
    const evs = (events || []).slice(0, 15);
    const html = `
      <div class="alertCompose">
        <div class="alertKinds" role="group" aria-label="What kind of alert">
          ${Object.keys(KINDS).map((k, i) => `<button type="button" class="rsvpChip${i === 0 ? ' rsvpChipOn' : ''}" data-ak="${k}">${KINDS[k].label}</button>`).join('')}
        </div>
        ${evs.length && !league ? `
          <label>About
            <select id="acEvent"><option value="">Not about one event</option>
              ${evs.map((e, i) => `<option value="${i}">${esc(e.title)}, ${esc(e.whenText)}</option>`).join('')}
            </select></label>` : ''}
        <label>Title<input id="acTitle" maxlength="80"></label>
        <label>Message<textarea id="acText" maxlength="240" rows="3"></textarea></label>
        <p class="helpText">${league ? 'Goes to every family and coach on every team with alerts on.' : 'Goes to every family and coach on this team with alerts on, and shows at the top of Up Next for two days.'}</p>
        <button class="btn" id="acSend" type="button" style="width:100%;">${league ? 'Tell every team' : 'Tell the team'}</button>
      </div>`;
    window.openInfoModal(league ? 'Tell every team' : 'Tell the team', html);
    const box = document.getElementById('infoModalBody');
    let kind = 'cancel';
    const fill = () => {
      const sel = box.querySelector('#acEvent');
      const ev = sel && sel.value !== '' ? evs[Number(sel.value)] : null;
      const p = preset(kind, ev);
      box.querySelector('#acTitle').value = p.title;
      box.querySelector('#acText').value = p.text;
    };
    box.querySelectorAll('[data-ak]').forEach(b => b.onclick = () => {
      kind = b.dataset.ak;
      box.querySelectorAll('[data-ak]').forEach(x => x.classList.toggle('rsvpChipOn', x === b));
      fill();
    });
    const sel = box.querySelector('#acEvent');
    if (sel) sel.onchange = fill;
    fill();
    box.querySelector('#acSend').onclick = async () => {
      const ev = sel && sel.value !== '' ? evs[Number(sel.value)] : null;
      const rec = alertRecord({ kind, title: box.querySelector('#acTitle').value, text: box.querySelector('#acText').value, by: name, now: Date.now(), ref: ev && ev.key });
      if (!rec.text && !rec.title) return;
      const btn = box.querySelector('#acSend');
      btn.disabled = true;
      try {
        await window.dbPut(league ? `leagueAlerts/${Date.now().toString(36)}` : `teams/${teamId}/alerts/${Date.now().toString(36)}`, rec);
        const close = document.getElementById('infoModalClose');
        if (close) close.click();
        window.showToast('Sent. Phones with alerts on get it now.');
        if (opts.onSent) opts.onSent();
      } catch (e) { btn.disabled = false; }
    };
  }

  window.TeamAlerts = {
    loadRecent, bannerHtml, alertsToggleHtml, wireToggle, turnOn, turnOff, onHere, openComposer, KINDS,
    _test: { alertRecord, preset, recent },
  };
})();
