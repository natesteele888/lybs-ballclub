// Run: node tests/one-home-rules.test.js
// The database rules one home for games needs (docs/one-home-for-games.md;
// not live yet), tried on the page's own writes: a coach's moves pass, a
// stranger's don't, and what saves under today's rules still saves.
const assert = require('assert');
const { phone, league, coach, board, at, F, T1, T2, SLOTS } = require('./helpers/pretend-phones');
const { load, withGames, checker, gateCoach, gatePlayer, boardUser } = require('./helpers/rules-check');
const now = checker(load()), next = checker(withGames(load()));
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
// A phone the rules apply to: R the rules, who is signed in.
const as = (db, R, auth, name) => { const why = []; const p = phone(db, { name, refuse: u => { const w = R.write(db, u, auth); if (w) why.push(w); return !!w; }, refuseRead: q => /^fieldSched\/away/.test(q) && !R.read(db, q, auth) }); p.why = why; return p; };
const start = () => Object.assign(league(), { boardMembers: { 'board-1': true } });

(async () => {
  await ok('with the new rules a coach books, moves, postpones, cancels and takes off a game, on a field and away', async () => {
    const db = start(), c = as(db, next, gateCoach(T1), 'c'); const good = async (x, what) => assert.ok((await x) !== false && !c.why.length, `${what}: ${c.why.join(' | ')} ${c.toasts.join(' | ')}`);
    await good(c.A.bookGameVs(F, '2027-05-04/1730', T1, { oppTeam: T2 }, 'white', coach), 'book'); assert.ok(c.get(`${SLOTS}/2027-05-04/1730/id`));
    await good(c.A.setGameOff(at('2027-05-04/1730'), 'postponed', coach, T1), 'postpone'); await good(c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), 'move');
    await good(c.A.setGameOff(at('2027-05-11/1730'), 'cancelled', coach, T1), 'cancel'); await good(c.A.setGameOff(at('2027-05-11/1730'), '', coach, T1), 'back on'); await good(c.A.release(F, '2027-05-11/1730', coach, T1), 'take off');
    const id = await c.A.saveAwayGame(T1, '', { date: '2027-05-06', t: '1800', opp: 'Ashford', place: 'Ashford Common', ha: 'away', note: 'two umps' }, coach); await good(id, 'away');
    await good(c.A.moveGame({ away: T1, id }, { date: '2027-05-07', t: '1800', place: '', ha: 'away' }, coach, T1), 'move away'); await good(c.A.moveGame({ away: T1, id }, at('2027-05-12/1730'), coach, T1), 'to the field');
    await good(c.A.moveGame(at('2027-05-12/1730'), { date: '2027-05-13', t: '1800', ha: 'home' }, coach, T1), 'off the field'); await good(c.A.setGameOff({ away: T1, id }, 'cancelled', coach, T1), 'cancel away'); await good(c.A.dropAwayGame(T1, id), 'take off away');
    assert.deepStrictEqual(Object.keys(c.get('fieldSched/nights/2027-05-11') || {}), []);
    const b = as(db, next, boardUser, 'b'); assert.ok(await b.A.saveAwayGame(T2, '', { date: '2027-05-06', t: '1800', opp: 'Ashford', ha: 'home' }, board)); assert.deepStrictEqual(b.why, []);
  });
  await ok('they stop another team’s coach, a family and a stranger, and refuse nonsense', async () => {
    const db = start(), g = { date: '2027-05-06', t: '1800', opp: 'Ashford', ha: 'away', at: 1 }, w = (u, auth) => next.write(db, u, auth), A = `fieldSched/away/${T1}/g1`;
    assert.strictEqual(w({ [A]: g }, gateCoach(T1)), '');
    [gateCoach(T2), gatePlayer(T1), { uid: 'x', provider: 'anonymous', token: {} }, null].forEach(a => assert.match(w({ [A]: g }, a), /not allowed/));
    assert.match(w({ 'fieldSched/away/zz-made-up/g1': g }, gateCoach('zz-made-up')), /not allowed/); assert.strictEqual(w({ 'fieldSched/away/zz-made-up/g1': g }, boardUser), '');
    [{ date: 'May 6' }, { t: '6pm' }, { ha: 'road' }, { st: 'late' }, { extra: 1 }, { opp: 'x'.repeat(61) }, { at: 'now' }].forEach(x => assert.match(w({ [A]: Object.assign({}, g, x) }, gateCoach(T1)), /not valid/, JSON.stringify(x)));
    assert.ok(next.read(db, `fieldSched/away/${T1}`, gatePlayer(T1))); assert.ok(!next.read(db, `fieldSched/away/${T1}`, { uid: 'x', provider: 'anonymous', token: {} })); assert.ok(!next.read(db, `fieldSched/away/${T1}`, null));
    assert.match(w({ [`${SLOTS}/2027-05-06/1730`]: { team: T1, kind: 'practice', st: 'cancelled', at: 1 } }, gateCoach(T1)), /not valid/, 'a practice has no such word');
  });
  await ok('two phones moving one game at the same moment: it ends up in one place', async () => {
    const db = start(), a = as(db, next, gateCoach(T1), 'a'), b = as(db, next, gateCoach(T1), 'b'); await a.A.bookGameVs(F, '2027-05-04/1730', T1, { opp: 'Ashford' }, '', coach);
    await Promise.all([a.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), b.A.moveGame(at('2027-05-04/1730'), at('2027-05-12/1730'), coach, T1)]);
    assert.strictEqual(a.A && Object.values(a.get(SLOTS)).flatMap(d => Object.values(d || {})).length, 1);
    const id = await a.A.saveAwayGame(T1, '', { date: '2027-05-20', t: '1800', opp: 'Birch Hill', ha: 'away' }, coach);
    await Promise.all([a.A.moveGame({ away: T1, id }, at('2027-05-21/1730'), coach, T1), b.A.moveGame({ away: T1, id }, at('2027-05-24/1730'), coach, T1)]);
    assert.strictEqual((await a.look()).filter(g => g.opponent === 'Birch Hill').length, 1); assert.strictEqual(Object.values(a.get(SLOTS)).flatMap(d => Object.values(d || {})).length, 2);
  });
  await ok('today’s rules: practices and new games save as before, a move is refused whole, and the new rules take everything today’s take', async () => {
    const db = start(), c = as(db, now, gateCoach(T1), 'c');
    assert.strictEqual(await c.A.book(F, '2027-05-03/1730', T1, 90, '', coach), true); assert.strictEqual(await c.A.bookGameVs(F, '2027-05-04/1730', T1, { oppTeam: T2 }, '', coach), true, c.why.join('|'));
    assert.strictEqual(c.get(`${SLOTS}/2027-05-04/1730/id`), null); const was = c.get('fieldSched');
    assert.strictEqual(await c.A.moveGame(at('2027-05-04/1730'), at('2027-05-11/1730'), coach, T1), false); assert.deepStrictEqual(c.get('fieldSched'), was);
    const plain = { [`${SLOTS}/2027-05-05/1730`]: { team: T1, kind: 'game', opp: 'Ashford', at: 1 }, [`fieldSched/nights/2027-05-05/${T1}`]: { f: F, t: '1730' } };
    assert.strictEqual(now.write(db, plain, gateCoach(T1)), ''); assert.strictEqual(next.write(db, plain, gateCoach(T1)), '');
  });
  console.log(`${n} passed`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
