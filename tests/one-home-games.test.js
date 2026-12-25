// Run: node tests/one-home-games.test.js
// One home for games: a game is added, moved, postponed or cancelled in LYBS
// Coaches (js/field-schedule.js), and LYBS Select (js/schedule.js) shows it
// with this team's pitch counts, notes and Going or Not going still on it.
// Pretend phones share one pretend database. Made-up teams and names only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8');
const F = 'marshall-lower', T1 = 'majors-blue', T2 = 'majors-red', SLOTS = `fieldSched/slots/${F}`;
const clone = v => JSON.parse(JSON.stringify(v === undefined ? null : v));
let clock = new Date('2027-05-01T12:00:00Z').getTime();

function phone(db, o) {
  o = o || {};
  const get = p => clone(p.split('/').reduce((x, k) => (x == null ? undefined : x[k]), db));
  const set = (p, v) => { const ks = p.split('/'), last = ks.pop(), x = ks.reduce((y, k) => (y[k] = y[k] || {}), db); if (v === null) delete x[last]; else x[last] = clone(v); };
  const toasts = [], writes = []; let n = 0;
  class D extends Date { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } }
  const ctx = vm.createContext({ console, Date: D, URLSearchParams, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (url, r) => {
      r = r || {}; const p = url.replace(/^https:\/\/x\.test\//, '').replace(/\.json.*$/, ''), m = r.method || 'GET', body = r.body && JSON.parse(r.body);
      if (me.off) throw new ctx.TypeError('Failed to fetch');
      const reply = (s, v) => ({ ok: s < 300, status: s, json: async () => clone(v) });
      if (m === 'GET') return o.refuseRead && o.refuseRead(p) ? reply(401) : reply(200, get(p));
      const u = m === 'PATCH' ? body : { [p]: body };
      if (o.before) await o.before(u);
      if (o.refuse && o.refuse(u)) return reply(401);
      if ((r.headers || {})['if-match'] && get(p) != null) return reply(412);
      writes.push(Object.keys(u)); Object.keys(u).forEach(k => set(k, u[k]));
      return reply(200, body);
    } });
  vm.runInContext('window = globalThis', ctx);
  Object.assign(ctx, { FIREBASE_DB_URL: 'https://x.test', firebaseAuthed: async u => u, showToast: t => toasts.push(t), uid: p => (p || '') + (o.name || 'x') + (++n), todayIso: () => new D().toISOString().slice(0, 10), escapeHtml: s => String(s),
    teamPath: (t, p) => `teams/${t}/${p}`, publicSchedulePath: (t, p) => `publicSchedule/${t}/${p}`, LeagueTeams: { ensureLoaded: async () => {} }, TeamConfig: { current: () => ({}) },
    timeForInput: t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})\s*(am|pm)?/i); if (!m) return ''; const h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') || (!m[3] && Number(m[1]) >= 12) ? 12 : 0); return `${String(h).padStart(2, '0')}:${m[2]}`; } });
  ['list-sync.js', 'backend.js', 'field-schedule.js', 'rsvp.js', 'schedule.js'].forEach(f => vm.runInContext(read(f), ctx));
  const me = { A: ctx.FieldSchedule.api, S: ctx.Schedule, R: ctx.Rsvp, FS: ctx.FieldSchedule, ctx, toasts, writes, get, set, off: false,
    look: async t => { clock += 25000; await ctx.Schedule.ensureLoaded(t || T1); await new Promise(r => setTimeout(r, 5)); return clone(ctx.Schedule.getGames(t || T1)); } };
  return me;
}
const nights = [{ start: '1730', end: '1930', kind: 'any' }];
const league = () => ({ fieldSched: { fields: { [F]: { live: true, name: 'Marshall Park Baseball', site: 'Marshall Park' } }, teams: { [F]: { [T1]: { name: 'Majors Blue' }, [T2]: { name: 'Majors Red' } } },
  settings: { [F]: { seasonStart: '2027-04-05', seasonEnd: '2027-06-20', gameStart: '2027-04-05', gameEnd: '2027-06-20', homeGames: 0, gameEarliest: '1700', practicesPerWeek: 2, blocks: { 1: nights, 2: nights, 3: nights, 4: nights, 5: nights } } } } });
const coach = { isBoard: false, name: 'Pat', teamId: T1 }, board = { isBoard: true, name: 'Bo', teamId: '' };
const at = key => ({ field: F, key });
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };

(async () => {
  await ok('a game added in LYBS Coaches shows once in LYBS Select, for both teams, and on the public page', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
    assert.strictEqual(await c.A.bookGameVs(F, '2027-05-04/1730', T1, { oppTeam: T2 }, 'white jerseys', coach), true);
    const mine = await s.look(), theirs = await s.look(T2);
    assert.strictEqual(mine.length, 1); assert.strictEqual(theirs.length, 1);
    assert.deepStrictEqual([mine[0].date, mine[0].gameTime, mine[0].opponent, mine[0].homeAway, mine[0].location, mine[0].coachNote], ['2027-05-04', '17:30', 'Majors Red', 'Home', 'Marshall Park Baseball', 'white jerseys']);
    assert.deepStrictEqual([theirs[0].opponent, theirs[0].homeAway], ['Majors Blue', 'Away']);
    assert.strictEqual(mine[0].id, theirs[0].id, 'one game, one id');
    assert.strictEqual(s.get(`publicSchedule/${T1}/games`)[0].opponent, 'Majors Red');
    assert.strictEqual((await s.FS.teamBookings(T1, '')).length, 0, 'and not again as a field booking');
    const w = s.writes.length; await s.look(); await s.look(); assert.strictEqual(s.writes.length, w, 'nothing new, nothing saved');
  });
  await ok('a move keeps pitch counts, notes and Going, and pitches stay on the day they were thrown', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach);
    let [g] = await s.look();
    await s.S.saveGame(T1, Object.assign({}, g, { notes: 'bring ice', pitchCounts: [{ id: 'p1', name: 'Ada A', pitches: 31 }] }), g);
    await s.R.ensureLoaded(T1); await s.R.set(T1, s.R.gameKey(g.sg), 'Pat Family', 'in');
    assert.strictEqual(await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), true, c.toasts.join('|'));
    const list = await s.look(); assert.strictEqual(list.length, 1); const m = list[0];
    assert.deepStrictEqual([m.id, m.date, m.notes, m.pitchCounts.length, m.pitchCounts[0].on], [g.id, '2027-05-11', 'bring ice', 1, '2027-05-04']);
    await s.R.ensureLoaded(T1, true); assert.strictEqual(s.R.answers(T1, s.R.gameKey(m.sg))['Pat Family'], 'in');
    assert.strictEqual(s.get(`${SLOTS}/2027-05-04/1730`), null); assert.strictEqual(s.get(`fieldSched/nights/2027-05-04/${T1}`), null);
    assert.deepStrictEqual(s.get(`fieldSched/nights/2027-05-11/${T1}`), { f: F, t: '1730' });
  });
  await ok('a game booked before games had ids keeps its answers and counts through a move, and a new game in the old slot is its own', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
    c.set(`${SLOTS}/2027-05-04/1730`, { team: T1, kind: 'game', opp: 'Ashford', at: 1 }); c.set(`fieldSched/nights/2027-05-04/${T1}`, { f: F, t: '1730' });
    let [g] = await s.look(); assert.strictEqual(s.R.gameKey(g.sg), s.R.fieldKey(F, '2027-05-04', '1730'), 'the key answers were always saved under');
    await s.S.saveGame(T1, Object.assign({}, g, { pitchCounts: [{ id: 'p1', name: 'Ada A', pitches: 20 }] }), g);
    await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-12/1730'), coach, T1);
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Birch Hill' }, '', coach);
    const list = await s.look(); assert.deepStrictEqual(list.map(x => [x.date, x.opponent, (x.pitchCounts || []).length]), [['2027-05-04', 'Birch Hill', 0], ['2027-05-12', 'Ashford', 1]]);
    // even one an old copy of the app booked there, with no id
    c.set(`${SLOTS}/2027-05-04/1730`, { team: T1, kind: 'game', opp: 'Cedar', at: 9 });
    assert.deepStrictEqual((await s.look()).map(x => [x.opponent, (x.pitchCounts || []).length]), [['Cedar', 0], ['Ashford', 1]]);
  });
  await ok('postponed and cancelled show as that, back on clears it, and a closed night reads as off', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach);
    await c.A.setGameOff(at('2027-05-04/1730'), 'postponed', coach, T1); assert.strictEqual((await s.look())[0].status, 'postponed');
    assert.strictEqual(s.get(`publicSchedule/${T1}/games`)[0].status, 'postponed');
    await c.A.setGameOff(at('2027-05-04/1730'), 'cancelled', coach, T1); assert.strictEqual((await s.look())[0].status, 'cancelled');
    await c.A.setGameOff(at('2027-05-04/1730'), '', coach, T1); assert.strictEqual((await s.look())[0].status, undefined);
    c.set(`fieldSched/settings/${F}/blackouts`, ['2027-05-04']);
    const [g] = await s.look(); assert.deepStrictEqual([g.status, g.why], ['postponed', 'Field closed']);
  });
  await ok('an away game books no field, moves like any other, and two coaches adding it make one', async () => {
    const db = league(), a = phone(db, { name: 'a' }), b = phone(db, { name: 'b' }), s = phone(db, { name: 's' });
    const g = { date: '2027-05-06', t: '1800', opp: 'Ashford', place: 'Ashford Common', ha: 'away' };
    const [x, y] = await Promise.all([a.A.saveAwayGame(T1, '', g, coach), b.A.saveAwayGame(T1, '', g, coach)]);
    assert.ok(x || y); assert.strictEqual(Object.keys(s.get(`fieldSched/away/${T1}`)).length, 1);
    assert.strictEqual(await a.A.saveAwayGame(T1, '', g, coach), false, 'a second try says it’s there'); assert.match(a.toasts.pop(), /already have a game then, vs Ashford/);
    assert.strictEqual(s.get(SLOTS), null); assert.strictEqual(s.get('fieldSched/nights'), null);
    let [m] = await s.look(); assert.deepStrictEqual([m.homeAway, m.location, m.gameTime], ['Away', 'Ashford Common', '18:00']);
    await s.S.saveGame(T1, Object.assign({}, m, { pitchCounts: [{ id: 'p', name: 'Gus C', pitches: 12 }] }), m);
    // rained out there, and Lunenburg hosts it instead; then it goes back
    assert.strictEqual(await a.A.moveGame({ away: T1, id: m.sg }, at('2027-05-13/1730'), coach, T1), true, a.toasts.join('|'));
    let l = await s.look(); assert.deepStrictEqual(l.map(z => [z.date, z.homeAway, z.pitchCounts.length]), [['2027-05-13', 'Home', 1]]); assert.strictEqual(s.get(`fieldSched/away/${T1}`) && Object.keys(s.get(`fieldSched/away/${T1}`)).length, 0);
    assert.strictEqual(await a.A.moveGame(at('2027-05-13/1730'), { date: '2027-05-20', t: '1830', place: 'Ashford Common', ha: 'away' }, coach, T1), true);
    l = await s.look(); assert.deepStrictEqual(l.map(z => [z.id, z.date, z.homeAway, z.pitchCounts.length]), [[m.id, '2027-05-20', 'Away', 1]]);
  });
  await ok('games typed into LYBS Select stay until matched, then become one with everything on them', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }), s2 = phone(db, { name: 't' });
    db.teams = { [T1]: { schedule: [
      { id: 'g1', date: '2027-05-04', gameTime: '6:00 PM', opponent: 'Ashford', homeAway: 'Home', location: 'Marshall', pitchCounts: [{ id: 'p1', name: 'Ada A', pitches: 40 }], ourScore: 5, oppScore: 2 },
      { id: 'g2', date: '2027-05-08', gameTime: '10:00', opponent: 'Birch Hill', homeAway: 'Away' }], rsvp: { 'g-g1': { Kim: { a: 'out', n: 'Kim', at: 1 } } } } };
    assert.deepStrictEqual((await s.look()).map(x => [x.id, !!x.typed]), [['g1', true], ['g2', true]]);
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford Majors' }, '', board);
    let l = await s.look(); assert.deepStrictEqual(l.map(x => [x.id, !!x.typed, x.gameTime, x.ourScore, (x.pitchCounts || []).length]), [['g1', false, '17:30', 5, 1], ['g2', true, '10:00', undefined, 0]]);
    await s.R.ensureLoaded(T1); assert.strictEqual(s.R.answers(T1, s.R.gameKey(l[0].sg)).Kim, 'out', 'an answer under its old name still counts');
    // once matched, a move can't bring the typed one back
    await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-14/1730'), board, T1);
    l = await s2.look(); assert.deepStrictEqual(l.map(x => [x.id, x.date]), [['g2', '2027-05-08'], ['g1', '2027-05-14']]);
    // a coach says which one it is when the day doesn't say so
    await c.A.saveAwayGame(T1, '', { date: '2027-05-15', t: '1000', opp: 'Birch Hill', ha: 'away' }, board);
    l = await s.look(); assert.strictEqual(l.length, 3); const typed = l.find(x => x.typed), sg = l.find(x => x.date === '2027-05-15').sg;
    assert.ok(s.S.unlinked(T1).some(x => x.sg === sg)); await s.S.linkGame(T1, typed.id, sg);
    assert.deepStrictEqual((await s2.look()).map(x => [x.id, x.date, !!x.typed]), [['g1', '2027-05-14', false], ['g2', '2027-05-15', false]]);
  });
  await ok('two coaches log pitches on a new game at the same moment: one game, both counts', async () => {
    const db = league(), c = phone(db, { name: 'c' }), a = phone(db, { name: 'a' }), b = phone(db, { name: 'b' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach);
    const [ga] = await a.look(), [gb] = await b.look();
    await a.S.saveGame(T1, Object.assign({}, ga, { pitchCounts: [{ id: 'pa', name: 'Ada A', pitches: 40 }] }), ga);
    await b.S.saveGame(T1, Object.assign({}, gb, { pitchCounts: [{ id: 'pb', name: 'Gus C', pitches: 22 }] }), gb);
    const l = await a.look(); assert.strictEqual(l.length, 1); assert.deepStrictEqual(l[0].pitchCounts.map(p => p.id).sort(), ['pa', 'pb']);
  });
  await ok('taken off in LYBS Coaches: it goes, unless pitches were logged on it, even the same minute', async () => {
    const db = league(), c = phone(db, { name: 'c' }), a = phone(db, { name: 'a' }), b = phone(db, { name: 'b' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach); await c.A.bookGameVs(F, '2027-05-06/1730', T1, { opp: 'Birch Hill' }, '', coach);
    await a.look(); const [g1, g2] = await b.look();
    await c.A.release(F, '2027-05-04/1730', coach, T1); await c.A.release(F, '2027-05-06/1730', coach, T1);
    await b.S.saveGame(T1, Object.assign({}, g2, { pitchCounts: [{ id: 'p', name: 'Ada A', pitches: 50 }] }), g2); // b hasn't heard yet
    const l = await a.look(); assert.deepStrictEqual(l.map(x => [x.opponent, !!x.gone, x.pitchCounts.length]), [['Birch Hill', true, 1]]);
    assert.ok(g1);
  });
  await ok('nobody’s coach changes a game that isn’t theirs, or one the league locked', async () => {
    const db = league(), c = phone(db, { name: 'c' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { oppTeam: T2 }, '', board); c.set(`${SLOTS}/2027-05-04/1730/locked`, true);
    assert.strictEqual(await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), 'changed'); assert.match(c.toasts.pop(), /league set this game/);
    assert.strictEqual(await c.A.setGameOff(at('2027-05-04/1730'), 'cancelled', { isBoard: false, teamId: T2, name: 'R' }, T2), 'changed');
    assert.ok(c.get(`${SLOTS}/2027-05-04/1730`)); assert.strictEqual(c.get(`${SLOTS}/2027-05-04/1730`).st, undefined);
    assert.strictEqual(await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), board), true); assert.strictEqual(c.get(`${SLOTS}/2027-05-11/1730`).locked, true);
    assert.match(Object.values(c.get(`fieldSched/inbox/${T2}`)).pop().text, /moved to Tue May 11/);
  });
  await ok('a lineup made for a game day goes with the game when it moves', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }); vm.runInContext(read('lineup-builder.js'), s.ctx);
    const L = s.ctx.LineupBuilder._test, lus = [{ id: 'l1', date: '2027-05-04', slots: [] }, { id: 'l2', date: '2027-05-05', slots: [] }];
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach); const [g] = await s.look();
    assert.strictEqual(L.tieToGames(lus, await s.look()), true); assert.strictEqual(lus[0].game, g.sg); assert.strictEqual(lus[1].game, undefined);
    await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1);
    L.tieToGames(lus, await s.look()); assert.deepStrictEqual(lus.map(l => l.date), ['2027-05-11', '2027-05-05']);
    L.setDate(lus[0], '2027-05-20', T1); assert.strictEqual(lus[0].game, undefined, 'a date picked by hand is a coach’s own'); L.tieToGames(lus, await s.look()); assert.strictEqual(lus[0].date, '2027-05-20');
  });
  await ok('no signal shows the last copy and takes nothing off', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' });
    await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach); await s.look();
    s.off = true; assert.strictEqual((await s.look()).length, 1); s.off = false;
    const kept = s.get(`teams/${T1}/schedule`), t = phone(db, { name: 't', refuseRead: p => p.startsWith('fieldSched/') });
    assert.strictEqual((await t.look()).length, 1, 'a phone that can’t read the fields has the copy'); assert.deepStrictEqual(t.get(`teams/${T1}/schedule`), kept);
  });
  await ok('before the database rules know the new fields: games still book and show, nothing half saves', async () => {
    const db = league(), old = u => Object.keys(u).some(k => /^fieldSched\/away/.test(k) || (/^fieldSched\/slots/.test(k) && u[k] && (u[k].id || u[k].st)));
    const c = phone(db, { name: 'c', refuse: old, refuseRead: p => /^fieldSched\/away/.test(p) }), s = phone(db, { name: 's', refuseRead: p => /^fieldSched\/away/.test(p) });
    assert.strictEqual(await c.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach), true); assert.strictEqual((await s.look()).length, 1);
    assert.strictEqual(await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), false);
    assert.strictEqual((await s.look())[0].date, '2027-05-04');
  });
  console.log(`${n} passed`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
