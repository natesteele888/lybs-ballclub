/* The demo's computer view: one team's month, then its week, as a big colored
   calendar, and the same calendar for the board, field by field. It draws from
   the app's own data and rules (js/field-schedule.js); a press on a time opens
   the app's own event, booking and swap sheets. Used by demo.js on wide
   screens only; phones keep the app's own layout. */
window.DemoDesk = function (o) {
  const FS = window.FieldSchedule, T = FS._test, A = FS.api, DAY = o.day, esc = o.esc;
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const parse = d => { const p = d.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
  const md = d => { const x = parse(d); return `${LONG[x.getMonth()].slice(0, 3)} ${x.getDate()}`; };
  const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(2)), hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0');
  const tm = t => T.fmtTime(t), span = (a, b) => (b && b !== a ? `${tm(a).replace(/ [AP]M$/, x => (tm(b).endsWith(x) ? '' : x))}–${tm(b)}`.replace(/:00/g, '') : tm(a));
  const ball = c => `<svg class="cI" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.4" fill="${c}" stroke="#7A8299" stroke-width=".9"/><path d="M5.2 4.8c3.2 3.8 3.2 10.6 0 14.4M18.8 4.8c-3.2 3.8-3.2 10.6 0 14.4" fill="none" stroke="#C62F25" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="2.1 1.7"/></svg>`, BALL = ball('#fff'), SOFT = ball('#FFE45C');
  const DIAMOND = '<svg class="cI" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 20.5 12 12 20.5 3.5 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><g fill="currentColor"><circle cx="12" cy="3.8" r="2.1"/><circle cx="20.2" cy="12" r="2.1"/><circle cx="12" cy="20.2" r="2.1"/><circle cx="3.8" cy="12" r="2.1"/></g></svg>';
  const PLUS = '<svg class="cI" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M12 7v10M7 12h10" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
  let v = { mode: 'month', ym: DAY.slice(0, 7), mon: T.mondayOf(DAY), field: 'all' }, F = {}, S = {}, ids = [], seen = null, last = '';

  const icon = e => (!e.game ? DIAMOND : /softball/i.test(F[e.f].sport || '') ? SOFT : BALL);
  const me = () => o.team(), nm = (f, t) => T.teamName(S[f], t);
  function reset() { v = { mode: me() ? 'month' : 'week', ym: DAY.slice(0, 7), mon: T.mondayOf(DAY), field: me() ? o.field() : 'all' }; seen = null; }
  async function load() {
    F = await A.loadFields(); ids = Object.keys(F).filter(i => F[i].live).sort((a, b) => (F[a].order || 99) - (F[b].order || 99));
    const need = me() ? [o.field()] : ids, got = await Promise.all(need.map(i => A.loadField(i)));
    S = {}; need.forEach((i, n) => { S[i] = got[n]; });
  }
  const same = x => x;
  // "Majors Blue vs Majors White" on the Majors' own field reads "Blue vs White".
  const brief = f => { const t = Object.keys(S[f].teams || {}).map(i => nm(f, i)), w = (t[0] || '').split(' ')[0]; return v.field !== 'all' && t.length > 1 && t.every(x => x.startsWith(w + ' ')) ? x => x.replace(w + ' ', '') : same; };
  // Everything on one field on one day: what's booked and what's open.
  function dayOf(f, d) {
    const cut = brief(f), st = S[f], s = st.settings, m = me(), closed = d >= s.seasonStart && d <= s.seasonEnd ? T.closedWhy(s, d) : '', blocks = d >= s.seasonStart && d <= s.seasonEnd ? T.blocksFor(s, d) : [];
    const list = T.flatSlots({ [d]: st.slots[d] || {} }).map(e => {
      const b = blocks.find(x => x.start === e.time), game = e.kind === 'game', mine = !m || T.involves(e, m), away = m && e.oppTeam === m;
      const end = game ? (b && b.end) || e.time : hhmm(mins(e.time) + Number(e.mins || 90)), opp = game ? T.oppName(st, e) || 'TBD' : '';
      return { f, d, key: e.key, t: e.time, end, game, mine, off: T.offWord(e.st), past: d < DAY, locked: e.locked,
        title: !mine ? (game ? 'Game' : 'Booked') : game ? (m ? (away ? `at ${cut(nm(f, e.team))}` : `vs ${cut(opp)}`) : `${cut(nm(f, e.team))} vs ${cut(opp)}`) : m ? 'Practice' : cut === same ? nm(f, e.team) : `${cut(nm(f, e.team))} practice`, full: game && m ? (away ? `at ${nm(f, e.team)}` : `vs ${opp}`) : '', sub: !mine ? 'Another team' : game ? (m ? (away ? 'Away game' : 'Home game') : 'Game') : m || cut !== same ? '' : 'Practice' };
    });
    const left = closed ? [] : T.leftBlocks(st, d), free = b => !T.slotAt(st.slots, `${d}/${b.start}`);
    // Time that's gone: a practice time a game runs over, and hours another club has the field.
    const taken = closed ? [] : blocks.filter(b => (b.kinds || []).includes('practice') && free(b) && !left.some(x => x.start === b.start)).map(b => ({ f, d, key: `${d}/${b.start}`, t: b.start, end: b.end, taken: true, past: d < DAY }));
    const holds = T.holdsFor(s, d).map(h => ({ f, d, t: h.start, end: h.end, hold: true, title: h.why || 'Another club', past: d < DAY }));
    const g = me() || closed || d < DAY ? null : blocks.find(b => (b.kinds || []).includes('game') && free(b)); // the board can add a game here
    const open = closed || d < DAY ? [] : left.filter(b => (b.kinds || []).includes('practice') && !T.slotAt(st.slots, `${d}/${b.start}`)).map(b => {
      const c = m ? T.canBook(st, m, `${d}/${b.start}`, 'practice', DAY) : { ok: true };
      return { f, d, key: `${d}/${b.start}`, t: b.start, end: b.end, open: true, ok: c.ok, why: c.ok ? '' : /already has \d+ practice/.test(c.why) ? 'Your practices are booked this week' : 'You play or practice that day' };
    });
    return { closed, blocks, taken, holds, game: g && { key: `${d}/${g.start}`, ok: left.includes(g) || left.some(x => x.start === g.start) }, list: list.sort((a, b) => a.t.localeCompare(b.t)), open };
  }
  const at = e => `${e.f}|${e.key}`, isNew = e => (seen && !seen.has(at(e)) ? 'cNew' : '');
  const say = e => `${DOW[parse(e.d).getDay()]} ${md(e.d)}, ${e.title}, ${span(e.t, e.end)}${e.off ? `, ${e.off}` : ''}`;

  /* ---------- Month ---------- */
  function monthHtml() {
    const first = `${v.ym}-01`, from = T.mondayOf(first), x = parse(first), n = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(), weeks = Math.ceil(((x.getDay() + 6) % 7 + n) / 7);
    let cells = '';
    for (let i = 0; i < weeks * 7; i++) {
      const d = T.addDays(from, i), out = d.slice(0, 7) !== v.ym, fs = v.field === 'all' ? ids : [v.field], days = fs.map(f => dayOf(f, d));
      let inner = '';
      if (v.field === 'all') {
        const all = days.flatMap(y => y.list), g = all.filter(e => e.game && !e.off).length, p = all.filter(e => !e.game).length, op = days.reduce((k, y) => k + y.open.length, 0), off = all.filter(e => e.off).length;
        const c = (k, cls, ic, w) => (k ? `<span class="cCount ${cls}">${ic}<b>${k}</b> ${w}${k === 1 ? '' : 's'}</span>` : '');
        inner = `${c(g, 'cGame', BALL, 'game')}${c(p, 'cPrac', DIAMOND, 'practice')}${off ? `<span class="cCount cOff"><b>${off}</b> postponed</span>` : ''}`;
        cells += `<button type="button" class="cDay ${out ? 'cOut' : ''} ${d === DAY ? 'cToday' : ''} ${d < DAY ? 'cPast' : ''}" data-cgo="${d}" aria-label="${md(d)}: ${g} games, ${p} practices, ${op} open"><span class="cNum">${parse(d).getDate()}</span>${op ? `<span class="cLeft">${op} open</span>` : ''}${inner}</button>`;
        continue;
      }
      const y = days[0], list = y.list.filter(e => e.mine), tight = list.length > 2;
      inner = list.map(e => `<button type="button" class="cEv ${e.game ? 'cGame' : 'cPrac'} ${e.off ? 'cOff' : ''} ${tight ? 'cTight' : ''} ${isNew(e)}" data-cev="${esc(at(e))}" aria-label="${esc(say(e))}">${icon(e)}<span><b>${esc(e.title)}</b><small>${e.off ? esc(e.off) : tm(e.t)}</small></span></button>`).join('');
      inner += y.holds.map(h => `<span class="cHold"><b>${esc(h.title)}</b> ${span(h.t, h.end)}</span>`).join('');
      if (y.closed && y.blocks.length === 0 && !list.length) inner += `<span class="cShut">${esc(y.closed)}</span>`;
      const left = y.open.length ? `<button type="button" class="cLeft" data-cgo="${d}" aria-label="${y.open.length} open on ${md(d)}, see the week">${y.open.length} open</button>` : '';
      cells += `<div class="cDay ${out ? 'cOut' : ''} ${d === DAY ? 'cToday' : ''} ${d < DAY ? 'cPast' : ''}"><button type="button" class="cNum" data-cgo="${d}" aria-label="See the week of ${md(d)}">${parse(d).getDate()}</button>${left}${inner}</div>`;
    }
    return `<div class="cMonth" style="--weeks:${weeks}">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<div class="cDow">${w}</div>`).join('')}${cells}</div>`;
  }

  // The practice times a game takes with it. A press says why, with a picture.
  const takenHtml = y => y.taken.map(e => `<button type="button" class="cTaken" ${e.past ? 'disabled' : ''} data-ctaken="${esc(at(e))}" aria-label="${esc(`${DOW[parse(e.d).getDay()]} ${md(e.d)}, ${span(e.t, e.end)}: taken by the game`)}"><b>${span(e.t, e.end).replace(' PM', '')}</b> Taken</button>`).join('');
  /* Why a time can't be booked: the app's own overlap check (runsInto), drawn as two bars. */
  function clash(f, key, game) {
    const st = S[f], [d, t] = key.split('/'), b = T.blocksFor(st.settings, d, true).find(x => x.start === t), hit = T.runsInto(st, key, b.end); if (!hit) return false;
    const y = dayOf(f, d), on = y.list.filter(e => !e.off && e.t < b.end && t < e.end), first = on.find(e => e.key === hit.key) || on[0], lo = Math.floor(Math.min(mins(t), ...on.map(e => mins(e.t))) / 60) * 60, hi = Math.ceil(Math.max(mins(b.end), ...on.map(e => mins(e.end))) / 60) * 60;
    const pos = (a, z) => `left:${((mins(a) - lo) / (hi - lo) * 100).toFixed(2)}%;width:${((mins(z) - mins(a)) / (hi - lo) * 100).toFixed(2)}%`, ticks = []; for (let m = lo; m <= hi; m += 60) ticks.push(`<i style="left:${(m - lo) / (hi - lo) * 100}%">${tm(hhmm(m)).replace(':00', '')}</i>`);
    const who = nm(f, hit.team), back = document.createElement('div'); back.className = 'cBack';
    back.innerHTML = `<div class="cWhy" role="alertdialog" aria-modal="true" aria-labelledby="cWhyT" aria-describedby="cWhyP"><h2 id="cWhyT">That time is taken</h2><p class="cWhyDay">${DOW[parse(d).getDay()]}, ${md(d)} at ${esc(F[f].name)}</p>
      <div class="cBars"><div class="cTicks">${ticks.join('')}</div><div class="cRowB"><span>On the field</span><div>${on.map(e => `<em class="${e.game ? 'cGame' : 'cPrac'}" style="${pos(e.t, e.end)}">${esc(e.mine ? e.full || e.title : e.game ? 'Game' : nm(f, T.slotAt(st.slots, e.key).team))}</em>`).join('')}</div></div>
      <div class="cRowB"><span>You asked for</span><div><em class="cBad" style="${pos(t, b.end)}">${game ? 'Game' : 'Practice'}, ${span(t, b.end)}</em></div></div></div>
      <p id="cWhyP"><b>${esc(who)} has the field ${span(first.t, first.end)} that day.</b> ${game ? 'A game needs both practice times, so it can’t go in over a practice.' : 'A game takes both practice times, so nobody can book over it.'}</p><button type="button" class="cBtn">OK</button></div>`;
    const was = document.activeElement, bye = () => { back.remove(); document.removeEventListener('keydown', esc1); if (was && was.focus) was.focus(); }, esc1 = e => { if (e.key === 'Escape') bye(); if (e.key === 'Tab') { e.preventDefault(); back.querySelector('.cBtn').focus(); } };
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('.cBtn')) bye(); }); document.addEventListener('keydown', esc1);
    document.body.appendChild(back); back.querySelector('.cBtn').focus(); return true;
  }

  /* ---------- Week: a column a day, a big card a time ---------- */
  function weekHtml() {
    const f = v.field, days = T.weekDates(v.mon);
    return `<div class="cWeek">${days.map(d => {
      const y = dayOf(f, d), x = parse(d);
      const cards = y.holds.concat(y.list, y.open).sort((a, b) => a.t.localeCompare(b.t)).map(e => {
        if (e.hold) return `<div class="cBlk cHeld ${e.past ? 'cGone' : ''}" aria-label="${esc(`${DOW[x.getDay()]} ${md(d)}, ${e.title} has the field ${span(e.t, e.end)}`)}"><small>${span(e.t, e.end)}</small><b>${esc(e.title)}</b><small>Travel club has the field</small></div>`;
        if (e.open) return e.ok ? `<button type="button" class="cBlk cFree" data-cbook="${esc(at(e))}" aria-label="Open, ${esc(`${DOW[x.getDay()]} ${md(d)}, ${span(e.t, e.end)}`)}, book it"><small>${span(e.t, e.end)}</small><b>Open</b><span class="cBook">Book it</span></button>`
          : `<div class="cBlk cFree cNo"><small>${span(e.t, e.end)}</small><b>Open</b><small>${esc(e.why)}</small></div>`;
        const ask = !e.mine && !e.game && !e.past && !e.locked, tag = e.mine || ask ? 'button' : 'div';
        return `<${tag} ${tag === 'button' ? `type="button" ${e.mine ? `data-cev="${esc(at(e))}"` : `data-cask="${esc(at(e))}"`}` : ''} class="cBlk ${!e.mine ? 'cOther' : e.game ? 'cGame' : 'cPrac'} ${e.off ? 'cOff' : ''} ${e.past ? 'cGone' : ''} ${isNew(e)}" aria-label="${esc(say(e))}"><small>${span(e.t, e.end)}</small><b>${esc(e.title)}</b>${e.mine ? icon(e) : ''}${e.off ? `<em>${esc(e.off)}</em>` : e.sub ? `<small>${esc(e.sub)}</small>` : ''}${ask ? '<u>Ask to swap</u>' : ''}</${tag}>`;
      }).join('');
      return `<section class="cCol ${d === DAY ? 'cToday' : ''} ${d < DAY ? 'cPast' : ''}" aria-label="${DOW[x.getDay()]} ${md(d)}"><header><small>${d === DAY ? 'Today' : DOW[x.getDay()]}</small><b>${x.getDate()}</b></header><div class="cStack">${y.closed ? `<span class="cShut">${esc(y.closed)}</span>` : ''}${cards || (y.closed ? '' : '<p class="cQuiet">No field time</p>')}${takenHtml(y)}${y.game ? `<button type="button" class="cAdd" data-cgame="${esc(`${f}|${y.game.key}`)}">+ Add a game</button>` : ''}</div></section>`;
    }).join('')}</div>`;
  }

  /* ---------- The side: what's next, this week, what needs an answer ---------- */
  function rail() {
    const f = v.field, m = me(), st = S[f], wk = v.mode === 'week' ? v.mon : T.mondayOf(DAY), here = wk === T.mondayOf(DAY), days = T.weekDates(wk);
    const up = T.flatSlots(st.slots).filter(e => e.date >= DAY && !e.st && (!m || T.involves(e, m))).sort((a, b) => a.key.localeCompare(b.key)), e0 = up[0] && dayOf(f, up[0].date).list.find(e => e.key === up[0].key);
    const when = d => (d === DAY ? 'Today' : d === T.addDays(DAY, 1) ? 'Tomorrow' : `${DOW[parse(d).getDay()]}, ${md(d)}`), info = days.map(d => dayOf(f, d));
    const next = e0 ? `<section class="cNext"><h2>Next up</h2><p class="cWhen">${when(e0.d)}, ${tm(e0.t)}</p><p class="cBig">${esc(e0.full || e0.title)}</p><p class="cAt">${esc(F[f].name)}</p><button type="button" class="cBtn cGhost" data-cev="${esc(at(e0))}">See details</button></section>` : '';
    const open = info.reduce((n, y) => n + y.open.length, 0);
    let week;
    if (m) {
      const n = T.weekUse(st, m, wk), cap = Number(st.settings.practicesPerWeek) || 2, pct = Math.min(1, n / cap), c = 2 * Math.PI * 34;
      week = `<section class="cCard"><h2>${here ? 'This week' : `Week of ${md(wk)}`}</h2><div class="cRing"><svg viewBox="0 0 84 84" role="img" aria-label="${n} of ${cap} practices booked"><circle cx="42" cy="42" r="34"/><circle class="cArc" cx="42" cy="42" r="34" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/><text x="42" y="50" text-anchor="middle">${n}/${cap}</text></svg><p><b>${n >= cap ? 'Practices are set' : `${cap - n} practice${cap - n === 1 ? '' : 's'} left to book`}</b>${open} open time${open === 1 ? '' : 's'} on the field</p></div>${n < cap && open ? '<button type="button" class="cBtn" data-cpick>Pick an open time</button>' : ''}</section>`;
    } else {
      const all = info.flatMap(y => y.list), g = all.filter(e => e.game).length, p = all.length - g;
      week = `<section class="cCard"><h2>${here ? 'This week' : `Week of ${md(wk)}`}</h2><div class="cTiles"><span class="cGame">${BALL}<b>${g}</b>games</span><span class="cPrac">${DIAMOND}<b>${p}</b>practices</span><span class="cFree">${PLUS}<b>${open}</b>open</span></div>${open ? '<button type="button" class="cBtn" data-cpick>Book an open time for a team</button>' : ''}</section>`;
    }
    const ask = m && Object.values(st.requests || {}).find(r => r.to === m && r.st === 'pending' && T.reqOpen(r));
    const swap = ask ? `<section class="cCard cAsk"><h2>Needs your answer</h2><p><b>${esc(nm(f, ask.from))}</b> asks to swap times.</p><div class="cSwap"><span>You give<b>${esc(DOW[parse(ask.want.split('/')[0]).getDay()])} ${md(ask.want.split('/')[0])}</b>${tm(ask.want.split('/')[1])}</span><i aria-hidden="true">⇄</i><span>You get<b>${esc(DOW[parse(ask.give.split('/')[0]).getDay()])} ${md(ask.give.split('/')[0])}</b>${tm(ask.give.split('/')[1])}</span></div><button type="button" class="cBtn" data-dmtab="chat">Answer it</button></section>` : '';
    const key = `<div class="cKey"><span class="cK1">${BALL}Game</span><span class="cK2">${DIAMOND}Practice</span><span class="cK3">Open</span>${m && v.mode === 'week' ? '<span class="cK4">Another team</span>' : ''}</div>`;
    return `<aside class="cRail">${next}${week}${swap}${key}</aside>`;
  }

  async function draw(box) {
    await load();
    const m = me(), all = v.field === 'all', x = parse(v.mode === 'month' ? `${v.ym}-01` : v.mon), end = parse(T.addDays(v.mon, 6));
    const title = v.mode === 'month' ? `${LONG[x.getMonth()]} ${x.getFullYear()}` : `${md(v.mon)} – ${end.getMonth() === x.getMonth() ? end.getDate() : md(T.addDays(v.mon, 6))}`;
    const hint = m ? (v.mode === 'month' ? 'Press a game or practice for all its details. Press a day to see that week.' : 'Press a green time to book it. A game takes both practice times.') : all ? (v.mode === 'month' ? 'Press a day to see every field that week.' : 'Press any time to open it. Green is open to book.') : (v.mode === 'month' ? 'Press a game or practice for all its details. Press a day to see that week.' : 'Press a green time to book it for a team.');
    const seg = (k, l) => `<button type="button" class="${v.mode === k ? 'cOn' : ''}" data-cmode="${k}" aria-pressed="${v.mode === k}">${l}</button>`;
    box.innerHTML = `<div class="cTop"><div class="cTitle"><h1>${title}</h1><p>${hint}</p></div>
        <div class="cNav"><button type="button" data-cstep="-1" aria-label="${v.mode === 'month' ? 'Previous month' : 'Previous week'}">‹</button><button type="button" data-cstep="0">Today</button><button type="button" data-cstep="1" aria-label="${v.mode === 'month' ? 'Next month' : 'Next week'}">›</button></div>
        <div class="cSeg" role="group" aria-label="Show">${seg('month', 'Month')}${seg('week', 'Week')}</div></div>
      ${m ? '' : `<div class="cFields" role="group" aria-label="Field">${['all'].concat(ids).map(i => `<button type="button" class="${v.field === i ? 'cOn' : ''} ${i === 'all' ? '' : `cSp-${(F[i].sport || '').toLowerCase().replace(/[^a-z]/g, '')}`}" data-cfield="${esc(i)}" aria-pressed="${v.field === i}">${i === 'all' ? 'Every field' : esc(F[i].name.replace(' Park ', ' ').replace(' Park', '').replace('TC Passios Field', 'T-ball'))}</button>`).join('')}</div>`}
      ${all && v.mode === 'week' ? `<div class="cAll">${allWeek()}</div>` : `<div class="cMain ${all ? 'cNoRail' : ''}">${v.mode === 'month' ? monthHtml() : weekHtml()}${all ? '' : rail()}</div>`}`;
    const now = new Set(); Object.keys(S).forEach(f => T.flatSlots(S[f].slots).forEach(e => now.add(`${f}|${e.key}`)));
    const fresh = box.querySelector('.cNew'); if (fresh) fresh.scrollIntoView({ block: 'nearest' });
    setTimeout(() => { seen = now; }, 0);
  }
  /* ---------- Every field, one week (board) ---------- */
  function allWeek() {
    const days = T.weekDates(v.mon);
    const rows = ids.map(f => {
      const sport = (F[f].sport || '').toLowerCase().replace(/[^a-z]/g, '');
      return `<tr class="cSp-${sport}"><th scope="row"><button type="button" data-cfield="${esc(f)}">${esc(F[f].name)}</button><span>${esc((F[f].divisions || []).join(', '))}</span>${sport === 'tball' ? '<span class="cSample">Sample only. The T-ball coordinator sets the real one.</span>' : ''}</th>${days.map(d => {
        const y = dayOf(f, d), all = y.holds.concat(y.list, y.open).sort((a, b) => a.t.localeCompare(b.t));
        return `<td class="${d === DAY ? 'cToday' : ''}">${y.closed ? `<span class="cShut">${esc(y.closed)}</span>` : ''}${all.map(e => (e.hold ? `<span class="cHold"><b>${esc(e.title)}</b> ${span(e.t, e.end)}</span>` : e.open ? `<button type="button" class="cEv cFree" data-cbook="${esc(at(e))}" aria-label="Open ${esc(`${DOW[parse(d).getDay()]} ${md(d)}, ${tm(e.t)}`)}, book it">${PLUS}<span><b>Open</b><small>${tm(e.t)}</small></span></button>`
          : `<button type="button" class="cEv ${e.game ? 'cGame' : 'cPrac'} ${e.off ? 'cOff' : ''} ${e.past ? 'cGone' : ''} ${isNew(e)}" data-cev="${esc(at(e))}" aria-label="${esc(say(e))}">${icon(e)}<span><b>${esc(e.title)}</b><small>${e.off ? esc(e.off) : tm(e.t)}</small></span></button>`)).join('')}${y.taken.length ? `<div class="cTook">${takenHtml(y)}</div>` : ''}</td>`;
      }).join('')}</tr>`;
    }).join('');
    return `<table><thead><tr><th></th>${days.map(d => `<th class="${d === DAY ? 'cToday' : ''}"><small>${DOW[parse(d).getDay()]}</small><b>${parse(d).getDate()}</b></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  }

  // One press anywhere in the calendar. Returns true when it was ours.
  async function press(e, redraw) {
    const q = s => e.target.closest(s); let b;
    const app = window.SimpleSchedule, split = x => { const i = x.indexOf('|'); return [x.slice(0, i), x.slice(i + 1)]; };
    if ((b = q('[data-cev]'))) { last = split(b.dataset.cev)[1].split('/')[0]; await app._event(...split(b.dataset.cev)); return true; }
    if ((b = q('[data-cbook]'))) { await app._book(...split(b.dataset.cbook)); return true; }
    if ((b = q('[data-ctaken]'))) { clash(...split(b.dataset.ctaken)); return true; }
    if ((b = q('[data-cgame]'))) { const g = split(b.dataset.cgame); if (!clash(...g, true)) await app._book(...g); return true; }
    if ((b = q('[data-cask]'))) { await app._ask(...split(b.dataset.cask)); return true; }
    if ((b = q('[data-cgo]'))) { v.mon = T.mondayOf(b.dataset.cgo); v.mode = 'week'; await redraw(); return true; }
    if ((b = q('[data-cpick]'))) { if (v.mode !== 'week') { v.mode = 'week'; v.mon = T.mondayOf(DAY); await redraw(); } document.querySelectorAll('#dmCal [data-cbook]').forEach(x => { x.classList.add('dmGlow'); setTimeout(() => x.classList.remove('dmGlow'), 4500); }); return true; }
    if ((b = q('[data-cfield]'))) { v.field = b.dataset.cfield; await redraw(); return true; }
    if ((b = q('[data-cmode]'))) {
      const to = b.dataset.cmode;
      if (to === 'week' && v.mode === 'month') v.mon = T.mondayOf(v.ym === DAY.slice(0, 7) ? DAY : `${v.ym}-07`);
      if (to === 'month' && v.mode === 'week') v.ym = (T.weekDates(v.mon).includes(DAY) ? DAY : T.addDays(v.mon, 3)).slice(0, 7);
      v.mode = to; await redraw(); return true;
    }
    if ((b = q('[data-cstep]'))) {
      const n = Number(b.dataset.cstep);
      if (!n) { v.ym = DAY.slice(0, 7); v.mon = T.mondayOf(DAY); } else if (v.mode === 'week') v.mon = T.addDays(v.mon, 7 * n);
      else { const x = parse(`${v.ym}-01`); x.setMonth(x.getMonth() + n); v.ym = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; }
      await redraw(); return true;
    }
    return false;
  }
  return { draw, press, reset, toWeek(d) { v.mode = 'week'; v.mon = T.mondayOf(d || last || DAY); if (v.field === 'all') v.field = (window.SimpleSchedule._view() || {}).fieldId || 'all'; } };
};
