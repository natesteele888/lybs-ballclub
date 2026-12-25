// Run: NODE_PATH=<node_modules with jsdom> node tests/swap-limit.test.js
// A swap or a given time can't put a team over its weekly number. Trading
// two times in the same week still can, and so can the board.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', prac = team => ({ team, kind: 'practice', mins: 90 });
// 10U Red has its two that week (Mon, Tue); 10U Green has Thu, and Mon the week after.
const slots = { '2027-05-10': { 1730: prac('team-a') }, '2027-05-11': { 1730: prac('team-a') }, '2027-05-13': { 1730: prac('team-b') }, '2027-05-17': { 1730: prac('team-b') }, '2027-05-20': { 1730: prac('team-a') } };
const db = req => d => { d.fieldSched.slots[F] = JSON.parse(JSON.stringify(slots)); if (req) d.fieldSched.requests = { [F]: { r1: Object.assign({ from: 'team-a', to: 'team-b', st: 'pending', at: 1 }, req) } }; };
const at = (p, d) => p.db().fieldSched.slots[F][d][1730].team;
const reqs = p => Object.values((p.db().fieldSched.requests || {})[F] || {});
async function openAsk(p) {
  while (p.q('.ssSheet')) await p.tap('.ssSheet [data-close]');
  await p.tap('.ssTabsBottom [data-tab="week"]'); if (p.q('[data-schside="field"]')) await p.tap('[data-schside="field"]');
  if (p.q('[data-wkmode="week"]')) await p.tap('[data-wkmode="week"]');
  while (p.w.SimpleSchedule._view().monday < '2027-05-10') await p.tap('[data-week="1"]');
  await p.tap('[data-wkday="2027-05-13"]'); await p.tap('.ssSheet [data-ask]');
}
const ask = async (p, give) => { await openAsk(p); p.q('#ssGive').value = give; await p.tap('.ssSheet [data-do]'); await p.wait(100); };
checks('swap-limit', [
  ['asking says so before it’s sent, and the pop-up stays', async () => {
    const p = await openPage({ db: db() });
    await ask(p, '');
    assert.strictEqual(reqs(p).length, 0);
    assert.match(p.toasts.join('|'), /would put 10U Red over the limit of 2 practices that week\. Offer one of your times from that week/);
    assert.ok(p.q('.ssSheet #ssGive'));
    await ask(p, '2027-05-20/1730'); assert.strictEqual(reqs(p).length, 0, 'a time from another week doesn’t help');
    p.close();
  }],
  ['a same-week trade goes through both ways', async () => {
    const p = await openPage({ db: db() });
    await ask(p, '2027-05-10/1730');
    const id = Object.keys(p.db().fieldSched.requests[F])[0]; assert.ok(id);
    await p.w.FieldSchedule.api.accept(F, id, { teamId: 'team-b', isCoach: true, name: 'Sam' });
    assert.strictEqual(at(p, '2027-05-13'), 'team-a'); assert.strictEqual(at(p, '2027-05-10'), 'team-b');
    p.close();
  }],
  ['a yes to one that filled up since moves nothing and both hear why', async () => {
    const p = await openPage({ who: 'other', db: db({ want: '2027-05-13/1730' }) });
    await p.tap('.ssTabsBottom [data-tab="chat"]'); await p.tap('[data-accept]'); await p.wait(100);
    assert.strictEqual(at(p, '2027-05-13'), 'team-b');
    assert.match(p.toasts.join('|'), /over the limit/);
    assert.match(Object.values(p.db().fieldSched.inbox['team-a']).map(n => n.text).join('|'), /over the limit of 2 practices/);
    p.close();
  }],
]);
