/* LYBS Coaching (coaching.html): a standalone coaching app.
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
 * Content lives in data/drill-layer.json (built from the drill-layer source).
 * The test copy sets window.DRILL_LAYER instead of fetching it.
 */
(function () {
  'use strict';

  const STORE = 'lybsCoaching.v1';
  const SCHEDULE_URL = 'https://lybs-ballclub.web.app/schedule.html';
  let D = null;            // the content
  let S = load();          // the coach's own: level, plans, last tab
  let view = { tab: S.tab || 'level', drills: { q: '', domain: '', tag: '', all: false }, plans: 'season', editing: null, quiz: null, seasonLen: null };

  // ---------- small helpers ----------
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  const level = () => D.levels.find(l => l.id === S.level) || D.levels[0];
  const skill = id => D.skills.find(s => s.id === id);
  const drill = id => D.drills.find(d => d.id === id);
  const domain = key => D.domains.find(d => d.key === key) || { icon: '•', label: '' };
  const tier = id => D.tiers.find(t => t.id === id);
  const levelLabel = id => (D.levels.find(l => l.id === id) || {}).label || id;
  const isHomeOnly = d => d.group === 'At home';

  // What a level works on: the next tier's list, then the skills the rules
  // bring in here. Majors has no next tier in the Dashboard, so it works on
  // the whole list.
  function levelSkills(lv) {
    const t = lv.towardTier ? tier(lv.towardTier) : null;
    const req = t ? t.requires.slice() : D.skills.map(s => s.id);
    const also = lv.alsoHere.filter(s => !req.includes(s));
    return { tier: t, req, also, head: lv.headStart.filter(s => !req.includes(s) && !also.includes(s)) };
  }
  function drillsFor(skillId, lvId, opts) {
    opts = opts || {};
    return D.drills.filter(d => d.skills.includes(skillId) && d.levels.includes(lvId) && !d.id.startsWith('ev_') && (opts.home || !isHomeOnly(d)));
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
    const lv = D.levels.find(l => l.id === o.level);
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
    if (p.date) t += p.date + (p.start ? ' at ' + clock(p.start, 0) : '') + '\n';
    let m = 0;
    p.blocks.forEach(b => { t += '\n' + clock(p.start, m) + '  ' + blockTitle(b) + ' (' + b.minutes + ' min)'; m += +b.minutes; });
    return t + '\n';
  }

  // Print what is in #print. The test copy runs where printing is blocked,
  // so it shows the print view on screen instead.
  function doPrint(what) {
    if (window.COACHING_TEST_COPY) {
      openSheet(`<h2>Print preview</h2><p class="note">Printing works in the real app. This test copy can't print, so here is what the printed ${esc(what)} looks like.</p><div style="background:#fff;color:#0B1030;border-radius:12px;padding:8px">${$('#print').innerHTML}</div>`);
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
  function render() {
    S.tab = view.tab; save();
    const lv = level();
    document.getElementById('app').innerHTML = `
      <header class="top">
        <div class="topRow">
          <img src="assets/images/lybs-icon.png" alt="">
          <h1>LYBS Coaching</h1>
          <a class="out" href="${SCHEDULE_URL}" target="_blank" rel="noopener">Team Schedule ↗</a>
        </div>
        <div class="levels" role="group" aria-label="Level">
          ${D.levels.map(l => `<button class="lvl" data-level="${l.id}" aria-pressed="${l.id === lv.id}">${esc(l.label)}</button>`).join('')}
        </div>
      </header>
      <main id="main">${renderTab()}</main>
      <nav class="tabs"><div class="inner">
        ${[['level', '🎯', 'Level'], ['drills', '⚾', 'Drills'], ['plans', '📋', 'Practices'], ['guide', '🧑‍🏫', 'Coach guide'], ['families', '📘', 'Kids & families']]
          .map(([k, i, n]) => `<button data-tab="${k}" ${view.tab === k ? 'aria-current="page"' : ''}><span>${i}</span>${n}</button>`).join('')}
      </div></nav>
      <div id="print"></div>`;
  }
  function renderTab() {
    switch (view.tab) {
      case 'drills': return renderDrills();
      case 'plans': return renderPlans();
      case 'guide': return renderGuide();
      case 'families': return renderFamilies();
      default: return renderLevel();
    }
  }

  function skillRow(id, lvId, why) {
    const s = skill(id); const n = drillsFor(id, lvId).length;
    return `<button class="skill" data-skill="${id}">
      <span class="ico">${domain(s.domain).icon}</span>
      <span><b>${esc(s.label)}</b><span class="why">${esc(why || s.look)}</span></span>
      <span class="count">${n} drill${n === 1 ? '' : 's'}</span></button>`;
  }

  function renderLevel() {
    const lv = level(); const ls = levelSkills(lv);
    const next = lv.nextLevel ? levelLabel(lv.nextLevel) : null;
    return `
      <section class="card hero">
        <div class="kicker">${esc(lv.label)} · ages ${esc(lv.ages)}</div>
        <h2>${ls.tier ? 'Getting players ' + esc(ls.tier.label.toLowerCase()) : 'The full game'}</h2>
        <p class="muted" style="margin:6px 0 0">${ls.tier ? esc(ls.tier.note) + ' ' : ''}${esc(lv.block)}</p>
        <div class="row" style="margin-top:14px">
          <button class="btn quiet" data-go="plans">Plan a practice</button>
          <button class="btn quiet" data-go="families">Family booklet</button>
        </div>
      </section>
      <div class="grid2">
        <section class="card">
          <div class="kicker">${ls.tier ? 'What ' + esc(next) + ' asks for' : 'What Majors works on'}</div>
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
          ${lv.headStartNote ? `<section class="card">
            <div class="kicker">Late season</div>
            <h2>Head start for ${esc(next)}</h2>
            <p class="muted small" style="margin:0 0 6px">${esc(lv.headStartNote)}</p>
            ${ls.head.map(id => skillRow(id, lv.id)).join('')}
            ${lv.headStartDrills.map(id => { const d = drill(id); return `<button class="skill" data-drill="${id}"><span class="ico">🚀</span><span><b>${esc(d.title)}</b><span class="why">${esc((d.byLevel || {})[lv.id] || '')}</span></span></button>`; }).join('')}
          </section>` : ''}
        </div>
      </div>`;
  }

  function renderDrills() {
    const lv = level(); const f = view.drills;
    let list = D.drills.filter(d => f.all || d.levels.includes(lv.id));
    if (f.domain === 'every') list = list.filter(d => d.id.startsWith('ev_'));
    else if (f.domain) list = list.filter(d => d.skills.some(s => skill(s).domain === f.domain));
    if (f.tag) list = list.filter(d => (d.tags || []).includes(f.tag));
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter(d => (d.title + ' ' + d.setup + ' ' + d.run.join(' ') + ' ' + d.equipment.join(' ') + ' ' + d.skills.map(s => skill(s).label).join(' ')).toLowerCase().includes(q)); }
    return `
      <section class="card">
        <input class="input" id="dq" type="search" placeholder="Search drills: tennis ball, PVC, bunt…" value="${esc(f.q)}">
        <div class="chips">
          <button class="chip" data-dom="" aria-pressed="${!f.domain}">All skills</button>
          <button class="chip" data-dom="every" aria-pressed="${f.domain === 'every'}">Every practice</button>
          ${D.domains.map(d => `<button class="chip" data-dom="${d.key}" aria-pressed="${f.domain === d.key}">${d.icon} ${esc(d.label)}</button>`).join('')}
        </div>
        <div class="chips">
          ${[['', 'Any drill'], ['clinic', 'Clinic drills'], ['league hub', 'League resource hub'], ['at home', 'At home']].map(([k, n]) => `<button class="chip" data-tagf="${k}" aria-pressed="${f.tag === k}">${n}</button>`).join('')}
          <button class="chip" data-allv aria-pressed="${f.all}">${f.all ? 'Showing every level' : 'Only ' + esc(lv.label)}</button>
        </div>
      </section>
      <p class="muted small">${list.length} drill${list.length === 1 ? '' : 's'}${f.all ? '' : ' for ' + esc(lv.label)}</p>
      <div class="drillGrid">${list.map(d => drillCard(d, lv.id)).join('') || '<p class="empty">No drills match.</p>'}</div>`;
  }
  function tagHtml(d) {
    return (d.tags || []).map(t => `<span class="tag ${t === 'league hub' ? 'hub' : t === 'clinic' ? 'clinic' : ''}">${esc(t)}</span>`).join('');
  }
  function drillCard(d, lvId) {
    const head = headStartOnly(d, lvId) ? '<span class="tag clinic">head start</span>' : '';
    return `<button class="drill" data-drill="${d.id}">
      <h4>${esc(d.title)}</h4>
      <div class="meta">${d.minutes} min · ${esc(d.group)}${d.levels.length < 4 ? ' · ' + d.levels.map(levelLabel).join(', ') : ''}</div>
      <div>${d.skills.map(s => `<span class="tag">${esc(skill(s).label)}</span>`).join('')}${head}${tagHtml(d)}</div>
    </button>`;
  }

  function openSheet(html) {
    closeSheet();
    const sc = document.createElement('div'); sc.className = 'scrim'; sc.id = 'scrim';
    sc.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button class="close" data-close aria-label="Close">✕</button>${html}</div>`;
    sc.addEventListener('click', e => { if (e.target === sc || e.target.closest('[data-close]')) closeSheet(); });
    document.body.appendChild(sc);
  }
  function closeSheet() { const s = $('#scrim'); if (s) s.remove(); }

  function showDrill(id) {
    const d = drill(id); if (!d) return;
    const lv = level();
    const here = d.byLevel[lv.id];
    const other = Object.keys(d.byLevel).filter(k => k !== lv.id);
    openSheet(`
      <div class="kicker">${d.minutes} min · ${esc(d.group)}</div>
      <h2>${esc(d.title)}</h2>
      <div style="margin:8px 0">${d.skills.map(s => `<span class="tag">${esc(skill(s).label)}</span>`).join('')}${tagHtml(d)}</div>
      ${here ? `<div class="atLevel"><b>At ${esc(lv.label)}:</b> ${esc(here)}</div>` : (!d.levels.includes(lv.id) ? `<div class="note">This drill isn't set for ${esc(lv.label)}. It's used at ${d.levels.map(levelLabel).join(', ')}.</div>` : '')}
      ${d.equipment.length ? `<h3>You need</h3><p style="margin:4px 0">${d.equipment.map(esc).join(', ')}</p>` : ''}
      <h3>Set up</h3><p style="margin:4px 0">${esc(d.setup)}</p>
      <h3>Run it</h3><ol>${d.run.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
      <h3>Coaching points</h3><ul>${d.points.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      ${d.game && d.game !== 'None needed.' ? `<div class="gameBox"><b>Make it a game:</b> ${esc(d.game)}</div>` : ''}
      ${d.skills.length ? `<h3>What good looks like</h3><ul>${d.skills.map(s => `<li><b>${esc(skill(s).label)}:</b> ${esc(skill(s).look)}</li>`).join('')}</ul>` : ''}
      ${other.length ? `<h3>At other levels</h3><ul>${other.map(k => `<li><b>${esc(levelLabel(k))}:</b> ${esc(d.byLevel[k])}</li>`).join('')}</ul>` : ''}
      ${d.links && d.links.length ? `<h3>More</h3><ul>${d.links.map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a></li>`).join('')}</ul>` : ''}
      ${!isHomeOnly(d) && d.levels.includes(lv.id) ? `<div class="row" style="margin-top:16px"><button class="btn" data-addto="${d.id}">Add to a practice</button></div>` : ''}
    `);
  }
  function showSkill(id) {
    const s = skill(id); const lv = level();
    const list = drillsFor(id, lv.id, { home: true });
    const t = D.tiers.filter(t => t.requires.includes(id)).map(t => t.label);
    openSheet(`
      <div class="kicker">${domain(s.domain).icon} ${esc(domain(s.domain).label)}</div>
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
    const seg = [['season', 'Season plan'], ['build', 'Build'], ['mine', 'My practices'], ['track', 'This season']];
    let body = '';
    if (view.editing) body = renderEditor();
    else if (view.plans === 'build') body = renderBuild();
    else if (view.plans === 'mine') body = renderMine();
    else if (view.plans === 'track') body = renderTrack();
    else body = renderSeason();
    return `${view.editing ? '' : `<div class="seg">${seg.map(([k, n]) => `<button data-seg="${k}" aria-pressed="${view.plans === k}">${n}</button>`).join('')}</div>`}${body}`;
  }
  function seasonPlans(lv) {
    const len = view.seasonLen || lv.length;
    return (D.season[lv.id] || []).map((p, i) => buildPlan({ level: lv.id, length: len, coaches: 2, focus: p.focus, headStart: !!p.headStart, title: p.title, seed: i }));
  }
  function renderSeason() {
    const lv = level(); const len = view.seasonLen || lv.length;
    const plans = seasonPlans(lv);
    return `
      <section class="card">
        <h2>${esc(lv.label)} season plan</h2>
        <p class="muted small" style="margin:4px 0 10px">Eight practices that cover every skill ${lv.towardTier ? 'for ' + esc(tier(lv.towardTier).label) : 'at this level'}${lv.headStartNote ? ', with a head start at the end for kids moving up' : ''}. Open one to change it, then save it as yours.</p>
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
    const pick = new Set((view.buildFocus && view.buildFocus.level === lv.id) ? view.buildFocus.ids : ls.req.slice(0, 3));
    const opt = (id) => { const s = skill(id); return `<label class="tick" style="display:flex;gap:10px;align-items:flex-start;margin:8px 0"><input type="checkbox" name="bf" value="${id}" ${pick.has(id) ? 'checked' : ''} style="width:22px;height:22px;flex:none"> <span>${domain(s.domain).icon} ${esc(s.label)}</span></label>`; };
    const today = new Date().toISOString().slice(0, 10);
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
        <div class="kicker">${ls.tier ? esc(ls.tier.label) : 'League standard'}</div>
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
        <div class="muted small">${esc(levelLabel(p.level))} · ${planTotal(p)} min${p.date ? ' · ' + esc(p.date) : ''}${p.runs && p.runs.length ? ' · ✓ ran ' + p.runs.length + 'x' : ''}</div></div>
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
    const ids = ls.req.concat(ls.also);
    const max = Math.max(1, ...ids.map(i => counts[i] || 0));
    return `
      <section class="card">
        <h2>${esc(lv.label)}: what your practices have covered</h2>
        <p class="muted small" style="margin:4px 0 10px">Counts the practices you marked as run. It tracks your practices, not players, and stays on this phone.</p>
        ${runs.length ? ids.map(id => { const n = counts[id] || 0; return `<div class="cover ${n ? '' : 'none'}"><span class="name">${esc(skill(id).label)}</span><span class="bar"><i style="width:${Math.round(n / max * 100)}%"></i></span><span class="n">${n ? n + ' practice' + (n === 1 ? '' : 's') : 'not yet'}</span></div>`; }).join('') : '<p class="empty">Open a practice and tap "Mark as run" after you run it. This fills in as you go.</p>'}
      </section>
      ${runs.length ? `<section class="card"><h2>Practices run</h2>${runs.map(({ p, r }) => `<div class="cover"><span class="name">${esc(r)}</span><span style="flex:1">${esc(p.title)}</span><button class="btn small ghost" data-open="${p.id}">Open</button></div>`).join('')}</section>` : ''}`;
  }

  function renderEditor() {
    const p = view.editing; const lv = D.levels.find(l => l.id === p.level);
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
    $('#print').innerHTML = `<div class="printPlan"><h2>${esc(p.title)}</h2><p>${esc(levelLabel(p.level))} · ${planTotal(p)} min${p.date ? ' · ' + esc(p.date) : ''}${p.start ? ' · starts ' + clock(p.start, 0) : ''}</p>
      <p><b>Bring:</b> ${[...eq].map(esc).join(', ')}</p>
      <table><thead><tr><th>When</th><th>What</th><th>How at ${esc(levelLabel(p.level))}</th></tr></thead><tbody>${rows}</tbody></table>
      <p><small>LYBS Coaching · Talk less, rep more. No more than 3 or 4 kids in a line.</small></p></div>`;
    doPrint('practice');
  }
  async function sharePlan(p) {
    const link = shareLink(p); const text = planText(p);
    if (navigator.share) {
      try { await navigator.share({ title: p.title, text: text + '\nOpen it in LYBS Coaching: ' + link }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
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
    const list = D.drills.filter(d => d.levels.includes(p.level) && !isHomeOnly(d));
    openSheet(`<h2>Add a drill</h2><input class="input" id="pq" type="search" placeholder="Search" style="margin:10px 0">
      <div id="plist">${list.map(d => `<button class="drill" data-pick="${d.id}"><h4>${esc(d.title)}</h4><div class="meta">${d.minutes} min · ${d.skills.map(s => esc(skill(s).label)).join(', ') || 'Every practice'}</div></button>`).join('')}</div>`);
    $('#pq').addEventListener('input', e => { const q = e.target.value.toLowerCase(); document.querySelectorAll('#plist [data-pick]').forEach(b => { b.style.display = b.textContent.toLowerCase().includes(q) ? '' : 'none'; }); });
  }
  function addToPractice(drillId) {
    const d = drill(drillId); const lv = level();
    const mine = (S.plans || []).filter(p => p.level === lv.id);
    openSheet(`<h2>Add "${esc(d.title)}" to</h2>
      <button class="drill" data-addnew="${d.id}"><h4>+ A new ${esc(lv.label)} practice</h4></button>
      ${mine.map(p => `<button class="drill" data-addinto="${p.id}" data-did="${d.id}"><h4>${esc(p.title)}</h4><div class="meta">${p.date ? esc(p.date) + ' · ' : ''}${planTotal(p)} min</div></button>`).join('')}`);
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
    const lv = level(); const qs = D.quiz[lv.id] || [];
    if (view.quiz && view.quiz.level === lv.id) return renderQuiz();
    return `
      <section class="card hero"><div class="kicker">${esc(lv.label)}</div><h2>For kids and families</h2>
        <p class="muted" style="margin:6px 0 0">A quiz kids can take on a phone, and a few printed pages for each player: the rules at this level, what we're working on, and what to practice at home. Good for clinics and the first practice.</p>
        <div class="row" style="margin-top:14px"><button class="btn quiet" data-quiz>Take the ${esc(lv.label)} quiz (${qs.length})</button><button class="btn quiet" data-printbook>Print the booklet</button></div></section>
      ${bookletPages(lv).map(pg => `<div class="page">${pg}</div>`).join('')}`;
  }
  function bookletPages(lv) {
    const ls = levelSkills(lv); const b = D.booklet[lv.id]; const qs = D.quiz[lv.id] || [];
    const next = lv.nextLevel ? levelLabel(lv.nextLevel) : '';
    const home = b.offSeason.map(drill).filter(Boolean);
    const letters = 'ABCDE';
    return [
      `<div class="coverTitle"><img src="assets/images/lybs-primary.png" alt="LYBS"><h1>${esc(lv.label)}</h1><p style="font-size:1.1rem">Player and family guide</p></div>
       <p>${esc(b.welcome)}</p>
       <div class="msg">${esc(D.message)}</div>
       <h3>Every player at practice</h3>
       <ul class="plain"><li>Bring a glove, water, and a hat. Helmets are worn to bat and run the bases.</li><li>Tell your coach when you can't make it. Families can mark Going or Not going in Team Schedule.</li><li>Try every drill, and cheer for your teammates.</li></ul>`,
      `<h2>What's new at ${esc(lv.label)}</h2>
       <ul class="plain">${lv.unlocks.map(u => `<li>${esc(u)}</li>`).join('')}</ul>
       <h2 style="margin-top:20px">What we're working on</h2>
       <p class="small" style="color:#5B6482">${ls.tier ? 'These are the skills the league looks for before ' + esc(next) + ' (' + esc(ls.tier.label) + ').' : 'Majors works on the full league standard.'}</p>
       ${ls.req.map(id => `<div class="tick"><span class="box"></span><span><b>${esc(skill(id).label)}.</b> ${esc(skill(id).look)}</span></div>`).join('')}`,
      `<h2>Practice at home</h2>
       <p><b>Off-season:</b> a few times a week, 10 to 15 minutes. Pick any two.</p>
       ${home.map(d => `<h3>${esc(d.title)}</h3><p style="margin:2px 0">${esc(d.setup)} ${esc(d.run.slice(0, 2).join(' '))}</p><p class="small" style="margin:2px 0;color:#5B6482">${esc(d.byLevel[lv.id] || d.points[0])}</p>`).join('')}
       <h3>During the season</h3><p style="margin:2px 0">${esc(b.inSeason)} On top of practice, that is what keeps players getting better week to week.</p>`,
      `<h2>Quiz: how well do you know ${esc(lv.label)}?</h2>
       ${qs.map((q, i) => `<div class="qz"><b>${i + 1}. ${esc(q.q)}</b><ol>${q.c.map(c => `<li>${esc(c)}</li>`).join('')}</ol></div>`).join('')}
       <div class="answers">Answers: ${qs.map((q, i) => (i + 1) + '-' + letters[q.a]).join('  ')}</div>
       <div class="foot">LYBS · ${esc(lv.label)} player and family guide</div>`,
    ];
  }
  function renderQuiz() {
    const z = view.quiz; const qs = D.quiz[z.level]; const lv = level();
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
    if (ds.level) { S.level = ds.level; view.editing = view.tab === 'plans' ? view.editing : null; view.quiz = null; save(); render(); return; }
    if (ds.tab) { view.tab = ds.tab; if (ds.tab !== 'plans') view.editing = null; render(); window.scrollTo(0, 0); return; }
    if (ds.go) { view.tab = ds.go; render(); window.scrollTo(0, 0); return; }
    if (ds.skill) { showSkill(ds.skill); return; }
    if (ds.drill) { showDrill(ds.drill); return; }
    if ('dom' in ds) { view.drills.domain = ds.dom; render(); return; }
    if ('tagf' in ds) { view.drills.tag = ds.tagf; render(); return; }
    if ('allv' in ds) { view.drills.all = !view.drills.all; render(); return; }
    if (ds.seg) { closeSheet(); view.plans = ds.seg; view.editing = null; view.tab = 'plans'; render(); return; }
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
      if ('run' in ds) { editorRead(); p.runs = p.runs || []; p.runs.push(p.date || new Date().toISOString().slice(0, 10)); persist(p); toast('Marked as run. It counts in This season.'); render(); return; }
      if ('dup' in ds) { editorRead(); const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.title += ' (copy)'; c.runs = []; persist(c); view.editing = c; toast('Copy made'); render(); return; }
      if ('delplan' in ds) { ask('Delete "' + p.title + '"?', 'Delete it', () => { S.plans = (S.plans || []).filter(x => x.id !== p.id); save(); view.editing = null; view.plans = 'mine'; render(); }); return; }
    }
    if (ds.addto) { addToPractice(ds.addto); return; }
    if (ds.addnew) { const d = drill(ds.addnew); const pl = buildPlan({ level: level().id, title: level().label + ' practice', length: level().length, focus: d.skills.slice(0, 1) }); pl.blocks.splice(pl.blocks.length - 2, 0, { id: uid(), kind: 'drill', drillId: d.id, skill: d.skills[0] || '', minutes: d.minutes }); closeSheet(); view.tab = 'plans'; view.editing = pl; render(); window.scrollTo(0, 0); return; }
    if (ds.addinto) { const pl = (S.plans || []).find(x => x.id === ds.addinto); const d = drill(ds.did); if (pl && d) { pl.blocks.splice(Math.max(pl.blocks.length - 2, 0), 0, { id: uid(), kind: 'drill', drillId: d.id, skill: d.skills[0] || '', minutes: d.minutes }); save(); closeSheet(); toast('Added to ' + pl.title); } return; }
    if (ds.copy) { const el = document.getElementById(ds.copy); el.select(); try { navigator.clipboard.writeText(el.value).then(() => toast('Copied'), () => { document.execCommand('copy'); toast('Copied'); }); } catch (err) { document.execCommand('copy'); toast('Copied'); } return; }
    if ('quiz' in ds) { view.quiz = { level: level().id, i: 0, right: 0, picked: null }; view.tab = 'families'; render(); window.scrollTo(0, 0); return; }
    if ('quitquiz' in ds) { view.quiz = null; render(); return; }
    if (ds.ans != null && view.quiz) { const z = view.quiz; z.picked = +ds.ans; if (z.picked === D.quiz[z.level][z.i].a) z.right++; render(); return; }
    if ('next' in ds && view.quiz) { view.quiz.i++; view.quiz.picked = null; render(); return; }
    if ('printbook' in ds) { $('#print').innerHTML = bookletPages(level()).map(pg => `<div class="page">${pg}</div>`).join(''); doPrint('booklet'); return; }
  }
  function onInput(e) {
    if (e.target.id === 'dq') { view.drills.q = e.target.value; const pos = e.target.selectionStart; render(); const el = $('#dq'); el.focus(); el.setSelectionRange(pos, pos); }
  }
  function onChange(e) {
    if (e.target.id === 'slen') { view.seasonLen = +e.target.value; render(); }
  }

  function readHash() {
    const m = location.hash.match(/plan=([A-Za-z0-9_-]+)/);
    if (!m) return;
    const p = decodePlan(m[1]);
    if (p) { p.shared = true; S.level = p.level; view.tab = 'plans'; view.editing = p; }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  async function start() {
    try {
      D = window.DRILL_LAYER || await (await fetch('data/drill-layer.json', { cache: 'no-cache' })).json();
    } catch (e) {
      document.getElementById('app').innerHTML = '<p class="empty">Could not load the drills. Check your signal and reload.</p>'; return;
    }
    if (!S.level) S.level = 'rookies';
    readHash();
    render();
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  }
  window.LYBSCoaching = { buildPlan: o => buildPlan(o), encodePlan: p => encodePlan(p), decodePlan: s => decodePlan(s), data: () => D };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
