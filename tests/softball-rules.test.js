// Run: NODE_PATH=<node_modules with jsdom> node tests/softball-rules.test.js
// Softball plays North Central Mass Softball rules, not the baseball league's.
// The Coaching tab must show softball's words when Softball is picked, and
// baseball must not pick them up.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const open = async sport => {
  const dom = new JSDOM('<!doctype html><body><div id="m"></div></body>', { runScripts: 'outside-only', url: 'https://example.test/' });
  const w = dom.window; w.scrollTo = () => {}; w.DRILL_LAYER = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/drill-layer.json'), 'utf8'));
  w.eval(fs.readFileSync(path.join(ROOT, 'js/coaching.js'), 'utf8'));
  await w.LYBSCoaching.mount(w.document.getElementById('m'), {});
  const $ = s => w.document.querySelector(s), tap = s => { const b = $(s); assert.ok(b, 'no ' + s); b.click(); };
  tap(`[data-sport="${sport}"]`);
  return { w, $, tap, text: () => $('#m').textContent.replace(/\s+/g, ' ') };
};
const BASEBALL_WORDS = /crosses the plate|leave as the pitch crosses|46 feet|no stealing first|from the mound|MAC League|25 to 30 pitches|stolen only on a passed ball|12 innings a day/;
(async () => {
  const s = await open('softball');
  const want = { rookies: /No stealing and no bunting/, minors: /can steal second or third, one base at a time/, majors: /up to 9 innings a week/ };
  for (const lv of ['rookies', 'minors', 'majors']) {
    s.tap(`[data-level="${lv}"]`);
    assert.match(s.text(), want[lv]); assert.doesNotMatch(s.text(), BASEBALL_WORDS, lv);
  }
  s.tap('[data-level="minors"]');
  assert.doesNotMatch(s.text(), /stealing leads|Dropped third/i);
  assert.ok(!s.$('[data-drill="u_leads"]') && !s.$('[data-drill="u_dropped_third"]'), 'baseball head start drills stay with baseball');
  // Every drill a softball coach can open
  const api = s.w.LYBSCoaching, D = api.data(); let seen = 0;
  for (const lv of ['rookies', 'minors', 'majors']) for (const d of D.drills) {
    if (d.sport === 'baseball' || !d.levels.includes(lv)) continue;
    const t = Object.assign({}, d, d.softball || {}), note = Object.assign({}, d.byLevel, (d.softball || {}).byLevel)[lv] || '';
    assert.doesNotMatch([t.title, t.setup, ...t.run, ...t.points, note].join(' ').replace('hitting as the pitch crosses the plate', ''), BASEBALL_WORDS, d.id); seen++;
  }
  assert.ok(seen > 200);
  // Plans built for 8U never hold a bunting drill; season titles use softball's timing
  assert.ok(!api.drillsForSkill('h_contact', 'rookies', 'softball').some(d => d.id === 'rk_s_bunt_line'));
  // The Minors drills written for both sports show for both; the three on baseball's timing stay with baseball
  const shared = D.drills.filter(d => d.id.startsWith('mi_both_')), alone = shared.filter(d => d.sport !== 'both').map(d => d.id).sort();
  assert.deepStrictEqual(alone, ['mi_both_dirt_go', 'mi_both_go_on_cross', 'mi_both_lead_line']); assert.strictEqual(shared.length - alone.length, 22);
  // Handouts and quizzes
  for (const lv of ['rookies', 'minors', 'majors']) { assert.doesNotMatch(JSON.stringify(D.bookletDocs[lv].softball), BASEBALL_WORDS); assert.doesNotMatch(JSON.stringify(D.quiz[lv].filter(q => q.sport === 'softball')), BASEBALL_WORDS); }
  // Baseball is as it was
  const b = await open('baseball'); b.tap('[data-level="minors"]');
  assert.match(b.text(), /Runners can leave once the pitch crosses the plate/); assert.ok(b.$('[data-drill="u_leads"]'));
  console.log('softball-rules: all pass');
})().catch(e => { console.error(e); process.exit(1); });
