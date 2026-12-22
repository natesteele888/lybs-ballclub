// Run: node tests/schedule-alerts.test.js
// Checks js/schedule-alerts.js (the Team Schedule's phone alerts) with
// stand-ins for the phone: what a coach picks is saved with the phone's
// address, a board member who coaches can have board and team alerts on
// one phone, turning one off leaves the other, and iPhones get the right
// step (home screen first, iOS 16.4 or newer). Made-up ids only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = x => JSON.parse(JSON.stringify(x)); // values from the test's own sandbox
const src = fs.readFileSync(path.join(__dirname, '../js/schedule-alerts.js'), 'utf8');

function phone(o) {
  o = o || {};
  const store = {}, db = {}, shown = [];
  let perm = o.perm || 'default', tok = 'tok-1', deleted = 0;
  const reg = { showNotification: (t, b) => { shown.push({ t, b }); return Promise.resolve(); } };
  const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const nav = { userAgent: o.ua || 'Mozilla/5.0 (Linux; Android 14; SM-S911U) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36', maxTouchPoints: o.touch || 0, standalone: !!o.standalone,
    serviceWorker: { register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(reg) } };
  const win = {
    navigator: nav, localStorage: ls, atob: s => Buffer.from(s, 'base64').toString('binary'),
    matchMedia: () => ({ matches: !!o.standalone }),
    SCHEDULE_CONFIG: { push: { vapidKey: 'v', senderId: 's', appId: 'a' } },
    FIREBASE_DB_URL: 'https://test-db.firebaseio.com', FIREBASE_API_KEY: 'k',
    getFirebaseIdToken: async () => 'x.' + Buffer.from(JSON.stringify({ user_id: 'uid1' })).toString('base64') + '.y',
    dbPut: async (p, v) => { if (v === null) delete db[p]; else db[p] = JSON.parse(JSON.stringify(v)); },
    firebase: { initializeApp: () => ({}), messaging: () => ({ getToken: async () => tok, deleteToken: async () => { deleted++; } }) },
  };
  if (o.push !== false) win.PushManager = function () {};
  win.Notification = { get permission() { return perm; }, requestPermission: async () => (perm = o.answer || 'granted') };
  const ctx = vm.createContext(Object.assign({ console, Promise, JSON, Math, Object, Array, String, Number, URLSearchParams, Date, Buffer }, win));
  ctx.window = ctx;
  vm.runInContext(src, ctx);
  return { SA: ctx.ScheduleAlerts, db, store, shown, setTok: t => { tok = t; }, deleted: () => deleted };
}

(async () => {
  /* A coach on Android picks what they want, then turns alerts on. */
  let p = phone();
  assert.strictEqual(p.SA.state('sb10-blue'), 'off');
  assert.deepStrictEqual(plain(p.SA.prefs('sb10-blue')), { me: true, offer: true, open: true, book: true, swap: true, change: false }, 'defaults: everything but other changes');
  let r = await p.SA.turnOn('sb10-blue', 'coach', { me: true, offer: false, open: true, book: true, swap: false, change: false });
  assert(r.ok, 'turned on');
  const rec = p.db['schedPush/sb10-blue/uid1_' + p.store.lybsScheduleDevice];
  assert(rec && rec.t === 'tok-1' && rec.who === 'coach', 'phone saved for the team: ' + JSON.stringify(p.db));
  assert.deepStrictEqual(plain(rec.f), { me: true, offer: false, open: true, book: true, swap: false, change: false }, 'their picks saved with it');
  assert.strictEqual(p.SA.state('sb10-blue'), 'on');
  await new Promise(res => setTimeout(res, 0));
  assert.strictEqual(p.shown.length, 1, 'a sample banner right away');
  // Changing a pick while on saves straight to the list.
  r = await p.SA.setPrefs('sb10-blue', 'coach', Object.assign(p.SA.prefs('sb10-blue'), { change: true }));
  assert(r.ok && r.saved);
  assert.strictEqual(Object.values(p.db)[0].f.change, true, 'pick saved');

  /* The same phone, a board member who coaches: board alerts too. */
  await p.SA.turnOn('_league', 'coach');
  assert.strictEqual(Object.keys(p.db).length, 2, 'team and board alerts both kept: ' + Object.keys(p.db));
  assert(!('f' in p.db[Object.keys(p.db).find(k => k.startsWith('schedPush/_league/'))]), 'board record has no picks');
  assert.strictEqual(p.SA.state('_league'), 'on');
  await p.SA.turnOff('_league');
  assert.strictEqual(p.SA.state('_league'), 'off');
  assert.strictEqual(p.SA.state('sb10-blue'), 'on', 'turning off board alerts leaves team alerts on');
  assert.strictEqual(p.deleted(), 0, 'the phone keeps its address while any alert is on');
  // A new address from Firebase gets saved on the next visit.
  p.setTok('tok-2');
  await p.SA.refresh(t => (t === 'sb10-blue' ? 'coach' : ''));
  assert.strictEqual(Object.values(p.db)[0].t, 'tok-2', 'new address saved');
  assert.strictEqual(Object.values(p.db)[0].f.change, true, 'picks kept on refresh');
  await p.SA.forget();
  assert.strictEqual(Object.keys(p.db).length, 0, 'sign-out turns every alert off');
  assert.strictEqual(p.deleted(), 1);

  /* A phone set up before Dec 22 ({teamId, key}) still reads as on. */
  p = phone({ perm: 'granted' });
  p.store.lybsScheduleAlerts = JSON.stringify({ teamId: '_league', key: 'uid1_old' });
  assert.strictEqual(p.SA.state('_league'), 'on', 'older saved shape still works');

  /* Families get no picks. */
  p = phone();
  await p.SA.turnOn('sb10-blue', 'family');
  assert(!('f' in Object.values(p.db)[0]), 'family record has no picks');

  /* iPhone: home screen first; then iOS 16.4 or newer. */
  const iphone = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v.replace('_', '.')} Mobile/15E148 Safari/604.1`;
  assert.strictEqual(phone({ ua: iphone('17_2') }).SA.state('x'), 'iphone', 'in Safari: add to home screen first');
  assert.strictEqual(phone({ ua: iphone('17_2'), standalone: true }).SA.state('x'), 'off', 'from the home screen: ready');
  assert.strictEqual(phone({ ua: iphone('16_1'), standalone: true, push: false }).SA.state('x'), 'iosold', 'too old: update iOS');
  assert.strictEqual(phone({ ua: iphone('16_3') }).SA.state('x'), 'iosold', 'too old, even in Safari');
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15';
  assert.strictEqual(phone({ ua: ipad, touch: 5 }).SA.state('x'), 'iphone', 'an iPad that says it is a Mac');
  assert.strictEqual(phone({ ua: ipad, touch: 0 }).SA.state('x'), 'off', 'a real Mac is not an iPad');
  r = await phone({ ua: iphone('17_2') }).SA.turnOn('x', 'coach', {});
  assert(!r.ok, 'never asks an iPhone in Safari, where it cannot work');
  r = await phone({ answer: 'denied' }).SA.turnOn('x', 'coach', {});
  assert.strictEqual(r.why, 'blocked');

  console.log('schedule-alerts: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
