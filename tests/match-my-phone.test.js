// Run: NODE_PATH=<node_modules with jsdom> node tests/match-my-phone.test.js
// More > Light or dark: "Match my phone" stays picked (it used to fall
// straight back to Light).
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
checks('match-my-phone', [['the pick sticks', async () => {
  const p = await openPage();
  await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="look"]');
  for (const v of ['auto', 'dark', 'light']) { await p.tap(`[data-theme-set="${v}"]`); assert.ok(p.q(`[data-theme-set="${v}"]`).classList.contains('ssLookOn'), v); }
}]]);
