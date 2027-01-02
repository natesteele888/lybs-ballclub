/* ============================================================
   The computer's calendar in LYBS Team (schedule.html): a team opens on a
   big colored month, then its week, and the board sees every field for the
   week on one screen (asked for Dec 30: "Especially if you're a single team
   ... very very easy, like very visual first thing where you have like the
   month view and then the week view").

   It only draws. The bookings, the rules about who can book what, the event,
   booking and swap pop-ups and every save are the page's own
   (js/simple-schedule.js, js/field-schedule.js), so a change made here is
   the same change on a phone. Phones never load this layout: the page asks
   for it only on a wide window.

   const D = DeskCalendar(x); D.html(m) is the whole screen for team m, or
   for the board when m is ''. x gives it the page's data:
     view()        the page's own view: monday, month, fieldId, deskMode
                   ('month', 'week' or 'list') and deskAll (the board on
                   every field)
     state(id)     a field's bookings, or undefined while they load
     fields(), fieldIds(m), teamEvents(m), can(), T, esc, ES, words...
   What a press does is wired in the page (wire()):
     data-tev      field|key: the event's pop-up
     data-dcbook   field|key: book it          data-dcask  field|key: ask for it
     data-dcgo     a date: that week           data-dcmode, data-dcstep,
     data-dcfield  a field, or all             data-dcpick  a Monday: that week's
                                               open times, lit up
   The styles are css/desk-calendar.css. Tested by tests/desk-calendar.test.js.
   ============================================================ */
window.DeskCalendar = function (x) {
  const T = x.T, esc = x.esc, ES = x.ES;
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const parse = d => { const p = d.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
  const dow = d => DOW[parse(d).getDay()], md = d => { const y = parse(d); return `${MONTHS[y.getMonth()].slice(0, 3)} ${y.getDate()}`; };
  const ym = d => d.slice(0, 7);
  const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(2)), hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0');
  const tm = t => T.fmtTime(t);
  // "5:30–7 PM", "10:30 AM–12 PM"
  const span = (a, b) => { if (!b || b === a) return tm(a); const y = tm(b); return `${tm(a).replace(/ [AP]M$/, z => (y.endsWith(z) ? '' : z))}–${y}`.replace(/:00/g, ''); };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

  const ball = c => `<svg class="dcI" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.4" fill="${c}" stroke="#7A8299" stroke-width=".9"/><path d="M5.2 4.8c3.2 3.8 3.2 10.6 0 14.4M18.8 4.8c-3.2 3.8-3.2 10.6 0 14.4" fill="none" stroke="#C62F25" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="2.1 1.7"/></svg>`;
  const BALL = ball('#fff'), SOFT = ball('#FFE45C');
  const DIAMOND = '<svg class="dcI" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 20.5 12 12 20.5 3.5 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><g fill="currentColor"><circle cx="12" cy="3.8" r="2.1"/><circle cx="20.2" cy="12" r="2.1"/><circle cx="12" cy="20.2" r="2.1"/><circle cx="3.8" cy="12" r="2.1"/></g></svg>';
  const PLUS = '<svg class="dcI" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path class="dcPlus" d="M12 7v10M7 12h10" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const sport = f => ((x.fields()[f] || {}).sport || '').toLowerCase().replace(/[^a-z]/g, '');
  const icon = e => (!e.game ? DIAMOND : /softball/.test(sport(e.f) || x.sport()) ? SOFT : BALL);

  const v = () => x.view();
  const isAll = m => !m && !!v().deskAll;
  const at = e => `${e.f}|${e.key}`;

  // "Majors Blue" and "Majors White" on their own field read "Blue" and
  // "White". Numbered teams keep their whole name.
  function brief(f) {
    const names = Object.keys(x.state(f).teams || {}).map(t => T.teamName(x.state(f), t)), w = (names[0] || '').split(' ')[0];
    const ok = names.length > 1 && names.every(n => n.startsWith(w + ' ') && /[a-z]{2}/i.test(n.slice(w.length + 1)) && !/^\S*\s*\d/.test(n.slice(w.length + 1)));
    return ok ? n => n.replace(w + ' ', '') : n => n;
  }

  /* ---------- One field, one day ----------
     What's booked, what can still be booked, who else has it and why it's
     closed. m: the team looking, '' for the board. */
  function dayOf(f, d, m) {
    const st = x.state(f), s = st.settings, today = x.today(), inSeason = d >= s.seasonStart && d <= s.seasonEnd;
    const closed = inSeason ? T.closedWhy(s, d) : '', blocks = T.leftBlocks(st, d), cut = isAll(m) ? n => n : brief(f), any = T.blocksFor(s, d, true);
    const list = T.flatSlots({ [d]: st.slots[d] || {} }).map(e => {
      const game = e.kind === 'game', mine = !m || T.involves(e, m), away = m && e.oppTeam === m, b = any.find(y => y.start === e.time), nm = t => cut(T.teamName(st, t));
      const end = game ? (b && b.end) || e.time : hhmm(mins(e.time) + Number(e.mins || (b ? mins(b.end) - mins(b.start) : 90))), opp = game ? (e.oppTeam ? nm(e.oppTeam) : T.oppName(st, e) || 'TBD') : '';
      return { f, d, key: e.key, t: e.time, end, game, mine, past: d < today, locked: !!e.locked, swap: !!e.swap && !game && d >= today, off: T.offWord(e.st) || (closed ? 'Field closed' : ''),
        title: !mine ? (game ? 'Game' : 'Booked') : game ? (m ? (away ? `at ${nm(e.team)}` : `vs ${opp}`) : `${nm(e.team)} vs ${opp}`) : m ? 'Practice' : nm(e.team),
        sub: !mine ? 'Another team' : game ? (m ? (away ? 'Away game' : 'Home game') : 'Game') : m ? '' : 'Practice' };
    });
    const free = closed || d < today ? [] : blocks.filter(b => !T.slotAt(st.slots, `${d}/${b.start}`)).map(b => {
      const key = `${d}/${b.start}`, kinds = b.kinds || [], prac = kinds.includes('practice'), can = k => (m ? T.canBook(st, m, key, k, today) : { ok: x.isBoard() });
      const p = prac ? can('practice') : { ok: false }, game = !p.ok && kinds.includes('game') && can('game').ok;
      return { f, d, key, t: b.start, end: b.end, free: true, open: prac, ok: p.ok, game, instead: !prac && T.takesToo(s, d, b).length > 0, why: prac && !p.ok && m ? x.shortWhy(p.why || '') : '' };
    });
    // Closed in words the coach can use: the board's own reason when it gave one.
    return { inSeason, closed, note: closed ? T.closedNoteFor(s, d) : '', every: closed && any.length > 0, blocks, list, free, holds: T.holdsFor(s, d), open: free.filter(b => b.open) };
  }
  // By time, with a game that could go in place of the practices after them.
  const inOrder = list => list.sort((a, b) => (a.instead ? 1 : 0) - (b.instead ? 1 : 0) || a.t.localeCompare(b.t));
  // A team's own times elsewhere that day: its other field, or away.
  const elsewhere = (m, f, d, evs) => evs.filter(e => e.date === d && e.fieldId !== f).map(own);
  function own(e) {
    const off = !e.off ? '' : /^(Postponed|Cancelled)$/.test(e.off) ? e.off : 'Field closed';
    return { f: e.fieldId, d: e.date, key: e.key, t: e.time, end: e.end || '', game: e.kind === 'game', mine: true, off, past: e.date < x.today(), title: e.kind === 'game' ? e.title.replace(/^@ /, 'at ') : 'Practice', sub: e.kind === 'game' ? (/^@/.test(e.title) ? 'Away game' : 'Home game') : '', place: x.placeOf(e) };
  }
  const say = e => `${dow(e.d)} ${md(e.d)}, ${e.title}, ${span(e.t, e.end)}${e.place ? `, ${e.place}` : ''}${e.off ? `, ${e.off}` : ''}`;

  // What's new since the last time this was drawn pops once, so a booking
  // (theirs or anyone's) is easy to spot.
  let seen = {};
  const fresh = {}, POP_MS = 2500;
  const pop = e => (fresh[at(e)] > Date.now() ? 'dcNew' : '');
  function look(m) {
    const got = {}, team = m || 'board', all = x.fieldIds(m).concat(v().fieldId);
    all.forEach(f => { if (x.state(f)) got[`${team}|${f}`] = new Set(T.flatSlots(x.state(f).slots).map(e => `${f}|${e.key}`)); });
    Object.keys(got).forEach(k => { if (seen[k]) got[k].forEach(e => { if (!seen[k].has(e)) fresh[e] = Date.now() + POP_MS; }); });
    seen = Object.assign({}, seen, got);
  }

  const evBtn = (e, more) => `<button type="button" class="dcEv ${e.game ? 'dcGame' : 'dcPrac'} ${e.off ? 'dcOff' : ''} ${e.past ? 'dcGone' : ''} ${more || ''} ${pop(e)}" data-tev="${esc(at(e))}" aria-label="${esc(say(e))}">${icon(e)}<span><b>${esc(e.title)}</b><small>${e.off ? esc(e.off) : tm(e.t)}</small></span></button>`;
  const freeBtn = (b, n) => `<button type="button" class="dcEv dcFree" ${b.ok ? `data-dcbook="${esc(at(b))}"` : `data-dcgo="${b.d}"`} aria-label="Open ${esc(`${dow(b.d)} ${md(b.d)}, ${span(b.t, b.end)}`)}, book it">${PLUS}<span><b>${n ? plural(n, 'open time') : 'Open'}</b><small>${n ? `from ${tm(b.t)}` : tm(b.t)}</small></span></button>`;
  const holdLine = h => `<span class="dcHold" title="${esc(T.holdText(h))}">${esc(h.why || 'Taken')} ${esc(span(h.start, h.end))}</span>`;
  // A weekday that's always closed is quiet; a one-off closed date is red.
  const shutTag = (y, long) => `<span class="dcShut ${/s$/.test(y.closed) ? 'dcShutWk' : ''}" title="${esc(y.note || y.closed)}">${long && y.note ? `<b>Field closed</b>${esc(y.note)}` : 'Field closed'}</span>`;

  /* ---------- The month ---------- */
  function monthHtml(m) {
    const all = isAll(m), today = x.today(), month = v().month, from = T.mondayOf(`${month}-01`), first = parse(`${month}-01`), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), weeks = Math.ceil(((first.getDay() + 6) % 7 + n) / 7);
    const ids = all ? x.fieldIds('').filter(x.state) : m ? x.fieldIds(m).filter(x.state) : [v().fieldId], evs = m ? x.teamEvents(m) : [];
    let cells = '';
    for (let i = 0; i < weeks * 7; i++) {
      const d = T.addDays(from, i), out = ym(d) !== month, days = ids.map(f => dayOf(f, d, m)), open = days.flatMap(y => y.open), can = open.filter(b => b.ok);
      const cls = `dcDay ${out ? 'dcOut' : ''} ${d === today ? 'dcToday' : ''} ${d < today ? 'dcPast' : ''}`, num = parse(d).getDate();
      const shut = days.some(y => y.every) && days.every(y => y.every || !y.blocks.length) ? days.find(y => y.every) : null, holds = days.flatMap(y => y.holds);
      if (all) {
        const list = days.flatMap(y => y.list), g = list.filter(e => e.game && !e.off).length, p = list.filter(e => !e.game && !e.off).length, off = list.filter(e => e.off).length;
        const c = (k, k2, ic, w) => (k ? `<span class="dcCount ${k2}">${ic}<b>${k}</b> ${w === 'open' ? w : w + (k === 1 ? '' : 's')}</span>` : '');
        const body = `${c(g, 'dcGame', BALL, 'game')}${c(p, 'dcPrac', DIAMOND, 'practice')}${off ? `<span class="dcCount dcOff"><b>${off}</b> off</span>` : ''}${c(open.length, 'dcFree', PLUS, 'open')}${shut && !list.length ? shutTag(shut) : ''}`;
        cells += `<button type="button" class="${cls} ${body ? '' : 'dcBare'}" data-dcgo="${d}" aria-label="${esc(`${dow(d)} ${md(d)}: ${plural(g, 'game')}, ${plural(p, 'practice')}, ${open.length} open. See the week`)}"><span class="dcNum">${num}</span>${body}</button>`;
        continue;
      }
      const list = (m ? evs.filter(e => e.date === d).map(own) : days[0].list).sort((a, b) => a.t.localeCompare(b.t)), tight = list.length > 2 ? 'dcTight' : '';
      // Nothing of theirs yet: the day itself offers its open time.
      const offer = !list.length && !out && can.length ? freeBtn(can.length === 1 ? can[0] : { d, t: can.map(b => b.t).sort()[0], f: '', key: '' }, can.length > 1 ? can.length : 0) : '';
      const left = open.length && !offer ? `<button type="button" class="dcLeft ${can.length ? '' : 'dcLeftNo'}" data-dcgo="${d}" aria-label="${open.length} open on ${md(d)}, see the week">${open.length} open</button>` : '';
      cells += `<div class="${cls} ${list.length || offer || left || shut ? '' : 'dcBare'}" data-dccell="${d}"><button type="button" class="dcNum" data-dcgo="${d}" aria-label="See the week of ${md(d)}">${num}</button>${left}${holds.map(holdLine).join('')}${list.map(e => evBtn(e, tight)).join('')}${shut && !list.length ? shutTag(shut) : ''}${offer}</div>`;
    }
    return `<div class="dcMonth" style="--weeks:${weeks}">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<div class="dcDow">${w}</div>`).join('')}${cells}</div>`;
  }

  /* ---------- One field's week: a column a day, a card a time ---------- */
  function weekHtml(m, monday) {
    const f = v().fieldId, today = x.today(), evs = m ? x.teamEvents(m) : [];
    return T.weekDates(monday).map(d => {
      const y = dayOf(f, d, m), all = y.list.concat(y.free, m ? elsewhere(m, f, d, evs) : [], y.holds.map(h => ({ hold: h, t: h.start })));
      const cards = inOrder(all).map(e => {
        if (e.hold) return `<div class="dcBlk dcHeld"><small>${span(e.hold.start, e.hold.end)}</small><b>${esc(e.hold.why || 'Taken')}</b><small>Has the field</small></div>`;
        if (e.free) return freeCard(e);
        const ask = m && !e.mine && !e.game && !e.past && !e.locked, tag = e.mine || ask ? 'button' : 'div';
        return `<${tag} ${tag === 'button' ? `type="button" ${e.mine ? `data-tev="${esc(at(e))}"` : `data-dcask="${esc(at(e))}"`}` : ''} class="dcBlk ${!e.mine ? 'dcOther' : e.game ? 'dcGame' : 'dcPrac'} ${e.off ? 'dcOff' : ''} ${e.past ? 'dcGone' : ''} ${pop(e)}" aria-label="${esc(say(e) + (ask ? '. Ask to swap' : ''))}"><small>${span(e.t, e.end)}</small><b>${esc(e.title)}</b>${e.off ? `<em>${esc(e.off)}</em>` : e.place || e.sub ? `<small>${esc(e.place || e.sub)}</small>` : ''}${e.swap ? `<i class="dcTag">Up for swap</i>` : ''}${e.mine ? icon(e) : ''}${ask ? '<u>Ask to swap</u>' : ''}</${tag}>`;
      }).join('');
      const quiet = !cards && !y.closed ? `<p class="dcQuiet">${y.inSeason ? 'No field time' : 'Not in season'}</p>` : '';
      return `<section class="dcCol ${d === today ? 'dcToday' : ''} ${d < today ? 'dcPast' : ''}" aria-label="${dow(d)} ${md(d)}"><header><small>${d === today ? 'Today' : dow(d)}</small><b>${parse(d).getDate()}</b></header><div class="dcStack">${y.closed ? shutTag(y, true) : ''}${cards}${quiet}</div></section>`;
    }).join('');
  }
  function freeCard(b) {
    const when = span(b.t, b.end), a = `${dow(b.d)} ${md(b.d)}, ${when}`;
    if (b.ok) return `<button type="button" class="dcBlk dcFree" data-dcbook="${esc(at(b))}" aria-label="Open, ${esc(a)}, book it"><small>${when}</small><b>Open</b><span class="dcBook">Book it</span></button>`;
    const inner = `<small>${when}</small><b>${b.open ? 'Open' : b.instead ? 'Or a game' : 'Kept for games'}</b>${b.instead ? '<small>Takes both practice times</small>' : ''}${b.why ? `<small>${esc(cap1(b.why))}</small>` : ''}`;
    return b.game ? `<button type="button" class="dcBlk dcFree dcNo ${b.instead ? 'dcInstead' : ''}" data-dcbook="${esc(at(b))}" aria-label="${esc(a)}, add a game">${inner}<u>Add a game</u></button>` : b.instead ? '' : `<div class="dcBlk dcFree dcNo">${inner}</div>`;
  }

  /* ---------- The board: every field, one week ---------- */
  function allWeek() {
    const days = T.weekDates(v().monday), today = x.today();
    const rows = x.fieldIds('').map(f => {
      const fd = x.fields()[f], head = `<th scope="row"><button type="button" data-dcfield="${esc(f)}">${esc(fd.name)}</button><span>${esc((fd.divisions || []).join(', '))}</span></th>`;
      if (!x.state(f)) return `<tr class="dcSp-${sport(f)}">${head}<td colspan="7"><p class="dcQuiet">${x.failed() ? 'This field didn’t load. <button type="button" class="ssLink" data-dcretry>Try again</button>' : 'Loading…'}</p></td></tr>`;
      return `<tr class="dcSp-${sport(f)}">${head}${days.map(d => {
        const y = dayOf(f, d, ''), all = inOrder(y.list.concat(y.free, y.holds.map(h => ({ hold: h, t: h.start }))));
        const items = all.map(e => (e.hold ? holdLine(e.hold) : !e.free ? evBtn(e) : e.open ? freeBtn(e) : `<button type="button" class="dcEv dcKept ${e.instead ? 'dcInstead' : ''}" data-dcbook="${esc(at(e))}" aria-label="${e.instead ? 'Or a game' : 'Kept for games'}, ${esc(`${dow(d)} ${md(d)}, ${tm(e.t)}`)}, add a game"><span><b>${e.instead ? 'Or a game' : 'Kept for games'}</b><small>${tm(e.t)}</small></span></button>`)).join('');
        return `<td class="${d === today ? 'dcToday' : ''}">${y.closed ? shutTag(y, true) : ''}${items}</td>`;
      }).join('')}</tr>`;
    }).join('');
    return `<div class="dcAll"><table><thead><tr><th><span class="ssSr">Field</span></th>${days.map(d => `<th class="${d === today ? 'dcToday' : ''}"><small>${d === today ? 'Today' : dow(d)}</small><b>${parse(d).getDate()}</b></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  /* ---------- The side: what's next, the week, what needs an answer ---------- */
  function railWeek() {
    if (v().deskMode === 'week') return v().monday;
    const here = T.mondayOf(x.today()), s = x.state(v().fieldId).settings, first = `${v().month}-01`;
    if (v().deskMode === 'list' || ym(x.today()) === v().month) return x.today() < s.seasonStart ? T.mondayOf(s.seasonStart) : here;
    return T.mondayOf(first < s.seasonStart && ym(s.seasonStart) === v().month ? s.seasonStart : T.mondayOf(first) < first ? T.addDays(T.mondayOf(first), 7) : first);
  }
  const when = d => ES.dayWord(d, x.today());
  function rail(m) {
    const f = v().fieldId, st = x.state(f), s = st.settings, today = x.today(), wk = railWeek(), label = wk === T.mondayOf(today) ? 'This week' : `Week of ${md(wk)}`, days = T.weekDates(wk);
    const up = (m ? x.teamEvents(m).map(own) : T.flatSlots(st.slots).filter(e => e.date >= today).map(e => dayOf(f, e.date, '').list.find(y => y.key === e.key))).filter(e => e && e.d >= today).sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t));
    const first = up.find(e => !e.off), rest = up.filter(e => e !== first).slice(0, 4);
    const pic = window.FieldParks ? window.FieldParks.html(first ? first.f : f, 'card') : '', next = first ? `<section class="dcNext${pic ? ' fpCard' : ''}">${pic}<h2>Next up</h2><p class="dcWhen">${esc(when(first.d))}, ${tm(first.t)}</p><p class="dcBig">${esc(first.title)}</p><p class="dcAt">${esc(first.place || (x.fields()[f] || {}).name || '')}</p><button type="button" class="dcBtn dcGhost" data-tev="${esc(at(first))}">See details</button></section>`
      : `<section class="dcNext"><h2>Next up</h2><p class="dcBig">Nothing booked yet</p><p class="dcAt">${m ? 'Your practices and games show here.' : `at ${esc((x.fields()[f] || {}).name || 'this field')}`}</p></section>`;
    const ids = m ? x.fieldIds(m).filter(x.state) : [f], info = ids.flatMap(i => days.map(d => dayOf(i, d, m))), open = info.reduce((n, y) => n + y.open.length, 0), can = info.some(y => y.open.some(b => b.ok));
    let week;
    if (m) {
      const n = T.weekUse(st, m, wk), cap = Number(s.practicesPerWeek) || 0, word = k => x.timesWord(k), c = 2 * Math.PI * 34, pct = cap ? Math.min(1, n / cap) : 0;
      const head = !cap ? `${n} ${word(n)} booked` : n >= cap ? `${cap1(word(2))} are set` : `${cap - n} ${word(cap - n)} left to book`;
      week = `<section class="dcCard"><h2>${esc(label)}</h2><div class="dcRing">${cap ? `<svg viewBox="0 0 84 84" role="img" aria-label="${n} of ${cap} ${word(cap)} booked"><circle cx="42" cy="42" r="34"/>${n ? `<circle class="dcArc" cx="42" cy="42" r="34" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/>` : ''}<text x="42" y="51" text-anchor="middle">${n}/${cap}</text></svg>` : ''}<p><b>${head}</b>${open ? `${plural(open, 'open time')} on the field` : 'No open times on the field'}</p></div>${can ? '<button type="button" class="dcBtn" data-dcpick="${wk}">Pick an open time</button>' : ''}</section>`;
    } else {
      const list = info.flatMap(y => y.list).filter(e => !e.off), g = list.filter(e => e.game).length, p = list.length - g;
      week = `<section class="dcCard"><h2>${esc(label)}</h2><div class="dcTiles"><span class="dcGame">${/softball/.test(sport(f)) ? SOFT : BALL}<b>${g}</b>game${g === 1 ? '' : 's'}</span><span class="dcPrac">${DIAMOND}<b>${p}</b>practice${p === 1 ? '' : 's'}</span><span class="dcFree">${PLUS}<b>${open}</b>open</span></div>${can ? '<button type="button" class="dcBtn" data-dcpick="${wk}">Book an open time for a team</button>' : ''}</section>`;
    }
    const asks = m ? Object.values(st.requests || {}).filter(r => r.to === m && r.st === 'pending' && T.reqOpen(r)) : [], a = asks[0];
    const side = (k, w, cls) => { const p = k.split('/'); return `<span class="${cls}">${w}<b>${dow(p[0])} ${md(p[0])}</b>${tm(p[1])}</span>`; };
    const swap = a ? `<section class="dcCard dcAsk"><h2>Needs your answer</h2><p><b>${esc(T.teamName(st, a.from))}</b> ${a.give ? 'asks to swap times.' : 'asks for one of your times.'}</p><div class="dcSwap">${side(a.want, 'You give', '')}${a.give ? `<i aria-hidden="true">⇄</i>${side(a.give, 'You get', 'dcGet')}` : ''}</div><button type="button" class="dcBtn" data-tab="chat">${asks.length > 1 ? `Answer all ${asks.length}` : 'Answer it'}</button></section>` : '';
    const more = rest.length ? `<section class="dcCard dcMore"><h2>After that</h2><ul>${rest.map(e => `<li><button type="button" data-tev="${esc(at(e))}" class="${e.off ? 'dcOff' : ''}"><i class="${e.game ? 'dcGame' : 'dcPrac'}">${icon(e)}</i><span><b>${esc(e.title)}</b><small>${e.off ? esc(e.off) : `${esc(when(e.d))}, ${tm(e.t)}`}</small></span></button></li>`).join('')}</ul></section>` : '';
    const key = `<div class="dcKey" aria-label="What the colors mean"><span class="dcGame">${BALL}Game</span><span class="dcPrac">${DIAMOND}Practice</span><span class="dcFree">Open</span>${m && v().deskMode === 'week' ? '<span class="dcOther">Another team</span>' : ''}</div>`;
    return `<aside class="dcRail" aria-label="What’s next">${next}${week}${swap}${x.railExtra(m)}${more}${key}</aside>`;
  }

  function html(m) {
    const w = v(), all = isAll(m), mode = w.deskMode, today = x.today(), a = parse(mode === 'month' ? `${w.month}-01` : w.monday), end = T.addDays(w.monday, 6);
    look(m);
    const title = mode === 'month' ? `${MONTHS[a.getMonth()]} ${a.getFullYear()}` : mode === 'week' ? `${md(w.monday)} – ${parse(end).getMonth() === a.getMonth() ? parse(end).getDate() : md(end)}` : 'The season';
    const hint = mode === 'list' ? 'Press any of these for all its details.' : mode === 'month' ? (all ? 'Press a day to see every field that week.' : 'Press a game or practice for all its details. Press a day to see that week.')
      : all ? 'Press any time for its details. Green is open to book.' : m ? 'Press a green time to book it. Press your own time to change it.' : 'Press a green time to book it for a team.';
    const seg = (k, l) => `<button type="button" class="${mode === k ? 'dcOn' : ''}" data-dcmode="${k}" aria-pressed="${mode === k}">${l}</button>`, unit = mode === 'month' ? 'month' : 'week';
    const ids = x.fieldIds(m), chip = (id, l) => `<button type="button" class="${(id === 'all' ? all : !all && w.fieldId === id) ? 'dcOn' : ''} ${id === 'all' ? '' : `dcSp-${sport(id)}`}" data-dcfield="${esc(id)}" aria-pressed="${id === 'all' ? all : !all && w.fieldId === id}">${esc(l)}</button>`;
    // A team's month already has every field it plays on; its week is one field's.
    const chips = ids.length > 1 && (!m || mode === 'week') ? `<div class="dcFields" role="group" aria-label="Field">${m ? '' : chip('all', 'Every field')}${ids.map(i => chip(i, x.fields()[i].name.replace(' Park', '').replace(/^TC /, ''))).join('')}</div>` : '';
    const atField = ids.length === 1 && mode === 'week' ? `<b>${esc(x.fields()[ids[0]].name)}.</b> ` : '';
    const nav = mode === 'list' ? '' : `<div class="dcNav"><button type="button" data-dcstep="-1" aria-label="Previous ${unit}">‹</button><button type="button" data-dcstep="0">${x.beforeSeason() ? 'Season start' : 'Today'}</button><button type="button" data-dcstep="1" aria-label="Next ${unit}">›</button></div>`;
    const s = x.state(w.fieldId).settings, next = T.addDays(w.monday, 7), then = mode === 'week' && !all && next <= s.seasonEnd && T.addDays(next, 6) >= s.seasonStart;
    const body = mode === 'list' ? `<div class="dcList">${x.listHtml(m)}</div>` : mode === 'month' ? monthHtml(m)
      : `<div><div class="dcWeek">${weekHtml(m, w.monday)}</div>${then ? `<div class="dcThen"><h2>The week after <button type="button" class="ssLink" data-dcstep="1">Open it</button></h2><div class="dcWeek">${weekHtml(m, next)}</div></div>` : ''}</div>`;
    return `<div class="dc"><div class="dcTop"><div class="dcTitle"><h1>${title}</h1><p>${atField}${hint}</p></div>${m ? x.addGame() : ''}${nav}<div class="dcSeg" role="group" aria-label="Show">${seg('month', 'Month')}${seg('week', 'Week')}${m ? seg('list', 'List') : ''}</div></div>
      ${x.notice()}${chips}${all && mode === 'week' ? allWeek() : `<div class="dcMain ${all ? 'dcNoRail' : ''}">${body}${all ? '' : rail(m)}</div>`}</div>`;
  }
  return { html };
};
