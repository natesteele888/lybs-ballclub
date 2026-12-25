// Run: NODE_PATH=<node_modules with jsdom> node tests/request-ends.test.js
// A change request never just disappears: whoever is left hears why. One
// for a day that's gone by stops asking to be answered.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', A = '2027-05-06/1730', B = '2027-05-07/1730';
const prac = team => ({ team, kind: 'practice', mins: 90 });
const db = (from, want, give, extra) => d => {
  d.fieldSched.slots[F] = { '2027-05-06': { 1730: prac('team-a') }, '2027-05-07': { 1730: prac('team-b') } };
  d.fieldSched.requests = { [F]: { r1: Object.assign({ from, to: from === 'team-a' ? 'team-b' : 'team-a', want, give, st: 'pending', at: 1 }, extra) } };
};
const inbox = (p, t) => Object.values((p.db().fieldSched.inbox || {})[t] || {}).map(n => n.text).join(' | ');
const st = p => p.db().fieldSched.requests[F].r1.st;
checks('request-ends', [
  ['giving up a time someone asked for tells them it’s open', async () => {
    const p = await openPage({ db: db('team-b', A, B) });
    await p.w.FieldSchedule.api.release(F, A, { teamId: 'team-a', name: 'Pat' });
    assert.strictEqual(st(p), 'declined');
    assert.match(inbox(p, 'team-b'), /10U Red gave up Thu May 6.*, so your request is closed\. The time is open now/);
    p.close();
  }],
  ['giving up the time you offered takes the request back and says so', async () => {
    const p = await openPage({ db: db('team-a', B, A) });
    await p.w.FieldSchedule.api.release(F, A, { teamId: 'team-a', name: 'Pat' });
    assert.strictEqual(st(p), 'cancelled');
    assert.match(inbox(p, 'team-b'), /10U Red gave up .*, so their request to you is closed/);
    p.close();
  }],
  ['taking a request back tells the other coach there’s nothing to answer', async () => {
    const p = await openPage({ db: db('team-a', B, A) });
    await p.tap('.ssTabsBottom [data-tab="chat"]'); await p.tap('[data-withdraw]');
    assert.strictEqual(st(p), 'cancelled');
    assert.match(inbox(p, 'team-b'), /10U Red took back their request .*Nothing to answer/);
    p.close();
  }],
  ['a yes that can’t happen tells the coach who asked', async () => {
    const p = await openPage({ db: db('team-b', A, B) });
    await p.tap('.ssTabsBottom [data-tab="chat"]');
    await p.write(`fieldSched/slots/${F}/2027-05-07/1730`, null);
    await p.tap('[data-accept]'); await p.wait(100);
    assert.strictEqual(st(p), 'declined');
    assert.match(inbox(p, 'team-b'), /10U Red said yes, but the change can’t happen/);
    p.close();
  }],
  ['two teams ask for the same time: a yes to one tells the other', async () => {
    const p = await openPage({ db: d => {
      db('team-b', A, '')(d);
      d.fieldSched.teams[F]['team-c'] = { name: '10U Blue', division: '10U Softball' };
      d.fieldSched.requests[F].r2 = { from: 'team-c', to: 'team-a', want: A, st: 'pending', at: 2 };
    } });
    await p.tap('.ssTabsBottom [data-tab="chat"]'); await p.tap('[data-accept="r1"]'); await p.wait(100);
    assert.strictEqual(st(p), 'accepted');
    assert.strictEqual(p.db().fieldSched.requests[F].r2.st, 'declined');
    assert.match(inbox(p, 'team-c'), /is off: their Thu May 6.* went to 10U Green/);
    p.close();
  }],
  ['a request for a day that’s gone by stops asking', async () => {
    const p = await openPage({ now: '2027-05-07T12:00:00-04:00', db: db('team-b', A, '') });
    assert.ok(!p.q('.ssAlert[data-chatgo]'), 'no alert on Home');
    await p.tap('.ssTabsBottom [data-tab="chat"]');
    assert.ok(!p.q('[data-accept]'));
    await p.w.FieldSchedule.api.accept(F, 'r1', { teamId: 'team-a', name: 'Pat' });
    assert.strictEqual(p.db().fieldSched.slots[F]['2027-05-06'][1730].team, 'team-a', 'a past time doesn’t move');
    p.close();
  }],
]);
