// Run: node tests/gc-recaps.test.js
// Checks js/gc-recaps.js (Scores and recaps on the Practice Schedule page):
// GameChanger's copyright line on every recap, the recap form's checks, the
// "games waiting for a recap" list, the page's board-only parts, and the
// database rules that keep recaps behind sign-in and board-written.
// Made-up teams and games only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const win = { escapeHtml: esc };
win.window = win;
const ctx = vm.createContext(Object.assign(win, { console, Date, Promise, Math }));
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/gc-recaps.js'), 'utf8'), ctx, { filename: 'gc-recaps' });
const G = win.GcRecaps, X = G._test;
const deq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);

/* ---- copyright line ---- */
assert.strictEqual(X.copyright({ date: '2027-05-03' }), 'Copyright © 2027 GameChanger Media, Inc. All rights reserved.');
assert.ok(/^Copyright © \d{4} GameChanger Media, Inc\. All rights reserved\.$/.test(X.copyright({})), 'a year even with no date');

/* ---- pasted text ---- */
const story = 'The Blue Jays held on for a 7-5 win on Monday behind three hits from the top of the order.';
assert.strictEqual(X.cleanText(`${story}\n\nCopyright © 2027 GameChanger Media, Inc. All rights reserved.`), story, 'a pasted copyright line comes off (the page adds its own)');
assert.strictEqual(X.cleanText(`${story}\r\n\r\n\r\n\r\nSecond part.`), `${story}\n\nSecond part.`, 'blank lines squeezed');

/* ---- the recap form ---- */
const rec = X.recapRecord({ date: '2027-05-03', opp: ' Gray ', us: '7', them: '5', text: story }, 'Board member', 1000);
assert.deepStrictEqual(JSON.parse(JSON.stringify(rec)), { date: '2027-05-03', opp: 'Gray', us: 7, them: 5, text: story, by: 'Board member', at: 1000 });
const bad = (input, re) => assert.throws(() => X.recapRecord(Object.assign({ date: '2027-05-03', opp: 'Gray', us: '1', them: '0', text: story }, input), 'B', 1), re);
bad({ date: '' }, /date/);
bad({ opp: '  ' }, /played/);
bad({ us: 'x' }, /numbers/);
bad({ them: '100' }, /numbers/);
bad({ text: 'Too short.' }, /whole recap/);
bad({ text: 'x'.repeat(6001) }, /longer/);
assert.strictEqual(X.recapRecord({ date: '2027-05-03', opp: 'y'.repeat(90), us: 0, them: 0, text: story }, 'z'.repeat(90), 1).opp.length, 60, 'opponent capped to the rule limit');

/* ---- widget code ---- */
assert.ok(X.snippetProblem(''), 'empty');
assert.ok(X.snippetProblem('<div>hello</div>'), 'no script or iframe');
assert.ok(X.snippetProblem('<script src="https://example.com/x.js"></script>'), 'not from gc.com');
assert.strictEqual(X.snippetProblem('<div id="gc-scoreboard-widget"></div><script src="https://widgets.gc.com/static/js/sdk.v1.js"></script>'), null);

/* ---- order, results, waiting games ---- */
const recaps = {
  a: { date: '2027-05-01', opp: 'Gray', us: 2, them: 4, text: story, at: 1 },
  b: { date: '2027-05-08', opp: 'White', us: 3, them: 3, text: story, at: 2 },
  junk: { date: '2027-05-09' },
};
deq(X.sorted(recaps).map(r => r.id), ['b', 'a'], 'newest first, broken ones left out');
assert.strictEqual(X.result({ us: 7, them: 5 }).line, 'W 7–5');
assert.strictEqual(X.result({ us: 2, them: 4 }).w, 'L');
assert.strictEqual(X.result({ us: 3, them: 3 }).w, 'T');
const games = [{ date: '2027-05-01', opp: 'Gray' }, { date: '2027-05-05', opp: 'Pink' }, { date: '2027-05-08', opp: 'White' }, { date: '2027-05-12', opp: 'Gray' }];
deq(X.waiting(games, recaps, '2027-05-10').map(g => g.date), ['2027-05-05'], 'only past games with no recap');

/* ---- the page ---- */
const base = { teamId: 't1', teamName: 'Blue', teamShort: 'Blue', teams: [['t1', 'Blue'], ['t2', 'Gray']], data: { recaps, widget: null }, on: false, games, today: '2027-05-10' };
const coach = G.pageHtml(Object.assign({}, base, { isBoard: false, on: true }));
assert.ok(!/data-gcswitch|data-gcsave|data-gcwidget|data-gcdel|data-gcteam/.test(coach), 'a coach sees no board controls');
assert.ok(coach.includes('Copyright © 2027 GameChanger Media, Inc. All rights reserved.'), 'every recap carries the copyright line');
assert.strictEqual((coach.match(/Copyright ©/g) || []).length, 2, 'one line per recap');
const board = G.pageHtml(Object.assign({}, base, { isBoard: true }));
['data-gcswitch', 'data-gcsave', 'data-gcwidget', 'data-gcteam', 'data-gcdel', 'data-gcfill="2027-05-05"'].forEach(k => assert.ok(board.includes(k), `board sees ${k}`));
const evil = G.pageHtml(Object.assign({}, base, { isBoard: false, data: { recaps: { x: { date: '2027-05-01', opp: '<img src=x onerror=alert(1)>', us: 1, them: 0, text: `${story} <script>alert(1)</script>`, at: 1 } } } }));
assert.ok(!/<script>|<img/.test(evil), 'recap text and names are escaped');
assert.ok(G.pageHtml(Object.assign({}, base, { isBoard: false, data: { recaps: {}, widget: { snippet: '<script src="https://widgets.gc.com/x.js"></script>' } } })).includes('data-gcframe="t1"'), 'widget gets a frame slot, never inline code');
assert.ok(!G.pageHtml(Object.assign({}, base, { isBoard: false, data: { recaps: {}, widget: { snippet: '<script src="https://widgets.gc.com/x.js"></script>' } } })).includes('widgets.gc.com'), 'widget code is not written into the page');

/* ---- home card ---- */
assert.ok(G.homeCard({ recaps }, '2027-05-10').includes('T 3–3'), 'latest result on the team page');
assert.strictEqual(G.homeCard({ recaps }, '2027-06-30'), '', 'gone after two weeks');
assert.strictEqual(G.homeCard({ recaps: {} }, '2027-05-10'), '');

/* ---- database rules ---- */
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '../database.rules.json'), 'utf8')).rules;
const BOARD = "auth != null && root.child('boardMembers').child(auth.uid).val() == true";
const r = rules.gcRecaps.$teamId;
assert.strictEqual(r['.read'], rules.teams.$teamId['.read'], 'recaps read by the same people as the team (behind sign-in)');
assert.ok(!r['.read'].includes('anonymous') && !r['.read'].includes('fans'), 'no fans or anonymous readers');
assert.strictEqual(r['.write'], BOARD, 'board writes recaps');
assert.strictEqual(r.$recapId.$other['.validate'], false, 'no extra fields');
assert.ok(rules.fieldSched.features.gcRecaps['.validate'].includes('isBoolean'), 'the switch is a true/false');
assert.ok(rules.teams.$teamId.gameChangerSnippet['.write'].includes("boardMembers"), 'board can set a team’s widget');
assert.strictEqual(X.recapsPath('t1', 'r1'), 'gcRecaps/t1/r1');

console.log('gc-recaps tests passed');
