// Run: node tests/one-practice.test.js
// A practice typed into LYBS Select and also booked on a field in LYBS Team
// shows once (js/practices.js), and a real second practice still shows.
// Pretend phones share one pretend database. Made-up teams and names only.
const assert = require('assert');
const { phone, league, coach, F, T1, SLOTS, nights } = require('./helpers/pretend-phones');
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
const D = '2027-05-04', K = `${D}/1730`; // a Tuesday; the block runs 5:30 to 7:30
const eq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);
const cards = x => x.cards.map(e => [e.date, e.mins, e.place, e.status]);
const start = o => { const db = league(); return { db, c: phone(db, { name: 'c' }), s: phone(db, { name: 's' }), f: phone(db, { name: 'f' }) , ...o }; };
const type = (s, o) => s.P.saveItem(T1, Object.assign({ type: 'practice', date: D, time: '17:30', location: 'Marshall Park' }, o));
const book = (c, key, mins) => c.A.book(F, key || K, T1, mins || 90, '', coach);
const HERE = 'Marshall Park Baseball', shown = [[D, 1050, HERE, '']];

(async () => {
  await ok('typed first or booked first, it shows once: list, cards, month, public page', async () => {
    for (const typedFirst of [true, false]) {
      const { c, s, f } = start();
      if (typedFirst) { await s.practices(); await type(s, { notes: 'cleats' }); }
      assert.strictEqual(await book(c), true, c.toasts.join('|'));
      if (!typedFirst) { await s.practices(); await type(s, { notes: 'cleats' }); }
      for (const p of [s, f]) { const x = await p.practices(); eq(cards(x), shown); eq(x.left, []); eq(x.items.map(i => [i.onField, i.notes]), [[true, 'cleats']]); }
      eq(s.get(`publicSchedule/${T1}/practices`).map(p => [p.date, p.time, p.location]), [[D, '17:30', HERE]]);
      eq(s.get(`teams/${T1}/practices`).map(p => [p.location, p.fs]), [['Marshall Park', `${F}/${K}`]], 'what was typed is kept');
      const w = s.writes.length; await s.practices(); await s.practices(); assert.strictEqual(s.writes.length, w, 'nothing new, nothing saved');
    }
  });
  await ok('the ways coaches write the field and the time', async () => {
    const same = [{ location: '' }, { location: 'marshall' }, { location: 'Marshall lower' }, { location: 'Marshall Park, Lunenburg MA' }, { location: 'Marshall baseball field' }, { location: 'lower field' }, { time: '' }, { time: '5:30 PM' }, { time: '17:15' }, { time: '17:00' }, { time: '18:00' }];
    const not = [{ location: 'Marshall upper' }, { location: 'Marshall softball' }, { location: 'Riverside gym' }, { location: 'McNally Park' }, { time: '16:30' }, { time: '19:00' }, { time: '09:00' }, { type: 'cage' }, { type: 'film' }, { date: '2027-05-05' }];
    for (const [list, count] of [[same, 1], [not, 2]]) for (const o of list) {
      const { c, s } = start(); await book(c); await s.practices(); await type(s, o);
      assert.strictEqual((await s.practices()).cards.length, count, JSON.stringify(o));
    }
  });
  await ok('a real second practice the same day still shows, typed or booked', async () => {
    const { db, c, s } = start();
    db.fieldSched.settings[F].blocks[2] = [nights[0], { start: '1930', end: '2100', kind: 'any' }];
    await book(c); await s.practices();
    await type(s, {}); await type(s, { time: '16:00', location: 'Riverside gym' }); await type(s, { time: '19:30' });
    let x = await s.practices(); eq(x.cards.map(e => e.mins), [960, 1050, 1170]);
    await c.A.book(F, `${D}/1930`, T1, 60, '', Object.assign({}, coach, { isBoard: true }));
    x = await s.practices(); eq(x.cards.map(e => [e.mins, e.place]), [[960, 'Riverside gym'], [1050, HERE], [1170, HERE]], 'the later one matched its own booking');
    // two on the field, one typed: the other booking shows by itself
    await s.P.deleteItem(T1, x.items.find(i => i.t === '1930').id);
    x = await s.practices(); assert.strictEqual(x.cards.length, 3); assert.strictEqual(x.left.length, 1);
  });
  await ok('two coaches typing the same practice, and it is booked: once, with both notes', async () => {
    const { c, s, f } = start();
    await s.practices(); await f.practices();
    await type(s, { notes: 'cleats' }); await type(f, { location: 'marshall', notes: 'full water bottle' }); await book(c);
    const x = await s.practices(); eq(cards(x), shown); assert.match(x.items[0].notes, /cleats\nfull water|full water bottle\ncleats/);
  });
  await ok('typed with no time and booked, then the other coach types it with the time: once', async () => {
    const { c, s, f } = start(); await s.practices(); await type(s, { time: '' }); await book(c); await s.practices();
    await f.practices(); await type(f, { location: 'marshall' }); eq(cards(await s.practices()), shown);
    await type(f, { time: '19:00' }); eq((await s.practices()).cards.map(e => e.mins), [1050, 1140], 'a later one is its own');
  });
  await ok('taking the field booking off shows it cancelled everywhere, not still on', async () => {
    const { c, s, f } = start();
    await s.practices(); await type(s, {}); await book(c); await s.practices();
    await c.A.release(F, K, coach, T1); assert.strictEqual(s.get(`${SLOTS}/${K}`), null, c.toasts.join('|'));
    for (const p of [f, s]) eq(cards(await p.practices()), [[D, 1050, 'Marshall Park', 'cancelled']]);
    assert.strictEqual(s.get(`publicSchedule/${T1}/practices`)[0].status, 'cancelled');
    await book(c); eq(cards(await s.practices()), shown, 'booked again, back on');
  });
  await ok('typed twice, then taken off the field: "still on" or "not the same" leaves one', async () => {
    for (const how of ['stillOn', 'notThatOne']) {
      const { c, s, f } = start(); await s.practices(); await f.practices();
      await type(s, { notes: 'cleats' }); await type(f, { location: 'marshall' }); await book(c); await s.practices();
      if (how === 'stillOn') await c.A.release(F, K, coach, T1);
      const [i] = (await s.practices()).items; assert.strictEqual(i.twins.length, 1);
      await s.P._test.settle(T1, i.id, s.P._test[how]);
      eq((await f.practices()).cards.map(e => [e.date, e.status]), how === 'stillOn' ? [[D, '']] : [[D, ''], [D, '']], how); assert.strictEqual(s.get(`teams/${T1}/practices`).length, 1);
    }
  });
  await ok('moved to another night or a later time: the new one is on, the old one is not', async () => {
    const { c, s } = start();
    await s.practices(); await type(s, {}); await book(c); await s.practices();
    await c.A.release(F, K, coach, T1); await book(c, '2027-05-06/1730');
    eq((await s.practices()).cards.map(e => [e.date, e.status]), [[D, 'cancelled'], ['2027-05-06', '']]);
  });
  await ok('changing the time typed in: it goes with the booking it fits now, and leaves the other', async () => {
    const { c, s } = start();
    await book(c); await book(c, '2027-05-06/1730'); await s.practices();
    let p = await type(s, {}); assert.strictEqual(p.fs, `${F}/${K}`);
    // An older copy of the app can still change the day of one on a field.
    p = await s.P.saveItem(T1, { id: p.id, type: 'practice', date: '2027-05-06', time: '17:30', location: 'Marshall Park' });
    assert.strictEqual(p.fs, `${F}/2027-05-06/1730`);
    let x = await s.practices(); eq(x.cards.map(e => [e.date, e.status]), [[D, ''], ['2027-05-06', '']]);
    p = await s.P.saveItem(T1, { id: p.id, type: 'practice', date: '2027-05-07', time: '17:30', location: 'Riverside gym' });
    x = await s.practices(); eq(x.cards.map(e => [e.date, e.place, e.status]), [[D, HERE, ''], ['2027-05-06', HERE, ''], ['2027-05-07', 'Riverside gym', '']]);
  });
  await ok('notes changed on one phone and the booking taken off on another, both kept', async () => {
    const { c, s, f } = start();
    await s.practices(); await type(s, {}); await book(c);
    const [i] = (await s.practices()).items; await f.practices();
    await f.P.saveItem(T1, Object.assign({}, i, { notes: 'bring bats' }), i);
    await c.A.release(F, K, coach, T1);
    const x = await s.practices(); eq(x.items.map(p => [p.status, p.notes, p.time, p.location]), [['cancelled', 'bring bats', '17:30', 'Marshall Park']]);
  });
  await ok('every week booked, some weeks typed, one skipped and one called off', async () => {
    const { c, s } = start(), days = ['2027-05-04', '2027-05-11', '2027-05-18', '2027-05-25', '2027-06-01'];
    const plan = days.map(d => ({ ok: true, key: `${d}/1730`, text: d, row: { team: T1, date: d }, rec: { team: T1, kind: 'practice', mins: 90 } }));
    const r = await c.A.savePlan(F, plan, coach); assert.strictEqual(r.saved, 5, r.failed.join());
    await s.practices(); for (const d of days.slice(0, 4)) await type(s, { date: d, time: d === days[1] ? '' : '17:30' });
    eq((await s.practices()).cards.map(e => e.date), days);
    await c.A.release(F, `${days[2]}/1730`, coach, T1); await c.A.release(F, `${days[4]}/1730`, coach, T1);
    eq((await s.practices()).cards.map(e => [e.date, e.status]), [[days[0], ''], [days[1], ''], [days[2], 'cancelled'], [days[3], '']]);
  });
  await ok('practices on fields outside the booking system stay as typed, whatever is booked', async () => {
    const { c, s } = start(); await s.practices();
    await type(s, { location: 'Ashford Common' }); await type(s, { date: '2027-05-05', location: 'Ashford Common' }); await book(c);
    eq((await s.practices()).cards.map(e => [e.date, e.place, e.status]).sort(), [[D, 'Ashford Common', ''], [D, HERE, ''], ['2027-05-05', 'Ashford Common', '']].sort());
    await c.A.release(F, K, coach, T1);
    eq((await s.practices()).cards.map(e => [e.date, e.status]), [[D, ''], ['2027-05-05', '']], 'and none reads as cancelled');
  });
  await ok('Going answers given before it matched, on it, and after it goes back, all count', async () => {
    const { c, s, f } = start();
    await s.practices(); const p = await type(s, {}), R = f.R;
    await R.ensureLoaded(T1); await f.practices(); await R.set(T1, f.P.eventKey(f.P.getItems(T1)[0]), 'Pat', 'in');
    await book(c); await f.practices(); const key = f.P.eventKey(f.P.getItems(T1)[0]);
    assert.strictEqual(key, R.fieldKey(F, D, '1730'), 'the name LYBS Team uses'); await R.ensureLoaded(T1, true);
    eq(R.answers(T1, key), { Pat: 'in' }); await R.set(T1, key, 'Pat', 'out'); await R.set(T1, key, 'Sam', 'in');
    await R.ensureLoaded(T1, true); eq(R.answers(T1, key), { Pat: 'out', Sam: 'in' });
    // taken off the field, and the coach says it's still on
    await c.A.release(F, K, coach, T1); await s.practices();
await s.P._test.settle(T1, p.id, s.P._test.stillOn);
    const x = await f.practices(); eq(cards(x), [[D, 1050, 'Marshall Park', '']]);
    await R.ensureLoaded(T1, true); eq(R.answers(T1, R.practiceKey(p.id)), { Pat: 'out', Sam: 'in' });
  });
  await ok('no signal for the fields, a field switched off, or the team off it: never read as cancelled', async () => {
    const db = league(); let down = false;
    const c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }), z = phone(db, { name: 'z', refuseRead: p => down && /^fieldSched\/slots/.test(p) });
    await s.practices(); await type(s, {}); await book(c); await s.practices();
    down = true; eq(cards(await z.practices()), [[D, 1050, 'Marshall Park', '']]);
    db.fieldSched.fields[F].live = false; eq(cards(await s.practices()), [[D, 1050, 'Marshall Park', '']]);
    db.fieldSched.fields[F].live = true; const t = db.fieldSched.teams[F][T1]; delete db.fieldSched.teams[F][T1];
    eq((await s.practices()).items.map(i => i.status || ''), ['']); db.fieldSched.teams[F][T1] = t; eq(cards(await s.practices()), shown);
  });
  await ok('a phone that can read the team but not the fields: a new game or practice isn\u2019t called off', async () => {
    const db = league(); let down = false;
    const c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }), z = phone(db, { name: 'z', refuseRead: p => down && /^fieldSched\/(slots|away)/.test(p) });
    await z.practices(); await z.look(); down = true;
    await s.practices(); await type(s, {}); await book(c); await s.practices(); await c.A.bookGameVs(F, '2027-05-06/1730', T1, { opp: 'Ashford' }, '', coach); await s.look();
    eq(cards(await z.practices()), [[D, 1050, 'Marshall Park', '']]); eq((await z.look()).map(g => [g.date, g.opponent, g.status || '', !!g.gone]), [['2027-05-06', 'Ashford', '', false]]);
    down = false; eq(cards(await z.practices()), shown); await c.A.release(F, K, coach, T1); eq((await z.practices()).cards.map(e => e.status), ['cancelled']);
  });
  await ok('a night the league closes reads as field closed, once', async () => {
    const { c, s } = start(); await s.practices(); await type(s, {}); await book(c);
    c.set(`fieldSched/settings/${F}/blackouts`, [D]); eq(cards(await s.practices()), [[D, 1050, HERE, 'field closed']]);
  });
  await ok('the phone calendar file and the watch get it once, and not when it is off', async () => {
    const { c, s } = start(); Object.assign(s.ctx, { TYPE_LABEL: { practice: 'Practice' } }); s.ctx.TeamConfig.peek = async () => ({ name: 'Majors Blue', shortName: 'Blue' });
    await s.practices(); await type(s, {}); await book(c); await book(c, '2027-05-06/1730'); await s.practices();
    let x = await s.ctx.FamilyCalendar._teamEvents(T1); eq(x.events.map(e => [e.date, e.time]), [[D, '17:30'], ['2027-05-06', '17:30']]); assert.strictEqual(x.watch.length, 2);
    await c.A.release(F, K, coach, T1); await s.practices(); x = await s.ctx.FamilyCalendar._teamEvents(T1); eq(x.events.map(e => e.date), ['2027-05-06']);
  });
  console.log(`one practice: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
