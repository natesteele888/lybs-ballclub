// The real schedule.html scripts on a jsdom page, with a made-up league in
// the in-browser store (js/backend.js MOCK mode) and a pretend person signed
// in. Nothing leaves the page. Needs jsdom: NODE_PATH=<node_modules with jsdom>.
//   const p = await openPage({ now: '2027-05-04T19:00:00-04:00', who: 'coach', db: d => { ... } });
//   p.q(sel), p.tap(sel), p.type(sel, text), p.db(), p.write(path, value), p.refresh()
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.join(__dirname, '../..');
const KEY = 'lybsBallclubMockDb';
const wait = ms => new Promise(r => setTimeout(r, ms));

const WHO = {
  coach: { teamId: 'team-a', isCoach: true, isBoard: false, name: 'Pat Pretend', uid: 'u-a', kind: 'test', coachTeams: ['team-a'] },
  other: { teamId: 'team-b', isCoach: true, isBoard: false, name: 'Sam Sample', uid: 'u-b', kind: 'test', coachTeams: ['team-b'] },
  two: { teamId: 'team-a', isCoach: true, isBoard: true, name: 'Pat Pretend', uid: 'u-a', kind: 'test', coachTeams: ['team-a', 'team-b'], teamNames: { 'team-a': '10U Red', 'team-b': '10U Green' } },
  board: { teamId: '', isCoach: false, isBoard: true, isAdmin: true, name: 'Board Pretend', uid: 'u-board', kind: 'test', coachTeams: [] },
};
function league() {
  const nightly = [{ start: '1730', end: '1930', kind: 'any' }];
  const settings = { seasonStart: '2027-04-05', seasonEnd: '2027-06-04', gameStart: '2027-04-26', gameEnd: '2027-06-04', homeGames: 6, gameEarliest: '1730', practiceMin: 60, practiceMax: 90, practiceDoneEarly: '1915', practiceDoneLate: '2000', lateFrom: '2027-05-17', practicesPerWeek: 2, blocks: { 1: nightly, 2: nightly, 3: nightly, 4: nightly, 5: nightly, 6: [{ start: '0900', end: '1030', kind: 'practice' }] } };
  const teams = { 'team-a': { name: '10U Red', division: '10U Softball' }, 'team-b': { name: '10U Green', division: '10U Softball' } };
  return { fieldSched: { fields: { 'fitz-softball': { live: true } }, settings: { 'fitz-softball': settings }, teams: { 'fitz-softball': teams }, slots: { 'fitz-softball': {} } } };
}

function pretendServer(w, tree, mode) {
  const get = p => { const v = p.split('/').filter(Boolean).reduce((x, k) => (x == null ? null : x[k]), tree); return v === undefined ? null : JSON.parse(JSON.stringify(v)); };
  const set = (p, v) => { const ks = p.split('/').filter(Boolean), last = ks.pop(), at = ks.reduce((x, k) => (x[k] = x[k] || {}), tree); if (v === null) delete at[last]; else at[last] = JSON.parse(JSON.stringify(v)); };
  const net = { mode: typeof mode === 'function' ? mode : () => '', calls: [], get, set };
  w.FIREBASE_DB_URL = 'https://db.example.test'; w.DB_WAIT_MS = 400;
  w.fetch = async (url, r) => {
    r = r || {};
    if (!String(url).startsWith(w.FIREBASE_DB_URL)) throw new w.TypeError('Failed to fetch');
    const p = String(url).slice(w.FIREBASE_DB_URL.length + 1).replace(/\.json.*$/, ''), m = r.method || 'GET', body = r.body && JSON.parse(r.body);
    const how = net.mode(m, p, body), signal = r.signal; net.calls.push([m, p, how]);
    if (typeof how === 'number') await wait(how);
    if (how === 'gone') throw new w.TypeError('Failed to fetch');
    if (how === 'hang') return new Promise((ok, no) => { if (signal) signal.addEventListener('abort', () => no(new w.DOMException('Aborted', 'AbortError'))); });
    const reply = (status, v) => ({ ok: status < 300, status, json: async () => v });
    if (m === 'GET') return reply(200, get(p));
    if ((r.headers || {})['if-match'] && get(p) != null) return reply(412, null);
    if (m === 'PATCH') Object.keys(body).forEach(k => set(k, body[k])); else set(p, body);
    if (how === 'lost') throw new w.TypeError('Failed to fetch');
    return reply(200, body);
  };
  return net;
}

async function openPage(o) {
  o = o || {};
  const html = fs.readFileSync(path.join(ROOT, 'schedule.html'), 'utf8');
  const files = [...html.matchAll(/<script defer src="(js\/[a-z-]+\.js)\?v=\d+">/g)].map(m => m[1]);
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errors.push(String(e.detail || e.message)); });
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', { url: 'https://example.test/schedule.html', runScripts: 'outside-only', virtualConsole: vc });
  const w = dom.window, d = w.document, tree = league();
  if (o.db) o.db(tree);
  const start = new Date(o.now || '2027-05-04T19:00:00-04:00').getTime(), real = Date.now();
  w.eval('window.__at = 0; { const R = Date; window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + window.__at); } static now() { return R.now() + window.__at; } }; }');
  w.__at = start - real;
  w.localStorage.setItem(KEY, JSON.stringify(tree));
  ['Coach', 'Board'].forEach(k => w.localStorage.setItem('lybsScheduleTourDone' + k, '1'));
  if (!w.CSS) w.CSS = { escape: s => String(s).replace(/[^\w-]/g, c => '\\' + c) }; // older jsdom has none
  w.scrollTo = () => {}; w.requestAnimationFrame = f => w.setTimeout(f, 0);
  // o.wide: a computer's window, so the page draws its computer layout.
  w.matchMedia = m => ({ matches: !!o.wide && /min-width: 1024px/.test(m), addEventListener() {} });
  const saved = [], toasts = [];
  w.__ssSaveFile = (name, text) => { saved.push({ name, text }); };
  w.fetch = async () => { throw new w.TypeError('no network in tests'); };
  // o.net: the page talks to a pretend database server (js/backend.js's real
  // calls) instead of the in-browser store, so a test can weaken the signal.
  // net.mode(method, path) says what happens to a call: '' answers, 'gone'
  // never arrives, 'lost' lands but its answer doesn't come back, 'hang'
  // waits for good (until the page gives up on it), a number waits that long.
  const net = o.net ? pretendServer(w, tree, o.net) : null;
  w.SCHEDULE_CONFIG = Object.assign({}, o.config);
  w.DRILL_LAYER = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/drill-layer.json'), 'utf8'));
  if (o.who !== 'nobody') w.__ssTestWho = () => Object.assign({}, WHO[o.who || 'coach']);
  files.forEach(f => {
    w.eval(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (f === 'js/util.js') { const t = w.showToast; w.showToast = (m, k) => { toasts.push(m); t(m, k); }; }
    if (f === 'js/cloud-auth.js' && net) w.firebaseAuthed = async u => u;
    if (f === 'js/backend.js' && o.wrapDb) o.wrapDb(w);
  });
  for (let i = 0; i < 100 && !d.querySelector('.ssMain, [data-go-account], [data-retry]'); i++) await wait(20);
  await wait(60);
  const q = s => d.querySelector(s), tap = async s => { const el = typeof s === 'string' ? q(s) : s; if (!el) throw new Error('nothing to tap: ' + s); el.click(); await wait(60); };
  return {
    w, d, q, tap, saved, toasts, errors, wait, net,
    qa: s => [...d.querySelectorAll(s)],
    text: s => ((q(s) || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    type: async (s, v) => { const el = q(s); el.focus(); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); el.blur(); await wait(20); },
    db: () => JSON.parse(w.localStorage.getItem(KEY)),
    write: (p, v) => w.dbPut(p, v), // someone else's change
    refresh: async () => { await w.SimpleSchedule.liveRefresh(); await wait(60); }, // what a live change or the one-minute check does
    close: () => w.close(),
  };
}
// Runs named checks one after another and says which one broke.
async function checks(name, list) {
  let n = 0;
  for (const [what, fn] of list) { try { await fn(); n++; } catch (e) { console.error(`${name}: FAILED ${what}\n${e.stack}`); process.exit(1); } }
  console.log(`${name}: ${n} passed`); process.exit(0);
}
module.exports = { openPage, checks, wait };
