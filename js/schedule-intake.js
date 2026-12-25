/* ============================================================
   Practice requests that come in by spreadsheet or email.

   Coaches don't all want an app. The board asked (Dec 8, 2026) for the
   same practice booking to work four ways: the Practice Schedule page
   on a phone, the same page on a computer, a row in the league's Google
   Sheet, or a plain email to the league. All four land in the one
   schedule (fieldSched/ in the database), through the same checks.

   This file turns a sheet row or an email into a booking plan and a
   plain-words answer. It has no page of its own: the league's Google
   Apps Script (apps-script/practice-intake/, run in the info@ account)
   and the test copy's "Try email or spreadsheet" both call it. It reads
   rows and words with js/field-schedule.js (rowsFromTemplate,
   rowsFromText, planImport, canBook), so a request is judged exactly as
   it would be on the page.

   window.ScheduleIntake
     fieldForTeam(fields, states, teamId)   -> fieldId or ''
     rowsFromSheet(state, rows)             rows: [{team, when, start, minutes, note}]
     rowsFromEmail(state, teamId, text)
     cancelsFromEmail(state, teamId, text, today) -> [{key, slot}] to release
     plan(state, rows, today)               -> planImport's plan, lengths fitted
     summary(state, plan, teamId, today)    -> {booked, notBooked, offs, kept, lines}
     reply(state, sum, opts)                -> plain email text
     status(sum)                            -> one line for the sheet's Status cell
     handleEmail(teamId, text, opts)        -> {field, sum, text}: cancels, books, writes the answer
     handleSheetRow(row, opts)              -> {field, team, status}
     grid(state, dates, today)              -> {cols, rows}: the Sheet's open-times grid for one field
     claimCell(field, date, start, team)    -> {ok, team, why}: book a cell a coach claimed in the Sheet
   ============================================================ */
(function (root) {
  const FS = () => root.FieldSchedule;
  const T = () => root.FieldSchedule._test;
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function teamName(state, id) { return (state.teams[id] && state.teams[id].name) || id || 'your team'; }

  // The live field a team is on. states: {fieldId: state}.
  function fieldForTeam(fields, states, teamId) {
    return Object.keys(fields || {}).filter(id => fields[id].live)
      .sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99))
      .find(id => states[id] && states[id].teams && states[id].teams[teamId]) || '';
  }

  // A team named the way a coach might type it: "10U Blue", "10u blue",
  // "LYBS 10U Blue", "Blue 10U". '' when it matches no team or several.
  function findTeam(state, word) {
    const norm = s => String(s || '').toLowerCase().replace(/\blybs\b/g, '').replace(/\bt(?:ee)?[\s-]*ball\b/g, 'tball').replace(/[^a-z0-9]+/g, ' ').trim();
    const w = norm(word);
    if (!w) return '';
    const ids = Object.keys(state.teams || {});
    const exact = ids.find(id => id === String(word).trim() || norm(teamName(state, id)) === w);
    if (exact) return exact;
    // The league's own slot name ("10U Softball team 1") or the coach's
    // name alone ("Pixies") still find a team the coach has named.
    const alias = ids.filter(id => { const t = state.teams[id] || {}; return (t.slotName && norm(t.slotName) === w) || (t.nick && norm(t.nick) === w); });
    if (alias.length === 1) return alias[0];
    const words = w.split(' ').sort().join(' ');
    const hits = ids.filter(id => norm(teamName(state, id)).split(' ').sort().join(' ') === words);
    return hits.length === 1 ? hits[0] : '';
  }

  // The sheet's columns: Your team | Day or date | Start time | Minutes | Note.
  // A weekday ("Tue", "Tuesdays") is every week for the rest of the season;
  // a date ("4/10", "2027-04-10") is that one day.
  function rowsFromSheet(state, rows) {
    const year = String(state.settings.seasonStart || root.todayIso()).slice(0, 4);
    const table = rows.map(r => [findTeam(state, r.team) || r.team, cleanWhen(r.when, year), r.start, 'practice', r.minutes, '', r.note]);
    // Our own header first, so rowsFromTemplate never takes a coach's row for one.
    return T().rowsFromTemplate(state, [['team', 'date or day', 'start', 'kind', 'minutes', 'visiting team', 'note']].concat(table)).map((row, i) => Object.assign(row, { line: rows[i].line || i + 2 }));
  }
  // "April 10" / "Apr 10th" in a date cell -> M/D for rowsFromTemplate.
  function cleanWhen(v, year) {
    if (v instanceof Date) return `${v.getMonth() + 1}/${v.getDate()}/${v.getFullYear()}`;
    const s = String(v || '').trim();
    if (/^\d{1,2}\/\d{1,2}$/.test(s)) return `${s}/${year}`;
    const m = s.toLowerCase().match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?$/);
    if (!m) return s;
    const mo = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1]) + 1;
    return `${mo}/${m[2]}/${m[3] || year}`;
  }

  // Leave out what the coach's mail app quotes underneath.
  function ownText(text) {
    return String(text || '').split(/\n\s*(?:On .{0,80}wrote:|-{2,}\s*Original Message|From: )/i)[0].split(/\n>/)[0];
  }
  const CANCEL = /\b(cancel\w*|call(?:ing)? off|drop)\b/i;
  const parts = text => String(text || '').split(/[;\n!]|\.(?!\d)|\bbut\b/i);
  function rowsFromEmail(state, teamId, text) {
    // A line about cancelling is not a request to book.
    return T().rowsFromText(state, teamId, parts(ownText(text)).filter(p => !CANCEL.test(p)).join('\n'));
  }
  // "Cancel 4/10", "cancel Tuesday at 5:30", "we have to cancel Saturday":
  // the team's own practices those days (the next one for a weekday),
  // narrowed to a time when one is given. -> [{key, slot}]
  function cancelsFromEmail(state, teamId, text, today) {
    const year = Number(String(state.settings.seasonStart || today).slice(0, 4)), out = [];
    const mine = date => Object.keys((state.slots || {})[date] || {}).filter(t => { const x = state.slots[date][t]; return x && x.team === teamId && x.kind === 'practice'; });
    parts(ownText(text)).filter(p => CANCEL.test(p)).forEach(raw => {
      const part = raw.toLowerCase();
      let dates = T().datesIn(part, year).map(x => x.date);
      let rest = part;
      T().datesIn(part, year).slice().reverse().forEach(x => { rest = rest.slice(0, x.at) + ' '.repeat(x.len) + rest.slice(x.at + x.len); });
      if (!dates.length) {
        T().daysIn(rest).forEach(d => {
          for (let i = 0; i < 14; i++) { const date = T().addDays(today, i); if (new Date(date + 'T12:00').getDay() === d && mine(date).length) { dates.push(date); break; } }
        });
      }
      const tm = /\d/.test(rest) ? T().readTime(rest) : '';
      dates.filter(d => d >= today).forEach(date => {
        let times = mine(date);
        if (tm && times.includes(tm)) times = [tm];
        times.forEach(t => { const key = `${date}/${t}`; if (!out.some(o => o.key === key)) out.push({ key, slot: state.slots[date][t] }); });
      });
    });
    return out;
  }

  // A practice length outside the league's range is fitted to it (a coach
  // writing "5:30 to 7:30" gets the longest practice allowed), and the
  // answer says so, rather than refusing the whole request.
  function plan(state, rows, today) {
    const s = state.settings, min = Number(s.practiceMin) || 60, max = Number(s.practiceMax) || 90;
    const fitted = rows.map(r => {
      if (r.kind !== 'practice' || !r.mins) return r;
      const m = Math.round(Number(r.mins) / 15) * 15;
      if (m > max) return Object.assign({}, r, { mins: max, fitted: `${max} minutes is the longest practice` });
      if (m < min) return Object.assign({}, r, { mins: min, fitted: `${min} minutes is the shortest practice` });
      return Object.assign({}, r, { mins: m });
    });
    return T().planImport(state, fitted, today);
  }

  // Open times the team could book that day instead, for a dated request
  // that didn't go in.
  function openThatDay(state, team, date, today) {
    return T().blocksFor(state.settings, date)
      .filter(b => T().canBook(state, team, `${date}/${b.start}`, 'practice', today).ok)
      .map(b => T().fmtTime(b.start));
  }

  function summary(state, planned, teamId, today) {
    const booked = [], notBooked = [], offs = [], fitted = new Set();
    let kept = 0;
    const byRow = new Map();
    planned.forEach(p => {
      if (p.row && p.row.fitted) fitted.add(p.row.fitted);
      if (p.off) { offs.push(p.row.date ? fmtShort(p.row.date) : `${DAY_LONG[p.row.day]}s`); return; }
      if (p.quiet) { kept++; return; }
      if (!byRow.has(p.row)) byRow.set(p.row, []);
      byRow.get(p.row).push(p);
    });
    const fmtDay = fmtShort;
    byRow.forEach((items, row) => {
      const ok = items.filter(p => p.ok), bad = items.filter(p => !p.ok);
      const len = ok[0] && ok[0].rec && ok[0].rec.mins ? ` (${ok[0].rec.mins} min)` : '';
      if (row.day != null && row.day >= 0 && !row.date) {
        const what = `${DAY_LONG[row.day]}s at ${row.start ? T().fmtTime(row.start) : '?'}`;
        if (ok.length) booked.push(`${what}${len}: ${ok.length === 1 ? fmtDay(ok[0].key.split('/')[0]) : `${ok.length} weeks, ${fmtDay(ok[0].key.split('/')[0])} to ${fmtDay(ok[ok.length - 1].key.split('/')[0])}`}`);
        if (bad.length) {
          const dateOf = p => p.date || (p.key ? p.key.split('/')[0] : '');
          const one = bad.filter(dateOf);
          if (!one.length) notBooked.push({ what, why: bad[0].why });
          else if (!ok.length && one.length > 1 && new Set(one.map(p => p.why)).size === 1) notBooked.push({ what: `${what} (all ${one.length} weeks)`, why: one[0].why });
          else one.forEach(p => notBooked.push({ what: `${fmtDay(dateOf(p))} at ${T().fmtTime(row.start)}`, why: p.why }));
        }
      } else {
        const date = row.date || (items[0] && (items[0].date || (items[0].key || '').split('/')[0]));
        const what = date ? `${fmtDay(date)} at ${row.start ? T().fmtTime(row.start) : '?'}` : (row.line ? `Line ${row.line}` : 'One request');
        if (ok.length) booked.push(`${what}${len}`);
        bad.forEach(p => {
          const open = date && row.team ? openThatDay(state, row.team, date, today) : [];
          notBooked.push({ what, why: p.why, open });
        });
      }
    });
    const gameFrom = state.settings.gameStart && Number(state.settings.homeGames) ? fmtShort(state.settings.gameStart) : '';
    return { team: teamId, booked, notBooked, offs, kept, keptNote: kept ? `From ${gameFrom || 'game season'} on, weeknights are kept for home games, so a weekly practice only repeats on weekend times after that. Ask for a weeknight by date if you need one.` : '', fitted: Array.from(fitted) };
  }
  function fmtShort(d) {
    const [y, m, day] = d.split('-').map(Number), dt = new Date(y, m - 1, day, 12);
    return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()]} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${day}`;
  }

  // The email back to the coach. Plain text, short.
  function reply(state, sum, opts) {
    opts = opts || {};
    const lines = [`Hi${opts.coach ? ' ' + opts.coach : ''},`, ''];
    const cancelled = sum.cancelled || [], cancelAsked = !!sum.cancelAsked;
    const nothing = !sum.booked.length && !sum.notBooked.length && !sum.offs.length && !cancelled.length && !cancelAsked;
    if (nothing) {
      lines.push('I couldn’t find a day and time in your message, so nothing was booked.');
      lines.push('Try something like: "Tuesdays at 5:30 for 90 minutes" or "Saturday 4/10 at 9am". You can also say nights you can’t do, like "can’t do Fridays".');
    } else {
      if (cancelled.length) { lines.push(`Cancelled for ${teamName(state, sum.team)}:`); cancelled.forEach(c => lines.push(`- ${c}`)); lines.push(''); }
      else if (cancelAsked) { lines.push('I couldn’t tell which practice to cancel, so nothing was cancelled. Say the date, like "cancel 4/10".'); lines.push(''); }
      if (sum.booked.length) { lines.push(`Booked for ${teamName(state, sum.team)}:`); sum.booked.forEach(b => lines.push(`- ${b}`)); lines.push(''); }
      if (sum.notBooked.length) {
        lines.push('Not booked:');
        sum.notBooked.forEach(n => lines.push(`- ${n.what}: ${n.why}${n.open && n.open.length ? ` Open that day: ${n.open.join(', ')}.` : ''}`));
        lines.push('');
      }
      if (sum.offs.length) { lines.push(`Saved as nights you can’t do: ${sum.offs.join(', ')}.`); lines.push(''); }
      if (sum.fitted.length) { lines.push(`Note: ${sum.fitted.join('; ')}, so that’s what I booked.`); lines.push(''); }
      if (sum.keptNote) { lines.push(sum.keptNote); lines.push(''); }
      lines.push('Reply to this email with any changes. To cancel one, say the date, like "cancel 4/10".');
    }
    if (opts.link) lines.push(`The whole field schedule: ${opts.link}`);
    lines.push('', opts.signature || 'LYBS Field Schedule');
    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  // One line for the sheet's Status cell.
  function status(sum) {
    const parts = [];
    if (sum.booked.length) parts.push(`Booked: ${sum.booked.join('; ')}`);
    if (sum.notBooked.length) parts.push(`Not booked: ${sum.notBooked.map(n => `${n.what} (${n.why.replace(/\.$/, '')}${n.open && n.open.length ? `; open that day ${n.open.join(', ')}` : ''})`).join('; ')}`);
    if (sum.offs.length) parts.push(`Nights off saved: ${sum.offs.join(', ')}`);
    if (sum.kept) parts.push('Weeknights after games start are kept for home games');
    return parts.join('. ') || 'Couldn’t read this row';
  }


  /* ---------- The whole request, start to finish ----------
     Used by the league's Apps Script and by the test copy, so both do
     exactly the same thing: find the team's field, cancel what the coach
     asked to cancel, book what fits, and write the answer. */
  async function loadAll() {
    const A = FS().api, fields = await A.loadFields(), st = {};
    for (const id of Object.keys(fields || {}).filter(k => fields[k].live)) st[id] = await A.loadField(id);
    return { fields, st };
  }
  async function handleEmail(teamId, text, opts) {
    opts = opts || {};
    const A = FS().api, S = await loadAll(), f = fieldForTeam(S.fields, S.st, teamId);
    if (!f) return { field: '', sum: null, text: '' };
    const today = root.todayIso(), who = { name: opts.label || 'by email', teamId, isBoard: false };
    const cancels = cancelsFromEmail(S.st[f], teamId, text, today), cancelled = [];
    for (const c of cancels) {
      if (![false, 'changed'].includes(await A.release(f, c.key, who, teamId))) cancelled.push(T().fmtKey(c.key, S.st[f].settings, c.slot));
    }
    const state = cancels.length ? await A.loadField(f) : S.st[f];
    const planned = plan(state, rowsFromEmail(state, teamId, text), today);
    await A.savePlan(f, planned, who, opts.source || 'by email');
    const sum = Object.assign(summary(state, planned, teamId, today), { cancelled, cancelAsked: CANCEL.test(ownText(text)) && !cancelled.length });
    return { field: f, state, sum, text: reply(state, sum, opts) };
  }
  // One sheet row {team, when, start, minutes, note, line}.
  async function handleSheetRow(row, opts) {
    opts = opts || {};
    const A = FS().api, S = await loadAll();
    let teamId = '', f = '';
    for (const id of Object.keys(S.st)) { const t = findTeam(S.st[id], row.team); if (t) { teamId = t; f = id; break; } }
    if (!teamId) return { status: `Not booked: no team called “${row.team}” on a league field.` };
    const state = S.st[f], today = root.todayIso();
    const planned = plan(state, rowsFromSheet(state, [row]), today);
    await A.savePlan(f, planned, { name: opts.label || 'league spreadsheet', teamId, isBoard: false }, opts.source || 'from the league spreadsheet');
    return { field: f, team: teamId, status: status(summary(state, planned, teamId, today)) };
  }

  /* ---------- The open-times grid ----------
     Nathan, Dec 16: coaches "have no clue what's available", so the
     league Sheet shows each field like the calendar: a row per day, a
     column per start time, and every cell says what's there. A coach
     claims a green "Open" cell by picking their team in it. The Apps
     Script writes this grid into the Sheet and books a claimed cell with
     claimCell; the test copy draws the same grid. */
  function grid(state, dates, today) {
    const t = T(), s = state.settings, slots = state.slots || {};
    const times = new Set();
    dates.forEach(d => {
      t.blocksFor(s, d, true).forEach(b => times.add(b.start));
      Object.keys(slots[d] || {}).forEach(x => { if (slots[d][x]) times.add(x); });
    });
    const cols = Array.from(times).sort();
    const rows = dates.map(d => {
      const closed = t.closedWhy(s, d), blocks = t.blocksFor(s, d);
      const inSeason = !(s.seasonStart && d < s.seasonStart) && !(s.seasonEnd && d > s.seasonEnd);
      const cells = cols.map(c => {
        const slot = t.slotAt(slots, `${d}/${c}`), b = blocks.find(x => x.start === c);
        if (slot && slot.kind === 'game') return { kind: 'game', text: `Game: ${teamName(state, slot.team)} vs ${(slot.oppTeam && teamName(state, slot.oppTeam)) || slot.opp || 'TBD'}` };
        if (slot) return { kind: 'practice', text: teamName(state, slot.team), team: slot.team };
        if (!b) return { kind: 'none', text: '' };
        if (d < today) return { kind: 'past', text: '' };
        if (!(b.kinds || []).includes('practice')) return { kind: 'kept', text: 'Kept for games' };
        return { kind: 'open', text: 'Open', start: b.start, end: b.end };
      });
      return { date: d, closed: inSeason ? closed : '', cells };
    });
    return { cols, rows };
  }
  // A coach picked their team in an open cell. Same checks as the page.
  async function claimCell(fieldId, date, start, teamWord, opts) {
    opts = opts || {};
    const A = FS().api, state = await A.loadField(fieldId), today = root.todayIso();
    const team = findTeam(state, teamWord);
    if (!team) return { ok: false, why: `No team called “${teamWord}” plays on this field.` };
    const key = `${date}/${start}`, check = T().canBook(state, team, key, 'practice', today);
    if (!check.ok) return { ok: false, team, why: check.why };
    const b = T().blocksFor(state.settings, date).find(x => x.start === start);
    const lens = b ? T().practiceLengths(state.settings, date, b) : [];
    const mins = check.mins || (lens.length ? lens[lens.length - 1] : 60);
    let why = '';
    const keep = root.showToast;
    root.showToast = m => { why = why || m; };
    let ok = false;
    try { ok = await A.book(fieldId, key, team, mins, '', { name: opts.label || 'league spreadsheet', isBoard: false, teamId: team }); }
    finally { root.showToast = keep; }
    return ok ? { ok: true, team, mins, text: T().fmtKey(key, state.settings, { mins }) } : { ok: false, team, why: why || 'That time didn’t book. Try again.' };
  }

  root.ScheduleIntake = { grid, claimCell, handleEmail, handleSheetRow, loadAll, fieldForTeam, findTeam, rowsFromSheet, rowsFromEmail, cancelsFromEmail, plan, summary, reply, status, cleanWhen };
})(typeof window !== 'undefined' ? window : this);
