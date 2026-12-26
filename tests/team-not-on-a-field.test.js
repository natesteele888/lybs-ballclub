// Run: NODE_PATH=<node_modules with jsdom> node tests/team-not-on-a-field.test.js
// A coach signed in before the board has put their team on a field is told
// that, not shown another field as if they were the league board.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const off = d => { delete d.fieldSched.teams['fitz-softball']['team-a']; };
checks('team-not-on-a-field', [
  ['the coach', async () => {
    const p = await openPage({ db: off });
    assert.match(p.text('.ssMain'), /isn’t on a field in the app yet/);
    assert.ok(!/League board ·|GameChanger export/.test(p.text('.ssMain')));
    for (const t of p.qa('.ssTabsBottom [data-tab]').map(b => b.dataset.tab).concat('home')) { await p.tap(`.ssTabsBottom [data-tab="${t}"]`); assert.ok(p.q('.ssMain'), t); }
    assert.deepStrictEqual(p.errors, []);
    p.close();
  }],
  ['the board still gets the field', async () => {
    const p = await openPage({ who: 'board', db: off });
    assert.match(p.text('.ssBrand'), /League board/); p.close();
  }],
]);
