// Run: NODE_PATH=<node_modules with jsdom> node tests/other-team-request.test.js
// A coach of two teams (or with a team on two fields) sees a request that's
// waiting on the one they're not looking at, and a tap opens it.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper', prac = team => ({ team, kind: 'practice', mins: 90 });
const req = { from: 'team-c', want: '2027-05-06/1730', st: 'pending', at: 1 };
const db = (to, field) => d => {
  const f = d.fieldSched, teams = Object.assign({ 'team-c': { name: '12U Gold', division: '12U Softball' } }, f.teams[F]);
  f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = teams; f.teams[F] = teams;
  f.slots[field] = { '2027-05-06': { 1730: prac(to) } };
  f.requests = { [field]: { r1: Object.assign({ to }, req) } };
};
checks('other-team-request', [
  ['the other team', async () => {
    const p = await openPage({ who: 'two', db: db('team-b', F) });
    assert.match(p.text('[data-goreq]'), /10U Green has a change request waiting\. Tap to answer/);
    await p.tap('[data-goreq]'); await p.wait(150);
    assert.match(p.text('.ssCardHot'), /12U Gold/); assert.ok(p.q('[data-accept="r1"]')); assert.ok(!p.q('[data-goreq]'));
    p.close();
  }],
  ['the same team on its other field', async () => {
    const p = await openPage({ db: db('team-a', M) });
    assert.match(p.text('[data-goreq]'), /on Marshall Upper Softball/);
    await p.tap('[data-goreq]'); await p.wait(150);
    assert.ok(p.q('[data-accept="r1"]'));
    p.close();
  }],
  ['nothing extra when it’s already in front of them', async () => {
    const p = await openPage({ who: 'two', db: db('team-a', F) });
    assert.ok(!p.q('[data-goreq]')); assert.ok(p.q('.ssAlert[data-chatgo]'));
    p.close();
  }],
]);
