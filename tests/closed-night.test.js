// Run: NODE_PATH=<node_modules with jsdom> node tests/closed-night.test.js
// A practice or game still on a rained-out night says the field is closed
// everywhere a coach meets it, not only in the calendar.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const db = d => {
  d.fieldSched.settings['fitz-softball'].blackouts = ['2027-05-05'];
  d.fieldSched.slots['fitz-softball'] = { '2027-05-05': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } }, '2027-05-07': { 1730: { team: 'team-a', kind: 'game', oppTeam: 'team-b' } } };
};
checks('closed-night', [
  ['Home says so on what’s up next, and only there', async () => {
    const p = await openPage({ db });
    assert.match(p.text('.ssNext'), /Field closed, so this is off/);
    assert.ok(!/Field closed/.test(p.text('.ssLater')));
    await p.tap('.ssNext');
    assert.match(p.text('.ssSheet'), /Field closed, so this is off/);
    p.close();
  }],
  ['the board’s Home says so too', async () => {
    const p = await openPage({ db, who: 'board' });
    assert.match(p.text('.ssNext'), /Field closed, so this is off/);
  }],
]);
