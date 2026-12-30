// Two or more people booking overlapping times on one field at the same
// moment: the app's own booking code (js/field-schedule.js, js/backend.js)
// against the real rules (database.rules.json) in the database emulator.
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/overlap-rules.emulator.mjs"
// Made-up teams and accounts only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import vm from 'vm';
import assert from 'assert';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update } = require('firebase/database');
const read = f => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'demo-ballclub', database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 } });
const F = 'mcnally', R = 'fieldSched', D = '2099-05-06';
const P1 = { start: '1700', end: '1830', kind: 'practice' }, P2 = { start: '1830', end: '2000', kind: 'practice' }, G = { start: '1730', end: '1945', kind: 'game' };
const week = [P1, G, P2], teams = ['majors-black', 'majors-blue', 'minors-black', 'minors-blue'];
await env.clearDatabase();
await env.withSecurityRulesDisabled(async c => {
  const db = c.database();
  await set(ref(db, `${R}/fields/${F}`), { name: 'McNally Park', live: true });
  await set(ref(db, `${R}/settings/${F}`), { seasonStart: '2099-04-01', seasonEnd: '2099-06-18', gameStart: '2099-04-26', gameEnd: '2099-06-18', homeGames: 40, gameEarliest: '1730', practiceMin: 60, practiceMax: 90, practiceDoneEarly: '2000', practiceDoneLate: '2000', lateFrom: '2099-05-17', practicesPerWeek: 0, blocks: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, week])) });
  for (const [i, t] of teams.entries()) { await set(ref(db, `${R}/teams/${F}/${t}`), { name: 'Team ' + 'ABCD'[i] }); await set(ref(db, `access/${t}/u-${t}`), 'coach'); await set(ref(db, `homeTeam/u-${t}`), t); }
  await set(ref(db, 'boardMembers/boardU'), true);
});
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = uid => { const now = Math.floor(Date.now() / 1000); return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, uid, aud: 'demo-ballclub', iss: 'https://securetoken.google.com/demo-ballclub', iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', firebase: { sign_in_provider: 'google.com', identities: {} } })}.`; };
let sent = 0, turnedAway = 0;
function phone(uid) {
  let c = 0; const toasts = [];
  const ctx = vm.createContext({ console, URLSearchParams, setTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, r) => { const res = await fetch(url, r); if (r && r.method === 'PATCH') { sent++; if (!res.ok) turnedAway++; } return res; }, TypeError });
  ctx.window = ctx; ctx.FIREBASE_DB_URL = 'http://127.0.0.1:9000';
  ctx.firebaseAuthed = async u => `${u}?ns=demo-ballclub&auth=${token(uid)}`;
  ctx.showToast = t => toasts.push(t); ctx.uid = p => (p || '') + uid + (++c); ctx.todayIso = () => '2099-04-02'; ctx.escapeHtml = String;
  vm.runInContext(read('backend.js'), ctx); vm.runInContext(read('field-schedule.js'), ctx);
  return { A: ctx.FieldSchedule.api, T: ctx.FieldSchedule._test, toasts, uid };
}
const coach = t => Object.assign(phone('u-' + t), { opts: { name: 'C', teamId: t }, t }), board = Object.assign(phone('boardU'), { opts: { name: 'B', isBoard: true } });
const day = async d => { let v; await env.withSecurityRulesDisabled(async c => { v = (await get(ref(c.database(), `${R}/slots/${F}/${d}`))).val() || {}; }); return v; };
const T = board.T, addDays = (n) => T.addDays(D, n);
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('PASS ' + name); };
const cs = teams.map(coach);

await ok('one coach, then another: the rules take both, and the count goes up', async () => {
  assert.equal(await cs[0].A.book(F, `${D}/1700`, teams[0], 90, '', cs[0].opts), true, cs[0].toasts.join('|'));
  assert.equal(await cs[1].A.book(F, `${D}/1830`, teams[1], 90, '', cs[1].opts), true, cs[1].toasts.join('|'));
  await env.withSecurityRulesDisabled(async c => assert.equal((await get(ref(c.database(), `${R}/rev/${F}/${D}`))).val(), 2));
});
await ok('60 nights, everyone at once (two practices, a game, the board): never an overlap, never an empty field', async () => {
  for (let i = 1; i <= 60; i++) {
    const d = T.addDays('2099-04-27', i % 40), use = await day(d); if (Object.keys(use).length) continue;
    const r = await Promise.all([
      cs[0].A.book(F, `${d}/1700`, teams[0], 90, '', cs[0].opts), cs[1].A.book(F, `${d}/1830`, teams[1], 90, '', cs[1].opts),
      cs[2].A.bookGame(F, `${d}/1730`, teams[2], teams[3], '', cs[2].opts), board.A.book(F, `${d}/1700`, teams[3], 90, '', board.opts)]);
    const got = Object.keys(await day(d)).sort().join();
    assert(['1700', '1700,1830', '1730', '1830'].includes(got), `${d}: ${got}`);
    assert.equal(r.filter(Boolean).length, got.split(',').length, 'each one told the truth about whether it was booked');
  }
});
console.log(`  (${sent} saves sent, ${turnedAway} turned away by the rules)`);
await ok('board and coach at the same second, 20 nights, game against practice: exactly one', async () => {
  await env.withSecurityRulesDisabled(async c => { await set(ref(c.database(), `${R}/slots`), null); await set(ref(c.database(), `${R}/nights`), null); await set(ref(c.database(), `${R}/rev`), null); });
  for (let i = 0; i < 20; i++) {
    const d = T.addDays('2099-04-27', i), r = await Promise.all([board.A.bookGame(F, `${d}/1730`, teams[2], teams[3], '', board.opts), cs[i % 2].A.book(F, `${d}/${i % 3 ? 1700 : 1830}`, teams[i % 2], 90, '', cs[i % 2].opts)]);
    assert.equal(Object.keys(await day(d)).length, 1); assert.equal(r.filter(Boolean).length, 1);
  }
});
const db = uid => env.authenticatedContext(uid, { email: uid + '@example.com', firebase: { sign_in_provider: 'google.com' } }).database();
await ok('the count only goes up by one, and only for people who can see the schedule', async () => {
  const p = `${R}/rev/${F}/2099-06-01`, c = db('u-' + teams[0]);
  await assertSucceeds(set(ref(c, p), 1)); await assertFails(set(ref(c, p), 1)); await assertFails(set(ref(c, p), 3)); await assertFails(set(ref(c, p), null)); await assertSucceeds(set(ref(db('boardU'), p), 2));
  await assertFails(set(ref(db('stranger'), p), 3)); await assertFails(get(ref(db('stranger'), p))); await assertFails(set(ref(env.unauthenticatedContext().database(), p), 3)); await assertFails(set(ref(c, `${R}/rev/${F}/soon`), 1));
});
await ok('today’s app, which doesn’t know the count, still books', async () => {
  await assertSucceeds(update(ref(db('u-' + teams[0])), { [`${R}/slots/${F}/2099-06-02/1700`]: { team: teams[0], kind: 'practice', mins: 90, at: 1 } }));
});
await ok('the board can save hours someone else has the field', async () => { await assertSucceeds(set(ref(db('boardU'), `${R}/settings/${F}/holds`), [{ day: 6, start: '0800', end: '1600', why: 'Travel club' }])); });
console.log(`overlap-rules: ${n} checks passed`);
await env.cleanup(); process.exit(0);
