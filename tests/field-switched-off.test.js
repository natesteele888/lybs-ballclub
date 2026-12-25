// Run: NODE_PATH=<node_modules with jsdom> node tests/field-switched-off.test.js
// A page left open while the board switches its field off and moves the
// teams goes to the new field at the next check, not the closed one.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper';
checks('field-switched-off', [
  ['the open page moves over', async () => {
    const p = await openPage({ db: d => { const f = d.fieldSched; f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = {}; } });
    assert.strictEqual(p.w.SimpleSchedule._view().fieldId, F);
    await p.write(`fieldSched/teams/${M}`, p.db().fieldSched.teams[F]); await p.write(`fieldSched/fields/${F}/live`, false);
    await p.refresh(); await p.wait(100);
    assert.strictEqual(p.w.SimpleSchedule._view().fieldId, M);
    assert.deepStrictEqual(p.errors, []);
    p.close();
  }],
  ['with no other field on, it stays put', async () => {
    const p = await openPage(); await p.write(`fieldSched/fields/${F}/live`, false); await p.refresh();
    assert.ok(p.q('.ssMain')); p.close();
  }],
]);
