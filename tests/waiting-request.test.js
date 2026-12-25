// Run: NODE_PATH=<node_modules with jsdom> node tests/waiting-request.test.js
// A coach waiting on an answer sees how long it's been, and after a day can
// pass it to the board, once.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', prac = team => ({ team, kind: 'practice', mins: 90 });
const db = at => d => {
  d.fieldSched.slots[F] = { '2027-05-13': { 1730: prac('team-b') } };
  d.fieldSched.requests = { [F]: { r1: { from: 'team-a', to: 'team-b', want: '2027-05-13/1730', st: 'pending', at: new Date(at).getTime() } } };
};
const chat = p => p.tap('.ssTabsBottom [data-tab="chat"]');
checks('waiting-request', [
  ['passes it on once, and says it did', async () => {
    const p = await openPage({ db: db('2027-05-01T18:00:00-04:00') });
    await chat(p);
    assert.match(p.text('.ssTradeFoot'), /Asked 3 days ago\. Waiting on 10U Green\./);
    await p.tap('[data-passon]'); await p.wait(150);
    const box = Object.values(p.db().fieldSched.inbox._league);
    assert.strictEqual(box.length, 1);
    assert.match(box[0].text, /^10U Red: No answer yet from 10U Green about Thu May 13, 5:30 PM.*, asked Sat May 1\. Can you help\?$/);
    assert.match(p.text('.ssTradeFoot'), /Passed to/); assert.ok(!p.q('[data-passon]')); assert.ok(p.q('[data-withdraw]'));
    await p.refresh(); assert.ok(!p.q('[data-passon]'), 'still passed after a refresh');
    p.close();
  }],
  ['not in the first day', async () => {
    const p = await openPage({ db: db('2027-05-04T14:00:00-04:00') });
    await chat(p);
    assert.match(p.text('.ssTradeFoot'), /Asked 5 hours ago/); assert.ok(!p.q('[data-passon]'));
    p.close();
  }],
]);
