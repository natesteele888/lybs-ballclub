/* Made by scripts/build-practice-intake.cjs from js/field-schedule.js and
   js/schedule-intake.js. Don't edit this file; edit those and run the build.

   Stand-in for the browser: the database calls go to Firebase over its
   REST API as the account that runs this script (info@), and the page's
   pop-ups do nothing. */
var window = globalThis;
window.window = window;
(function () {
  function token() { return ScriptApp.getOAuthToken(); }
  function base() {
    var u = PropertiesService.getScriptProperties().getProperty('FIREBASE_DB_URL') || '';
    if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebaseio\.com|firebasedatabase\.app)\/?$/.test(u)) throw new Error('Set the FIREBASE_DB_URL script property to the league database address.');
    return u.replace(/\/$/, '');
  }
  function url(p) { return base() + '/' + String(p || '').replace(/^\/+|\/+$/g, '') + '.json?access_token=' + encodeURIComponent(token()); }
  function call(p, method, body) {
    var o = { method: method, muteHttpExceptions: true, contentType: 'application/json' };
    if (body !== undefined) o.payload = JSON.stringify(body);
    var r = UrlFetchApp.fetch(url(p), o), code = r.getResponseCode();
    if (code < 200 || code >= 300) throw new Error('Database ' + method + ' ' + p + ': ' + code + ' ' + r.getContentText().slice(0, 200));
    var t = r.getContentText();
    return t ? JSON.parse(t) : null;
  }
  window.dbGet = function (p) { return Promise.resolve().then(function () { return call(p, 'get'); }); };
  window.dbPut = function (p, v) { return Promise.resolve().then(function () { return call(p, 'put', v); }); };
  window.dbUpdate = function (u) { return Promise.resolve().then(function () { return call('', 'patch', u); }); };
  // This account can write over anything, so a new booking is saved only
  // while the block is still empty (js/field-schedule.js, saveNew).
  window.dbWritesAnywhere = true;
  window.dbCreate = function (p, v) { return Promise.resolve().then(function () {
    var r = UrlFetchApp.fetch(url(p), { method: 'put', muteHttpExceptions: true, contentType: 'application/json', headers: { 'if-match': 'null_etag' }, payload: JSON.stringify(v) }), code = r.getResponseCode();
    if (code === 412) return false;
    if (code < 200 || code >= 300) throw new Error('Database create ' + p + ': ' + code);
    return true;
  }); };
  window.escapeHtml = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.uid = function (p) { return (p || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 14); };
  window.todayIso = function () { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); };
  window.showToast = function () {};
  window.withBusyButton = function (b, fn) { return fn(); };
  window.confirmModal = function () { return Promise.resolve(false); };
  window.openInfoModal = function () {};
})();

/* ============================================================
   Field Time -- one shared booking sheet per LYBS field, so the
   teams that share a field stop scheduling it by text message.

   Starts with Fitzgerald Park Softball (8U and 10U softball share it),
   but every path is keyed by field from day one, so Marshall Park's
   two fields, McNally Park, Fitzgerald Park Baseball and the two
   T-ball fields at TC Passios Fields are a board toggle
   in Settings away, not new code.

   How booking works
   - The board sets each field's season, home game dates and count,
     practice lengths and finish times, its weekly time blocks (e.g.
     Tue 5:30-7:30, practice or game) and which teams use it (Settings).
     Settings also shows a season check: do the home games fit, and is
     there room for the weekly practices.
   - A coach taps an open block and books it for their team, as a
     practice or a home game. One booking per block: the database
     rule (database.rules.json, fieldSched/slots) only lets a coach
     CREATE a block that is empty, so two coaches tapping the same
     block at once can't both win. The page also re-reads the block
     right before booking and says who got it first.
   - A coach can drop or edit their own booking. They can't move it
     to another team themselves.
   - To get another team's block, a coach sends a request: "swap
     for one of mine" or "can we have it". Only that team's coach
     can say yes, and a yes doesn't move anything yet: it goes to the
     coordinator (the board) as "agreed" (Nathan, Dec 6: requests go
     through the softball coordinator). The coordinator's OK moves
     both blocks in one atomic update; only the board can write that
     move, so a coach can't take a block on a request alone.
   - The board can book, change or lock any block (a league game the
     coaches shouldn't move), and edit Settings.

   Telling everyone
   - fieldSched/inbox/{teamId}: a team's messages (request sent to
     you, answered, your block changed by the board). Unread count
     shows on the tab.
   - fieldSched/log/{fieldId}: "what changed" on the field, for
     everyone on it.
   - Phone alerts: requests, answers and freed-up blocks also go out
     as Web Push through functions/index.js (onFieldRequest,
     onFieldAnswer, onFieldOpened) to the same coach subscriptions the
     walk-up song alerts use (pushSubs/{teamId}/coach).

   Data (all under fieldSched/, outside teams/{teamId} because a field
   is shared by several teams -- same reason leagueEvents is):
     fields/{fieldId}              {name, site, sport, divisions, live, order}
     settings/{fieldId}            {seasonStart, seasonEnd, gameStart, gameEnd, homeGames,
                                    gameEarliest, practiceMin, practiceMax, practiceDoneEarly,
                                    practiceDoneLate, lateFrom, practicesPerWeek, gamesCount, minPractices,
                                    planTeams, blackouts[], placeholder,
                                    holds[{day: 0..6, start, end, why}],
                                   (holds: hours somebody else has the field every week, like a
                                    travel club until 4 PM on Saturdays. A block that touches one
                                    can't be booked, and coaches see who has it; the rest of the
                                    day stays open. closedDays is for the whole day.)
                                    blocks{0..6:[{start, end, kind: any|practice|game}]}}
     teams/{fieldId}/{teamId}      {name, division, color, nick}
                                   name and division are the league's (a team
                                   slot, e.g. "10U Softball team 1"); nick is
                                   the name the team's coach picks ("Pixies"),
                                   shown as "10U Softball Pixies". Only that
                                   team's coach (or the board) can set nick.
     slots/{fieldId}/{date}/{HHMM} {team, kind, oppTeam, opp, mins, note, locked, req, swap, at, by}
                                   (swap: true while the team's coach offers this practice
                                    for a swap; it stays theirs until a swap is agreed)
                                   (mins: a practice's length; it starts at the block's start.
                                    team is the home team; oppTeam is the visiting field team,
                                    picked from the home team's division; opp is free text the
                                    board can use for a team that isn't on the field)
     unavail/{teamId}              {days: {0..6: true}, dates: {YYYY-MM-DD: true}, note, confirmed}
                                   (confirmed: the coach answered the up-front question, even
                                   with "any night works", so it isn't asked again)
                                   -- nights a coach can't do ("I work late Tuesdays"). The
                                   team's coach or the board sets it; booking respects it and
                                   the shared week shows it, so other coaches see why.
     rev/{fieldId}/{date}          a count of the saves to that day, one more each time, so two
                                    people can't book overlapping times at once (saveTimes)
     nights/{date}/{teamId}        {f, t} -- the one game a team plays that night (field and
                                   block). Written in the same update as the game, and the rules
                                   only accept a game whose teams both point at it here, so a
                                   team can't be in two games on one night, on any field.
     requests/{fieldId}/{rid}      {from, to, want, give, note, st, at, by, answeredAt}
                                   st: pending -> accepted (the other coach said yes and the
                                   blocks moved; the board is told in inbox/_league), or
                                   declined / cancelled. 'agreed' (waiting on a coordinator's OK)
                                   is only left over from before Dec 16.
     inbox/{teamId}/{nid}          {text, from, field, kind, at, read}
     log/{fieldId}/{id}            {text, team, k, at}
                                   (k: book, open, offer, swap or change, so the league's
                                    alerts script can tell coaches on the field what kind of
                                    change it was; older entries have no k)
     photos/{fieldId}              a JPEG data URL of the field, no people (js/field-photos.js)
   A field team's id is its Ballclub teamId, so the coach signed in to
   that team is the coach of that field team. No player or family data
   lives anywhere in here.

   window.FieldSchedule.render(containerEl, opts)
     opts.teamId   -- the team this device is signed in to
     opts.isCoach  -- coach of opts.teamId
     opts.isBoard  -- board member (Settings, book for anyone, lock)
     opts.name     -- who is acting, for "booked by"
     opts.onBadge(n) -- optional, called with the unread message count
   ============================================================ */
(function () {
  const ROOT = 'fieldSched';
  const LEAGUE_INBOX = '_league';  // fieldSched/inbox/_league: notes to the coordinator
  const path = {
    fields: () => `${ROOT}/fields`,
    settings: f => `${ROOT}/settings/${f}`,
    teams: f => `${ROOT}/teams/${f}`,
    slots: f => `${ROOT}/slots/${f}`,
    slot: (f, key) => `${ROOT}/slots/${f}/${key}`,
    rev: (f, d) => `${ROOT}/rev/${f}/${d}`, // counts the saves to a field's day (saveTimes)
    requests: f => `${ROOT}/requests/${f}`,
    request: (f, rid) => `${ROOT}/requests/${f}/${rid}`,
    inbox: t => `${ROOT}/inbox/${t}`,
    inboxItem: (t, id) => `${ROOT}/inbox/${t}/${id}`,
    log: f => `${ROOT}/log/${f}`,
    logItem: (f, id) => `${ROOT}/log/${f}/${id}`,
    night: (d, t) => `${ROOT}/nights/${d}/${t}`,
    unavailAll: () => `${ROOT}/unavail`,
    unavail: t => `${ROOT}/unavail/${t}`,
    away: t => `${ROOT}/away/${t}`, // games that aren't on a league field
    awayGame: (t, id) => `${ROOT}/away/${t}/${id}`,
  };

  /* ---------- Starter setup ----------
     The fields are real. DEFAULT_SETTINGS holds the league's softball
     numbers for Fitzgerald (Nov 2026): 5 teams on 1 field, 6 home games
     per team between Apr 26 and Jun 4, games start 5:30 PM or later,
     practices 60-90 minutes, done by 7:15 PM early in the season and by
     8:00 PM late, at least 5 practices a week on the field.
     Lines marked CHOICE are our reading where the numbers left a gap.
     The board changes all of it on the Settings screen; nothing here
     needs a code change. Until the board saves once, the board sees a
     banner asking them to check these. */
  const DEFAULT_FIELDS = {
    // Names follow the league website's Our Facilities page (Dec 2026):
    // Fitzgerald Park, Marshall Park, McNally Park and TC Passios Fields.
    // The ids stay as they were, since saved schedules are keyed by them.
    'fitz-softball': { name: 'Fitzgerald Park Softball', site: 'Fitzgerald Park', sport: 'Softball', divisions: ['8U Softball', '10U Softball'], live: true, order: 1 },
    'marshall-upper': { name: 'Marshall Park Softball', site: 'Marshall Park', sport: 'Softball', divisions: ['12U Softball', '16U Softball'], live: false, order: 2 },
    'marshall-lower': { name: 'Marshall Park Baseball', site: 'Marshall Park', sport: 'Baseball', divisions: ['12U / Majors'], live: false, order: 3 },
    mcnally: { name: 'McNally Park', site: 'McNally Park', sport: 'Baseball', divisions: ['Minors'], live: false, order: 4 },
    'fitz-baseball': { name: 'Fitzgerald Park Baseball', site: 'Fitzgerald Park', sport: 'Baseball', divisions: ['Rookies'], live: false, order: 5 },
    // Coed T-Ball plays on two fields in the green space behind TC Passios.
    'passios-tball-1': { name: 'TC Passios Field 1', site: 'TC Passios Fields', sport: 'T-Ball', divisions: ['Coed T-Ball'], live: false, order: 6 },
    'passios-tball-2': { name: 'TC Passios Field 2', site: 'TC Passios Fields', sport: 'T-Ball', divisions: ['Coed T-Ball'], live: false, order: 7 },
  };
  // A block's kind: 'any' (practice, or a home game inside the game
  // window), 'practice' (practices only) or 'game' (home games only).
  const WEEKNIGHT = [{ start: '1730', end: '1930', kind: 'any' }]; // CHOICE -- one 2-hour block a night, so a game fits
  const DEFAULT_SETTINGS = {
    placeholder: true, // cleared the first time the board saves Settings
    seasonStart: '2027-04-05', // CHOICE -- first practice date; the numbers only gave the game dates
    seasonEnd: '2027-06-04',
    gameStart: '2027-04-26', // home games from
    gameEnd: '2027-06-04', // home games until
    homeGames: 6, // home games per team on this field; 0 = no cap
    gameEarliest: '1730', // games can't start before 5:30 PM
    practiceMin: 60, // minutes
    practiceMax: 90, // minutes
    practiceDoneEarly: '1915', // practices done by 7:15 PM early in the season
    practiceDoneLate: '2000', // and by 8:00 PM late in the season
    lateFrom: '2027-05-17', // CHOICE -- when the later finish starts (sunset passes 8 PM around then)
    minPractices: 5, // CHOICE -- read as field-wide: the field should offer at least 5 practices a week
    practicesPerWeek: 2, // CHOICE -- per team, per week (Mon-Sun), so no team takes them all; 0 = no cap
    gamesCount: false, // true: games count toward that weekly number too (T-ball)
    planTeams: 5, // teams sharing the field, for the season check until the teams are added
    blackouts: [], // dates the field is closed (YYYY-MM-DD)
    closedDays: [], // weekdays the field is closed every week (0 = Sunday), until the board clears them
    closedNote: '', // why, shown to coaches (e.g. "Town rec uses the field")
    holds: [], // hours somebody else has the field each week: {day, start, end, why}
    cbFacility: '', // the facility's name on the LYBS website (Crossbar), for its schedule upload
    cbSpace: '', // and this field's name inside that facility
    // Divisions sharing a field: by default every team books on the same
    // terms (first come, first served, inside the per-team weekly cap). The
    // board can give one division first pick until a date.
    firstPick: '', // division name, '' = nobody goes first
    firstPickUntil: '', // YYYY-MM-DD: everyone books from this date
    blocks: { // 0 = Sunday ... 6 = Saturday, times as HHMM
      0: [{ start: '1300', end: '1430', kind: 'practice' }, { start: '1430', end: '1600', kind: 'practice' }], // CHOICE
      1: WEEKNIGHT, 2: WEEKNIGHT, 3: WEEKNIGHT, 4: WEEKNIGHT, 5: WEEKNIGHT,
      6: [{ start: '0900', end: '1030', kind: 'practice' }, { start: '1030', end: '1200', kind: 'practice' }, { start: '1200', end: '1330', kind: 'practice' }], // CHOICE
    },
  };
  /* T-ball runs on its own numbers, not softball's (Nathan, Dec 25: "we're
     probably going to have to add t-ball fields into it so they could use
     it"). From the league's Coed T-Ball page, read Dec 25, 2026: weeknights
     5:00 to 7:30 PM, 40 to 50 minutes a session, two practices and/or games a
     week per team, about 8 teams, mid-April to early June, nothing on
     weekends or in April vacation week, games aren't scored.
     Lines marked PLACEHOLDER are a pick until the league says. */
  const TBALL_NIGHT = [{ start: '1700', end: '1750', kind: 'any' }, { start: '1750', end: '1840', kind: 'any' }, { start: '1840', end: '1930', kind: 'any' }]; // PLACEHOLDER -- how the 5:00-7:30 window splits
  const TBALL_SETTINGS = {
    seasonStart: '2027-04-12', // PLACEHOLDER -- "mid-April"
    seasonEnd: '2027-06-04', // PLACEHOLDER -- "early June (8 weeks)"
    gameStart: '2027-04-12', gameEnd: '2027-06-04', // a game can be any session
    homeGames: 0, // nobody counts T-ball home games
    gameEarliest: '1700',
    practiceMin: 45, practiceMax: 45,
    practiceDoneEarly: '1930', practiceDoneLate: '1930', lateFrom: '2027-04-12',
    minPractices: 8, // 4 teams on a field, twice a week
    practicesPerWeek: 2, gamesCount: true, // two a week, practices and games together
    planTeams: 4, // PLACEHOLDER -- 8 teams split over two fields
    blackouts: ['2027-04-19', '2027-04-20', '2027-04-21', '2027-04-22', '2027-04-23', '2027-05-31'], // April vacation week, Memorial Day
    closedNote: 'No T-ball in April vacation week or on Memorial Day',
    blocks: { 0: [], 1: TBALL_NIGHT, 2: TBALL_NIGHT, 3: TBALL_NIGHT, 4: TBALL_NIGHT, 5: TBALL_NIGHT, 6: [] },
  };
  // A field's starter numbers until the board saves its Settings.
  const FIELD_SETTINGS = { 'passios-tball-1': TBALL_SETTINGS, 'passios-tball-2': TBALL_SETTINGS };
  const TEAM_COLORS = ['#2E52E8', '#E8599E', '#F0C84B', '#5fd989', '#b98af0', '#FF9A5A', '#6ea8c9', '#B4BBBF'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- Pure helpers (tested in tests/field-schedule.test.js) ---------- */
  const pad = n => String(n).padStart(2, '0');
  function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }
  function dateStr(dt) { return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`; }
  function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); }
  function mondayOf(s) { const d = parseDate(s); const back = (d.getDay() + 6) % 7; return addDays(s, -back); }
  function weekDates(monday) { return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i)); }
  function fmtTime(hhmm) {
    const h = Number(hhmm.slice(0, 2)), m = hhmm.slice(2);
    return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  }
  function fmtRange(b) { return `${fmtTime(b.start)}–${fmtTime(b.end)}`; }
  function fmtDay(s) { const d = parseDate(s); return `${DAY_SHORT[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}`; }
  // "Mon Apr 6, 5:30 PM–7:30 PM". With the booking, a practice shows its
  // own length rather than the whole block.
  function fmtKey(key, settings, slot) {
    const [d, t] = key.split('/');
    const b = blocksFor(settings, d, true).find(x => x.start === t);
    if (slot && slot.kind === 'practice' && slot.mins) return `${fmtDay(d)}, ${fmtRange({ start: t, end: addMins(t, slot.mins) })}`;
    return `${fmtDay(d)}, ${b ? fmtRange(b) : fmtTime(t)}`;
  }
  function validTime(t) { return /^([01]\d|2[0-3])[0-5]\d$/.test(t); }
  function toHHMM(v) { const m = String(v || '').match(/^(\d{1,2}):(\d{2})$/); return m ? pad(m[1]) + m[2] : ''; }
  function fromHHMM(t) { return t ? `${t.slice(0, 2)}:${t.slice(2)}` : ''; }
  const toMins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
  const addMins = (t, n) => { const m = Math.min(toMins(t) + Number(n), 23 * 60 + 59); return pad(Math.floor(m / 60)) + pad(m % 60); };

  const inGameWindow = (s, date) => (!s.gameStart || date >= s.gameStart) && (!s.gameEnd || date <= s.gameEnd);
  // When practices on this date have to be done: the early or late finish.
  function practiceDoneBy(s, date) {
    const t = s.lateFrom && date >= s.lateFrom ? s.practiceDoneLate : s.practiceDoneEarly;
    return validTime(t || '') ? t : '';
  }
  // Practice lengths that fit this block on this date, 15-minute steps
  // between the shortest and longest allowed, ending by the block's end
  // and the practice finish.
  // The latest a practice in this block can end: the block's end or the
  // practice finish, whichever comes first.
  function practiceLimit(s, date, b) {
    const doneBy = practiceDoneBy(s, date);
    return doneBy && doneBy < b.end ? doneBy : b.end;
  }
  function practiceLengths(s, date, b) {
    const lo = Number(s.practiceMin) || 60, hi = Math.max(lo, Number(s.practiceMax) || lo);
    const limit = toMins(practiceLimit(s, date, b));
    const out = [];
    for (let m = lo; m <= hi; m += 15) if (toMins(b.start) + m <= limit) out.push(m);
    return out;
  }
  // What a block can hold on a date: ['practice', 'game'], one of them, or none.
  function blockKinds(s, date, b) {
    const k = b.kind || 'any', out = [];
    if (k !== 'game' && practiceLengths(s, date, b).length) out.push('practice');
    if (k !== 'practice' && inGameWindow(s, date) && (!s.gameEarliest || b.start >= s.gameEarliest)) out.push('game');
    return out;
  }

  // The bookable blocks on one date: that weekday's blocks, each with the
  // kinds it can hold that day, unless the date is outside the season or
  // blacked out, or the block can hold nothing that day. anyDate skips
  // those checks (used to label a block that already exists).
  // Weather: a small forecast icon per day, and a rainout heads-up when
  // booking. Open-Meteo through js/weather.js (free, no key); a field can
  // carry its own lat/lon, otherwise the town's. Days past the 16-day
  // forecast show nothing.
  const TOWN_SPOT = { lat: 42.59, lon: -71.72 }; // Lunenburg, MA
  function fieldWeather(field) {
    if (typeof window.weatherDaily !== 'function') return Promise.resolve({});
    const f = field || {};
    return window.weatherDaily(f.lat != null ? f.lat : TOWN_SPOT.lat, f.lon != null ? f.lon : TOWN_SPOT.lon).catch(() => ({}));
  }
  function wetDay(w) { return !!w && ((Number(w.precip) || 0) >= 60 || [65, 67, 75, 82, 95, 96, 99].includes(Number(w.code))); }
  function wxTitle(w) { return `${w.label}${w.hi != null ? `, ${w.hi}°/${w.lo}°F` : ''}${w.precip ? `, ${w.precip}% rain` : ''}`; }
  function fillWeather(el, field) {
    const spots = el.querySelectorAll('[data-wx]');
    if (!spots.length) return;
    fieldWeather(field).then(wx => spots.forEach(sp => {
      const w = wx[sp.dataset.wx];
      if (!w) return;
      sp.textContent = w.icon; sp.title = wxTitle(w); sp.setAttribute('aria-label', wxTitle(w));
      sp.classList.toggle('fsWxWet', wetDay(w));
    }));
  }
  function rainNote(el, field, date) {
    const spot = el && el.querySelector('[data-wx-note]');
    if (!spot) return;
    fieldWeather(field).then(wx => {
      const w = wx[date];
      if (!w) return;
      spot.innerHTML = wetDay(w)
        ? `<div class="fsRain">${w.icon} Heads-up: ${esc(w.label.toLowerCase())} in the forecast${w.precip ? `, ${w.precip}% chance of rain` : ''}. It could get rained out. You can still book it.</div>`
        : `<p class="helpText">${w.icon} Forecast: ${esc(wxTitle(w))}.</p>`;
    });
  }

  // A team's short code for tight spaces: "10U Blue" -> "10UB", "Rays" -> "RAY".
  // A coach-picked team name: letters, numbers, spaces and ' & . -, up to
  // 24 characters (the database rules check the same thing).
  const NICK_RE = /^[A-Za-z0-9][A-Za-z0-9 '&.-]{0,23}$/;
  const cleanNick = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // The league's team slots with the coach's name on top: name becomes
  // "10U Softball Pixies" (the slot's own name stays in slotName), and the
  // short label for the grid comes from the coach's name.
  function withNicks(teams) {
    Object.keys(teams || {}).forEach(id => {
      const t = teams[id];
      if (!t || typeof t !== 'object') return;
      const nick = cleanNick(t.nick);
      if (!nick || !NICK_RE.test(nick)) return;
      if (t.slotName == null) t.slotName = t.name || '';
      t.name = `${t.division ? t.division + ' ' : ''}${nick}`;
      const w = nick.split(' ').filter(Boolean);
      t.short = (w.length > 1 ? w.map(x => x[0]).join('').slice(0, 4) : w[0].slice(0, 5)).toUpperCase();
    });
    return teams;
  }
  function shortName(state, id) {
    const t = state.teams[id];
    if (!t) return String(id || '?').slice(0, 4);
    if (t.short) return t.short;
    // Two teams with the same initials on one field ("Rookies Black" and
    // "Rookies Blue", or T-Ball Green, Gold and Gray) show their last word
    // instead, so the week never says RB for both.
    const mine = initials(t, id), twins = Object.keys(state.teams).filter(x => x !== id && !state.teams[x].short && initials(state.teams[x], x) === mine);
    if (!twins.length) return mine;
    const last = x => {
      const w = String(state.teams[x].name || x).trim().split(/\s+/), end = w[w.length - 1].replace(/[^A-Za-z0-9]/g, '');
      return (w.length > 1 && /^\d/.test(w[0]) ? w[0] + end.slice(0, 3) : end.slice(0, 5)).toUpperCase();
    };
    return twins.some(x => last(x) === last(id)) ? mine : last(id);
  }
  function initials(t, id) {
    const w = String(t.name || id).trim().split(/\s+/);
    return (w.length > 1 && w[0].length <= 3 ? w[0] + w.slice(1).map(x => x[0]).join('') : w.length > 1 ? w.map(x => x[0]).join('') : w[0].slice(0, 3)).toUpperCase().slice(0, 5);
  }
  function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }
  function shortTime(hhmm) { const h = Number(hhmm.slice(0, 2)), m = hhmm.slice(2); return `${h % 12 || 12}${m === '00' ? '' : ':' + m}${h < 12 ? 'a' : 'p'}`; }
  // Is the whole field closed that night (a date, or a weekday every week)?
  function closedWhy(s, date) {
    if ((s.blackouts || []).includes(date)) return 'Field closed';
    if ((s.closedDays || []).map(Number).includes(parseDate(date).getDay())) return `Field closed ${DAY_LONG[parseDate(date).getDay()]}s`;
    return '';
  }
  // And why, in the board's own words. The note is kept once per field, so on
  // a single closed date it only shows when no weekday is closed too: it's
  // more likely about the weekday.
  function closedNoteFor(s, date) {
    const day = (s.closedDays || []).map(Number).includes(parseDate(date).getDay());
    return closedWhy(s, date) && (day || !(s.closedDays || []).length) ? String(s.closedNote || '').trim().replace(/\.$/, '') : '';
  }
  // The hours somebody else has the field that day.
  function holdsFor(s, date) {
    if ((s.seasonStart && date < s.seasonStart) || (s.seasonEnd && date > s.seasonEnd) || closedWhy(s, date)) return [];
    const day = parseDate(date).getDay();
    return (s.holds || []).filter(h => h.day === day).sort((a, b) => a.start.localeCompare(b.start));
  }
  const holdText = h => `${h.why || 'Someone else'} has the field ${fmtRange(h).replace(/:00/g, '')}`;
  // One day on the field, for the phone month and its day sheet: each
  // block with what's in it, whether the league closed the night, and
  // which teams' own rules rule the night out.
  function dayPlan(state, d) {
    const s = state.settings, inSeason = d >= s.seasonStart && d <= s.seasonEnd;
    const closed = inSeason ? closedWhy(s, d) : '';
    const blocks = closed ? blocksFor(Object.assign({}, s, { blackouts: [], closedDays: [] }), d) : leftBlocks(state, d);
    const items = blocks.map(b => {
      const key = `${d}/${b.start}`, slot = slotAt(state.slots, key);
      return { key, start: b.start, end: slot && slot.kind === 'practice' && slot.mins ? addMins(b.start, slot.mins) : b.end, b, slot, closed: !slot && !!closed };
    });
    flatSlots({ [d]: (state.slots || {})[d] || {} }).filter(x => !blocks.some(b => b.start === x.time)).forEach(x => {
      items.push({ key: x.key, start: x.time, end: addMins(x.time, Number(x.mins) || 60), b: { start: x.time, end: x.time }, slot: slotAt(state.slots, x.key) });
    });
    items.sort((a, b) => a.start.localeCompare(b.start));
    return { d, inSeason, closed, items, off: Object.keys(state.teams).filter(id => isOff(state.unavail, id, d)) };
  }
  function blocksFor(settings, date, anyDate) {
    const s = settings || DEFAULT_SETTINGS;
    if (!anyDate) {
      if (s.seasonStart && date < s.seasonStart) return [];
      if (s.seasonEnd && date > s.seasonEnd) return [];
      if (closedWhy(s, date)) return [];
    }
    const held = anyDate ? [] : holdsFor(s, date);
    const list = (s.blocks && s.blocks[parseDate(date).getDay()]) || [];
    return list.filter(b => b && validTime(b.start) && validTime(b.end) && b.end > b.start && !held.some(h => b.start < h.end && h.start < b.end))
      .map(b => Object.assign({}, b, { kinds: blockKinds(s, date, b) }))
      .filter(b => anyDate || b.kinds.length)
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  /* ---------- Times that overlap ----------
     A field can offer two practices a night, 5:00 and 6:30, and a game from
     5:30 (Nathan, Dec 30: "Yes, switch both" to those practice times; a game
     takes both). Each is its own block with its own start, so what's booked
     decides which of the others are left. A game that's postponed or
     cancelled leaves the field free. */
  const meets = (a, b) => a.start < b.end && b.start < a.end;
  function runsTo(s, x) { const b = blocksFor(s, x.date, true).find(y => y.start === x.time); return x.kind === 'practice' && x.mins ? addMins(x.time, Number(x.mins)) : b ? b.end : addMins(x.time, 90); }
  // The booking already on the field during these hours, or null. key: the
  // block being looked at, which doesn't count against itself.
  function runsInto(state, key, end) {
    const [d, t] = key.split('/');
    return flatSlots({ [d]: (state.slots || {})[d] || {} }).find(x => x.key !== key && !x.st && meets({ start: t, end }, { start: x.time, end: runsTo(state.settings, x) })) || null;
  }
  const intoWhy = (state, x) => `${teamName(state, x.team)} has the field ${fmtRange({ start: x.time, end: runsTo(state.settings, x) }).replace(/:00/g, '')} that day.`;
  // A day's blocks still worth showing: the booked ones, and the free ones
  // nothing booked runs into.
  function leftBlocks(state, d) { return blocksFor(state.settings, d).filter(b => slotAt(state.slots, `${d}/${b.start}`) || !runsInto(state, `${d}/${b.start}`, b.end)); }
  // The practice blocks a game block would take with it.
  function takesToo(s, d, b) { return blocksFor(s, d).filter(x => x.start !== b.start && meets(x, b) && x.kinds.includes('practice')); }

  // Does the season fit? Counts the blocks that can hold a home game
  // against the games needed, and the practice room left each week once
  // the games are spread across their blocks. Pure, for Settings.
  function seasonFit(s, teamCount) {
    const homeGames = Number(s.homeGames) || 0, min = Number(s.minPractices) || 0;
    const out = { teamCount, gamesNeeded: teamCount * homeGames, gameBlocks: 0, spare: 0, weeks: [], short: [] };
    if (!s.seasonStart || !s.seasonEnd || s.seasonEnd < s.seasonStart) return out;
    const weeks = {};
    for (let d = s.seasonStart; d <= s.seasonEnd; d = addDays(d, 1)) {
      const w = weeks[mondayOf(d)] = weeks[mondayOf(d)] || { monday: mondayOf(d), gameBlocks: 0, practiceOnly: 0, either: 0, takes: 0 };
      blocksFor(s, d).forEach(b => {
        const g = b.kinds.includes('game'), p = b.kinds.includes('practice');
        if (g) { w.gameBlocks++; out.gameBlocks++; w.takes += takesToo(s, d, b).length; }
        if (g && p) w.either++; else if (p) w.practiceOnly++;
      });
    }
    out.spare = out.gameBlocks - out.gamesNeeded;
    const share = out.gameBlocks ? Math.min(1, out.gamesNeeded / out.gameBlocks) : 0;
    out.weeks = Object.values(weeks).map(w => {
      const games = Math.round(w.gameBlocks * share);
      return Object.assign(w, { games, practice: Math.max(0, w.practiceOnly + Math.max(0, w.either - games) - (w.gameBlocks ? Math.round(games * w.takes / w.gameBlocks) : 0)) });
    });
    out.short = min ? out.weeks.filter(w => w.practice < min) : [];
    out.tight = out.spare <= 2;
    return out;
  }
  function seasonFitLines(s, teamCount) {
    const f = seasonFit(s, teamCount), lines = [];
    const window = `${fmtDay(s.gameStart || s.seasonStart)} and ${fmtDay(s.gameEnd || s.seasonEnd)}`;
    if (!f.gamesNeeded) lines.push('No home game count is set, so there’s nothing to check games against.');
    else if (f.spare < 0) lines.push(`Doesn’t fit: ${f.gamesNeeded} home games (${teamCount} teams × ${s.homeGames}) but only ${f.gameBlocks} blocks can hold a game between ${window}. Add game blocks, widen the dates or cut games.`);
    else lines.push(`${f.gamesNeeded} home games (${teamCount} teams × ${s.homeGames}) fit in ${f.gameBlocks} game blocks between ${window}, with ${f.spare} to spare for rainouts.${f.tight ? ' That’s tight: a rainout has almost nowhere to go, and the weeknights go to games, so practices land on weekends.' : ''}`);
    if (Number(s.minPractices)) {
      if (!f.short.length) lines.push(`Every week has room for at least ${s.minPractices} practices.`);
      else lines.push(`Weeks with room for fewer than ${s.minPractices} practices: ${f.short.map(w => `week of ${fmtDay(w.monday)} (${w.practice})`).join(', ')}.`);
    }
    return { fit: f, lines };
  }
  // slots tree {date: {HHMM: booking}} -> flat [{key, date, time, ...booking}]
  function flatSlots(tree) {
    const out = [];
    Object.keys(tree || {}).forEach(d => Object.keys(tree[d] || {}).forEach(t => {
      if (tree[d][t]) out.push(Object.assign({ key: `${d}/${t}`, date: d, time: t }, tree[d][t]));
    }));
    return out.sort((a, b) => a.key.localeCompare(b.key));
  }
  function slotAt(tree, key) { const [d, t] = key.split('/'); return (tree && tree[d] && tree[d][t]) || null; }
  function practiceCount(tree, team, monday) {
    const days = new Set(weekDates(monday));
    return flatSlots(tree).filter(s => s.team === team && s.kind === 'practice' && days.has(s.date)).length;
  }
  // What counts toward a team's weekly number: its practices, and on a
  // T-ball field (gamesCount) its games too, home or away.
  function weekUse(state, team, monday) {
    if (!state.settings.gamesCount) return practiceCount(state.slots, team, monday);
    const days = new Set(weekDates(monday));
    return flatSlots(state.slots).filter(s => days.has(s.date) && involves(s, team) && s.st !== 'cancelled').length;
  }
  // Why this team can't take another time that week, or ''.
  function weekFull(state, team, date) {
    const cap = Number(state.settings.practicesPerWeek) || 0;
    if (!cap || weekUse(state, team, mondayOf(date)) < cap) return '';
    return state.settings.gamesCount ? `${teamName(state, team)} already has ${plural(cap, 'time')} that week. Drop one first.`
      : `${teamName(state, team)} already has ${plural(cap, 'practice')} that week. Drop one first.`;
  }
  function gameCount(tree, team) { return flatSlots(tree).filter(s => s.team === team && s.kind === 'game' && s.st !== 'cancelled').length; }
  // The field teams in a game: the home team, then the visitor when the
  // visitor is a team on this field.
  const gameTeams = slot => (slot && slot.kind === 'game') ? [slot.team, slot.oppTeam].filter(Boolean) : [];
  const inGame = (slot, team) => gameTeams(slot).includes(team);
  const involves = (slot, team) => !!slot && (slot.team === team || inGame(slot, team));
  // Who a home team can play: the other teams on this field in its division
  // (every other team when either one has no division set).
  function opponentsFor(state, team) {
    const norm = id => ((state.teams[id] || {}).division || '').trim().toLowerCase();
    const mine = norm(team);
    return Object.keys(state.teams).filter(id => id !== team && (!mine || !norm(id) || norm(id) === mine));
  }
  // Anything else a team has on this field that night (home, away or practice).
  function teamThatNight(tree, team, date, exceptKey) {
    return flatSlots({ [date]: (tree || {})[date] || {} }).find(x => x.key !== exceptKey && involves(x, team)) || null;
  }
  function oppName(state, slot) { return slot.oppTeam ? teamName(state, slot.oppTeam) : (slot.opp || ''); }
  // "Game vs Team B" from the home side; "Away at Team A" for the visitor.
  function gameLabel(state, slot, me, plain) {
    if (!slot || slot.kind !== 'game') return 'Practice';
    const off = slot.st && !plain ? ` (${offWord(slot.st).toLowerCase()})` : '';
    if (me && slot.oppTeam === me) return `Away at ${teamName(state, slot.team)}${off}`;
    const o = oppName(state, slot);
    return `Game vs ${o || 'TBD'}${off}`;
  }

  /* ---------- One home for games (Dec 25, 2026) ----------
     A game lives here and nowhere else: LYBS Select shows it from here
     (teamGames below), so a time change is made once. Three things a plain
     booking didn't have:
       id   the game's own name, kept when it moves, so a team's pitch
            counts, notes and Going or Not going stay with it. A game booked
            before this has none: its first time and field stand in for it
            (gameId), and the id is written down when it moves.
       st   'postponed' (no new time yet) or 'cancelled'. The game stays
            where it was, crossed out, until it moves or is taken off.
       away fieldSched/away/{teamId}/{gameId}: a game that isn't on a league
            field, so nothing is booked: {date, t, opp, place, ha, note, st}.
     The database rules have to know about id, st and away before any of it
     can be saved; docs/one-home-for-games.md has them. */
  const OFF_WORDS = { postponed: 'Postponed', cancelled: 'Cancelled' };
  function offWord(st) { return OFF_WORDS[st] || ''; }
  function gameId(fieldId, key, slot) { return (slot && slot.id) || `f-${fieldId}_${key.replace('/', '_')}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80); }
  // The day a game was first set for is in its id, so a game typed into
  // LYBS Select on that day is still recognized after it moves.
  function newGameId(date) { return `g${date}-${String(newId('')).replace(/[^A-Za-z0-9]/g, '').slice(-14)}`; }
  function firstDay(id) { const m = String(id || '').match(/20\d\d-\d\d-\d\d/); return m ? m[0] : ''; }
  // nights/ index writes for blocks that change: [[key, before, after], ...].
  // Clears every team that left a game first, then points every team in a
  // game at it, so a swap of two games on one night comes out right.
  function nightUpdates(fieldId, changes) {
    const u = {};
    changes.forEach(([key, before]) => { const d = key.split('/')[0]; gameTeams(before).forEach(t => { u[path.night(d, t)] = null; }); });
    changes.forEach(([key, , after]) => { const [d, t] = key.split('/'); gameTeams(after).forEach(x => { u[path.night(d, x)] = { f: fieldId, t }; }); });
    return u;
  }
  // Would this game put either of its teams in two games on one night
  // (the rule the database enforces)? With practices too, also a practice
  // that night (what booking checks). tree is the slots as they'd be after
  // the change. '' when it's fine.
  function nightClash(state, tree, key, slot, practices) {
    const d = key.split('/')[0];
    for (const t of gameTeams(slot)) {
      const other = flatSlots({ [d]: (tree || {})[d] || {} }).find(x => x.key !== key && (inGame(x, t) || (practices && x.kind === 'practice' && x.team === t)));
      if (other) return `${teamName(state, t)} already has ${other.kind === 'game' ? 'a game' : 'a practice'} that night (${fmtKey(other.key, state.settings, other)}).`;
    }
    return '';
  }
  // Nights a team can't do, from its coach. unavail = {teamId: {days, dates, note}}.
  function isOff(unavail, team, date) {
    const u = (unavail || {})[team];
    if (!u) return false;
    return !!((u.days && u.days[parseDate(date).getDay()]) || (u.dates && u.dates[date]));
  }
  function offWhy(state, team, date) {
    const u = (state.unavail || {})[team] || {};
    const when = u.dates && u.dates[date] ? fmtDay(date) : `${DAY_LONG[parseDate(date).getDay()]}s`;
    return `${teamName(state, team)} can’t do ${when}${u.note ? ` (“${u.note}”)` : ''}.`;
  }
  function divisionOf(state, team) { return ((state.teams[team] || {}).division || '').trim(); }
  // First pick: before firstPickUntil, only the firstPick division books.
  function firstPickWhy(state, team, today) {
    const s = state.settings;
    if (!s.firstPick || !s.firstPickUntil || !today || today === '0000-00-00' || today >= s.firstPickUntil) return '';
    if (divisionOf(state, team).toLowerCase() === s.firstPick.trim().toLowerCase()) return '';
    return `${s.firstPick} picks first. Everyone else can book from ${fmtDay(s.firstPickUntil)}.`;
  }
  // Can `team` book this block as `kind` right now? {ok, why, mins}
  // mins is the practice length (the longest that fits when not given).
  function canBook(state, team, key, kind, today, mins, oppTeam) {
    const [d, t] = key.split('/'), s = state.settings;
    if (!team) return { ok: false, why: 'Pick a team first.' };
    if (!state.teams[team]) return { ok: false, why: 'That team isn’t on this field.' };
    if (d < today) return { ok: false, why: 'That date has passed.' };
    const b = blocksFor(s, d).find(x => x.start === t);
    if (!b) { const h = holdsFor(s, d).find(x => x.start <= t && t < x.end); return { ok: false, why: h ? `${holdText(h)} that day.` : 'That block isn’t open on this field.' }; }
    const held = slotAt(state.slots, key);
    if (held) return { ok: false, why: `${teamName(state, held.team)} already has it.` };
    const first = firstPickWhy(state, team, today);
    if (first) return { ok: false, why: first };
    if (isOff(state.unavail, team, d)) return { ok: false, why: offWhy(state, team, d) };
    if (kind === 'game') {
      if (!b.kinds.includes('game')) {
        if ((b.kind || 'any') === 'practice') return { ok: false, why: 'This block is for practices only.' };
        if (!inGameWindow(s, d)) return { ok: false, why: `Home games are ${fmtDay(s.gameStart)} to ${fmtDay(s.gameEnd)}.` };
        return { ok: false, why: `Games can’t start before ${fmtTime(s.gameEarliest)}.` };
      }
      const n = Number(s.homeGames) || 0;
      if (n > 0 && gameCount(state.slots, team) >= n) return { ok: false, why: `${teamName(state, team)} already has all ${n} home games booked.` };
      if (oppTeam === team) return { ok: false, why: 'A team can’t play itself.' };
      if (oppTeam && !state.teams[oppTeam]) return { ok: false, why: 'That team isn’t on this field.' };
      if (oppTeam && isOff(state.unavail, oppTeam, d)) return { ok: false, why: offWhy(state, oppTeam, d) };
      const clash = nightClash(state, state.slots, key, { team, kind: 'game', oppTeam }, true);
      if (clash) return { ok: false, why: clash };
      const full = s.gamesCount ? weekFull(state, team, d) || (oppTeam ? weekFull(state, oppTeam, d) : '') : '';
      if (full) return { ok: false, why: full };
      const on = runsInto(state, key, b.end);
      if (on) return { ok: false, why: intoWhy(state, on) };
      return { ok: true };
    }
    if (!b.kinds.includes('practice')) return { ok: false, why: (b.kind === 'game') ? 'This block is for home games only.' : `A practice here can’t be done by ${fmtTime(practiceDoneBy(s, d))}.` };
    const lens = practiceLengths(s, d, b);
    // No length asked for: the longest that's free, if any is.
    const m = mins ? Number(mins) : lens.slice().reverse().find(x => !runsInto(state, key, addMins(t, x))) || lens[lens.length - 1];
    const on = runsInto(state, key, addMins(t, m || (toMins(b.end) - toMins(t))));
    if (on) return { ok: false, why: intoWhy(state, on) };
    if (!lens.includes(m)) return { ok: false, why: `A ${m}-minute practice here would run past ${fmtTime(practiceLimit(s, d, b))}.` };
    const busy = (teamThatNight(state.slots, team, d, key) || null);
    if (busy && busy.kind === 'game') return { ok: false, why: `${teamName(state, team)} has a game that night (${fmtKey(busy.key, s, busy)}).` };
    const full = weekFull(state, team, d);
    if (full) return { ok: false, why: full };
    return { ok: true, mins: m };
  }
  // The same check for changing a booking a team already holds.
  function canChange(state, key, team, kind, mins, oppTeam) {
    const [d, t] = key.split('/'), slots = JSON.parse(JSON.stringify(state.slots || {}));
    if (slots[d]) delete slots[d][t];
    return canBook(Object.assign({}, state, { slots }), team, key, kind, '0000-00-00', mins, oppTeam);
  }
  function fieldName(fieldId) { const f = (fieldsCache || {})[fieldId]; return (f && f.name) || fieldId; }
  function teamName(state, id) { return (state.teams[id] && state.teams[id].name) || id || 'Unknown team'; }

  // Does this swap (or given time) put either team over its weekly number?
  // Only when it adds to that week: trading two times in one week is fine.
  function swapOver(state, req) {
    const cap = Number(state.settings.practicesPerWeek) || 0, want = slotAt(state.slots, req.want), give = req.give ? slotAt(state.slots, req.give) : null;
    if (!cap || !want) return null;
    const slots = JSON.parse(JSON.stringify(state.slots || {}));
    const move = (key, slot, to, from) => { const [d, t] = key.split('/'); slots[d][t] = Object.assign({}, slot, { team: to, oppTeam: slot.oppTeam === to ? from : slot.oppTeam }); };
    move(req.want, want, req.from, req.to); if (give) move(req.give, give, req.to, req.from);
    const after = Object.assign({}, state, { slots });
    const hit = [[req.from, req.want], give && [req.to, req.give]].filter(Boolean).find(([team, key]) => {
      const mo = mondayOf(key.split('/')[0]), n = weekUse(after, team, mo);
      return n > cap && n > weekUse(state, team, mo);
    });
    return hit ? { team: hit[0], why: `That would put ${teamName(state, hit[0])} over the limit of ${plural(cap, state.settings.gamesCount ? 'time' : 'practice')} that week.` } : null;
  }

  // The one atomic update that answers "yes" to a request: the wanted
  // block goes to the asking team, the offered block (a swap) goes to the
  // answering team, the request is marked accepted, and both teams hear
  // about it. Returns {updates} or {error} when a block has changed since.
  function acceptUpdates(state, fieldId, rid, req, who, now, ids, byCoordinator) {
    const want = slotAt(state.slots, req.want);
    if (!want || want.team !== req.to) return { error: 'That block has changed since the request was sent.' };
    const give = req.give ? slotAt(state.slots, req.give) : null;
    if (req.give && (!give || give.team !== req.from)) return { error: 'The block offered in trade has changed since the request was sent.' };
    // A game keeps its visitor; when the visitor is the team taking the
    // block, the two trade places (the old home team becomes the visitor).
    const moved = (old, to, from) => clean({
      team: to, kind: old.kind, mins: old.kind === 'practice' ? old.mins : null, req: rid, at: now, by: who,
      oppTeam: old.kind === 'game' ? (old.oppTeam === to ? from : old.oppTeam) : '', opp: old.kind === 'game' ? old.opp : '', id: old.kind === 'game' ? old.id : '',
    });
    const newWant = moved(want, req.from, req.to), newGive = req.give ? moved(give, req.to, req.from) : null;
    const after = JSON.parse(JSON.stringify(state.slots || {}));
    const put = (key, rec) => { const [d, t] = key.split('/'); after[d] = after[d] || {}; after[d][t] = rec; };
    put(req.want, newWant); if (req.give) put(req.give, newGive);
    const clash = nightClash(state, after, req.want, newWant) || (req.give ? nightClash(state, after, req.give, newGive) : '');
    if (clash) return { error: clash };
    // A game that was called off is back on for the team that takes it, and the field may have been booked since.
    for (const [key, rec] of [[req.want, newWant]].concat(req.give ? [[req.give, newGive]] : [])) {
      const on = runsInto(Object.assign({}, state, { slots: after }), key, endAt(state.settings, key, rec));
      if (on) return { error: intoWhy(state, on) };
    }
    const over = byCoordinator ? null : swapOver(state, req); // the board can go past it, as it can when it books
    if (over) return { error: over.why };
    const u = {};
    u[path.slot(fieldId, req.want)] = newWant;
    if (req.give) u[path.slot(fieldId, req.give)] = newGive;
    Object.assign(u, nightUpdates(fieldId, [[req.want, want, newWant]].concat(req.give ? [[req.give, give, newGive]] : [])));
    u[path.request(fieldId, rid) + '/st'] = 'accepted';
    u[path.request(fieldId, rid) + '/answeredAt'] = now;
    const what = req.give
      ? `${teamName(state, req.to)} swapped ${fmtKey(req.want, state.settings, want)} for ${fmtKey(req.give, state.settings, give)} with ${teamName(state, req.from)}.`
      : `${teamName(state, req.to)} gave ${fmtKey(req.want, state.settings, want)} to ${teamName(state, req.from)}.`;
    u[path.inboxItem(req.from, ids[0])] = { text: `${byCoordinator ? 'The coordinator OK’d it' : 'Yes'}: ${what}`, from: req.to, field: fieldId, kind: 'answer', at: now };
    // The answering team's other coaches see it too.
    u[path.inboxItem(req.to, ids[4] || `${ids[0]}t`)] = { text: `${byCoordinator ? 'The coordinator OK’d it' : 'You said yes'}: ${what}`, from: req.to, field: fieldId, kind: 'answer', read: !byCoordinator, at: now };
    u[path.logItem(fieldId, ids[1])] = { text: what, team: req.to, k: 'swap', at: now };
    // A visiting team that isn't part of the trade hears who it plays now.
    [[req.want, newWant], [req.give, newGive]].forEach(([key, rec], i) => {
      if (rec && rec.oppTeam && rec.oppTeam !== req.from && rec.oppTeam !== req.to) {
        u[path.inboxItem(rec.oppTeam, (ids[2 + i]) || `${ids[0]}v${i}`)] = { text: `Your game on ${fmtKey(key, state.settings)} is now at ${teamName(state, rec.team)}.`, from: req.to, field: fieldId, kind: 'board', at: now };
      }
    });
    return { updates: u };
  }
  // Still waiting on someone, and none of its times has already gone by.
  function reqOpen(r) {
    return !!r && (r.st === 'pending' || r.st === 'agreed') && [r.want, r.give].every(k => !k || k.split('/')[0] >= today());
  }
  function clean(o) { const out = {}; Object.keys(o).forEach(k => { if (o[k] !== '' && o[k] != null) out[k] = o[k]; }); return out; }
  function mergeSettings(saved, fieldId) {
    const start = Object.assign({}, DEFAULT_SETTINGS, FIELD_SETTINGS[fieldId] || {});
    const s = Object.assign({}, start, saved || {});
    s.blocks = Object.assign({}, start.blocks, (saved && saved.blocks) || {});
    // RTDB turns an empty array into "missing" and a dense numeric-key
    // object back into an array, so normalize both ways.
    [0, 1, 2, 3, 4, 5, 6].forEach(i => { s.blocks[i] = Array.isArray(s.blocks[i]) ? s.blocks[i] : Object.values(s.blocks[i] || {}); });
    if (saved && saved.blocks) [0, 1, 2, 3, 4, 5, 6].forEach(i => { if (!(i in saved.blocks)) s.blocks[i] = []; });
    s.blackouts = Array.isArray(s.blackouts) ? s.blackouts : Object.values(s.blackouts || {});
    s.closedDays = (Array.isArray(s.closedDays) ? s.closedDays : Object.values(s.closedDays || {})).map(Number).filter(n => n >= 0 && n <= 6);
    s.closedNote = String(s.closedNote || '');
    s.holds = Object.values(s.holds || {}).filter(h => h && validTime(h.start) && validTime(h.end) && h.end > h.start && Number(h.day) >= 0 && Number(h.day) <= 6).map(h => ({ day: Number(h.day), start: h.start, end: h.end, why: String(h.why || '').trim().slice(0, 40) }));
    s.cbFacility = String(s.cbFacility || ''); s.cbSpace = String(s.cbSpace || '');
    s.firstPick = String(s.firstPick || ''); s.firstPickUntil = String(s.firstPickUntil || '');
    ['homeGames', 'practiceMin', 'practiceMax', 'minPractices', 'practicesPerWeek', 'planTeams'].forEach(k => { s[k] = Number(s[k]) || 0; });
    // An empty list saves as nothing at all: once the board has saved, no
    // closed dates means none, not the starter ones.
    if (saved && saved.placeholder !== true && !saved.blackouts) s.blackouts = [];
    s.gamesCount = s.gamesCount === true;
    s.placeholder = !saved || saved.placeholder === true; // saved by the board = real settings
    return s;
  }

  /* ---------- Season export (board) ----------
     GameChanger's Organizations bulk schedule importer takes head-to-head
     games only, from a CSV built on its own template (Add Games > Import
     Teams' Schedule from Spreadsheet, org admins). Practices don't go in
     that way, so they come out as a separate list per team.

     GC_COLUMNS is the one place to match GameChanger's template. From
     GameChanger's help pages (League Bulk Schedule Import; Exporting
     Schedule from Sports Connect): the headers are lowercase, in this
     order, time reads like "6:00 PM", duration is whole minutes, and
     location is one column. Not confirmed there (check against the
     template's header row before the first import): the date format,
     and whether home/away must match the org's Team List names exactly.
     confirmed:false marks those. */
  const GC_COLUMNS = [
    { header: 'date', confirmed: false, note: 'Format not given on GameChanger’s pages; MM/DD/YYYY is a guess', value: g => { const [y, m, d] = g.date.split('-'); return `${m}/${d}/${y}`; } },
    { header: 'time', confirmed: true, note: 'Start time like 6:00 PM', value: g => fmtTime(g.start) },
    { header: 'home', confirmed: false, note: 'Home team. Use each team’s GameChanger name (set it on Settings > Teams) so it matches the org’s Team List', value: g => g.home },
    { header: 'away', confirmed: false, note: 'Visiting team, same naming as home', value: g => g.away },
    { header: 'location', confirmed: true, note: 'One column: the field', value: g => g.location },
    { header: 'duration', confirmed: true, note: 'Minutes, a whole number', value: g => String(g.duration) },
  ];
  // A coach's note like "=1+1" or "@coach" stays words: Excel and Sheets run
  // a cell that starts with = + - or @ unless an apostrophe comes first.
  function csvCell(v) { let t = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(t)) t = `'${t}`; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }
  function toCsv(header, rows) { return [header].concat(rows).map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
  const gcName = (state, id) => ((state.teams[id] || {}).gcName || '').trim() || teamName(state, id);
  const cbCode = (state, id) => ((state.teams[id] || {}).cbCode || '').trim();
  const cbPlace = (state, field) => ({ facility: state.settings.cbFacility || field.name, space: state.settings.cbSpace || field.name });
  // Every booking on the given fields, split into games and practices.
  // seasons = [{fieldId, field, state}]. Games with no field-team visitor
  // can't go through GameChanger's importer (no TBD opponents there), so
  // they're listed apart for the board to add by hand. A booking still
  // sitting on a night the league closed (rain) isn't being played, so it
  // goes in no file and is listed as off. So does one on a field that's
  // switched off: coaches don't see it anywhere either. away = {teamId: {id: game}}, the
  // games that aren't on a league field: they're in `elsewhere`.
  function seasonRows(seasons, away) {
    const games = [], practices = [], skipped = [], off = [], elsewhere = [];
    Object.keys(away || {}).forEach(id => Object.values(away[id] || {}).forEach(g => {
      if (!g || !g.date || !g.t) return;
      const state = (seasons.find(x => x.state.teams[id]) || {}).state, name = state ? teamName(state, id) : regName(id);
      if (OFF_WORDS[g.st]) { off.push({ st: g.st, date: g.date, start: g.t, kind: 'game', homeId: id, awayId: '', name, field: g.place || '' }); return; }
      elsewhere.push({ teamId: id, name, code: state ? cbCode(state, id) : '', date: g.date, start: g.t, opp: g.opp || '', ha: g.ha === 'home' ? 'home' : 'away', place: g.place || '', note: g.note || '' });
    }));
    seasons.forEach(({ fieldId, field, state }) => {
      flatSlots(state.slots).forEach(x => {
        if (field.live === false || x.st || closedWhy(state.settings, x.date)) {
          off.push({ dark: field.live === false, st: x.st || '', date: x.date, start: x.time, kind: x.kind, homeId: x.team, awayId: x.oppTeam || '', name: teamName(state, x.team), field: field.name });
          return;
        }
        const b = blocksFor(state.settings, x.date, true).find(k => k.start === x.time);
        if (x.kind === 'game') {
          const g = { fieldId, date: x.date, start: x.time, duration: b ? toMins(b.end) - toMins(b.start) : 120, location: field.name, homeId: x.team, awayId: x.oppTeam || '', home: gcName(state, x.team), away: x.oppTeam ? gcName(state, x.oppTeam) : (x.opp || ''), key: x.key,
            cb: cbPlace(state, field), homeCode: cbCode(state, x.team), awayCode: x.oppTeam ? cbCode(state, x.oppTeam) : '', homeName: teamName(state, x.team), awayName: x.oppTeam ? teamName(state, x.oppTeam) : (x.opp || ''), note: x.note || '' };
          if (x.oppTeam) games.push(g); else skipped.push(g);
        } else {
          const mins = Number(x.mins) || (b ? toMins(b.end) - toMins(b.start) : 60);
          practices.push({ fieldId, teamId: x.team, team: teamName(state, x.team), date: x.date, start: x.time, end: addMins(x.time, mins), mins, field: field.name, note: x.note || '', cb: cbPlace(state, field), code: cbCode(state, x.team) });
        }
      });
    });
    const order = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);
    return { games: games.sort(order), practices: practices.sort((a, b) => a.team.localeCompare(b.team) || order(a, b)), skipped: skipped.sort(order), off: off.sort(order), elsewhere: elsewhere.sort(order) };
  }
  // A team that's on no field here goes by its name in the team list.
  const regName = id => ((((window.TEAM_REGISTRY || {}).teams || {})[id] || {}).name) || id;
  // {teamId: its games off the league's fields}, for every team there is.
  async function loadAllAway(seasons) {
    const ids = [...new Set(seasons.flatMap(x => Object.keys(x.state.teams)).concat(Object.keys((window.TEAM_REGISTRY || {}).teams || {})))], out = {};
    const got = await Promise.all(ids.map(loadAway));
    ids.forEach((id, i) => { if (Object.keys(got[i]).length) out[id] = got[i]; });
    return out;
  }
  // "Not in the files: the field is closed Tue May 4 (10U Red game, ...)".
  function offText(off) {
    // The games one by one, the practices as a number: a wet spring has a
    // hundred of those, and nobody moves them from here.
    const list = xs => { const p = xs.filter(x => x.kind !== 'game').length; return xs.filter(x => x.kind === 'game').map(x => `${fmtDay(x.date)} ${fmtTime(x.start)} ${x.name} game`).concat(p ? plural(p, 'practice') : []).join('; '); };
    const lit = off.filter(x => !x.dark), shut = lit.filter(x => !x.st), st = lit.filter(x => x.st);
    const dark = off.filter(x => x.dark && x.date >= today()), n = k => dark.filter(x => x.kind === k).length;
    return [dark.length ? `Not in the files, because ${[...new Set(dark.map(x => x.field))].join(' and ')} is switched off: ${[n('game') && plural(n('game'), 'game'), n('practice') && plural(n('practice'), 'practice')].filter(Boolean).join(' and ')} still to come. Move them to another field, or switch it back on, to get them in.` : '',
      shut.length ? `Not in the files, because the field is closed that night: ${list(shut)}. Move them to another night to get them in.` : '',
      st.length ? `Not in the files, because they’re postponed or cancelled: ${list(st)}.` : ''].filter(Boolean).join(' ');
  }
  function gamesCsv(games) { return toCsv(GC_COLUMNS.map(c => c.header), games.map(g => GC_COLUMNS.map(c => c.value(g)))); }
  // Games against another town's team, here or away: GameChanger's import has
  // no way in for them, so each team adds its own from this list.
  const OTHER_HEADER = ['team', 'date', 'day', 'start', 'opponent', 'home or away', 'place', 'note'];
  function otherGames(r) {
    return r.skipped.map(g => ({ name: g.homeName, date: g.date, start: g.start, opp: g.awayName, ha: 'home', place: g.location, note: g.note })).concat(r.elsewhere)
      .sort((a, b) => a.name.localeCompare(b.name) || (a.date + a.start).localeCompare(b.date + b.start));
  }
  function otherGamesCsv(r) {
    return toCsv(OTHER_HEADER, otherGames(r).map(g => [g.name, g.date, DAY_SHORT[parseDate(g.date).getDay()], fmtTime(g.start), g.opp || 'TBD', g.ha, g.place, g.note]));
  }
  // One row per practice: what's needed to enter it in a team's own
  // GameChanger schedule by hand, one event at a time.
  const PRACTICE_HEADER = ['team', 'date', 'day', 'start', 'end', 'minutes', 'field', 'note'];
  function practicesCsv(list) {
    return toCsv(PRACTICE_HEADER, list.map(p => [p.team, p.date, DAY_SHORT[parseDate(p.date).getDay()], fmtTime(p.start), fmtTime(p.end), p.mins, p.field, p.note]));
  }

  /* The LYBS website runs on Crossbar. Its schedule upload (Dashboard >
     Scheduler > Upload, an Excel sheet) takes, per Crossbar's help pages:
     Facility, the field inside it, Date as MM/DD/YYYY, Start Time like
     8:00 PM, End Time or Duration in Minutes, teams in Team1..Team20 by
     each team's Upload Code, and an Opponent column that marks a slot as
     a game. Not on those pages: the exact header text (Crossbar asks you
     to match columns on upload), whether a .csv goes in as well as Excel,
     and whether a row with no Opponent is read as a practice. */
  const CB_HEADER = ['Facility', 'Field', 'Date', 'Start Time', 'End Time', 'Duration in Minutes', 'Team1', 'Team2', 'Opponent', 'Notes'];
  const mdy = date => { const [y, m, d] = date.split('-'); return `${m}/${d}/${y}`; };
  // One row per booking, games and practices together in date order. A game
  // that isn't on a league field has the place its coach typed, and an hour
  // and a half, the same as in the calendar file.
  function crossbarCsv(games, practices, elsewhere) {
    const rows = [];
    games.forEach(g => rows.push({ sort: g.date + g.start, r: [g.cb.facility, g.cb.space, mdy(g.date), fmtTime(g.start), fmtTime(addMins(g.start, g.duration)), g.duration, g.homeCode || g.homeName, g.awayCode || (g.awayId ? g.awayName : ''), g.awayName, `${g.homeName} vs ${g.awayName || 'TBD'}`] }));
    practices.forEach(p => rows.push({ sort: p.date + p.start, r: [p.cb.facility, p.cb.space, mdy(p.date), fmtTime(p.start), fmtTime(p.end), p.mins, p.code || p.team, '', '', `${p.team} practice${p.note ? ': ' + p.note : ''}`] }));
    (elsewhere || []).forEach(g => rows.push({ sort: g.date + g.start, r: [g.place, '', mdy(g.date), fmtTime(g.start), fmtTime(addMins(g.start, 90)), 90, g.code || g.name, '', g.opp || 'TBD', `${g.name} ${g.ha === 'home' ? 'vs' : 'at'} ${g.opp || 'TBD'}`] }));
    return toCsv(CB_HEADER, rows.sort((a, b) => a.sort.localeCompare(b.sort)).map(x => x.r));
  }
  // A team's share of the season: its home and away games, its practices.
  function forTeam(r, id) {
    return { games: r.games.filter(g => g.homeId === id || g.awayId === id), practices: r.practices.filter(p => p.teamId === id), skipped: r.skipped.filter(g => g.homeId === id), off: r.off.filter(g => g.homeId === id || g.awayId === id), elsewhere: r.elsewhere.filter(g => g.teamId === id) };
  }

  /* ---------- Bringing in a coach's schedule (board) ----------
     Two ways in, one preview: a filled-in copy of the template (CSV,
     from Excel / Numbers / Google Sheets), or a coach's own words pasted
     in ("Tues and Thurs 5:30, not Wednesdays"), read with a few simple
     rules -- no AI. Both turn into the same rows, and the board sees
     every row with a yes or the reason it can't go in before anything
     saves.
     Row: {team, date | day, start, kind: practice|game|off, mins, visitor, note} */
  const TEMPLATE_HEADER = ['team', 'date or day', 'start', 'kind', 'minutes', 'visiting team', 'note'];
  function templateCsv(state) {
    const ids = Object.keys(state.teams), a = ids[0] ? teamName(state, ids[0]) : 'Your team', b = ids[1] ? teamName(state, ids[1]) : 'Other team';
    return toCsv(TEMPLATE_HEADER, [
      [a, 'Tue', '5:30 PM', 'practice', '90', '', 'every Tuesday'],
      [a, '2027-04-10', '9:00 AM', 'practice', '90', '', 'one date'],
      [a, '2027-05-04', '5:30 PM', 'game', '', b, 'home game'],
      [a, 'Wed', '', 'off', '', '', 'coach works late'],
    ]);
  }
  function parseCsv(text) {
    const rows = [], s = String(text || '').replace(/^﻿/, '');
    let row = [], cell = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
  }
  const DAY_WORDS = [[/^sun/, 0], [/^mon/, 1], [/^tu/, 2], [/^wed/, 3], [/^th/, 4], [/^fri/, 5], [/^sat/, 6]];
  function dayOf(word) { const w = String(word || '').toLowerCase().trim(); const hit = DAY_WORDS.find(([re]) => re.test(w)); return hit ? hit[1] : -1; }
  // "5:30", "5:30 PM", "17:30", "9am", "6" -> HHMM. No am/pm: 1-7 is
  // evening, 8-11 is morning on a weekend and evening otherwise.
  function readTime(t, weekend) {
    const m = String(t || '').toLowerCase().match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/);
    if (!m) return '';
    let h = Number(m[1]); const min = m[2] || '00', ap = m[3] ? m[3][0] : '';
    if (h > 23 || Number(min) > 59) return '';
    if (ap === 'p' && h < 12) h += 12;
    else if (ap === 'a' && h === 12) h = 0;
    else if (!ap && h >= 1 && h <= 7) h += 12;
    else if (!ap && h >= 8 && h <= 11 && !weekend) h += 12;
    return pad(h) + min;
  }
  // However a coach writes it: "T-Ball", "tball", "Tee ball".
  const plainTball = v => String(v || '').trim().toLowerCase().replace(/\bt(?:ee)?[\s-]*ball\b/g, 'tball');
  function findTeam(state, word) {
    const w = plainTball(word);
    if (!w) return '';
    return Object.keys(state.teams).find(id => id === w || plainTball(teamName(state, id)) === w || (state.teams[id].gcName || '').toLowerCase() === w) || '';
  }
  // Template rows (first row is the header) -> import rows, with a
  // problem noted on any row it couldn't read.
  function rowsFromTemplate(state, table) {
    const body = table.length && /team/i.test(table[0][0] || '') ? table.slice(1) : table;
    return body.map((r, i) => {
      const [teamW, when, start, kindW, minsW, visW, note] = r;
      const out = { line: i + 2, team: findTeam(state, teamW), kind: String(kindW || 'practice').toLowerCase().trim() || 'practice', note: note || '' };
      if (!out.team) out.problem = `No team called “${teamW || ''}” on this field.`;
      if (/^\d{4}-\d{2}-\d{2}$/.test(when || '')) out.date = when;
      else if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(when || '')) { const [m, d, y] = when.split('/'); out.date = `${y.length === 2 ? '20' + y : y}-${pad(m)}-${pad(d)}`; }
      else if (dayOf(when) >= 0) out.day = dayOf(when);
      else out.problem = out.problem || `Can’t read the date or day “${when || ''}”.`;
      if (!/^(practice|game|off)$/.test(out.kind)) out.problem = out.problem || `Kind should be practice, game or off, not “${kindW}”.`;
      if (out.kind !== 'off') {
        const weekend = out.day === 0 || out.day === 6 || (out.date && [0, 6].includes(parseDate(out.date).getDay()));
        out.start = readTime(start, weekend);
        if (!out.start) out.problem = out.problem || `Can’t read the start time “${start || ''}”.`;
      }
      if (minsW) out.mins = Number(minsW) || 0;
      if (out.kind === 'game') { out.visitor = findTeam(state, visW); if (visW && !out.visitor) out.problem = out.problem || `No team called “${visW}” on this field.`; }
      return out;
    });
  }
  // A coach's own words -> rows for one team. Each sentence (or "but"
  // part) is read alone; from a "not / no / can't / except / off" on, its
  // days are nights off. Before that, its days get the time it names.
  const DAY_TOKEN = /^(sun|sundays?|mon|mondays?|tue|tues|tuesdays?|wed|weds|wednesdays?|thu|thur|thurs|thursdays?|fri|fridays?|sat|saturdays?)$/;
  const NO_WORD = /\b(not|no|can't|can’t|cannot|except|off|unavailable|never|won't|won’t)\b/;
  function daysIn(text) {
    const out = [];
    (text.match(/[a-z]+/g) || []).forEach(w => {
      if (/^(weeknights?|weekdays?)$/.test(w)) out.push(1, 2, 3, 4, 5);
      else if (/^weekends?$/.test(w)) out.push(0, 6);
      else if (DAY_TOKEN.test(w)) out.push(dayOf(w));
    });
    return Array.from(new Set(out));
  }
  // Dates in a coach's words: "4/10", "4/10/27", "April 10", "Apr 10th".
  // No year: the season's year. [{date, at}] in the order written.
  const MONTH_WORDS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function datesIn(text, year) {
    const out = [], re = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/g;
    let m;
    while ((m = re.exec(text))) {
      let y = year, mo, d;
      if (m[1]) { mo = Number(m[1]); d = Number(m[2]); if (m[3]) y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); }
      else { mo = MONTH_WORDS.indexOf(m[4].slice(0, 3)) + 1; d = Number(m[5]); }
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) out.push({ date: `${y}-${pad(mo)}-${pad(d)}`, at: m.index, len: m[0].length });
    }
    return out;
  }
  function rowsFromText(state, team, text) {
    const out = [];
    const year = Number(String((state.settings && state.settings.seasonStart) || window.todayIso()).slice(0, 4));
    String(text || '').toLowerCase().split(/[;\n!]|\.(?!\d)|\bbut\b/).forEach(part => {
      const m = part.match(NO_WORD);
      let yes = m ? part.slice(0, m.index) : part, no = m ? part.slice(m.index) : '';
      // "Mondays no good": a no after the days, with no time, is all no.
      if (m && !/\d/.test(yes)) { no = part; yes = ''; }
      // Dates first: a dated part is about those dates, not every week.
      const offDates = datesIn(no, year), yesDates = datesIn(yes, year);
      offDates.forEach(x => out.push({ team, date: x.date, kind: 'off', note: 'from the coach’s note' }));
      let yesText = yes;
      yesDates.slice().reverse().forEach(x => { yesText = yesText.slice(0, x.at) + ' '.repeat(x.len) + yesText.slice(x.at + x.len); });
      const noText = offDates.length ? '' : no;
      const offDays = daysIn(noText);
      offDays.forEach(d => out.push({ team, day: d, kind: 'off', note: 'from the coach’s note' }));
      const days = yesDates.length ? [] : daysIn(yesText).filter(d => !offDays.includes(d)); // weeknights except Fri
      if (!days.length && !yesDates.length) return;
      const minsM = yesText.match(/(\d{2,3})\s*(min|mins|minutes)\b/) || (/(hour and a half|1\.5 ?(h|hours?)|90 ?min)/.test(yesText) ? [0, '90'] : (/\b(an hour|1 hour|one hour)\b/.test(yesText) ? [0, '60'] : null));
      const tm = yesText.replace(/(\d{2,3})\s*(min|mins|minutes)\b/g, '').replace(/1\.5 ?(h|hours?)/g, '').match(/\b\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)?/);
      const kind = /\bgames?\b/.test(yesText) ? 'game' : 'practice';
      // "5:30 to 7" / "5:30-7:00": the end time gives the length.
      const endM = !minsM && tm ? yesText.slice(yesText.indexOf(tm[0]) + tm[0].length).match(/^\s*(?:to|until|till|-|–)\s*(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)/) : null;
      const lenFor = wk => {
        if (minsM) return Number(minsM[1]);
        if (!endM) return 0;
        const a = readTime(tm[0], wk), b = readTime(endM[1], wk);
        const mins = a && b ? (Number(b.slice(0, 2)) * 60 + Number(b.slice(2))) - (Number(a.slice(0, 2)) * 60 + Number(a.slice(2))) : 0;
        return mins > 0 && mins <= 180 ? mins : 0;
      };
      yesDates.forEach(x => {
        const wk = [0, 6].includes(parseDate(x.date).getDay());
        const row = { team, date: x.date, kind, start: tm ? readTime(tm[0], wk) : '', note: 'from the coach’s note' };
        if (lenFor(wk)) row.mins = lenFor(wk);
        if (!row.start) row.problem = `No time given for ${fmtDay(x.date)}.`;
        out.push(row);
      });
      days.forEach(d => {
        const row = { team, day: d, kind, start: tm ? readTime(tm[0], d === 0 || d === 6) : '', note: 'from the coach’s note' };
        if (lenFor(d === 0 || d === 6)) row.mins = lenFor(d === 0 || d === 6);
        if (!row.start) row.problem = `No time given for ${DAY_LONG[d]}s.`;
        out.push(row);
      });
    });
    return out;
  }
  // Rows -> what would happen, block by block, checked in order against
  // the field as it would be after the rows above it. "day" rows repeat
  // every week from `from` to the season end. Off rows set nights off.
  function planImport(state, rows, from) {
    const s = state.settings, tree = JSON.parse(JSON.stringify(state.slots || {}));
    const unavail = JSON.parse(JSON.stringify(state.unavail || {}));
    const sim = Object.assign({}, state, { slots: tree, unavail });
    const plan = [];
    rows.filter(r => r.kind === 'off' && !r.problem && r.team).forEach(r => {
      const u = unavail[r.team] = unavail[r.team] || {};
      if (r.date) { u.dates = u.dates || {}; u.dates[r.date] = true; } else { u.days = u.days || {}; u.days[r.day] = true; }
      plan.push({ row: r, off: true, ok: true, text: `${teamName(state, r.team)}: can’t do ${r.date ? fmtDay(r.date) : DAY_LONG[r.day] + 's'}` });
    });
    rows.filter(r => r.kind !== 'off').forEach(r => {
      if (!r.problem && r.kind === 'game' && !r.visitor) r = Object.assign({}, r, { problem: 'A game needs a visiting team from this field.' });
      if (r.problem) { plan.push({ row: r, ok: false, why: r.problem, text: r.line ? `Line ${r.line}` : `${teamName(state, r.team)} ${r.day >= 0 ? DAY_LONG[r.day] + 's' : ''}` }); return; }
      const dates = [];
      if (r.date) dates.push(r.date);
      else for (let d = (from > s.seasonStart ? from : s.seasonStart); d <= s.seasonEnd; d = addDays(d, 1)) if (parseDate(d).getDay() === r.day) dates.push(d);
      if (!dates.length) plan.push({ row: r, ok: false, why: 'No dates in the season match.', text: `${teamName(state, r.team)} ${DAY_LONG[r.day]}s` });
      dates.forEach(d => {
        const blocks = blocksFor(s, d, true);
        const b = blocks.find(x => x.start === r.start) || blocks.find(x => x.start <= r.start && r.start < x.end);
        const label = `${teamName(state, r.team)} · ${fmtDay(d)} ${fmtTime(r.start)} · ${r.kind === 'game' ? 'home game' + (r.visitor ? ' vs ' + teamName(state, r.visitor) : '') : 'practice'}`;
        if (!b) { plan.push({ row: r, date: d, ok: false, why: 'No field block at that time.', text: label }); return; }
        // Field time is booked by block: a time inside a block isn't a booking at that time.
        if (b.start !== r.start) { plan.push({ row: r, date: d, ok: false, why: `The field’s block starts at ${fmtTime(b.start)}, not ${fmtTime(r.start)}. Change the time to book it.`, text: label }); return; }
        // A weekly practice doesn't take a block home games need: once games
        // start, it repeats only on practice-only blocks (a dated row can).
        if (r.day != null && r.day >= 0 && r.kind === 'practice' && blocks.some(x => x.kinds.includes('game') && meets(x, b)) && Number(s.homeGames) && (!s.gameStart || d >= s.gameStart)) { plan.push({ row: r, date: d, ok: false, why: 'Kept for home games. Book this one by date if it’s really needed.', text: label, quiet: true }); return; }
        const key = `${d}/${b.start}`;
        const check = canBook(sim, r.team, key, r.kind, from, r.mins, r.visitor);
        if (!check.ok) { plan.push({ row: r, key, ok: false, why: check.why, text: label }); return; }
        const rec = clean({ team: r.team, kind: r.kind, oppTeam: r.kind === 'game' ? r.visitor : '', mins: r.kind === 'practice' ? check.mins : null, note: (r.note || '').slice(0, 120) });
        const [dd, tt] = key.split('/'); tree[dd] = tree[dd] || {}; tree[dd][tt] = rec;
        plan.push({ row: r, key, rec, ok: true, text: label + (b.start !== r.start ? ` (block starts ${fmtTime(b.start)})` : '') });
      });
    });
    return plan;
  }

  /* ---------- Data ---------- */
  const cache = {}; // fieldId -> state
  let fieldsCache = null;
  async function loadFields() {
    const saved = await window.dbGet(path.fields());
    const merged = {};
    Object.keys(DEFAULT_FIELDS).forEach(id => { merged[id] = Object.assign({}, DEFAULT_FIELDS[id], (saved || {})[id] || {}); });
    Object.keys(saved || {}).forEach(id => { if (!merged[id]) merged[id] = saved[id]; });
    fieldsCache = merged;
    return merged;
  }
  async function loadField(fieldId) {
    const [settings, teams, slots, requests, log, unavail] = await Promise.all([
      window.dbGet(path.settings(fieldId)), window.dbGet(path.teams(fieldId)), window.dbGet(path.slots(fieldId)),
      window.dbGet(path.requests(fieldId)), window.dbGet(path.log(fieldId)), window.dbGet(path.unavailAll()).catch(() => null),
    ]);
    const state = { settings: mergeSettings(settings, fieldId), teams: withNicks(teams || {}), slots: slots || {}, requests: requests || {}, log: log || {}, unavail: unavail || {} };
    cache[fieldId] = state;
    return state;
  }
  async function loadInbox(teamId) {
    if (!teamId) return {};
    try { return (await window.dbGet(path.inbox(teamId))) || {}; } catch (e) { return {}; }
  }
  const nowStamp = () => Date.now();
  const newId = p => window.uid(p);

  /* ---------- Render ---------- */
  const esc = s => window.escapeHtml(s == null ? '' : String(s));
  let view = { fieldId: 'fitz-softball', monday: null, panel: 'week', actAs: null };

  async function render(el, opts) {
    opts = opts || {};
    el.innerHTML = '<div class="emptyState">Loading&hellip;</div>';
    const fields = await loadFields();
    // A coach sees just the field their team plays on.
    if (opts.isCoach && opts.teamId && !opts.isBoard && view.coachFor !== opts.teamId) {
      view.coachFor = opts.teamId;
      const live = Object.keys(fields).filter(id => fields[id].live);
      const teamsOn = await Promise.all(live.map(id => window.dbGet(path.teams(id)).catch(() => null)));
      const home = live.find((id, i) => teamsOn[i] && teamsOn[i][opts.teamId]);
      if (home && home !== view.fieldId) { view.fieldId = home; view.monday = null; }
    }
    if (!fields[view.fieldId] || (!fields[view.fieldId].live && !opts.isBoard)) {
      view.fieldId = Object.keys(fields).find(id => fields[id].live) || 'fitz-softball';
    }
    const state = await loadField(view.fieldId);
    const inbox = await loadInbox(myTeam(state, opts));
    draw(el, opts, fields, state, inbox);
  }

  // The field team this device acts as: its own team when it's a coach of
  // a team on this field; the board can act as any team on the field.
  function myTeam(state, opts) {
    if (opts.isBoard && view.actAs && state.teams[view.actAs]) return view.actAs;
    if (opts.isCoach && opts.teamId && state.teams[opts.teamId]) return opts.teamId;
    return null;
  }
  function today() { return window.todayIso(); }

  function draw(el, opts, fields, state, inbox) {
    const fieldId = view.fieldId, field = fields[fieldId], s = state.settings;
    const me = myTeam(state, opts);
    if (!view.monday) {
      const t = today();
      view.monday = mondayOf(t < s.seasonStart ? s.seasonStart : (t > s.seasonEnd ? s.seasonEnd : t));
    }
    const unread = Object.values(inbox).filter(n => n && !n.read).length;
    if (opts.onBadge) opts.onBadge(unread);
    const pending = Object.entries(state.requests).filter(([, r]) => reqOpen(r) && r.st === 'pending');
    const incoming = me ? pending.filter(([, r]) => r.to === me) : [];
    const outgoing = me ? pending.filter(([, r]) => r.from === me) : [];
    // Both coaches said yes; waiting on the coordinator (the board).
    const agreed = Object.entries(state.requests).filter(([, r]) => reqOpen(r) && r.st === 'agreed');
    const myAgreed = me ? agreed.filter(([, r]) => r.from === me || r.to === me) : [];
    const toApprove = opts.isBoard ? agreed : [];
    const reqWhat = r => r.give ? `${esc(teamName(state, r.from))}’s <b>${esc(fmtKey(r.give, s, slotAt(state.slots, r.give)))}</b> for ${esc(teamName(state, r.to))}’s <b>${esc(fmtKey(r.want, s, slotAt(state.slots, r.want)))}</b>`
      : `${esc(teamName(state, r.to))}’s <b>${esc(fmtKey(r.want, s, slotAt(state.slots, r.want)))}</b> to ${esc(teamName(state, r.from))}`;

    const fieldChips = me && !opts.isBoard ? '' : Object.keys(fields).sort((a, b) => (fields[a].order || 99) - (fields[b].order || 99))
      .filter(id => fields[id].live || opts.isBoard)
      .map(id => `<button class="fsChip ${id === fieldId ? 'fsChipOn' : ''}" data-field="${esc(id)}">${esc(fields[id].name)}${fields[id].live ? '' : ' <span class="fsSoon">off</span>'}</button>`).join('');
    const comingSoon = Object.values(fields).filter(f => !f.live).map(f => f.name);

    const teamIds = Object.keys(state.teams);
    teamIds.forEach((id, i) => { if (!state.teams[id].color) state.teams[id].color = TEAM_COLORS[i % TEAM_COLORS.length]; });
    const legend = teamIds.length
      ? teamIds.map(id => `<span class="fsLegend"><span class="fsDot" style="background:${esc(state.teams[id].color)}"></span>${esc(state.teams[id].name)}${id === me ? ' (you)' : ''}</span>`).join('')
      : '<span class="helpText">No teams on this field yet.' + (opts.isBoard ? ' Add them in Settings.' : ' The board adds them.') + '</span>';

    const cap = Number(s.practicesPerWeek) || 0;
    const myCount = me ? weekUse(state, me, view.monday) : 0;

    let html = `
      <div class="fsHead">
        <div class="fsFieldRow">${fieldChips}</div>
        ${s.placeholder && opts.isBoard ? `<div class="fsBanner">Starter settings from ${FIELD_SETTINGS[fieldId] ? 'the league’s Coed T-Ball page' : 'the league’s softball numbers'}. Check them, and the season check, in Settings, then save once.</div>` : ''}
        ${firstPickWhy(state, '', today()) ? `<div class="fsBanner">${esc(s.firstPick)} picks first on this field until ${esc(fmtDay(s.firstPickUntil))}. Everyone else books from then.</div>` : ''}
        ${!field.live ? '<div class="fsBanner">This field is off. Coaches can’t see it until the board turns it on in Settings.</div>' : ''}
        <div class="fsToolbar">
          ${opts.isBoard ? `<label class="fsActAs">Acting as <select data-act-as><option value="">Board (any team)</option>${teamIds.map(id => `<option value="${esc(id)}" ${id === view.actAs ? 'selected' : ''}>${esc(state.teams[id].name)}</option>`).join('')}</select></label>` : ''}
          <button class="btn btnSmall btnGhost" data-panel="week" ${view.panel === 'week' ? 'aria-pressed="true"' : ''}>Week</button>
          <button class="btn btnSmall btnGhost" data-panel="mine" ${view.panel === 'mine' ? 'aria-pressed="true"' : ''}>${me ? 'My bookings' : 'All bookings'}</button>
          ${me ? `<button class="btn btnSmall btnGhost" data-panel="inbox">Messages${unread ? ` <span class="fsCount">${unread}</span>` : ''}</button>` : ''}
          ${me ? '<button class="btn btnSmall btnGhost" data-panel="off">Nights we can’t do</button>' : ''}
          <button class="btn btnSmall btnGhost" data-panel="log">What changed</button>
          ${opts.isBoard ? '<button class="btn btnSmall btnGhost" data-panel="settings">Settings</button>' : ''}
          ${opts.isBoard ? '<button class="btn btnSmall btnGhost" data-panel="import">Bring in a schedule</button>' : ''}
          ${opts.isBoard ? '<button class="btn btnSmall btnGhost" data-panel="export">Season export</button>' : ''}
        </div>
        <div class="fsLegendRow">${legend}</div>
      </div>`;

    if (toApprove.length) {
      html += `<div class="detailCard fsReqCard" data-approve-card><div class="sectionLabel">Swaps waiting for your OK</div>
        <p class="helpText">Both coaches said yes. Nothing moves until you OK it.</p>
        ${toApprove.map(([rid, r]) => `<div class="fsReq">
          <div>${r.give ? 'Swap ' : 'Give '}${reqWhat(r)}${r.why && SWAP_WHY[r.why] ? `<div class="helpText">Why: ${esc(SWAP_WHY[r.why])}</div>` : ''}${r.note ? `<div class="helpText">“${esc(r.note)}”</div>` : ''}</div>
          <div class="fsReqBtns"><button class="btn btnSmall" data-approve="${esc(rid)}">OK it</button><button class="btn btnSmall btnGhost" data-turn-down="${esc(rid)}">Turn down</button></div>
        </div>`).join('')}
      </div>`;
    }
    if (incoming.length || outgoing.length || myAgreed.length) {
      html += `<div class="detailCard fsReqCard"><div class="sectionLabel">Requests</div>
        ${incoming.length ? '<p class="helpText">Say yes and the times move right away. The league board gets told.</p>' : ''}
        ${incoming.map(([rid, r]) => `<div class="fsReq">
          <div><b>${esc(teamName(state, r.from))}</b> ${r.give ? `wants to swap their <b>${esc(fmtKey(r.give, s, slotAt(state.slots, r.give)))}</b> for your <b>${esc(fmtKey(r.want, s, slotAt(state.slots, r.want)))}</b>` : `asks for your <b>${esc(fmtKey(r.want, s, slotAt(state.slots, r.want)))}</b>`}${r.why && SWAP_WHY[r.why] ? `<div class="helpText">Why: ${esc(SWAP_WHY[r.why])}</div>` : ''}${r.note ? `<div class="helpText">“${esc(r.note)}”</div>` : ''}</div>
          <div class="fsReqBtns"><button class="btn btnSmall" data-accept="${esc(rid)}">${r.give ? 'Yes, swap' : 'Yes, give it'}</button><button class="btn btnSmall btnGhost" data-decline="${esc(rid)}">No thanks</button></div>
        </div>`).join('')}
        ${outgoing.map(([rid, r]) => `<div class="fsReq">
          <div>Waiting on <b>${esc(teamName(state, r.to))}</b> for <b>${esc(fmtKey(r.want, s, slotAt(state.slots, r.want)))}</b>${r.give ? ` (swap for your ${esc(fmtKey(r.give, s, slotAt(state.slots, r.give)))})` : ''}</div>
          <div class="fsReqBtns"><button class="btn btnSmall btnGhost" data-withdraw="${esc(rid)}">Cancel request</button></div>
        </div>`).join('')}
        ${myAgreed.map(([rid, r]) => `<div class="fsReq">
          <div>Both coaches said yes: ${r.give ? 'swap ' : ''}${reqWhat(r)}. <b>Waiting on the coordinator’s OK.</b></div>
          ${r.from === me ? `<div class="fsReqBtns"><button class="btn btnSmall btnGhost" data-withdraw="${esc(rid)}">Cancel request</button></div>` : ''}
        </div>`).join('')}
      </div>`;
    }

    // Before a coach books anything: the nights they can't coach, asked
    // once (Nathan, Dec 6: "so there's leniency"). Answered = a saved
    // unavail record, even "any night works" ({confirmed: true}).
    if (view.panel === 'week' && me && !(state.unavail || {})[me]) html += offHtml(state, me, true);
    if (view.panel === 'week') html += weekHtml(state, me, opts, cap, myCount);
    else if (view.panel === 'mine') html += mineHtml(state, me);
    else if (view.panel === 'inbox') html += inboxHtml(inbox);
    else if (view.panel === 'log') html += logHtml(state);
    else if (view.panel === 'settings' && opts.isBoard) html += settingsHtml(fields, state);
    else if (view.panel === 'off' && me) html += offHtml(state, me);
    else if (view.panel === 'import' && opts.isBoard) html += importHtml(state);
    else if (view.panel === 'export' && opts.isBoard) html += '<div data-export-slot><div class="emptyState">Loading the season&hellip;</div></div>';

    if (comingSoon.length && !opts.isBoard && !me) html += `<p class="helpText fsFoot">Coming to Field Time later: ${esc(comingSoon.join(', '))}.</p>`;
    el.innerHTML = html;
    wire(el, opts, fields, state, inbox, me);
    fillWeather(el, field);
  }

  function weekHtml(state, me, opts, cap, myCount) {
    const s = state.settings, t = today();
    const days = weekDates(view.monday);
    // A calendar grid: days across the top, the field's time blocks down
    // the side, each booking in its slot. Sideways scroll on a phone.
    const cols = days.map(d => {
      const closed = d >= s.seasonStart && d <= s.seasonEnd ? closedWhy(s, d) : '';
      const blocks = closed ? blocksFor(Object.assign({}, s, { blackouts: [], closedDays: [] }), d) : leftBlocks(state, d);
      const extra = flatSlots({ [d]: (state.slots[d] || {}) }).filter(x => !blocks.some(b => b.start === x.time)); // booked before a block time changed
      const cells = {};
      blocks.forEach(b => { const slot = slotAt(state.slots, `${d}/${b.start}`); cells[b.start] = { b, slot, closed: !slot && closed }; });
      extra.forEach(x => { cells[x.time] = { b: { start: x.time, end: x.time }, slot: x }; });
      const why = Object.keys(cells).length ? '' : ((s.blackouts || []).includes(d) ? 'Field closed' : (d < s.seasonStart || d > s.seasonEnd ? 'Outside the season' : 'No field time'));
      const off = Object.keys(state.teams).filter(id => isOff(state.unavail, id, d));
      return { d, cells, why, off, closed };
    });
    const times = Array.from(new Set([].concat(...cols.map(c => Object.keys(c.cells))))).sort();
    // Each cell stacks a short team code and what it is, so all 7 days fit a
    // phone; wider screens show the full names. Tap a block for everything.
    const both = (short, full) => `<span class="fsShort">${short}</span><span class="fsFull">${full}</span>`;
    const cellHtml = (d, c) => {
      if (!c) return '<div class="fsCalCell fsCalNone"></div>';
      const { b, slot } = c, key = `${d}/${b.start}`, past = d < t;
      const label = slot && slot.kind === 'practice' && slot.mins ? fmtRange({ start: b.start, end: addMins(b.start, slot.mins) }) : (b.end === b.start ? fmtTime(b.start) : fmtRange(b));
      if (c.closed) return `<div class="fsCalCell"><div class="fsBlock fsClosed" aria-label="${esc(`${fmtDay(d)} ${label}: ${c.closed}`)}">${both('✕', 'Closed')}</div></div>`;
      const meOff = !slot && me && isOff(state.unavail, me, d);
      const openAs = b.kinds && b.kinds.length === 1 ? (b.kinds[0] === 'game' ? 'Open · games' : 'Open · practice') : 'Open';
      const othersOff = !slot && !meOff ? Object.keys(state.teams).filter(id => id !== me && isOff(state.unavail, id, d)) : [];
      if (!slot) return `<div class="fsCalCell"><button class="fsBlock fsOpen ${meOff ? 'fsYouOff' : ''}" data-key="${esc(key)}" ${past ? 'disabled' : ''} aria-label="${esc(`${fmtDay(d)} ${label}: ${meOff ? 'you can’t do this night' : openAs}`)}">${past ? '—' : (meOff ? both('Off', 'You’re off') : both('Open', esc(openAs)))}${othersOff.length && !past ? `<span class="fsLikely" title="${esc(othersOff.map(id => teamName(state, id)).join(', '))} can’t do this night">${both('•', `${esc(othersOff.map(id => teamName(state, id)).join(', '))} off`)}</span>` : ''}<span class="fsFull fsTime">${esc(label)}</span></button></div>`;
      const team = state.teams[slot.team] || { name: slot.team, color: '#7E8284' };
      const mine = involves(slot, me), what = gameLabel(state, slot, me);
      const kindShort = slot.kind === 'game' ? (me && slot.oppTeam === me ? 'Away' : 'Game') : 'Prac';
      return `<div class="fsCalCell"><button class="fsBlock ${mine ? 'fsMine' : 'fsTaken'}" data-key="${esc(key)}" style="--fs-team:${esc(team.color)}" aria-label="${esc(`${fmtDay(d)} ${label}: ${team.name}, ${what}`)}"><span class="fsWho">${both(esc(shortName(state, slot.team)), esc(team.name))}${slot.locked ? ' \u{1F512}' : ''}</span><span class="fsWhat">${both(kindShort, esc(what))}</span><span class="fsFull fsTime">${esc(label)}</span></button></div>`;
    };
    const head = cols.map(c => {
      const dt = parseDate(c.d);
      return `<div class="fsCalHead ${c.d === t ? 'fsToday' : ''} ${c.why || c.closed ? 'fsCalDim' : ''} ${c.closed ? 'fsHeadClosed' : ''} ${c.off.length && !c.closed ? 'fsHeadOff' : ''}"><div class="fsDayName">${DAY_SHORT[dt.getDay()]}</div><div class="fsDayNum">${dt.getDate()}</div><span class="fsWx" data-wx="${c.d}"></span></div>`;
    }).join('');
    // What's off this week, in words under the grid.
    const offLines = [];
    const closedDays = cols.filter(c => c.closed);
    if (closedDays.length) offLines.push(`<div><span class="fsTag fsTagClosed">Field closed</span> ${closedDays.map(c => esc(DAY_SHORT[parseDate(c.d).getDay()])).join(', ')}${s.closedNote ? ` · ${esc(s.closedNote)}` : ''}. Set by the league; nobody can book until it’s cleared.</div>`);
    cols.forEach(c => (c.d >= s.seasonStart && c.d <= s.seasonEnd ? holdsFor(s, c.d) : []).forEach(h => offLines.push(`<div><span class="fsTag fsTagClosed">${esc(DAY_SHORT[parseDate(c.d).getDay()])}</span> ${esc(holdText(h))}.</div>`)));
    const offBy = {};
    cols.filter(c => !c.closed && !c.why).forEach(c => c.off.forEach(id => { (offBy[id] = offBy[id] || []).push(DAY_SHORT[parseDate(c.d).getDay()]); }));
    Object.keys(offBy).forEach(id => offLines.push(`<div><span class="fsTag fsTagOff">Can’t do</span> ${esc(teamName(state, id))}${id === me ? ' (you)' : ''}: ${offBy[id].join(', ')}. ${id === me ? 'Your team’s rule; the field stays open for others.' : 'Their own rule, so those nights are more likely open (• on the week).'}</div>`));
    const offKey = offLines.length ? `<div class="fsCalKey helpText">${offLines.join('')}</div>` : '';
    const body = times.map(tm => `<div class="fsCalTime">${esc(shortTime(tm))}</div>${cols.map(c => cellHtml(c.d, c.cells[tm])).join('')}`).join('');
    const rows = `<div class="fsCal"><div class="fsCalGrid"><div class="fsCalTime fsCalCorner"></div>${head}${body}</div></div>${offKey}${times.length ? '' : '<div class="emptyState">No field time this week.</div>'}`;
    return `
      <div class="fsWeekNav">
        <button class="calNavBtn" data-week="-1" aria-label="Previous week">‹</button>
        <div class="fsWeekLabel">Week of ${esc(fmtDay(view.monday))}</div>
        <button class="calNavBtn" data-week="1" aria-label="Next week">›</button>
      </div>
      ${me ? `<div class="helpText fsCap">${esc(teamName(state, me))}: ${cap ? `${myCount} of ${cap} ${s.gamesCount ? 'times' : 'practices'} this week` : `${plural(myCount, s.gamesCount ? 'time' : 'practice')} this week`}${s.homeGames ? ` · ${gameCount(state.slots, me)} of ${s.homeGames} home games booked` : ''}.</div>` : ''}
      ${!me && !opts.isBoard ? '<div class="helpText fsCap">Coaches of the teams on this field can book here. Everyone else can see who has the field.</div>' : ''}
      <div class="fsWideOnly">${rows}
      ${me || opts.isBoard ? '<p class="helpText">Tap an open block to book it. For a home game, pick the visiting team; it shows on their schedule too. Tap another team’s block to ask for it or offer a swap.</p>' : ''}</div>
      <div class="fsPhoneOnly">${fieldMonthHtml(state, me, opts)}</div>`;
  }

  // On a phone, the field's month: each day shows a thin bar per block,
  // placed by time of day (earlier higher), in the team's color, faint
  // when open. Tap a day for its sheet: book an open time, or tap
  // another team's booking to request a swap.
  const SWAP_WHY = { reschedule: 'A game was rescheduled', makeup: 'Makeup game', weather: 'Weather', other: 'Something else' };
  function fieldMonthHtml(state, me, opts) {
    const s = state.settings, t = today();
    if (!view.fmonth) view.fmonth = addDays(view.monday, 3).slice(0, 7);
    const [y, m] = view.fmonth.split('-').map(Number);
    const first = `${view.fmonth}-01`, start = mondayOf(first);
    const days = [];
    for (let d = start; days.length < 42; d = addDays(d, 1)) { days.push(d); if (days.length % 7 === 0 && addDays(d, 1).slice(0, 7) !== view.fmonth && d >= first) break; }
    const plans = days.map(d => dayPlan(state, d));
    const spans = [].concat(...plans.map(p => p.items.map(i => [toMins(i.start), Math.max(toMins(i.end), toMins(i.start) + 30)])));
    const lo = spans.length ? Math.min(...spans.map(x => x[0])) : 9 * 60, hi = spans.length ? Math.max(...spans.map(x => x[1])) : 21 * 60;
    const range = Math.max(hi - lo, 60);
    const cells = plans.map(p => {
      const d = p.d, out = d.slice(0, 7) !== view.fmonth, past = d < t;
      const meOff = me && p.off.includes(me), othersOff = p.off.filter(id => id !== me);
      const booked = p.items.filter(i => i.slot), open = p.items.filter(i => !i.slot && !i.closed);
      const bars = p.closed && !booked.length ? '<span class="fsFmX">✕</span>' : p.items.filter(i => !i.closed).map(i => {
        const top = ((toMins(i.start) - lo) / range) * 100, h = Math.max(((toMins(i.end) - toMins(i.start)) / range) * 100, 8);
        if (!i.slot) return `<span class="fsFmBar fsFmOpen" style="top:${top.toFixed(1)}%;height:${h.toFixed(1)}%"></span>`;
        const team = state.teams[i.slot.team] || { color: '#7E8284' };
        return `<span class="fsFmBar ${i.slot.kind === 'game' ? 'fsFmGame' : ''} ${involves(i.slot, me) ? 'fsFmMine' : ''}" style="top:${top.toFixed(1)}%;height:${h.toFixed(1)}%;--fs-team:${esc(team.color)}"></span>`;
      }).join('');
      const says = [p.closed ? p.closed : '', booked.length ? plural(booked.length, 'booking') : '', open.length && !past ? `${open.length} open` : '', meOff ? 'your team can’t do this night' : '', othersOff.length ? `${othersOff.map(id => teamName(state, id)).join(', ')} can’t do this night` : ''].filter(Boolean).join(', ');
      return `<button class="fsMonDay fsFmDay ${out ? 'fsMonOut' : ''} ${d === t ? 'fsToday' : ''} ${p.closed ? 'fsFmClosed' : ''} ${meOff ? 'fsFmMeOff' : ''} ${!p.inSeason ? 'fsFmOff' : ''}" data-fday="${esc(d)}" aria-label="${esc(`${fmtDay(d)}: ${says || (p.inSeason ? 'no field time' : 'outside the season')}`)}"><span class="fsMonNum">${parseDate(d).getDate()}<span class="fsWx" data-wx="${d}"></span></span><span class="fsFmBars">${bars}</span>${othersOff.length && !p.closed && open.length && !past ? '<span class="fsFmDot" aria-hidden="true">•</span>' : ''}</button>`;
    }).join('');
    const closedSome = plans.some(p => p.closed && p.d.slice(0, 7) === view.fmonth);
    return `<div class="fsWeekNav">
        <button class="calNavBtn" data-fmonth="-1" aria-label="Previous month">‹</button>
        <div class="fsWeekLabel">${MONTH_LONG[m - 1]} ${y}</div>
        <button class="calNavBtn" data-fmonth="1" aria-label="Next month">›</button>
      </div>
      <div class="fsMon fsFm"><div class="fsMonHead">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span>${d}</span>`).join('')}</div><div class="fsMonGrid">${cells}</div></div>
      <div class="fsCalKey helpText"><div><span class="fsFmKeyBar"></span> booked, in the team’s color, earlier times higher · <span class="fsFmKeyBar fsFmOpen"></span> open${closedSome ? ' · <span class="fsTag fsTagClosed">✕</span> field closed by the league' : ''} · <span class="fsLikely">•</span> a team can’t do that night, so it’s more likely open</div></div>
      ${me || opts.isBoard ? '<p class="helpText">Tap a day to see what’s booked and book an open time. Tap another team’s practice to request a swap.</p>' : '<p class="helpText">Tap a day to see who has the field.</p>'}`;
  }

  // My bookings: a month calendar of the team's practices and games (all
  // bookings for the board); tap a day to see them under it.
  function mineHtml(state, me) {
    const t = today();
    const list = flatSlots(state.slots).filter(x => !me || involves(x, me));
    if (!view.month) {
      const next = list.filter(x => x.date >= t).map(x => x.date).sort()[0];
      view.month = (next || (t < state.settings.seasonStart ? state.settings.seasonStart : t)).slice(0, 7);
    }
    const [y, m] = view.month.split('-').map(Number);
    const first = `${view.month}-01`, start = mondayOf(first);
    const byDay = {};
    list.forEach(x => { (byDay[x.date] = byDay[x.date] || []).push(x); });
    if (!view.day || view.day.slice(0, 7) !== view.month) view.day = Object.keys(byDay).filter(d => d.slice(0, 7) === view.month && d >= t).sort()[0] || Object.keys(byDay).filter(d => d.slice(0, 7) === view.month).sort()[0] || '';
    const days = [];
    for (let d = start; days.length < 42; d = addDays(d, 1)) { days.push(d); if (days.length % 7 === 0 && addDays(d, 1).slice(0, 7) !== view.month && d >= first) break; }
    const chip = x => {
      const team = state.teams[x.team] || { color: '#7E8284' };
      const k = x.kind === 'game' ? (me && x.oppTeam === me ? '@' : 'G') : 'P';
      return `<span class="fsMonChip ${x.kind === 'game' ? 'fsMonGame' : ''}" style="--fs-team:${esc(team.color)}">${me ? k : esc(shortName(state, x.team))}</span>`;
    };
    const cells = days.map(d => {
      const items = (byDay[d] || []).sort((a, b) => a.time.localeCompare(b.time));
      const out = d.slice(0, 7) !== view.month;
      return `<button class="fsMonDay ${out ? 'fsMonOut' : ''} ${d === t ? 'fsToday' : ''} ${d === view.day ? 'fsMonSel' : ''}" data-mday="${esc(d)}" aria-label="${esc(fmtDay(d))}: ${items.length} booking${items.length === 1 ? '' : 's'}"><span class="fsMonNum">${parseDate(d).getDate()}<span class="fsWx" data-wx="${d}"></span></span><span class="fsMonChips">${items.slice(0, 3).map(chip).join('')}${items.length > 3 ? `<span class="fsMonMore">+${items.length - 3}</span>` : ''}</span></button>`;
    }).join('');
    const inMonth = list.filter(x => x.date.slice(0, 7) === view.month);
    const dayList = (byDay[view.day] || []).sort((a, b) => a.time.localeCompare(b.time));
    const detail = view.day ? `<div class="detailCard"><div class="sectionLabel">${esc(fmtDay(view.day))}</div>${dayList.length ? dayList.map(x => `<div class="listRow" data-key="${esc(x.key)}" role="button" tabindex="0"><div class="listRowMain">
      <div class="listRowTitle">${esc(fmtKey(x.key, state.settings, x))}</div>
      <div class="listRowSub">${me ? '' : esc(teamName(state, x.team)) + ' · '}${esc(gameLabel(state, x, me))}${x.locked ? ' · locked by the league' : ''}</div></div></div>`).join('') : '<p class="helpText">Nothing booked this day.</p>'}</div>` : '';
    return `<div class="fsWeekNav">
        <button class="calNavBtn" data-month="-1" aria-label="Previous month">‹</button>
        <div class="fsWeekLabel">${MONTH_LONG[m - 1]} ${y}</div>
        <button class="calNavBtn" data-month="1" aria-label="Next month">›</button>
      </div>
      <div class="helpText fsCap">${plural(inMonth.filter(x => x.kind === 'practice').length, 'practice')}, ${plural(inMonth.filter(x => x.kind === 'game').length, 'game')} this month.${me ? ' P practice · G home game · @ away game.' : ''} Tap a day.</div>
      <div class="fsMon"><div class="fsMonHead">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span>${d}</span>`).join('')}</div><div class="fsMonGrid">${cells}</div></div>
      ${detail}
      ${list.length ? '' : `<div class="emptyState">${me ? 'No bookings yet. Tap an open block on the Week view.' : 'Nothing booked yet.'}</div>`}`;
  }
  function inboxHtml(inbox) {
    const list = Object.entries(inbox).filter(([, n]) => n).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 40);
    if (!list.length) return '<div class="emptyState">No messages yet. Requests and answers from other teams land here.</div>';
    return `<div class="detailCard">
      <div class="fsInboxTools"><button class="btn btnSmall btnGhost" data-read-all>Mark all read</button><button class="btn btnSmall btnGhost" data-alerts>Phone alerts</button></div>
      ${list.map(([, n]) => `<div class="fsMsg ${n.read ? '' : 'fsUnread'}"><div>${esc(n.text)}</div><div class="helpText">${esc(ago(n.at))}</div></div>`).join('')}</div>`;
  }
  function logHtml(state) {
    const list = Object.values(state.log).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 40);
    if (!list.length) return '<div class="emptyState">Nothing has changed on this field yet.</div>';
    return `<div class="detailCard">${list.map(n => `<div class="fsMsg"><div>${esc(n.text)}</div><div class="helpText">${esc(ago(n.at))}</div></div>`).join('')}</div>`;
  }
  function ago(at) {
    if (!at) return '';
    const m = Math.round((Date.now() - at) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    if (m < 60 * 24) return `${Math.round(m / 60)} hr ago`;
    const d = new Date(at);
    return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  }

  // A coach's nights off. The shared week shows them to every team.
  function offHtml(state, me, first) {
    const u = (state.unavail || {})[me] || {};
    const days = [1, 2, 3, 4, 5, 6, 0].map(i => `<label class="fsOffDay"><input type="checkbox" data-off-day="${i}" ${u.days && u.days[i] ? 'checked' : ''}> ${DAY_SHORT[i]}</label>`).join('');
    const dates = Object.keys(u.dates || {}).sort().join('\n');
    return `<div class="detailCard fsSettings ${first ? 'fsReqCard' : ''}" ${first ? 'data-off-first' : ''}>
      <div class="sectionLabel">${first ? 'First: any nights you can’t coach?' : `Nights ${esc(teamName(state, me))} can’t do`}</div>
      ${first ? '<p class="helpText">Tick the nights that never work and add single dates you already know. Every coach on the field sees them, and nobody books you a game then. You can change them any time under Nights we can’t do.</p>' : ''}
      <p class="helpText" ${first ? 'hidden' : ''}>Your team’s own rules, like no Monday nights. They don’t close the field: every coach here sees these nights on the week as open for other teams, nobody books you a game then, and a schedule the league brings in skips them. You can’t book these nights either until you clear them.</p>
      <div class="fsOffDays">${days}</div>
      <label class="fsSetRow fsSetCol">Single dates (one per line, YYYY-MM-DD)<textarea rows="3" data-off-dates>${esc(dates)}</textarea></label>
      <label class="fsSetRow fsSetCol">Why, if you want to say (everyone on the field sees this)<input data-off-note maxlength="80" value="${esc(u.note || '')}" placeholder="e.g. coach works late"></label>
      <div class="detailActions"><button class="btn" data-save-off>Save</button>${first ? '<button class="btn btnGhost" data-off-none>Any night works</button>' : ''}</div>
    </div>`;
  }
  // Board: bring in a coach's schedule from the template or their own words.
  function importHtml(state) {
    const teamOpts = Object.keys(state.teams).map(id => `<option value="${esc(id)}">${esc(teamName(state, id))}</option>`).join('');
    return `<div class="detailCard fsSettings">
      <div class="sectionLabel">Bring in a schedule</div>
      <p class="helpText">For coaches who’d rather fill in a spreadsheet or write it out. Nothing saves until you check the preview.</p>
      <div class="detailActions"><button class="btn btnSmall btnGhost" data-dl-template>Download the fill-in sheet</button></div>
      <div class="fsKind"><label><input type="radio" name="fsImp" value="sheet" checked> A filled-in sheet</label><label><input type="radio" name="fsImp" value="words"> A coach’s own words</label></div>
      <div data-imp="sheet"><label class="fsSetRow fsSetCol">Choose the saved sheet (.csv)<input type="file" accept=".csv,text/csv" data-imp-file></label>
        <label class="fsSetRow fsSetCol">Or paste its rows<textarea rows="5" data-imp-csv placeholder="team,date or day,start,kind,minutes,visiting team,note"></textarea></label></div>
      <div data-imp="words" class="hide"><label>Team<select data-imp-team>${teamOpts}</select></label>
        <label class="fsSetRow fsSetCol">What the coach wrote<textarea rows="4" data-imp-text placeholder="e.g. Tues and Thurs 5:30, not Wednesdays"></textarea></label></div>
      <label>Starting from<input type="date" data-imp-from value="${esc(today() > state.settings.seasonStart ? today() : state.settings.seasonStart)}"></label>
      <div class="detailActions"><button class="btn btnSmall" data-imp-preview>Preview</button></div>
      <div data-imp-out></div>
    </div>`;
  }
  function planHtml(state, plan) {
    const good = plan.filter(p => p.ok), bad = plan.filter(p => !p.ok && !p.quiet), kept = plan.filter(p => !p.ok && p.quiet);
    if (!plan.length) return '<p class="helpText">Nothing to bring in: no days or times found. Try the fill-in sheet.</p>';
    return `<div class="fsPlan">
      <p><b>${good.length}</b> will go in${bad.length + kept.length ? `, <b>${bad.length + kept.length}</b> can’t` : ''}.</p>
      ${good.map(p => `<div class="fsPlanRow fsPlanOk">✓ ${esc(p.text)}</div>`).join('')}
      ${bad.map(p => `<div class="fsPlanRow fsPlanBad">✗ ${esc(p.text)}: ${esc(p.why)}</div>`).join('')}
      ${kept.length ? `<div class="fsPlanRow fsPlanBad">✗ ${kept.length} weekly practice${kept.length === 1 ? '' : 's'} on game nights from ${esc(fmtDay(kept.map(p => p.date).sort()[0]))}: kept for home games. Book one by date if it’s really needed.</div>` : ''}
      ${good.length ? `<div class="detailActions"><button class="btn" data-imp-save>Save ${good.length}</button></div>` : ''}
    </div>`;
  }
  async function loadSeason(fields) {
    const ids = Object.keys(fields).sort((a, b) => !!fields[b].live - !!fields[a].live || (fields[a].order || 99) - (fields[b].order || 99));
    const states = await Promise.all(ids.map(id => loadField(id)));
    return ids.map((id, i) => ({ fieldId: id, field: fields[id], state: states[i] })).filter(x => x.field.live || flatSlots(x.state.slots).length);
  }
  // Every team with a file of its own: the ones on the fields, and any other
  // that has put in games.
  function exportTeams(seasons, r) {
    const teams = [];
    seasons.forEach(({ state }) => Object.keys(state.teams).forEach(id => { if (!teams.some(t => t.id === id)) teams.push({ id, name: teamName(state, id), cb: cbCode(state, id) }); }));
    r.elsewhere.forEach(g => { if (!teams.some(t => t.id === g.teamId)) teams.push({ id: g.teamId, name: g.name, cb: g.code }); });
    return teams;
  }
  function exportHtml(seasons, r) {
    const teams = exportTeams(seasons, r);
    const buttons = (attr, has) => `<div class="detailActions fsDlRow"><button class="btn btnSmall" ${attr}="" ${has(null) ? '' : 'disabled'}>All teams</button>${teams.map(t => `<button class="btn btnSmall btnGhost" ${attr}="${esc(t.id)}" ${has(t.id) ? '' : 'disabled'}>${esc(t.name)}</button>`).join('')}</div>`;
    const gamesFor = id => (id ? forTeam(r, id).games : r.games).length > 0;
    const pracFor = id => (id ? forTeam(r, id).practices : r.practices).length > 0;
    const otherFor = id => otherGames(id ? forTeam(r, id) : r).length > 0;
    const anyFor = id => gamesFor(id) || pracFor(id) || otherFor(id);
    const noCode = teams.filter(t => !t.cb).map(t => t.name);
    const noPlace = seasons.filter(x => !x.state.settings.cbFacility).map(x => x.field.name);
    return `<div class="detailCard fsSettings">
      <div class="sectionLabel">Season export</div>
      <p>${plural(r.games.length, 'game')} and ${plural(r.practices.length, 'practice')} on ${seasons.filter(x => x.field.live !== false).map(x => esc(x.field.name)).join(', ') || 'no fields'}, with every accepted swap and change as it stands now. One tap per file, read fresh each time; each team’s file has its home and away games.</p>
      <div class="sectionLabel">GameChanger: games</div>
      <p class="helpText">On web.gc.com, your Organization’s schedule: Add Games, then Import Teams’ Schedule from Spreadsheet. Org admins only; it puts each game on both teams’ schedules. Every team must already be in the Organization.</p>
      ${buttons('data-dl-games', gamesFor)}
      <table class="fsCols"><tr><th>Column</th><th>What goes in</th><th></th></tr>${GC_COLUMNS.map(c => `<tr><td>${esc(c.header)}</td><td>${esc(c.note)}</td><td>${c.confirmed ? '' : '<span class="fsSoon">check</span>'}</td></tr>`).join('')}</table>
      <p class="helpText">“check” = not confirmed on GameChanger’s help pages. Compare with GameChanger’s own Download Formatted CSV before the first import. A game is in both teams’ files, so bring each game in once: the All teams file, or one team’s file at a time.</p>
      ${r.off.length ? `<p class="helpText">${esc(offText(r.off))}</p>` : ''}
      <div class="sectionLabel">GameChanger: games against other towns</div>
      <p class="helpText">The import needs both teams to be ours, so ${plural(otherGames(r).length, 'game')} against other towns, here and away, aren’t in the file above. Each team adds its own from this list.</p>
      ${buttons('data-dl-other', otherFor)}
      <div class="sectionLabel">GameChanger: practices</div>
      <p class="helpText">GameChanger’s importer takes games only, so practices go into each team’s schedule from these lists: date, start, end, minutes and field.</p>
      ${buttons('data-dl-prac', pracFor)}
      <div class="sectionLabel">LYBS website (Crossbar)</div>
      <p class="helpText">In Crossbar: Dashboard, Scheduler, Upload. Every game, home and away, and every practice in one file, matched to teams by their Upload Codes and to the field by its Facility name. A game that isn’t on a league field has the place its coach typed, so Crossbar may ask where that is. Crossbar asks you to match the columns when you upload.</p>
      ${buttons('data-dl-cb', anyFor)}
      ${noCode.length ? `<p class="helpText"><span class="fsSoon">check</span> No Crossbar upload code yet for ${esc(noCode.join(', '))}, so their names go in instead. Add the codes in Settings > Teams.</p>` : ''}
      ${noPlace.length ? `<p class="helpText"><span class="fsSoon">check</span> No Crossbar facility name for ${esc(noPlace.join(', '))}, so the field’s name here goes in. Set it in Settings.</p>` : ''}
      <p class="helpText">Not confirmed on Crossbar’s help pages: the exact column names, whether it takes this .csv as is (open it in Excel and save as .xlsx if it asks for Excel), and whether a row with no Opponent is read as a practice.</p>
    </div>`;
  }
  function download(name, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  const holdInputs = h => `<span class="fsSetBlock fsSetHold"><select data-h="day" aria-label="Day">${[1, 2, 3, 4, 5, 6, 0].map(n => `<option value="${n}" ${n === Number(h.day) ? 'selected' : ''}>${DAY_SHORT[n]}</option>`).join('')}</select><input type="time" data-h="start" aria-label="From" value="${esc(fromHHMM(h.start))}"><span>to</span><input type="time" data-h="end" aria-label="Until" value="${esc(fromHHMM(h.end))}"><input data-h="why" aria-label="Who has it" maxlength="40" placeholder="Who has it" value="${esc(h.why || '')}"><button class="btn btnTiny btnGhost" data-del-block aria-label="Remove these hours">×</button></span>`;
  function settingsHtml(fields, state) {
    const f = fields[view.fieldId], s = state.settings;
    const dayRows = [1, 2, 3, 4, 5, 6, 0].map(i => `<div class="fsSetDay"><div class="fsSetDayName">${DAY_LONG[i]}</div><div class="fsSetBlocks" data-day="${i}">
      ${(s.blocks[i] || []).map(b => blockInputs(b)).join('')}
      <button class="btn btnTiny btnGhost" data-add-block="${i}">+ Block</button></div></div>`).join('');
    const teams = Object.entries(state.teams);
    const teamCount = teams.length || s.planTeams || 0;
    const check = seasonFitLines(s, teamCount);
    const lenOpts = cur => [45, 60, 75, 90, 105, 120].map(m => `<option value="${m}" ${m === Number(cur) ? 'selected' : ''}>${m} min</option>`).join('');
    return `<div class="detailCard fsSettings">
      <div class="sectionLabel">${esc(f.name)} settings</div>
      <div class="fsCheck ${check.fit.spare < 0 || check.fit.short.length ? 'fsCheckBad' : (check.fit.tight ? 'fsCheckTight' : '')}">
        <div class="fsCheckHead">Season check${teams.length ? '' : ` (planning on ${teamCount} teams)`}</div>
        ${check.lines.map(l => `<p>${esc(l)}</p>`).join('')}
        <p class="helpText">Saved settings only. Save to re-check after a change.</p>
      </div>
      <label class="fsSetRow"><input type="checkbox" data-set="live" ${f.live ? 'checked' : ''}> Field is on (coaches can see and book it)</label>
      <div class="fsSetGrid">
        <label>Season starts<input type="date" data-set="seasonStart" value="${esc(s.seasonStart)}"><span class="helpText">First day of practice.</span></label>
        <label>Season ends<input type="date" data-set="seasonEnd" value="${esc(s.seasonEnd)}"></label>
        <label>Home games from<input type="date" data-set="gameStart" value="${esc(s.gameStart)}"></label>
        <label>Home games until<input type="date" data-set="gameEnd" value="${esc(s.gameEnd)}"></label>
        <label>Home games per team<input type="number" min="0" max="30" data-set="homeGames" value="${esc(s.homeGames)}"><span class="helpText">0 means no limit.</span></label>
        <label>Games start no earlier than<input type="time" data-set="gameEarliest" value="${esc(fromHHMM(s.gameEarliest))}"></label>
        <label>Shortest practice<select data-set="practiceMin">${lenOpts(s.practiceMin)}</select></label>
        <label>Longest practice<select data-set="practiceMax">${lenOpts(s.practiceMax)}</select></label>
        <label>Practices done by (early season)<input type="time" data-set="practiceDoneEarly" value="${esc(fromHHMM(s.practiceDoneEarly))}"></label>
        <label>Practices done by (late season)<input type="time" data-set="practiceDoneLate" value="${esc(fromHHMM(s.practiceDoneLate))}"></label>
        <label>Late season starts<input type="date" data-set="lateFrom" value="${esc(s.lateFrom)}"><span class="helpText">From this date, the late finish applies.</span></label>
        <label>Practices per team per week<input type="number" min="0" max="7" data-set="practicesPerWeek" value="${esc(s.practicesPerWeek)}"><span class="helpText">0 means no limit.</span></label>
        <label class="fsSetRow"><input type="checkbox" data-set="gamesCount" ${s.gamesCount ? 'checked' : ''}> Games count toward that number (T-ball)</label>
        <label>Practices a week the field should offer<input type="number" min="0" max="40" data-set="minPractices" value="${esc(s.minPractices)}"><span class="helpText">All teams together. Used by the season check.</span></label>
        <label>Teams planned<input type="number" min="0" max="20" data-set="planTeams" value="${esc(s.planTeams)}"><span class="helpText">For the season check until the teams are added below.</span></label>
        <label>Division that picks first<select data-set="firstPick"><option value="">Nobody: first come, first served</option>${Array.from(new Set(teams.map(([, t]) => (t.division || '').trim()).filter(Boolean))).map(d => `<option value="${esc(d)}" ${d === s.firstPick ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select><span class="helpText">For divisions sharing this field. Either way, the weekly practice cap keeps it fair.</span></label>
        <label>Everyone books from<input type="date" data-set="firstPickUntil" value="${esc(s.firstPickUntil)}"><span class="helpText">Until this date only that division can book.</span></label>
      </div>
      <div class="sectionLabel">Weekly blocks</div>
      <p class="helpText">Each block is one booking. “Practice or game” holds a practice, or a home game between the game dates. Changing a time doesn’t move anything already booked.</p>
      ${dayRows}
      <div class="sectionLabel">Field closed</div>
      <p class="helpText">Every coach on this field sees these nights grayed out and can’t book them until you clear them here.</p>
      <div class="fsOffDays">${[1, 2, 3, 4, 5, 6, 0].map(n => `<label class="fsOffDay"><input type="checkbox" data-closed-day="${n}" ${s.closedDays.includes(n) ? 'checked' : ''}> ${DAY_SHORT[n]}</label>`).join('')}</div>
      <label class="fsSetRow fsSetCol">Why (coaches see this)<input data-set="closedNote" maxlength="80" value="${esc(s.closedNote)}" placeholder="e.g. Town rec uses the field"></label>
      <label class="fsSetRow fsSetCol">Field closed on (one date per line, YYYY-MM-DD)<textarea rows="3" data-set="blackouts">${esc((s.blackouts || []).join('\n'))}</textarea></label>
      <div class="sectionLabel">Hours someone else has the field</div>
      <p class="helpText">For part of a day, like a travel club until 4 PM on Saturdays. Coaches see who has it and can’t book those hours. Times after it stay open.</p>
      <div class="fsSetBlocks" data-holds>${s.holds.map(holdInputs).join('')}<button class="btn btnTiny btnGhost" data-add-hold>+ Hours</button></div>
      <label class="fsSetRow"><input type="checkbox" data-closed-all> Use these closed nights on every field</label>
      <div class="sectionLabel">Names on the LYBS website</div>
      <p class="helpText">For the website export. Use the Facility and field names exactly as they are set up in Crossbar.</p>
      <div class="fsSetGrid">
        <label>Crossbar facility<input data-set="cbFacility" maxlength="60" value="${esc(s.cbFacility)}" placeholder="e.g. Fitzgerald Fields"></label>
        <label>Field in that facility<input data-set="cbSpace" maxlength="60" value="${esc(s.cbSpace)}" placeholder="e.g. Softball"></label>
      </div>
      <div class="sectionLabel">Field photo</div>
      <div data-photo-slot></div>
      <div class="sectionLabel">At the field</div>
      <div data-amenity-slot></div>
      <div class="sectionLabel">Teams on this field</div>
      <p class="helpText">The team id must match the team’s id in this app, so its coaches can book. The GameChanger name and the Crossbar upload code are for the season export.</p>
      <div class="fsTeamRows">${teams.map(([id, t]) => teamRow(id, t)).join('')}</div>
      <button class="btn btnSmall btnGhost" data-add-team>+ Team</button>
      <div class="detailActions"><button class="btn" data-save-settings>Save settings</button></div>
    </div>`;
  }
  function blockInputs(b) {
    const k = b.kind || 'any';
    const kindSel = `<select data-b="kind" aria-label="What this block is for">${[['any', 'Practice or game'], ['practice', 'Practice only'], ['game', 'Game only']].map(([v, l]) => `<option value="${v}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<span class="fsSetBlock"><input type="time" value="${esc(fromHHMM(b.start))}" data-b="start"><span>to</span><input type="time" value="${esc(fromHHMM(b.end))}" data-b="end">${kindSel}<button class="btn btnTiny btnGhost" data-del-block aria-label="Remove block">×</button></span>`;
  }
  function teamRow(id, t) {
    return `<div class="fsTeamRow"><input data-t="name" placeholder="Team name" value="${esc(t.slotName != null ? t.slotName : (t.name || ''))}" ${t.nick ? `title="The coach named this team ${esc(t.nick)}"` : ''}><input data-t="id" placeholder="team id" value="${esc(id)}" ${id ? 'readonly' : ''}><input data-t="division" placeholder="Division" value="${esc(t.division || '')}"><input data-t="gcName" placeholder="GameChanger name" title="The team’s name in the GameChanger Organization, for the games export" value="${esc(t.gcName || '')}"><input data-t="cbCode" placeholder="Crossbar upload code" title="The team’s Upload Code in Crossbar (Scheduler > Upload), for the website export" value="${esc(t.cbCode || '')}"><input type="color" data-t="color" value="${esc(t.color || '#2E52E8')}"><button class="btn btnTiny btnGhost" data-del-team aria-label="Remove team">×</button></div>`;
  }

  /* ---------- Actions ---------- */
  function wire(el, opts, fields, state, inbox, me) {
    const rerender = () => render(el, opts);
    const fieldId = view.fieldId;
    el.querySelectorAll('[data-field]').forEach(b => b.addEventListener('click', () => { view.fieldId = b.dataset.field; view.monday = null; view.actAs = null; rerender(); }));
    el.querySelectorAll('[data-panel]').forEach(b => b.addEventListener('click', () => { view.panel = b.dataset.panel; rerender(); }));
    el.querySelectorAll('[data-week]').forEach(b => b.addEventListener('click', () => { view.monday = addDays(view.monday, 7 * Number(b.dataset.week)); view.fmonth = addDays(view.monday, 3).slice(0, 7); draw(el, opts, fields, state, inbox); }));
    el.querySelectorAll('[data-month]').forEach(b => b.addEventListener('click', () => {
      const [y, m] = view.month.split('-').map(Number), d = new Date(y, m - 1 + Number(b.dataset.month), 1);
      view.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; view.day = '';
      draw(el, opts, fields, state, inbox);
    }));
    el.querySelectorAll('[data-fmonth]').forEach(b => b.addEventListener('click', () => {
      const [y, m] = view.fmonth.split('-').map(Number), d = new Date(y, m - 1 + Number(b.dataset.fmonth), 1);
      view.fmonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      draw(el, opts, fields, state, inbox);
    }));
    el.querySelectorAll('[data-fday]').forEach(b => b.addEventListener('click', () => openDay(b.dataset.fday, opts, state, me, rerender)));
    el.querySelectorAll('[data-mday]').forEach(b => b.addEventListener('click', () => {
      view.day = b.dataset.mday; view.month = view.day.slice(0, 7); draw(el, opts, fields, state, inbox);
    }));
    const actAs = el.querySelector('[data-act-as]');
    if (actAs) actAs.addEventListener('change', () => { view.actAs = actAs.value || null; rerender(); });
    el.querySelectorAll('[data-key]').forEach(b => {
      const go = () => openBlock(b.dataset.key, opts, state, me, rerender);
      b.addEventListener('click', go);
      if (b.tagName !== 'BUTTON') b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    el.querySelectorAll('[data-accept]').forEach(b => b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', () => accept(b.dataset.accept, opts, rerender))));
    el.querySelectorAll('[data-decline]').forEach(b => b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', () => answer(b.dataset.decline, 'declined', opts, rerender))));
    el.querySelectorAll('[data-withdraw]').forEach(b => b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', () => answer(b.dataset.withdraw, 'cancelled', opts, rerender))));
    const readAll = el.querySelector('[data-read-all]');
    if (readAll) readAll.addEventListener('click', async () => {
      const u = {};
      Object.entries(inbox).forEach(([id, n]) => { if (n && !n.read) u[path.inboxItem(me, id) + '/read'] = true; });
      if (Object.keys(u).length) { try { await window.dbUpdate(u); } catch (e) { return; } }
      rerender();
    });
    const alerts = el.querySelector('[data-alerts]');
    if (alerts) alerts.addEventListener('click', async () => {
      if (window.SongRequests && window.SongRequests.enableAlerts) {
        const ok = await window.SongRequests.enableAlerts(me, 'coach');
        if (ok) window.showToast('Alerts are on for this phone: requests, answers and freed-up field time.', 'info');
      } else window.showToast('Phone alerts aren’t set up in this version.', 'info');
    });
    if (view.panel === 'settings') wireSettings(el, opts, fields, state, rerender);
    if ((view.panel === 'off' || el.querySelector('[data-off-first]')) && me) wireOff(el, opts, state, me, rerender);
    el.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', () => approve(b.dataset.approve, opts, rerender))));
    el.querySelectorAll('[data-turn-down]').forEach(b => b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', () => turnDown(b.dataset.turnDown, opts, rerender))));
    if (view.panel === 'import' && opts.isBoard) wireImport(el, opts, state, rerender);
    if (view.panel === 'export' && opts.isBoard) wireExport(el, fields);
  }
  function wireOff(el, opts, state, me, done) {
    el.querySelector('[data-save-off]').addEventListener('click', e => window.withBusyButton(e.currentTarget, 'Saving…', async () => {
      const days = {}, dates = {};
      el.querySelectorAll('[data-off-day]').forEach(c => { if (c.checked) days[c.dataset.offDay] = true; });
      el.querySelector('[data-off-dates]').value.split(/\s+/).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).forEach(d => { dates[d] = true; });
      const note = el.querySelector('[data-off-note]').value.trim().slice(0, 80);
      const rec = clean({ days: Object.keys(days).length ? days : null, dates: Object.keys(dates).length ? dates : null, note, confirmed: true });
      try { await window.dbPut(path.unavail(me), rec); } catch (err) { window.showToast('That didn’t save.'); return; }
      window.showToast('Saved. Everyone on the field sees these nights.', 'info');
      view.panel = 'week'; done();
    }));
    const none = el.querySelector('[data-off-none]');
    if (none) none.addEventListener('click', e => window.withBusyButton(e.currentTarget, 'Saving…', async () => {
      try { await window.dbPut(path.unavail(me), { confirmed: true }); } catch (err) { window.showToast('That didn’t save.'); return; }
      done();
    }));
  }
  function wireImport(el, opts, state, done) {
    let plan = [];
    const mode = () => (el.querySelector('input[name="fsImp"]:checked') || {}).value || 'sheet';
    el.querySelectorAll('input[name="fsImp"]').forEach(r => r.addEventListener('change', () => {
      el.querySelectorAll('[data-imp]').forEach(x => x.classList.toggle('hide', x.dataset.imp !== mode()));
    }));
    el.querySelector('[data-dl-template]').addEventListener('click', () => download('field-time-fill-in.csv', templateCsv(state)));
    const file = el.querySelector('[data-imp-file]');
    file.addEventListener('change', () => { const f = file.files && file.files[0]; if (!f) return; f.text().then(t => { el.querySelector('[data-imp-csv]').value = t; }); });
    const out = el.querySelector('[data-imp-out]');
    el.querySelector('[data-imp-preview]').addEventListener('click', () => {
      const rows = mode() === 'sheet' ? rowsFromTemplate(state, parseCsv(el.querySelector('[data-imp-csv]').value))
        : rowsFromText(state, el.querySelector('[data-imp-team]').value, el.querySelector('[data-imp-text]').value);
      plan = planImport(state, rows, el.querySelector('[data-imp-from]').value || today());
      out.innerHTML = planHtml(state, plan);
      const save = out.querySelector('[data-imp-save]');
      if (save) save.addEventListener('click', () => window.withBusyButton(save, 'Saving…', () => saveImport(plan, opts, done)));
    });
  }
  // Saves the preview's good rows one by one, so one refusal doesn't stop
  // the rest; says what didn't go in.
  async function saveImport(plan, opts, done) {
    const fieldId = view.fieldId, state = await loadField(fieldId), now = nowStamp();
    let saved = 0; const failed = [];
    const offs = {};
    plan.filter(p => p.ok && p.off).forEach(p => { const r = p.row; const u = offs[r.team] = offs[r.team] || JSON.parse(JSON.stringify((state.unavail || {})[r.team] || {})); if (r.date) { u.dates = u.dates || {}; u.dates[r.date] = true; } else { u.days = u.days || {}; u.days[r.day] = true; } });
    for (const team of Object.keys(offs)) { try { await window.dbPut(path.unavail(team), offs[team]); saved++; } catch (e) { failed.push(`${teamName(state, team)} nights off`); } }
    for (const p of plan.filter(x => x.ok && !x.off)) {
      if (slotAt(state.slots, p.key)) { failed.push(`${p.text} (taken since the preview)`); continue; }
      const rec = Object.assign({}, p.rec, { at: now, by: opts.name || '' });
      try { await saveNew(fieldId, p.key, rec, opts); saved++; } catch (e) { failed.push(p.text); }
    }
    await window.dbUpdate({ [path.logItem(fieldId, newId('l'))]: { text: `The league brought in ${saved} booking${saved === 1 ? '' : 's'} from a coach’s schedule.`, team: '', at: now } }).catch(() => {});
    window.showToast(failed.length ? `Saved ${saved}. Didn’t go in: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? '…' : ''}` : `Saved ${saved}.`, failed.length ? undefined : 'info');
    view.panel = 'week'; done();
  }
  async function wireExport(el, fields) {
    const slot = el.querySelector('[data-export-slot]');
    const read = async () => { const seasons = await loadSeason(fields); return { seasons, r: seasonRows(seasons, await loadAllAway(seasons)) }; };
    const first = await read();
    slot.innerHTML = exportHtml(first.seasons, first.r);
    // Read again at the tap: a game can move while this page sits open.
    const each = (attr, file, text) => slot.querySelectorAll(`[${attr}]`).forEach(b => b.addEventListener('click', async () => {
      const id = b.getAttribute(attr); b.disabled = true;
      try {
        const { seasons, r } = await read(), t = exportTeams(seasons, r).find(x => x.id === id);
        download(`${file}-${id ? slug((t && t.name) || id) : 'all-teams'}.csv`, text(id ? forTeam(r, id) : r));
      } catch (e) { window.showToast('The schedule didn’t load. Try again.'); }
      b.disabled = false;
    }));
    each('data-dl-games', 'gamechanger-games', x => gamesCsv(x.games));
    each('data-dl-other', 'other-town-games', otherGamesCsv);
    each('data-dl-prac', 'practices', x => practicesCsv(x.practices));
    each('data-dl-cb', 'crossbar-schedule', x => crossbarCsv(x.games.concat(x.skipped), x.practices, x.elsewhere)); // Crossbar takes outside opponents
  }


  // One sheet for every block tap: book an open one, change your own,
  // ask for someone else's. The board gets the full set on any block.
  function openBlock(key, opts, state, me, done) {
    const fieldId = view.fieldId, s = state.settings, slot = slotAt(state.slots, key);
    const [day, time] = key.split('/');
    const blk = blocksFor(s, day, true).find(x => x.start === time) || { start: time, end: time, kinds: ['practice', 'game'] };
    const kinds = opts.isBoard ? ['practice', 'game'] : blk.kinds;
    const lens = practiceLengths(s, day, blk);
    const title = fmtKey(key, s);
    // Practice / home game choice, only the kinds this block can hold.
    const kindHtml = cur => {
      const first = kinds.includes(cur) ? cur : kinds[0];
      return `<div class="fsKind">${kinds.map(k => `<label><input type="radio" name="fsKind" value="${k}" ${k === first ? 'checked' : ''}> ${k === 'game' ? 'Home game' : 'Practice'}</label>`).join('')}</div>`;
    };
    const lenHtml = (cur, show) => lens.length ? `<label class="fsLen ${show ? '' : 'hide'}">Practice length<select data-f="mins">${lens.map(m => `<option value="${m}" ${m === (cur || lens[lens.length - 1]) ? 'selected' : ''}>${m} min, done by ${esc(fmtTime(addMins(time, m)))}</option>`).join('')}</select></label>` : '';
    const why = [];
    if (!blk.kinds.includes('game') && (blk.kind || 'any') !== 'practice') why.push(inGameWindow(s, day) ? `Games can’t start before ${fmtTime(s.gameEarliest)}.` : `Home games run ${fmtDay(s.gameStart)} to ${fmtDay(s.gameEnd)}.`);
    if (blk.kinds.includes('practice') && practiceDoneBy(s, day)) why.push(`Practices are done by ${fmtTime(practiceDoneBy(s, day))} on this date.`);
    const rulesHtml = why.length ? `<p class="helpText">${esc(why.join(' '))}</p>` : '';
    const teamOpts = Object.keys(state.teams).map(id => `<option value="${esc(id)}">${esc(state.teams[id].name)}</option>`).join('');
    // Visiting team: a coach picks from their division on this field (teams
    // that can't do that night are marked); the board can pick anyone or
    // leave it TBD and type a team from outside.
    const oppHtml = (home, cur, curText, show) => {
      const list = opts.isBoard ? Object.keys(state.teams) : opponentsFor(state, home);
      const first = opts.isBoard ? '<option value="">TBD / not on this field</option>' : `<option value="">${list.length ? 'Pick the visiting team' : 'No other team in your division here'}</option>`;
      const opt = id => { const off = isOff(state.unavail, id, day); const busy = teamThatNight(state.slots, id, day, key); return `<option value="${esc(id)}" ${id === cur ? 'selected' : ''} ${(off || busy) && id !== cur && !opts.isBoard ? 'disabled' : ''}>${esc(teamName(state, id))}${divisionOf(state, id) && opts.isBoard ? ' · ' + esc(divisionOf(state, id)) : ''}${off ? ' (can’t do this night)' : (busy ? ' (busy this night)' : '')}</option>`; };
      return `<label class="fsOpp ${show ? '' : 'hide'}">Visiting team<select data-f="oppTeam">${first}${list.map(opt).join('')}</select></label>`
        + (opts.isBoard ? `<label class="fsOpp ${show ? '' : 'hide'}">Or a team not on this field<input data-f="opp" maxlength="60" value="${esc(curText || '')}" placeholder="e.g. Townsend"></label>` : '');
    };
    let body = '';
    if (!slot) {
      if (!me && !opts.isBoard) { window.openInfoModal(title, '<p>Open. Coaches of the teams on this field can book it.</p>'); return; }
      body = `<div class="fsForm">
        ${me ? `<p>Book for <b>${esc(teamName(state, me))}</b></p>` : `<label>Team<select data-f="team">${teamOpts}</select></label>`}
        ${kindHtml('practice')}
        ${lenHtml(0, kinds[0] === 'practice')}
        ${oppHtml(me, '', '', kinds[0] === 'game')}
        ${me && isOff(state.unavail, me, day) ? `<p class="helpText">${esc(offWhy(state, me, day))} Change it under Nights we can’t do.</p>` : ''}
        ${rulesHtml}
        <label>Note (optional)<input data-f="note" maxlength="120" placeholder="e.g. need the pitching mound"></label>
        ${opts.isBoard ? '<label class="fsSetRow"><input type="checkbox" data-f="locked"> League game: lock it so coaches can’t move it</label>' : ''}
        <div class="detailActions"><button class="btn" data-go="book">Book it</button></div></div>`;
    } else {
      const team = teamName(state, slot.team), mine = slot.team === me;
      const what = slot.kind === 'game' ? `Home game vs ${esc(oppName(state, slot) || 'TBD')}` : `Practice${slot.mins ? `, ${esc(fmtRange({ start: time, end: addMins(time, slot.mins) }))}` : ''}`;
      body = `<p><b>${esc(team)}</b> · ${what}</p>${slot.note ? `<p class="helpText">${esc(slot.note)}</p>` : ''}${slot.by ? `<p class="helpText">Booked by ${esc(slot.by)}</p>` : ''}`;
      if (slot.locked && !opts.isBoard) body += '<p class="helpText">The league locked this one. Ask the board to change it.</p>';
      else if (mine || opts.isBoard) {
        body += `<div class="fsForm">
          ${kindHtml(slot.kind)}
          ${lenHtml(slot.mins, (kinds.includes(slot.kind) ? slot.kind : kinds[0]) === 'practice')}
          ${oppHtml(slot.team, slot.oppTeam || '', slot.opp || '', (kinds.includes(slot.kind) ? slot.kind : kinds[0]) === 'game')}
          <label>Note<input data-f="note" maxlength="120" value="${esc(slot.note || '')}"></label>
          ${opts.isBoard ? `<label>Team<select data-f="team">${teamOpts}</select></label><label class="fsSetRow"><input type="checkbox" data-f="locked" ${slot.locked ? 'checked' : ''}> League game: locked</label>` : ''}
          <div class="detailActions"><button class="btn" data-go="save">Save</button><button class="btn btnDanger" data-go="release">Give up this block</button></div></div>`;
      } else if (me) {
        if (slot.oppTeam === me) body += `<p class="helpText">You’re the visiting team. ${esc(team)}’s coach or the board can change this game.</p>`;
        // Closest of my own blocks first, so "can we switch this week" is the top pick.
        const near = x => Math.abs(parseDate(x.date) - parseDate(day));
        const myUpcoming = flatSlots(state.slots).filter(x => x.team === me && x.date >= today() && !x.locked).sort((a, b) => near(a) - near(b) || a.key.localeCompare(b.key));
        const sent = Object.values(state.requests).some(r => r && r.st === 'pending' && r.from === me && r.want === key);
        body += sent ? '<p class="helpText">You asked for this one. Waiting on their answer; you can cancel it under Requests.</p>' : `<div class="fsForm">
          <div class="sectionLabel">Request a swap</div>
          <label>Why<select data-f="why">${Object.keys(SWAP_WHY).map(k => `<option value="${k}">${esc(SWAP_WHY[k])}</option>`).join('')}</select></label>
          <label>Trade them<select data-f="give">${myUpcoming.map(x => `<option value="${esc(x.key)}">My ${esc(fmtKey(x.key, s, x))} (${x.kind === 'game' ? 'game' : 'practice'})</option>`).join('')}<option value="">Nothing, just ask for it</option></select></label>
          <label>Message to their coach<input data-f="note" maxlength="120" placeholder="e.g. Can we switch this week? We have a makeup game."></label>
          <div class="detailActions"><button class="btn" data-go="ask">Request a swap</button></div>
          <p class="helpText">${esc(team)}’s coaches get a message in the app. Nothing moves unless they say yes; if they do, both teams’ schedules update.</p></div>`;
      }
    }
    window.openInfoModal(title, `<div data-wx-note></div>${body}`);
    rainNote(document.getElementById('infoModalBody'), (fieldsCache || {})[fieldId], day);
    const sheet = document.getElementById('infoModalBody');
    const kindRadios = sheet.querySelectorAll('input[name="fsKind"]');
    const oppRows = sheet.querySelectorAll('.fsOpp'), lenRow = sheet.querySelector('.fsLen');
    kindRadios.forEach(r => r.addEventListener('change', () => {
      if (!r.checked) return;
      oppRows.forEach(o => o.classList.toggle('hide', r.value !== 'game'));
      if (lenRow) lenRow.classList.toggle('hide', r.value !== 'practice');
    }));
    const teamSel = sheet.querySelector('[data-f="team"]');
    if (teamSel && slot) teamSel.value = slot.team;
    const val = k => { const x = sheet.querySelector(`[data-f="${k}"]`); return x ? (x.type === 'checkbox' ? x.checked : x.value.trim()) : ''; };
    const kind = () => { const r = sheet.querySelector('input[name="fsKind"]:checked'); return r ? r.value : 'practice'; };
    const go = (name, fn) => { const b = sheet.querySelector(`[data-go="${name}"]`); if (b) b.addEventListener('click', () => window.withBusyButton(b, 'Saving…', async () => { if (await fn() !== false) { closeModal(); done(); } })); };
    const mins = () => (kind() === 'practice' && val('mins')) ? Number(val('mins')) : 0;
    go('book', () => book(key, me || val('team'), kind(), { oppTeam: val('oppTeam'), opp: val('opp') }, val('note'), opts.isBoard && val('locked'), opts, mins()));
    go('save', () => saveOwn(key, slot, { kind: kind(), mins: mins(), oppTeam: val('oppTeam'), opp: val('opp'), note: val('note'), team: opts.isBoard ? val('team') : slot.team, locked: opts.isBoard ? val('locked') : !!slot.locked }, opts));
    go('release', async () => { if (!(await window.confirmModal(`Give up ${title}? Every team on this field can book it after.`))) return false; return release(key, slot, opts); });
    go('ask', async () => { const ok = await ask(key, slot, me, val('give'), val('note'), opts, val('why')); return ok === 'no' ? false : ok; });
  }
  // A phone's day sheet: every block that day, booked or open. Tapping a
  // row opens the same sheet a week-view block does.
  function openDay(d, opts, state, me, done) {
    const p = dayPlan(state, d), t = today(), dt = parseDate(d);
    const rows = p.items.map(i => {
      const label = fmtRange({ start: i.start, end: i.end });
      if (i.closed) return `<div class="fsDayRow fsDayClosed"><span class="fsDayTime">${esc(label)}</span><span>Closed</span></div>`;
      if (!i.slot) {
        const open = i.b.kinds && i.b.kinds.length === 1 ? (i.b.kinds[0] === 'game' ? 'Open for a game' : 'Open for practice') : 'Open';
        return `<button class="fsDayRow fsDayOpen" data-sheet-key="${esc(i.key)}" ${d < t ? 'disabled' : ''}><span class="fsDayTime">${esc(label)}</span><span>${d < t ? 'Not booked' : esc(open) + (me || opts.isBoard ? ' · tap to book' : '')}</span></button>`;
      }
      const team = state.teams[i.slot.team] || { name: i.slot.team, color: '#7E8284' };
      const mine = involves(i.slot, me), canSwap = me && !mine && !i.slot.locked && d >= t && i.slot.oppTeam !== me;
      return `<button class="fsDayRow ${mine ? 'fsMine' : 'fsTaken'}" data-sheet-key="${esc(i.key)}" style="--fs-team:${esc(team.color)}"><span class="fsDayTime">${esc(label)}</span><span>${i.slot.oppTeam && i.slot.oppTeam === me ? '' : `<b>${esc(team.name)}</b> · `}${esc(gameLabel(state, i.slot, me))}${i.slot.locked ? ' \u{1F512}' : ''}${canSwap ? '<span class="fsDaySwap">Request a swap ›</span>' : ''}</span></button>`;
    }).join('');
    const notes = [];
    if (p.closed) notes.push(`<p class="helpText"><span class="fsTag fsTagClosed">${esc(p.closed)}</span>${state.settings.closedNote ? ' ' + esc(state.settings.closedNote) + '.' : ''} Set by the league; nobody can book until it’s cleared.</p>`);
    holdsFor(state.settings, d).forEach(h => notes.push(`<p class="helpText"><span class="fsTag fsTagClosed">Taken</span> ${esc(holdText(h))}.</p>`));
    if (me && p.off.includes(me)) notes.push(`<p class="helpText"><span class="fsTag fsTagOff">You’re off</span> ${esc(offWhy(state, me, d))} The field stays open for other teams.</p>`);
    const others = p.off.filter(id => id !== me);
    if (others.length) notes.push(`<p class="helpText"><span class="fsTag fsTagOff">Can’t do</span> ${esc(others.map(id => teamName(state, id)).join(', '))}: their own rule, so this night is more likely open.</p>`);
    const title = `${DAY_LONG[dt.getDay()]}, ${MONTH_LONG[dt.getMonth()]} ${dt.getDate()}`;
    window.openInfoModal(title, `<div data-wx-note></div>${notes.join('')}${rows ? `<div class="fsDayList">${rows}</div>` : `<p class="helpText">${p.inSeason ? 'No field time this day.' : 'Outside the season.'}</p>`}`);
    const sheet = document.getElementById('infoModalBody');
    rainNote(sheet, (fieldsCache || {})[view.fieldId], d);
    sheet.querySelectorAll('[data-sheet-key]').forEach(b => b.addEventListener('click', () => openBlock(b.dataset.sheetKey, opts, state, me, done)));
  }
  function closeModal() {
    const c = document.getElementById('infoModalClose');
    if (c) c.click();
  }

  // A game's visitor: a field team (oppTeam) wins over typed text.
  function oppFields(kind, o) {
    if (kind !== 'game') return { oppTeam: '', opp: '' };
    return o.oppTeam ? { oppTeam: o.oppTeam, opp: '' } : { oppTeam: '', opp: o.opp || '' };
  }
  // Saves a change with something to look up if the answer gets lost on the
  // way back (js/backend.js, o.check): its own new log line, request or time.
  const put = (u, how) => {
    const ks = Object.keys(u), at = part => ks.find(k => k.indexOf(`fieldSched/${part}/`) === 0 && u[k] && u[k].at);
    return window.dbUpdate(u, undefined, Object.assign({ check: at('log') || at('requests') || at('slots') }, how));
  };
  /* ---------- Two people, one field, the same moment ----------
     The database rules hold a start time for one booking, but they can't
     compare a 5:00 with a 5:30. So each day of a field has a count of its
     saves (fieldSched/rev/{field}/{date}), and every save that puts a booking
     on that day adds one to it in the same write. The rules take only
     "one more than it is now". Of two saves that both looked at an open
     field, the database keeps the first; the second is refused, looks again
     and hears who has the field.
     Order matters: read the count, then the day, then save.
     Rules that don't know the count yet, or the league's script, which skips
     the rules: the day is looked at once more after the save, and a booking
     that ran into another comes back off (backOff). */
  const refused = e => !!e && (e.status === 401 || e.status === 403);
  async function lookFirst(fieldId, u, isNew) {
    const pre = path.slots(fieldId) + '/', quiet = { quiet: true };
    const mine = Object.keys(u).filter(p => p.indexOf(pre) === 0 && u[p]).map(p => p.slice(pre.length));
    const days = Array.from(new Set(mine.map(k => k.split('/')[0]))), revs = {}, slots = {};
    let known = true;
    await Promise.all(days.map(async d => {
      try { revs[path.rev(fieldId, d)] = (Number(await window.dbGet(path.rev(fieldId, d), undefined, quiet)) || 0) + 1; }
      catch (e) { if (!refused(e)) throw e; known = false; }
      slots[d] = Object.assign({}, await window.dbGet(pre + d, undefined, quiet));
    }));
    const held = cache[fieldId] || await loadField(fieldId), state = Object.assign({}, held, { slots });
    for (const k of isNew ? mine : []) {
      const there = slotAt(slots, k), rec = u[pre + k];
      if (there && there.at === rec.at && there.team === rec.team) return { landed: true }; // only the answer was lost
      if (there) throw Object.assign(new Error('That block was just taken.'), { taken: true });
    }
    Object.keys(u).filter(p => p.indexOf(pre) === 0).forEach(p => { const [d, t] = p.slice(pre.length).split('/'); if (slots[d]) { if (u[p]) slots[d][t] = u[p]; else delete slots[d][t]; } });
    for (const k of mine) {
      if (u[pre + k].st) continue; // called off, so it doesn't use the field
      const hit = runsInto(state, k, endAt(state.settings, k, u[pre + k]));
      if (hit) throw Object.assign(new Error('The field is taken then.'), { taken: true, why: intoWhy(state, hit) });
    }
    return { revs: known ? revs : null };
  }
  async function saveTimes(fieldId, u, how, isNew) {
    for (let go = 0; ; go++) {
      const see = await lookFirst(fieldId, u, isNew);
      if (see.landed) return;
      if (!see.revs) { await put(u, how); return isNew && !Object.keys(u).some(p => p.indexOf(path.slots(fieldId) + '/') === 0 && !u[p]) ? backOff(fieldId, u) : undefined; } // (not a move: its old time may be gone)
      const all = Object.assign({}, u, see.revs);
      try { return await put(all, Object.assign({}, how, { quiet: true })); } catch (e) {
        if (refused(e) && go < 5) {
          const now = await Promise.all(Object.keys(see.revs).map(p => window.dbGet(p, undefined, { quiet: true }).catch(() => null)));
          if (Object.values(see.revs).some((n, i) => (Number(now[i]) || 0) + 1 !== n)) continue; // someone saved in between: look again
        }
        if (!(how && how.quiet)) { if (refused(e)) return put(all, how); e.told = true; window.showToast(e.unsure ? window.DB_MAYBE : 'Couldn’t save -- check your connection and try again.'); }
        throw e;
      }
    }
  }
  const endAt = (s, key, rec) => { const [date, time] = key.split('/'); return runsTo(s, Object.assign({}, rec, { date, time })); };
  // For a new booking nothing could refuse. Both of two at the same second may
  // come off, never neither: each looks only after its own is in.
  async function backOff(fieldId, u) {
    const pre = path.slots(fieldId) + '/', key = Object.keys(u).filter(p => p.indexOf(pre) === 0 && u[p]).map(p => p.slice(pre.length))[0], d = key.split('/')[0];
    if (window.dbWritesAnywhere) await window.dbUpdate({ [path.rev(fieldId, d)]: (Number(await window.dbGet(path.rev(fieldId, d))) || 0) + 1 });
    const slots = { [d]: (await window.dbGet(pre + d, undefined, { quiet: true })) || {} }, state = Object.assign({}, cache[fieldId], { slots });
    const hit = runsInto(state, key, endAt(state.settings, key, u[pre + key]));
    if (!hit) return;
    const undo = {};
    Object.keys(u).filter(p => /\/(slots|nights)\//.test(p) && u[p]).forEach(p => { undo[p] = null; });
    await window.dbUpdate(undo);
    throw Object.assign(new Error('The field is taken then.'), { taken: true, why: intoWhy(state, hit) });
  }
  // Saves a new booking into an empty block. The database rules refuse a
  // coach's booking over someone else's, but the board may write anywhere,
  // so a board booking a coach beat by a second would wipe the coach's out.
  // For the board (and the league's script, which skips the rules), a practice goes in only if the block is still empty when
  // the write lands (window.dbCreate). A game needs its nights/ entries in
  // the same write, so it gets one more look just before.
  async function saveNew(fieldId, key, rec, opts, how) {
    // A new game gets its own id. If the database doesn't know that field yet
    // (its rules go live on their own day), the game still books without one.
    if (rec.kind === 'game' && !rec.id) {
      const named = Object.assign({ id: newGameId(key.split('/')[0]) }, rec);
      try { return await writeNew(fieldId, key, named, opts, { quiet: true }); }
      catch (e) { if (!e || e.taken || (e.status !== 401 && e.status !== 403)) { if (e && !e.taken && !e.told && !(how && how.quiet)) { e.told = true; window.showToast(e.unsure ? window.DB_MAYBE : 'Couldn’t save -- check your connection and try again.'); } throw e; } }
    }
    return writeNew(fieldId, key, rec, opts, how);
  }
  async function writeNew(fieldId, key, rec, opts, how) {
    const taken = () => Object.assign(new Error('That block was just taken.'), { taken: true });
    const u = Object.assign({ [path.slot(fieldId, key)]: rec }, nightUpdates(fieldId, [[key, null, rec]]));
    const quiet = how && how.quiet;
    let maybe = false; // sent, and no word back
    const lostSignal = e => { if (e && e.taken) throw e; e.unsure = e.unsure || maybe; if (quiet) throw e; e.told = true; window.showToast(e.unsure ? window.DB_MAYBE : 'Couldn’t save -- check your connection and try again.'); throw e; };
    if ((opts && opts.isBoard) || window.dbWritesAnywhere) {
      let see = null;
      try { see = await lookFirst(fieldId, u, true); } catch (e) { lostSignal(e); }
      if (see.landed) return;
      if (window.dbWritesAnywhere || !see.revs) {
        if (rec.kind !== 'game' && window.dbCreate) {
          let made = null;
          // Only a browser that can't send the check at all falls through.
          try { made = await window.dbCreate(path.slot(fieldId, key), rec); } catch (e) { if (!(e instanceof TypeError)) throw e; maybe = true; }
          if (made) return backOff(fieldId, u);
        }
        let there = null;
        try { there = await window.dbGet(path.slot(fieldId, key), undefined, { quiet: true }); } catch (e) { lostSignal(e); }
        if (there && there.at === rec.at && there.team === rec.team) return; // it landed; only the answer was lost
        if (there) throw taken();
        await put(u, how);
        return backOff(fieldId, u);
      }
    }
    try { await saveTimes(fieldId, u, how, true); } catch (e) { if (e instanceof TypeError && !e.told) lostSignal(e); throw e; }
  }
  // Who the board would be booking over, on a field whose times overlap.
  function boardOver(state, key, kind, mins) {
    const [d, t] = key.split('/'), b = blocksFor(state.settings, d, true).find(x => x.start === t);
    return runsInto(state, key, kind === 'practice' && mins ? addMins(t, Number(mins)) : b ? b.end : addMins(t, 90));
  }
  async function book(key, team, kind, o, note, locked, opts, mins) {
    const fieldId = view.fieldId;
    const state = await loadField(fieldId); // fresh read, so a block someone else just took says so
    const vs = oppFields(kind, o || {});
    if (kind === 'game' && !opts.isBoard && !vs.oppTeam && !vs.opp) { window.showToast('Pick the visiting team.'); return false; }
    // Tapped again after the signal dropped: the first tap did book it.
    const has = slotAt(state.slots, key);
    if (has && has.team === team && has.kind === kind && (has.oppTeam || '') === vs.oppTeam && (has.opp || '') === vs.opp) {
      if (!Object.values(state.log).some(l => l && l.at === has.at)) await tellBooked(fieldId, key, has, state, opts);
      window.showToast(`${teamName(state, team)} already has this time. It’s booked.`, 'info');
      return true;
    }
    const check = canBook(state, team, key, kind, today(), mins, vs.oppTeam);
    // The board can book past the field's limits (a league makeup game), never over a booking
    // or into a night one of the teams already plays (the rules refuse that for everyone).
    if (!check.ok && !(opts.isBoard && team && !slotAt(state.slots, key) && !boardOver(state, key, kind, mins) && !nightClash(state, state.slots, key, { team, kind, oppTeam: vs.oppTeam }))) { window.showToast(check.why); return false; }
    const now = nowStamp();
    const len = kind === 'practice' ? (check.mins || mins || Number(state.settings.practiceMax) || 90) : null;
    const rec = clean({ team, kind, oppTeam: vs.oppTeam, opp: vs.opp, mins: len, note, locked: locked || null, at: now, by: opts.name || '' });
    try { await saveNew(fieldId, key, rec, opts); } catch (e) {
      if (e && e.told && e instanceof TypeError) return false; // no signal, and they've heard
      // The rules refuse a block that isn't empty, or a team that already plays that night.
      const latest = await loadField(fieldId).catch(() => null);
      const held = latest && slotAt(latest.slots, key);
      // On a weak signal the booking can land and only the answer get lost.
      if (!(held && held.team === team && held.at === now)) {
        if (e && e.why) window.showToast(e.why);
        else if (held) window.showToast(held.team === team ? `${teamName(latest, team)} already has this time.` : `${teamName(latest, held.team)} booked it first.`);
        else if (kind === 'game') window.showToast('One of these teams already has a game that night, maybe on another field.');
        return false;
      }
    }
    await tellBooked(fieldId, key, rec, state, opts);
    window.showToast(`Booked: ${fmtKey(key, state.settings, rec)}`, 'info');
    return true;
  }
  // The log line, and the notes to the board and the other team.
  async function tellBooked(fieldId, key, rec, state, opts) {
    const { team, kind, at: now } = rec, extra = {};
    const msg = `${teamName(state, team)} booked ${fmtKey(key, state.settings, rec)} (${kind === 'game' ? 'home game vs ' + (oppName(state, rec) || 'TBD') : 'practice'}).`;
    extra[path.logItem(fieldId, newId('l'))] = { text: msg, team, k: 'book', at: now };
    if (opts.isBoard && team !== opts.teamId) extra[path.inboxItem(team, newId('n'))] = { text: `The league booked ${fmtKey(key, state.settings, rec)} for you.`, from: team, field: fieldId, kind: 'board', at: now };
    if (rec.oppTeam) extra[path.inboxItem(rec.oppTeam, newId('n'))] = { text: `${teamName(state, team)} booked a home game against you: ${fmtKey(key, state.settings)}.`, from: team, field: fieldId, kind: 'game', at: now };
    // The board hears about every coach booking (Nathan, Dec 16: coordinators get a buzz, no OK needed).
    if (!opts.isBoard) extra[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text: `${msg.slice(0, -1)} on ${fieldName(fieldId)}.`.slice(0, 240), from: team, field: fieldId, kind: 'book', at: now };
    await window.dbUpdate(extra, undefined, { quiet: true }).catch(() => {});
  }
  async function saveOwn(key, slot, next, opts) {
    const fieldId = view.fieldId, state = cache[fieldId], now = nowStamp();
    const vs = oppFields(next.kind, next);
    if (next.kind === 'game' && !opts.isBoard && !vs.oppTeam && !vs.opp) { window.showToast('Pick the visiting team.'); return false; }
    const check = canChange(state, key, next.team, next.kind, next.mins, vs.oppTeam);
    // (A game that's still called off isn't using the field.)
    const over = slot.st && slot.kind === 'game' && next.kind === 'game' ? null : boardOver(state, key, next.kind, next.mins);
    if (!check.ok && (!opts.isBoard || over)) { window.showToast(over ? intoWhy(state, over) : check.why); return false; }
    const len = next.kind === 'practice' ? (check.mins || next.mins || slot.mins || Number(state.settings.practiceMax) || 90) : null;
    const still = next.kind === 'game' && slot.kind === 'game';
    const rec = clean({ id: still ? slot.id : null, st: still ? slot.st : null, team: next.team, kind: next.kind, oppTeam: vs.oppTeam, opp: vs.opp, mins: len, note: next.note, locked: next.locked || null, swap: slot.swap && next.team === slot.team && next.kind === 'practice' ? true : null, at: now, by: opts.name || '' });
    const u = Object.assign({ [path.slot(fieldId, key)]: rec }, nightUpdates(fieldId, [[key, slot, rec]]));
    u[path.logItem(fieldId, newId('l'))] = { text: `${teamName(state, next.team)} changed ${fmtKey(key, state.settings)} to ${next.kind === 'game' ? 'a home game vs ' + (oppName(state, rec) || 'TBD') : `a ${len}-minute practice`}.`, team: next.team, k: 'change', at: now };
    if (opts.isBoard && next.team !== slot.team) {
      u[path.inboxItem(slot.team, newId('n'))] = { text: `The league moved ${fmtKey(key, state.settings, slot)} to ${teamName(state, next.team)}.`, from: next.team, field: fieldId, kind: 'board', at: now };
      u[path.inboxItem(next.team, newId('n'))] = { text: `The league gave you ${fmtKey(key, state.settings, rec)}.`, from: next.team, field: fieldId, kind: 'board', at: now };
    }
    // The visiting team hears when it's added to or dropped from a game.
    const was = slot.kind === 'game' ? slot.oppTeam : '', now2 = rec.kind === 'game' ? rec.oppTeam : '';
    if (was && was !== now2) u[path.inboxItem(was, newId('n'))] = { text: `${teamName(state, slot.team)} changed ${fmtKey(key, state.settings)}: you’re no longer playing them then.`, from: slot.team, field: fieldId, kind: 'game', at: now };
    if (now2 && now2 !== was) u[path.inboxItem(now2, newId('n'))] = { text: `${teamName(state, next.team)} booked a home game against you: ${fmtKey(key, state.settings)}.`, from: next.team, field: fieldId, kind: 'game', at: now };
    try { await saveTimes(fieldId, u); } catch (e) { if (!(e instanceof TypeError)) window.showToast(e.why || 'That didn’t save. One of the teams may already play that night.'); else if (!e.told) window.showToast('Couldn’t save -- check your connection and try again.'); return false; }
  }
  // Any request for this block, or offering it, can't happen now. The
  // other coach hears why, instead of it just going from their list.
  function closeRequests(u, state, fieldId, key, slot, opts, now, did, open) {
    Object.entries(state.requests).forEach(([rid, r]) => {
      if (!reqOpen(r) || (r.want !== key && r.give !== key) || (r.to !== slot.team && r.from !== slot.team)) return;
      const other = r.to === slot.team ? r.from : r.to;
      if (r.st === 'agreed' && r.to === slot.team && !opts.isBoard) return; // only the board or the asker can close one that's agreed
      u[path.request(fieldId, rid) + '/st'] = opts.isBoard || r.to === slot.team ? 'declined' : 'cancelled';
      u[path.request(fieldId, rid) + '/answeredAt'] = now;
      u[path.inboxItem(other, newId('n'))] = { text: `${teamName(state, slot.team)} ${did} ${fmtKey(key, state.settings, slot)}, so ${other === r.from ? 'your request' : 'their request to you'} is closed.${r.want === key ? open : ''}`.slice(0, 240), from: slot.team, field: fieldId, kind: 'answer', at: now };
    });
  }
  async function release(key, slot, opts) {
    const fieldId = view.fieldId, state = cache[fieldId], now = nowStamp();
    const u = Object.assign({ [path.slot(fieldId, key)]: null }, nightUpdates(fieldId, [[key, slot, null]]));
    u[path.logItem(fieldId, newId('l'))] = { text: `${teamName(state, slot.team)} gave up ${fmtKey(key, state.settings, slot)}. It’s open.`, team: slot.team, k: 'open', at: now };
    if (opts.isBoard && slot.team !== opts.teamId) u[path.inboxItem(slot.team, newId('n'))] = { text: `The league cleared your ${fmtKey(key, state.settings, slot)}.`, from: slot.team, field: fieldId, kind: 'board', at: now };
    if (slot.kind === 'game' && slot.oppTeam) u[path.inboxItem(slot.oppTeam, newId('n'))] = { text: `${teamName(state, slot.team)} called off the home game against you on ${fmtKey(key, state.settings)}.`, from: slot.team, field: fieldId, kind: 'game', at: now };
    closeRequests(u, state, fieldId, key, slot, opts, now, 'gave up', ' The time is open now.');
    try { await put(u); } catch (e) { return false; }
    window.showToast('Block released. Everyone on the field can see it’s open.', 'info');
  }
  /* ---------- Moving, postponing and calling off a game ----------
     `at` says where a game is: {field, key} on a league field, or
     {away: teamId, id} anywhere else. Moving keeps its id. */
  const cleanAway = (g, opts) => clean({ date: g.date, t: g.t, opp: String(g.opp || '').trim().slice(0, 60), place: String(g.place || '').trim().slice(0, 100),
    ha: g.ha === 'home' ? 'home' : 'away', note: String(g.note || '').trim().slice(0, 120), st: OFF_WORDS[g.st] ? g.st : null, at: nowStamp(), by: opts.name || '' });
  const awayAt = g => `${fmtDay(g.date)}, ${fmtTime(g.t)}${g.place ? ` at ${g.place}` : ''}`;
  // Every game a team has off the league's fields: {id: game}. A database
  // that doesn't know this list yet refuses it; that reads as none.
  async function loadAway(teamId) {
    if (!teamId) return {};
    try { return (await window.dbGet(path.away(teamId), undefined, { quiet: true })) || {}; }
    catch (e) { if (e && (e.status === 401 || e.status === 403)) return {}; throw e; }
  }
  // A game as it stands in the database right now, or null when it's gone.
  async function gameNow(at) {
    if (at.away) {
      const g = (await loadAway(at.away))[at.id];
      return g ? { slot: { team: at.away, kind: 'game', opp: g.opp, note: g.note, st: g.st }, id: at.id, g, was: awayAt(g) } : null;
    }
    const state = await loadField(at.field), slot = slotAt(state.slots, at.key);
    return slot && slot.kind === 'game' ? { slot, id: gameId(at.field, at.key, slot), state, was: `${fmtKey(at.key, state.settings)} at ${fieldName(at.field)}` } : null;
  }
  const mayChange = (now, opts, team) => opts.isBoard ? true : !now.slot.locked && now.slot.team === (team || opts.teamId);
  // Can this game go to that time? '' or why not. The board can go past a
  // field's limits, as it can when it books.
  function moveWhy(state, now, at, toField, toKey, opts) {
    const x = now.slot, slots = JSON.parse(JSON.stringify(state.slots || {})), [d, t] = toKey.split('/');
    if (at.field === toField) { const [d0, t0] = at.key.split('/'); if (slots[d0]) delete slots[d0][t0]; }
    if (at.field === toField && at.key === toKey) return 'That’s when it is now.';
    // It's one of the team's home games here already, so how many it has doesn't matter.
    const st = Object.assign({}, state, { slots }, at.field === toField ? { settings: Object.assign({}, state.settings, { homeGames: 0 }) } : null);
    if (x.oppTeam && !state.teams[x.oppTeam]) return 'The other team isn’t on that field.';
    const c = canBook(st, x.team, toKey, 'game', today(), 0, x.oppTeam);
    if (c.ok) return '';
    const b = blocksFor(state.settings, d).find(z => z.start === t);
    if (opts.isBoard && b && state.teams[x.team] && d >= today() && !slotAt(slots, toKey) && !runsInto(st, toKey, b.end) && !nightClash(st, slots, toKey, x)) return '';
    return c.why;
  }
  // The times on a field a game could move to, soonest first.
  function gameTimes(state, now, at, fieldId, opts) {
    const out = [], s = state.settings;
    for (let d = today() > s.seasonStart ? today() : s.seasonStart; d <= s.seasonEnd; d = addDays(d, 1)) {
      blocksFor(s, d).forEach(b => {
        const key = `${d}/${b.start}`;
        if ((b.kind || 'any') !== 'practice' && !moveWhy(state, now, at, fieldId, key, opts)) out.push(key);
      });
    }
    return out;
  }
  // to: {field, key}, or {date, t, place, ha} for somewhere that isn't a
  // league field. true, false (didn't save) or 'changed' (someone else moved
  // or removed it first; they've been told).
  async function moveGame(at, to, opts, team) {
    const now = await gameNow(at);
    if (!now || (team && now.slot.team !== team)) { window.showToast('That game changed a moment ago. Have another look.'); return 'changed'; }
    if (!mayChange(now, opts, team)) { window.showToast('The league set this game. Ask the board to change it.'); return 'changed'; }
    const x = now.slot, u = {}, stamp = nowStamp();
    if (!to.field && x.oppTeam) { window.showToast('Both teams are on this field, so it needs one of its times.'); return false; }
    // Off the old time first, then onto the new one, so the same night works.
    if (at.field) Object.assign(u, { [path.slot(at.field, at.key)]: null }, nightUpdates(at.field, [[at.key, x, null]]));
    else u[path.awayGame(at.away, at.id)] = null;
    let where, state = now.state;
    if (to.field) {
      state = to.field === at.field ? now.state : await loadField(to.field);
      const why = moveWhy(state, now, at, to.field, to.key, opts);
      if (why) { window.showToast(why); return false; }
      const rec = clean({ id: now.id, team: x.team, kind: 'game', oppTeam: x.oppTeam, opp: x.oppTeam ? '' : x.opp, note: x.note, locked: x.locked || null, at: stamp, by: opts.name || '' });
      Object.assign(u, { [path.slot(to.field, to.key)]: rec }, nightUpdates(to.field, [[to.key, null, rec]]));
      where = `${fmtKey(to.key, state.settings)} at ${fieldName(to.field)}`;
    } else {
      const g = cleanAway(Object.assign({ opp: x.opp, note: x.note }, now.g, to, { st: null }), opts);
      u[path.awayGame(x.team, now.id)] = g;
      where = awayAt(g);
    }
    const logField = to.field || at.field, names = now.state || state;
    if (logField) {
      const who = teamName(names, x.team), vs = x.oppTeam ? teamName(names, x.oppTeam) : x.opp || 'TBD';
      const text = `${who} moved their game vs ${vs} from ${now.was} to ${where}.`.slice(0, 240);
      u[path.logItem(logField, newId('l'))] = { text, team: x.team, k: 'change', at: stamp };
      if (!opts.isBoard) u[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text, from: x.team, field: logField, kind: 'book', at: stamp };
      else if (x.team !== opts.teamId) u[path.inboxItem(x.team, newId('n'))] = { text: `The league moved your game vs ${vs} to ${where}.`.slice(0, 240), from: x.team, field: logField, kind: 'board', at: stamp };
      if (x.oppTeam) u[path.inboxItem(x.oppTeam, newId('n'))] = { text: `Your game at ${who} moved to ${where}.`.slice(0, 240), from: x.team, field: logField, kind: 'game', at: stamp };
    }
    if (at.field) closeRequests(u, now.state, at.field, at.key, x, opts, stamp, 'moved', '');
    try { await (to.field ? saveTimes(to.field, u, undefined, true) : put(u)); } catch (e) {
      if (!e.told) window.showToast(e.why || (e.taken ? 'Someone just took that time.' : 'Couldn’t save -- check your connection and try again.'));
      return false;
    }
    window.showToast(`Moved to ${where}.`, 'info');
    return true;
  }
  // st: 'postponed', 'cancelled', or '' when it's back on.
  async function setGameOff(at, st, opts, team) {
    const now = await gameNow(at);
    if (!now || (team && now.slot.team !== team)) { window.showToast('That game changed a moment ago. Have another look.'); return 'changed'; }
    if (!mayChange(now, opts, team)) { window.showToast('The league set this game. Ask the board to change it.'); return 'changed'; }
    const u = {}, x = now.slot, stamp = nowStamp(), word = st ? offWord(st).toLowerCase() : 'back on';
    if (at.away) u[path.awayGame(at.away, at.id)] = cleanAway(Object.assign({}, now.g, { st }), opts);
    else {
      const on = !OFF_WORDS[st] && runsInto(now.state, at.key, endAt(now.state.settings, at.key, x));
      if (on) { window.showToast(`${intoWhy(now.state, on)} Move the game to another time.`); return false; }
      const rec = clean(Object.assign({}, x, { st: OFF_WORDS[st] ? st : null, req: null, at: stamp, by: opts.name || '' }));
      Object.assign(u, { [path.slot(at.field, at.key)]: rec }, nightUpdates(at.field, [[at.key, x, rec]]));
      const who = teamName(now.state, x.team), vs = x.oppTeam ? teamName(now.state, x.oppTeam) : x.opp || 'TBD';
      const text = `${who}’s game vs ${vs} on ${now.was} is ${word}.`.slice(0, 240);
      u[path.logItem(at.field, newId('l'))] = { text, team: x.team, k: 'change', at: stamp };
      if (!opts.isBoard) u[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text, from: x.team, field: at.field, kind: 'book', at: stamp };
      else if (x.team !== opts.teamId) u[path.inboxItem(x.team, newId('n'))] = { text: `The league marked your game ${word}: ${now.was}.`.slice(0, 240), from: x.team, field: at.field, kind: 'board', at: stamp };
      if (x.oppTeam) u[path.inboxItem(x.oppTeam, newId('n'))] = { text: `Your game at ${who} on ${now.was} is ${word}.`.slice(0, 240), from: x.team, field: at.field, kind: 'game', at: stamp };
    }
    try { await (at.field && !OFF_WORDS[st] ? saveTimes(at.field, u) : put(u)); } catch (e) { if (!e.told) window.showToast(e.why || 'Couldn’t save -- check your connection and try again.'); return false; }
    window.showToast(st ? `Marked ${word}.` : 'It’s back on.', 'info');
    return true;
  }
  // A game that isn't on a league field: added, or its details changed.
  // Two coaches adding the same one end up with one game: the same day, time
  // and opponent make the same id. Resolves the id, or false.
  async function saveAwayGame(teamId, id, g, opts) {
    const rec = cleanAway(g, opts);
    if (!teamId || !/^20\d\d-\d\d-\d\d$/.test(rec.date || '') || !validTime(rec.t || '')) { window.showToast('Pick a date and a time.'); return false; }
    if (!rec.opp) { window.showToast('Type who you’re playing.'); return false; }
    const have = await loadAway(teamId).catch(() => null);
    if (!have) { window.showToast('Couldn’t check the schedule. Try again when you have signal.'); return false; }
    if (id && !have[id]) { window.showToast('That game changed a moment ago. Have another look.'); return false; }
    const same = Object.keys(have).find(k => k !== id && have[k].date === rec.date && have[k].t === rec.t);
    if (same) { window.showToast(`You already have a game then, vs ${have[same].opp}.`); return false; }
    if (!id) {
      id = `g${rec.date}-${rec.t}-${rec.opp.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20)}`;
      if (have[id]) id = newGameId(rec.date); // that game has since moved; this is another one
    }
    try { await window.dbUpdate({ [path.awayGame(teamId, id)]: rec }, undefined, { check: path.awayGame(teamId, id) }); } catch (e) { return false; }
    window.showToast('Saved.', 'info');
    return id;
  }
  async function dropAwayGame(teamId, id) {
    try { await window.dbUpdate({ [path.awayGame(teamId, id)]: null }); } catch (e) { return false; }
    window.showToast('Taken off the schedule.', 'info');
    return true;
  }

  // A coach puts one of their own practices up for a swap (Nathan, Dec 22:
  // "if a coach makes a practice date available for switch"). Nothing
  // moves: the time stays theirs, other coaches on the field see it marked
  // "Up for swap" and can send the usual swap request, and coaches who
  // asked for phone alerts about swaps on their field get told.
  async function offerSwap(key, slot, on, opts) {
    const fieldId = view.fieldId, state = cache[fieldId] || await loadField(fieldId), now = nowStamp();
    if (!slot || slot.kind !== 'practice' || slot.locked) return false;
    // The whole record, so a time that came by an earlier swap (it carries
    // that request's id) can still be offered by its new team.
    const rec = clean(Object.assign({}, slot, { swap: on ? true : null, req: null, at: now }));
    const u = { [path.slot(fieldId, key)]: rec };
    if (on) u[path.logItem(fieldId, newId('l'))] = { text: `${teamName(state, slot.team)} offered ${fmtKey(key, state.settings, slot)} for a swap.`, team: slot.team, k: 'offer', at: now };
    try { await put(u); } catch (e) { return false; }
    return true;
  }
  async function ask(key, slot, me, give, note, opts, why) {
    const fieldId = view.fieldId, state = cache[fieldId], now = nowStamp();
    const dup = Object.values(state.requests).some(r => r && r.st === 'pending' && r.from === me && r.want === key);
    if (dup) { window.showToast('You already asked for that time. It’s waiting on their answer.'); return 'changed'; }
    // Said before it's sent, not after the other coach has already said yes.
    const over = swapOver(state, { from: me, to: slot.team, want: key, give });
    if (over) { window.showToast(`${over.why} ${over.team === me && !give ? 'Offer one of your times from that week in return, or drop one first.' : 'Pick a different time to trade.'}`); return 'no'; }
    const rid = newId('r');
    why = SWAP_WHY[why] ? why : '';
    const req = clean({ from: me, to: slot.team, want: key, give, why, note, st: 'pending', at: now, by: opts.name || '' });
    const reason = why && why !== 'other' ? ` (${SWAP_WHY[why].toLowerCase()})` : '';
    const text = give
      ? `${teamName(state, me)} wants to swap their ${fmtKey(give, state.settings)} for your ${fmtKey(key, state.settings)}${reason}.${note ? ' “' + note + '”' : ''}`
      : `${teamName(state, me)} asks for your ${fmtKey(key, state.settings)}${reason}.${note ? ' “' + note + '”' : ''}`;
    const u = {
      [path.request(fieldId, rid)]: req,
      [path.inboxItem(slot.team, newId('n'))]: { text: text.slice(0, 240), from: me, field: fieldId, kind: 'request', at: now },
    };
    // The board hears about it too, just so they know.
    if (!opts.isBoard) u[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text: `${teamName(state, me)} asked ${teamName(state, slot.team)} ${give ? 'to swap' : 'for'} ${fmtKey(key, state.settings)} on ${fieldName(fieldId)}.`.slice(0, 240), from: me, field: fieldId, kind: 'ask', at: now };
    try { await put(u); } catch (e) { return false; }
    window.showToast(`Sent to ${teamName(state, slot.team)}.`, 'info');
  }
  // The asked coach's yes moves the times right away; the board just hears
  // about it (Nathan, Dec 16: "I don't think the coordinators need to approve them").
  async function accept(rid, opts, done) {
    const fieldId = view.fieldId, state = await loadField(fieldId), req = state.requests[rid];
    if (!req || req.st !== 'pending') { window.showToast('That request was already answered.'); done(); return; }
    return approve(rid, opts, done, true);
  }
  async function approve(rid, opts, done, fromPending) {
    const fieldId = view.fieldId, state = await loadField(fieldId), req = state.requests[rid];
    if (!req || req.st !== (fromPending ? 'pending' : 'agreed')) { window.showToast('That request was already answered.'); done(); return; }
    const now = nowStamp();
    const res = !reqOpen(req) ? { error: 'One of those times has already gone by.' } : acceptUpdates(state, fieldId, rid, req, opts.name || '', now, [newId('n'), newId('l'), newId('n'), newId('n'), newId('n')], !fromPending);
    if (res.error) {
      window.showToast(res.error);
      // The coach who asked hears it can't happen, and why.
      const why = { text: `${teamName(state, req.to)} said yes, but the change can’t happen: ${res.error}`.slice(0, 240), from: req.to, field: fieldId, kind: 'answer', at: nowStamp() };
      await window.dbUpdate({ [path.request(fieldId, rid) + '/st']: 'declined', [path.request(fieldId, rid) + '/answeredAt']: nowStamp(), [path.inboxItem(req.from, newId('n'))]: why }).catch(() => {});
      done(); return;
    }
    // Anyone else waiting on the time that just moved hears it's gone, and a
    // request that offered it is taken back. (Only this team's own requests:
    // the rules let a coach close no one else's.)
    Object.entries(state.requests).forEach(([id2, q]) => {
      if (id2 === rid || !reqOpen(q) || q.st !== 'pending') return;
      const asked = q.to === req.to && q.want === req.want, offered = q.from === req.to && q.give === req.want;
      if (!asked && !offered) return;
      const at = nowStamp();
      res.updates[path.request(fieldId, id2) + '/st'] = asked ? 'declined' : 'cancelled';
      res.updates[path.request(fieldId, id2) + '/answeredAt'] = at;
      res.updates[path.inboxItem(asked ? q.from : q.to, newId('n'))] = { text: `Your change request with ${teamName(state, req.to)} is off: their ${fmtKey(req.want, state.settings, slotAt(state.slots, req.want))} went to ${teamName(state, req.from)}.`.slice(0, 240), from: req.to, field: fieldId, kind: 'answer', at };
    });
    if (!opts.isBoard) {
      const said = Object.keys(res.updates).filter(k => k.indexOf('/log/') >= 0).map(k => res.updates[k].text)[0] || '';
      res.updates[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text: `${said.slice(0, -1)} on ${fieldName(fieldId)}.`.slice(0, 240), from: req.to, field: fieldId, kind: 'swap', at: now };
    }
    try { await saveTimes(fieldId, res.updates); } catch (e) { if (!e.told) window.showToast(e.why || 'Couldn’t save -- check your connection and try again.'); return; }
    window.showToast('Done. Both teams can see the change.', 'info');
    done();
  }
  async function turnDown(rid, opts, done) {
    const fieldId = view.fieldId, state = await loadField(fieldId), req = state.requests[rid], now = nowStamp();
    if (!req || req.st !== 'agreed') { window.showToast('That request was already answered.'); done(); return; }
    const text = `The coordinator turned down ${req.give ? 'the swap of' : ''} ${fmtKey(req.want, state.settings)}${req.give ? ' and ' + fmtKey(req.give, state.settings) : ''}. Nothing moved.`.replace('  ', ' ');
    const u = { [path.request(fieldId, rid) + '/st']: 'declined', [path.request(fieldId, rid) + '/answeredAt']: now };
    u[path.inboxItem(req.from, newId('n'))] = { text, from: req.to, field: fieldId, kind: 'answer', at: now };
    u[path.inboxItem(req.to, newId('n'))] = { text, from: req.to, field: fieldId, kind: 'answer', at: now };
    try { await put(u); } catch (e) { return; }
    done();
  }
  async function answer(rid, st, opts, done) {
    const fieldId = view.fieldId, state = cache[fieldId], req = state.requests[rid], now = nowStamp();
    if (!req) return;
    const u = { [path.request(fieldId, rid) + '/st']: st, [path.request(fieldId, rid) + '/answeredAt']: now };
    if (st === 'declined') u[path.inboxItem(req.from, newId('n'))] = { text: `${teamName(state, req.to)} is keeping ${fmtKey(req.want, state.settings)}.`, from: req.to, field: fieldId, kind: 'answer', at: now };
    // Its alert may still be on their phone, so they hear there's nothing to answer.
    if (st === 'cancelled' && reqOpen(req)) u[path.inboxItem(req.to, newId('n'))] = { text: `${teamName(state, req.from)} took back their request for ${fmtKey(req.want, state.settings)}. Nothing to answer.`, from: req.from, field: fieldId, kind: 'answer', at: now };
    try { await put(u); } catch (e) { return; }
    done();
  }

  /* ---------- Closing a night that has bookings on it ----------
     What a change to the closed nights takes off, and the message each team
     on it gets. Nothing is moved or deleted: a booking on a closed night
     stays put, crossed out, until someone moves it. */
  // Bookings that new block times would put on top of each other: [[a, b], ...].
  // A game is as long as its block, so a longer block can reach the next practice.
  function newOverlaps(state, next, from) {
    const all = flatSlots(state.slots).filter(x => x.date >= from && !x.st), out = [];
    const hit = (s, a, b) => meets({ start: a.time, end: runsTo(s, a) }, { start: b.time, end: runsTo(s, b) });
    all.forEach((a, i) => { for (let j = i + 1; j < all.length && all[j].date === a.date; j++) if (hit(next, a, all[j]) && !hit(state.settings, a, all[j])) out.push([a, all[j]]); });
    return out;
  }
  function closingTakes(state, next, from) {
    return flatSlots(state.slots).filter(x => x.date >= from && closedWhy(next, x.date) && !closedWhy(state.settings, x.date)).sort((a, b) => a.key.localeCompare(b.key));
  }
  function closingNotes(state, off, field, note) {
    const by = {};
    off.forEach(x => (x.kind === 'game' ? gameTeams(x) : [x.team]).forEach(t => { (by[t] = by[t] || []).push(x); }));
    return Object.keys(by).filter(t => state.teams[t]).map(t => {
      const list = by[t], say = list.slice(0, list.length > 3 ? 2 : 3).map(x => `${fmtDay(x.date)} ${fmtTime(x.time)} ${x.kind}`);
      if (list.length > 3) say.push(`${list.length - 2} more`);
      return { team: t, text: `${field} is closed${note ? ` (${note})` : ''}. Your ${say.length > 1 ? say.slice(0, -1).join(', ') + ' and ' : ''}${say[say.length - 1]} ${list.length > 1 ? 'are' : 'is'} off and need${list.length > 1 ? '' : 's'} a new time.`.slice(0, 240) };
    });
  }

  function wireSettings(el, opts, fields, state, done) {
    el.querySelectorAll('[data-add-block]').forEach(b => b.addEventListener('click', () => {
      b.insertAdjacentHTML('beforebegin', blockInputs({ start: '1730', end: '1930', kind: 'any' }));
      wireDel(el);
    }));
    el.querySelector('[data-add-hold]').addEventListener('click', e => { e.currentTarget.insertAdjacentHTML('beforebegin', holdInputs({ day: 6, start: '0800', end: '1600' })); wireDel(el); });
    el.querySelector('[data-add-team]').addEventListener('click', () => {
      el.querySelector('.fsTeamRows').insertAdjacentHTML('beforeend', teamRow('', { color: TEAM_COLORS[el.querySelectorAll('.fsTeamRow').length % TEAM_COLORS.length] }));
      const row = el.querySelector('.fsTeamRow:last-child');
      row.querySelector('[data-t="id"]').removeAttribute('readonly');
      row.querySelector('[data-t="name"]').addEventListener('input', e => {
        const idIn = row.querySelector('[data-t="id"]');
        if (!idIn.dataset.touched) idIn.value = slug(e.target.value);
      });
      row.querySelector('[data-t="id"]').addEventListener('input', e => { e.target.dataset.touched = '1'; });
      wireDel(el);
    });
    wireDel(el);
    const photoSlot = el.querySelector('[data-photo-slot]');
    if (photoSlot && window.FieldPhotos) window.FieldPhotos.get(view.fieldId).then(data => { const nm = fields && fields[view.fieldId] ? fields[view.fieldId].name : ""; photoSlot.innerHTML = window.FieldPhotos.settingHtml(view.fieldId, data, nm); window.FieldPhotos.wireSetting(photoSlot, view.fieldId, null, nm); });
    // What the field has, for the Directions pop-up (js/field-directions.js).
    const amSlot = el.querySelector('[data-amenity-slot]');
    if (amSlot && window.FieldDirections) window.FieldDirections.mountSetting(amSlot, view.fieldId);
    el.querySelector('[data-save-settings]').addEventListener('click', e => window.withBusyButton(e.currentTarget, 'Saving…', async () => {
      const fieldId = view.fieldId, get = k => el.querySelector(`[data-set="${k}"]`);
      const blocks = {};
      let bad = '';
      el.querySelectorAll('[data-day]').forEach(dayEl => {
        blocks[dayEl.dataset.day] = Array.from(dayEl.querySelectorAll('.fsSetBlock')).map(row => ({ start: toHHMM(row.querySelector('[data-b="start"]').value), end: toHHMM(row.querySelector('[data-b="end"]').value), kind: row.querySelector('[data-b="kind"]').value || 'any' }))
          .filter(b => b.start || b.end);
        blocks[dayEl.dataset.day].forEach(b => { if (!b.start || !b.end || b.end <= b.start) bad = `Check the ${DAY_LONG[dayEl.dataset.day]} block times.`; });
      });
      const holds = [...el.querySelectorAll('.fsSetHold')].map(row => { const v = k => row.querySelector(`[data-h="${k}"]`).value; return { day: Number(v('day')), start: toHHMM(v('start')), end: toHHMM(v('end')), why: v('why').trim().slice(0, 40) }; });
      if (holds.some(h => !h.start || !h.end || h.end <= h.start)) bad = 'Check the hours someone else has the field.';
      const num = (k, hi) => Math.max(0, Math.min(hi, Number(get(k).value) || 0));
      const settings = {
        seasonStart: get('seasonStart').value, seasonEnd: get('seasonEnd').value,
        gameStart: get('gameStart').value, gameEnd: get('gameEnd').value,
        homeGames: num('homeGames', 30), gameEarliest: toHHMM(get('gameEarliest').value),
        practiceMin: num('practiceMin', 180), practiceMax: num('practiceMax', 180),
        practiceDoneEarly: toHHMM(get('practiceDoneEarly').value), practiceDoneLate: toHHMM(get('practiceDoneLate').value),
        lateFrom: get('lateFrom').value,
        practicesPerWeek: num('practicesPerWeek', 7), gamesCount: get('gamesCount').checked, minPractices: num('minPractices', 40), planTeams: num('planTeams', 20),
        blackouts: get('blackouts').value.split(/\s+/).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)),
        closedDays: [...el.querySelectorAll('[data-closed-day]')].filter(x => x.checked).map(x => Number(x.dataset.closedDay)),
        closedNote: get('closedNote').value.trim().slice(0, 80), holds,
        cbFacility: get('cbFacility').value.trim().slice(0, 60), cbSpace: get('cbSpace').value.trim().slice(0, 60),
        firstPick: get('firstPick').value, firstPickUntil: get('firstPickUntil').value,
        blocks,
      };
      if (settings.firstPick && !settings.firstPickUntil) bad = 'Pick the date everyone else can book from.';
      if (!settings.seasonStart || !settings.seasonEnd || settings.seasonEnd < settings.seasonStart) bad = 'Check the season dates.';
      else if (!settings.gameStart || !settings.gameEnd || settings.gameEnd < settings.gameStart) bad = 'Check the home game dates.';
      else if (settings.practiceMax < settings.practiceMin) bad = 'The longest practice is shorter than the shortest.';
      const teams = {};
      el.querySelectorAll('.fsTeamRow').forEach(row => {
        const id = slug(row.querySelector('[data-t="id"]').value), name = row.querySelector('[data-t="name"]').value.trim();
        if (!id && !name) return;
        if (!id || !name) { bad = 'Each team needs a name and an id.'; return; }
        const had = ((cache[fieldId] || {}).teams || {})[id] || {};
        teams[id] = clean({ name: name.slice(0, 40), nick: had.nick && NICK_RE.test(cleanNick(had.nick)) ? cleanNick(had.nick) : '', division: row.querySelector('[data-t="division"]').value.trim().slice(0, 40), gcName: row.querySelector('[data-t="gcName"]').value.trim().slice(0, 60), cbCode: row.querySelector('[data-t="cbCode"]').value.trim().slice(0, 40), color: row.querySelector('[data-t="color"]').value });
      });
      if (bad) { window.showToast(bad); return; }
      const removed = Object.keys(state.teams).filter(id => !teams[id]);
      if (removed.length && flatSlots(state.slots).some(x => removed.includes(x.team) && x.date >= today())) {
        if (!(await window.confirmModal(`${removed.map(id => teamName(state, id)).join(', ')} still ha${removed.length > 1 ? 've' : 's'} upcoming bookings. Remove anyway? Their bookings stay until you clear them.`))) return;
      }
      const onTop = newOverlaps(state, settings, today());
      if (onTop.length) { const [a, b] = onTop[0]; window.showToast(`Those times would put ${teamName(state, a.team)} (${fmtTime(a.time)}) and ${teamName(state, b.team)} (${fmtTime(b.time)}) on the field together ${fmtDay(a.date)}${onTop.length > 1 ? `, and ${onTop.length - 1} more` : ''}. Move one first.`); return; }
      // Closing nights that teams are already on: show who, and tell them.
      const closing = [{ id: fieldId, state }], allToo = el.querySelector('[data-closed-all]').checked;
      if (allToo) (await Promise.all(Object.keys(fields).filter(id => id !== fieldId && fields[id].live).map(id => loadField(id).then(st => ({ id, state: st }), () => null)))).forEach(x => { if (x) closing.push(x); });
      const taken = closing.map(x => ({ id: x.id, state: x.state, off: closingTakes(x.state, settings, today()) })).filter(x => x.off.length);
      if (taken.length) {
        const n = taken.reduce((a, x) => a + x.off.length, 0);
        const lines = taken.flatMap(x => x.off.map(o => `${fmtDay(o.date)} ${fmtTime(o.time)}: ${o.kind === 'game' ? gameTeams(o).map(t => teamName(x.state, t)).join(' and ') + ' game' : teamName(x.state, o.team) + ' practice'}${taken.length > 1 ? `, ${fieldName(x.id)}` : ''}`));
        if (!(await window.confirmModal(`Closing ${n === 1 ? 'that night takes this' : `those nights takes these ${n}`} off:\n${lines.slice(0, 12).join('\n')}${lines.length > 12 ? `\nand ${lines.length - 12} more` : ''}\n\nEach team gets a message that it needs a new time. Close?`))) return;
      }
      const field = Object.assign({}, fields[fieldId], { live: get('live').checked });
      try {
        await window.dbUpdate({ [path.settings(fieldId)]: settings, [path.teams(fieldId)]: Object.keys(teams).length ? teams : null, [`${path.fields()}/${fieldId}`]: field, [path.logItem(fieldId, newId('l'))]: { text: 'The league updated this field’s settings.', team: '', at: nowStamp() } });
      } catch (err) { return; }
      let also = '';
      if (el.querySelector('[data-closed-all]').checked) {
        // Copy only the closed nights to the other fields; nothing else of theirs changes.
        const others = Object.keys(fields).filter(id => id !== fieldId);
        const saved = await Promise.all(others.map(id => window.dbGet(path.settings(id)).catch(() => null)));
        const u = {};
        others.forEach((id, i) => {
          const base = path.settings(id);
          u[`${base}/closedDays`] = settings.closedDays.length ? settings.closedDays : null;
          u[`${base}/closedNote`] = settings.closedNote || null;
          u[`${base}/blackouts`] = settings.blackouts.length ? settings.blackouts : null;
          if (!saved[i]) u[`${base}/placeholder`] = true; // still the starter numbers
        });
        try { await window.dbUpdate(u); also = ` Closed nights copied to ${others.length} other field${others.length === 1 ? '' : 's'}.`; } catch (err) { also = ' The other fields didn’t take the closed nights.'; }
      }
      const told = {}, at = nowStamp();
      const heard = new Set();
      taken.filter(x => x.id === fieldId || !/didn’t take/.test(also)).forEach(x => closingNotes(x.state, x.off, fieldName(x.id), settings.closedNote).forEach(m => {
        told[path.inboxItem(m.team, newId('n'))] = { text: m.text, from: m.team, field: x.id, kind: 'board', at }; heard.add(m.team);
      }));
      if (heard.size) try { await window.dbUpdate(told); also += ` ${plural(heard.size, 'team')} told.`; } catch (err) { also += ' The teams weren’t told, so send them a message.'; }
      window.showToast('Settings saved.' + also, 'info');
      view.panel = 'week';
      done();
    }));
  }
  function wireDel(el) {
    el.querySelectorAll('[data-del-block]').forEach(b => { b.onclick = () => b.closest('.fsSetBlock').remove(); });
    el.querySelectorAll('[data-del-team]').forEach(b => { b.onclick = () => b.closest('.fsTeamRow').remove(); });
  }
  function slug(s) { return String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

  // Unread count for a nav badge without drawing the tab.
  async function unreadCount(teamId) {
    const inbox = await loadInbox(teamId);
    return Object.values(inbox).filter(n => n && !n.read).length;
  }

  // Everything a team has, on every field that's on, plus its games off the
  // league's fields: {games, practices}. Throws when it can't all be read, so
  // nobody takes a bad signal for "no games". Two callers at once share a read.
  const teamReads = {};
  function readTeam(teamId) {
    if (!teamReads[teamId]) teamReads[teamId] = readTeamNow(teamId).finally(() => { delete teamReads[teamId]; });
    return teamReads[teamId];
  }
  async function readTeamNow(teamId) {
    const [fields, away] = await Promise.all([loadFields(), loadAway(teamId)]);
    const games = [], practices = [], on = [];
    await Promise.all(Object.keys(fields).filter(id => fields[id].live).map(async fid => {
      const [settings, teams, slots] = await Promise.all([window.dbGet(path.settings(fid)), window.dbGet(path.teams(fid)), window.dbGet(path.slots(fid))]);
      if (!teams || !teams[teamId]) return;
      on.push(fid);
      const st = { settings: mergeSettings(settings, fid), teams: withNicks(teams), slots: slots || {} }, f = fields[fid];
      flatSlots(st.slots).filter(x => involves(x, teamId)).forEach(x => {
        // closed: the league closed that night after it was booked (a
        // blackout or a closed weekday), so families see it's off.
        const closed = x.date >= st.settings.seasonStart && x.date <= st.settings.seasonEnd ? closedWhy(st.settings, x.date) : '';
        if (x.kind !== 'game') { practices.push({ key: x.key, date: x.date, t: x.time, end: endOf(st.settings, x), fieldId: fid, when: fmtKey(x.key, st.settings, x), what: 'Practice', field: f.name, site: f.site || '', kind: x.kind, note: x.note || '', closed }); return; }
        const visiting = x.oppTeam === teamId;
        games.push({ id: gameId(fid, x.key, x), named: !!x.id, date: x.date, t: x.time, fieldId: fid, opponent: visiting ? teamName(st, x.team) : oppName(st, x), homeAway: visiting ? 'Away' : 'Home',
          place: f.name + (f.site && f.name.indexOf(f.site) < 0 ? `, ${f.site}` : ''), note: x.note || '', st: x.st || (closed ? 'postponed' : ''), why: x.st ? '' : closed, at: x.at || 0 });
      });
    }));
    Object.keys(away).forEach(id => { const g = away[id]; if (g && g.date && g.t) games.push({ id, named: true, date: g.date, t: g.t, fieldId: '', opponent: g.opp || '', homeAway: g.ha === 'home' ? 'Home' : 'Away', place: g.place || '', note: g.note || '', st: OFF_WORDS[g.st] ? g.st : '', why: '', at: g.at || 0 }); });
    return { games: oneEach(games), practices: practices.sort((a, b) => a.key.localeCompare(b.key)), fields: on };
  }
  // When a booking ends: its own length, else the block's.
  function endOf(settings, x) {
    if (x.kind === 'practice' && x.mins) return addMins(x.time, x.mins);
    const b = blocksFor(settings, x.date, true).find(y => y.start === x.time);
    return b ? b.end : addMins(x.time, 90);
  }
  // One entry a game. A game's id in two places (a move that crossed with
  // another) is shown where it was put last; a booking with no id of its own
  // that landed where a moved game used to be is a different game.
  function oneEach(games) {
    const by = {};
    games.filter(g => g.named).forEach(g => { if (!by[g.id] || g.at > by[g.id].at) by[g.id] = g; });
    games.filter(g => !g.named).forEach(g => { let id = g.id; while (by[id]) id += '_2'; by[id] = Object.assign(g, { id }); });
    return Object.values(by).sort((a, b) => (a.date + a.t).localeCompare(b.date + b.t));
  }
  // A team's games, home and away, league field or not. Throws with no signal.
  const teamGames = teamId => teamId ? readTeam(teamId).then(x => x.games) : Promise.resolve([]);
  // A team's practices booked on the fields. (Its games come from teamGames,
  // through js/schedule.js.) [] when it has none or can't read.
  async function teamBookings(teamId, from) {
    if (!teamId) return [];
    try { return (await readTeam(teamId)).practices.filter(x => x.date >= (from || '')); } catch (e) { return []; }
  }
  // The same for js/practices.js: {list, fields}, fields being the ones this
  // team is on now, so a missing booking there really was taken off. Throws
  // when it can't read, so a bad signal never looks like "taken off".
  const teamPractices = teamId => teamId ? readTeam(teamId).then(x => ({ list: x.practices, fields: x.fields })) : Promise.resolve({ list: [], fields: [] });
  /* ---------- The same writes, for other pages ----------
     The simple Practice Schedule page (schedule.html, js/simple-schedule.js)
     and the email/spreadsheet intake (js/schedule-intake.js) book through
     these, so every way in follows the same checks and the same database
     rules as the Field Time tab. Each takes the field first. */
  async function onField(fieldId, fn) { view.fieldId = fieldId; await loadField(fieldId); return fn(cache[fieldId]); }
  // A plan from planImport (rows from the simple page's "every week", a
  // spreadsheet row or an email) -> saved one booking at a time, so the
  // rules check each one and a block someone took meanwhile is just
  // skipped. Nights off in the plan save too. {saved, failed}
  async function savePlan(fieldId, plan, opts, source) {
    const state = await loadField(fieldId), now = nowStamp();
    let saved = 0, lost = false; const failed = [];
    const offs = {};
    plan.filter(p => p.ok && p.off).forEach(p => {
      const u = offs[p.row.team] = offs[p.row.team] || JSON.parse(JSON.stringify((state.unavail || {})[p.row.team] || {}));
      if (p.row.date) { u.dates = u.dates || {}; u.dates[p.row.date] = true; } else { u.days = u.days || {}; u.days[p.row.day] = true; }
      u.confirmed = true;
    });
    for (const team of Object.keys(offs)) { try { await window.dbPut(path.unavail(team), offs[team]); } catch (e) { failed.push(`${teamName(state, team)} nights off`); } }
    for (const p of plan.filter(x => x.ok && !x.off)) {
      const rec = Object.assign({}, p.rec, { at: now, by: (opts && opts.name) || '' });
      // Once the signal is gone the rest would each wait it out too: stop there.
      if (lost) { failed.push(p.text); p.saved = false; continue; }
      try { await saveNew(fieldId, p.key, rec, opts, { quiet: true }); saved++; p.saved = true; } catch (e) { failed.push(p.text); p.saved = false; lost = e instanceof TypeError; }
    }
    if (saved) {
      const teams = Array.from(new Set(plan.filter(p => p.saved).map(p => p.rec.team)));
      // One line for each team, and the same notes a single booking sends:
      // the board hears about a coach's, a team hears about the board's.
      const u = {}, board = !!(opts && opts.isBoard);
      teams.forEach(t => {
        const mine = plan.filter(p => p.saved && p.rec.team === t), first = mine.map(p => p.key).sort()[0];
        const games = mine.filter(p => p.rec.kind === 'game').length, what = [mine.length - games && plural(mine.length - games, 'practice'), games && plural(games, 'home game')].filter(Boolean).join(' and ');
        u[path.logItem(fieldId, newId('l'))] = { text: `${teamName(state, t)} booked ${what}, starting ${fmtKey(first, state.settings)}.`.slice(0, 240), team: t, k: 'book', at: now };
        if (!board) u[path.inboxItem(LEAGUE_INBOX, newId('n'))] = { text: `${teamName(state, t)} booked ${what}, starting ${fmtKey(first, state.settings)} on ${fieldName(fieldId)}${source ? ' ' + source : ''}.`.slice(0, 240), from: t, field: fieldId, kind: 'book', at: now };
        else if (t !== opts.teamId) u[path.inboxItem(t, newId('n'))] = { text: `The league booked ${what} for you on ${fieldName(fieldId)}, starting ${fmtKey(first, state.settings)}.`.slice(0, 240), from: t, field: fieldId, kind: 'board', at: now };
      });
      await window.dbUpdate(u, undefined, { quiet: true }).catch(() => {});
    }
    return { saved, failed, lost };
  }
  // A short note from one team's coach to another team's (or every team
  // on the field when to is '*'), into their Messages. The rules let a
  // coach of a team on the field write a new message to any team's inbox.
  // to === LEAGUE_INBOX sends it to the league coordinator (the board),
  // whose Messages read that inbox; only the board can read it.
  // The team's coach names their team. '' takes the name off (back to the
  // league's slot name). Returns '' when saved, or why not.
  async function renameTeam(fieldId, teamId, nick, opts) {
    const v = cleanNick(nick);
    if (v && !NICK_RE.test(v)) return 'Use letters, numbers and spaces, up to 24 characters.';
    const state = await loadField(fieldId);
    const t = state.teams[teamId];
    if (!t) return 'That team isn’t on this field.';
    const before = t.name, full = v ? `${t.division ? t.division + ' ' : ''}${v}` : (t.slotName || t.name);
    // Two teams with one name can't be told apart, here or in the season
    // files, whichever field they're on.
    let lists;
    try { lists = await Promise.all(Object.keys(await loadFields()).map(id => window.dbGet(path.teams(id)))); } catch (e) { return 'That didn’t save. Try again.'; }
    const taken = lists.some(l => { const teams = withNicks(l || {}); return Object.keys(teams).some(id => id !== teamId && teams[id] && String(teams[id].name || '').toLowerCase() === full.toLowerCase()); });
    if (taken) return `Another team is already ${full}. Pick another name.`;
    try { await window.dbPut(`${path.teams(fieldId)}/${teamId}/nick`, v || null); } catch (e) { return 'That didn’t save. Try again.'; }
    if (full !== before) await window.dbUpdate({ [path.logItem(fieldId, newId('l'))]: { text: `${before} is now ${full}.`, team: teamId, at: nowStamp() } }).catch(() => {});
    await loadField(fieldId);
    return '';
  }
  async function sendNote(fieldId, from, to, text, opts) {
    const state = await loadField(fieldId), now = nowStamp();
    const who = from ? teamName(state, from) : 'The league';
    const targets = to === '*' ? Object.keys(state.teams).filter(id => id !== from) : [to];
    const toName = to === '*' ? 'every coach' : to === LEAGUE_INBOX ? 'the coordinator' : teamName(state, to);
    const u = {};
    targets.forEach(t => { u[path.inboxItem(t, newId('n'))] = { text: `${who}: ${String(text).trim()}`.slice(0, 240), from: from || t, field: fieldId, kind: 'note', at: now }; });
    if (from && to !== from) u[path.inboxItem(from, newId('n'))] = { text: `You to ${toName}: ${String(text).trim()}`.slice(0, 240), from, field: fieldId, kind: 'sent', at: now, read: true };
    try { await put(u, from ? { check: Object.keys(u).pop() } : {}); } catch (e) { return false; }
    return true;
  }
  // The page can be minutes old: `team` is who held the time on the screen
  // they tapped. If someone else has it now, nothing happens and they're told.
  function stillTheirs(st, key, team, fn) {
    const slot = slotAt(st.slots, key);
    if (slot && (!team || slot.team === team)) return fn(slot);
    window.showToast(slot ? `That time changed a moment ago. ${teamName(st, slot.team)} has it now.` : 'That time changed a moment ago. It’s open now.');
    return 'changed';
  }
  const api = {
    loadFields, loadField, loadAllAway, loadInbox, savePlan, sendNote, LEAGUE_INBOX, renameTeam, NICK_RE,
    book: (f, key, team, mins, note, opts) => onField(f, () => book(key, team, 'practice', {}, note, null, opts, mins)),
    // A game two coaches on the field arrange themselves (T-ball: "practices
    // and/or games", nothing scored). Same checks and rules as the board's.
    bookGame: (f, key, team, oppTeam, note, opts) => onField(f, () => book(key, team, 'game', { oppTeam }, note, null, opts, 0)),
    bookGameVs: (f, key, team, vs, note, opts) => onField(f, () => book(key, team, 'game', vs, note, null, opts, 0)),
    gameNow, gameTimes, moveGame, setGameOff, saveAwayGame, dropAwayGame, loadAway,
    release: (f, key, opts, team) => onField(f, st => stillTheirs(st, key, team, slot => release(key, slot, opts))),
    offerSwap: (f, key, on, opts, team) => onField(f, st => stillTheirs(st, key, team, slot => offerSwap(key, slot, on, opts))),
    ask: (f, key, me, give, note, opts, why, team) => onField(f, st => stillTheirs(st, key, team, slot => ask(key, slot, me, give, note, opts, why))),
    accept: (f, rid, opts) => onField(f, () => accept(rid, opts, () => {})),
    decline: (f, rid, opts) => onField(f, () => answer(rid, 'declined', opts, () => {})),
    withdraw: (f, rid, opts) => onField(f, () => answer(rid, 'cancelled', opts, () => {})),
    approve: (f, rid, opts) => onField(f, () => approve(rid, opts, () => {})),
    turnDown: (f, rid, opts) => onField(f, () => turnDown(rid, opts, () => {})),
    markRead: async (team, ids) => { const u = {}; ids.forEach(id => { u[path.inboxItem(team, id) + '/read'] = true; }); if (ids.length) await window.dbUpdate(u).catch(() => {}); },
    saveOff: (team, rec) => window.dbPut(path.unavail(team), rec),
  };

  window.FieldSchedule = {
    api,
    render, unreadCount, teamGames, teamBookings, teamPractices, loadFields, DEFAULT_FIELDS, DEFAULT_SETTINGS, FIELD_SETTINGS, GC_COLUMNS,
    _test: { otherGames, otherGamesCsv, exportTeams, offWord, teamName, gameId, newGameId, firstDay, oneEach, moveWhy, awayAt, weekUse, withNicks, practiceLimit, blockKinds, involves, oppName, datesIn, daysIn, crossbarCsv, forTeam, shortName, shortTime, closedWhy, closedNoteFor, holdsFor, holdText, runsInto, runsTo, leftBlocks, takesToo, wetDay, gameTeams, opponentsFor, teamThatNight, gameLabel, nightUpdates, nightClash, isOff, firstPickWhy, seasonRows, offText, gamesCsv, practicesCsv, templateCsv, parseCsv, readTime, rowsFromTemplate, rowsFromText, planImport, blocksFor, mondayOf, weekDates, addDays, fmtTime, fmtKey, flatSlots, slotAt, practiceCount, gameCount, canBook, canChange, reqOpen, swapOver, closingTakes, newOverlaps, closingNotes, acceptUpdates, mergeSettings, practiceDoneBy, practiceLengths, seasonFit, seasonFitLines, toHHMM, slug, path, setView: v => Object.assign(view, v) },
  };
})();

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
     handleSheetRow(row, opts)              -> {field, team, status, wait, ask}
                                               row.what: practice, game, cancel, can't do, can do
                                               wait: the row isn't finished; ask: it needs a yes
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

  const realDate = d => T().addDays(d, 0) === d;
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
      // "4/31" would otherwise be saved under a day that isn't on any calendar.
      if (r.date && !r.problem && !realDate(r.date)) return Object.assign({}, r, { problem: `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8))} isn’t a real date.` });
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
    return T().leftBlocks(state, date)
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
  // What the database turned down at the last moment (someone else got there
  // first) isn't booked, whatever the plan said.
  function settle(planned) { planned.forEach(p => { if (p.ok && !p.off && p.saved === false) { p.ok = false; p.why = 'someone else took it just now, or it didn’t save'; p.date = p.key.split('/')[0]; } }); }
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
    settle(planned);
    const sum = Object.assign(summary(state, planned, teamId, today), { cancelled, cancelAsked: CANCEL.test(ownText(text)) && !cancelled.length });
    return { field: f, state, sum, text: reply(state, sum, opts) };
  }
  // What a row asks for. Blank is a practice; '' is a word we don't know.
  function whatOf(v) {
    const w = String(v || '').toLowerCase().replace(/[’`]/g, "'").trim();
    if (!w || /^prac/.test(w)) return 'practice';
    if (/^game/.test(w)) return 'game';
    if (/^(cancel|drop|call off)/.test(w)) return 'cancel';
    if (/^(can't|cant|cannot|off\b)/.test(w)) return 'off';
    if (/^can\b/.test(w)) return 'on';
    return '';
  }
  // "4/10" -> {date}, "Tuesdays" -> {day}, or {} when it's neither.
  function whenOf(state, v) {
    const s = cleanWhen(v, String(state.settings.seasonStart || root.todayIso()).slice(0, 4));
    let m = s.match(/^(20\d\d)-(\d\d)-(\d\d)$/), date = m ? s : '';
    if (!date && (m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) date = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (date) return { date };
    const days = T().daysIn(s.toLowerCase());
    return days.length === 1 ? { day: days[0] } : {};
  }
  const weekend = w => w.day === 0 || w.day === 6 || (!!w.date && [0, 6].includes(new Date(w.date + 'T12:00').getDay()));
  // The page's pop-up messages, kept: the reason a booking didn't go in.
  async function hear(fn) {
    const keep = root.showToast; let said = '';
    root.showToast = (m, kind) => { if (kind !== 'info') said = said || m; };
    try { return { got: await fn(), said }; } finally { root.showToast = keep; }
  }
  // The team a row names, and its field. A team that's on two fields goes to
  // the one with a time starting then.
  function placeFor(S, row) {
    const hits = [];
    Object.keys(S.st).sort((a, b) => (S.fields[a].order || 99) - (S.fields[b].order || 99)).forEach(f => { const team = findTeam(S.st[f], row.team); if (team) hits.push({ f, team }); });
    if (hits.length < 2) return hits[0] || null;
    return hits.find(h => {
      const st = S.st[h.f], w = whenOf(st, row.when), start = T().readTime(row.start, weekend(w));
      if (whatOf(row.what) === 'cancel') return !!w.date && Object.values((st.slots || {})[w.date] || {}).some(x => x && x.team === h.team);
      const day = w.date ? new Date(w.date + 'T12:00').getDay() : w.day;
      return (st.settings.blocks[day] || []).some(b => b.start === start);
    }) || hits[0];
  }
  // One sheet row {team, what, when, start, minutes, playing, note, line, yes}.
  async function handleSheetRow(row, opts) {
    opts = opts || {};
    const wait = status => ({ status: `Waiting for ${status}.`, wait: true });
    const what = whatOf(row.what);
    if (!what) return { status: `Not done: “${row.what}” isn’t one of the choices. Pick Practice, Game or Cancel.` };
    const no = what === 'cancel' ? 'Not cancelled' : what === 'off' || what === 'on' ? 'Not saved' : 'Not booked';
    if (!String(row.when || '').trim()) return wait('a day or a date');
    // opts.S: the fields as they were at the start of a run of rows. The one
    // this row is about is always read again.
    const A = FS().api, S = opts.S || await loadAll(), at = placeFor(S, row);
    if (!at) return { status: `${no}: no team called “${row.team}” on a league field.` };
    if (opts.S) S.st[at.f] = await A.loadField(at.f);
    if (!S.st[at.f].teams[at.team]) return { status: `${no}: ${row.team} just came off the schedule.` };
    const f = at.f, teamId = at.team, state = S.st[f], today = root.todayIso(), name = teamName(state, teamId);
    const w = whenOf(state, row.when), done = status => ({ field: f, team: teamId, status });
    if (!w.date && w.day == null) return done(`${no}: can’t read “${row.when}”. Type a date like 4/10, or a day like Tuesdays.`);
    if (w.date && !realDate(w.date)) return done(`${no}: “${row.when}” isn’t a real date.`);
    const start = String(row.start || '').trim() ? T().readTime(row.start, weekend(w)) : '';
    if (String(row.start || '').trim() && !start) return done(`${no}: can’t read the start time “${row.start}”.`);
    const who = { name: opts.label || 'league spreadsheet', teamId, isBoard: false }, from = opts.source || 'from the league spreadsheet';

    if (what === 'on') {
      const u = JSON.parse(JSON.stringify((state.unavail || {})[teamId] || {})), key = w.date || String(w.day), list = w.date ? u.dates : u.days;
      if (!list || !list[key]) return done(`${name} wasn’t down as off then.`);
      delete list[key]; u.confirmed = true;
      await A.saveOff(teamId, u);
      return done(`Saved: ${name} can do ${w.date ? fmtShort(w.date) : DAY_LONG[w.day] + 's'} again.`);
    }
    if (what === 'cancel') {
      const mine = T().flatSlots(state.slots).filter(x => x.team === teamId && x.date >= today && (w.date ? x.date === w.date : new Date(x.date + 'T12:00').getDay() === w.day) && (!start || x.time === start));
      if (!mine.length) return done(`Not cancelled: ${name} has nothing booked ${w.date ? fmtShort(w.date) : DAY_LONG[w.day] + 's'}${start ? ' at ' + T().fmtTime(start) : ''}.`);
      const say = x => `${fmtShort(x.date)} at ${T().fmtTime(x.time)} (${x.kind === 'game' ? T().gameLabel(state, x, teamId, true).replace('Game', 'game') : 'practice'})`;
      if (mine.length > 1 && !row.yes) return Object.assign(done(`That’s ${mine.length} times, ${say(mine[0])} to ${say(mine[mine.length - 1])}. Type yes in this cell to cancel them all, or put one date in the row.`), { ask: true });
      const off = [], kept = [];
      for (const x of mine) {
        if (x.locked) { kept.push(`${say(x)} is locked in LYBS Team`); continue; }
        // As the league, so the team gets a message: anyone with the Sheet can type here.
        const r = await hear(() => A.release(f, x.key, { name: who.name, isBoard: true }, teamId));
        if (r.got === false || r.got === 'changed') kept.push(`${say(x)}: ${r.said || 'it didn’t save, try again'}`); else off.push(say(x));
      }
      return done([off.length ? `Cancelled: ${off.join('; ')}` : '', kept.length ? `Not cancelled: ${kept.join('; ')}` : ''].filter(Boolean).join('. ') + '.');
    }
    if (what === 'game') {
      const vs = String(row.playing || '').trim().slice(0, 60);
      if (!w.date) return done('Not booked: a game needs a date, like 5/4.');
      if (!start) return wait('a start time');
      if (!vs) return wait('who they’re playing');
      const oppTeam = findTeam(state, vs), key = `${w.date}/${start}`, note = String(row.note || '').trim().slice(0, 120);
      const label = `${fmtShort(w.date)} at ${T().fmtTime(start)}`;
      const r = await hear(() => (oppTeam ? A.bookGame(f, key, teamId, oppTeam, note, who) : A.bookGameVs(f, key, teamId, { opp: vs }, note, who)));
      if (r.got !== true) {
        const open = T().leftBlocks(state, w.date).filter(b => T().canBook(state, teamId, `${w.date}/${b.start}`, 'game', today, 0, oppTeam).ok).map(b => T().fmtTime(b.start));
        return done(`Not booked: ${label} (${(r.said || 'it didn’t save, try again').replace(/\.$/, '')}${open.length ? `; games can start that day at ${open.join(', ')}` : ''}).`);
      }
      return done(`Booked: ${label}, ${name} vs ${oppTeam ? teamName(state, oppTeam) : `${vs} (not one of our teams on this field)`}.`);
    }
    if (what === 'practice' && !start) return wait('a start time');
    const rows = what === 'off' ? [Object.assign({ team: teamId, kind: 'off', note: row.note || '', line: row.line }, w)] : rowsFromSheet(state, [Object.assign({}, row, { team: teamId })]);
    const planned = plan(state, rows, today), saved = await A.savePlan(f, planned, who, from);
    settle(planned);
    if (what === 'off' && saved.failed.length) return done('Not saved: try again.');
    return done(status(summary(state, planned, teamId, today)));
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
      const closed = t.closedWhy(s, d), blocks = t.leftBlocks(state, d);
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

  root.ScheduleIntake = { whatOf, whenOf, grid, claimCell, handleEmail, handleSheetRow, loadAll, fieldForTeam, findTeam, rowsFromSheet, rowsFromEmail, cancelsFromEmail, plan, summary, reply, status, cleanWhen };
})(typeof window !== 'undefined' ? window : this);
