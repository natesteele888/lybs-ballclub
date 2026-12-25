// Run: TZ=America/New_York NODE_PATH=<node_modules with jsdom> node tests/evening-date.test.js
// A practice planned after 8 PM starts on today's date, not tomorrow's.
process.env.TZ = 'America/New_York';
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
checks('evening-date', [['Build a practice at 9 PM', async () => {
  const p = await openPage({ now: '2027-05-04T21:00:00-04:00' });
  await p.tap('.ssTabsBottom [data-tab="coach"]'); await p.wait(100);
  await p.tap('[data-csec="plans"]'); await p.tap('[data-seg="build"]');
  assert.strictEqual(p.q('#bd').value, '2027-05-04');
}]]);
