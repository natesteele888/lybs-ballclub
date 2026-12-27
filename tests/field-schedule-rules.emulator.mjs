// Emulator check for the Field Time rules (fieldSched/ in database.rules.json).
// Needs firebase-tools and @firebase/rules-unit-testing on NODE_PATH, plus Java:
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/field-schedule-rules.emulator.mjs"
// Proves the promise the scheduler makes: one booking per block, nobody
// takes another team's block without that team's yes, and a request
// can't be replayed. Made-up teams and accounts only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update, remove } = require('firebase/database');

const env = await initializeTestEnvironment({
  projectId: 'demo-ballclub',
  database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
});
const F = 'fitz-softball', A = 'majors-black', B = 'minors-blue', C = 'rookies-blue', OUT = 'rookies-white';
const R = 'fieldSched';
const slot = (key) => `${R}/slots/${F}/${key}`;
const night = (key, team) => `${R}/nights/${key.split('/')[0]}/${team}`;
// A game lands with the nights/ entries for its teams in the same update.
const game = (key, rec) => {
  const u = { [slot(key)]: rec };
  [rec.team, rec.oppTeam].filter(Boolean).forEach(t => { u[night(key, t)] = { f: F, t: key.split('/')[1] }; });
  return u;
};
const D1 = '2099-04-06/1730', D2 = '2099-04-08/1900', D3 = '2099-04-09/1730';
const at = 1;
await env.withSecurityRulesDisabled(async c => {
  const db = c.database();
  await set(ref(db, `${R}/teams/${F}`), { [A]: { name: 'Team A' }, [B]: { name: 'Team B' }, [C]: { name: 'Team C' } });
  await set(ref(db, `access/${A}/coachA`), 'coach');
  await set(ref(db, `access/${A}/parentA`), 'parent');
  await set(ref(db, `access/${B}/coachB`), 'coach');
  await set(ref(db, `access/${C}/coachC`), 'coach');
  await set(ref(db, `access/${OUT}/coachOut`), 'coach');
  await set(ref(db, `boardMembers/boardU`), true);
});
const as = (uid, token) => env.authenticatedContext(uid, token).database();
const coachC = as('coachC');
const coachA = as('coachA'), coachB = as('coachB'), parentA = as('parentA'), outsider = as('coachOut'), board = as('boardU');
const gateA = as('gateA', { email: `coach-${A}-gate@lybsballclub.internal` });
const playerGateA = as('gatePA', { email: `player-${A}-gate@lybsballclub.internal` });
const anon = env.unauthenticatedContext().database();
let n = 0; const ok = async (name, p) => { await p; n++; console.log('PASS ', name); };

// reading: only people on a team, the board and the team codes. The app
// writes homeTeam/{uid} itself, and the rules take only a team you're on.
const stray = as('strayU', { email: 'stray@example.com', email_verified: true });
await ok('someone signed in but on no team cannot read the schedule', assertFails(get(ref(stray, `${R}/slots/${F}`))));
await ok('or say they are on one', assertFails(set(ref(stray, 'homeTeam/strayU'), A)));
await ok('or set someone else’s', assertFails(set(ref(stray, 'homeTeam/coachA'), A)));
for (const [who, uid, team] of [[coachA, 'coachA', A], [parentA, 'parentA', A], [coachB, 'coachB', B]]) await ok(`${uid} marks their own team`, assertSucceeds(set(ref(who, `homeTeam/${uid}`), team)));
for (const x of ['slots', 'nights', 'unavail', 'requests', 'log']) {
  await ok(`${x}: a coach reads it`, assertSucceeds(get(ref(coachA, `${R}/${x}/${F}`))));
  await ok(`${x}: someone on no team cannot`, assertFails(get(ref(stray, `${R}/${x}/${F}`))));
}
await ok('the coach code reads the field', assertSucceeds(get(ref(gateA, `${R}/slots/${F}`))));
await ok('a code sign-in for a team that isn’t in the league cannot', assertFails(get(ref(as('gateZ', { email: 'coach-zz-made-up-gate@lybsballclub.internal' }), `${R}/slots/${F}`))));
await ok('the board reads the field', assertSucceeds(get(ref(board, `${R}/slots/${F}`))));
await ok('a coach reads the field', assertSucceeds(get(ref(coachA, `${R}/slots/${F}`))));
await ok('a parent reads the field', assertSucceeds(get(ref(parentA, `${R}/slots/${F}`))));
await ok('signed-out cannot read the field', assertFails(get(ref(anon, `${R}/slots/${F}`))));
await ok('coaches cannot change settings', assertFails(set(ref(coachA, `${R}/settings/${F}`), { seasonStart: '2099-01-01' })));
await ok('coaches cannot add teams', assertFails(set(ref(coachA, `${R}/teams/${F}/${OUT}`), { name: 'Sneaky' })));
await ok('the board changes settings', assertSucceeds(set(ref(board, `${R}/settings/${F}/practicesPerWeek`), 2)));

// booking
await ok('coach A books an open block', assertSucceeds(set(ref(coachA, slot(D1)), { team: A, kind: 'practice', at })));
await ok('coach B cannot book the same block (one booking per block)', assertFails(set(ref(coachB, slot(D1)), { team: B, kind: 'practice', at })));
await ok('coach B cannot book in A\'s name', assertFails(set(ref(coachB, slot(D3)), { team: A, kind: 'practice', at })));
await ok('a parent cannot book', assertFails(set(ref(parentA, slot(D3)), { team: A, kind: 'practice', at })));
await ok('the shared player code cannot book', assertFails(set(ref(playerGateA, slot(D3)), { team: A, kind: 'practice', at })));
await ok('a team not on this field cannot book it', assertFails(set(ref(outsider, slot(D3)), { team: OUT, kind: 'practice', at })));
await ok('a coach cannot lock their own block', assertFails(set(ref(coachB, slot(D2)), { team: B, kind: 'game', locked: true, at })));
await ok('a game without its nights entry is refused', assertFails(set(ref(coachB, slot(D2)), { team: B, kind: 'game', opp: 'Townsend', at })));
await ok('coach B books another block', assertSucceeds(update(ref(coachB), game(D2, { team: B, kind: 'game', opp: 'Townsend', at }))));
await ok('the coach gate code books too', assertSucceeds(set(ref(gateA, slot(D3)), { team: A, kind: 'practice', at })));
await ok('a practice can carry its length', assertSucceeds(set(ref(coachA, slot('2099-04-12/1730')), { team: A, kind: 'practice', mins: 90, at })));
await ok('a silly practice length is refused', assertFails(set(ref(coachA, slot('2099-04-13/1730')), { team: A, kind: 'practice', mins: 500, at })));
await ok('a bad kind is refused', assertFails(set(ref(coachA, slot('2099-04-10/1730')), { team: A, kind: 'party', at })));
await ok('a bad time key is refused', assertFails(set(ref(coachA, slot('2099-04-10/2575')), { team: A, kind: 'practice', at })));

// changing your own
await ok('coach A changes their block to a game', assertSucceeds(update(ref(coachA), game(D3, { team: A, kind: 'game', opp: 'Ayer', at }))));
await ok('coach A cannot hand their block to B directly', assertFails(set(ref(coachA, slot(D3)), { team: B, kind: 'game', at })));
await ok('coach B cannot drop A\'s block', assertFails(remove(ref(coachB, slot(D3)))));
await ok('a nights entry for a game still on stays', assertFails(remove(ref(coachA, night(D3, A)))));
await ok('coach A drops their own block, nights entry with it', assertSucceeds(update(ref(coachA), { [slot(D3)]: null, [night(D3, A)]: null })));

// a swap request
const r1 = `${R}/requests/${F}/r1`;
await ok('coach B cannot send a request in A\'s name', assertFails(set(ref(coachB, r1), { from: A, to: B, want: D2, st: 'pending', at })));
await ok('a request must name the team that really holds the block', assertFails(set(ref(coachB, r1), { from: B, to: A, want: D2, st: 'pending', at })));
await ok('coach B asks A to swap D1 for D2', assertSucceeds(set(ref(coachB, r1), { from: B, to: A, want: D1, give: D2, st: 'pending', at })));
await ok('coach B cannot accept their own request', assertFails(update(ref(coachB), { [`${r1}/st`]: 'accepted' })));
await ok('coach B cannot take the block before a yes, even naming the request', assertFails(set(ref(coachB, slot(D1)), { team: B, kind: 'practice', req: 'r1', at })));
const moveR1 = {
  [slot(D1)]: { team: B, kind: 'practice', req: 'r1', at },
  [slot(D2)]: { team: A, kind: 'game', opp: 'Townsend', req: 'r1', at },
  [night(D2, B)]: null, [night(D2, A)]: { f: F, t: '1900' },
  [`${r1}/st`]: 'accepted', [`${r1}/answeredAt`]: 2,
};
const { [`${r1}/st`]: _st, [`${r1}/answeredAt`]: _aa, ...moveOnly } = moveR1;
await ok('coach A cannot move the blocks without marking the request answered', assertFails(update(ref(coachA), moveOnly)));
await ok('coach A cannot mark it accepted', assertFails(update(ref(coachA), { [`${r1}/st`]: 'accepted' })));
await ok('coach A says yes: it goes to the coordinator', assertSucceeds(update(ref(coachA), { [`${r1}/st`]: 'agreed', [`${r1}/answeredAt`]: 2,
  [`${R}/inbox/${B}/n0`]: { text: 'A said yes; waiting on the coordinator', from: A, field: F, kind: 'answer', at } })));
await ok('after both yeses, coach B still cannot take the block', assertFails(set(ref(coachB, slot(D1)), { team: B, kind: 'practice', req: 'r1', at })));
await ok('coach A cannot take back a yes by setting it pending', assertFails(update(ref(coachA), { [`${r1}/st`]: 'pending' })));
await ok('the coordinator OKs it: both blocks move in one update', assertSucceeds(update(ref(board), {
  [slot(D1)]: { team: B, kind: 'practice', req: 'r1', at },
  [slot(D2)]: { team: A, kind: 'game', opp: 'Townsend', req: 'r1', at },
  [night(D2, B)]: null, [night(D2, A)]: { f: F, t: '1900' },
  [`${r1}/st`]: 'accepted', [`${r1}/answeredAt`]: 2,
  [`${R}/inbox/${B}/n1`]: { text: 'Yes: swapped', from: A, field: F, kind: 'answer', at },
  [`${R}/log/${F}/l1`]: { text: 'A swapped with B', team: A, at },
})));
let after;
await env.withSecurityRulesDisabled(async c => { after = (await get(ref(c.database(), `${R}/slots/${F}`))).val(); });
if (after['2099-04-06']['1730'].team !== B || after['2099-04-08']['1900'].team !== A) throw new Error('swap did not land');
await ok('a used request cannot move a block again', assertFails(set(ref(coachA, slot(D1)), { team: A, kind: 'practice', req: 'r1', at })));
await ok('an answered request cannot be reopened', assertFails(update(ref(coachB), { [`${r1}/st`]: 'pending' })));

// asking without a trade, then saying no / withdrawing
const r2 = `${R}/requests/${F}/r2`, r3 = `${R}/requests/${F}/r3`;
await ok('coach A asks for D1 with no trade', assertSucceeds(set(ref(coachA, r2), { from: A, to: B, want: D1, note: 'makeup game', st: 'pending', at })));
await ok('coach A cannot accept it for B', assertFails(update(ref(coachA), { [`${r2}/st`]: 'accepted' })));
await ok('coach B says no thanks', assertSucceeds(update(ref(coachB), { [`${r2}/st`]: 'declined', [`${r2}/answeredAt`]: 3 })));
await ok('coach A asks again', assertSucceeds(set(ref(coachA, r3), { from: A, to: B, want: D1, st: 'pending', at })));
await ok('coach B cannot withdraw A\'s request', assertFails(update(ref(coachB), { [`${r3}/st`]: 'cancelled' })));
await ok('coach A withdraws it', assertSucceeds(update(ref(coachA), { [`${r3}/st`]: 'cancelled' })));
await ok('a request cannot be rewritten to another block on answer', assertFails(update(ref(coachB), { [`${r3}/want`]: D2 })));

// swap requests from the phone: a reason, and locked league blocks stay out
const r4 = `${R}/requests/${F}/r4`, L1 = '2099-04-20/1730';
await ok('the board books a locked league practice for A', assertSucceeds(set(ref(board, slot(L1)), { team: A, kind: 'practice', locked: true, at })));
await ok('nobody can ask for a locked league block', assertFails(set(ref(coachB, r4), { from: B, to: A, want: L1, why: 'makeup', st: 'pending', at })));
await ok('nor offer one in trade', assertFails(set(ref(coachA, r4), { from: A, to: B, want: D1, give: L1, st: 'pending', at })));
await ok('a request with a made-up reason is refused', assertFails(set(ref(coachA, r4), { from: A, to: B, want: D1, give: D2, why: 'because', st: 'pending', at })));
await ok('coach A requests a swap: a game was rescheduled', assertSucceeds(set(ref(coachA, r4), { from: A, to: B, want: D1, give: D2, why: 'reschedule', note: 'Can we switch this week?', st: 'pending', at })));
await ok('coach B says yes: it waits on the coordinator', assertSucceeds(update(ref(coachB), { [`${r4}/st`]: 'agreed', [`${r4}/answeredAt`]: 4 })));
await ok('the coordinator OKs it: blocks trade and both teams get a message', assertSucceeds(update(ref(board), {
  [slot(D1)]: { team: A, kind: 'practice', req: 'r4', at },
  [slot(D2)]: { team: B, kind: 'game', opp: 'Townsend', req: 'r4', at },
  [night(D2, A)]: null, [night(D2, B)]: { f: F, t: '1900' },
  [`${r4}/st`]: 'accepted', [`${r4}/answeredAt`]: 4,
  [`${R}/inbox/${A}/n5`]: { text: 'Yes: swapped', from: B, field: F, kind: 'answer', at },
  [`${R}/inbox/${B}/n6`]: { text: 'You said yes: swapped', from: B, field: F, kind: 'answer', read: true, at },
  [`${R}/log/${F}/l3`]: { text: 'B swapped with A', team: B, at },
})));
await env.withSecurityRulesDisabled(async c => { after = (await get(ref(c.database(), `${R}/slots/${F}`))).val(); });
if (after['2099-04-06']['1730'].team !== A || after['2099-04-08']['1900'].team !== B) throw new Error('second swap did not land');

// the asking coach can cancel while it waits on the coordinator; the coordinator can turn it down
const r5 = `${R}/requests/${F}/r5`, r6 = `${R}/requests/${F}/r6`;
await ok('coach B asks for D1 again', assertSucceeds(set(ref(coachB, r5), { from: B, to: A, want: D1, st: 'pending', at })));
await ok('coach A says yes to the coordinator', assertSucceeds(update(ref(coachA), { [`${r5}/st`]: 'agreed' })));
await ok('coach A cannot cancel B\'s request', assertFails(update(ref(coachA), { [`${r5}/st`]: 'cancelled' })));
await ok('coach B cancels it before the coordinator answers', assertSucceeds(update(ref(coachB), { [`${r5}/st`]: 'cancelled' })));
await ok('coach B asks once more', assertSucceeds(set(ref(coachB, r6), { from: B, to: A, want: D1, st: 'pending', at })));
await ok('coach A says yes', assertSucceeds(update(ref(coachA), { [`${r6}/st`]: 'agreed' })));
await ok('coach A cannot OK it themselves', assertFails(update(ref(coachA), { [`${r6}/st`]: 'declined' })));
await ok('the coordinator turns it down', assertSucceeds(update(ref(board), { [`${r6}/st`]: 'declined', [`${r6}/answeredAt`]: 6 })));

// no coordinator OK (Nathan, Dec 16): the asked coach's yes moves the blocks, and the board is told
const r7 = `${R}/requests/${F}/r7`, P1 = '2099-04-14/1730';
await ok('coach B asks A to swap D1 for D2', assertSucceeds(set(ref(coachB, r7), { from: B, to: A, want: D1, give: D2, st: 'pending', at })));
await ok('coach B can tell the board it asked', assertSucceeds(set(ref(coachB, `${R}/inbox/_league/b1`), { text: 'B asked A to swap', from: B, field: F, kind: 'ask', at })));
const moveR7 = {
  [slot(D1)]: { team: B, kind: 'practice', req: 'r7', at },
  [slot(D2)]: { team: A, kind: 'game', opp: 'Townsend', req: 'r7', at },
  [night(D2, B)]: null, [night(D2, A)]: { f: F, t: '1900' },
  [`${r7}/st`]: 'accepted', [`${r7}/answeredAt`]: 7,
  [`${R}/inbox/${B}/n7`]: { text: 'Yes: swapped', from: A, field: F, kind: 'answer', at },
  [`${R}/inbox/${A}/n8`]: { text: 'You said yes: swapped', from: A, field: F, kind: 'answer', read: true, at },
  [`${R}/log/${F}/l4`]: { text: 'A swapped with B', team: A, at },
  [`${R}/inbox/_league/b2`]: { text: 'A swapped with B', from: A, field: F, kind: 'swap', at },
};
await ok('coach B cannot say yes to their own request', assertFails(update(ref(coachB), moveR7)));
await ok('coach C cannot say yes for A', assertFails(update(ref(coachC), moveR7)));
await ok('coach A cannot hand the block to a third team', assertFails(update(ref(coachA), { ...moveR7, [slot(D1)]: { team: C, kind: 'practice', req: 'r7', at } })));
await ok('coach A cannot turn the practice into a game on the way', assertFails(update(ref(coachA), { ...moveR7, [slot(D1)]: { team: B, kind: 'game', req: 'r7', at } })));
await ok('coach A cannot pull a block the request does not name', assertFails(update(ref(coachA), { ...moveR7, [slot(P1)]: { team: B, kind: 'practice', req: 'r7', at } })));
await ok('coach A says yes: both blocks move in one update, no coordinator', assertSucceeds(update(ref(coachA), moveR7)));
await env.withSecurityRulesDisabled(async c => { after = (await get(ref(c.database(), `${R}/slots/${F}`))).val(); });
if (after['2099-04-06']['1730'].team !== B || after['2099-04-08']['1900'].team !== A) throw new Error('coach swap did not land');
await ok('the used request cannot move a block back', assertFails(update(ref(coachA), { [slot(D1)]: { team: A, kind: 'practice', req: 'r7', at }, [`${r7}/st`]: 'accepted' })));
const r8 = `${R}/requests/${F}/r8`;
await ok('coach A asks B for D1 with nothing in return', assertSucceeds(set(ref(coachA, r8), { from: A, to: B, want: D1, st: 'pending', at })));
await ok('coach B gives it: one block moves', assertSucceeds(update(ref(coachB), { [slot(D1)]: { team: A, kind: 'practice', req: 'r8', at }, [`${r8}/st`]: 'accepted', [`${r8}/answeredAt`]: 8 })));
await ok('a coach can book and tell the board', assertSucceeds(update(ref(coachC), { [slot(P1)]: { team: C, kind: 'practice', at }, [`${R}/inbox/_league/b3`]: { text: 'C booked', from: C, field: F, kind: 'book', at } })));
await ok('a coach cannot read the board\'s notes', assertFails(get(ref(coachC, `${R}/inbox/_league`))));
await ok('the board reads them', assertSucceeds(get(ref(board, `${R}/inbox/_league`))));
await ok('the board can save a phone for its alerts', assertSucceeds(set(ref(board, 'schedPush/_league/boardU_ph1'), { t: 'tok', who: 'coach', at })));
await ok('a coach cannot sign up for the board\'s alerts', assertFails(set(ref(coachC, 'schedPush/_league/coachC_ph1'), { t: 'tok', who: 'coach', at })));

// "Send a test alert": a time on your own phone's record, nothing else
const ph = `schedPush/${A}/coachA_ph1`;
await ok('a test needs a phone that has alerts on', assertFails(set(ref(coachA, `${ph}/test`), at)));
await ok('coach A saves a phone', assertSucceeds(set(ref(coachA, ph), { t: 'tok', who: 'coach', at })));
await ok('and asks for a test alert', assertSucceeds(set(ref(coachA, `${ph}/test`), at)));
await ok('saving the phone again field by field is fine', assertSucceeds(update(ref(coachA), { [`${ph}/t`]: 'tok2', [`${ph}/who`]: 'coach', [`${ph}/at`]: 2, [`${ph}/f`]: { me: true } })));
await ok('a test is a time, not words', assertFails(set(ref(coachA, `${ph}/test`), 'now')));
await ok('coach B cannot ask for one to A\'s phone', assertFails(set(ref(coachB, `${ph}/test`), at)));
await ok('nobody reads the phones', assertFails(get(ref(coachA, ph))));

// the note that tells the alert script to look
await ok('a coach notes the time', assertSucceeds(set(ref(coachA, 'alertPulse'), { '.sv': 'timestamp' })));
await ok('but not a made-up one', assertFails(set(ref(coachA, 'alertPulse'), 5)));
await ok('and cannot clear it', assertFails(set(ref(coachA, 'alertPulse'), null)));
await ok('or read it', assertFails(get(ref(coachA, 'alertPulse'))));

// messages and the change log
await ok('coach A reads their own messages', assertSucceeds(get(ref(coachA, `${R}/inbox/${A}`))));
await ok('coach B cannot read A\'s messages', assertFails(get(ref(coachB, `${R}/inbox/${A}`))));
await ok('a parent cannot read the coaches\' messages', assertFails(get(ref(parentA, `${R}/inbox/${A}`))));
await ok('coach B can leave A a message', assertSucceeds(set(ref(coachB, `${R}/inbox/${A}/n2`), { text: 'asked for your block', from: B, field: F, kind: 'request', at })));
await ok('coach B cannot sign a message as A', assertFails(set(ref(coachB, `${R}/inbox/${A}/n3`), { text: 'x', from: A, field: F, at })));
await ok('coach B cannot overwrite a message', assertFails(set(ref(coachB, `${R}/inbox/${A}/n2`), { text: 'changed', from: B, field: F, at })));
await ok('an outside team cannot leave messages', assertFails(set(ref(outsider, `${R}/inbox/${A}/n4`), { text: 'x', from: OUT, field: F, at })));
await ok('coach A marks a message read', assertSucceeds(set(ref(coachA, `${R}/inbox/${A}/n2/read`), true)));
await ok('a log line cannot be edited', assertFails(set(ref(coachA, `${R}/log/${F}/l1`), { text: 'rewritten', team: A, at })));
await ok('a coach cannot log in another team\'s name', assertFails(set(ref(coachA, `${R}/log/${F}/l2`), { text: 'x', team: B, at })));

// the board
await ok('the board books for any team and locks it', assertSucceeds(update(ref(board), game('2099-04-11/0900', { team: A, kind: 'game', opp: 'Groton', locked: true, at }))));
await ok('the team cannot move a locked league game', assertFails(remove(ref(coachA, slot('2099-04-11/0900')))));
await ok('the board moves a locked game', assertSucceeds(update(ref(board), { [slot('2099-04-11/0900')]: null, [night('2099-04-11/0900', A)]: null })));

// division games: a visitor from the field, never two games a night
const G1 = '2099-05-04/1730', G2 = '2099-05-04/1900', G3 = '2099-05-05/1730';
await ok('coach A hosts B', assertSucceeds(update(ref(coachA), game(G1, { team: A, kind: 'game', oppTeam: B, at }))));
await ok('a visitor must be a team on this field', assertFails(update(ref(coachC), game(G3, { team: C, kind: 'game', oppTeam: OUT, at }))));
await ok('a team cannot play itself', assertFails(update(ref(coachC), game(G3, { team: C, kind: 'game', oppTeam: C, at }))));
await ok('a game must point the visitor at itself too', assertFails(update(ref(coachC), { [slot(G3)]: { team: C, kind: 'game', oppTeam: B, at }, [night(G3, C)]: { f: F, t: '1730' } })));
await ok('C cannot book B for a second game the same night', assertFails(update(ref(coachC), game(G2, { team: C, kind: 'game', oppTeam: B, at }))));
await ok('B cannot host a second game the same night', assertFails(update(ref(coachB), game(G2, { team: B, kind: 'game', oppTeam: C, at }))));
await ok('even the board cannot put B in two games a night', assertFails(update(ref(board), game(G2, { team: C, kind: 'game', oppTeam: B, at }))));
await ok('nobody can clear B’s nights entry while the game is on', assertFails(remove(ref(coachC, night(G1, B)))));
await ok('nobody can point B’s night at another block', assertFails(set(ref(coachC, night(G1, B)), { f: F, t: '1900' })));
await ok('C hosts B the next night', assertSucceeds(update(ref(coachC), game(G3, { team: C, kind: 'game', oppTeam: B, at }))));
await ok('the visitor cannot change the home team’s game', assertFails(update(ref(coachB), { [slot(G1)]: { team: A, kind: 'game', oppTeam: C, at } })));
await ok('A swaps its visitor to C, freeing B', assertSucceeds(update(ref(coachA), { [slot(G1)]: { team: A, kind: 'game', oppTeam: C, at }, [night(G1, B)]: null, [night(G1, C)]: { f: F, t: '1730' } })));
await ok('now B can play that night', assertSucceeds(update(ref(coachB), game(G2, { team: B, kind: 'game', at }))));
await ok('A calls off its game, clearing both nights', assertSucceeds(update(ref(coachA), { [slot(G1)]: null, [night(G1, A)]: null, [night(G1, C)]: null })));
await ok('a visitor on a practice is refused', assertFails(set(ref(coachA, slot('2099-05-06/1730')), { team: A, kind: 'practice', oppTeam: B, at })));

// nights a coach can't do
await ok('coach A marks Tuesdays off', assertSucceeds(set(ref(coachA, `${R}/unavail/${A}`), { days: { 2: true }, note: 'works late' })));
await ok('coach A answers the up-front question: any night works', assertSucceeds(set(ref(coachA, `${R}/unavail/${A}/confirmed`), true)));
await ok('confirmed must be true or false', assertFails(set(ref(coachA, `${R}/unavail/${A}/confirmed`), 'yes')));
await ok('coach B cannot mark A off', assertFails(set(ref(coachB, `${R}/unavail/${A}`), { days: { 3: true } })));
await ok('a parent cannot mark nights off', assertFails(set(ref(parentA, `${R}/unavail/${A}`), { days: { 4: true } })));
await ok('a bad weekday is refused', assertFails(set(ref(coachA, `${R}/unavail/${A}/days/9`), true)));
await ok('other coaches can see A’s nights off', assertSucceeds(get(ref(coachB, `${R}/unavail/${A}`))));
await ok('signed-out cannot see them', assertFails(get(ref(anon, `${R}/unavail/${A}`))));
await ok('the board sets nights off for a team', assertSucceeds(set(ref(board, `${R}/unavail/${B}/dates/2099-05-10`), true)));

// Field info for the Directions pop-up (js/field-directions.js)
await ok('the board sets what a field has', assertSucceeds(set(ref(board, `${R}/amenities/${F}`), { snack: true, restrooms: true, pin: { lat: 42.55, lng: -71.69 } })));
await ok('a parent reads it', assertSucceeds(get(ref(parentA, `${R}/amenities/${F}`))));
await ok('signed-out cannot', assertFails(get(ref(anon, `${R}/amenities/${F}`))));
await ok('a coach cannot change it', assertFails(set(ref(coachA, `${R}/amenities/${F}/snack`), false)));
await ok('only known pills', assertFails(set(ref(board, `${R}/amenities/${F}/pool`), true)));
await ok('a pill is yes or no', assertFails(set(ref(board, `${R}/amenities/${F}/snack`), 'yes')));
await ok('a pin is two numbers in range', assertFails(set(ref(board, `${R}/amenities/${F}/pin`), { lat: 142, lng: -71 })));

// Add a coach (js/simple-schedule.js): the board invites by email, the
// coach's first sign-in with that email turns it into coach rights.
{
  const key = 'newcoach@example,com', inv = { teamId: C, role: 'coach', email: 'newcoach@example.com', invitedByName: 'Board', createdAt: 1 };
  const fresh = as('freshU', { email: 'newcoach@example.com', email_verified: true });
  const unverified = as('unverU', { email: 'newcoach@example.com', email_verified: false });
  const stranger = as('strangerU', { email: 'someone@example.com', email_verified: true });
  await ok('a coach cannot invite another coach', assertFails(update(ref(coachC), { [`invites/${key}/${C}`]: inv, [`invitesByTeam/${C}/${key}`]: inv })));
  const admin = as('adminU', { email: 'admin@example.com', email_verified: true });
  await env.withSecurityRulesDisabled(c => set(ref(c.database(), 'accessAdmins/admin@example,com'), true));
  // Only access admins add people (Nathan, Dec 17); a board member alone can't.
  await ok('the board cannot add a coach by email', assertFails(update(ref(board), { [`invites/${key}/${C}`]: inv, [`invitesByTeam/${C}/${key}`]: inv })));
  await ok('an access admin adds a coach by email', assertSucceeds(update(ref(admin), { [`invites/${key}/${C}`]: inv, [`invitesByTeam/${C}/${key}`]: inv })));
  await ok('the access admin sees who is waiting', assertSucceeds(get(ref(admin, `invitesByTeam/${C}`))));
  await ok('the board does not', assertFails(get(ref(board, `invitesByTeam/${C}`))));
  await ok('someone else cannot read the invite', assertFails(get(ref(stranger, `invites/${key}/${C}`))));
  await ok('someone else cannot claim it', assertFails(set(ref(stranger, `access/${C}/strangerU`), 'coach')));
  await ok('an unverified email cannot claim it', assertFails(set(ref(unverified, `access/${C}/unverU`), 'coach')));
  await ok('the invited coach reads their invite', assertSucceeds(get(ref(fresh, `invites/${key}/${C}`))));
  await ok('the invited coach cannot take another team', assertFails(set(ref(fresh, `access/${B}/freshU`), 'coach')));
  await ok('the invited coach claims coach rights', assertSucceeds(set(ref(fresh, `access/${C}/freshU`), 'coach')));
  await ok('the coach clears the used invite', assertSucceeds(update(ref(fresh), { [`invites/${key}/${C}`]: null, [`invitesByTeam/${C}/${key}`]: null })));
  await ok('and can now book for their team', assertSucceeds(set(ref(fresh, slot('2099-05-13/1730')), { team: C, kind: 'practice', at })));
  await ok('taking a coach off takes back a waiting invite in the same step', assertSucceeds(update(ref(admin), { [`invites/${key}/${C}`]: inv, [`invitesByTeam/${C}/${key}`]: inv }).then(() => update(ref(admin), { [`access/${C}/freshU`]: null, [`invites/${key}/${C}`]: null, [`invitesByTeam/${C}/${key}`]: null }))));
  await ok('and they cannot come back in', assertFails(set(ref(fresh, `access/${C}/freshU`), 'coach')));
  await ok('or book', assertFails(set(ref(fresh, slot('2099-05-14/1730')), { team: C, kind: 'practice', at })));
  await ok('the access admin removes an invite', assertSucceeds(update(ref(admin), { [`invites/x@example,com/${C}`]: inv, [`invitesByTeam/${C}/x@example,com`]: inv }).then(() => update(ref(admin), { [`invites/x@example,com/${C}`]: null, [`invitesByTeam/${C}/x@example,com`]: null }))));
}

console.log(`\n${n} checks passed`);
await env.cleanup();
process.exit(0);
