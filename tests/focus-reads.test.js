// Run: NODE_PATH=<node_modules with jsdom> node tests/focus-reads.test.js
// More > Coaching focus shows who opened each post. The database rules let
// the board read coachingFocusReads/{post}, not the whole tree, so the page
// has to ask post by post (it used to ask for all of it, got refused, and
// said "Opened by 0" with an error message for every post).
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
checks('focus-reads', [['the board sees who opened a post', async () => {
  const asked = [];
  const p = await openPage({ who: 'board',
    db: t => { t.coachingFocus = { f1: { skill: 'f_ready', title: 'Ground balls', by: 'League', at: 1, to: ['team-a', 'team-b'], toLabel: 'Every team' } }; t.coachingFocusReads = { f1: { 'u-a': { name: 'Pat Pretend', team: '10U Red', teamId: 'team-a', at: 2 } } }; },
    wrapDb: w => { const get = w.dbGet; w.dbGet = async (path, t) => { asked.push(path); if (path === 'coachingFocusReads') { w.showToast('refused'); throw new Error('HTTP 401'); } return get(path, t); }; } });
  await p.tap('[data-focusopen]'); assert.match(p.text('.ssSheet'), /Ground balls/); await p.tap('.ssSheet [data-close]'); // opening it is what counts as read
  await p.tap('.ssTabsBottom [data-tab="more"]'); await p.tap('[data-morepage="focus"]'); await p.wait(150);
  assert.match(p.text('.ssFocusRow summary'), /Opened by 2 · 1 of 2 teams/, 'the coach, and the board member looking');
  assert.ok(!asked.includes('coachingFocusReads') && !p.toasts.includes('refused'));
}]]);
