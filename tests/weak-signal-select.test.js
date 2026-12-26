// Run: node tests/weak-signal-select.test.js
// LYBS Select on a weak signal: a save that landed while its answer got lost
// counts as saved, trying again never makes a second one, and a practice that
// is typed and booked still shows once. Made-up teams and names only.
const assert = require('assert');
const { phone, league, coach, F, T1 } = require('./helpers/pretend-phones');
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('ok - ' + name); };
const D = '2027-05-04', K = `${D}/1730`;
const writes = how => m => (m === 'GET' ? '' : how), dead = () => { let sent = false; return m => { if (m === 'GET') return sent ? 'gone' : ''; sent = true; return 'lost'; }; };
const kinds = {
  practice: { path: 'practices', open: s => s.practices(), save: (s, x) => s.P.saveItem(T1, x), item: { type: 'practice', date: D, time: '17:30', location: 'Riverside gym' } },
  game: { path: 'schedule', open: s => s.look(), save: (s, x) => s.S.saveGame(T1, x), item: { date: D, gameTime: '17:30', opponent: 'Ashford' } },
};
const works = p => p.then(() => true, () => false);

(async () => {
  for (const [name, k] of Object.entries(kinds)) {
    const start = async () => { const db = league(), s = phone(db, { name: 's' }); await k.open(s); s.toasts.length = 0; return s; };
    const saved = s => s.get(`teams/${T1}/${k.path}`) || [];
    await ok(`a ${name} that lands while the answer is lost is saved, with nothing about it not saving`, async () => {
      const s = await start(); s.weak = writes('lost');
      assert.strictEqual(await works(k.save(s, Object.assign({}, k.item))), true); assert.deepStrictEqual(s.toasts, []); assert.strictEqual(saved(s).length, 1);
    });
    await ok(`a ${name} that never arrives says so, and the next try saves one`, async () => {
      for (const how of ['gone', 'hang']) {
        const s = await start(); s.weak = writes(how);
        assert.strictEqual(await works(k.save(s, Object.assign({}, k.item))), false); assert.match(s.toasts.join('|'), /^Couldn't save[^|]*$/); assert.strictEqual(saved(s).length, 0);
        s.weak = null; assert.strictEqual(await works(k.save(s, Object.assign({}, k.item))), true); assert.strictEqual(saved(s).length, 1);
      }
    });
    await ok(`a ${name} that lands before the signal goes for good: "may have saved", and Save again keeps one`, async () => {
      const s = await start(), x = Object.assign({ id: 'form-1' }, k.item); s.weak = dead(); // the form gives it its id
      assert.strictEqual(await works(k.save(s, x)), false); assert.match(s.toasts.join('|'), /may have saved/);
      s.weak = null; assert.strictEqual(await works(k.save(s, Object.assign({}, x, { notes: 'cleats' }))), true);
      assert.deepStrictEqual(saved(s).map(r => [r.id, r.notes]), [['form-1', 'cleats']]);
    });
    await ok(`a failed ${name} save never drops what another coach added meanwhile`, async () => {
      const s = await start();
      s.set(`teams/${T1}/${k.path}`, [Object.assign({ id: 'theirs' }, k.item, { date: '2027-05-11' })]);
      s.weak = writes('gone'); assert.strictEqual(await works(k.save(s, Object.assign({}, k.item))), false);
      s.weak = null; assert.strictEqual(await works(k.save(s, Object.assign({}, k.item))), true);
      assert.strictEqual(saved(s).length, 2); assert.ok(saved(s).some(r => r.id === 'theirs'));
    });
  }
  await ok('a field booking made as the signal drops shows once in LYBS Select, typed there or not', async () => {
    for (const typed of [true, false]) for (const how of ['gone', 'lost', 'hang']) {
      const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }); await s.practices();
      if (typed) await s.P.saveItem(T1, { type: 'practice', date: D, time: '17:30', location: 'Marshall Park' });
      c.weak = writes(how); assert.strictEqual(await c.A.book(F, K, T1, 90, '', coach), how === 'lost');
      assert.strictEqual((await s.practices()).cards.length, typed || how === 'lost' ? 1 : 0);
      c.weak = null; assert.strictEqual(await c.A.book(F, K, T1, 90, '', coach), true, c.toasts.join('|'));
      const x = await s.practices(); assert.deepStrictEqual(x.cards.map(e => [e.date, e.status]), [[D, '']]); assert.strictEqual(x.items.length, typed ? 1 : 0);
      assert.strictEqual(Object.keys(db.fieldSched.inbox._league).length, 1, 'the board hears once');
    }
  });
  await ok('one bar on the fields while the team list reads: a booked practice is never called off, and the page doesn’t wait long', async () => {
    const db = league(), c = phone(db, { name: 'c' }), s = phone(db, { name: 's' }); await s.practices();
    await s.P.saveItem(T1, { type: 'practice', date: D, time: '17:30', location: 'Marshall Park' }); await c.A.book(F, K, T1, 90, '', coach); await s.practices();
    for (const how of ['gone', 'hang']) {
      s.weak = (m, p) => (/^fieldSched/.test(p) ? how : ''); const x = await s.practices();
      assert.deepStrictEqual(x.items.map(i => [i.onField, i.status || '']), [[true, '']]); assert.strictEqual(x.cards.length, 1);
    }
  });
  console.log(`weak signal in LYBS Select: ${n} checks passed`); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
