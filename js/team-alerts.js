/* ============================================================
   Team alerts -- the phone buzz families get when a practice or
   game is called off, the weather turns, or the coach has news.

   Three ways an alert starts (each sent by functions/index.js, see
   functions/family-alerts.js for the words):
     1. A coach taps "Tell the team" (this file): practice cancelled,
        game cancelled, weather, a change, or anything else. Saved at
        teams/{teamId}/alerts/{aid} {kind, title, text, at, by}.
     2. The board sends a league alert (this file, board only), e.g.
        all fields closed for weather: leagueAlerts/{aid}, same shape,
        to every team or only one field's or one division's teams
        (to: 'field' | 'div', toId, toName; the teams come from the
        Field Time team list, fieldSched/teams). Coaches can't send one.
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
    if ((o.to === 'field' || o.to === 'div') && o.toId) {
      rec.to = o.to; rec.toId = String(o.toId).slice(0, 40); rec.toName = String(o.toName || o.toId).slice(0, 60);
    }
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
    let lg = Object.keys(league || {}).map(id => Object.assign({ id, scope: 'league' }, league[id]));
    // A field or division alert shows only on the teams it went to.
    if (lg.some(a => a.to === 'field' || a.to === 'div')) {
      const fsTeams = await window.dbGet('fieldSched/teams').catch(() => null);
      lg = lg.filter(a => forTeam(a, teamId, fsTeams));
    }
    const all = Object.keys(mine || {}).map(id => Object.assign({ id, scope: 'team' }, mine[id])).concat(lg);
    return recent(all, Date.now());
  }

  // Same test as functions/family-alerts.js audienceTeams(), for one team.
  function forTeam(a, teamId, fsTeams) {
    if (a.to !== 'field' && a.to !== 'div') return true;
    const all = fsTeams || {}, want = String(a.toId || '').trim().toLowerCase();
    if (a.to === 'field') return !!(all[a.toId] || {})[teamId];
    return Object.keys(all).some(f => all[f] && all[f][teamId] && String(all[f][teamId].division || '').trim().toLowerCase() === want);
  }
  function bannerHtml(alerts) {
    if (!alerts.length) return '';
    return alerts.slice(0, 3).map(a => `
      <div class="alertBanner alertBanner-${esc(a.kind)}" role="status">
        <span class="alertBannerIcon" aria-hidden="true">${(KINDS[a.kind] || KINDS.note).icon}</span>
        <div class="alertBannerBody">
          <div class="alertBannerTitle">${esc(a.title)}${a.scope === 'league' ? ` <span class="alertBannerScope">${esc(a.toName || 'League')}</span>` : ''}</div>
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
      // uid: so this phone doesn't get the alert for its own team-feed post.
      const me = window.googleAuth && window.googleAuth.currentUser && window.googleAuth.currentUser();
      const rec = { sub: sub.toJSON(), at: Date.now() };
      if (me && me.uid) rec.uid = me.uid;
      await window.dbPut(`pushSubs/${teamId}/${who === 'coach' ? 'coach' : 'family'}/${k}`, rec);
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

  // The bell in the top bar, next to the name: tap to turn this phone's
  // alerts on or off for the open team. Filled bell = on, outlined = off.
  const BELL_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z"/></svg>';
  const BELL_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M12 21.2a1.8 1.8 0 0 0 1.75-1.4h-3.5A1.8 1.8 0 0 0 12 21.2zM18 16v-5a6 6 0 0 0-4.6-5.84V4.2a1.4 1.4 0 0 0-2.8 0v.96A6 6 0 0 0 6 11v5l-1.8 1.8v.4h15.6v-.4z"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M4 3l16 18"/></svg>';
  function drawBell(btn, teamId) {
    const on = onHere(teamId);
    btn.innerHTML = on ? BELL_ON : BELL_OFF;
    btn.classList.toggle('topBarBellOn', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Phone alerts on: tap to turn off' : 'Phone alerts off: tap to turn on';
    btn.setAttribute('aria-label', btn.title);
  }
  // btn: the top bar's bell. who: 'family' or 'coach'.
  function wireBell(btn, teamId, who) {
    if (!btn) return;
    drawBell(btn, teamId);
    btn.onclick = async () => {
      btn.disabled = true;
      if (onHere(teamId)) { await turnOff(teamId, who); window.showToast('Phone alerts off for this team.'); }
      else if (await turnOn(teamId, who)) window.showToast('Phone alerts on: cancellations, weather and team news.');
      btn.disabled = false;
      drawBell(btn, teamId);
    };
  }

  /* ---------- coach: Tell the team ---------- */
  // events: Up Next's upcoming list, to pick which one the alert is about.
  // The board's choices for who a league alert reaches: every team, one
  // field, or one division (from the Field Time fields and team list).
  async function audienceOptions() {
    const [fields, teams] = await Promise.all([
      window.dbGet('fieldSched/fields').catch(() => null),
      window.dbGet('fieldSched/teams').catch(() => null),
    ]);
    const out = [{ to: 'all', id: '', label: 'Every team in the league' }];
    Object.keys(teams || {}).forEach(f => {
      if (!Object.keys(teams[f] || {}).length) return;
      out.push({ to: 'field', id: f, label: ((fields || {})[f] || {}).name || f });
    });
    const divs = new Set();
    Object.keys(teams || {}).forEach(f => Object.keys(teams[f] || {}).forEach(t => { const d = String((teams[f][t] || {}).division || '').trim(); if (d) divs.add(d); }));
    Array.from(divs).sort().forEach(d => out.push({ to: 'div', id: d, label: d }));
    return out;
  }
  async function openComposer(opts) {
    const { teamId, events, name, league, about } = opts; // about: the key of the event to start on
    const evs = (events || []).slice(0, 15), start = about ? evs.findIndex(e => e.key === about) : -1;
    const aud = league ? await audienceOptions() : [];
    const html = `
      <div class="alertCompose">
        <div class="alertKinds" role="group" aria-label="What kind of alert">
          ${Object.keys(KINDS).map((k, i) => `<button type="button" class="rsvpChip${i === 0 ? ' rsvpChipOn' : ''}" data-ak="${k}">${KINDS[k].label}</button>`).join('')}
        </div>
        ${evs.length && !league ? `
          <label>About
            <select id="acEvent"><option value="">Not about one event</option>
              ${evs.map((e, i) => `<option value="${i}"${i === start ? ' selected' : ''}>${esc(e.title)}, ${esc(e.whenText)}</option>`).join('')}
            </select></label>` : ''}
        ${league ? `
          <label>Send to
            <select id="acTo">
              ${aud.map((a, i) => `<option value="${i}">${a.to === 'field' ? 'Field: ' : a.to === 'div' ? 'Division: ' : ''}${esc(a.label)}</option>`).join('')}
            </select></label>` : ''}
        <label>Title<input id="acTitle" maxlength="80"></label>
        <label>Message<textarea id="acText" maxlength="240" rows="3"></textarea></label>
        <p class="helpText" id="acHelp">${league ? 'Goes to every family and coach on every team with alerts on.' : 'Goes to every family and coach on this team with alerts on, and shows at the top of Up Next for two days.'}</p>
        <button class="btn" id="acSend" type="button" style="width:100%;">${league ? 'Send league alert' : 'Tell the team'}</button>
      </div>`;
    window.openInfoModal(league ? 'League alert' : 'Tell the team', html);
    const box = document.getElementById('infoModalBody');
    let kind = 'cancel';
    let filled = { title: '', text: '' }; // what we put there: words the coach typed stay
    const fill = () => {
      const sel = box.querySelector('#acEvent');
      const ev = sel && sel.value !== '' ? evs[Number(sel.value)] : null;
      const p = preset(kind, ev);
      [['#acTitle', 'title'], ['#acText', 'text']].forEach(([id, k]) => { const f = box.querySelector(id); if (!f.value || f.value === filled[k]) f.value = p[k]; });
      filled = p;
    };
    box.querySelectorAll('[data-ak]').forEach(b => b.onclick = () => {
      kind = b.dataset.ak;
      box.querySelectorAll('[data-ak]').forEach(x => x.classList.toggle('rsvpChipOn', x === b));
      fill();
    });
    const sel = box.querySelector('#acEvent');
    if (sel) sel.onchange = fill;
    const toSel = box.querySelector('#acTo');
    if (toSel) toSel.onchange = () => {
      const a = aud[Number(toSel.value)];
      box.querySelector('#acHelp').textContent = a.to === 'all'
        ? 'Goes to every family and coach on every team with alerts on.'
        : `Goes only to families and coaches on ${a.to === 'field' ? 'teams that play at ' : ''}${a.label}${a.to === 'div' ? ' teams' : ''} with alerts on.`;
    };
    fill();
    box.querySelector('#acSend').onclick = async () => {
      const ev = sel && sel.value !== '' ? evs[Number(sel.value)] : null;
      const a = toSel ? aud[Number(toSel.value)] : null;
      const rec = alertRecord({ kind, title: box.querySelector('#acTitle').value, text: box.querySelector('#acText').value, by: name, now: Date.now(), ref: ev && ev.key, to: a && a.to, toId: a && a.id, toName: a && a.label });
      if (!rec.text && !rec.title) return;
      const btn = box.querySelector('#acSend');
      btn.disabled = true;
      try {
        await window.dbPut(league ? `leagueAlerts/${Date.now().toString(36)}` : `teams/${teamId}/alerts/${Date.now().toString(36)}`, rec);
        const close = document.getElementById('infoModalClose');
        if (close) close.click();
        window.showToast('Posted. It shows at the top of Up Next for the team, and on phones that have alerts on.', 'info');
        if (opts.onSent) opts.onSent();
      } catch (e) { btn.disabled = false; }
    };
  }

  window.TeamAlerts = {
    loadRecent, bannerHtml, wireBell, drawBell, turnOn, turnOff, onHere, openComposer, KINDS,
    _test: { alertRecord, preset, recent, forTeam },
  };
})();
