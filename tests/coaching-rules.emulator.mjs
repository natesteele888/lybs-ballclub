// Emulator check for the coaching side's rules (coachingDirectors,
// coachingFocus, coachingFocusReads, teamFamilies, homePractice, familyHome,
// and the development director's coaching-focus note in fieldSched/inbox):
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/coaching-rules.emulator.mjs"
// Proves: only access admins name development directors; only the board,
// development directors and admins post the focus; a coach records only
// their own read and only the board sees who read it; a family reads only
// its own child's sheets; one family can't see or mark another's; sheets
// carry a first name only. Made-up teams and accounts only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update } = require('firebase/database');

const env = await initializeTestEnvironment({
  projectId: 'demo-ballclub',
  database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
});
const A = 'majors-black', B = 'minors-blue';
await env.withSecurityRulesDisabled(async c => {
  const db = c.database();
  await set(ref(db, `access/${A}/coachA`), 'coach');
  await set(ref(db, `access/${A}/parentA`), 'parent');
  await set(ref(db, `access/${A}/parentA2`), 'parent');
  await set(ref(db, `access/${B}/coachB`), 'coach');
  await set(ref(db, `boardMembers/boardU`), true);
  await set(ref(db, `accessAdmins/admin@example,com`), true);
  await set(ref(db, `fieldSched/teams/fitz/${A}`), { name: 'Team A' });
});
const google = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).database();
const as = uid => env.authenticatedContext(uid, { email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } }).database();
const admin = google('adminU', 'admin@example.com');
const coachA = as('coachA'), coachB = as('coachB'), parentA = as('parentA'), parentA2 = as('parentA2'), board = as('boardU'), dev = as('devU'), rando = as('randoU');
const anon = env.unauthenticatedContext().database();
let n = 0; const ok = async (name, p) => { await p; n++; console.log('PASS ', name); };
const focus = { skill: 'f_clean_field', title: 'Ground balls', text: 'Ten minutes a practice.', to: [A], toLabel: 'Everyone', by: 'Dev', at: 1 };

// development directors
await ok('a coach cannot make themselves a development director', assertFails(set(ref(coachA, 'coachingDirectors/coachA'), true)));
await ok('a board member cannot name a development director', assertFails(set(ref(board, 'coachingDirectors/devU'), true)));
await ok('an access admin names a development director', assertSucceeds(set(ref(admin, 'coachingDirectors/devU'), true)));
await ok('the director can read their own role', assertSucceeds(get(ref(dev, 'coachingDirectors/devU'))));
await ok('a coach cannot list development directors', assertFails(get(ref(coachA, 'coachingDirectors'))));

// weekly focus
await ok('a coach cannot post the focus', assertFails(set(ref(coachA, 'coachingFocus/f1'), focus)));
await ok('someone random cannot post the focus', assertFails(set(ref(rando, 'coachingFocus/f1'), focus)));
await ok('the development director posts the focus', assertSucceeds(set(ref(dev, 'coachingFocus/f1'), focus)));
await ok('the board posts the focus', assertSucceeds(set(ref(board, 'coachingFocus/f2'), focus)));
await ok('an access admin posts the focus', assertSucceeds(set(ref(admin, 'coachingFocus/f3'), focus)));
await ok('a focus with extra fields is refused', assertFails(set(ref(dev, 'coachingFocus/f4'), { ...focus, link: 'x' })));
await ok('a signed-in coach reads the focus', assertSucceeds(get(ref(coachA, 'coachingFocus'))));
await ok('signed-out reads nothing', assertFails(get(ref(anon, 'coachingFocus'))));
await ok('the director takes a focus down', assertSucceeds(set(ref(dev, 'coachingFocus/f3'), null)));
await ok('the director leaves a focus note in a team inbox', assertSucceeds(set(ref(dev, `fieldSched/inbox/${A}/n1`), { text: 'Coaching focus: Ground balls', from: 'league', field: 'fitz', kind: 'board', at: 1 })));
await ok('the director cannot leave any other kind of note', assertFails(set(ref(dev, `fieldSched/inbox/${A}/n2`), { text: 'hi', from: 'league', field: 'fitz', kind: 'swap', at: 1 })));

// read receipts
await ok('a coach records their own read', assertSucceeds(set(ref(coachA, 'coachingFocusReads/f1/coachA'), { name: 'Coach A', team: 'Team A', teamId: A, at: 2 })));
await ok('a coach cannot record someone else’s read', assertFails(set(ref(coachA, 'coachingFocusReads/f1/coachB'), { name: 'Coach B', at: 2 })));
await ok('no read for a focus that doesn’t exist', assertFails(set(ref(coachA, 'coachingFocusReads/nope/coachA'), { at: 2 })));
await ok('a coach cannot see who read it', assertFails(get(ref(coachA, 'coachingFocusReads/f1'))));
await ok('the board sees who read it', assertSucceeds(get(ref(board, 'coachingFocusReads/f1'))));
await ok('the director sees who read it', assertSucceeds(get(ref(dev, 'coachingFocusReads/f1'))));

// which player a family is with
await ok('a parent cannot say which player they go with', assertFails(set(ref(parentA, `teamFamilies/${A}/parentA`), { player: 'Ava', name: 'Jamie' })));
await ok('another team’s coach cannot link a family', assertFails(set(ref(coachB, `teamFamilies/${A}/parentA`), { player: 'Ava', name: 'Jamie' })));
await ok('the team’s coach links a family to their player', assertSucceeds(set(ref(coachA, `teamFamilies/${A}/parentA`), { player: 'Ava', name: 'Jamie' })));
await ok('the board links a family too', assertSucceeds(set(ref(board, `teamFamilies/${A}/parentA2`), { player: 'Mia', name: 'Riley' })));
await ok('a parent reads their own link', assertSucceeds(get(ref(parentA, `teamFamilies/${A}/parentA`))));
await ok('a parent cannot read the team’s family list', assertFails(get(ref(parentA, `teamFamilies/${A}`))));

// home practice
const sheet = { id: 's1', player: 'Ava', skill: 'h_contact', level: 'minors', sport: 'softball', drills: ['k_wall_tennis'], note: 'Ten a day.', team: 'Team A', by: 'Coach A', at: 3 };
await ok('the coach sends a sheet to Ava’s family', assertSucceeds(update(ref(coachA), { [`homePractice/${A}/s1`]: { ...sheet, to: { parentA: true } }, [`familyHome/${A}/parentA/s1`]: sheet })));
await ok('a sheet can’t go to someone who isn’t a linked family', assertFails(set(ref(coachA, `homePractice/${A}/s2`), { ...sheet, id: 's2', to: { randoU: true } })));
await ok('a sheet carries a first name only', assertFails(set(ref(coachA, `homePractice/${A}/s3`), { ...sheet, id: 's3', player: 'Ava Sample', to: { parentA: true } })));
await ok('another team’s coach cannot send one', assertFails(set(ref(coachB, `familyHome/${A}/parentA/s9`), sheet)));
await ok('a parent cannot write a sheet', assertFails(set(ref(parentA, `familyHome/${A}/parentA/s8`), sheet)));
await ok('Ava’s parent reads her sheets', assertSucceeds(get(ref(parentA, `familyHome/${A}/parentA`))));
await ok('another family cannot read Ava’s sheets', assertFails(get(ref(parentA2, `familyHome/${A}/parentA`))));
await ok('a parent cannot read the coach’s list of every sheet', assertFails(get(ref(parentA, `homePractice/${A}`))));
await ok('the coach reads every sheet they sent', assertSucceeds(get(ref(coachA, `homePractice/${A}`))));
await ok('Ava’s parent marks it done', assertSucceeds(update(ref(parentA), { [`familyHome/${A}/parentA/s1/done`]: 4, [`homePractice/${A}/s1/done/parentA`]: 4 })));
await ok('another family cannot mark Ava’s sheet done', assertFails(set(ref(parentA2, `homePractice/${A}/s1/done/parentA2`), 5)));
await ok('a parent cannot change the sheet itself', assertFails(set(ref(parentA, `familyHome/${A}/parentA/s1/note`), 'changed')));

console.log(`\n${n} passed`);
await env.cleanup();
process.exit(0);
