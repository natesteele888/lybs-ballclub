/* ============================================================
   Event rows and the event sheet: the calm one-line rows and the
   slide-up sheet LYBS Team and LYBS Select share (Nathan, Dec 26:
   "The info in the cards ... are way too busy", "A click should
   provide all the info"). A row says the day, what it is and the time,
   nothing else. Everything else is in the sheet, one tap away: the
   field and its address, the coach's note, who's going, rides and
   every button. The styles are block 5 of css/lybs-look.css.

   EventSheet.row(o)       one event, 58px
     {date, title, time, game, off, tag, today, past, attrs}
     off: 'Postponed', 'Cancelled', 'Field closed': takes the time's place
     tag: one short amber word, only when it needs somebody
     today: today's date, to mark today and name another month
     months: true when the rows aren't already under a month's name
     pic: the field's picture, behind the row (js/field-parks.js)
   EventSheet.result(o)    a game played, 50px {date, title, us, them, attrs}
   EventSheet.link(o)      a setting or a way somewhere, 48px
     {label, value, hot, attrs, tag}: tag 'a' for a link with href in attrs
   EventSheet.list(rows)   the card the rows sit on
   EventSheet.label(text, right)
   EventSheet.hero(o)      the next event, inside the header card
     {when, title, place, off, tag, attrs, buttons}
   EventSheet.html(o)      what's in the sheet
     {kind, title, off, lines: [{icon, main, sub, html, mark}], rsvp, extra, buttons,
      pic: the field's picture, behind the title}
   EventSheet.wire(sheet, close)  the swipe down that closes it
   EventSheet.open(o, onWire, onClose)  LYBS Select's own pop-up; LYBS Team
     puts html(o) in its own (js/simple-schedule.js sheet()). Resolves
     nothing; returns {el, close(then)}.
   EventSheet.early(born, e)  a real second tap, too soon to be meant for
     what has just opened under the thumb
   EventSheet.shut()  a sheet just closed: the second half of a double tap
     lands on the page under it, so for a moment that page takes no taps
   Tested by tests/event-sheet.test.js.
   ============================================================ */
(function () {
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const at = d => { const [y, m, n] = String(d).split('-').map(Number); return new Date(y, m - 1, n, 12); };
  const monthName = d => MONTHS[at(d).getMonth()];
  // "Tuesday, May 18", with Today or Tomorrow in front.
  function dayLong(date, today) {
    const x = at(date), n = today ? Math.round((x - at(today)) / 864e5) : null;
    return `${n === 0 ? 'Today, ' : n === 1 ? 'Tomorrow, ' : ''}${DAYS[x.getDay()]}, ${MONTHS[x.getMonth()]} ${x.getDate()}`;
  }
  // The same, short, for the header card: "Today", "Tomorrow", "Tue, May 18".
  function dayWord(date, today) {
    const x = at(date), n = Math.round((x - at(today)) / 864e5);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 && n < 7 ? DAYS[x.getDay()] : `${DAY[x.getDay()]}, ${MONTHS[x.getMonth()]} ${x.getDate()}`;
  }

  const ICONS = {
    when: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.3 2"/>',
    where: '<path d="M12 21c4.500-5 7-8.300 7-11.500a7 7 0 0 0-14 0C5 12.700 7.500 16 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
    note: '<path d="M5 4.500h14v11l-4.500 4H5zM8.500 9h7M8.500 13h4"/>',
    vs: '<path d="M12 3l7.500 3v5.500c0 4.500-3.200 8-7.500 9.500-4.300-1.500-7.500-5-7.500-9.500V6z"/>',
    x: '<path d="M5 5l14 14M19 5L5 19"/>',
    share: '<path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7.500h14V12"/>',
    bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.600 1.800H4.400zM10.200 21h3.600"/>',
    moon: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4 6.800 6.800 0 0 0 20 14.500z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.800v2.400M12 18.800v2.400M2.800 12h2.400M18.800 12h2.400M5.500 5.500l1.700 1.700M16.800 16.800l1.700 1.700M18.500 5.500l-1.700 1.700M7.200 16.800l-1.700 1.700"/>',
    list: '<path d="M8.500 6.500H20M8.500 12H20M8.500 17.500H20M4 6.500h.200M4 12h.200M4 17.500h.200"/>',
    cal: '<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7"/>',
    people: '<circle cx="9" cy="8.500" r="3.200"/><path d="M3 19.500c.500-3.500 2.800-5.200 6-5.200s5.500 1.700 6 5.200M15.500 5.700a3 3 0 0 1 0 5.700M17.500 14.600c2 .600 3.200 2.300 3.500 4.900"/>',
    feed: '<path d="M4 5.500h16v11.500H11l-4 3.500V17H4z"/>',
    more: '<circle cx="5" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="19" cy="12" r="1.200"/>',
  };
  const icon = (k, cls) => `<svg class="${cls || 'evIcon'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">${ICONS[k] || ''}</svg>`;

  function dayTile(date) {
    if (!date) return '<span class="evDay" aria-hidden="true"><i>No</i><b>?</b></span>';
    const x = at(date);
    return `<span class="evDay" aria-hidden="true"><i>${DAY[x.getDay()]}</i><b>${x.getDate()}</b></span>`;
  }
  const said = (o, rest) => [o.date ? dayLong(o.date, o.today) : 'No date yet', o.title].concat(rest).filter(Boolean).join('. ');
  function row(o) {
    const other = o.months && o.date && o.today && o.date.slice(0, 7) !== o.today.slice(0, 7), now = o.date && o.date === o.today;
    const time = `${other ? `${monthName(o.date)} ${at(o.date).getDate()}${o.time ? ', ' : ''}` : now ? `Today${o.time ? ', ' : ''}` : ''}${o.time || (other || now ? '' : o.date ? 'No time yet' : 'No date yet')}`;
    return `<button type="button" class="evRow ${o.game ? 'evGame' : 'evPractice'}${o.off ? ' evOff' : ''}${now ? ' evToday' : ''}${o.past ? ' evPast' : ''}${o.cls ? ' ' + o.cls : ''}${o.pic ? ' fpCard' : ''}" ${o.attrs || ''} aria-label="${esc(said(o, [o.off || o.time, o.tag]))}">
      ${o.pic || ''}${dayTile(o.date)}<span class="evMain"><b class="evTitle">${esc(o.title)}</b><span class="evTime">${o.off ? `<em>${esc(o.off)}</em>` : esc(time)}</span></span>
      ${o.tag && !o.off ? `<span class="evTag">${esc(o.tag)}</span>` : ''}<span class="evGo" aria-hidden="true"></span></button>`;
  }
  const scoreWords = (us, them) => `${us > them ? 'Won' : us < them ? 'Lost' : 'Tied'} ${us} to ${them}`;
  function result(o) {
    const s = o.us == null || o.them == null ? '' : scoreWords(Number(o.us), Number(o.them));
    return `<button type="button" class="evRow evGame evResult${/^Won/.test(s) ? ' evWon' : ''}" ${o.attrs || ''} aria-label="${esc(said(o, [s || o.off || 'No score yet']))}">
      ${dayTile(o.date)}<span class="evMain"><b class="evTitle">${esc(o.title)}</b></span><span class="evScore">${s ? esc(s) : o.off ? `<em>${esc(o.off)}</em>` : 'No score yet'}</span><span class="evGo" aria-hidden="true"></span></button>`;
  }
  function link(o) {
    const t = o.tag || 'button';
    return `<${t}${t === 'button' ? ' type="button"' : ''} class="evLink${o.hot ? ' evHot' : ''}" ${o.attrs || ''}><b>${esc(o.label)}</b>${o.value !== undefined && o.value !== '' ? `<span>${esc(o.value)}</span>` : ''}${o.count ? `<span class="ssBadge">${esc(o.count)}</span>` : ''}<span class="evGo" aria-hidden="true"></span></${t}>`;
  }
  const list = (rows, cls) => { const h = Array.isArray(rows) ? rows.filter(Boolean).join('') : rows; return h ? `<div class="evList${cls ? ' ' + cls : ''}">${h}</div>` : ''; };
  const label = (text, right) => `<div class="evLabel"><h2>${esc(text)}</h2>${right || ''}</div>`;
  // The next event, in the header card. The whole of it opens the sheet;
  // its two buttons sit beside that, not inside it.
  function hero(o) {
    return `<div class="evHero${o.off ? ' evOff' : ''}">
      <button type="button" class="evHeroOpen" ${o.attrs || ''}><span class="evHeroWhen">${esc(o.when)}</span><b class="evHeroTitle">${esc(o.title)}</b>${o.place ? `<span class="evHeroPlace">${esc(o.place)}</span>` : ''}</button>
      ${o.tag ? `<span class="evTag">${esc(o.tag)}</span>` : ''}
      ${(o.buttons || []).filter(Boolean).length ? `<div class="evHeroBtns">${o.buttons.filter(Boolean).join('')}</div>` : ''}</div>`;
  }

  const line = l => l && (l.main || l.html) ? `<div class="evLine">${l.mark ? `<span class="evMark">${l.mark}</span>` : icon(l.icon)}<div>${l.main ? `<b>${esc(l.main)}</b>` : ''}${l.sub ? `<span>${esc(l.sub)}</span>` : ''}${l.html || ''}</div></div>` : '';
  function html(o) {
    const btns = (o.buttons || []).filter(Boolean);
    return `<div class="evGrab" aria-hidden="true"></div>
      <button type="button" class="evX" data-close aria-label="Close">${icon('x')}</button>
      <div class="evScroll">
        ${o.pic ? `<div class="evPic fpCard">${o.pic}` : ''}<p class="evKind">${esc(o.kind)}</p>
        <h2 class="evName" id="evName">${esc(o.title)}</h2>${o.pic ? '</div>' : ''}
        ${o.off ? `<p class="evNotice">${esc(o.off)}</p>` : ''}
        ${(o.lines || []).map(line).join('')}
        ${o.rsvp ? '<div class="evWho" data-ev-rsvp><p class="evQuiet">Loading who’s going…</p></div>' : ''}
        ${o.extra || ''}
      </div>
      ${btns.length ? `<div class="evBtns">${btns.join('')}</div>` : ''}`;
  }

  // A swipe down on the sheet closes it: from the top strip, or from
  // anywhere while what's in it is scrolled to its top.
  function wire(sheet, close) {
    const box = sheet.querySelector('.evScroll');
    let y0 = null, x0 = 0, dy = 0;
    sheet.addEventListener('touchstart', e => {
      const t = e.touches[0];
      y0 = e.touches.length === 1 && (!box || !box.contains(e.target) || box.scrollTop <= 0) && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) ? t.clientY : null; x0 = t.clientX; dy = 0;
    }, { passive: true });
    sheet.addEventListener('touchmove', e => {
      if (y0 === null) return;
      const t = e.touches[0]; dy = t.clientY - y0;
      if (dy < 0 || Math.abs(t.clientX - x0) > Math.max(30, dy)) { y0 = null; dy = 0; sheet.style.transform = ''; return; }
      if (dy > 8) { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`; }
    }, { passive: true });
    const end = () => {
      if (y0 === null) return;
      y0 = null; sheet.style.transition = '';
      if (dy > 90) close(); else sheet.style.transform = '';
    };
    sheet.addEventListener('touchend', end);
    sheet.addEventListener('touchcancel', () => { dy = 0; end(); });
  }
  const GUARD_MS = 350;
  const early = (born, e) => !!(e && e.isTrusted) && Date.now() - born < GUARD_MS && Date.now() >= born;
  let shutAt = 0;
  const shut = () => { shutAt = Date.now(); };
  const under = e => early(shutAt, e) && !(e.target.closest && e.target.closest('.appModalOverlay, .ssSheetBack'));
  document.addEventListener('click', e => { if (under(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

  // LYBS Select's pop-up. The phone's Back closes it (js/nav-history.js).
  // EventSheet.current: the one that's open, for a page that moves on under it.
  function open(o, onWire, onClose) {
    const back = document.createElement('div'), born = Date.now(), from = document.activeElement;
    back.className = 'appModalOverlay evBack';
    back.innerHTML = `<div class="appModalSheet evSheet" role="dialog" aria-modal="true" aria-labelledby="evName" tabindex="-1">${html(o)}</div>`;
    document.body.appendChild(back);
    const sheet = back.firstElementChild, NH = window.NavHistory;
    let gone = false;
    const drop = () => {
      if (gone) return; gone = true; shut();
      window.EventSheet.current = null;
      document.removeEventListener('keydown', onKey);
      back.remove();
      if (from && document.contains(from)) from.focus({ preventScroll: true });
      if (onClose) onClose();
    };
    // then: what to do once the page is itself again. Going somewhere else
    // waits until the Back this sheet put in the phone's history is used up.
    const close = then => {
      if (gone) return;
      drop();
      const go = typeof then === 'function' ? then : null;
      if (!NH) { if (go) go(); return; }
      if (go) { let done = false; const once = () => { if (!done) { done = true; window.removeEventListener('popstate', once); go(); } }; window.addEventListener('popstate', once); setTimeout(once, 400); }
      NH.consumeTop();
    };
    const covered = () => document.querySelector('.appModalOverlay:not(.hide):not(.evBack)');
    const onKey = e => { if (e.key === 'Escape' && !covered()) { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', e => { if (early(born, e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    if (NH) NH.push(drop);
    wire(sheet, close);
    if (onWire) onWire(sheet, close);
    sheet.focus({ preventScroll: true });
    return (window.EventSheet.current = { el: sheet, close });
  }

  window.EventSheet = { current: null, row, result, link, list, label, hero, html, wire, open, early, shut, under, icon, dayLong, dayWord, monthName, scoreWords };
})();
