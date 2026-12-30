// Run: NODE_PATH=<node_modules with jsdom> node tests/overlap-screens.test.js
// Two practice times a night beside one 5:30 game: the schedule only offers
// what is really left. Made-up teams.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const week = [{ start: '1700', end: '1830', kind: 'practice' }, { start: '1730', end: '1945', kind: 'game' }, { start: '1830', end: '2000', kind: 'practice' }];
const db = d => {
  const s = d.fieldSched.settings['fitz-softball'];
  Object.assign(s, { blocks: { 0: [], 1: week, 2: week, 3: week, 4: week, 5: week, 6: [] }, practiceDoneEarly: '2000', practiceDoneLate: '2000', blackouts: [] });
  d.fieldSched.teams['fitz-softball']['team-c'] = { name: '10U Blue', division: '10U Softball' };
  d.fieldSched.slots['fitz-softball'] = { '2027-05-05': { 1700: { team: 'team-c', kind: 'practice', mins: 90 } }, '2027-05-07': { 1730: { team: 'team-b', kind: 'game', oppTeam: 'team-c' } } };
};
const open = async who => {
  const p = await openPage({ db, who, now: '2027-05-04T10:00:00-04:00' });
  const press = async re => { const b = p.qa('button').find(x => re.test(x.textContent.trim())); if (b) await p.tap(b); };
  await press(/^Schedule$/); await press(/^Field$/); await p.wait(150);
  p.day = async d => { await p.tap(`button.ssWkDay[data-wkday="${d}"]`); await p.wait(100); return [p.text('#ssDayDetail'), p.text('.ssSheet')].join(' ').trim(); };
  p.openOn = d => { const b = p.qa('.ssWkOpen').find(x => x.dataset.wkday === d); return b ? b.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return p;
};
checks('overlap-screens', [
  ['the week counts what is left: two on a free night, one beside a practice, none beside a game', async () => {
    for (const who of ['coach', 'board']) { const p = await open(who); assert.strictEqual(p.openOn('2027-05-06'), 'Open + 2'); assert.strictEqual(p.openOn('2027-05-05'), 'Open + 1'); assert.strictEqual(p.openOn('2027-05-07'), ''); p.close(); }
  }],
  ['a game’s night shows the game and neither practice time; a practice’s night no game time', async () => {
    const p = await open('coach');
    const fri = await p.day('2027-05-07'); assert.match(fri, /5:30/); assert(!/5:00 – 6:30|5:00 to 6:30|6:30 – 8:00|6:30 to 8:00/.test(fri), fri); p.close();
    const p2 = await open('coach'), wed = await p2.day('2027-05-05'); assert.match(wed, /5:00/); assert.match(wed, /8:00/); assert(!/Kept for games/.test(wed), wed); p2.close();
  }],
  ['the board adds a 5:30 game on a free night, and both practice times go', async () => {
    const p0 = await open('board'); assert.match(await p0.day('2027-05-06'), /Kept for games/); p0.close();
    const p = await open('board');
    const f = 'fitz-softball', k = '2027-05-06/1730';
    assert.strictEqual(await p.w.FieldSchedule.api.bookGame(f, k, 'team-a', 'team-b', '', { isBoard: true, name: 'B' }), true, p.toasts.join('|'));
    await p.refresh(); assert.strictEqual(p.openOn('2027-05-06'), ''); { const t = await p.day('2027-05-06'); assert(!/Open|Kept for games/.test(t), t); }
    assert.strictEqual(await p.w.FieldSchedule.api.book(f, '2027-05-06/1830', 'team-c', 90, '', { isBoard: true, name: 'B' }), false); assert.match(p.toasts.join('|'), /10U Red has the field/); p.close();
  }],
]);
