// Run: NODE_PATH=<node_modules with jsdom> node tests/closing-a-night.test.js
// Closing a night shows the board who is on it, and each team is told it
// needs a new time. Nothing is deleted.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper', prac = team => ({ team, kind: 'practice', mins: 90 });
const db = d => {
  const f = d.fieldSched;
  f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = JSON.parse(JSON.stringify(f.settings[F])); f.teams[M] = f.teams[F];
  f.settings[F].blackouts = ['2027-05-14'];
  f.slots[F] = { '2027-05-03': { 1730: prac('team-a') }, '2027-05-06': { 1730: prac('team-a') }, '2027-05-07': { 1730: { team: 'team-a', kind: 'game', oppTeam: 'team-b' } }, '2027-05-14': { 1730: prac('team-b') } };
  f.slots[M] = { '2027-05-06': { 1730: prac('team-b') } };
};
const inbox = (p, t) => Object.values((p.db().fieldSched.inbox || {})[t] || {});
async function save(p, dates, o) {
  const asked = []; p.w.confirmModal = async t => { asked.push(t); return (o || {}).yes !== false; };
  const el = p.d.createElement('div'); p.d.body.appendChild(el);
  await p.w.FieldSchedule.render(el, { isBoard: true, name: 'Board Pretend' });
  el.querySelector('[data-panel="settings"]').click(); await p.wait(80);
  el.querySelector('[data-set="blackouts"]').value = dates;
  if ((o || {}).all) el.querySelector('[data-closed-all]').checked = true;
  el.querySelector('[data-save-settings]').click(); await p.wait(200); el.remove();
  return asked;
}
checks('closing-a-night', [
  ['shows who is on it, then tells them', async () => {
    const p = await openPage({ who: 'board', db });
    const asked = await save(p, '2027-05-03 2027-05-06 2027-05-07 2027-05-14');
    assert.strictEqual(asked.length, 1);
    assert.match(asked[0], /Thu May 6 5:30 PM: 10U Red practice\nFri May 7 5:30 PM: 10U Red and 10U Green game/);
    assert.ok(!/May 3|May 14/.test(asked[0]), 'not a past night, nor one already closed');
    assert.deepStrictEqual(inbox(p, 'team-a').map(n => n.text), ['Fitzgerald Park Softball is closed. Your Thu May 6 5:30 PM practice and Fri May 7 5:30 PM game are off and need a new time.']);
    assert.strictEqual(inbox(p, 'team-b').length, 1);
    assert.match(p.toasts.join('|'), /2 teams told/);
    assert.ok(p.db().fieldSched.slots[F]['2027-05-06'][1730], 'the booking stays');
    await save(p, '2027-05-03 2027-05-06 2027-05-07 2027-05-14'); // saved again: nobody hears twice
    assert.strictEqual(inbox(p, 'team-a').length, 1);
    p.close();
  }],
  ['saying no closes nothing', async () => {
    const p = await openPage({ who: 'board', db });
    await save(p, '2027-05-06 2027-05-14', { yes: false });
    assert.deepStrictEqual(p.db().fieldSched.settings[F].blackouts, ['2027-05-14']); assert.strictEqual(inbox(p, 'team-a').length, 0);
    p.close();
  }],
  ['closing it on every field covers the other fields’ teams', async () => {
    const p = await openPage({ who: 'board', db });
    const asked = await save(p, '2027-05-06 2027-05-14', { all: true });
    assert.match(asked[0], /10U Green practice, Marshall Upper Softball/);
    assert.match(inbox(p, 'team-b').map(n => n.text).join('|'), /Marshall Upper Softball is closed\. Your Thu May 6 5:30 PM practice is off and needs a new time/);
    p.close();
  }],
  ['a night nobody is on just saves', async () => {
    const p = await openPage({ who: 'board', db });
    assert.strictEqual((await save(p, '2027-05-14 2027-05-20')).length, 0);
    assert.strictEqual(p.db().fieldSched.settings[F].blackouts.length, 2);
    p.close();
  }],
]);
