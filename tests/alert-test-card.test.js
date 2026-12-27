// Run: NODE_PATH=<node_modules with jsdom> node tests/alert-test-card.test.js
// More > Phone alerts > Send a test alert: a test that goes the whole way,
// and the card says in plain words what came of it (js/simple-schedule.js,
// fillAlertTest). The phone's own side is in schedule-alerts.test.js.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const open = async (state, ua) => {
  const p = await openPage({ who: 'coach', wrapDb: () => {} }), SA = p.w.ScheduleAlerts;
  Object.assign(SA, { state: () => 'on', testResult: async () => state.now, test: async () => { state.asked = (state.asked || 0) + 1; state.now = { st: 'waiting', at: p.w.Date.now() }; return { ok: true }; }, where: () => ua || { app: false, name: 'Samsung Internet' } });
  await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="alerts"]'); await p.wait(80);
  return p;
};
checks('alert-test-card', [
  ['says which browser alerts come to, and asks for a test once', async () => {
    const s = { now: { st: 'none', last: null } }, p = await open(s);
    assert.match(p.text('[data-alert-test]'), /come to Samsung Internet/);
    await p.tap('[data-alert-send]'); await p.wait(80);
    assert.strictEqual(s.asked, 1); assert.match(p.text('[data-alert-test]'), /within about 5 minutes/);
    assert.ok(!p.q('[data-alert-send]'), 'no second test while one is on its way'); assert.deepStrictEqual(p.errors, []);
  }],
  ['an installed copy is called by its own name', async () => { const p = await open({ now: { st: 'none', last: null } }, { app: true, name: 'Samsung Internet' }); assert.match(p.text('[data-alert-test]'), /come to the LYBS Team app/); }],
  ['each result says what to do next', async () => {
    const at = Date.now();
    let p = await open({ now: { st: 'shown', at } }); assert.match(p.text('[data-alert-test]'), /Alerts work here/); assert.ok(p.q('[data-alert-send]'));
    p = await open({ now: { st: 'hidden', at } }); assert.match(p.text('[data-alert-test]'), /got here .* wouldn’t show it.*Notifications/);
    p = await open({ now: { st: 'lost', at } }); assert.match(p.text('[data-alert-test]'), /didn’t reach this phone.*Battery/);
  }],
  // Nathan, Dec 27: an old "didn't reach" read like the answer to a new test.
  ['a test that never came says which one it was, and which app it went to', async () => {
    const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const early = new Date('2027-05-04T15:49:00Z').getTime(); // the test page's own day
    let p = await open({ now: { st: 'lost', at: early } });
    assert.ok(p.text('[data-alert-test]').includes(`The test from today at ${clock(early)} didn’t reach this phone. It was sent to Samsung Internet.`), p.text('[data-alert-test]'));
    const old = early - 2 * 86400000, day = new Date(old).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    p = await open({ now: { st: 'lost', at: old } }, { app: true, name: 'Chrome' });
    assert.ok(p.text('[data-alert-test]').includes(`The test from ${day} at ${clock(old)} didn’t reach this phone. It was sent to the LYBS Team app.`), p.text('[data-alert-test]'));
    assert.ok(p.q('[data-alert-send]'), 'can send another'); assert.deepStrictEqual(p.errors, []);
  }],
  ['Samsung Internet, saved or not, is told to use Chrome; other browsers are not', async () => {
    for (const app of [true, false]) {
      let p = await open({ now: { st: 'none', last: null } }, { app, name: 'Samsung Internet' });
      assert.match(p.text('[data-alert-samsung]'), /Use Chrome for alerts/); assert.ok(p.q('[data-alert-send]'), 'the rest of the card is still there');
      p = await open({ now: { st: 'none', last: null } }, { app, name: 'Chrome' });
      assert.ok(!p.q('[data-alert-samsung]')); assert.deepStrictEqual(p.errors, []);
    }
  }],
]);
