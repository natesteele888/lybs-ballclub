// Run: NODE_PATH=<node_modules with jsdom> node tests/back-button.test.js
// The phone's Back closes the pop-up that's open and stays in the app.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const db = d => { d.fieldSched.slots['fitz-softball'] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } } }; };
const back = async p => { p.w.history.back(); await p.wait(120); };
checks('back-button', [
  ['from an event', async () => {
    const p = await openPage({ db }), n = p.w.history.length;
    await p.tap('.evHeroOpen'); assert.ok(p.q('.ssSheet'));
    assert.strictEqual(p.w.history.length, n + 1, 'something for Back to use up');
    await back(p); assert.ok(!p.q('.ssSheet')); assert.ok(p.q('.ssMain'));
    await p.tap('.evHeroOpen'); await back(p); assert.ok(!p.q('.ssSheet'), 'and again');
    p.close();
  }],
  ['opening and closing a lot doesn’t pile up Backs', async () => {
    const p = await openPage({ db }), n = p.w.history.length;
    for (let i = 0; i < 5; i++) { await p.tap('.evHeroOpen'); await p.tap('.ssSheet [data-close]'); }
    assert.strictEqual(p.w.history.length, n + 1);
    await p.tap('.evHeroOpen'); await back(p); assert.ok(!p.q('.ssSheet'));
    p.close();
  }],
  ['from a drill', async () => {
    const p = await openPage();
    await p.tap('.ssTabsBottom [data-tab="coach"]'); await p.wait(100);
    await p.tap('[data-csec="drills"]'); await p.tap('#czHost [data-drill]');
    assert.ok(p.q('.czScrim')); await back(p); assert.ok(!p.q('.czScrim')); assert.ok(p.q('#czHost'));
    p.close();
  }],
]);
