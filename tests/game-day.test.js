// Run: node tests/game-day.test.js
// Simple scoring by itself (js/game-day.js), and the one-app switch stays off
// on the live page.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const win = { escapeHtml: s => String(s), localStorage: { getItem: () => null, setItem() {} } }; win.window = win;
vm.runInContext(read('js/game-day.js'), vm.createContext(win));
const { Score } = win.GameDay._test, go = (g, ...acts) => acts.reduce((s, a) => Score.step(s, a), g), J = x => JSON.parse(JSON.stringify(x));
const ids = ['a', 'b', 'c'], home = () => Score.fresh({ us: 'home', opp: 'Ashford', order: ids });

// The other team bats first when we're home; three outs switch sides and clear the outs.
let g = go(home(), 'run', 'run', 'out', 'out');
assert.deepStrictEqual([g.half, g.outs, Score.total(g, 'away'), g.at], ['top', 2, 2, 0]);
g = go(g, 'out');
assert.deepStrictEqual([g.inn, g.half, g.outs, Score.weBat(g)], [1, 'bot', 0, true]);
// Our order moves on a hit and on an out, never on a run, and comes round again.
g = go(g, 'safe', 'run', 'out'); assert.deepStrictEqual([g.at, g.outs, Score.score(g).us], [2, 1, 1]);
g = go(g, 'safe'); assert.strictEqual(g.at, 0);
// The next time up starts where the order left off, in the next inning.
g = go(g, 'out', 'out'); assert.deepStrictEqual([g.inn, g.half, g.at], [2, 'top', 2]);
assert.deepStrictEqual(J(g.line), { home: [1], away: [2, 0] });
// Undo takes back a side change whole, and runs out quietly.
const back = go(g, 'undo'); assert.deepStrictEqual([back.inn, back.half, back.outs, back.at], [1, 'bot', 2, 1]);
assert.deepStrictEqual(J(go(home(), 'undo')), J(home()));
let u = g; for (let i = 0; i < 30; i++) u = go(u, 'undo'); assert.deepStrictEqual([u.inn, u.half, Score.total(u, 'away')], [1, 'top', 0]);
// Fixing a score lands on the total typed, up or down, and never below zero an inning.
for (const [us, them] of [[9, 0], [0, 5], [3, 1]]) { const f = Score.step(g, 'fix', { us, them, inn: 3, half: 'bot', outs: 1 }); assert.deepStrictEqual(J(Score.score(f)), { us, them }); assert.ok([].concat(f.line.home, f.line.away).every(n => n >= 0)); assert.deepStrictEqual([f.inn, f.half, f.outs], [3, 'bot', 1]); }
// Away: we bat first. T-ball counts no outs and switches by hand.
g = Score.fresh({ us: 'away', order: ids, countOuts: false }); assert.ok(Score.weBat(g));
g = go(g, 'safe', 'safe', 'flip'); assert.deepStrictEqual([g.half, g.at, Score.weBat(g)], ['bot', 2, false]);
// The final can be opened again.
assert.strictEqual(go(g, 'final').st, 'final'); assert.strictEqual(go(g, 'final', 'open').st, 'live');

// The live page doesn't load or switch on any of it yet.
assert.ok(!/oneApp|game-day\.js|one-app\.(js|css)|data-look/.test(read('schedule.html')));
console.log('game-day: ok');
