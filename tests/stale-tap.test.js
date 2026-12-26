// Run: NODE_PATH=<node_modules with jsdom> node tests/stale-tap.test.js
// A pop-up left open while the time changed hands: the tap does nothing to
// the team that has it now, and says what happened.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', prac = team => ({ team, kind: 'practice', mins: 90 });
const db = d => { d.fieldSched.slots[F] = { '2027-05-06': { 1730: prac('team-a') }, '2027-05-07': { 1730: prac('team-b') } }; };
const at = (p, d) => ((p.db().fieldSched.slots[F][d] || {})[1730] || {}).team;
checks('stale-tap', [
  ['the board can’t clear the wrong team', async () => {
    const p = await openPage({ db, who: 'board' });
    await p.tap('.evHeroOpen'); await p.tap('[data-ev-change]');
    assert.match(p.text('.ssSheet'), /10U Red/);
    await p.write(`fieldSched/slots/${F}/2027-05-06/1730`, prac('team-b'));
    await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.strictEqual(at(p, '2027-05-06'), 'team-b');
    assert.match(p.toasts.join('|'), /10U Green has it now/);
    assert.ok(!p.q('.ssSheet'), 'the old pop-up closes');
    p.close();
  }],
  ['a coach’s cancel of a time that’s already gone says so', async () => {
    const p = await openPage({ db });
    await p.tap('.evHeroOpen'); await p.tap('[data-ev-change]');
    await p.write(`fieldSched/slots/${F}/2027-05-06/1730`, null);
    await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.match(p.toasts.join('|'), /It’s open now/);
    p.close();
  }],
  ['asking twice for the same time says you already did', async () => {
    const p = await openPage({ db });
    const ask = () => p.w.FieldSchedule.api.ask(F, '2027-05-07/1730', 'team-a', '', '', { teamId: 'team-a', name: 'Pat' }, 'other', 'team-b');
    await ask(); assert.notStrictEqual(await ask(), false, 'false reads as “didn’t send, try again”');
    assert.match(p.toasts.join('|'), /You already asked for that time/);
    p.close();
  }],
  ['a normal cancel still works', async () => {
    const p = await openPage({ db });
    await p.tap('.evHeroOpen'); await p.tap('[data-ev-change]'); await p.tap('.ssSheet [data-do]'); await p.wait(100);
    assert.strictEqual(at(p, '2027-05-06'), undefined);
    p.close();
  }],
]);
