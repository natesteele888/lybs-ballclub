/* LYBS Coaching: the coaching sections of the Coaches app (schedule.html),
 * shown in its Coaching tab (js/simple-schedule.js mounts it).
 *
 * What it holds: the LYBS Dashboard's development standard (skills and the
 * Ready for Rookies / Minors / Majors tiers), 2-3 drills for every skill at
 * every level, practice plans built from those drills, a guide for coaches,
 * kid quizzes and a printable booklet per division.
 *
 * What it does not hold: anything about a player. Plans and the run log are
 * the coach's own, kept on their device (localStorage). A shared plan travels
 * in the link itself (#plan=...), so no server sees it.
 *
 * Content lives in data/drill-layer.json (scripts/drill-layer builds it).
 * The test copy sets window.DRILL_LAYER instead of fetching it.
 *
 * window.LYBSCoaching.mount(el, opts) draws into el. opts (all optional):
 *   sections()  which sections the coach has switched on (Settings)
 *   level       a level id to start on (from the team's division)
 *   roster()    [{name, number}] for the coach's team, for home practice
 *   teamId, teamName
 * Every rule in css/coaching.css is under .cz, so nothing here changes the
 * schedule's look, and clicks are handled only inside el and its sheets.
 */
(function () {
  'use strict';

  const STORE = 'lybsCoaching.v1';
  const SCHEDULE_URL = 'https://lybs-ballclub.web.app/schedule.html';
  let D = null;            // the content
  let S = load();          // the coach's own: level, plans, last section
  let ROOT = null, OPTS = {};
  let view = { tab: S.tab || 'level', drills: { q: '', domain: '', tag: '', all: false }, plans: 'season', editing: null, quiz: null, seasonLen: null, hw: null };
  const SECTIONS = [['level', 'Level'], ['drills', 'Drills'], ['plans', 'Practices'], ['players', 'Home practice'], ['guide', 'Coach guide'], ['families', 'Kids & families']];
  const ICON = {
    fielding: '<path d="M6.5 19.5C4.4 17.8 3.4 15 3.8 12L4.4 7.2c.3-1.5 2.4-1.4 2.6.1l.4 3.2V5c0-1.6 2.5-1.6 2.6 0v4.6V4c0-1.6 2.6-1.6 2.6 0v5.6V5c0-1.5 2.5-1.5 2.5.1v6.3l1.6-1.7c1.1-1.1 2.9.1 2.2 1.5l-3 5.2c-1.2 2.2-3.4 3.6-5.9 3.6z"/><path d="M4.3 9.6c1.1.6 2.2.7 3.1.6M7.4 13.2h8.5M8.6 16.4h6"/>',
    hitting: '<path d="M20.6 3.4c-.8-.8-2-.8-2.8 0L7.6 13.6l2.8 2.8L20.6 6.2c.8-.8.8-2 0-2.8z"/><path d="M7.6 13.6l-3.5 3.5a1 1 0 0 0 0 1.4l1.4 1.4a1 1 0 0 0 1.4 0l3.5-3.5"/><circle cx="6" cy="6" r="2.7"/><path d="M4.4 4.9c.9.4 1.6 1.2 1.9 2.2"/>',
    baserunning: '<path d="M13 5.5l6.5 6.5-6.5 6.5L6.5 12z"/><path d="M2.5 9.5h2.5M2 12h2.5M2.5 14.5h2.5"/>',
    battery: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 4.6c1.9 2.1 1.9 12.7 0 14.8M15.7 4.6c-1.9 2.1-1.9 12.7 0 14.8"/><path d="M7.2 8h1.8M7 12h2M7.2 16h1.8M15 8h1.8M15 12h2M15 16h1.8"/>',
    awareness: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
    approach: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 14.3A5 5 0 0 1 21 19"/>',
    every: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    rocket: '<path d="M12 3c3 2 4.5 5 4.5 9l-2 4h-5l-2-4c0-4 1.5-7 4.5-9z"/><circle cx="12" cy="10" r="1.6"/><path d="M9.5 16l-2 4M14.5 16l2 4"/>',
  };
  const icon = k => `<svg class="czIco" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ICON.every}</svg>`;

  // ---------- small helpers ----------
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Today on this phone. toISOString is London's date, which is already
  // tomorrow here from 8 PM (7 PM in winter), when practices get planned.
  const todayHere = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const uid = () => Math.random().toString(36).slice(2, 10);
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'cz czToast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  // Baseball or softball (Nathan, Dec 23: "this is for baseball and it's
  // for softball"). The sport picks the level names, the rules each level
  // adds, the drills, the quiz and the booklet.
  const sport = () => (S.sport === 'softball' ? 'softball' : 'baseball');
  const sportOk = d => !d.sport || d.sport === 'both' || d.sport === sport();
  // A drill both sports share can carry softball's own words where the rules differ.
  const inSport = d => { const s = sport() === 'softball' && d && d.softball; return s ? Object.assign({}, d, s, { byLevel: Object.assign({}, d.byLevel, s.byLevel) }) : d; };
  const drills = () => D.drills.filter(sportOk).map(inSport);
  function adapt(l) {
    if (sport() !== 'softball') return l;
    return Object.assign({}, l, { label: l.softLabel || l.label, unlocks: l.softUnlocks || l.unlocks, coreNote: l.softCoreNote || l.coreNote, headStartNote: l.softHeadStartNote || l.headStartNote, headStartDrills: l.headStartDrills.filter(id => drill(id) && sportOk(drill(id))), ages: l.softAges || l.ages });
  }
  const lvls = () => D.levels.map(adapt);
  const quizFor = id => (D.quiz[id] || []).filter(q => !q.sport || q.sport === sport());
  const bookletFor = id => { const b = D.booklet[id] || {}; return sport() === 'softball' && b.softball ? Object.assign({}, b, b.softball) : b; };
  const level = () => lvls().find(l => l.id === S.level) || lvls()[0];
  // Skill names are the Dashboard's, word for word; softball pitches from the circle.
  // With no sport given (a post that goes to both), the words cover both: "mound or circle".
  const skillIn = (k, sp) => { if (!k || !/\bmound\b/.test(k.label + ' ' + k.look) || sp === 'baseball') return k; const w = sp === 'softball' ? 'circle' : 'mound or circle'; return Object.assign({}, k, { label: k.label.replace(/\bmound\b/g, w), look: k.look.replace(/\bmound\b/g, w) }); };
  const skill = id => skillIn(D.skills.find(s => s.id === id), sport());
  const drill = id => inSport(D.drills.find(d => d.id === id));
  const domain = key => D.domains.find(d => d.key === key) || { key: 'every', label: '' };
  const tier = id => D.tiers.find(t => t.id === id);
  const levelLabel = id => (lvls().find(l => l.id === id) || {}).label || id;
  const isHomeOnly = d => d.group === 'At home';

  // What a level works on: the next tier's list, then the skills the rules
  // bring in here. Majors has no next tier in the Dashboard, so it works on
  // the whole list.
  function levelSkills(lv) {
    let t = lv.towardTier ? tier(lv.towardTier) : null;
    // Softball names the levels 8U, 10U and 12U.
    if (t && sport() === 'softball') { const nm = { Rookies: '8U', Minors: '10U', Majors: '12U' }; const sw = x => String(x).replace(/\b(Rookies|Minors|Majors)\b/g, m => nm[m]); t = Object.assign({}, t, { label: sw(t.label), note: sw(t.note) }); }
    const req = t ? t.requires.slice() : D.skills.map(s => s.id);
    const core = (lv.core || []).filter(s => !req.includes(s));
    const also = lv.alsoHere.filter(s => !req.includes(s) && !core.includes(s));
    return { tier: t, req, core, also, head: lv.headStart.filter(s => !req.includes(s) && !also.includes(s) && !core.includes(s)) };
  }
  function drillsFor(skillId, lvId, opts) {
    opts = opts || {};
    return drills().filter(d => d.skills.includes(skillId) && d.levels.includes(lvId) && !d.id.startsWith('ev_') && (opts.home || !isHomeOnly(d)));
  }
  function headStartOnly(d, lvId) {
    const note = (d.byLevel || {})[lvId] || '';
    return /^Head start only/i.test(note);
  }

  // ---------- plan building ----------
  // A plan is a list of blocks: {kind: 'drill'|'stations'|'break', drillId,
  // drillIds, skill, minutes, label}. Every drill block names the skill it is
  // there for, so a swap finds another drill for the same skill.
  function fixedBlocks(lvId, length) {
    const tb = lvId === 'tball', short = length <= 60;
    const start = [];
    if (length >= 60) start.push({ kind: 'drill', drillId: 'x1_first_five', skill: 'x_attendance', minutes: 5 });
    start.push({ kind: 'drill', drillId: 'ev_warmup', minutes: tb || short ? 5 : 8 });
    start.push({ kind: 'drill', drillId: 'ev_catch', minutes: tb || short ? 8 : 10 });
    const closer = tb ? { kind: 'drill', drillId: 'r_off_def', skill: 'h_contact', minutes: length <= 45 ? 8 : 10 }
      : { kind: 'drill', drillId: 'ev_scrimmage', skill: 'h_contact', minutes: length <= 60 ? 10 : length >= 105 ? 20 : 15 };
    return { start, end: [closer, { kind: 'drill', drillId: 'ev_huddle', minutes: length <= 45 ? 3 : 4 }] };
  }
  function pickDrill(skillId, lvId, used, seed, allowHead) {
    let c = drillsFor(skillId, lvId).filter(d => allowHead || !headStartOnly(d, lvId));
    if (!c.length) c = drillsFor(skillId, lvId);
    if (!c.length) return null;
    const fresh = c.filter(d => !used.has(d.id));
    const pool = fresh.length ? fresh : c;
    return pool[(seed || 0) % pool.length];
  }
  function buildPlan(o) {
    const lv = lvls().find(l => l.id === o.level);
    const length = o.length || lv.length;
    const fx = fixedBlocks(lv.id, length);
    const fixedMin = fx.start.concat(fx.end).reduce((x, y) => x + y.minutes, 0) + 3; // + water
    const used = new Set(fx.start.concat(fx.end).map(b => b.drillId));
    // No more skills than the time allows: about 8 minutes each at least.
    const focus = (o.focus || []).slice(0, Math.max(1, Math.min(5, Math.floor((length - fixedMin) / 8))));
    const skillBlocks = [];
    const seed = o.seed || 0;
    focus.forEach((s, i) => {
      const d = pickDrill(s, lv.id, used, seed + i, !!o.headStart || lv.headStart.includes(s));
      if (d) { used.add(d.id); skillBlocks.push({ kind: 'drill', drillId: d.id, skill: s, minutes: 0 }); }
    });
    if (o.headStart && lv.headStartDrills.length) {
      const hd = drill(lv.headStartDrills[seed % lv.headStartDrills.length]);
      if (hd && !used.has(hd.id)) { used.add(hd.id); skillBlocks.push({ kind: 'drill', drillId: hd.id, skill: hd.skills[0], minutes: 0, head: true }); }
    }
    let left = Math.max(length - fixedMin, skillBlocks.length * 5);
    let blocks = [];
    const coaches = o.coaches || 2;
    if (coaches >= 3 && lv.id !== 'tball' && skillBlocks.length >= 3 && left >= 30) {
      // Stations: three drills at once, kids rotate. Everyone gets every
      // drill and nobody waits in a long line.
      const st = skillBlocks.slice(0, 3);
      const rest = skillBlocks.slice(3);
      const per = Math.max(8, Math.floor((left * 0.75) / 3));
      blocks.push({ kind: 'stations', drillIds: st.map(b => b.drillId), skills: st.map(b => b.skill), minutes: per * 3, per });
      left -= per * 3;
      rest.forEach(b => { b.minutes = Math.max(6, Math.floor(left / rest.length)); blocks.push(b); });
    } else {
      const each = Math.floor(left / Math.max(skillBlocks.length, 1));
      skillBlocks.forEach(b => { b.minutes = each; });
      blocks = skillBlocks;
    }
    // Water break in the middle.
    const mid = Math.ceil(blocks.length / 2);
    blocks.splice(mid, 0, { kind: 'break', label: 'Water break', minutes: 3 });
    const all = fx.start.concat(blocks, fx.end);
    // Spread what is left (or over) across the skill blocks so the total
    // matches the length. Stations move 3 minutes at a time, one per station.
    let diff = length - all.reduce((x, y) => x + y.minutes, 0);
    const adj = all.filter(y => y.kind === 'stations' || (y.kind === 'drill' && y.skill && !['x1_first_five', 'ev_scrimmage', 'r_off_def'].includes(y.drillId)));
    for (let k = 0; diff !== 0 && adj.length && k < 400; k++) {
      const y = adj[k % adj.length]; const step = y.kind === 'stations' ? 3 : 1;
      if (diff > 0 && diff >= step) { y.minutes += step; diff -= step; }
      else if (diff < 0 && y.minutes - step >= (step === 3 ? 18 : 5)) { y.minutes -= step; diff += step; }
      else if (diff > 0 && diff < step && adj.some(z => z.kind !== 'stations')) { continue; }
      else if (k > adj.length * 40) break;
      if (y.kind === 'stations') y.per = y.minutes / 3;
    }
    return { id: uid(), title: o.title || 'Practice', level: lv.id, length, coaches, start: o.start || '', date: o.date || '', focus, headStart: !!o.headStart, blocks: all.map(b => Object.assign({ id: uid() }, b)), runs: [] };
  }
  const planTotal = p => p.blocks.reduce((a, b) => a + (+b.minutes || 0), 0);
  function blockSkills(b) {
    if (b.kind === 'stations') return b.skills || [];
    if (b.kind !== 'drill') return [];
    const d = drill(b.drillId);
    return d ? d.skills : [];
  }
  function planSkills(p) { const s = new Set(); p.blocks.forEach(b => blockSkills(b).forEach(x => s.add(x))); return s; }
  function clock(start, mins) {
    if (!start) { const h = Math.floor(mins / 60), m = mins % 60; return h + ':' + String(m).padStart(2, '0'); }
    const [H, M] = start.split(':').map(Number);
    const t = H * 60 + M + mins; let h = Math.floor(t / 60) % 24; const m = t % 60;
    const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + String(m).padStart(2, '0') + ' ' + ap;
  }
  // "Tue, May 4", not "2027-05-04".
  const dayWords = iso => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], 12).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : String(iso || ''); };
  function blockTitle(b) {
    if (b.kind === 'break') return b.label || 'Water break';
    if (b.kind === 'stations') return 'Stations: ' + b.drillIds.map(id => (drill(id) || {}).title).join(', ');
    return (drill(b.drillId) || {}).title || b.label || 'Drill';
  }

  // ---------- sharing a plan in the link ----------
  function encodePlan(p) {
    const c = { t: p.title, l: p.level, s: p.start, d: p.date, c: p.coaches, b: p.blocks.map(b => b.kind === 'break' ? ['~', b.minutes, b.label] : b.kind === 'stations' ? ['*', b.minutes, b.drillIds, b.skills, b.per] : [b.drillId, b.minutes, b.skill || ''] ) };
    return btoa(unescape(encodeURIComponent(JSON.stringify(c)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePlan(str) {
    try {
      const c = JSON.parse(decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/')))));
      if (!D.levels.some(l => l.id === c.l)) return null;
      const blocks = (c.b || []).map(x => {
        if (x[0] === '~') return { id: uid(), kind: 'break', minutes: +x[1] || 3, label: String(x[2] || 'Water break').slice(0, 60) };
        if (x[0] === '*') return { id: uid(), kind: 'stations', minutes: +x[1] || 30, drillIds: (x[2] || []).filter(drill), skills: (x[3] || []).filter(skill), per: +x[4] || 10 };
        return drill(x[0]) ? { id: uid(), kind: 'drill', drillId: x[0], minutes: +x[1] || 10, skill: skill(x[2]) ? x[2] : '' } : null;
      }).filter(Boolean);
      return { id: uid(), title: String(c.t || 'Shared practice').slice(0, 80), level: c.l, start: /^\d\d:\d\d$/.test(c.s || '') ? c.s : '', date: /^\d{4}-\d\d-\d\d$/.test(c.d || '') ? c.d : '', coaches: +c.c || 2, blocks, runs: [] };
    } catch (e) { return null; }
  }
  function shareLink(p) {
    const base = window.COACHING_SHARE_BASE || location.href.split('#')[0];
    return base + '#plan=' + encodePlan(p);
  }
  function planText(p) {
    let t = p.title + ' (' + levelLabel(p.level) + ', ' + planTotal(p) + ' min)\n';
    if (p.date) t += dayWords(p.date) + (p.start ? ' at ' + clock(p.start, 0) : '') + '\n';
    let m = 0;
    p.blocks.forEach(b => { t += '\n' + clock(p.start, m) + '  ' + blockTitle(b) + ' (' + b.minutes + ' min)'; m += +b.minutes; });
    return t + '\n';
  }

  // Print what is in #print. The test copy runs where printing is blocked,
  // so it shows the print view on screen instead.
  function doPrint(what) {
    if (window.COACHING_TEST_COPY) {
      openSheet(`<h2>Print preview</h2><p class="note">Printing works in the real app. This test copy can't print, so here is what the printed ${esc(what)} looks like.</p><div style="background:#fff;color:#0B1030;border-radius:12px;padding:8px">${$('#czPrint').innerHTML}</div>`);
      return;
    }
    window.print();
  }
  // A yes/no asked inside the page (confirm() is blocked in some frames).
  function ask(msg, yes, cb) {
    openSheet(`<h2>${esc(msg)}</h2><div class="row" style="margin-top:16px"><button class="btn danger" id="askYes">${esc(yes)}</button><button class="btn ghost" data-close>Keep it</button></div>`);
    $('#askYes').addEventListener('click', () => { closeSheet(); cb(); });
  }

  // ---------- rendering ----------
  function sectionsOn() {
    const on = OPTS.sections ? OPTS.sections() : SECTIONS.map(x => x[0]);
    return SECTIONS.filter(([k]) => on.includes(k) && (k !== 'players' || (OPTS.roster && OPTS.roster().length)));
  }
  function render() {
    if (!ROOT || !D) return;
    const secs = sectionsOn();
    if (!secs.some(([k]) => k === view.tab)) view.tab = (secs[0] || ['level'])[0];
    S.tab = view.tab; save();
    const lv = level();
    ROOT.innerHTML = `<div class="cz">
      <div class="czTop">
        ${OPTS.teamId && OPTS.level && !view.otherLevels ? `<div class="teamLine"><span><b>${esc(OPTS.teamName || 'Your team')}</b> · ${lv.id === 'tball' ? '' : sport() === 'softball' ? 'Softball ' : 'Baseball '}${esc(lv.label)}</span><button class="link" data-otherlv>Other levels</button></div>` : `
        <div class="levels" role="group" aria-label="Sport">${['baseball', 'softball'].map(x => `<button class="lvl" data-sport="${x}" aria-pressed="${sport() === x}">${x === 'baseball' ? 'Baseball' : 'Softball'}</button>`).join('')}</div>
        <div class="levels" role="group" aria-label="Level">
          ${lvls().map(l => `<button class="lvl" data-level="${l.id}" aria-pressed="${l.id === lv.id}">${esc(l.label)}</button>`).join('')}
        </div>${OPTS.teamId && OPTS.level ? `<div class="teamLine"><span class="muted small">Looking at another level.</span><button class="link" data-myteam>Back to my team</button></div>` : ''}`}
        ${secs.length > 1 ? `<div class="secs" role="group" aria-label="Coaching sections">${secs.map(([k, n]) => `<button data-csec="${k}" aria-pressed="${view.tab === k}">${esc(n)}</button>`).join('')}</div>` : ''}
      </div>
      <div id="czMain">${secs.length ? renderTab() : '<p class="empty">Every coaching section is switched off. Turn them back on in More › Coaching.</p>'}</div>
    </div>`;
    if (!document.getElementById('czPrint')) { const p = document.createElement('div'); p.id = 'czPrint'; p.className = 'cz'; document.body.appendChild(p); }
  }
  function renderTab() {
    switch (view.tab) {
      case 'drills': return renderDrills();
      case 'plans': return renderPlans();
      case 'guide': return renderGuide();
      case 'families': return renderFamilies();
      case 'players': return renderPlayers();
      default: return renderLevel();
    }
  }

  function skillRow(id, lvId, why) {
    const s = skill(id); const n = drillsFor(id, lvId).length;
    return `<button class="skill" data-skill="${id}">
      <span class="ico">${icon(s.domain)}</span>
      <span><b>${esc(s.label)}</b><span class="why">${esc(why || s.look)}</span></span>
      <span class="count">${n} drill${n === 1 ? '' : 's'}</span></button>`;
  }

  function renderLevel() {
    const lv = level(); const ls = levelSkills(lv);
    const next = lv.nextLevel ? levelLabel(lv.nextLevel) : null;
    return `
      <section class="card hero">
        <div class="kicker">${esc(lv.label)} · ages ${esc(lv.ages)}</div>
        <h2>${ls.tier ? 'Getting players ' + esc(ls.tier.label.replace(/^Ready\b/, 'ready')) : 'The full game'}</h2>
        <p class="muted" style="margin:6px 0 0">${ls.tier ? esc(ls.tier.note) + ' ' : ''}${esc(lv.block)}</p>
        <div class="row" style="margin-top:14px">
          <button class="btn quiet" data-csec="plans">Plan a practice</button>
          <button class="btn quiet" data-csec="families">Family booklet</button>
        </div>
      </section>
      ${(lv.core || []).length ? `<section class="card core">
        <div class="kicker">Core at ${esc(lv.label)}</div>
        <h2>${lv.core.map(id => esc(skill(id).label)).join(' · ')}</h2>
        <p class="muted small" style="margin:4px 0 6px">${esc(lv.coreNote || '')}</p>
        ${lv.core.map(id => skillRow(id, lv.id)).join('')}
      </section>` : ''}
      <div>
        <section class="card">
          <div class="kicker">${ls.tier ? 'What ' + esc(next) + ' asks for' : 'What ' + esc(lv.label) + ' works on'}</div>
          <h2>${ls.tier ? esc(ls.tier.label) : 'Every skill in the league standard'}</h2>
          <p class="muted small" style="margin:0 0 6px">From the league's development standard. Tap a skill for its drills.</p>
          ${ls.req.map(id => skillRow(id, lv.id)).join('')}
        </section>
        <div>
          ${ls.also.length ? `<section class="card">
            <div class="kicker">Also at this level</div>
            <h2>Worth working on here</h2>
            ${ls.also.map(id => skillRow(id, lv.id)).join('')}
          </section>` : ''}
          <section class="card">
            <div class="kicker">What the rules add</div>
            <h2>New at ${esc(lv.label)}</h2>
            <ul class="plain">${lv.unlocks.map(u => `<li>${esc(u)}</li>`).join('')}</ul>
          </section>
          ${tourneyCard(lv)}
          ${lv.headStartNote ? `<section class="card">
            <div class="kicker">Late season</div>
            <h2>Head start for ${esc(next)}</h2>
            <p class="muted small" style="margin:0 0 6px">${esc(lv.headStartNote)}</p>
            ${ls.head.map(id => skillRow(id, lv.id)).join('')}
            ${lv.headStartDrills.map(id => { const d = drill(id); return `<button class="skill" data-drill="${id}"><span class="ico">${icon('rocket')}</span><span><b>${esc(d.title)}</b><span class="why">${esc((d.byLevel || {})[lv.id] || '')}</span></span></button>`; }).join('')}
          </section>` : ''}
        </div>
      </div>`;
  }

  function renderDrills() {
    const lv = level(); const f = view.drills;
    let list = drills().filter(d => f.all || d.levels.includes(lv.id));
    if (f.domain === 'every') list = list.filter(d => d.id.startsWith('ev_'));
    else if (f.domain) list = list.filter(d => d.skills.some(s => skill(s).domain === f.domain));
    if (f.tag) list = list.filter(d => (d.tags || []).includes(f.tag));
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter(d => (d.title + ' ' + d.setup + ' ' + d.run.join(' ') + ' ' + d.equipment.join(' ') + ' ' + d.skills.map(s => skill(s).label).join(' ')).toLowerCase().includes(q)); }
    return `
      <section class="card">
        <input class="input" id="dq" type="search" placeholder="Search drills: tennis ball, PVC, bunt…" value="${esc(f.q)}">
        <div class="dfRow">
          <label class="dfSel"><span>Skill</span><select class="input" id="dfDom" aria-label="Skill">
            ${[['', 'All skills'], ['every', 'Every practice'], ...D.domains.map(d => [d.key, d.label])].map(([k, n]) => `<option value="${k}" ${(f.domain || '') === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}
          </select></label>
          <label class="dfSel"><span>Kind</span><select class="input" id="dfTag" aria-label="Kind of drill">
            ${[['', 'Any drill'], ['clinic', 'Clinic drills'], ['league hub', 'League resource hub'], ['at home', 'At home']].map(([k, n]) => `<option value="${k}" ${(f.tag || '') === k ? 'selected' : ''}>${n}</option>`).join('')}
          </select></label>
        </div>
      </section>
      <p class="muted small dfCount">${list.length} drill${list.length === 1 ? '' : 's'}${f.all ? ' at every level' : ' for ' + esc(lv.label)} · <button class="link" data-allv aria-pressed="${f.all}">${f.all ? 'Only ' + esc(lv.label) : 'Show every level'}</button>${f.domain || f.tag || f.q ? ' · <button class="link" data-dfclear>Clear</button>' : ''}</p>
      <div class="drillGrid">${list.map(d => drillCard(d, lv.id)).join('') || '<p class="empty">No drills match.</p>'}</div>`;
  }
  function tagHtml(d) {
    return (d.tags || []).map(t => `<span class="tag ${t === 'league hub' ? 'hub' : t === 'clinic' ? 'clinic' : ''}">${esc(t)}</span>`).join('');
  }
  function drillCard(d, lvId) {
    const head = headStartOnly(d, lvId) ? '<span class="tag clinic">head start</span>' : '';
    return `<button class="drill ${d.diagram ? 'drillPic' : ''}" data-drill="${d.id}">
      ${d.diagram ? `<span class="thumb">${diagramSvg(d.diagram, true)}</span>` : ''}
      <h4>${esc(d.title)}</h4>
      <div class="meta">${d.minutes} min · ${esc(d.group)}${d.levels.length < 4 ? ' · ' + d.levels.map(levelLabel).join(', ') : ''}</div>
      <div>${d.skills.map(s => `<span class="tag">${esc(skill(s).label)}</span>`).join('')}${head}${tagHtml(d)}</div>
    </button>`;
  }


  // ---------- drill diagrams ----------
  // A drill's diagram is a small spec: a field type and items on a 0-100
  // grid, with arrows for the ball's path (dashed) and running (solid).
  let diagN = 0;
  function diagramSvg(dg, small) {
    if (!dg || !Array.isArray(dg.items)) return '';
    const n = ++diagN, f = dg.field || 'open';
    const G = '#3f8f4f', G2 = '#47995a', DIRT = '#c9915a';
    let bg = `<rect width="100" height="100" fill="${G}"/>` + [0, 20, 40, 60, 80].map(y => `<rect y="${y}" width="100" height="10" fill="${G2}"/>`).join('');
    const base = (x, y) => `<rect x="${x - 2.2}" y="${y - 2.2}" width="4.4" height="4.4" fill="#fff" transform="rotate(45 ${x} ${y})"/>`;
    if (f === 'diamond') bg += `<path d="M50 97 L81 66 L50 35 L19 66Z" fill="${DIRT}"/><path d="M50 82 L66 66 L50 50 L34 66Z" fill="${G}"/><circle cx="50" cy="66" r="4.2" fill="${DIRT}"/><rect x="48.6" y="65" width="2.8" height="1" fill="#fff"/>` + base(72, 66) + base(50, 44) + base(28, 66) + '<path d="M47.8 87 h4.4 v1.8 l-2.2 2 l-2.2 -2z" fill="#fff"/>';
    else if (f === 'plate') bg += `<rect y="58" width="100" height="42" fill="${DIRT}"/><path d="M47.8 85 h4.4 v1.8 l-2.2 2 l-2.2 -2z" fill="#fff"/><rect x="36" y="79" width="9" height="15" fill="none" stroke="#fff" stroke-width=".6"/><rect x="55" y="79" width="9" height="15" fill="none" stroke="#fff" stroke-width=".6"/>`;
    else if (f === 'wall') bg += '<rect width="100" height="9" fill="#9aa3b5"/>' + [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map(x => `<rect x="${x}" y="0" width="10" height="4.5" fill="none" stroke="#7f889b" stroke-width=".4"/><rect x="${x + 5}" y="4.5" width="10" height="4.5" fill="none" stroke="#7f889b" stroke-width=".4"/>`).join('');
    const lab = (x, y, t, c) => t ? `<text x="${x}" y="${y + 1.3}" text-anchor="middle" font-size="${String(t).length > 2 ? 2.6 : String(t).length > 1 ? 3.2 : 3.8}" font-weight="700" fill="${c || '#fff'}" font-family="system-ui,sans-serif">${esc(String(t).slice(0, 3))}</text>` : '';
    const item = it => {
      const x = Math.max(4, Math.min(96, +it.x || 0)), y = Math.max(4, Math.min(96, +it.y || 0));
      switch (it.t) {
        case 'player': return `<circle cx="${x}" cy="${y}" r="4.3" fill="#2E52E8" stroke="#fff" stroke-width=".9"/>${lab(x, y, it.label || '')}`;
        case 'coach': return `<rect x="${x - 4.3}" y="${y - 4.3}" width="8.6" height="8.6" rx="1.6" fill="#090D32" stroke="#fff" stroke-width=".9"/>${lab(x, y, it.label || 'Co', '#fff')}`;
        case 'cone': return `<path d="M${x} ${y - 3.2} L${x + 2.6} ${y + 2.2} H${x - 2.6}Z" fill="#F28C28" stroke="#fff" stroke-width=".5"/>`;
        case 'tee': return `<rect x="${x - .5}" y="${y - 1}" width="1" height="5" fill="#222"/><rect x="${x - 2.4}" y="${y + 3.6}" width="4.8" height="1.2" fill="#222"/><circle cx="${x}" cy="${y - 2}" r="1.5" fill="#fff" stroke="#c33" stroke-width=".4"/>`;
        case 'bucket': return `<path d="M${x - 3} ${y - 2.5} H${x + 3} L${x + 2.2} ${y + 3} H${x - 2.2}Z" fill="#dfe5f2" stroke="#555" stroke-width=".5"/>`;
        case 'net': return `<rect x="${x - 7}" y="${y - 4.5}" width="14" height="9" fill="rgba(255,255,255,.15)" stroke="#fff" stroke-width=".7" stroke-dasharray="1.4 1"/>`;
        case 'pipe': return `<rect x="${x - 7}" y="${y - .8}" width="14" height="1.6" rx=".8" fill="#f2f2f2" stroke="#666" stroke-width=".3"/>`;
        case 'hoop': return `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#ff6fa8" stroke-width="1.2"/>`;
        case 'base': return base(x, y);
        case 'ball': return `<circle cx="${x}" cy="${y}" r="1.7" fill="#fff" stroke="#c33" stroke-width=".4"/>`;
        default: return `<circle cx="${x}" cy="${y}" r="2.5" fill="#fff"/>${lab(x, y, it.label || '', '#333')}`;
      }
    };
    const arrow = a => {
      if (!a || !a.from || !a.to) return '';
      const [x1, y1] = a.from, [x2, y2] = a.to, ball = a.kind === 'ball';
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${ball ? '#fff' : '#9fd0ff'}" stroke-width="${ball ? 1 : 1.4}" ${ball ? 'stroke-dasharray="2 1.4"' : ''} marker-end="url(#czAr${ball ? 'b' : 'r'}${n})"/>`;
    };
    return `<svg viewBox="0 0 100 100" role="img" aria-label="Drill diagram"${small ? ' class="sm"' : ''}>
      <defs><marker id="czArb${n}" viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="#fff"/></marker>
      <marker id="czArr${n}" viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="3.8" markerHeight="3.8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="#9fd0ff"/></marker></defs>
      ${bg}${(dg.arrows || []).map(arrow).join('')}${dg.items.map(item).join('')}</svg>`;
  }
  // Every diagram says what its letters mean, in the words its steps use.
  const diagramKey = dg => `<div class="diagKey">${(dg.legend || []).map(([l, n]) => `<span><b class="dl">${esc(l)}</b>${esc(n)}</span>`).join('')}<span><i></i>runs</span><span><i class="ball"></i>ball</span>${(dg.items || []).some(it => it.t === 'cone') ? '<span><b class="dc"></b>cone</span>' : ''}</div>`;

  function openSheet(html) {
    closeSheet();
    const sc = document.createElement('div'); sc.className = 'cz czScrim'; sc.id = 'czScrim';
    sc.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button class="close" data-close aria-label="Close">✕</button>${html}</div>`;
    sc.addEventListener('click', e => { if (e.target === sc || e.target.closest('[data-close]')) { closeSheet(); return; } onClick(e); });
    sc.addEventListener('input', onInput);
    document.body.appendChild(sc);
    if (window.ssBackCloses) window.ssBackCloses(); // js/simple-schedule.js: the phone's Back closes it
    sc.querySelector('.close').focus({ preventScroll: true });
  }
  let sheetFrom = null; // what was tapped to open the sheet, for the keyboard
  function closeSheet() { const s = $('#czScrim'); if (!s) { sheetFrom = document.activeElement; return; } s.remove(); if (sheetFrom && document.contains(sheetFrom)) sheetFrom.focus({ preventScroll: true }); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#czScrim')) { e.preventDefault(); closeSheet(); } });

  function showDrill(id) {
    const d = drill(id); if (!d) return;
    const lv = level();
    const here = d.byLevel[lv.id];
    const other = Object.keys(d.byLevel).filter(k => k !== lv.id);
    const canAdd = !isHomeOnly(d) && d.levels.includes(lv.id);
    openSheet(`
      <div class="kicker">${d.minutes} min · ${esc(d.group)}</div>
      <h2>${esc(d.title)}</h2>
      <div style="margin:8px 0">${d.skills.map(s => `<span class="tag">${esc(skill(s).label)}</span>`).join('')}${tagHtml(d)}</div>
      ${canAdd ? `<button class="btn small addTop" data-addto="${d.id}">+ Add to practice</button>` : ''}
      ${d.diagram ? `<div class="diag">${diagramSvg(d.diagram)}${diagramKey(d.diagram)}</div>` : ''}
      ${here ? `<div class="atLevel"><b>At ${esc(lv.label)}:</b> ${esc(here)}</div>` : (!d.levels.includes(lv.id) ? `<div class="note">This drill isn't set for ${esc(lv.label)}. It's used at ${d.levels.map(levelLabel).join(', ')}.</div>` : '')}
      ${d.equipment.length ? `<h3>You need</h3><p style="margin:4px 0">${d.equipment.map(esc).join(', ')}</p>` : ''}
      <h3>Set up</h3><p style="margin:4px 0">${esc(d.setup)}</p>
      <h3>Run it</h3><ol>${d.run.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
      <h3>Coaching points</h3><ul>${d.points.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      ${d.game && d.game !== 'None needed.' ? `<div class="gameBox"><b>Make it a game:</b> ${esc(d.game)}</div>` : ''}
      ${d.skills.length ? `<h3>What good looks like</h3><ul>${d.skills.map(s => `<li><b>${esc(skill(s).label)}:</b> ${esc(skill(s).look)}</li>`).join('')}</ul>` : ''}
      ${other.length ? `<h3>At other levels</h3><ul>${other.map(k => `<li><b>${esc(levelLabel(k))}:</b> ${esc(d.byLevel[k])}</li>`).join('')}</ul>` : ''}
      ${d.source ? `<p class="src"><b>Source:</b> ${d.source.url ? `<a href="${esc(d.source.url)}" target="_blank" rel="noopener">${esc(d.source.name)}</a>` : esc(d.source.name)}</p>` : ''}
      ${d.adapted ? `<p class="src" style="margin-top:4px"><b>What’s ours:</b> ${esc(d.adapted)}</p>` : ''}
      ${d.links && d.links.length ? `<h3>More</h3><ul>${d.links.map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a></li>`).join('')}</ul>` : ''}

    `);
  }
  function showSkill(id) {
    const s = skill(id); const lv = level();
    const list = drillsFor(id, lv.id, { home: true });
    const t = D.tiers.filter(t => t.requires.includes(id)).map(t => t.label);
    openSheet(`
      <div class="kicker">${esc(domain(s.domain).label)}</div>
      <h2>${esc(s.label)}</h2>
      <p><b>What it looks like:</b> ${esc(s.look)}</p>
      <p class="muted small">${t.length ? 'Part of: ' + t.map(esc).join(', ') : 'Not part of a tier yet, but worth working on.'}</p>
      <h3>Drills for ${esc(lv.label)}</h3>
      ${list.map(d => drillCard(d, lv.id)).join('') || '<p class="empty">No drills for this level yet.</p>'}
    `);
  }

  // ---------- practices ----------
  function renderPlans() {
    const lv = level();
    const seg = [['season', 'Season plan']].concat(clinicsHere(lv).length ? [['clinics', 'Winter clinics']] : [], [['build', 'Build'], ['mine', 'My practices'], ['track', 'This season']]);
    let body = '';
    if (view.editing) body = renderEditor();
    else if (view.plans === 'clinics' && clinicsHere(lv).length) body = view.clinic ? renderClinic(clinicById(view.clinic)) : renderClinics(lv);
    else if (view.plans === 'build') body = renderBuild();
    else if (view.plans === 'mine') body = renderMine();
    else if (view.plans === 'track') body = renderTrack();
    else body = renderSeason();
    return `${view.editing ? '' : `<div class="seg">${seg.map(([k, n]) => `<button data-seg="${k}" aria-pressed="${view.plans === k}">${n}</button>`).join('')}</div>`}${body}`;
  }
  // ---------- 2027 winter clinics (the board's plans, loaded Dec 23) ----------
  // Majors 1-3 are Matt's; every other plan is a draft for Matt to review.
  const CL = () => D.clinics || { plans: [] };
  const clinicsHere = lv => sport() === 'baseball' ? CL().plans.filter(p => p.level === lv.id) : [];
  // The plans carry notes and questions written for Matt. The board, the
  // development director and the admin see them (opts.planNotes); every other
  // coach gets the same plan without them, and a blank reads "Not set yet".
  const clNotesOn = () => !!OPTS.planNotes;
  const FOR_MATT = /question \d+|[Ff]or Matt\b|in Matt’s (copy|plan)|Matt’s wording|once he fills|with nothing under it/;
  function clPlain(s, blank) {
    if (typeof s !== 'string' || !FOR_MATT.test(s)) return s;
    // A note in brackets goes and the step around it stays; then any sentence that is a note.
    return s.replace(/\s*\([^()]*\)/g, x => (FOR_MATT.test(x) ? '' : x)).split(/([.!?])\s+/).reduce((a, x, i) => (i % 2 ? a[a.length - 1] += x : a.push(x), a), []).filter(x => !FOR_MATT.test(x)).join(' ') || blank || '';
  }
  function clForCoach(p) {
    const list = a => a.map(x => clPlain(x)).filter(Boolean);
    return Object.assign({}, p, {
      notes: list(p.notes.filter(n => !/question \d+/.test(n))),
      common: list(p.common), rotationNote: clPlain(p.rotationNote),
      bays: p.bays.map(b => Object.assign({}, b, { what: clPlain(b.what, 'Not set yet') })),
      drills: p.drills.map(d => Object.assign({}, d, { goal: clPlain(d.goal, 'Not set yet.'), keys: list(d.keys), steps: list(d.steps), extra: list(d.extra) })),
    });
  }
  const clinicById = id => { const p = CL().plans.find(x => x.id === id); return !p ? null : clNotesOn() ? p : clForCoach(p); };
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const clDate = iso => { const [y, m, d] = iso.split('-').map(Number); return { mon: MONS[m - 1], day: d }; };
  const clBadge = p => p.status === 'matt' ? '<span class="clBadge matt">Matt’s plan</span>' : `<span class="clBadge draft">${clDraft()}</span>`;
  const clDraft = () => (clNotesOn() ? 'Draft for Matt to review' : 'Draft, may change');
  const clTimeOf = w => String(w || '').split(', ').slice(2).join(', ');
  function renderClinics(lv) {
    const list = clinicsHere(lv), c = CL();
    return `<section class="card">
        <div class="kicker">${esc(c.place)} · Sundays</div>
        <h2>${esc(c.name.replace(/^\w/, x => x.toUpperCase()))}: ${esc(lv.label)}</h2>
        <p class="muted small" style="margin:6px 0 0">${esc(clNotesOn() ? c.source : c.source.replace('are drafts for Matt to review', 'are drafts and may change'))}</p>
      </section>
      <div class="clList">${list.map(p => { const dt = clDate(p.date); return `<button class="clRow" data-clinic="${p.id}">
        <span class="clDay"><span>${dt.mon}</span><b>${dt.day}</b></span>
        <span class="clBody"><b>Clinic ${p.num}: ${esc(p.title)}</b><span class="muted small">${esc(clTimeOf(p.when))} · ${p.drills.length} drills</span>${clBadge(p)}</span></button>`; }).join('')}</div>
      ${clNotesOn() && c.questions.length ? `<details class="card clQ"><summary><b>Questions for Matt</b> <span class="muted small">(${c.questions.length}, still open)</span></summary><ol>${c.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol></details>` : ''}
      ${clNotesOn() && c.fixes.length ? `<details class="card clQ"><summary><b>Fixes made to Matt’s Majors plans</b></summary><ul class="plain">${c.fixes.map(q => `<li>${esc(q)}</li>`).join('')}</ul></details>` : ''}`;
  }
  const bayNums = s => { const n = (s.match(/\d/g) || []).map(Number); return /-/.test(s) && n.length === 2 ? Array.from({ length: n[1] - n[0] + 1 }, (_, i) => n[0] + i) : n; };
  const CLCOL = ['#2E52E8', '#2f8a4c', '#E0A82E', '#c2410c', '#7c3aed', '#0e7490'];
  function clTimeline(p) {
    const tot = p.hour.reduce((a, h) => a + h.min, 0) || 60;
    return `<div class="clTime" role="img" aria-label="The hour">${p.hour.map((h, i) => `<span style="flex:${h.min};background:${h.label ? CLCOL[i % CLCOL.length] : 'var(--line)'}" title="${esc(h.t + ' ' + (h.label || 'Gap'))}"></span>`).join('')}</div>
      <ul class="clHour">${p.hour.map((h, i) => `<li><i style="background:${h.label ? CLCOL[i % CLCOL.length] : 'var(--line)'}"></i><b>${esc(h.t)}</b><span>${h.label ? esc(h.label) : '<span class="muted">Not set in the plan</span>'}</span><span class="muted small">${h.min} min</span></li>`).join('')}</ul>`;
  }
  function clBays(p) {
    const cell = {}; p.bays.forEach((b, i) => bayNums(b.bay).forEach(n => { if (n >= 1 && n <= 5) cell[n] = { b, i }; }));
    return `<div class="clBays" role="img" aria-label="Bay map">${[1, 2, 3, 4, 5].map(n => { const c = cell[n]; return `<div class="clBay ${c ? '' : 'empty'}" style="${c ? `--bc:${CLCOL[c.i % CLCOL.length]}` : ''}"><b>${n}</b></div>`; }).join('')}</div>
      <ul class="clBayKey">${p.bays.map((b, i) => `<li style="--bc:${CLCOL[i % CLCOL.length]}"><i></i><span><b>${esc(b.bay)}:</b> ${esc(b.what)}</span></li>`).join('')}${[1, 2, 3, 4, 5].filter(n => !cell[n]).length ? `<li class="muted"><i class="none"></i><span>Bay ${[1, 2, 3, 4, 5].filter(n => !cell[n]).join(' and ')}: not in the plan</span></li>` : ''}</ul>
      ${p.rotation ? `<p class="small" style="margin:8px 0 0"><b>Rotation:</b> ${esc(p.rotation)}</p>` : ''}${p.rotationNote ? `<p class="muted small" style="margin:6px 0 0">${esc(p.rotationNote)}</p>` : ''}`;
  }
  function renderClinic(p) {
    if (!p) { view.clinic = null; return renderClinics(level()); }
    const dt = clDate(p.date), lvName = levelLabel(p.level);
    return `<button class="link" data-clinicback>‹ All ${esc(lvName)} clinics</button>
      <section class="card">
        <div class="kicker">${dt.mon} ${dt.day} · ${esc(clTimeOf(p.when))} · ${esc(CL().place)}</div>
        <h2>${esc(lvName)} Clinic ${p.num}: ${esc(p.title)}</h2>
        <div style="margin:8px 0">${clBadge(p)}</div>
        ${p.notes.map(n => `<p class="muted small" style="margin:4px 0">${esc(n)}</p>`).join('')}
        <div class="row" style="margin-top:10px"><button class="btn small" data-clprint>Print this plan</button></div>
      </section>
      ${p.common.length ? `<details class="card clQ"><summary><b>What changes for every ${esc(lvName)} clinic</b></summary><ul class="plain">${p.common.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>` : ''}
      <section class="card"><div class="kicker">The hour</div>${clTimeline(p)}</section>
      <section class="card"><div class="kicker">The bays</div>${clBays(p)}</section>
      <section class="card"><div class="kicker">The drills</div><p class="muted small" style="margin:2px 0 8px">Tap a drill for its full steps.</p>
        <div class="clDrills">${p.drills.map((d, i) => `<button class="clDrill" data-cldrill="${i}">
          ${d.diagram ? `<span class="thumb">${diagramSvg(d.diagram, true)}</span>` : ''}
          <span><b>${esc(d.name)}</b><span class="muted small" style="display:block">${esc(d.tag)}</span>${d.goal ? `<span class="small clGoal">${esc(d.goal)}</span>` : ''}</span></button>`).join('')}</div>
      </section>`;
  }
  function clDrillHtml(d, forPrint) {
    return `${d.diagram ? `<div class="diag">${diagramSvg(d.diagram)}${forPrint ? '' : diagramKey(d.diagram)}</div>` : ''}
      ${d.goal ? `<p>${esc(d.goal)}</p>` : ''}
      ${d.keys.length ? `<ul class="plain">${d.keys.map(k => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
      ${d.steps.length ? `<ol>${d.steps.map(k => `<li>${esc(k)}</li>`).join('')}</ol>` : ''}
      ${d.extra.map(x => `<p>${esc(x)}</p>`).join('')}`;
  }
  function showClinicDrill(p, i) {
    const d = p && p.drills[i]; if (!d) return;
    openSheet(`<div class="kicker">${esc(levelLabel(p.level))} Clinic ${p.num} · ${esc(d.tag)}</div><h2>${esc(d.name)}</h2>${clDrillHtml(d)}
      <p class="muted small src">From the 2027 winter clinic plans. ${p.status === 'matt' ? 'Matt’s plan.' : `${clDraft()}.`}</p>`);
  }
  function clinicPrintHtml(p) {
    const dt = clDate(p.date);
    return `<div class="page" style="max-width:none;margin:0"><h2>${esc(levelLabel(p.level))} Clinic ${p.num}: ${esc(p.title)}</h2>
      <p>${dt.mon} ${dt.day} · ${esc(clTimeOf(p.when))} · ${esc(CL().place)} · <b>${p.status === 'matt' ? 'Matt’s plan' : clDraft()}</b></p>
      ${p.notes.map(n => `<p class="small">${esc(n)}</p>`).join('')}
      <h3>The hour</h3><ul class="plain">${p.hour.map(h => `<li><b>${esc(h.t)}</b> ${esc(h.label || 'Not set in the plan')} (${h.min} min)</li>`).join('')}</ul>
      <h3>The bays</h3><ul class="plain">${p.bays.map(b => `<li><b>${esc(b.bay)}:</b> ${esc(b.what)}</li>`).join('')}</ul>${p.rotation ? `<p class="small"><b>Rotation:</b> ${esc(p.rotation)}</p>` : ''}
      ${p.common.length ? `<h3>For every ${esc(levelLabel(p.level))} clinic</h3><ul class="plain">${p.common.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      <h3>The drills</h3>${p.drills.map(d => `<div class="clPrintDrill"><h4>${d.n}. ${esc(d.name)} <span style="font-weight:400;color:#5B6482">(${esc(d.tag)})</span></h4>${clDrillHtml(d, true)}</div>`).join('')}
      <div class="foot">LYBS · 2027 winter clinics</div></div>`;
  }
  function seasonPlans(lv) {
    const len = view.seasonLen || lv.length;
    return (D.season[lv.id] || []).map((p, i) => buildPlan({ level: lv.id, length: len, coaches: 2, focus: p.focus, headStart: !!p.headStart, title: (sport() === 'softball' && p.softTitle) || p.title, seed: i }));
  }
  function renderSeason() {
    const lv = level(); const len = view.seasonLen || lv.length;
    const plans = seasonPlans(lv);
    return `
      <section class="card">
        <h2>${esc(lv.label)} season plan</h2>
        <p class="muted small" style="margin:4px 0 10px">Eight practices that cover every skill ${lv.towardTier ? 'on the list for ' + esc(levelSkills(lv).tier.label) : 'at this level'}${lv.headStartNote ? ', with a head start at the end for kids moving up' : ''}. Open one to change it, then save it as yours.</p>
        <label class="lbl" for="slen">Practice length</label>
        <select class="input" id="slen">${[45, 60, 75, 90, 120].map(m => `<option value="${m}" ${m === len ? 'selected' : ''}>${m} minutes</option>`).join('')}</select>
      </section>
      ${plans.map((p, i) => `<section class="card">
        <div class="row" style="justify-content:space-between">
          <div><h2 style="margin:0">${esc(p.title)}</h2>
          <div class="muted small">${[...p.focus].map(s => esc(skill(s).label)).join(' · ')}</div></div>
          <button class="btn small" data-useseason="${i}">Open</button>
        </div>
        <div style="margin-top:8px">${p.blocks.map((b, j) => `<div class="stationList">${clock('', p.blocks.slice(0, j).reduce((a, x) => a + x.minutes, 0))} ${esc(blockTitle(b))}</div>`).join('')}</div>
      </section>`).join('')}`;
  }
  function renderBuild() {
    const lv = level(); const ls = levelSkills(lv);
    const pick = new Set((view.buildFocus && view.buildFocus.level === lv.id) ? view.buildFocus.ids : ls.core.concat(ls.req).slice(0, 3));
    const opt = (id) => { const s = skill(id); return `<label class="tick" style="display:flex;gap:10px;align-items:flex-start;margin:8px 0"><input type="checkbox" name="bf" value="${id}" ${pick.has(id) ? 'checked' : ''} style="width:22px;height:22px;flex:none"> <span>${esc(s.label)}</span></label>`; };
    const today = todayHere();
    return `
      <section class="card">
        <h2>Build a practice</h2>
        <p class="muted small" style="margin:4px 0 0">Pick 2 to 4 skills. The app fills in the warm-up, catch, a drill for each skill, a water break, a game and the huddle. Change anything after.</p>
        <label class="lbl" for="bt">Name</label><input class="input" id="bt" value="${esc(lv.label)} practice">
        <div class="grid2" style="gap:0 12px">
          <div><label class="lbl" for="bd">Date</label><input class="input" id="bd" type="date" value="${today}"></div>
          <div><label class="lbl" for="bs">Start time</label><input class="input" id="bs" type="time" value="17:30"></div>
          <div><label class="lbl" for="bl">Length</label><select class="input" id="bl">${[45, 60, 75, 90, 120].map(m => `<option value="${m}" ${m === lv.length ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></div>
          <div><label class="lbl" for="bc">Coaches and helpers</label><select class="input" id="bc">${[1, 2, 3, 4, 5].map(m => `<option value="${m}" ${m === 2 ? 'selected' : ''}>${m}${m >= 3 && lv.id !== 'tball' ? ' (stations)' : ''}</option>`).join('')}</select></div>
        </div>
        <h3>Skills for this practice</h3>
        ${ls.core.length ? `<div class="kicker">Core at ${esc(lv.label)}</div>${ls.core.map(opt).join('')}` : ''}
        <div class="kicker" style="margin-top:10px">${ls.tier ? esc(ls.tier.label) : 'League standard'}</div>
        ${ls.req.map(opt).join('')}
        ${ls.also.length ? `<div class="kicker" style="margin-top:10px">Also at this level</div>${ls.also.map(opt).join('')}` : ''}
        ${lv.headStartNote ? `<label class="tick" style="display:flex;gap:10px;margin:14px 0 4px;font-weight:600"><input type="checkbox" id="bh" style="width:22px;height:22px;flex:none"> Add a head start drill for kids moving up to ${esc(levelLabel(lv.nextLevel))}</label>` : ''}
        <button class="btn wide" style="margin-top:14px" data-build>Build it</button>
      </section>`;
  }
  function renderMine() {
    const mine = (S.plans || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (!mine.length) return `<section class="card empty">No saved practices yet.<br><br><button class="btn" data-seg="build">Build one</button> <button class="btn ghost" data-seg="season">Use the season plan</button></section>`;
    return mine.map(p => `<section class="card">
      <div class="row" style="justify-content:space-between">
        <div><h2 style="margin:0">${esc(p.title)}</h2>
        <div class="muted small">${esc(levelLabel(p.level))} · ${planTotal(p)} min${p.date ? ' · ' + esc(dayWords(p.date)) : ''}${p.runs && p.runs.length ? ' · ✓ ran ' + p.runs.length + 'x' : ''}</div></div>
        <div class="row"><button class="btn small" data-open="${p.id}">Open</button></div>
      </div></section>`).join('');
  }
  function renderTrack() {
    const lv = level(); const ls = levelSkills(lv);
    const runs = [];
    (S.plans || []).filter(p => p.level === lv.id).forEach(p => (p.runs || []).forEach(r => runs.push({ p, r })));
    runs.sort((a, b) => b.r.localeCompare(a.r));
    const counts = {};
    runs.forEach(({ p }) => planSkills(p).forEach(s => { counts[s] = (counts[s] || 0) + 1; }));
    const ids = ls.core.concat(ls.req, ls.also);
    const max = Math.max(1, ...ids.map(i => counts[i] || 0));
    return `
      <section class="card">
        <h2>${esc(lv.label)}: what your practices have covered</h2>
        <p class="muted small" style="margin:4px 0 10px">Counts the practices you marked as run. It tracks your practices, not players, and stays on this phone.</p>
        ${runs.length ? ids.map(id => { const n = counts[id] || 0; return `<div class="cover ${n ? '' : 'none'}"><span class="name">${esc(skill(id).label)}</span><span class="bar"><i style="width:${Math.round(n / max * 100)}%"></i></span><span class="n">${n ? n + ' practice' + (n === 1 ? '' : 's') : 'not yet'}</span></div>`; }).join('') : '<p class="empty">Open a practice and tap "Mark as run" after you run it. This fills in as you go.</p>'}
      </section>
      ${runs.length ? `<section class="card"><h2>Practices run</h2>${runs.map(({ p, r }) => `<div class="cover"><span class="name">${esc(dayWords(r))}</span><span style="flex:1">${esc(p.title)}</span><button class="btn small ghost" data-open="${p.id}">Open</button></div>`).join('')}</section>` : ''}`;
  }

  function renderEditor() {
    const p = view.editing; const lv = lvls().find(l => l.id === p.level);
    const tot = planTotal(p); let m = 0;
    const saved = (S.plans || []).some(x => x.id === p.id);
    return `
      <section class="card">
        <button class="btn small ghost" data-back>← Back</button>
        <input class="input" id="et" value="${esc(p.title)}" style="margin-top:12px;font-weight:700;font-size:1.1rem" aria-label="Practice name">
        <div class="grid2" style="gap:0 12px">
          <div><label class="lbl" for="ed">Date</label><input class="input" id="ed" type="date" value="${esc(p.date)}"></div>
          <div><label class="lbl" for="es">Start time</label><input class="input" id="es" type="time" value="${esc(p.start)}"></div>
        </div>
        <p class="muted small">${esc(lv.label)} · ${p.coaches || 2} coach${(p.coaches || 2) === 1 ? '' : 'es'}${p.shared ? ' · shared with you' : ''}</p>
      </section>
      <section class="card">
        ${p.blocks.map((b, i) => { const start = m; m += +b.minutes; return `
          <div class="block">
            <div class="time"><b>${clock(p.start, start)}</b>${b.minutes} min</div>
            <div class="what">${b.kind === 'drill' ? `<button class="link" data-drill="${b.drillId}">${esc(blockTitle(b))}</button>` : b.kind === 'stations' ? `<b>Stations, ${b.per || Math.round(b.minutes / 3)} min each</b>${b.drillIds.map(id => `<div><button class="link" data-drill="${id}" style="font-weight:500">• ${esc((drill(id) || {}).title)}</button></div>`).join('')}` : `<b>${esc(b.label)}</b>`}
              ${b.skill && skill(b.skill) ? `<div class="muted small">${esc(skill(b.skill).label)}${b.head ? ' · head start' : ''}</div>` : ''}</div>
            <div class="tools">
              <button class="icon" data-min="${i}" data-d="-1" aria-label="Less time">−</button>
              <button class="icon" data-min="${i}" data-d="1" aria-label="More time">+</button>
              ${b.kind === 'drill' && b.skill ? `<button class="icon" data-swap="${i}" aria-label="Swap for another drill" title="Another drill for this skill">↻</button>` : ''}
              <button class="icon" data-up="${i}" aria-label="Move up">↑</button>
              <button class="icon" data-del="${i}" aria-label="Remove">✕</button>
            </div>
          </div>`; }).join('')}
        <div class="total ${tot > (p.length || tot) + 5 ? 'over' : ''}"><span>Total</span><span>${tot} min${p.length ? ' of ' + p.length : ''}</span></div>
        <div class="row" style="margin-top:12px"><button class="btn quiet small" data-adddrill>+ Add a drill</button><button class="btn quiet small" data-addbreak>+ Water break</button></div>
      </section>
      <section class="card">
        <div class="row">
          <button class="btn" data-save>${saved ? 'Saved ✓' : 'Save to my practices'}</button>
          <button class="btn ghost" data-print>Print</button>
          <button class="btn ghost" data-share>Share</button>
          <button class="btn ghost" data-run>${(p.runs || []).length ? 'Ran ' + p.runs.length + 'x · mark again' : 'Mark as run'}</button>
        </div>
        ${saved ? `<div class="row" style="margin-top:10px"><button class="btn quiet small" data-dup>Make a copy</button><button class="btn danger small" data-delplan>Delete</button></div>` : ''}
        <p class="muted small" style="margin:10px 0 0">Share gives you a link and the plan as text, to send to your assistant coaches yourself.</p>
      </section>`;
  }
  function editorRead() {
    const p = view.editing; if (!p) return;
    const t = $('#et'), d = $('#ed'), s = $('#es');
    if (t) p.title = t.value.trim() || 'Practice';
    if (d) p.date = d.value; if (s) p.start = s.value;
  }
  function persist(p) {
    S.plans = S.plans || [];
    const i = S.plans.findIndex(x => x.id === p.id);
    const copy = JSON.parse(JSON.stringify(p)); delete copy.shared;
    if (i >= 0) S.plans[i] = copy; else S.plans.push(copy);
    save();
  }
  function printPlan(p) {
    let m = 0;
    const rows = p.blocks.map(b => { const st = m; m += +b.minutes;
      const d = b.kind === 'drill' ? drill(b.drillId) : null;
      const how = d ? (d.byLevel[p.level] || d.setup) : b.kind === 'stations' ? b.drillIds.map(id => (drill(id) || {}).title).join(' / ') + ' (rotate every ' + (b.per || 10) + ' min)' : '';
      const pts = d ? d.points.slice(0, 2).join(' ') : '';
      return `<tr><td style="white-space:nowrap">${clock(p.start, st)}<br>${b.minutes} min</td><td><b>${esc(blockTitle(b))}</b>${b.skill && skill(b.skill) ? '<br><i>' + esc(skill(b.skill).label) + '</i>' : ''}</td><td>${esc(how)}${pts ? '<br><small>' + esc(pts) + '</small>' : ''}</td></tr>`; }).join('');
    const eq = new Set(); p.blocks.forEach(b => (b.kind === 'stations' ? b.drillIds : [b.drillId]).forEach(id => { const d = drill(id); if (d) d.equipment.forEach(e => eq.add(e)); }));
    $('#czPrint').innerHTML = `<div class="printPlan"><h2>${esc(p.title)}</h2><p>${esc(levelLabel(p.level))} · ${planTotal(p)} min${p.date ? ' · ' + esc(dayWords(p.date)) : ''}${p.start ? ' · starts ' + clock(p.start, 0) : ''}</p>
      <p><b>Bring:</b> ${[...eq].map(esc).join(', ')}</p>
      <table><thead><tr><th>When</th><th>What</th><th>How at ${esc(levelLabel(p.level))}</th></tr></thead><tbody>${rows}</tbody></table>
      <p><small>LYBS Coaching · Talk less, rep more. No more than 3 or 4 kids in a line.</small></p></div>`;
    doPrint('practice');
  }
  async function sharePlan(p) {
    const link = shareLink(p); const text = planText(p);
    if (navigator.share) {
      try { await navigator.share({ title: p.title, text: text + '\nOpen it in LYBS Team: ' + link }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    openSheet(`<h2>Share this practice</h2>
      <p class="muted small">Copy the link or the text and send it to your coaches yourself. The link carries the whole plan, so it opens the same practice for them.${window.COACHING_TEST_COPY ? ' In this test copy the link points at the app\'s future address, so it only opens once the app is live.' : ''}</p>
      <label class="lbl">Link</label><textarea class="input" rows="3" readonly id="shl">${esc(link)}</textarea>
      <button class="btn small" data-copy="shl" style="margin-top:8px">Copy link</button>
      <label class="lbl">As text</label><textarea class="input" rows="10" readonly id="sht">${esc(text)}</textarea>
      <button class="btn small" data-copy="sht" style="margin-top:8px">Copy text</button>`);
  }
  function addDrillPicker() {
    const p = view.editing;
    const list = drills().filter(d => d.levels.includes(p.level) && !isHomeOnly(d));
    openSheet(`<h2>Add a drill</h2><input class="input" id="pq" type="search" placeholder="Search" style="margin:10px 0">
      <div id="plist">${list.map(d => `<button class="drill" data-pick="${d.id}"><h4>${esc(d.title)}</h4><div class="meta">${d.minutes} min · ${d.skills.map(s => esc(skill(s).label)).join(', ') || 'Every practice'}</div></button>`).join('')}</div>`);
    $('#pq').addEventListener('input', e => { const q = e.target.value.toLowerCase(); document.querySelectorAll('#plist [data-pick]').forEach(b => { b.style.display = b.textContent.toLowerCase().includes(q) ? '' : 'none'; }); });
  }
  function addToPractice(drillId) {
    const d = drill(drillId); const lv = level();
    const mine = (S.plans || []).filter(p => p.level === lv.id);
    openSheet(`<h2>Add "${esc(d.title)}" to</h2>
      <button class="drill" data-addnew="${d.id}"><h4>+ A new ${esc(lv.label)} practice</h4></button>
      ${mine.map(p => `<button class="drill" data-addinto="${p.id}" data-did="${d.id}"><h4>${esc(p.title)}</h4><div class="meta">${p.date ? esc(dayWords(p.date)) + ' · ' : ''}${planTotal(p)} min</div></button>`).join('')}`);
  }


  // ---------- home practice for one player ----------
  // A coach picks a player on their team and what they're working on, and
  // the app suggests drills a family can do with little gear. The sheet
  // carries the player's first name only, and the coach sends it themselves.
  const HOME_OK = ['home_tee', 'home_self_toss', 'k_wall_tennis', 'k_tennis_knees', 'f1_alligator', 'f1_gate', 'ev_catch', 'p1_balance', 'h1_front_toss', 'k_tennis_flies', 'b1_through', 'h2_yes_no'];
  function homeDrills(skillId, lvId) {
    const ok = drills().filter(d => d.levels.includes(lvId) && (HOME_OK.includes(d.id) || (d.tags || []).includes('at home')));
    const match = ok.filter(d => d.skills.includes(skillId));
    return { match, rest: ok.filter(d => !match.includes(d)) };
  }
  const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'Player';
  function homeworkList() { const t = OPTS.teamId || '_'; return ((S.homework || {})[t] || []).slice().sort((a, b) => b.at.localeCompare(a.at)); }
  function renderPlayers() {
    const lv = level(); const ls = levelSkills(lv);
    const roster = (OPTS.roster ? OPTS.roster() : []).filter(r => r && r.name);
    if (!roster.length) return '<section class="card empty">No players on your team in the app yet.</section>';
    const pk = view.hwPick || {};
    const player = roster.some(r => r.name === pk.player) ? pk.player : roster[0].name;
    const ids = ls.core.concat(ls.req, ls.also);
    const sk = ids.includes(pk.skill) ? pk.skill : 'h_contact';
    const hd = homeDrills(sk, lv.id);
    const pre = new Set(hd.match.slice(0, 2).map(d => d.id));
    const row = d => `<label class="pick"><input type="checkbox" name="hwd" value="${d.id}" ${pre.has(d.id) ? 'checked' : ''}><span><b>${esc(d.title)}</b><span class="muted small" style="display:block">${esc(d.equipment.join(', ') || 'No gear needed')}</span></span></label>`;
    const sent = homeworkList();
    return `
      <section class="card">
        <h2>Home practice for a player</h2>
        <p class="muted small" style="margin:4px 0 0">Pick a player and what they're working on. You get a sheet of drills the family can do at home with little gear${OPTS.assign ? ', to send to the family in the app, print or share' : ', to print or send to the parents yourself'}.</p>
        <label class="lbl" for="hwPlayer">Player</label>
        <select class="input" id="hwPlayer">${roster.map(r => `<option value="${esc(r.name)}" ${r.name === player ? 'selected' : ''}>${esc(r.name)}${r.number ? ' #' + esc(r.number) : ''}</option>`).join('')}</select>
        <label class="lbl" for="hwSkill">Working on</label>
        <select class="input" id="hwSkill">${ids.map(id => `<option value="${id}" ${id === sk ? 'selected' : ''}>${esc(skill(id).label)}</option>`).join('')}</select>
        <h3>Drills for home</h3>
        ${hd.match.length ? hd.match.map(row).join('') : '<p class="muted small">No home drill for this skill at this level yet. Pick from the others below.</p>'}
        ${hd.rest.length ? `<details style="margin-top:6px"><summary class="muted small">Other home drills</summary>${hd.rest.map(row).join('')}</details>` : ''}
        <label class="lbl" for="hwNote">A note to the family (optional)</label>
        <textarea class="input" id="hwNote" rows="3" placeholder="Keep your eye on the ball all the way to the bat. Ten minutes, three times a week."></textarea>
        <button class="btn wide" style="margin-top:12px" data-hwmake>Make the family sheet</button>
      </section>
      ${sent.length ? `<section class="card"><h2>Sent home</h2>${sent.map(h => `<div class="hwRow"><span><b>${esc(h.player)}</b> · ${esc(skill(h.skill) ? skill(h.skill).label : '')}<br><span class="muted small">${esc(dayWords(h.at))} · ${h.drills.length} drill${h.drills.length === 1 ? '' : 's'}${(() => { const st = OPTS.homeStatus ? OPTS.homeStatus(h.id) : null; return st ? (st.done ? ' · <b>Family marked it done</b>' : ' · In the family’s app') : ''; })()}</span></span><button class="btn small ghost" data-hwopen="${h.id}">Open</button></div>`).join('')}</section>` : ''}`;
  }
  function makeHomework() {
    const ids = [...ROOT.querySelectorAll('input[name="hwd"]:checked')].map(x => x.value).filter(drill);
    if (!ids.length) { toast('Pick at least one drill'); return; }
    const h = { id: uid(), player: firstName($('#hwPlayer').value), rosterName: $('#hwPlayer').value, team: OPTS.teamName || '', sport: sport(), skill: $('#hwSkill').value, level: level().id, drills: ids, note: ($('#hwNote').value || '').trim().slice(0, 400), at: todayHere() };
    S.homework = S.homework || {}; const t = OPTS.teamId || '_';
    (S.homework[t] = S.homework[t] || []).push(h); save();
    view.hw = h; render(); showHomework(h);
  }
  function homeworkHtml(h, withDiag) {
    const sk = skill(h.skill);
    return `<div class="page" style="max-width:none;margin:0">
      <h2>Home practice for ${esc(h.player)}</h2>
      <p>${sk ? `Working on: <b>${esc(sk.label)}</b>. ${esc(sk.look)}` : ''}</p>
      ${h.note ? `<div class="msg">${esc(h.note)}</div>` : ''}
      ${h.drills.map(drill).filter(Boolean).map(d => `<h3>${esc(d.title)}</h3>${withDiag && d.diagram ? `<div class="diag" style="margin:6px 0">${diagramSvg(d.diagram)}${diagramKey(d.diagram)}</div>` : ''}
        <p style="margin:2px 0"><b>You need:</b> ${esc(d.equipment.join(', ') || 'Nothing special')}</p>
        <p style="margin:2px 0">${esc(d.setup)}</p>
        <ol style="margin:4px 0;padding-left:20px">${d.run.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
        ${d.byLevel[h.level] ? `<p class="small" style="color:#5B6482;margin:2px 0">${esc(d.byLevel[h.level])}</p>` : ''}`).join('')}
      <p class="small" style="color:#5B6482;margin-top:14px">About 10 minutes, a few times a week. ${esc(D.message)}</p>
      <div class="foot">${esc(h.team || OPTS.teamName || 'LYBS')} · from your coach</div>
    </div>`;
  }
  function homeworkText(h) {
    let t = 'Home practice for ' + h.player + (skill(h.skill) ? ': ' + skill(h.skill).label : '') + '\n';
    if (h.note) t += '\n' + h.note + '\n';
    h.drills.map(drill).filter(Boolean).forEach(d => { t += '\n' + d.title + ' (you need: ' + (d.equipment.join(', ') || 'nothing special') + ')\n' + d.run.map((r, i) => (i + 1) + '. ' + r).join('\n') + '\n'; });
    return t + '\nAbout 10 minutes, a few times a week.\n';
  }
  function showHomework(h) {
    const st = OPTS.homeStatus ? OPTS.homeStatus(h.id) : null;
    const canSend = !!OPTS.assign && !h.shared;
    openSheet(`<h2>Family sheet for ${esc(h.player)}</h2>
      ${canSend ? (st ? `<p class="hwSent">${st.done ? `${esc(h.player)}’s family marked it done.` : `Sent to ${esc(h.player)}’s family in the app.`}</p>`
        : `<p class="muted small">Send it to ${esc(h.player)}’s family in the app, where they see the team schedule too. Or print it or share it yourself.</p>
      <button class="btn wide" data-hwassign style="margin:10px 0 0">Send to ${esc(h.player)}’s family in the app</button>`)
        : '<p class="muted small">Print it, or share it to the parents yourself. Nothing is sent from the app.</p>'}
      <div class="row" style="margin:10px 0"><button class="btn ${canSend && !st ? 'ghost' : ''}" data-hwprint>Print</button><button class="btn ghost" data-hwshare>Share or copy</button></div>
      <div style="background:#fff;color:#0B1030;border-radius:12px;padding:6px">${homeworkHtml(h, true)}</div>`);
  }
  async function assignHomework(h) {
    if (!h || !OPTS.assign) return;
    let r; try { r = await OPTS.assign(h); } catch (e) { r = { ok: false }; }
    if (!r || !r.ok) { toast(r && r.reason === 'none' ? `No family for ${h.player} has joined the team in the app yet. Print or share it for now.` : 'That didn’t send. Try again.'); return; }
    toast(`Sent to ${h.player}’s family.`); showHomework(h); render();
  }
  // A parent's view of a sheet the coach sent (opened from their Home).
  let famDone = null;
  function showFamilySheet(h, onDone) {
    famDone = onDone || null;
    openSheet(`<h2>Home practice for ${esc(h.player)}</h2>
      <p class="muted small">From ${esc(h.by || 'your coach')}${h.team ? ' · ' + esc(h.team) : ''}. About 10 minutes, a few times a week.</p>
      ${h.doneByMe ? '<p class="hwSent">You marked this done. Thanks!</p>' : onDone ? '<button class="btn wide" data-hwdone style="margin:10px 0">We practiced it</button>' : ''}
      <div class="row" style="margin:6px 0 10px"><button class="btn ghost small" data-hwprintf>Print</button></div>
      <div style="background:#fff;color:#0B1030;border-radius:12px;padding:6px">${homeworkHtml(h, true)}</div>`);
    famSheet = h;
  }
  let famSheet = null;
  function printHomework(h) { if (!h) return; $('#czPrint').innerHTML = homeworkHtml(h); doPrint('sheet'); }
  async function shareHomework(h) {
    if (!h) return; const text = homeworkText(h);
    if (navigator.share && !window.COACHING_TEST_COPY) { try { await navigator.share({ title: 'Home practice for ' + h.player, text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    openSheet(`<h2>Send it to the family</h2><p class="muted small">Copy this and send it to the parents in a text or email yourself.</p>
      <textarea class="input" rows="12" readonly id="hwt">${esc(text)}</textarea><button class="btn small" data-copy="hwt" style="margin-top:8px">Copy</button>`);
  }

  // ---------- coach guide ----------
  function renderGuide() {
    const lv = level();
    return `
      <section class="card hero"><div class="kicker">Coaching the coaches</div><h2>How to run a great practice</h2>
        <p class="muted" style="margin:6px 0 0">${esc(D.message)}</p></section>
      <div class="grid2">${D.guide.map(g => `<section class="card"><h2>${g.icon} ${esc(g.title)}</h2><ul class="plain">${g.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`).join('')}</div>
      <section class="card"><h2>📏 ${esc(lv.label)} in one line</h2><p style="margin:4px 0 0">${esc(lv.block)} Practices of about ${lv.length} minutes.</p></section>`;
  }

  // ---------- kids & families ----------
  function renderFamilies() {
    const lv = level(); const qs = quizFor(lv.id);
    if (view.quiz && view.quiz.level === lv.id) return renderQuiz();
    return `
      <section class="card hero"><div class="kicker">${esc(lv.label)}</div><h2>For kids and families</h2>
        <p class="muted" style="margin:6px 0 0">A quiz kids can take on a phone, and a few printed pages for each player: the rules at this level, what we're working on, and what to practice at home. Good for clinics and the first practice.</p>
        <div class="row" style="margin-top:14px"><button class="btn quiet" data-quiz>Take the ${esc(lv.label)} quiz (${qs.length})</button><button class="btn quiet" data-printbook>Print the booklet</button></div></section>
      ${bookletPages(lv).map(pg => `<div class="page">${pg}</div>`).join('')}`;
  }
  // A crew's written booklet for this level and sport (Markdown turned into
  // blocks when the data is built): split into pages at each ## heading,
  // about three sections a page.
  function docPages(blocks) {
    const bold = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\s)\*([^*]+)\*(?=\s|$)/g, '$1<em>$2</em>');
    const html = b => b.h1 ? `<div class="coverTitle"><img src="assets/images/lybs-primary.png" alt="LYBS"><h1>${esc(b.h1)}</h1></div>` : b.h2 ? `<h2>${esc(b.h2)}</h2>` : b.h3 ? `<h3>${esc(b.h3)}</h3>` : b.li ? `<ul class="plain">${b.li.map(x => `<li>${bold(x)}</li>`).join('')}</ul>` : `<p>${bold(b.p || '')}</p>`;
    const pages = []; let cur = [], secs = 0;
    blocks.forEach(b => { if (b.h2 && secs >= 3) { pages.push(cur); cur = []; secs = 0; } if (b.h2) secs++; cur.push(html(b)); });
    if (cur.length) pages.push(cur);
    return pages.map(p => p.join(''));
  }
  // All-Star tournament play: only where it differs from the regular season,
  // each point with the official page it came from (Nathan, Dec 23).
  const tourney = lv => ((D.tourney || {})[sport()] || {})[lv.id] || null;
  const srcName = u => /Pitch%20Count/.test(u) ? 'Cal Ripken pitch count sheet' : /LeagueGuide/.test(u) ? 'Babe Ruth League 2026 League Guide' : /RulesChangeMemo/.test(u) ? 'Babe Ruth League 2026 rule changes' : /(\d{4})-(softball-)?rule-changes/.test(u) ? 'Babe Ruth League ' + u.match(/(\d{4})-/)[1] + ' rule changes' : 'Babe Ruth League';
  function tourneyCard(lv) {
    const t = tourney(lv); if (!t || !t.points.length) return '';
    const srcs = [...new Set(t.points.map(p => p.s))];
    return `<section class="card tourney">
      <div class="kicker">All-Stars</div>
      <h2>${esc(t.name)}</h2>
      <p class="muted small" style="margin:4px 0 8px">All-Star teams play the tournament rules, which are a little different at ${esc(lv.label)}:</p>
      <ul class="plain">${t.points.map(p => `<li>${esc(p.t)}</li>`).join('')}</ul>
      <p class="muted small src">From ${srcs.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(srcName(u))}</a>`).join(', ')}.</p>
    </section>`;
  }
  const tourneyPage = lv => { const t = tourney(lv); return t && t.points.length ? `<h2>All-Stars: ${esc(t.name)}</h2><p>All-Star teams play the tournament rules, which are a little different at ${esc(lv.label)}:</p><ul class="plain">${t.points.map(p => `<li>${esc(p.t)}</li>`).join('')}</ul><div class="foot">From Babe Ruth League's official rules pages</div>` : ''; };
  function bookletPages(lv) {
    const doc = ((D.bookletDocs || {})[lv.id] || {})[sport()];
    if (doc && doc.length) {
      const qs = quizFor(lv.id), letters = 'ABCDE', ls = levelSkills(lv);
      return docPages(doc).concat(tourneyPage(lv) ? [tourneyPage(lv)] : [], [
        `<h2>What we're working on</h2>${ls.core.concat(ls.req).map(id => `<div class="tick"><span class="box"></span><span><b>${esc(skill(id).label)}.</b> ${esc(skill(id).look)}</span></div>`).join('')}`,
        `<h2>Quiz: how well do you know ${esc(lv.label)}?</h2>${qs.map((q, i) => `<div class="qz"><b>${i + 1}. ${esc(q.q)}</b><ol>${q.c.map(c => `<li>${esc(c)}</li>`).join('')}</ol></div>`).join('')}
         <div class="answers">Answers: ${qs.map((q, i) => (i + 1) + '-' + letters[q.a]).join('  ')}</div><div class="foot">LYBS · ${esc(lv.label)} player and family guide</div>`]);
    }
    const ls = levelSkills(lv); const b = bookletFor(lv.id); const qs = quizFor(lv.id);
    const next = lv.nextLevel ? levelLabel(lv.nextLevel) : '';
    const home = b.offSeason.map(drill).filter(d => d && sportOk(d));
    const letters = 'ABCDE';
    return [
      `<div class="coverTitle"><img src="assets/images/lybs-primary.png" alt="LYBS"><h1>${esc(lv.label)}</h1><p style="font-size:1.1rem">Player and family guide</p></div>
       <p>${esc(b.welcome)}</p>
       <div class="msg">${esc(D.message)}</div>
       <h3>Every player at practice</h3>
       <ul class="plain"><li>Bring a glove, water, and a hat. Helmets are worn to bat and run the bases.</li><li>Tell your coach when you can't make it. Families can mark Going or Not going in LYBS Team.</li><li>Try every drill, and cheer for your teammates.</li></ul>`,
      `<h2>What's new at ${esc(lv.label)}</h2>
       <ul class="plain">${lv.unlocks.map(u => `<li>${esc(u)}</li>`).join('')}</ul>
       <h2 style="margin-top:20px">What we're working on</h2>
       <p class="small" style="color:#5B6482">${ls.tier ? 'These are the skills the league looks for before ' + esc(next) + ' (' + esc(ls.tier.label) + ').' : 'Majors works on the full league standard.'}</p>
       ${ls.core.concat(ls.req).map(id => `<div class="tick"><span class="box"></span><span><b>${esc(skill(id).label)}.</b> ${esc(skill(id).look)}</span></div>`).join('')}`,
      `<h2>Practice at home</h2>
       <p><b>Off-season:</b> a few times a week, 10 to 15 minutes. Pick any two.</p>
       ${home.map(d => `<h3>${esc(d.title)}</h3><p style="margin:2px 0">${esc(d.setup)} ${esc(d.run.slice(0, 2).join(' '))}</p><p class="small" style="margin:2px 0;color:#5B6482">${esc(d.byLevel[lv.id] || d.points[0])}</p>`).join('')}
       <h3>During the season</h3><p style="margin:2px 0">${esc(b.inSeason)} On top of practice, that is what keeps players getting better week to week.</p>
       ${b.pitching ? `<h3>Pitching</h3><p style="margin:2px 0">${esc(b.pitching)}</p>` : ''}`,
      ...(tourneyPage(lv) ? [tourneyPage(lv)] : []),
      `<h2>Quiz: how well do you know ${esc(lv.label)}?</h2>
       ${qs.map((q, i) => `<div class="qz"><b>${i + 1}. ${esc(q.q)}</b><ol>${q.c.map(c => `<li>${esc(c)}</li>`).join('')}</ol></div>`).join('')}
       <div class="answers">Answers: ${qs.map((q, i) => (i + 1) + '-' + letters[q.a]).join('  ')}</div>
       <div class="foot">LYBS · ${esc(lv.label)} player and family guide</div>`,
    ];
  }
  function renderQuiz() {
    const z = view.quiz; const qs = quizFor(z.level); const lv = level();
    if (z.i >= qs.length) {
      const great = z.right === qs.length;
      return `<section class="card quiz"><div class="big">${great ? '🏆' : z.right >= qs.length * 0.7 ? '⭐' : '💪'}</div>
        <div class="q">You got ${z.right} of ${qs.length}!</div>
        <p class="muted">${great ? 'Perfect. You know your ' + esc(lv.label) + ' rules.' : 'Nice try. Every time you play, you learn a little more. Try it again!'}</p>
        <div class="row" style="justify-content:center"><button class="btn" data-quiz>Try again</button><button class="btn ghost" data-quitquiz>Done</button></div></section>`;
    }
    const q = qs[z.i];
    return `<section class="card quiz">
      <div class="prog">${esc(lv.label)} quiz · ${z.i + 1} of ${qs.length}</div>
      <div class="q">${esc(q.q)}</div>
      ${q.c.map((c, i) => `<button class="choice ${z.picked != null ? (i === q.a ? 'right' : i === z.picked ? 'wrong' : '') : ''}" data-ans="${i}" ${z.picked != null ? 'disabled' : ''}>${esc(c)}</button>`).join('')}
      ${z.picked != null ? `<p style="font-weight:700;font-size:1.1rem">${z.picked === q.a ? '✅ Right!' : '👀 Not quite. It\'s "' + esc(q.c[q.a]) + '".'}</p><button class="btn wide" data-next>${z.i + 1 < qs.length ? 'Next question' : 'See my score'}</button>` : ''}
      <p><button class="btn small ghost" data-quitquiz style="margin-top:10px">Stop the quiz</button></p>
    </section>`;
  }

  // ---------- events ----------
  function onClick(e) {
    const t = e.target.closest('button, [data-drill]'); if (!t) return;
    const ds = t.dataset;
    if ('otherlv' in ds) { view.otherLevels = true; render(); return; }
    if ('myteam' in ds) { view.otherLevels = false; S.level = OPTS.level; if (OPTS.sport) S.sport = OPTS.sport; view.editing = null; view.quiz = null; save(); render(); return; }
    if (ds.sport) { S.sport = ds.sport; view.editing = null; view.quiz = null; save(); render(); return; }
    if (ds.level) { S.level = ds.level; view.editing = null; view.quiz = null; view.hw = null; save(); render(); return; }
    if (ds.csec) { view.tab = ds.csec; if (ds.csec !== 'plans') view.editing = null; view.quiz = null; render(); window.scrollTo(0, 0); return; }
    if (ds.skill) { showSkill(ds.skill); return; }
    if (ds.drill) { showDrill(ds.drill); return; }
    if ('dom' in ds) { view.drills.domain = ds.dom; render(); return; }
    if ('tagf' in ds) { view.drills.tag = ds.tagf; render(); return; }
    if ('allv' in ds) { view.drills.all = !view.drills.all; render(); return; }
    if ('dfclear' in ds) { view.drills.domain = ''; view.drills.tag = ''; view.drills.q = ''; render(); return; }
    if (ds.seg) { closeSheet(); view.plans = ds.seg; view.editing = null; view.clinic = null; view.tab = 'plans'; render(); return; }
    if (ds.clinic) { view.clinic = ds.clinic; render(); window.scrollTo(0, 0); return; }
    if ('clinicback' in ds) { view.clinic = null; render(); return; }
    if (ds.cldrill != null) { showClinicDrill(clinicById(view.clinic), +ds.cldrill); return; }
    if ('clprint' in ds) { const p = clinicById(view.clinic); if (p) { $('#czPrint').innerHTML = clinicPrintHtml(p); doPrint('clinic plan'); } return; }
    if (ds.useseason != null) { const p = seasonPlans(level())[+ds.useseason]; view.editing = p; render(); window.scrollTo(0, 0); return; }
    if ('build' in ds) {
      const ids = [...document.querySelectorAll('input[name="bf"]:checked')].map(x => x.value);
      if (ids.length < 1) { toast('Pick at least one skill'); return; }
      view.buildFocus = { level: level().id, ids };
      view.editing = buildPlan({ level: level().id, title: $('#bt').value.trim() || 'Practice', date: $('#bd').value, start: $('#bs').value, length: +$('#bl').value, coaches: +$('#bc').value, focus: ids, headStart: !!($('#bh') && $('#bh').checked), seed: Math.floor(Math.random() * 7) });
      render(); window.scrollTo(0, 0); return;
    }
    if (ds.open) { const p = (S.plans || []).find(x => x.id === ds.open); if (p) { S.level = p.level; view.editing = JSON.parse(JSON.stringify(p)); view.tab = 'plans'; render(); window.scrollTo(0, 0); } return; }
    if ('back' in ds) { editorRead(); view.editing = null; render(); return; }
    const p = view.editing;
    if (p) {
      if (ds.min != null) { editorRead(); const b = p.blocks[+ds.min]; const step = b.kind === 'stations' ? 3 : 1; b.minutes = Math.max(1, +b.minutes + step * +ds.d); if (b.kind === 'stations') b.per = Math.round(b.minutes / 3); render(); return; }
      if (ds.swap != null) { editorRead(); const b = p.blocks[+ds.swap]; const c = drillsFor(b.skill, p.level); if (c.length > 1) { const used = new Set(p.blocks.map(x => x.drillId)); const i = c.findIndex(d => d.id === b.drillId); let n = c[(i + 1) % c.length]; for (let k = 1; k < c.length; k++) { const cand = c[(i + k) % c.length]; if (!used.has(cand.id)) { n = cand; break; } } b.drillId = n.id; toast('Swapped for ' + n.title); } else toast('That\'s the only drill for this skill at this level'); render(); return; }
      if (ds.up != null) { editorRead(); const i = +ds.up; if (i > 0) { const [b] = p.blocks.splice(i, 1); p.blocks.splice(i - 1, 0, b); } render(); return; }
      if (ds.del != null) { editorRead(); p.blocks.splice(+ds.del, 1); render(); return; }
      if ('adddrill' in ds) { editorRead(); addDrillPicker(); return; }
      if ('addbreak' in ds) { editorRead(); p.blocks.splice(Math.max(p.blocks.length - 1, 0), 0, { id: uid(), kind: 'break', label: 'Water break', minutes: 3 }); render(); return; }
      if (ds.pick) { const d = drill(ds.pick); p.blocks.splice(Math.max(p.blocks.length - 2, 0), 0, { id: uid(), kind: 'drill', drillId: d.id, skill: d.skills[0] || '', minutes: d.minutes }); closeSheet(); render(); toast('Added ' + d.title); return; }
      if ('save' in ds) { editorRead(); persist(p); delete p.shared; toast('Saved to my practices'); render(); return; }
      if ('print' in ds) { editorRead(); printPlan(p); return; }
      if ('share' in ds) { editorRead(); sharePlan(p); return; }
      if ('run' in ds) { editorRead(); p.runs = p.runs || []; p.runs.push(p.date || todayHere()); persist(p); toast('Marked as run. It counts in This season.'); render(); return; }
      if ('dup' in ds) { editorRead(); const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.title += ' (copy)'; c.runs = []; persist(c); view.editing = c; toast('Copy made'); render(); return; }
      if ('delplan' in ds) { ask('Delete "' + p.title + '"?', 'Delete it', () => { S.plans = (S.plans || []).filter(x => x.id !== p.id); save(); view.editing = null; view.plans = 'mine'; render(); }); return; }
    }
    if (ds.addto) { addToPractice(ds.addto); return; }
    if (ds.addnew) { const d = drill(ds.addnew); const pl = buildPlan({ level: level().id, title: level().label + ' practice', length: level().length, focus: d.skills.slice(0, 1) }); pl.blocks.splice(pl.blocks.length - 2, 0, { id: uid(), kind: 'drill', drillId: d.id, skill: d.skills[0] || '', minutes: d.minutes }); closeSheet(); view.tab = 'plans'; view.editing = pl; render(); window.scrollTo(0, 0); return; }
    if (ds.addinto) { const pl = (S.plans || []).find(x => x.id === ds.addinto); const d = drill(ds.did); if (pl && d) { pl.blocks.splice(Math.max(pl.blocks.length - 2, 0), 0, { id: uid(), kind: 'drill', drillId: d.id, skill: d.skills[0] || '', minutes: d.minutes }); save(); closeSheet(); toast('Added to ' + pl.title); } return; }
    if (ds.copy) { const el = document.getElementById(ds.copy); el.select(); try { navigator.clipboard.writeText(el.value).then(() => toast('Copied'), () => { document.execCommand('copy'); toast('Copied'); }); } catch (err) { document.execCommand('copy'); toast('Copied'); } return; }
    if ('quiz' in ds) { view.quiz = { level: level().id, i: 0, right: 0, picked: null }; view.tab = 'families'; render(); window.scrollTo(0, 0); return; }
    if ('quitquiz' in ds) { view.quiz = null; render(); return; }
    if (ds.ans != null && view.quiz) { const z = view.quiz; z.picked = +ds.ans; if (z.picked === quizFor(z.level)[z.i].a) z.right++; render(); return; }
    if ('next' in ds && view.quiz) { view.quiz.i++; view.quiz.picked = null; render(); return; }
    if (ds.hwplayer != null || ds.hwskill != null) return;
    if ('hwmake' in ds) { makeHomework(); return; }
    if ('hwprint' in ds) { printHomework(view.hw); return; }
    if ('hwshare' in ds) { shareHomework(view.hw); return; }
    if ('hwassign' in ds) { assignHomework(view.hw); return; }
    if ('hwdone' in ds) { const f = famDone; famDone = null; if (f) Promise.resolve(f()).then(() => { if (famSheet) { famSheet.doneByMe = true; showFamilySheet(famSheet, null); } toast('Nice work! Your coach can see it.'); }); return; }
    if ('hwprintf' in ds) { printHomework(famSheet); return; }
    if (ds.hwopen) { const h = homeworkList().find(x => x.id === ds.hwopen); if (h) { view.hw = h; showHomework(h); } return; }
    if ('printbook' in ds) { $('#czPrint').innerHTML = bookletPages(level()).map(pg => `<div class="page">${pg}</div>`).join(''); doPrint('booklet'); return; }
  }
  function onInput(e) {
    if (e.target.id === 'dq') { view.drills.q = e.target.value; const pos = e.target.selectionStart; render(); const el = $('#dq'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
  }
  function onChange(e) {
    if (e.target.id === 'dfDom') { view.drills.domain = e.target.value; render(); return; }
    if (e.target.id === 'dfTag') { view.drills.tag = e.target.value; render(); return; }
    if (e.target.id === 'slen') { view.seasonLen = +e.target.value; render(); }
    if (e.target.id === 'hwPlayer' || e.target.id === 'hwSkill') { view.hwPick = { player: $('#hwPlayer').value, skill: $('#hwSkill').value }; render(); }
  }

  // A practice shared by link (#plan=...) opens in the Coaching tab.
  let pendingShared = null;
  (function readHash() {
    const m = location.hash.match(/plan=([A-Za-z0-9_-]+)/);
    if (!m) return;
    pendingShared = m[1];
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  })();

  async function loadData() {
    if (D) return D;
    D = window.DRILL_LAYER || await (await fetch('data/drill-layer.json', { cache: 'no-cache' })).json();
    return D;
  }
  // The app draws the Coaching tab, then calls mount(el, opts) on it.
  async function mount(el, opts) {
    ROOT = el; OPTS = opts || {};
    try { await loadData(); } catch (e) { el.innerHTML = '<div class="cz"><p class="empty">The coaching sections didn\'t load. Check your signal and try again.</p></div>'; return; }
    if (ROOT !== el) return; // the tab changed while loading
    if ((OPTS.level || OPTS.sport) && (!view.otherLevels || S.levelSetFor !== OPTS.teamId)) { if (OPTS.level) S.level = OPTS.level; if (OPTS.sport) S.sport = OPTS.sport; S.levelSetFor = OPTS.teamId || ''; view.otherLevels = false; }
    if (!S.level) S.level = 'rookies';
    if (pendingShared) { const p = decodePlan(pendingShared); pendingShared = null; if (p) { p.shared = true; S.level = p.level; view.tab = 'plans'; view.editing = p; } }
    if (OPTS.section) { view.tab = OPTS.section; view.editing = null; }
    render();
    if (!el.__czWired) {
      el.__czWired = true;
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      el.addEventListener('change', onChange);
    }
    if (OPTS.openDrill) showDrill(OPTS.openDrill);
  }
  if (!window.__czKeys) { window.__czKeys = true; document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); }); }

  window.LYBSCoaching = {
    mount, loadData, hasShared: () => !!pendingShared,
    levelFor: division => { const v = String(division || '').toLowerCase(); return /\b(tee|t)-?ball\b|\b6u\b/.test(v) ? 'tball' : /rookie|\b8u\b/.test(v) ? 'rookies' : /minor|\b10u\b/.test(v) ? 'minors' : /major|\b12u\b|\b14u\b|\b16u\b|junior|senior/.test(v) ? 'majors' : ''; },
    drillsForSkill: (skillId, lvId, sp) => { if (!D) return []; const was = S.sport; if (sp) S.sport = sp; const out = drillsFor(skillId, lvId || level().id).map(d => ({ id: d.id, title: d.title })); S.sport = was; return out; },
    // sp: 'baseball' or 'softball' for one reader; leave it out for words that serve both sports.
    skills: sp => (D ? D.skills.map(s => ({ id: s.id, label: skillIn(s, sp).label })) : []),
    // Every way a skill's name has been written, so a headline saved from an old default can be told apart from one the board typed.
    skillNames: id => { const k = D && D.skills.find(s => s.id === id); return k ? [undefined, 'baseball', 'softball'].map(sp => skillIn(k, sp).label) : []; },
    drillTitle: id => { const d = D && drill(id); return d ? d.title : ''; },
    showFamilySheet: (h, onDone) => { if (D) showFamilySheet(h, onDone); },
    buildPlan: o => buildPlan(o), encodePlan: p => encodePlan(p), decodePlan: x => decodePlan(x), data: () => D,
  };
})();
