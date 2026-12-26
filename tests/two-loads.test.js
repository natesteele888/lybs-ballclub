// Run: NODE_PATH=<node_modules with jsdom> node tests/two-loads.test.js
// Switching team while an earlier load is still on its way: the late answer
// for the old field must not land under the new team.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const F = 'fitz-softball', M = 'marshall-upper';
const db = d => { const f = d.fieldSched, t = f.teams[F]; f.fields[M] = { live: true, name: 'Marshall Upper Softball' }; f.settings[M] = f.settings[F]; f.teams[M] = { 'team-b': t['team-b'] }; f.teams[F] = { 'team-a': t['team-a'] }; };
checks('two-loads', [['the newest wins', async () => {
  let slow = false;
  const p = await openPage({ who: 'two', db, wrapDb: w => { const get = w.dbGet; w.dbGet = async (path, ...a) => { const v = await get(path, ...a); if (slow && String(path).includes(`slots/${F}`)) await new Promise(r => setTimeout(r, 300)); return v; }; } });
  slow = true; const late = p.w.SimpleSchedule.reload(); // a change to the first field, coming in slowly
  const hat = p.q('[data-hat]'); hat.value = 'team-b'; hat.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await p.wait(150); await late; await p.wait(150);
  assert.match(p.q('[data-hat]').selectedOptions[0].textContent, /10U Green/);
  assert.ok(p.q('.ssTabsBottom [data-tab="chat"]'), 'still a coach’s page');
  p.close();
}]]);
