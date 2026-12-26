// Run: NODE_PATH=<node_modules with jsdom> node tests/event-sheet.test.js
// The one-line rows and the slide-up sheet both apps share (js/event-sheet.js).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { openPage, checks } = require('./helpers/schedule-page');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
function select() {
  const dom = new JSDOM('<!DOCTYPE html><body><button id="from">x</button></body>', { url: 'https://example.test/', runScripts: 'outside-only' });
  const w = dom.window;
  w.eval(read('js/util.js')); w.eval(read('js/nav-history.js')); w.eval(read('js/event-sheet.js'));
  const swipe = (el, from, to, x) => { [['touchstart', from, 0], ['touchmove', to, x || 0], ['touchend', to, x || 0]].forEach(([type, y, dx]) => { const e = new w.Event(type, { bubbles: true }); e.touches = type === 'touchend' ? [] : [{ clientX: 100 + dx, clientY: y }]; el.dispatchEvent(e); }); };
  return { w, d: w.document, E: w.EventSheet, swipe, q: s => w.document.querySelector(s) };
}
const EV = { kind: 'Away game', title: '@ Ashford', off: 'Postponed. No new time yet.', lines: [{ icon: 'when', main: 'Thursday, May 20', sub: '5:30 PM' }], buttons: ['<button class="evBtn">Directions</button>'] };
const db = d => { d.fieldSched.slots['fitz-softball'] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'practice', mins: 90 } } }; };

checks('event-sheet', [
  ['a row says the day, what it is and the time, and nothing else', async () => {
    const { E, d } = select(), box = d.createElement('div'), T = '2027-05-18';
    const words = o => { box.innerHTML = E.row(Object.assign({ today: T }, o)); return box.textContent.replace(/\s+/g, ' ').trim(); };
    assert.strictEqual(words({ date: '2027-05-20', title: 'Practice', time: '5:30 to 7:00 PM' }), 'Thu20Practice5:30 to 7:00 PM');
    assert.strictEqual(words({ date: T, title: 'Practice', time: '6:00 PM' }), 'Tue18PracticeToday, 6:00 PM');
    assert.strictEqual(words({ date: '2027-06-02', title: '@ Ashford', time: '5:30 PM', months: true }), 'Wed2@ AshfordJune 2, 5:30 PM');
    assert.strictEqual(words({ date: '2027-05-20', title: '@ Ashford', time: '5:30 PM', off: 'Postponed', tag: '3 need rides' }), 'Thu20@ AshfordPostponed');
    assert.strictEqual(words({ date: '', title: 'Makeup' }), 'No?MakeupNo date yet');
    assert.match(box.querySelector('button').getAttribute('aria-label'), /^No date yet\. Makeup/);
  }],
  ['a name can’t put markup on the page', async () => {
    const { E, d } = select(), box = d.createElement('div'), bad = '<img src=x onerror=1>';
    box.innerHTML = E.row({ date: '2027-05-20', title: bad, time: bad }) + E.result({ date: '2027-05-20', title: bad, us: 1, them: 2 }) + E.link({ label: bad, value: bad }) + E.hero({ when: bad, title: bad, place: bad }) + E.html({ kind: bad, title: bad, off: bad, lines: [{ main: bad, sub: bad }] });
    assert.ok(!box.querySelector('img'));
  }],
  ['a score is compared as a number', async () => {
    const { E } = select();
    assert.match(E.result({ date: '2027-05-01', title: 'x', us: '10', them: '9' }), /Won 10 to 9/);
    assert.match(E.result({ date: '2027-05-01', title: 'x', us: 0, them: 0 }), /Tied 0 to 0/);
    assert.match(E.result({ date: '2027-05-01', title: 'x' }), /No score yet/);
  }],
  ['the X, a tap outside, a swipe down, Escape and the phone’s Back each close it', async () => {
    const s = select(), ways = {
      x: () => s.q('[data-close]').click(),
      outside: () => s.q('.evBack').click(),
      swipe: () => s.swipe(s.q('.evGrab'), 100, 260),
      escape: () => s.d.dispatchEvent(new s.w.KeyboardEvent('keydown', { key: 'Escape' })),
      back: () => s.w.history.back(),
    };
    for (const k of Object.keys(ways)) {
      let closed = 0; s.q('#from').focus();
      s.E.open(EV, null, () => closed++); assert.ok(s.q('.evSheet'), k);
      ways[k](); await wait(60);
      assert.ok(!s.q('.evSheet'), k + ' closes it'); assert.strictEqual(closed, 1, k + ' once');
      assert.strictEqual(s.d.activeElement.id, 'from', k + ' gives the focus back'); assert.ok(!s.w.NavHistory.hasOpen(), k + ' leaves no Back behind');
    }
  }],
  ['a tap inside, a small slip and a sideways or upward swipe leave it open', async () => {
    const s = select(); s.E.open(EV);
    s.q('.evName').click(); s.swipe(s.q('.evGrab'), 100, 140); s.swipe(s.q('.evGrab'), 200, 60); s.swipe(s.q('.evGrab'), 100, 210, 200);
    assert.ok(s.q('.evSheet')); assert.strictEqual(s.q('.evSheet').style.transform, '');
    s.q('.evScroll').scrollTop = 80; s.swipe(s.q('.evName'), 100, 260); assert.ok(s.q('.evSheet'), 'scrolling back up isn’t closing');
  }],
  ['the second half of a double tap does nothing, on the sheet that opened or the page under the one that closed', async () => {
    const s = select(), tap = t => ({ isTrusted: true, target: t }), row = s.q('#from'), o = s.E.open(EV);
    assert.ok(s.E.early(Date.now(), tap(row))); assert.ok(!s.E.early(Date.now() - 500, tap(row)), 'a tap that’s meant works');
    assert.ok(!s.E.under(tap(row))); o.close(); assert.ok(s.E.under(tap(row)), 'just closed');
    s.E.open(EV); assert.ok(!s.E.under(tap(s.q('.evX'))), 'a sheet that opens next has its own guard'); await wait(400);
    assert.ok(!s.E.under(tap(row)), 'and then the page works again');
  }],
  ['tapping Cancelled three times cancels once', async () => {
    const p = await openPage({ db: d => { d.fieldSched.slots['fitz-softball'] = { '2027-05-06': { 1730: { team: 'team-a', kind: 'game', opp: 'Ashford' } } }; } });
    await p.tap('.evHeroOpen'); await p.tap('[data-ev-change]'); await p.wait(100);
    const c = p.q('[data-gc="cancelled"]'); c.click(); c.click(); c.click(); await p.wait(300);
    assert.deepStrictEqual(p.toasts, ['Marked cancelled.']); assert.strictEqual(p.db().fieldSched.slots['fitz-softball']['2027-05-06'][1730].st, 'cancelled'); p.close();
  }],
  ['LYBS Team’s event sheet: a swipe and a tap outside close it', async () => {
    const p = await openPage({ db });
    const swipe = (from, to) => [['touchstart', from], ['touchmove', to], ['touchend', to]].forEach(([type, y]) => { const e = new p.w.Event(type, { bubbles: true }); e.touches = type === 'touchend' ? [] : [{ clientX: 100, clientY: y }]; p.q('.ssSheet .evGrab').dispatchEvent(e); });
    await p.tap('.evHeroOpen'); assert.ok(p.q('.ssSheet.evSheet')); swipe(100, 300); await p.wait(80); assert.ok(!p.q('.ssSheet'));
    await p.tap('.evHeroOpen'); await p.tap('.ssSheetBack'); assert.ok(!p.q('.ssSheet')); assert.deepStrictEqual(p.errors, []); p.close();
  }],
  ['what left the row is in the sheet: when, where, and every button', async () => {
    const p = await openPage({ db }); await p.tap('.evHeroOpen'); const t = p.text('.ssSheet');
    ['Thursday, May 6', '5:30', '7:00 PM', 'Fitzgerald', 'Directions'].forEach(x => assert.ok(t.includes(x), x + ' in: ' + t));
    assert.ok(p.q('.ssSheet .evBtns button')); p.close();
  }],
  ['LYBS Team: five sections at the bottom, the same five in the header, one open', async () => {
    for (const who of ['coach', 'board', 'two']) {
      const p = await openPage({ db, who });
      const names = s => p.qa(s + ' [data-tab]').map(b => b.dataset.tab);
      assert.strictEqual(names('.ssTabsBottom').length, 5, who); assert.deepStrictEqual(names('.ssTabsTop'), names('.ssTabsBottom'), who);
      for (const t of names('.ssTabsBottom')) { await p.tap(`.ssTabsBottom [data-tab="${t}"]`); assert.deepStrictEqual(p.qa('.ssTabsBottom .ssTabOn').map(b => b.dataset.tab), [t], who); }
      assert.deepStrictEqual(p.errors, []); p.close();
    }
  }],
  ['LYBS Select’s page starts before its js files have loaded', async () => {
    // The script inside index.html runs first, so a file's own thing
    // (window.EventSheet and the rest) used there stops the whole app.
    const errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(String((e.detail && e.detail.message) || e.message)));
    new JSDOM(read('index.html'), { url: 'https://example.test/', runScripts: 'dangerously', virtualConsole: vc }); await wait(100);
    assert.deepStrictEqual(errs.filter(x => !/Not implemented/.test(x)), []);
  }],
  ['every page that uses the sheet loads it, and it’s kept for no signal', async () => {
    ['index.html', 'schedule.html'].forEach(f => assert.match(read(f), /js\/event-sheet\.js\?v=\d+/, f));
    assert.match(read('sw.js'), /event-sheet\.js/);
  }],
]);
