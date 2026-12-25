// Run: NODE_PATH=<node_modules with jsdom> node tests/field-no-signal.test.js
// Picking another field with no signal: the page stays on the field it had,
// and works, instead of showing the new field's name over the old one's times.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper';
const db = d => { const f = d.fieldSched; f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = f.teams[F]; };
const slowly = { on: false };
checks('field-no-signal', [
['taps while the new field is loading can’t land on a mix of both', async () => {
  const p = await openPage({ who: 'board', db, wrapDb: w => { const get = w.dbGet; w.dbGet = async (...a) => { if (slowly.on) await new Promise(r => setTimeout(r, 200)); return get(...a); }; } });
  await p.tap('.ssTabsBottom [data-tab="week"]');
  slowly.on = true;
  const s = p.q('[data-fieldsel]'); s.value = M; s.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('.ssTabsBottom [data-tab="week"]');
  assert.match(p.text('.ssMain'), /Loading/); assert.ok(!p.q('[data-wkday]'));
  await p.wait(900); slowly.on = false;
  assert.strictEqual(p.q('[data-fieldsel]').value, M); assert.ok(p.q('[data-wkday]'));
  assert.deepStrictEqual(p.errors, []); p.close();
}],
['a coach whose teams didn’t load is told to try again, not that they have no field', async () => {
  const p = await openPage({ db, wrapDb: w => { const get = w.dbGet; w.dbGet = (path, ...a) => (String(path).startsWith('fieldSched/teams/') ? Promise.reject(new w.TypeError('Failed to fetch')) : get(path, ...a)); }, stuck: true });
  assert.ok(p.q('[data-retry]')); assert.ok(!/isn’t on a field/.test(p.d.body.textContent)); p.close();
}],
['stays on the old field', async () => {
  let down = false;
  const p = await openPage({ who: 'board', db, wrapDb: w => { const get = w.dbGet; w.dbGet = (...a) => (down ? Promise.reject(new w.TypeError('Failed to fetch')) : get(...a)); } });
  await p.tap('.ssTabsBottom [data-tab="week"]');
  const pick = async v => { const s = p.q('[data-fieldsel]'); s.value = v; s.dispatchEvent(new p.w.Event('change', { bubbles: true })); await p.wait(120); };
  down = true; await pick(M);
  assert.strictEqual(p.q('[data-fieldsel]').value, F);
  await p.tap('[data-wkmode="month"]'); await p.tap('[data-wkmode="week"]');
  assert.deepStrictEqual(p.errors, []);
  down = false; await pick(M);
  assert.strictEqual(p.q('[data-fieldsel]').value, M);
  p.close();
}],
]);
