// Run: NODE_PATH=<node_modules with jsdom> node tests/clinic-notes.test.js
// Winter clinic plans: every coach sees all 27 plans; the notes and questions
// written for Matt show only to the board, the development director and the admin.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const NOTE = /[Ff]or Matt\b|Questions for|Fixes made|question \d|Matt’s wording|Matt’s copy|in Matt’s plan|once he fills|nothing under it/;
async function read(as) {
  const p = await openPage({ who: 'coach' });
  const host = p.d.createElement('div'); p.d.body.appendChild(host);
  await p.w.LYBSCoaching.mount(host, Object.assign({ level: 'majors', sport: 'baseball', teamId: 'team-a', teamName: '12U Red' }, as));
  const all = []; let text = '', printed = '';
  const tap = async s => { const el = typeof s === 'string' ? host.querySelector(s) : s; assert.ok(el, `there is ${s}`); el.click(); await p.wait(15); };
  const shut = async () => { const x = p.d.querySelector('.czScrim [data-close]'); if (x) { x.click(); await p.wait(5); } };
  const n = [];
  for (const level of ['majors', 'minors', 'rookies']) {
    await p.w.LYBSCoaching.mount(host, Object.assign({ level, sport: 'baseball', teamId: `team-${level}`, teamName: 'Red' }, as));
    await tap('[data-csec="plans"]'); await tap('[data-seg="clinics"]');
    text += host.textContent; const ids = [...host.querySelectorAll('[data-clinic]')].map(b => b.dataset.clinic); n.push(ids.length);
    for (const id of ids) {
      await tap(`[data-clinic="${id}"]`); text += host.textContent; assert.ok(host.querySelectorAll('[data-cldrill]').length, `${id} has its drills`);
      for (const b of [...host.querySelectorAll('[data-cldrill]')]) { b.click(); text += p.d.querySelector('.czScrim').textContent; await shut(); }
      await tap('[data-clprint]'); printed += (p.d.querySelector('#czPrint') || {}).textContent || ''; await shut();
      all.push(host.textContent); await tap('[data-clinicback]');
    }
  }
  assert.deepStrictEqual(p.errors, []); p.close();
  return { n, text, printed, all };
}
checks('clinic-notes', [
  ['a coach sees every plan and none of the notes for Matt', async () => {
    const r = await read({ planNotes: false });
    assert.deepStrictEqual(r.n, [9, 9, 9]);
    for (const t of [r.text, r.printed]) { assert.ok(t.length > 5000); const m = t.match(new RegExp('.{0,80}(' + NOTE.source + ').{0,60}')); assert.ok(!m, m && m[0]); }
    assert.match(r.text, /Draft, may change/); assert.match(r.text, /Not set yet/);
    assert.match(r.text, /Then rotate so the 1st baseman becomes SS\./, 'the step stays, only its note goes');
    assert.match(r.text, /Players line up at the back of the bay/); assert.match(r.text, /every Majors time moves one hour earlier\./);
  }],
  ['the board, development director and admin still see them', async () => {
    const r = await read({ planNotes: true });
    assert.deepStrictEqual(r.n, [9, 9, 9]);
    assert.match(r.text, /Questions for Matt/); assert.match(r.text, /Fixes made to Matt’s Majors plans/); assert.match(r.text, /Draft for Matt to review/); assert.match(r.text, /question 5 for Matt/);
  }],
  ['the page passes the right answer for each kind of person', async () => {
    for (const [who, extra, want] of [['coach', {}, false], ['board', {}, true], ['coach', { isDev: true }, true], ['coach', { isAdmin: true }, true]]) {
      const p = await openPage({ who, wrapDb: w => { const t = w.__ssTestWho; w.__ssTestWho = () => Object.assign(t(), extra); } });
      let got; p.w.LYBSCoaching.mount = (el, o) => { got = o.planNotes; };
      await p.tap('[data-tab="coach"]'); p.close();
      assert.strictEqual(got, want, `${who} ${JSON.stringify(extra)}`);
    }
  }],
]);
