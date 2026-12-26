// Pretend phones that share one pretend database, running the real
// js/backend.js, js/field-schedule.js, js/schedule.js and js/rsvp.js.
// Made-up teams only. Used by tests/one-home-*.test.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '../../js', f), 'utf8');
const F = 'marshall-lower', T1 = 'majors-blue', T2 = 'majors-red', SLOTS = `fieldSched/slots/${F}`;
const clone = v => JSON.parse(JSON.stringify(v === undefined ? null : v));
let clock = new Date('2027-05-01T12:00:00Z').getTime();

function phone(db, o) {
  o = o || {};
  const get = p => clone(p.split('/').reduce((x, k) => (x == null ? undefined : x[k]), db));
  const set = (p, v) => { const ks = p.split('/'), last = ks.pop(), x = ks.reduce((y, k) => (y[k] = y[k] || {}), db); if (v === null) delete x[last]; else x[last] = clone(v); };
  const toasts = [], writes = []; let n = 0;
  class D extends Date { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } }
  const ctx = vm.createContext({ console, Date: D, URLSearchParams, AbortController, DB_WAIT_MS: 300, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, r) => {
      r = r || {}; const p = url.replace(/^https:\/\/x\.test\//, '').replace(/\.json.*$/, ''), m = r.method || 'GET', body = r.body && JSON.parse(r.body);
      if (me.off) throw new (vm.runInContext('TypeError', ctx))('Failed to fetch');
      // me.weak(method): '' answers; 'gone' never arrives; 'lost' lands but its answer doesn't come back; 'hang' waits until the page gives up.
      const how = me.weak ? me.weak(m, p) : '';
      if (how === 'gone') throw new (vm.runInContext('TypeError', ctx))('Failed to fetch');
      if (how === 'hang') return new Promise((ok, no) => r.signal.addEventListener('abort', () => no(new Error('Aborted'))));
      const reply = (s, v) => ({ ok: s < 300, status: s, json: async () => clone(v) });
      if (m === 'GET') return o.refuseRead && o.refuseRead(p) ? reply(401) : reply(200, get(p));
      const u = m === 'PATCH' ? body : { [p]: body };
      if (o.before) await o.before(u);
      if (o.refuse && o.refuse(u)) return reply(401);
      if ((r.headers || {})['if-match'] && get(p) != null) return reply(412);
      writes.push(Object.keys(u)); Object.keys(u).forEach(k => set(k, u[k]));
      if (how === 'lost') throw new (vm.runInContext('TypeError', ctx))('Failed to fetch');
      return reply(200, body);
    } });
  vm.runInContext('window = globalThis', ctx);
  Object.assign(ctx, { FIREBASE_DB_URL: 'https://x.test', firebaseAuthed: async u => u, showToast: t => toasts.push(t), uid: p => (p || '') + (o.name || 'x') + (++n), todayIso: () => new D().toISOString().slice(0, 10), escapeHtml: s => String(s),
    teamPath: (t, p) => `teams/${t}/${p}`, publicSchedulePath: (t, p) => `publicSchedule/${t}/${p}`, LeagueTeams: { ensureLoaded: async () => {} }, TeamConfig: { current: () => ({}) },
    timeForInput: t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})\s*(am|pm)?/i); if (!m) return ''; const h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') || (!m[3] && Number(m[1]) >= 12) ? 12 : 0); return `${String(h).padStart(2, '0')}:${m[2]}`; } });
  ['list-sync.js', 'backend.js', 'field-schedule.js', 'rsvp.js', 'schedule.js', 'practices.js', 'up-next.js', 'calendar-family.js'].forEach(f => vm.runInContext(read(f), ctx));
  ctx.timeSortKey = t => ctx.timeForInput(t) || '99:99';
  const me = { P: ctx.Practices, U: ctx.UpNext, A: ctx.FieldSchedule.api, S: ctx.Schedule, R: ctx.Rsvp, FS: ctx.FieldSchedule, ctx, toasts, writes, get, set, off: false,
    // The team's practices as LYBS Select has them: the list, the field bookings nobody typed, and the cards a family sees.
    practices: async t => { t = t || T1; clock += 25000; await ctx.Practices.ensureLoaded(t); await new Promise(r => setTimeout(r, 5)); const items = clone(ctx.Practices.getItems(t)), left = clone(ctx.Practices.onField(t));
      return { items, left, cards: clone(ctx.UpNext.buildEvents({ practices: items, field: left }, ctx.todayIso())) }; },
    look: async t => { clock += 25000; await ctx.Schedule.ensureLoaded(t || T1); await new Promise(r => setTimeout(r, 5)); return clone(ctx.Schedule.getGames(t || T1)); } };
  return me;
}
const nights = [{ start: '1730', end: '1930', kind: 'any' }];
const league = () => ({ fieldSched: { fields: { [F]: { live: true, name: 'Marshall Park Baseball', site: 'Marshall Park' } }, teams: { [F]: { [T1]: { name: 'Majors Blue' }, [T2]: { name: 'Majors Red' } } },
  settings: { [F]: { seasonStart: '2027-04-05', seasonEnd: '2027-06-20', gameStart: '2027-04-05', gameEnd: '2027-06-20', homeGames: 0, gameEarliest: '1700', practicesPerWeek: 2, blocks: { 1: nights, 2: nights, 3: nights, 4: nights, 5: nights } } } } });
const coach = { isBoard: false, name: 'Pat', teamId: T1 }, board = { isBoard: true, name: 'Bo', teamId: '' };
const at = key => ({ field: F, key });
module.exports = { nights, phone, league, coach, board, at, clone, read, vm, F, T1, T2, SLOTS };
