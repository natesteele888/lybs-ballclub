// Run: NODE_PATH=<node_modules with jsdom> node tests/situations-field.test.js
// The Where Do I Go? field drawing: every position that comes from the rules
// table is a plain number by the time it's in the page, whatever the shared
// copy holds, and the shipped plays draw exactly where they did.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const SRC = read('js/situations.js');
const VERSION = SRC.match(/RULES_VERSION = '([^']+)'/)[1];

async function open(shared) {
  const dom = new JSDOM('<div id="c"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.BUILD_V = '1'; w.Element.prototype.scrollIntoView = () => {};
  w.escapeHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  w.openInfoModal = () => {}; w.sharedPath = k => 'shared/' + k;
  w.dbGet = async () => shared; w.dbPut = async () => {};
  w.fetch = async u => ({ text: async () => read(u.split('?')[0]) });
  w.eval(SRC);
  await w.Situations.ensureLoaded(false);
  w.Situations.render(w.document.getElementById('c'));
  return w;
}
const numeric = w => w.document.querySelectorAll('#sitSvg circle, #sitSvg ellipse, #sitSvg line, #sitSvg text').forEach(el =>
  ['cx', 'cy', 'x', 'y', 'x1', 'y1', 'x2', 'y2'].forEach(a => { if (el.hasAttribute(a)) assert.ok(Number.isFinite(Number(el.getAttribute(a))), `${el.tagName} ${a}=${el.getAttribute(a)}`); }));
const rings = w => [...w.document.querySelectorAll('#sitSvg circle[stroke="#fff"][fill="none"]')].map(c => [c.getAttribute('cx'), c.getAttribute('cy')].join());
const play = more => ({ ball_id: 'T1', label: 'Test play', group: 'Test', ball_type: 'ground', ball_x: '208', ball_y: '258', runners: 'force', ...more });
const copy = (sit, rule) => ({ rulesVersion: VERSION, situations: [sit], responsibilities: [{ ball_id: 'T1', bases: '*', outs: '*', context: '*', pos: 'SS', role: 'FIELD', target: 'BALL', throw: 'BASE_1', cue: 'Go', ...rule }] });
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('PASS ', name); };

(async () => {
  await test('every shipped play draws with plain numbers, the ball where the table puts it', async () => {
    const w = await open(null), doc = w.document;
    const ids = [...doc.querySelectorAll('[data-sit]')].map(b => b.dataset.sit);
    const [head, ...rows] = read('data/situations.csv').trim().split(/\r?\n/).map(l => l.split(',')), at = k => head.indexOf(k);
    assert.ok(ids.length > 40);
    ids.forEach(id => {
      doc.querySelector(`[data-sit="${id}"]`).click(); numeric(w);
      const row = rows.find(r => r[at('ball_id')] === id);
      if (/^\d+$/.test(row[at('ball_x')]) && /^\d+$/.test(row[at('ball_y')])) assert.strictEqual(rings(w)[0], `${row[at('ball_x')]},${row[at('ball_y')]}`, id);
    });
  });
  await test('a position that is really markup never reaches the page', async () => {
    const bad = '1"/><image id="oops" href="x"/><circle cx="1';
    const w = await open(copy(play({ ball_x: bad, ball_y: bad })));
    assert.strictEqual(w.document.querySelector('#oops, #sitSvg image'), null);
    assert.deepStrictEqual(rings(w), ['260,334', '260,334']); numeric(w);
  });
  await test('blank, missing, odd or endless positions fall back to the mound', async () => {
    for (const v of ['', ' ', null, undefined, 'abc', 'Infinity', NaN, {}, [7]]) { const w = await open(copy(play({ ball_x: v, ball_y: v }))); assert.deepStrictEqual(rings(w), ['260,334', '260,334'], String(v)); numeric(w); }
  });
  await test('one bad half keeps the good half', async () => {
    assert.strictEqual(rings(await open(copy(play({ ball_x: '300', ball_y: 'x' }))))[0], '300,334');
  });
  await test('a landmark name nobody defined, even a built-in one, goes to the ball', async () => {
    for (const t of ['constructor', 'toString', '__proto__', 'NOWHERE']) {
      const w = await open(copy(play({ ball_x: '300', ball_y: '300', ball_from: t }), { target: t, throw: t }));
      numeric(w);
      assert.ok([...w.document.querySelectorAll('#sitSvg .sitRoute')].some(l => l.getAttribute('x2') === '300' && l.getAttribute('y2') === '300'), t);
    }
  });
  console.log(`${n} passed`);
  process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
